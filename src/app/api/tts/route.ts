// AVYLISTEN — Route API unifiée Text-To-Speech (protégée).
// Moteurs gratuits : Z.ai (voix neuronales, WAV), Microsoft Edge (voix
// neuronales via le protocole Read Aloud), Google Translate TTS.
// Le moteur « Voix IA locale » (Kokoro) fonctionne dans le navigateur :
// aucune requête serveur. Le moteur Web Speech est intégré au navigateur.
// Moteurs payants (clés API gérées par l'administrateur) : OpenAI,
// ElevenLabs, Azure Speech, Google Cloud TTS.
//
// Authentification : header x-avy-idtoken (jeton Firebase ID). Adresse
// e-mail vérifiée exigée. Les moteurs payants exigent le plan Premium
// (ou l'admin) ; les comptes gratuits y ont un quota quotidien réduit.

import { NextRequest, NextResponse } from "next/server";
import { WebSocket } from "ws";
import crypto from "crypto";
import { generateSecMsGecV2, EDGE_TRUSTED_CLIENT_TOKEN } from "@/lib/edge-drm";
import { synthesizeWithKey, type PaidEngineId } from "@/lib/tts-keys";
import { requireUser, userPlan, enforceQuota, purgeBuckets } from "@/lib/server-auth";
import { cloneSpeak } from "@/lib/clone-server";
import { semitonesToEdgeHz } from "@/lib/edge-pitch";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TEXT = 1100;
// moteurs réservés au plan Premium : API à clé (coût pour l'administrateur)
// + AvyClone (calcul sur le serveur de clonage)
const PAID_ENGINES = new Set<string>(["openai", "elevenlabs", "azure", "gcloud", "avyclone"]);

interface TtsBody {
  engine?: string;
  text?: string;
  voice?: string;
  lang?: string;
  speed?: number;
  /** décalage de hauteur en demi-tons (Voicestudio — clonage vocal natif) */
  pitchSt?: number;
}

export async function POST(req: NextRequest) {
  let body: TtsBody;
  try {
    body = (await req.json()) as TtsBody;
  } catch {
    return NextResponse.json({ error: "Corps de requête invalide." }, { status: 400 });
  }

  /* ---- authentification (401/403) ---- */
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const engine = body.engine ?? "google";
  const text = (body.text ?? "").trim();
  const voice = (body.voice ?? "").trim();
  const lang = (body.lang ?? "fr").trim();
  const speed = typeof body.speed === "number" ? body.speed : 1;
  const pitchSt =
    typeof body.pitchSt === "number" ? Math.max(-12, Math.min(12, body.pitchSt)) : 0;

  if (!text) {
    return NextResponse.json({ error: "Aucun texte fourni." }, { status: 400 });
  }
  if (text.length > MAX_TEXT) {
    return NextResponse.json(
      { error: "Segment de texte trop long (max 1 100 caractères)." },
      { status: 400 }
    );
  }
  if (speed < 0.5 || speed > 2) {
    return NextResponse.json(
      { error: "Vitesse hors limites (0,5 à 2,0)." },
      { status: 400 }
    );
  }

  const isPaid = PAID_ENGINES.has(engine);

  /* ---- plan : moteurs payants réservés Premium/admin ---- */
  let premiumUser = user.admin;
  if (isPaid) {
    const idToken = req.headers.get("x-avy-idtoken")?.replace(/^Bearer\s+/i, "").trim() || "";
    const plan = await userPlan(user, idToken);
    if (plan !== "premium") {
      return NextResponse.json(
        {
          error:
            "Ce moteur vocal nécessite le plan Premium (1 399 FCFA/mois).",
        },
        { status: 402 }
      );
    }
    premiumUser = true;
  }

  /* ---- quotas anti-abus ---- */
  const quotaError = enforceQuota(user.uid, user.admin, text.length, isPaid, premiumUser);
  if (quotaError) return quotaError;
  purgeBuckets();

  try {
    switch (engine) {
      case "openai":
      case "elevenlabs":
      case "azure":
      case "gcloud": {
        const result = await synthesizeWithKey(
          engine as PaidEngineId,
          text,
          voice,
          lang,
          speed
        );
        if (!result.ok || !result.audio) {
          return NextResponse.json(
            { error: result.error ?? `Moteur ${engine} indisponible.` },
            { status: 502 }
          );
        }
        return new NextResponse(new Uint8Array(result.audio), {
          status: 200,
          headers: {
            "Content-Type": result.contentType,
            "Content-Length": String(result.audio.length),
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
      case "avyclone": {
        if (!voice) {
          return NextResponse.json({ error: "Aucune voix clonée sélectionnée." }, { status: 400 });
        }
        const out = await cloneSpeak(voice, text, lang);
        if (!out.ok) {
          return NextResponse.json(
            { error: out.error, code: out.voiceMissing ? "voice_missing" : "clone_error" },
            { status: out.voiceMissing ? 404 : out.status }
          );
        }
        return new NextResponse(new Uint8Array(out.audio), {
          status: 200,
          headers: {
            "Content-Type": out.contentType,
            "Content-Length": String(out.audio.length),
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
      case "zai":
        return await ttsZai(text, voice || "tongtong", speed);
      case "edge":
        return await ttsEdge(text, voice || "fr-FR-DeniseNeural", speed, pitchSt);
      case "google":
        return await ttsGoogle(text, lang || "fr");
      case "kokoro":
        // exécuté dans le navigateur : aucune synthèse côté serveur
        return NextResponse.json(
          { error: "Le moteur « Voix IA locale » s'exécute dans votre navigateur (aucun appel serveur)." },
          { status: 400 }
        );
      case "web":
        return NextResponse.json(
          { error: "Le moteur « Voix du navigateur » s'exécute localement (aucun appel serveur)." },
          { status: 400 }
        );
      default:
        return NextResponse.json(
          { error: `Moteur inconnu : ${engine}` },
          { status: 400 }
        );
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erreur inconnue";
    console.error(`[AVYLISTEN][TTS:${engine}]`, message);
    return NextResponse.json(
      { error: `Le moteur vocal ${engine} est indisponible (${message}).` },
      { status: 502 }
    );
  }
}

/* ---------- Z.ai (voix neuronales) — WAV ---------- */

async function ttsZai(text: string, voice: string, speed: number): Promise<NextResponse> {
  const ZAI = (await import("z-ai-web-dev-sdk")).default;
  const zai = await ZAI.create();
  const response = await zai.audio.tts.create({
    input: text,
    voice,
    speed,
    response_format: "wav",
    stream: false,
  });
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(new Uint8Array(arrayBuffer));
  if (!buffer.length) throw new Error("audio vide");
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
}

/* ---------- Microsoft Edge (voix neuronales Read Aloud) ---------- */

function escapeSsml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Formats de sortie : 96 kbit/s (nettement plus propre que 48 kbit/s, surtout
// sur les sifflantes) avec repli automatique si le service le refuse.
const EDGE_FORMAT_HI = "audio-24khz-96kbitrate-mono-mp3";
const EDGE_FORMAT_STD = "audio-24khz-48kbitrate-mono-mp3";
let edgeHiBlockedUntil = 0;

async function ttsEdge(
  text: string,
  voice: string,
  speed: number,
  pitchSt = 0
): Promise<NextResponse> {
  const rate = Math.max(-50, Math.min(100, Math.round((speed - 1) * 100)));
  const hz = semitonesToEdgeHz(voice, pitchSt);
  const ssml =
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
    `<voice name='${voice}'>` +
    `<prosody pitch='${hz >= 0 ? "+" : ""}${hz}Hz' rate='${rate >= 0 ? "+" : ""}${rate}%' volume='+0%'>` +
    `${escapeSsml(text)}` +
    `</prosody></voice></speak>`;

  let buffer: Buffer | null = null;
  if (Date.now() >= edgeHiBlockedUntil) {
    try {
      buffer = await edgeRequest(ssml, EDGE_FORMAT_HI);
    } catch {
      // le format haute qualité est refusé : on n'insiste pas pendant 30 min
      edgeHiBlockedUntil = Date.now() + 30 * 60_000;
    }
  }
  if (!buffer) buffer = await edgeRequest(ssml, EDGE_FORMAT_STD);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
}

function edgeRequest(ssml: string, outputFormat: string): Promise<Buffer> {
  const gec = generateSecMsGecV2(Date.now() / 1000);
  const muid = crypto.randomBytes(16).toString("hex").toUpperCase();
  const url =
    `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1` +
    `?TrustedClientToken=${EDGE_TRUSTED_CLIENT_TOKEN}` +
    `&ConnectionId=${crypto.randomUUID().replace(/-/g, "")}` +
    `&Sec-MS-GEC=${gec}` +
    `&Sec-MS-GEC-Version=2-143.0.3650.75`;

  return new Promise<Buffer>((resolve, reject) => {
    const ws = new WebSocket(url, {
      headers: {
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        "Accept-Encoding": "gzip, deflate, br, zstd",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0",
        Cookie: `muid=${muid}`,
      },
      handshakeTimeout: 12_000,
    });

    const audioChunks: Buffer[] = [];
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(failSafe);
      try {
        ws.close();
      } catch {
        /* ignoré */
      }
      fn();
    };
    const failSafe = setTimeout(() => finish(() => reject(new Error("délai dépassé"))), 20_000);

    ws.on("open", () => {
      ws.send(
        `X-Timestamp:${new Date().toISOString()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: {
                    sentenceBoundaryEnabled: "false",
                    wordBoundaryEnabled: "false",
                  },
                  outputFormat,
                },
              },
            },
          })
      );
      ws.send(
        `X-RequestId:${crypto.randomUUID().replace(/-/g, "")}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date().toISOString()}Z\r\nPath:ssml\r\n\r\n${ssml}`
      );
    });

    ws.on("message", (data: Buffer, isBinary: boolean) => {
      if (isBinary) {
        if (data.length < 2) return;
        const headerLength = data.readUInt16BE(0);
        if (headerLength > data.length) return;
        const audio = data.subarray(2 + headerLength);
        if (audio.length) audioChunks.push(audio);
      } else if (data.toString("utf-8").includes("Path:turn.end")) {
        finish(() => {
          const buffer = Buffer.concat(audioChunks);
          if (!buffer.length) reject(new Error("aucun audio reçu"));
          else resolve(buffer);
        });
      }
    });

    ws.on("error", (err: Error) => {
      finish(() => reject(new Error(err.message || "connexion échouée")));
    });
    ws.on("close", () => {
      // fermeture inattendue avant turn.end
      if (!audioChunks.length) {
        finish(() => reject(new Error("connexion fermée prématurément")));
      }
    });
  });
}

/* ---------- Google Translate TTS ---------- */

async function ttsGoogle(text: string, lang: string): Promise<NextResponse> {
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=" +
    encodeURIComponent(lang) +
    "&q=" +
    encodeURIComponent(text.slice(0, 200));
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      Referer: "https://translate.google.com/",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error("audio vide");
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function GET() {
  return NextResponse.json({
    service: "AVYLISTEN TTS",
    auth: "header x-avy-idtoken (jeton Firebase ID, adresse vérifiée)",
    engines: [
      "avyclone (clonage de voix IA open source, plan Premium)",
      "elevenlabs (payant, clé admin, plan Premium)",
      "openai (payant, clé admin, plan Premium)",
      "azure (payant, clé admin, plan Premium)",
      "gcloud (payant, clé admin, plan Premium)",
      "zai",
      "edge",
      "google",
      "kokoro (navigateur : aucune requête)",
      "web (navigateur : aucune requête)",
    ],
    hint: "POST { engine, text, voice, lang, speed }",
  });
}
