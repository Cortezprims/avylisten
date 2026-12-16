#!/usr/bin/env node
/**
 * AVYLISTEN — sonde de synthèse RÉELLE des voix neuronales Edge « Read Aloud ».
 *
 * Ouvre un WebSocket vers l'endpoint Read Aloud de Microsoft Edge avec exactement
 * la même séquence de messages que src/app/api/tts/route.ts (ttsEdge) :
 *   1. speech.config (outputFormat audio-24khz-48kbitrate-mono-mp3)
 *   2. Path:ssml  (<speak><voice><prosody pitch rate volume>)
 *   trames binaires = longueur d'en-tête big-endian (2 octets) + en-tête + audio MP3.
 *
 * Lecture seule sur l'application : n'écrit que sous .research/edge/
 * (probe.log, state.json, edge_voices.json, audio/*.mp3).
 *
 * Usage :
 *   node scripts/edge-voices-probe.mjs                      # run complet
 *   node scripts/edge-voices-probe.mjs --resume             # reprend depuis state.json
 *   node scripts/edge-voices-probe.mjs --only a,b,c         # restreindre aux voix listées
 *   node scripts/edge-voices-probe.mjs --phase voices       # voices,fallback,stability,dup,styles,rates,similarity,all
 *   node scripts/edge-voices-probe.mjs --out .research/edge/smoke
 *   node scripts/edge-voices-probe.mjs --docs .research/edge/ms-docs/language-support.html
 */

import { WebSocket } from "ws";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { generateSecMsGecV2, EDGE_TRUSTED_CLIENT_TOKEN } from "../src/lib/edge-drm.ts";

/* ------------------------------------------------------------------ */
/* Constantes (identiques à src/app/api/tts/route.ts)                  */
/* ------------------------------------------------------------------ */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WSS_BASE =
  "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const GEC_VERSION = "2-143.0.3650.75";
const OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const BITS_PER_SECOND = 48_000; // MP3 CBR 48 kbit/s => 6000 octets/s
const MSTTS_NS = "https://www.w3.org/2001/mstts";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
const MS_DOCS_URL =
  "https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts";

const USAGE = `Usage : node scripts/edge-voices-probe.mjs [options]
  --resume                 reprendre depuis state.json (ignore les voix déjà sondées)
  --phase <liste>          voices,fallback,stability,dup,styles,rates,similarity  (défaut : all)
  --only <v1,v2,...>       restreindre aux voix listées (témoins + candidates)
  --langs <fr,en,...>      restreindre les langues candidates
  --out <dossier>          dossier de sortie (défaut : .research/edge)
  --gap <ms>               délai entre requêtes (défaut : 400)
  --timeout <ms>           délai max par voix (défaut : 20000)
  --health-every <n>       contrôle témoin toutes les n candidates (défaut : 15)
  --no-audio               ne pas enregistrer les MP3
  --docs <fichier.html>    annoter genre/locale depuis la table Microsoft et réécrire le JSON
  --help                   cette aide`;

/* ------------------------------------------------------------------ */
/* Phrases de test (A = probe, B = confirmation des doublons)          */
/* ------------------------------------------------------------------ */

const SENTENCES_A = {
  fr: "Bonjour, voici un court exemple de synthèse vocale pour vérifier cette voix.",
  en: "Hello, this is a short sample of synthesized speech to check this voice.",
  es: "Hola, esta es una breve muestra de voz sintetizada para comprobar esta voz.",
  de: "Hallo, dies ist eine kurze Beispielausgabe synthetischer Sprache zur Prüfung dieser Stimme.",
  it: "Ciao, questo è un breve esempio di voce sintetizzata per verificare questa voce.",
  pt: "Olá, esta é uma breve amostra de voz sintetizada para verificar esta voz.",
  ar: "مرحباً، هذه عينة قصيرة من صوت مركّب للتحقق من هذا الصوت.",
};
const SENTENCES_B = {
  fr: "Le temps est magnifique aujourd'hui, allons nous promener au bord de la rivière.",
  en: "The weather is lovely today, so let's go for a walk along the river.",
  es: "El tiempo es magnífico hoy, así que vamos a dar un paseo junto al río.",
  de: "Das Wetter ist heute herrlich, lasst uns am Fluss spazieren gehen.",
  it: "Il tempo oggi è magnifico, andiamo a fare una passeggiata lungo il fiume.",
  pt: "O tempo está magnífico hoje, vamos dar um passeio à beira do rio.",
  ar: "الطقس رائع اليوم، لنذهب في نزهة على ضفة النهر.",
};
const SENTENCES_C = {
  fr: "Nous vous souhaitons une excellente journée et espérons vous revoir très bientôt.",
  en: "We wish you a wonderful day and hope to see you again very soon.",
  es: "Le deseamos un día maravilloso y esperamos verle de nuevo muy pronto.",
  de: "Wir wünschen Ihnen einen wunderbaren Tag und hoffen, Sie bald wiederzusehen.",
  it: "Vi auguriamo una giornata meravigliosa e speriamo di rivedervi molto presto.",
  pt: "Desejamos-lhe um dia maravilhoso e esperamos vê-lo novamente muito em breve.",
  ar: "نتمنى لكم يوماً رائعاً ونأمل أن نراكم مرة أخرى قريباً.",
};
// Une trame MP3 MPEG-2 Layer III à 24 kHz / 48 kbit/s = 144 octets = 24 ms.
const FRAME_BYTES = 144;

/* ------------------------------------------------------------------ */
/* Voix                                                                */
/* ------------------------------------------------------------------ */

// 17 voix déjà utilisées par l'application (témoins).
const CONTROLS = [
  ["fr-FR-DeniseNeural", "fr"],
  ["fr-FR-HenriNeural", "fr"],
  ["fr-FR-VivienneNeural", "fr"],
  ["en-US-AriaNeural", "en"],
  ["en-US-GuyNeural", "en"],
  ["en-US-JennyNeural", "en"],
  ["en-GB-SoniaNeural", "en"],
  ["es-ES-ElviraNeural", "es"],
  ["es-ES-AlvaroNeural", "es"],
  ["de-DE-KatjaNeural", "de"],
  ["de-DE-ConradNeural", "de"],
  ["it-IT-ElsaNeural", "it"],
  ["it-IT-DiegoNeural", "it"],
  ["pt-BR-FranciscaNeural", "pt"],
  ["pt-BR-AntonioNeural", "pt"],
  ["ar-SA-ZariyahNeural", "ar"],
  ["ar-SA-HamedNeural", "ar"],
];

// Voix candidates (classées par langue).
const CANDIDATES = {
  fr: [
    "fr-FR-RemyNeural", "fr-FR-JacquelineNeural", "fr-FR-LouiseNeural", "fr-FR-BrigitteNeural",
    "fr-FR-AlainNeural", "fr-FR-CelesteNeural", "fr-FR-ClaudeNeural", "fr-FR-CoralieNeural",
    "fr-FR-EloiseNeural", "fr-FR-JulietteNeural", "fr-FR-YvesNeural", "fr-FR-MathieuNeural",
    "fr-FR-BernardNeural", "fr-FR-DurvalNeural", "fr-FR-MarcelleNeural", "fr-FR-GeorgesNeural",
    "fr-FR-SimoneNeural", "fr-FR-CharlineNeural", "fr-BE-CharlineNeural", "fr-BE-GerardNeural",
    "fr-CA-SylvieNeural", "fr-CA-JeanNeural", "fr-CA-AntoineNeural", "fr-CA-ThierryNeural",
    "fr-CA-BrunoNeural", "fr-CH-ArianeNeural", "fr-CH-FabriceNeural", "fr-FR-VivienneMultilingualNeural",
    "fr-FR-RemyMultilingualNeural", "fr-FR-LucienMultilingualNeural",
  ],
  en: [
    "en-US-AndrewNeural", "en-US-EmmaNeural", "en-US-BrianNeural", "en-US-AvaNeural",
    "en-US-AvaMultilingualNeural", "en-US-AndrewMultilingualNeural", "en-US-EmmaMultilingualNeural",
    "en-US-BrianMultilingualNeural", "en-US-ChristopherNeural", "en-US-EricNeural",
    "en-US-MichelleNeural", "en-US-RogerNeural", "en-US-SteffanNeural", "en-GB-RyanNeural",
    "en-GB-LibbyNeural", "en-GB-ThomasNeural", "en-GB-MaisieNeural", "en-AU-NatashaNeural",
    "en-AU-WilliamNeural", "en-IE-EmilyNeural", "en-IN-NeerjaNeural", "en-IN-PrabhatNeural",
    "en-CA-ClaraNeural", "en-NZ-MollyNeural",
  ],
  es: [
    "es-ES-AbrilNeural", "es-ES-XimenaNeural", "es-ES-TristanNeural", "es-MX-DaliaNeural",
    "es-MX-JorgeNeural", "es-AR-ElenaNeural", "es-AR-TomasNeural", "es-CO-SalomeNeural",
    "es-CO-GonzaloNeural", "es-US-AlonsoNeural", "es-US-PalomaNeural", "es-CL-CatalinaNeural",
  ],
  de: [
    "de-DE-AmalaNeural", "de-DE-SeraphinaNeural", "de-DE-FlorianNeural", "de-DE-IngridNeural",
    "de-DE-KillianNeural", "de-DE-MichaelNeural", "de-DE-KatjaMultilingualNeural",
    "de-DE-SeraphinaMultilingualNeural", "de-AT-IngridNeural", "de-AT-JonasNeural",
    "de-CH-LeniNeural", "de-CH-JanNeural",
  ],
  it: [
    "it-IT-IsabellaNeural", "it-IT-BenignoNeural", "it-IT-CalimeroNeural", "it-IT-FiorellaNeural",
    "it-IT-GiuseppeNeural", "it-IT-PalmiraNeural", "it-IT-AlessioNeural", "it-IT-ElisabettaNeural",
    "it-IT-GiuseppeMultilingualNeural", "it-IT-IsabellaMultilingualNeural", "it-CH-GretaNeural",
  ],
  pt: [
    "pt-BR-BrendaNeural", "pt-BR-DonatoNeural", "pt-BR-ElzaNeural", "pt-BR-FabioNeural",
    "pt-BR-GiovannaNeural", "pt-BR-HumbertoNeural", "pt-BR-JulioNeural", "pt-BR-LeilaNeural",
    "pt-BR-LeticiaNeural", "pt-BR-ManuelaNeural", "pt-BR-NicolauNeural", "pt-BR-ThalitaNeural",
    "pt-BR-ValerioNeural", "pt-BR-YaraNeural", "pt-BR-AntonioMultilingualNeural",
    "pt-BR-ThalitaMultilingualNeural", "pt-PT-RaquelNeural", "pt-PT-DuarteNeural",
    "pt-PT-FernandaNeural", "pt-PT-HeliaNeural", "pt-PT-JulioNeural", "pt-PT-RaquelMultilingualNeural",
    "pt-PT-DuarteMultilingualNeural",
  ],
  ar: [
    "ar-EG-SalmaNeural", "ar-EG-ShakirNeural", "ar-SY-AminaNeural", "ar-SY-LaithNeural",
    "ar-AE-FatimaNeural", "ar-AE-HamdanNeural", "ar-SA-MariamNeural", "ar-QA-MoazNeural",
    "ar-KW-FahedNeural", "ar-BH-LailaNeural", "ar-IQ-RanaNeural", "ar-MA-MimounaNeural",
    "ar-MA-JamalNeural", "ar-TN-HediNeural", "ar-DZ-AminaNeural", "ar-LY-OmarNeural",
    "ar-SA-ZariyahMultilingualNeural", "ar-EG-SalmaMultilingualNeural", "ar-SY-AminaMultilingualNeural",
  ],
};

// Témoins négatifs : noms volontairement inexistantes, pour calibrer la
// signature d'échec « voix inconnue » (à distinguer du throttling).
const NEGATIVE_CONTROLS = [
  ["fr-FR-ZzBogusNeural", "fr"],
  ["en-US-ZzBogusNeural", "en"],
  ["de-DE-ZzBogusNeural", "de"],
];

const STYLE_VOICES = [
  "en-US-JennyNeural",
  "en-US-GuyNeural",
  "en-US-AriaNeural",
  "es-MX-DaliaNeural",
  "fr-FR-DeniseNeural",
];
const STYLE_VARIANTS = [
  { key: "none", style: null },
  { key: "none-again", style: null }, // répétition : stabilité des octets / du sha256
  { key: "ns-only", style: null, declareMstts: true }, // espace de noms déclaré, sans express-as
  { key: "cheerful", style: "cheerful", placement: "voice" },
  { key: "sad", style: "sad", placement: "voice" },
  { key: "whispering", style: "whispering", placement: "voice" },
  { key: "newscast", style: "newscast", placement: "voice" },
  { key: "customerservice", style: "customerservice", placement: "voice" },
  // imbrication alternative (express-as DANS prosody), pour robustesse
  { key: "cheerful@prosody", style: "cheerful", placement: "prosody" },
  { key: "sad@prosody", style: "sad", placement: "prosody" },
];

const RATE_VOICES = ["fr-FR-DeniseNeural", "en-US-JennyNeural"];
const RATE_VALUES = [-50, 0, 50, 100];
const FALLBACK_CONTROLS = ["en-US-AriaNeural", "en-US-GuyNeural", "en-US-JennyNeural"];
// stability = 2e synthèse (phrase B) de chaque voix OK ; similarity = comparaison
// waveform locale (ffmpeg) des paires de doublons confirmées.
const ALL_PHASES = ["voices", "fallback", "stability", "dup", "styles", "rates", "similarity"];

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

const { values: opts } = parseArgs({
  options: {
    out: { type: "string", default: path.join(ROOT, ".research", "edge") },
    resume: { type: "boolean", default: false },
    phase: { type: "string", default: "all" },
    only: { type: "string" },
    langs: { type: "string" },
    gap: { type: "string", default: "400" },
    timeout: { type: "string", default: "20000" },
    "health-every": { type: "string", default: "15" },
    "no-audio": { type: "boolean", default: false },
    docs: { type: "string" },
    help: { type: "boolean", default: false },
  },
});

const OUT_DIR = path.resolve(opts.out);
const STATE_FILE = path.join(OUT_DIR, "state.json");
const RESULT_FILE = path.join(OUT_DIR, "edge_voices.json");
const AUDIO_DIR = path.join(OUT_DIR, "audio");
const LOG_FILE = path.join(ROOT, ".research", "edge", "probe.log");
const GAP_MS = Number(opts.gap);
const TIMEOUT_MS = Number(opts.timeout);
const HEALTH_EVERY = Number(opts["health-every"]);
const SAVE_AUDIO = !opts["no-audio"];
const ONLY = opts.only
  ? new Set(opts.only.split(",").map((s) => s.trim()).filter(Boolean))
  : null;
const LANGS = opts.langs
  ? opts.langs.split(",").map((s) => s.trim()).filter(Boolean)
  : Object.keys(CANDIDATES);
const PHASES = new Set(opts.phase === "all" ? ALL_PHASES : opts.phase.split(",").map((s) => s.trim()).filter(Boolean));

function log(msg) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, `${line}\n`);
  } catch {
    /* journal impossible : on continue */
  }
}

const iso = () => new Date().toISOString();
const squash = (s, max = 300) =>
  String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const shortHash = (h) => (h ? `${h.slice(0, 12)}…` : "-");
const rateKey = (rate) => `${rate >= 0 ? "+" : ""}${rate}%`;
const sanitize = (name) => String(name).replace(/[^A-Za-z0-9._@-]/g, "_");

/* ------------------------------------------------------------------ */
/* SSML / MP3                                                          */
/* ------------------------------------------------------------------ */

function escapeSsml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Sans style (et sans declareMstts) => SSML identique à celui de ttsEdge.
function buildSsml({ text, voice, rate = 0, style = null, placement = "voice", declareMstts = false }) {
  const rateAttr = rateKey(rate);
  const escaped = escapeSsml(text);
  const prosody = `<prosody pitch='+0Hz' rate='${rateAttr}' volume='+0%'>${escaped}</prosody>`;
  let body;
  if (!style) {
    body = prosody;
  } else if (placement === "prosody") {
    body = `<prosody pitch='+0Hz' rate='${rateAttr}' volume='+0%'><mstts:express-as style="${style}">${escaped}</mstts:express-as></prosody>`;
  } else {
    body = `<mstts:express-as style="${style}">${prosody}</mstts:express-as>`;
  }
  const ns = style || declareMstts ? ` xmlns:mstts='${MSTTS_NS}'` : "";
  return (
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis'${ns} xml:lang='en-US'>` +
    `<voice name='${voice}'>${body}</voice></speak>`
  );
}

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

// Empreinte d'un audio vide : une synthèse sans audio a toujours un sha256
// (chaîne) dans le JSON, égal à cette valeur.
const EMPTY_SHA256 = sha256Hex(Buffer.alloc(0));

// Analyse des trames MPEG (Layer III) : vérifie que le flux est bien de l'audio
// et fournit une durée réelle (trames x échantillons par trame / fréquence).
function mp3Info(buf) {
  const V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  let i = 0;
  let id3 = false;
  if (buf.length >= 10 && buf.toString("latin1", 0, 3) === "ID3") {
    const size =
      ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    id3 = true;
    i = 10 + size;
  }
  let frames = 0;
  let samples = 0;
  let sampleRate = 0;
  let bitrate = 0;
  let mono = null;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) break;
    const ver = (buf[i + 1] >> 3) & 3;
    const layer = (buf[i + 1] >> 1) & 3;
    const bIdx = (buf[i + 2] >> 4) & 0xf;
    const sIdx = (buf[i + 2] >> 2) & 3;
    const pad = (buf[i + 2] >> 1) & 1;
    if (ver === 1 || layer !== 1 || bIdx === 0 || bIdx === 15 || sIdx === 3) break;
    const sr = SR[ver][sIdx];
    const br = (ver === 3 ? V1 : V2)[bIdx] * 1000;
    const spf = ver === 3 ? 1152 : 576;
    const size = Math.floor((spf / 8) * br / sr) + pad;
    if (size < 4) break;
    frames += 1;
    samples += spf;
    sampleRate = sr;
    bitrate = br;
    mono = ((buf[i + 3] >> 6) & 3) === 3;
    i += size;
  }
  const trailingBytes = buf.length - i;
  return {
    valid: frames > 0 && trailingBytes <= 4,
    frames,
    sampleRate,
    bitrate,
    mono,
    seconds: sampleRate ? Math.round((samples / sampleRate) * 1000) / 1000 : 0,
    id3,
    trailingBytes,
  };
}

/* ------------------------------------------------------------------ */
/* Une synthèse = un WebSocket (même séquence que l'application)       */
/* ------------------------------------------------------------------ */

function isSuccess(r) {
  return r.outcome === "audio" && r.bytes > 0 && r.mp3 !== null && r.mp3.valid;
}

function synthOnce({ text, voice, rate = 0, style = null, placement = "voice", declareMstts = false }) {
  const ssml = buildSsml({ text, voice, rate, style, placement, declareMstts });
  const timeoutMs = TIMEOUT_MS;
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const gec = generateSecMsGecV2(Date.now() / 1000);
    const muid = crypto.randomBytes(16).toString("hex").toUpperCase();
    const url =
      `${WSS_BASE}?TrustedClientToken=${EDGE_TRUSTED_CLIENT_TOKEN}` +
      `&ConnectionId=${crypto.randomUUID().replace(/-/g, "")}` +
      `&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${GEC_VERSION}`;

    const res = {
      outcome: null,
      bytes: 0,
      sha256: null,
      estSeconds: 0,
      mp3: null,
      headHex: null,
      closeCode: null,
      closeReason: null,
      error: null,
      httpStatus: null,
      httpBody: null,
      textFrames: [],
      binaryFrames: 0,
      binaryPaths: [],
      ms: 0,
      audio: null,
      ssml,
    };
    const audioChunks = [];
    let settled = false;
    let ws;

    try {
      ws = new WebSocket(url, {
        headers: {
          Pragma: "no-cache",
          "Cache-Control": "no-cache",
          Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
          "Accept-Encoding": "gzip, deflate, br, zstd",
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent": USER_AGENT,
          Cookie: `muid=${muid}`,
        },
        handshakeTimeout: Math.min(12_000, timeoutMs),
      });
    } catch (e) {
      res.outcome = "error";
      res.error = String(e?.message || e);
      res.ms = Date.now() - startedAt;
      resolve(res);
      return;
    }

    const timer = setTimeout(
      () => finish("timeout", `no turn.end within ${timeoutMs} ms`),
      timeoutMs
    );

    function finish(outcome, error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      res.outcome = outcome;
      res.ms = Date.now() - startedAt;
      if (error) res.error = error;
      res.sha256 = sha256Hex(audioChunks.length ? Buffer.concat(audioChunks) : Buffer.alloc(0));
      if (audioChunks.length) {
        res.audio = Buffer.concat(audioChunks);
        res.bytes = res.audio.length;
        res.mp3 = mp3Info(res.audio);
        res.estSeconds = Math.round((res.bytes * 8 / BITS_PER_SECOND) * 1000) / 1000;
        res.headHex = res.audio.subarray(0, 8).toString("hex");
      }
      try {
        ws.close();
      } catch {
        /* ignoré */
      }
      setTimeout(() => {
        try {
          ws.terminate();
        } catch {
          /* ignoré */
        }
      }, 300).unref();
      resolve(res);
    }

    ws.on("unexpected-response", (req, httpRes) => {
      res.httpStatus = httpRes.statusCode;
      const chunks = [];
      let complete = false;
      const done = () => {
        if (complete) return;
        complete = true;
        res.httpBody = squash(Buffer.concat(chunks).toString("utf-8"), 600);
        finish("http-error", `HTTP ${httpRes.statusCode}`);
      };
      httpRes.on("data", (d) => {
        if (chunks.reduce((n, c) => n + c.length, 0) < 8192) chunks.push(d);
      });
      httpRes.on("end", done);
      httpRes.on("error", done);
      httpRes.on("close", done);
      setTimeout(done, 2000).unref();
    });

    ws.on("error", (err) => {
      if (!settled) finish("error", err?.message || String(err));
    });

    ws.on("open", () => {
      if (settled) return;
      try {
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
                    outputFormat: OUTPUT_FORMAT,
                  },
                },
              },
            })
        );
        ws.send(
          `X-RequestId:${crypto.randomUUID().replace(/-/g, "")}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date().toISOString()}Z\r\nPath:ssml\r\n\r\n${ssml}`
        );
      } catch (e) {
        finish("error", e?.message || String(e));
      }
    });

    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        if (data.length < 2) return;
        const headerLength = data.readUInt16BE(0);
        if (headerLength > data.length) return;
        res.binaryFrames += 1;
        const header = data.subarray(2, 2 + headerLength).toString("utf-8");
        const m = header.match(/"Path"\s*:\s*"([^"]+)"/);
        const p = m ? m[1] : "?";
        if (!res.binaryPaths.includes(p)) res.binaryPaths.push(p);
        const audio = data.subarray(2 + headerLength);
        if (audio.length) audioChunks.push(audio);
        return;
      }
      const msg = data.toString("utf-8");
      const sep = msg.indexOf("\r\n\r\n");
      const head = sep >= 0 ? msg.slice(0, sep) : msg;
      const body = sep >= 0 ? msg.slice(sep + 4) : "";
      const pm = head.match(/Path:([^\r\n]+)/);
      const p = pm ? pm[1].trim() : "?";
      res.textFrames.push({ path: p, body: squash(body, 400) });
      if (p === "turn.end") {
        finish(audioChunks.length ? "audio" : "no-audio");
      }
    });

    ws.on("close", (code, reason) => {
      res.closeCode = code;
      res.closeReason = reason && reason.length ? reason.toString("utf-8") : "";
      if (settled) return;
      if (res.httpStatus != null) {
        // laisser le corps de la réponse HTTP arriver
        setTimeout(() => finish("http-error", `HTTP ${res.httpStatus}`), 1500).unref();
        return;
      }
      const why = `code ${code}${res.closeReason ? `, reason: "${res.closeReason}"` : ""}`;
      const paths = res.textFrames.map((f) => f.path).join(",");
      const received = audioChunks.reduce((n, c) => n + c.length, 0);
      if (received > 0) {
        finish("audio-truncated", `socket closed (${why}) before turn.end after ${received} audio bytes`);
      } else if (res.textFrames.length) {
        finish("closed-after-start", `socket closed (${why}) after frames [${paths}], 0 audio bytes`);
      } else {
        finish("closed-immediately", `socket closed (${why}) before any text frame`);
      }
    });
  });
}

// Toute requête est suivie du délai inter-requêtes (400 ms par défaut).
async function request(spec) {
  const r = await synthOnce(spec);
  await sleep(GAP_MS);
  return r;
}

function describe(r) {
  switch (r.outcome) {
    case "audio":
      return `audio ${r.bytes} B`;
    case "no-audio":
      return "turn.end received with 0 audio bytes";
    case "timeout":
      return `timeout after ${TIMEOUT_MS} ms (frames: ${r.textFrames.map((f) => f.path).join(",") || "none"}, audio ${r.bytes} B)`;
    case "http-error":
      return `HTTP ${r.httpStatus}${r.httpBody ? ` body="${r.httpBody.slice(0, 160)}"` : ""}`;
    default:
      return r.error || r.outcome || "error";
  }
}

// Échec évoquant un throttling (403 / fermeture immédiate / timeout / réseau).
function throttlingLike(r) {
  return ["timeout", "http-error", "error", "closed-immediately"].includes(r.outcome);
}

function attemptSummary(r) {
  return {
    ok: isSuccess(r),
    outcome: r.outcome,
    bytes: r.bytes,
    ms: r.ms,
    error: r.error,
    closeCode: r.closeCode,
    closeReason: r.closeReason,
    httpStatus: r.httpStatus,
    summary: describe(r),
  };
}

/* ------------------------------------------------------------------ */
/* État persistant (reprise possible)                                  */
/* ------------------------------------------------------------------ */

let state = null;

function newState() {
  return {
    startedAt: iso(),
    settings: {},
    controls: {},
    voices: {},
    negative: {},
    health: [],
    dupPairs: [],
    dupConfirm: {},
    fallbackChecks: {},
    styles: {},
    rates: {},
    stability: {},
    similarity: null,
    docs: null,
    events: { throttling: [], aborts: [] },
  };
}

function saveState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
}

function loadState(force) {
  if (force && fs.existsSync(STATE_FILE)) {
    state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    const base = newState();
    for (const k of Object.keys(base)) if (state[k] === undefined) state[k] = base[k];
    log(
      `resumed state: ${Object.keys(state.controls).length} controls, ${Object.keys(state.voices).length} candidates already probed`
    );
  } else {
    state = newState();
  }
  state.settings = {
    endpoint: `${WSS_BASE}?TrustedClientToken=…&Sec-MS-GEC=…&Sec-MS-GEC-Version=${GEC_VERSION}`,
    outputFormat: OUTPUT_FORMAT,
    xmlLang: "en-US",
    gapMs: GAP_MS,
    timeoutMs: TIMEOUT_MS,
    retryWaitMs: "5000-10000 (throttling-like failure) / 1000 (other failure)",
    sentenceA: SENTENCES_A,
    sentenceB: SENTENCES_B,
    sentenceC: SENTENCES_C,
  };
}

function saveAudioFile(subdir, name, audio) {
  try {
    fs.mkdirSync(path.join(AUDIO_DIR, subdir), { recursive: true });
    fs.writeFileSync(path.join(AUDIO_DIR, subdir, `${name}.mp3`), audio);
  } catch {
    /* optionnel */
  }
}

function langOfVoice(voice) {
  const ctl = CONTROLS.find(([v]) => v === voice);
  if (ctl) return ctl[1];
  for (const [lang, list] of Object.entries(CANDIDATES)) {
    if (list.includes(voice)) return lang;
  }
  return voice.slice(0, 2);
}

function findEntry(voice) {
  return state.controls[voice] || state.voices[voice] || state.negative[voice] || null;
}

function recordThrottling(voice, purpose, attempt, r) {
  state.events.throttling.push({
    at: iso(),
    purpose,
    voice,
    attempt,
    outcome: r.outcome,
    error: squash(r.error, 200),
    httpStatus: r.httpStatus,
    closeCode: r.closeCode,
    ms: r.ms,
  });
}

/* ------------------------------------------------------------------ */
/* Probe : 1 tentative + (1 reprise si échec) + contrôle de santé      */
/* ------------------------------------------------------------------ */

let controlCursor = 0;
let healthCursor = 0;
let consecutiveControlFailures = 0;
// Classes de rejet explicite du serveur (1007 + motif, après turn.start) dont
// on a déjà vérifié qu'un témoin réussissait juste après.
const verifiedRejections = new Set();

function rejectionClass(r) {
  if (r.outcome !== "closed-after-start" || r.closeCode !== 1007 || !r.closeReason) return null;
  return r.closeReason.replace(/Unsupported voice .*?\./, "Unsupported voice <name>.");
}

// Témoins connus comme fonctionnels (validés dans la phase voices). Un témoin
// mort (p. ex. retiré par Microsoft) ne doit pas servir de sonde de santé.
function healthyControls() {
  const ok = CONTROLS.filter(([voice]) => state.controls[voice]?.ok);
  return ok.length > 0 ? ok : CONTROLS;
}

function abortIfEndpointDead(voice, reason) {
  if (consecutiveControlFailures < 3) return false;
  state.events.aborts.push({ at: iso(), voice, reason });
  saveState();
  throw new Error(`ABORT: control voices fail repeatedly (${reason}) -> endpoint down or throttled`);
}

async function runProbe({
  voice,
  lang,
  text,
  textKind = "A",
  rate = 0,
  style = null,
  placement = "voice",
  declareMstts = false,
  purpose,
  audioName,
}) {
  const spec = { text, voice, rate, style, placement, declareMstts };
  const attempts = [];
  let r = await request(spec);
  attempts.push(attemptSummary(r));
  if (!isSuccess(r)) {
    const throttling = throttlingLike(r);
    if (throttling) recordThrottling(voice, purpose, 1, r);
    const waitMs = throttling ? 5000 + Math.floor(Math.random() * 5000) : 1000;
    log(`  retry ${voice} in ${waitMs} ms (attempt 1: ${describe(r)})`);
    await sleep(waitMs);
    r = await request(spec);
    attempts.push(attemptSummary(r));
    if (throttlingLike(r)) recordThrottling(voice, purpose, 2, r);
  }
  const out = {
    voice,
    lang,
    textKind,
    purpose,
    rate,
    style,
    placement,
    declareMstts,
    ssml: r.ssml,
    ok: isSuccess(r),
    bytes: r.bytes,
    estSeconds: r.estSeconds,
    sha256: r.sha256,
    mp3: r.mp3,
    headHex: r.headHex,
    outcome: r.outcome,
    closeCode: r.closeCode,
    closeReason: r.closeReason,
    error: r.error,
    httpStatus: r.httpStatus,
    httpBody: r.httpBody,
    textFrames: r.textFrames,
    binaryFrames: r.binaryFrames,
    binaryPaths: r.binaryPaths,
    ms: r.ms,
    attempts,
  };
  if (attempts.length > 1) {
    out.note = out.ok
      ? `recovered on attempt 2 (attempt 1: ${attempts[0].summary})`
      : `failed on attempt 1 (${attempts[0].summary}) and attempt 2 (${attempts[1].summary})`;
  }
  if (out.ok && SAVE_AUDIO) {
    saveAudioFile(purpose, audioName ?? sanitize(voice), r.audio);
  }
  if (!out.ok) {
    // Le serveur refuse-t-il cette voix précise, ou nous limite-t-il ? On rejoue
    // un témoin juste après pour trancher (sauf rejet explicite déjà vérifié).
    const cls = rejectionClass(out);
    if (cls === null || !verifiedRejections.has(cls)) {
      const pool = healthyControls();
      const ctl = pool[controlCursor % pool.length];
      controlCursor += 1;
      const c = await request({ text: SENTENCES_A[ctl[1]], voice: ctl[0] });
      const base = state.controls[ctl[0]];
      out.controlAfterFailure = {
        voice: ctl[0],
        ok: isSuccess(c),
        bytes: c.bytes,
        outcome: c.outcome,
        error: squash(c.error, 200),
        httpStatus: c.httpStatus,
        sameHashAsControl: base ? base.sha256 === c.sha256 : null,
        sameBytesAsControl: base ? base.bytes === c.bytes : null,
      };
      if (out.controlAfterFailure.ok) {
        consecutiveControlFailures = 0;
        if (cls !== null) verifiedRejections.add(cls);
      } else {
        consecutiveControlFailures += 1;
      }
      abortIfEndpointDead(voice, "control probe failed after a failed voice");
    }
  }
  return out;
}

function logResult(phase, r) {
  const frames = r.textFrames.map((f) => f.path).join("|") || "-";
  const extra =
    (r.style ? ` style=${r.style}@${r.placement}` : "") +
    (r.declareMstts ? " +xmlns:mstts" : "") +
    (r.purpose === "rates" ? ` rate=${rateKey(r.rate)}` : "");
  if (r.ok) {
    log(
      `[${phase}] ${r.voice} (${r.lang})${extra}: OK audio ${r.bytes} B = ${r.estSeconds} s est ` +
        `(${r.mp3.frames} MP3 frames = ${r.mp3.seconds} s decoded, ${r.mp3.sampleRate} Hz ${r.mp3.bitrate / 1000} kbit/s mono=${r.mp3.mono}), ` +
        `sha256=${shortHash(r.sha256)}, text frames=${frames}, binary frames=${r.binaryFrames}, ${r.ms} ms` +
        (r.attempts.length > 1 ? `, attempts=${r.attempts.length}` : "")
    );
  } else {
    log(
      `[${phase}] ${r.voice} (${r.lang})${extra}: FAIL outcome=${r.outcome} :: ${r.error} | text frames=${frames}, ` +
        `attempts=${r.attempts.length}` +
        (r.controlAfterFailure
          ? ` | control ${r.controlAfterFailure.voice} right after: ${r.controlAfterFailure.ok ? "OK" : "FAIL"}`
          : "")
    );
    for (const f of r.textFrames) log(`    text frame ${f.path}: ${f.body || "(empty)"}`);
    log(`    ssml sent: ${r.ssml}`);
  }
}

async function healthCheck(reason) {
  const pool = healthyControls();
  const ctl = pool[healthCursor % pool.length];
  healthCursor += 1;
  const c = await request({ text: SENTENCES_A[ctl[1]], voice: ctl[0] });
  const base = state.controls[ctl[0]];
  const rec = {
    at: iso(),
    reason,
    voice: ctl[0],
    ok: isSuccess(c),
    bytes: c.bytes,
    sha256: c.sha256,
    sameHashAsControl: base ? c.sha256 === base.sha256 : null,
    sameBytesAsControl: base ? base.bytes === c.bytes : null,
    outcome: c.outcome,
    error: squash(c.error, 200),
    httpStatus: c.httpStatus,
  };
  state.health.push(rec);
  saveState();
  log(
    `[health] ${ctl[0]} -> ${describe(c)}; same byte count as first control probe: ${rec.sameBytesAsControl}; same sha256: ${rec.sameHashAsControl}` +
      (rec.sameBytesAsControl === false ? "  <-- BYTE COUNT NOT STABLE" : "")
  );
  if (rec.ok) consecutiveControlFailures = 0;
  else consecutiveControlFailures += 1;
  abortIfEndpointDead(ctl[0], "periodic control probe failed");
  return rec;
}

/* ------------------------------------------------------------------ */
/* Phases                                                              */
/* ------------------------------------------------------------------ */

async function phaseVoices() {
  const items = [];
  for (const [voice, lang] of CONTROLS) items.push({ voice, lang, kind: "control" });
  for (const lang of LANGS) {
    for (const voice of CANDIDATES[lang]) items.push({ voice, lang, kind: "candidate" });
  }
  for (const [voice, lang] of NEGATIVE_CONTROLS) items.push({ voice, lang, kind: "negative" });
  let candidatesSinceHealth = 0;
  for (const item of items) {
    if (ONLY && !ONLY.has(item.voice)) continue;
    const bucket =
      item.kind === "control" ? state.controls : item.kind === "candidate" ? state.voices : state.negative;
    if (bucket[item.voice]) continue; // déjà fait (reprise)
    const r = await runProbe({
      voice: item.voice,
      lang: item.lang,
      text: SENTENCES_A[item.lang],
      textKind: "A",
      purpose: "voices",
    });
    bucket[item.voice] = r;
    saveState();
    logResult("voices", r);
    if (item.kind === "candidate" && !ONLY && ++candidatesSinceHealth >= HEALTH_EVERY) {
      candidatesSinceHealth = 0;
      await healthCheck("periodic");
    }
  }
  if (!ONLY) await healthCheck("end-of-voices");
}

function allSentenceA() {
  return [
    ...Object.values(state.controls),
    ...Object.values(state.voices),
    ...Object.values(state.negative),
  ].filter((e) => e.purpose === "voices" && e.textKind === "A");
}

// Une voix inconnue remplacée silencieusement par la voix par défaut de
// xml:lang ('en-US') échapperait à la comparaison intra-langue : on rejoue donc
// la phrase A de chaque langue avec les 3 témoins en-US.
async function phaseFallback() {
  for (const lang of LANGS) {
    state.fallbackChecks[lang] ||= {};
    for (const voice of FALLBACK_CONTROLS) {
      if (state.fallbackChecks[lang][voice]) continue;
      const r = await runProbe({
        voice,
        lang: "en",
        text: SENTENCES_A[lang],
        textKind: `A:${lang}`,
        purpose: "fallback",
        audioName: `${lang}.${sanitize(voice)}`,
      });
      state.fallbackChecks[lang][voice] = r;
    saveState();
    logResult("fallback", r);
    }
  }
}

// Fiabilité : chaque voix ayant réussi est resynthétisée avec la phrase B. Une
// voix qui ne réussit qu'une fois sur deux (fermetures 1006 intermittentes
// observées sur certaines voix) est signalée « instable » sans être retirée.
async function phaseStability() {
  const targets = allSentenceA()
    .filter((e) => e.ok)
    .map((e) => e.voice)
    .filter((v) => !ONLY || ONLY.has(v));
  log(`[stability] second synthesis (sentence B) for ${targets.length} working voice(s)`);
  for (const voice of targets) {
    if (state.stability[voice]) continue; // déjà fait (reprise)
    const lang = langOfVoice(voice);
    const cached = state.dupConfirm[`${voice}|B|native`];
    let r;
    if (cached?.ok) {
      r = {
        ok: true,
        bytes: cached.bytes,
        estSeconds: cached.estSeconds,
        outcome: cached.outcome,
        error: "",
        attempts: cached.attempts.map((a) => a.summary),
        ms: cached.ms,
        reusedFrom: "dup",
      };
    } else {
      const s = await runProbe({
        voice,
        lang,
        text: SENTENCES_B[lang],
        textKind: "B",
        purpose: "stability",
        audioName: `${sanitize(voice)}.B`,
      });
      r = {
        ok: s.ok,
        bytes: s.bytes,
        estSeconds: s.estSeconds,
        outcome: s.outcome,
        error: s.error,
        attempts: s.attempts.map((a) => a.summary),
        ms: s.ms,
        reusedFrom: null,
      };
    }
    state.stability[voice] = r;
    saveState();
    log(
      `[stability] ${voice} (${lang}) sentence B: ${r.ok ? `OK audio ${r.bytes} B = ${r.estSeconds} s` : `FAIL ${r.error}`}` +
        `${r.reusedFrom ? ` [reuse of the duplicate-phase synthesis]` : ""}, attempts=${r.attempts.length}, ${r.ms} ms`
    );
  }
  const done = Object.values(state.stability);
  log(
    `[stability] ${done.filter((r) => r.ok).length}/${done.length} second syntheses OK; failed: ${Object.entries(state.stability).filter(([, r]) => !r.ok).map(([v]) => v).join(", ") || "none"}`
  );
}

async function confirmSynth(voice, sentenceKey, sentenceLang, foreign = false) {
  const id = `${voice}|${sentenceKey}|${foreign ? sentenceLang : "native"}`;
  if (!state.dupConfirm[id]) {
    // La phase stability a déjà synthétisé la phrase B de cette voix : on
    // réutilise ce résultat au lieu de refaire une requête.
    const st = sentenceKey === "B" && !foreign ? state.stability[voice] : null;
    if (st?.ok) {
      state.dupConfirm[id] = {
        voice,
        lang: langOfVoice(voice),
        textKind: "B",
        purpose: "stability",
        ok: true,
        bytes: st.bytes,
        estSeconds: st.estSeconds,
        outcome: st.outcome,
        error: "",
        attempts: st.attempts.map((summary) => ({ summary })),
        ms: st.ms,
        reusedFrom: "stability",
      };
    }
  }
  if (!state.dupConfirm[id]) {
    const text = (sentenceKey === "B" ? SENTENCES_B : SENTENCES_C)[sentenceLang];
    const r = await runProbe({
      voice,
      lang: langOfVoice(voice),
      text,
      textKind: `${sentenceKey}${foreign ? `:${sentenceLang}` : ""}`,
      purpose: "dup",
      audioName: `${sanitize(voice)}.${sentenceKey}${foreign ? `.${sentenceLang}` : ""}`,
    });
    state.dupConfirm[id] = r;
    saveState();
    logResult("dup", r);
  }
  return state.dupConfirm[id];
}

// Détection des doublons (« voix remplacée par un défaut »). Sur cet endpoint le
// sha256 n'est PAS reproductible (même SSML => même nombre d'octets, octets
// différents) : on compare donc le nombre d'octets pour la phrase A, puis on
// confirme avec deux autres phrases (B, C). Une coïncidence de durée entre deux
// voix distinctes ne survit quasiment jamais à la 2e phrase.
async function phaseDuplicates() {
  // Une confirmation échouée pour une raison autre qu'un rejet explicite de la
  // voix (fermeture 1006 intermittente) est rejouée lors d'une reprise.
  for (const [id, r] of Object.entries(state.dupConfirm)) {
    if (!r.ok && rejectionClass(r) === null) delete state.dupConfirm[id];
  }
  const okA = allSentenceA().filter((e) => e.ok);
  const byBytes = {};
  for (const e of okA) (byBytes[e.bytes] ||= []).push(e.voice);
  const pairs = [];
  const push = (p) => {
    const exists = pairs.some(
      (q) =>
        q.sentenceLang === p.sentenceLang &&
        ((q.a === p.a && q.b === p.b) || (q.a === p.b && q.b === p.a))
    );
    if (!exists) pairs.push({ ...p, bytes: {}, ok: {}, equalOn: ["A"], open: true, note: "" });
  };
  for (const [bytes, voices] of Object.entries(byBytes)) {
    if (voices.length < 2) continue;
    for (let i = 0; i < voices.length; i += 1) {
      for (let j = i + 1; j < voices.length; j += 1) {
        // Deux voix de langues différentes lisent deux phrases différentes :
        // un même nombre d'octets n'est qu'une coïncidence sans objet.
        if (langOfVoice(voices[i]) !== langOfVoice(voices[j])) continue;
        push({
          kind: "same-language",
          a: voices[i],
          b: voices[j],
          sentenceLang: langOfVoice(voices[i]),
          bForeign: false,
          bytesA: Number(bytes),
        });
      }
    }
  }
  // Témoins en-US lisant la phrase A des autres langues.
  for (const [lang, byVoice] of Object.entries(state.fallbackChecks)) {
    if (lang === "en") continue;
    for (const [cv, r] of Object.entries(byVoice)) {
      if (!r.ok) continue;
      for (const e of okA) {
        if (e.lang !== lang || e.voice === cv || e.bytes !== r.bytes) continue;
        push({
          kind: "control-reading-foreign-sentence",
          a: e.voice,
          b: cv,
          sentenceLang: lang,
          bForeign: true,
          bytesA: r.bytes,
        });
      }
    }
  }
  log(`[dup] ${pairs.length} pair(s) of voices with the SAME byte count for sentence A`);
  for (const p of pairs) {
    log(`[dup] ${p.bytesA} B: ${p.a} == ${p.b}${p.bForeign ? ` (control voice reading the ${p.sentenceLang} sentence)` : ""}`);
  }
  for (const key of ["B", "C"]) {
    for (const p of pairs.filter((x) => x.open)) {
      const ra = await confirmSynth(p.a, key, p.sentenceLang, false);
      const rb = await confirmSynth(p.b, key, p.sentenceLang, p.bForeign);
      p.bytes[key] = { a: ra?.bytes ?? null, b: rb?.bytes ?? null };
      p.ok[key] = { a: Boolean(ra?.ok), b: Boolean(rb?.ok) };
      if (!ra?.ok || !rb?.ok) {
        p.open = false;
        p.unresolved = true;
        p.note = `confirmation failed on sentence ${key} (${ra?.ok ? "ok" : ra?.outcome} / ${rb?.ok ? "ok" : rb?.outcome})`;
      } else if (Math.abs(ra.bytes - rb.bytes) <= FRAME_BYTES) {
        p.equalOn.push(key);
      } else {
        p.open = false;
        p.note = `different byte counts on sentence ${key}: ${p.a} ${ra.bytes} B vs ${p.b} ${rb.bytes} B -> coincidence, not a duplicate`;
      }
      log(`[dup] ${p.a} vs ${p.b} on sentence ${key}: ${ra?.bytes ?? "-"} vs ${rb?.bytes ?? "-"} B -> ${p.open ? "STILL EQUAL" : "DIFFERENT"}`);
    }
  }
  for (const bucket of [state.controls, state.voices, state.negative]) {
    for (const e of Object.values(bucket)) delete e.sameBytes;
  }
  for (const p of pairs) {
    p.status =
      p.equalOn.length === 3 ? "equal-on-A-B-C" : p.equalOn.length === 2 ? "equal-on-A-B" : "equal-on-A-only";
    for (const [voice, other, mine, theirs] of [
      [p.a, p.b, "a", "b"],
      [p.b, p.a, "b", "a"],
    ]) {
      const e = findEntry(voice);
      if (!e) continue;
      (e.sameBytes ||= []).push({
        voice: other,
        sentenceLang: p.sentenceLang,
        kind: p.kind,
        status: p.status,
        bytesA: p.bytesA,
        bytesB: p.bytes.B ? { mine: p.bytes.B[mine], other: p.bytes.B[theirs] } : null,
        bytesC: p.bytes.C ? { mine: p.bytes.C[mine], other: p.bytes.C[theirs] } : null,
        note: p.note,
      });
    }
  }
  state.dupPairs = pairs;
  saveState();
  const confirmed = pairs.filter((p) => p.status === "equal-on-A-B-C");
  log(`[dup] confirmed duplicates (equal on A, B and C): ${confirmed.length}; coincidences (equal on A only): ${pairs.filter((p) => p.status === "equal-on-A-only").length}`);
}

async function phaseStyles() {
  for (const voice of STYLE_VOICES) {
    const lang = langOfVoice(voice);
    state.styles[voice] ||= {};
    for (const v of STYLE_VARIANTS) {
      if (state.styles[voice][v.key]) continue;
      const r = await runProbe({
        voice,
        lang,
        text: SENTENCES_A[lang],
        textKind: "A",
        style: v.style,
        placement: v.placement || "voice",
        declareMstts: Boolean(v.declareMstts),
        purpose: "styles",
        audioName: `${sanitize(voice)}.${sanitize(v.key)}`,
      });
      state.styles[voice][v.key] = r;
      saveState();
      logResult("styles", r);
    }
  }
}

async function phaseRates() {
  for (const voice of RATE_VOICES) {
    const lang = langOfVoice(voice);
    state.rates[voice] ||= {};
    for (const rate of RATE_VALUES) {
      const key = rateKey(rate);
      if (state.rates[voice][key]) continue;
      const r = await runProbe({
        voice,
        lang,
        text: SENTENCES_A[lang],
        textKind: rate === 0 ? "A" : `A@${key}`,
        rate,
        purpose: "rates",
        audioName: `${sanitize(voice)}.${sanitize(key)}`,
      });
      state.rates[voice][key] = r;
      saveState();
      logResult("rates", r);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Similitude waveform des doublons confirmés (comparaison locale)      */
/* ------------------------------------------------------------------ */

const PCM_RATE = 24000;

// Décode un MP3 en PCM mono 24 kHz float32 (sortie brute de ffmpeg).
function decodePcm(file) {
  const buf = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      file,
      "-f",
      "f32le",
      "-acodec",
      "pcm_f32le",
      "-ac",
      "1",
      "-ar",
      String(PCM_RATE),
      "-",
    ],
    { maxBuffer: 1 << 28 }
  );
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Float32Array(ab);
}

// Corrélation croisée normalisée maximale (retard de +/- maxLagMs), calculée
// sur le signal sous-échantillonné d'un facteur `step`. 1.0 = même waveform.
function maxCorrelation(a, b, maxLagMs = 15, step = 3) {
  const decimate = (s) => {
    const out = new Float32Array(Math.ceil(s.length / step));
    for (let i = 0; i < out.length; i += 1) out[i] = s[i * step];
    return out;
  };
  const x = decimate(a);
  const y = decimate(b);
  const maxLag = Math.round(((maxLagMs / 1000) * PCM_RATE) / step);
  let best = -2;
  let bestLag = 0;
  for (let lag = -maxLag; lag <= maxLag; lag += 1) {
    const i0 = Math.max(0, -lag);
    const i1 = Math.min(x.length, y.length - lag);
    if (i1 - i0 < 1000) continue;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = i0; i < i1; i += 1) {
      const u = x[i];
      const v = y[i + lag];
      sxy += u * v;
      sxx += u * u;
      syy += v * v;
    }
    const c = sxy / Math.sqrt(sxx * syy || 1);
    if (c > best) {
      best = c;
      bestLag = lag;
    }
  }
  return {
    corr: Number(best.toFixed(4)),
    lagMs: Number(((bestLag * step * 1000) / PCM_RATE).toFixed(2)),
    secondsA: Number((a.length / PCM_RATE).toFixed(3)),
    secondsB: Number((b.length / PCM_RATE).toFixed(3)),
  };
}

// Fichier audio enregistré d'une voix pour une phrase (A, B ou C).
function audioFileFor(voice, key) {
  const base = sanitize(voice);
  const candidates =
    key === "A"
      ? [path.join(AUDIO_DIR, "voices", `${base}.mp3`)]
      : key === "B"
        ? [
            path.join(AUDIO_DIR, "dup", `${base}.B.mp3`),
            path.join(AUDIO_DIR, "stability", `${base}.B.mp3`),
          ]
        : [path.join(AUDIO_DIR, "dup", `${base}.C.mp3`)];
  return candidates.find((f) => fs.existsSync(f)) || null;
}

// Deux voix peuvent avoir la même durée par coïncidence ; si c'est la même voix
// sous un autre nom, le waveform lui aussi est identique. On calibre avec des
// répétitions de la même voix (attendu ~1.0) et des voix distinctes de la même
// langue (attendu faible). Aucune requête réseau : fichiers MP3 déjà enregistrés.
function phaseSimilarity() {
  const confirmed = state.dupPairs.filter((p) => p.status === "equal-on-A-B-C");
  if (!confirmed.length) {
    log("[similarity] no confirmed duplicate pair -> nothing to compare");
    return;
  }
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    log("[similarity] ffmpeg not available -> waveform comparison skipped");
    return;
  }
  const cache = new Map();
  const pcm = (file) => {
    if (!cache.has(file)) cache.set(file, decodePcm(file));
    return cache.get(file);
  };
  const compareFiles = (fa, fb) => maxCorrelation(pcm(fa), pcm(fb));

  const calibration = [];
  for (const voice of STYLE_VOICES) {
    const a = path.join(AUDIO_DIR, "styles", `${sanitize(voice)}.none.mp3`);
    const b = path.join(AUDIO_DIR, "styles", `${sanitize(voice)}.none-again.mp3`);
    if (fs.existsSync(a) && fs.existsSync(b)) {
      calibration.push({ voice, sources: "styles: none vs none-again", ...compareFiles(a, b) });
    }
  }
  for (const voice of RATE_VOICES) {
    const a = audioFileFor(voice, "A");
    const b = path.join(AUDIO_DIR, "rates", `${sanitize(voice)}.${sanitize(rateKey(0))}.mp3`);
    if (a && fs.existsSync(b)) {
      calibration.push({ voice, sources: "voices (sentence A) vs rates +0%", ...compareFiles(a, b) });
    }
  }
  const sameVoice = calibration.map((c) => c.corr);

  // Groupes de noms renvoyant au même audio (union des paires confirmées).
  const parent = new Map();
  const find = (v) => {
    if (!parent.has(v)) parent.set(v, v);
    let root = v;
    while (parent.get(root) !== root) root = parent.get(root);
    parent.set(v, root);
    return root;
  };
  for (const p of confirmed) parent.set(find(p.a), find(p.b));
  const byRoot = new Map();
  for (const v of [...parent.keys()].sort()) {
    const root = find(v);
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push(v);
  }

  const groups = [];
  for (const voices of [...byRoot.values()].map((vs) => vs.sort())) {
    const lang = langOfVoice(voices[0]);
    const primary = voices.find((v) => state.controls[v]) || voices[0];
    const comparisons = {};
    for (const m of voices.filter((v) => v !== primary)) {
      comparisons[m] = {};
      for (const key of ["A", "B", "C"]) {
        const fa = audioFileFor(primary, key);
        const fb = audioFileFor(m, key);
        if (fa && fb) {
          const c = compareFiles(fa, fb);
          // Corrélation faible : s'assure que ce n'est pas le même audio
          // décalé (recherche grossière à +/- 1 s).
          if (c.corr < 0.5) {
            const wide = maxCorrelation(pcm(fa), pcm(fb), 1000, 8);
            c.wideSearch = { windowMs: 1000, maxCorr: wide.corr, lagMs: wide.lagMs };
          }
          comparisons[m][key] = c;
        }
      }
    }
    const others = [];
    const fa = audioFileFor(primary, "A");
    for (const e of allSentenceA()) {
      if (!e.ok || e.lang !== lang || voices.includes(e.voice)) continue;
      const fb = audioFileFor(e.voice, "A");
      if (fa && fb) others.push({ voice: e.voice, ...compareFiles(fa, fb) });
    }
    others.sort((p, q) => q.corr - p.corr);
    const corrs = Object.values(comparisons).flatMap((c) => Object.values(c).map((x) => x.corr));
    const wide = Object.values(comparisons).flatMap((c) =>
      Object.values(c).map((x) => x.wideSearch?.maxCorr ?? 0)
    );
    const minCorr = corrs.length ? Math.min(...corrs) : null;
    const maxWide = wide.length ? Math.max(...wide) : null;
    const maxOther = others[0] || null;
    let verdict = "inconclusive";
    if (minCorr !== null && minCorr >= 0.9 && (!maxOther || maxOther.corr <= minCorr - 0.2)) {
      verdict = "same-voice";
    } else if (
      minCorr !== null &&
      maxOther &&
      minCorr < 0.5 &&
      maxWide < 0.5 &&
      maxOther.corr > minCorr
    ) {
      verdict = "different-voices-same-length";
    }
    const group = { lang, voices, primary, comparisons, minCorr, maxWideSearchCorr: maxWide, maxOther, verdict };
    groups.push(group);
    const fmt = (m) =>
      Object.entries(comparisons[m])
        .map(([k, c]) => `${k}=${c.corr}${c.wideSearch ? ` (wide max ${c.wideSearch.maxCorr})` : ""}`)
        .join(" ");
    log(
      `[similarity] ${voices.join(" == ")} (${lang}): waveform correlation with ${primary}: ${voices.filter((v) => v !== primary).map((m) => `${m} [${fmt(m)}]`).join("; ")} | most similar OTHER ${lang} voice: ${maxOther ? `${maxOther.voice} ${maxOther.corr}` : "n/a"} -> ${verdict}`
    );
  }
  log(
    `[similarity] calibration: same voice synthesized twice = ${sameVoice.join(", ") || "n/a"}`
  );
  state.similarity = {
    computedAt: iso(),
    method:
      "MP3 files decoded with ffmpeg to 24 kHz mono PCM; maximum normalised cross-correlation (+/- 15 ms). Same voice synthesized twice gives about 1.0; distinct voices give a much lower value.",
    calibration: {
      sameVoiceRepeats: calibration,
      minSameVoiceRepeat: sameVoice.length ? Math.min(...sameVoice) : null,
    },
    verdictRule:
      "same-voice: every common sentence >= 0.90 and at least 0.20 above the most similar other voice of the same language; different-voices-same-length: < 0.50 on a sentence, also < 0.50 in a +/- 1 s search, while another voice scores higher; otherwise inconclusive.",
    groups,
  };
  saveState();
}

/* ------------------------------------------------------------------ */
/* Résultat JSON                                                       */
/* ------------------------------------------------------------------ */

function noteFor(e) {
  const notes = [];
  if (e.attempts.length > 1) {
    notes.push(
      e.ok
        ? `recovered on attempt 2 (attempt 1: ${e.attempts[0].summary})`
        : `attempt 1: ${e.attempts[0].summary}`
    );
  }
  if (!e.ok) {
    const parts = [];
    if (e.attempts.length < 2) parts.push(`attempt 1: ${e.attempts[0].summary}`);
    parts.push(`attempt ${e.attempts.length}: ${e.attempts[e.attempts.length - 1].summary}`);
    if (e.controlAfterFailure) {
      parts.push(
        e.controlAfterFailure.ok
          ? `control ${e.controlAfterFailure.voice} succeeded right after -> voice-specific failure`
          : `control ${e.controlAfterFailure.voice} ALSO failed right after (${e.controlAfterFailure.error || e.controlAfterFailure.outcome}) -> endpoint-wide problem (throttling/outage), result not conclusive`
      );
    }
    notes.push(parts.join("; "));
  }
  if (e.ok && e.bytes < 2000) notes.push("TINY AUDIO (< 2 KB)");
  const group = state.similarity?.groups.find((g) => g.voices.includes(e.voice));
  const dup = (e.sameBytes || []).filter((s) => s.status === "equal-on-A-B-C");
  const dupNames = dup.map(labelSameBytes).join(", ");
  const fmtCorr = (c) => Object.entries(c).map(([k, x]) => `${k}=${x.corr}`).join(" ");
  if (group?.verdict === "different-voices-same-length") {
    notes.push(
      `same byte count as ${dupNames} on sentences A, B and C, but DIFFERENT waveforms (correlation ${group.minCorr}) -> distinct voices that merely have the same length`
    );
  } else if (group?.verdict === "same-voice") {
    const mine = e.voice !== group.primary ? group.comparisons[e.voice] : null;
    const other = group.maxOther ? `${group.maxOther.voice} ${group.maxOther.corr}` : "n/a";
    notes.push(
      mine
        ? `SAME VOICE AS ${group.primary}: identical byte count on sentences A, B and C and waveform correlation ${fmtCorr(mine)} (most similar other ${group.lang} voice: ${other}) -> alias of an existing voice, not a new voice`
        : `ALIASES of this voice: ${group
            .voices.filter((v) => v !== group.primary)
            .map((m) => `${m} (waveform correlation ${fmtCorr(group.comparisons[m])})`)
            .join(", ")} -> same audio under another name`
    );
  } else if (dup.length) {
    notes.push(
      `POSSIBLE DUPLICATE: same byte count as ${dupNames} on sentences A, B and C -> probably the same/default voice`
    );
  }
  for (const s of (e.sameBytes || []).filter((x) => x.status !== "equal-on-A-B-C")) {
    notes.push(
      `same byte count (${s.bytesA} B) as ${labelSameBytes(s)} on sentence${s.status === "equal-on-A-B" ? "s A and B" : " A only"}: ${s.note || s.status}`
    );
  }
  const st = state.stability[e.voice];
  if (st && !st.ok) {
    notes.push(
      `UNSTABLE: second synthesis (sentence B) failed (${st.error}); the voice produced audio only once`
    );
  }
  return notes.join("; ");
}

function labelSameBytes(s) {
  return `${s.voice}${s.kind === "control-reading-foreign-sentence" ? ` (control voice reading the ${s.sentenceLang} sentence)` : ""}`;
}

function entry(e, control) {
  const out = {
    lang: e.lang,
    ok: e.ok,
    bytes: e.bytes,
    estSeconds: e.estSeconds,
    note: noteFor(e),
    control,
    sha256: e.sha256 ?? EMPTY_SHA256,
    mp3Seconds: e.mp3 ? e.mp3.seconds : 0,
    outcome: e.outcome,
    attempts: e.attempts.length,
    textFrames: e.textFrames.map((f) => f.path),
    responseFrames: e.textFrames.filter((f) => f.path === "response").map((f) => f.body),
  };
  if (!e.ok) {
    out.error = e.error;
    out.closeCode = e.closeCode;
    out.closeReason = e.closeReason;
    if (e.httpStatus !== null) out.httpStatus = e.httpStatus;
    out.controlAfterFailure = e.controlAfterFailure;
  }
  if (e.sameBytes?.length) out.sameBytesAs = e.sameBytes;
  const st = state.stability[e.voice];
  if (st) {
    out.secondSynthesis = { sentence: "B", ok: st.ok, bytes: st.bytes, estSeconds: st.estSeconds };
    if (!st.ok) out.secondSynthesis.error = st.error;
  }
  if (!control && e.ok) {
    if (e.gender) out.gender = e.gender;
    if (e.locale) out.locale = e.locale;
  }
  if (e.msDocsFound !== undefined) out.inMsDocsTable = e.msDocsFound;
  return out;
}

function finalize() {
  const voices = {};
  for (const [name, e] of Object.entries(state.controls)) voices[name] = entry(e, true);
  for (const [name, e] of Object.entries(state.voices)) voices[name] = entry(e, false);

  const styles = {};
  const styleAnalysis = {};
  for (const [voice, variants] of Object.entries(state.styles)) {
    styles[voice] = {};
    const none = variants.none;
    const again = variants["none-again"];
    const nsOnly = variants["ns-only"];
    const base = findEntry(voice);
    // Le sha256 n'étant pas reproductible sur cet endpoint, « ignoré » = même
    // nombre d'octets que « none », « appliqué » = nombre d'octets différent.
    const analysis = {
      repeat:
        none?.ok && again?.ok
          ? { bytes: [none.bytes, again.bytes], sameBytes: none.bytes === again.bytes, sameSha256: none.sha256 === again.sha256 }
          : null,
      sameBytesAsVoicesPhase: none?.ok && base?.ok && base.textKind === "A" ? base.bytes === none.bytes : null,
      namespaceDeclaredOnly: nsOnly ? { ok: nsOnly.ok, bytes: nsOnly.bytes, error: nsOnly.ok ? null : nsOnly.error } : null,
      ignored: [],
      different: [],
      errored: {},
      msDocsStyles: base?.msDocsStyles ?? null,
    };
    for (const [key, r] of Object.entries(variants)) {
      styles[voice][key] = {
        bytes: r.bytes,
        sha256: r.sha256 ?? EMPTY_SHA256,
        estSeconds: r.estSeconds,
        outcome: r.outcome,
      };
      if (!r.ok) styles[voice][key].error = r.error;
      if (!r.style) continue;
      if (!r.ok) analysis.errored[key] = r.error;
      else if (none?.ok && r.bytes === none.bytes) analysis.ignored.push(key);
      else analysis.different.push(key);
    }
    styleAnalysis[voice] = analysis;
  }

  const rates = {};
  const rateAnalysis = {};
  for (const [voice, byRate] of Object.entries(state.rates)) {
    rates[voice] = {};
    const base = findEntry(voice);
    const analysis = {
      baselineBytes: base?.ok ? base.bytes : null,
      plus0SameBytesAsBaseline: null,
      durationsDecreaseWithRate: null,
    };
    const zero = byRate["+0%"];
    if (base?.ok && base.textKind === "A" && zero?.ok) {
      analysis.plus0SameBytesAsBaseline = base.bytes === zero.bytes;
    }
    const secs = RATE_VALUES.map((v) => byRate[rateKey(v)]?.estSeconds ?? null);
    if (secs.every((s) => s !== null)) {
      analysis.durationsDecreaseWithRate = secs[0] > secs[1] && secs[1] > secs[2] && secs[2] > secs[3];
    }
    rateAnalysis[voice] = analysis;
    for (const key of Object.keys(byRate)) {
      const r = byRate[key];
      rates[voice][key] = {
        bytes: r.bytes,
        estSeconds: r.estSeconds,
        sha256: r.sha256 ?? EMPTY_SHA256,
        mp3Seconds: r.mp3 ? r.mp3.seconds : 0,
      };
      if (!r.ok) {
        rates[voice][key].ok = false;
        rates[voice][key].error = r.error;
      }
    }
  }

  // Reproductibilité : toutes les répétitions d'un même (voix, phrase, SSML).
  const det = { checks: 0, sameBytes: 0, differentBytes: 0, sameSha256: 0, differentSha256: 0 };
  const compare = (a, b) => {
    if (!a?.ok || !b?.ok) return;
    det.checks += 1;
    if (a.bytes === b.bytes) det.sameBytes += 1;
    else det.differentBytes += 1;
    if (a.sha256 === b.sha256) det.sameSha256 += 1;
    else det.differentSha256 += 1;
  };
  for (const h of state.health) {
    const base = state.controls[h.voice];
    compare(base ? { ok: true, sha256: base.sha256, bytes: base.bytes } : null, h);
  }
  for (const variants of Object.values(state.styles)) compare(variants.none, variants["none-again"]);
  for (const [voice, byRate] of Object.entries(state.rates)) {
    const base = findEntry(voice);
    if (base?.textKind === "A") compare(base, byRate["+0%"]);
  }
  for (const r of Object.values(state.fallbackChecks.en || {})) compare(state.controls[r.voice], r);

  const all = [
    ...Object.values(state.controls),
    ...Object.values(state.voices),
    ...Object.values(state.negative),
  ];
  const caf = all.filter((e) => e.controlAfterFailure);
  const thr = state.events.throttling;
  const result = {
    testedAt: state.startedAt,
    voices,
    styles,
    rates,
    styleAnalysis,
    rateAnalysis,
    duplicates: {
      method:
        "Same byte count for sentence A (48 kbit/s CBR MP3), then confirmed with sentences B and C (+/- 1 MP3 frame). The sha256 is recorded but is not reproducible on this endpoint.",
      pairs: state.dupPairs,
      confirmed: state.dupPairs.filter((p) => p.status === "equal-on-A-B-C"),
      coincidences: state.dupPairs.filter((p) => p.status !== "equal-on-A-B-C" && !p.unresolved),
      unresolved: state.dupPairs.filter((p) => p.status !== "equal-on-A-B-C" && p.unresolved),
      waveform: state.similarity,
    },
    stability: {
      method:
        "Every voice that produced audio on sentence A was synthesized a second time with sentence B (same retry rule). ok stays true if audio was received at least once; secondSynthesis tells whether the repeat worked.",
      tested: Object.keys(state.stability).length,
      ok: Object.values(state.stability).filter((r) => r.ok).length,
      failed: Object.entries(state.stability)
        .filter(([, r]) => !r.ok)
        .map(([voice, r]) => ({ voice, error: r.error, attempts: r.attempts.map((a) => a.summary) })),
    },
    fallbackChecks: Object.fromEntries(
      Object.entries(state.fallbackChecks).map(([lang, byVoice]) => [
        lang,
        Object.fromEntries(
          Object.entries(byVoice).map(([voice, r]) => [
            voice,
            { bytes: r.bytes, sha256: r.sha256 ?? EMPTY_SHA256, ok: r.ok },
          ])
        ),
      ])
    ),
    meta: {
      endpoint: state.settings.endpoint,
      outputFormat: OUTPUT_FORMAT,
      settings: { gapMs: GAP_MS, timeoutMs: TIMEOUT_MS, xmlLang: "en-US" },
      sentences: { A: SENTENCES_A, B: SENTENCES_B, C: SENTENCES_C },
      totals: {
        controls: Object.keys(state.controls).length,
        controlsOk: Object.values(state.controls).filter((e) => e.ok).length,
        candidates: Object.keys(state.voices).length,
        candidatesOk: Object.values(state.voices).filter((e) => e.ok).length,
      },
      reproducibility: det,
      hashNote:
        det.checks > 0 && det.sameSha256 === 0 && det.sameBytes === det.checks
          ? "The endpoint is not byte-reproducible: the same SSML synthesized twice gives the SAME byte count but a DIFFERENT sha256. Only byte counts (and durations) can be compared between syntheses; equal sha256 is never expected."
          : "See reproducibility counters.",
      throttling: {
        throttlingLikeFailures: thr.length,
        http403: thr.filter((t) => t.httpStatus === 403).length,
        http429: thr.filter((t) => t.httpStatus === 429).length,
        immediateCloses: thr.filter((t) => t.outcome === "closed-immediately").length,
        timeouts: thr.filter((t) => t.outcome === "timeout").length,
        networkErrors: thr.filter((t) => t.outcome === "error").length,
        firstAt: thr[0]?.at ?? null,
        lastAt: thr[thr.length - 1]?.at ?? null,
        recoveredOnRetry: all.filter((e) => e.ok && e.attempts.length > 1).length,
        failedTwice: all.filter((e) => !e.ok && e.attempts.length > 1).length,
        controlAfterFailure: {
          controlOk_voiceSpecific: caf.filter((c) => c.controlAfterFailure.ok).length,
          controlFailed_endpointWide: caf.filter((c) => !c.controlAfterFailure.ok).length,
        },
        aborts: state.events.aborts,
        events: thr,
      },
      healthChecks: state.health,
      negativeControls: Object.fromEntries(
        Object.entries(state.negative).map(([name, e]) => [
          name,
          {
            ok: e.ok,
            outcome: e.outcome,
            error: e.error,
            closeCode: e.closeCode,
            closeReason: e.closeReason,
            attempts: e.attempts.map((a) => a.summary),
          },
        ])
      ),
      msDocs: state.docs,
    },
  };
  fs.writeFileSync(RESULT_FILE, `${JSON.stringify(result, null, 1)}\n`);
  log(`wrote ${RESULT_FILE}`);
  return result;
}

function printSummary() {
  const byLang = {};
  for (const e of Object.values(state.voices)) {
    const s = (byLang[e.lang] ||= { ok: [], fail: [] });
    (e.ok ? s.ok : s.fail).push(e.voice);
  }
  for (const [lang, s] of Object.entries(byLang)) {
    log(
      `[summary] ${lang}: ${s.ok.length} OK / ${s.ok.length + s.fail.length} candidates; FAIL: ${s.fail.join(", ") || "none"}`
    );
  }
  log(`[summary] controls OK: ${Object.values(state.controls).filter((e) => e.ok).length}/${Object.keys(state.controls).length}`);
  const unstable = Object.entries(state.stability).filter(([, r]) => !r.ok).map(([v]) => v);
  if (Object.keys(state.stability).length) {
    log(
      `[summary] second synthesis: ${Object.values(state.stability).filter((r) => r.ok).length}/${Object.keys(state.stability).length} OK; unstable voices: ${unstable.join(", ") || "none"}`
    );
  }
}

/* ------------------------------------------------------------------ */
/* Table publique Microsoft (genre / locale)                           */
/* ------------------------------------------------------------------ */

function decodeHtml(s) {
  return String(s)
    .replace(/<sup[\s\S]*?<\/sup>/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// La table TTS de la page a la forme :
//   <tr><td><code>fr-CA</code></td><td>French (Canada)</td><td>Standard</td>
//       <td><code>fr-CA-AntoineNeural</code><sup>2</sup> (Male)</td><td>styles…</td>…
function parseMsDocs(htmlPath) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  const map = new Map();
  for (const row of rows) {
    const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/g) || [];
    if (cells.length < 4) continue;
    const texts = cells.map(decodeHtml);
    for (let ci = 0; ci < cells.length; ci++) {
      // "(Female)" / "(Male)" / "(Female, Child)" — le suffixe est conservé.
      const m = cells[ci].match(
        /<code>([A-Za-z]{2,3}-[A-Za-z]{2,4}-[A-Za-z0-9:._-]+?)<\/code>(?:<sup>[\s\S]*?<\/sup>)?\s*\((Female|Male)(?:,\s*([^)]+))?\)/
      );
      if (!m) continue;
      const shortName = m[1];
      const locale = (cells[0].match(/<code>([^<]+)<\/code>/) || [])[1] || null;
      const info = {
        gender: m[2],
        roleSuffix: m[3] || "",
        locale,
        language: texts[1] || null,
        type: texts[2] || null,
        styles: texts[ci + 1] || "",
      };
      if (!map.has(shortName)) map.set(shortName, { ...info, occurrences: 1 });
      else map.get(shortName).occurrences += 1;
    }
  }
  return map;
}

function docsPhase() {
  if (!fs.existsSync(opts.docs)) throw new Error(`docs file not found: ${opts.docs}`);
  const map = parseMsDocs(opts.docs);
  // Table telle qu'analysée (pièce justificative), à côté des résultats.
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, "ms_voices_table.json"),
    `${JSON.stringify(Object.fromEntries(map), null, 1)}\n`
  );
  loadState(true);
  let found = 0;
  let annotated = 0;
  for (const [bucket, isControl] of [
    [state.controls, true],
    [state.voices, false],
    [state.negative, false],
  ]) {
    for (const [name, e] of Object.entries(bucket)) {
      const info = map.get(name);
      for (const k of ["gender", "locale", "msDocsLanguage", "msDocsType", "msDocsStyles"]) delete e[k];
      e.msDocsFound = Boolean(info);
      if (!info) continue;
      found += 1;
      Object.assign(e, {
        gender: info.gender,
        locale: info.locale,
        msDocsLanguage: info.language,
        msDocsType: info.type,
        msDocsStyles: info.styles,
      });
      if (!isControl && e.ok) annotated += 1;
    }
  }
  state.docs = {
    source: MS_DOCS_URL,
    file: path.resolve(opts.docs),
    fileMtime: fs.statSync(opts.docs).mtime.toISOString(),
    voicesParsed: map.size,
    probedVoicesFoundInTable: found,
    newWorkingVoicesAnnotated: annotated,
  };
  saveState();
  finalize();
  log(`[docs] ${map.size} voices parsed from the Microsoft table; ${found} probed voices found; ${annotated} new working voices annotated`);
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  log(
    `=== run start pid=${process.pid} phases=${[...PHASES].join(",")} only=${opts.only ?? "-"} out=${OUT_DIR} resume=${opts.resume} ===`
  );
  if (opts.docs) {
    docsPhase();
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  loadState(Boolean(opts.resume));
  saveState();
  const run = {
    voices: phaseVoices,
    fallback: phaseFallback,
    stability: phaseStability,
    dup: phaseDuplicates,
    styles: phaseStyles,
    rates: phaseRates,
    similarity: phaseSimilarity,
  };
  for (const phase of ALL_PHASES) {
    if (PHASES.has(phase)) await run[phase]();
  }
  finalize();
  printSummary();
  log("=== run end ===");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    log(`FATAL ${err?.stack || err}`);
    try {
      if (state) finalize();
    } catch {
      /* rien d'autre à faire */
    }
    process.exit(1);
  });
