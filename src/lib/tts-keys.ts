// AVYLISTEN — Canal des clés API des moteurs TTS payants.
// L'administrateur enregistre ses clés (OpenAI, ElevenLabs, Azure, Google
// Cloud) dans l'espace administrateur ; elles sont persistées dans le
// dossier data/ du serveur (fichier tts-keys.json) et ne transitent
// jamais côté client.
//
// Cycle de vie : l'admin colle une clé → POST /api/admin/keys → le serveur
// teste immédiatement la clé contre un mini-texte → si OK, le moteur est
// activé dans /api/tts et devient disponible dans l'application.

import fs from "fs";
import path from "path";

/* ---------- types ---------- */

export type PaidEngineId = "openai" | "elevenlabs" | "azure" | "gcloud";

export interface TtsKeyRecord {
  engine: PaidEngineId;
  /** clé API (ou JSON de service account pour Google Cloud) */
  apiKey: string;
  /** région Azure (ex: francecentral) — optionnel */
  region?: string;
  label?: string;
  addedAt: number;
  updatedAt: number;
  /** statut de la dernière vérification */
  status: "active" | "error" | "unverified";
  lastError?: string;
  verifiedAt?: number;
}

export interface TtsKeyPublicInfo {
  engine: PaidEngineId;
  hasKey: boolean;
  status: TtsKeyRecord["status"];
  label?: string;
  region?: string;
  addedAt?: number;
  verifiedAt?: number;
  lastError?: string;
  /** clé masquée pour affichage admin : sk-…4f2a */
  maskedKey?: string;
}

/* ---------- stockage serveur (data/tts-keys.json) ---------- */

const DATA_DIR =
  process.env.AVY_DATA_DIR && process.env.AVY_DATA_DIR.trim()
    ? process.env.AVY_DATA_DIR
    : path.join(process.cwd(), "data");

const KEYS_FILE = path.join(DATA_DIR, "tts-keys.json");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readAll(): Record<string, TtsKeyRecord> {
  try {
    ensureDataDir();
    if (!fs.existsSync(KEYS_FILE)) return {};
    const raw = fs.readFileSync(KEYS_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, TtsKeyRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, TtsKeyRecord>) {
  ensureDataDir();
  fs.writeFileSync(KEYS_FILE, JSON.stringify(map, null, 2), "utf-8");
}

export function getKey(engine: PaidEngineId): TtsKeyRecord | null {
  return readAll()[engine] ?? null;
}

export function listKeys(): TtsKeyRecord[] {
  const map = readAll();
  return Object.values(map);
}

/** Version « publique » : ne divulgue jamais la clé complète. */
export function listKeysPublic(): TtsKeyPublicInfo[] {
  return listKeys().map((k) => ({
    engine: k.engine,
    hasKey: true,
    status: k.status,
    label: k.label,
    region: k.region,
    addedAt: k.addedAt,
    verifiedAt: k.verifiedAt,
    lastError: k.lastError,
    maskedKey: maskKey(k.apiKey),
  }));
}

export function maskKey(key: string): string {
  const k = key.trim();
  if (k.length <= 8) return "••••••••";
  // JSON de service account : ne rien montrer du contenu
  if (k.startsWith("{")) return "{service-account…}";
  return `${k.slice(0, Math.min(6, k.length))}…${k.slice(-4)}`;
}

export function saveKey(
  engine: PaidEngineId,
  apiKey: string,
  extra?: { region?: string; label?: string }
): TtsKeyRecord {
  const map = readAll();
  const existing = map[engine];
  const record: TtsKeyRecord = {
    engine,
    apiKey: apiKey.trim(),
    region: extra?.region?.trim() || existing?.region,
    label: extra?.label?.trim() || existing?.label,
    addedAt: existing?.addedAt ?? Date.now(),
    updatedAt: Date.now(),
    status: "unverified",
  };
  map[engine] = record;
  writeAll(map);
  return record;
}

export function deleteKey(engine: PaidEngineId): boolean {
  const map = readAll();
  if (!map[engine]) return false;
  delete map[engine];
  writeAll(map);
  return true;
}

export function setStatus(
  engine: PaidEngineId,
  status: TtsKeyRecord["status"],
  lastError?: string
): void {
  const map = readAll();
  const rec = map[engine];
  if (!rec) return;
  rec.status = status;
  rec.lastError = lastError;
  if (status === "active") {
    rec.verifiedAt = Date.now();
    rec.lastError = undefined;
  }
  map[engine] = rec;
  writeAll(map);
}

/* ---------- vérification d'une clé (test réel de synthèse) ---------- */

/**
 * Teste une clé en générant réellement un court audio.
 * Retourne null si la clé fonctionne, sinon le message d'erreur.
 */
export async function verifyKey(
  engine: PaidEngineId,
  apiKey: string,
  region?: string
): Promise<string | null> {
  const sample = "Bonjour";
  try {
    switch (engine) {
      case "openai": {
        const res = await fetch("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o-mini-tts",
            voice: "alloy",
            input: sample,
            response_format: "mp3",
          }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) {
          const detail = await safeError(res);
          return `OpenAI a refusé la clé (HTTP ${res.status})${detail ? ` : ${detail}` : ""}`;
        }
        return null;
      }
      case "elevenlabs": {
        const res = await fetch(
          "https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM",
          {
            method: "POST",
            headers: {
              "xi-api-key": apiKey,
              "Content-Type": "application/json",
              Accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text: sample,
              model_id: "eleven_multilingual_v2",
              voice_settings: { stability: 0.4, similarity_boost: 0.7 },
            }),
            signal: AbortSignal.timeout(30_000),
          }
        );
        if (!res.ok) {
          const detail = await safeError(res);
          return `ElevenLabs a refusé la clé (HTTP ${res.status})${detail ? ` : ${detail}` : ""}`;
        }
        return null;
      }
      case "azure": {
        const region_ = (region || "francecentral").trim();
        const res = await fetch(
          `https://${region_}.tts.speech.microsoft.com/cognitiveservices/v1`,
          {
            method: "POST",
            headers: {
              "Ocp-Apim-Subscription-Key": apiKey,
              "Content-Type": "application/ssml+xml",
              "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
              "Speech-Service-Region": region_,
            },
            body: `<speak version='1.0' xml:lang='fr-FR'><voice name='fr-FR-DeniseNeural'>${sample}</voice></speak>`,
            signal: AbortSignal.timeout(30_000),
          }
        );
        if (!res.ok) {
          const detail = await safeError(res);
          return `Azure a refusé la clé (HTTP ${res.status})${detail ? ` : ${detail}` : ""} — vérifiez la région (${region_})`;
        }
        return null;
      }
      case "gcloud": {
        // clé = JSON de service account → échange contre un jeton OAuth2
        const token = await gcloudAccessToken(apiKey);
        if (token instanceof Error) return token.message;
        const res = await fetch(
          "https://texttospeech.googleapis.com/v1/text:synthesize",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              input: { text: sample },
              voice: { languageCode: "fr-FR" },
              audioConfig: { audioEncoding: "MP3" },
            }),
            signal: AbortSignal.timeout(30_000),
          }
        );
        if (!res.ok) {
          const detail = await safeError(res);
          return `Google Cloud a refusé la clé (HTTP ${res.status})${detail ? ` : ${detail}` : ""}`;
        }
        return null;
      }
    }
  } catch (e) {
    return e instanceof Error ? e.message : "Erreur réseau inconnue";
  }
}

async function safeError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string; error?: { message?: string } };
    return data?.error?.message || data?.message || "";
  } catch {
    return "";
  }
}

/* ---------- Google Cloud : échange service account → access token ---------- */

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

function b64url(input: string | Uint8Array): string {
  const buf =
    typeof input === "string"
      ? new TextEncoder().encode(input)
      : new Uint8Array(input);
  let binary = "";
  for (const byte of buf) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function cryptoSign(privateKeyPem: string, data: string): Promise<string> {
  const pem = privateKeyPem.replace(/\\n/g, "\n");
  const header = "-----BEGIN PRIVATE KEY-----";
  const footer = "-----END PRIVATE KEY-----";
  const b64 = pem
    .substring(pem.indexOf(header) + header.length, pem.indexOf(footer))
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    new TextEncoder().encode(data)
  );
  return b64url(new Uint8Array(signature));
}

/** Échange le service account contre un access token OAuth2. */
export async function gcloudAccessToken(saJson: string): Promise<string | Error> {
  try {
    const sa = JSON.parse(saJson) as ServiceAccount;
    if (!sa.client_email || !sa.private_key) {
      return new Error("JSON de service account invalide (client_email / private_key manquants)");
    }
    const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = b64url(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/cloud-platform",
        aud: tokenUri,
        iat: now,
        exp: now + 3600,
      })
    );
    const signInput = `${header}.${claims}`;
    const signature = await cryptoSign(sa.private_key, signInput);
    const jwt = `${signInput}.${signature}`;

    const res = await fetch(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      return new Error(`Échange de jeton Google échoué (HTTP ${res.status})`);
    }
    const data = (await res.json()) as { access_token?: string };
    if (!data.access_token) return new Error("Aucun access token retourné par Google");
    return data.access_token;
  } catch (e) {
    return e instanceof Error ? e : new Error("Service account illisible");
  }
}

/* ---------- synthèse avec les clés enregistrées ---------- */

export interface PaidSynthesisResult {
  ok: boolean;
  contentType: string;
  audio: Buffer | null;
  error?: string;
}

/** Génère de l'audio via le moteur payant demandé, avec sa clé enregistrée. */
export async function synthesizeWithKey(
  engine: PaidEngineId,
  text: string,
  voice: string,
  lang: string,
  speed: number
): Promise<PaidSynthesisResult> {
  const record = getKey(engine);
  if (!record || !record.apiKey) {
    return {
      ok: false,
      contentType: "",
      audio: null,
      error: `Aucune clé API configurée pour ${engine} (ajoutez-la dans l'espace administrateur).`,
    };
  }

  try {
    switch (engine) {
      case "openai":
        return await synthOpenAI(record.apiKey, text, voice || "alloy", speed);
      case "elevenlabs":
        return await synthElevenLabs(record.apiKey, text, voice, lang, speed);
      case "azure":
        return await synthAzure(record.apiKey, record.region, text, voice, lang, speed);
      case "gcloud":
        return await synthGCloud(record.apiKey, text, voice, lang, speed);
    }
  } catch (e) {
    return {
      ok: false,
      contentType: "",
      audio: null,
      error: e instanceof Error ? e.message : "Erreur de synthèse",
    };
  }
}

/* ---------- OpenAI ---------- */

async function synthOpenAI(
  apiKey: string,
  text: string,
  voice: string,
  speed: number
): Promise<PaidSynthesisResult> {
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice,
      input: text,
      speed: Math.min(4, Math.max(0.25, speed)),
      response_format: "mp3",
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    return { ok: false, contentType: "", audio: null, error: await errorMessage(res, "OpenAI") };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) return { ok: false, contentType: "", audio: null, error: "Audio OpenAI vide" };
  return { ok: true, contentType: "audio/mpeg", audio: buf };
}

/* ---------- ElevenLabs ---------- */

async function synthElevenLabs(
  apiKey: string,
  text: string,
  voice: string,
  lang: string,
  speed: number
): Promise<PaidSynthesisResult> {
  const voiceId = voice || "21m00Tcm4TlvDq8ikWAM";
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.75,
          speed: Math.min(1.2, Math.max(0.7, speed)),
        },
      }),
      signal: AbortSignal.timeout(90_000),
    }
  );
  if (!res.ok) {
    return { ok: false, contentType: "", audio: null, error: await errorMessage(res, "ElevenLabs") };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) return { ok: false, contentType: "", audio: null, error: "Audio ElevenLabs vide" };
  return { ok: true, contentType: "audio/mpeg", audio: buf };
}

/* ---------- Azure Speech ---------- */

function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function synthAzure(
  apiKey: string,
  region: string | undefined,
  text: string,
  voice: string,
  lang: string,
  speed: number
): Promise<PaidSynthesisResult> {
  const region_ = (region || "francecentral").trim();
  const locale = azureLocale(lang);
  const voiceName = voice || `fr-FR-DeniseNeural`;
  const rate = Math.round((speed - 1) * 100);
  const ssml =
    `<speak version='1.0' xml:lang='${locale}'>` +
    `<voice name='${voiceName}'>` +
    `<prosody rate='${rate >= 0 ? "+" : ""}${rate}%'>${escapeSsmlText(text)}</prosody>` +
    `</voice></speak>`;
  const res = await fetch(
    `https://${region_}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": apiKey,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "Speech-Service-Region": region_,
      },
      body: ssml,
      signal: AbortSignal.timeout(60_000),
    }
  );
  if (!res.ok) {
    return { ok: false, contentType: "", audio: null, error: await errorMessage(res, "Azure") };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) return { ok: false, contentType: "", audio: null, error: "Audio Azure vide" };
  return { ok: true, contentType: "audio/mpeg", audio: buf };
}

function azureLocale(lang: string): string {
  const map: Record<string, string> = {
    fr: "fr-FR",
    en: "en-US",
    es: "es-ES",
    de: "de-DE",
    it: "it-IT",
    pt: "pt-BR",
    ar: "ar-SA",
  };
  return map[lang] ?? "fr-FR";
}

/* ---------- Google Cloud Text-to-Speech ---------- */

async function synthGCloud(
  saJson: string,
  text: string,
  voice: string,
  lang: string,
  speed: number
): Promise<PaidSynthesisResult> {
  const token = await gcloudAccessToken(saJson);
  if (token instanceof Error) {
    return { ok: false, contentType: "", audio: null, error: token.message };
  }
  const locale = azureLocale(lang);
  const voiceName = voice || "fr-FR-Neural2-A";
  const res = await fetch(
    "https://texttospeech.googleapis.com/v1/text:synthesize",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        input: { text },
        voice: { name: voiceName, languageCode: locale },
        audioConfig: { audioEncoding: "MP3", speakingRate: Math.min(4, Math.max(0.25, speed)) },
      }),
      signal: AbortSignal.timeout(60_000),
    }
  );
  if (!res.ok) {
    return { ok: false, contentType: "", audio: null, error: await errorMessage(res, "Google Cloud") };
  }
  const data = (await res.json()) as { audioContent?: string };
  if (!data.audioContent) {
    return { ok: false, contentType: "", audio: null, error: "Google Cloud : audioContent absent" };
  }
  const buf = Buffer.from(data.audioContent, "base64");
  if (!buf.length) return { ok: false, contentType: "", audio: null, error: "Audio Google Cloud vide" };
  return { ok: true, contentType: "audio/mpeg", audio: buf };
}

async function errorMessage(res: Response, provider: string): Promise<string> {
  const detail = await safeError(res);
  return `${provider} a renvoyé HTTP ${res.status}${detail ? ` : ${detail}` : ""}`;
}
