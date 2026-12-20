// AVYLISTEN — Client serveur du « serveur de clonage » AvyClone.
// Le serveur de clonage (dossier clone-server/ à la racine du projet) exécute
// Qwen3-TTS (Apache-2.0) : clonage de voix neuronal réel, gratuit, sans API
// payante. Ce module n'est utilisé que côté serveur Next.js : l'adresse et le
// jeton ne sont jamais exposés au navigateur.
//
// Variables d'environnement :
//   AVY_CLONE_URL    ex. https://votre-compte-avyclone.hf.space   (sans / final)
//   AVY_CLONE_TOKEN  secret partagé (le même que CLONE_TOKEN côté serveur)

export interface CloneConfig {
  url: string;
  token: string;
}

export function cloneConfig(): CloneConfig | null {
  const url = process.env.AVY_CLONE_URL?.trim().replace(/\/+$/, "");
  const token = process.env.AVY_CLONE_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

const LANG_NAMES: Record<string, string> = {
  fr: "French",
  en: "English",
  es: "Spanish",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  // l'arabe n'est pas pris en charge par Qwen3-TTS : on laisse le modèle détecter
};

export function cloneLanguage(lang: string): string {
  return LANG_NAMES[lang] ?? "Auto";
}

function headers(cfg: CloneConfig, extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${cfg.token}`, ...extra };
}

export interface CloneHealth {
  ok: boolean;
  model?: string;
  device?: string;
  voices?: number;
  ready?: boolean;
  error?: string;
}

/** État du serveur de clonage (ne lève jamais d'exception). */
export async function cloneHealth(timeoutMs = 8000): Promise<CloneHealth> {
  const cfg = cloneConfig();
  if (!cfg) return { ok: false, error: "not_configured" };
  try {
    const res = await fetch(`${cfg.url}/health`, {
      headers: headers(cfg),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, ...(await res.json()) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "injoignable" };
  }
}

/** Enregistre un échantillon de voix ; renvoie l'identifiant de voix (déterministe). */
export async function cloneRegister(
  audio: Blob,
  refText: string,
  xVectorOnly: boolean
): Promise<{ ok: true; voiceId: string } | { ok: false; error: string; status: number }> {
  const cfg = cloneConfig();
  if (!cfg) return { ok: false, error: "Serveur de clonage non configuré.", status: 503 };
  try {
    const form = new FormData();
    form.append("audio", audio, "reference.wav");
    form.append("ref_text", refText);
    form.append("x_vector_only", xVectorOnly ? "true" : "false");
    const res = await fetch(`${cfg.url}/v1/voices`, {
      method: "POST",
      headers: headers(cfg),
      body: form,
      // le premier appel peut inclure le réveil du serveur (modèle ~2,5 Go)
      signal: AbortSignal.timeout(55_000),
    });
    if (!res.ok) {
      let detail = "";
      try {
        const j = (await res.json()) as { detail?: string };
        detail = j.detail ?? "";
      } catch {
        /* pas de corps JSON */
      }
      return { ok: false, error: detail || `Serveur de clonage : HTTP ${res.status}`, status: res.status };
    }
    const data = (await res.json()) as { voice_id?: string };
    if (!data.voice_id) return { ok: false, error: "Réponse invalide du serveur de clonage.", status: 502 };
    return { ok: true, voiceId: data.voice_id };
  } catch (e) {
    return {
      ok: false,
      error: `Serveur de clonage injoignable (${e instanceof Error ? e.message : "erreur réseau"}). S'il vient de se réveiller, réessayez dans une minute.`,
      status: 502,
    };
  }
}

/** Synthétise un texte avec une voix enregistrée ; renvoie un WAV. */
export async function cloneSpeak(
  voiceId: string,
  text: string,
  lang: string
): Promise<
  | { ok: true; audio: Buffer; contentType: string }
  | { ok: false; error: string; status: number; voiceMissing?: boolean }
> {
  const cfg = cloneConfig();
  if (!cfg) return { ok: false, error: "Serveur de clonage non configuré.", status: 503 };
  try {
    const res = await fetch(`${cfg.url}/v1/speak`, {
      method: "POST",
      headers: headers(cfg, { "Content-Type": "application/json" }),
      body: JSON.stringify({ voice_id: voiceId, text, language: cloneLanguage(lang) }),
      signal: AbortSignal.timeout(55_000),
    });
    if (res.status === 404) {
      return { ok: false, error: "Voix inconnue du serveur (redémarrage).", status: 404, voiceMissing: true };
    }
    if (!res.ok) {
      let detail = "";
      try {
        const j = (await res.json()) as { detail?: string };
        detail = j.detail ?? "";
      } catch {
        /* pas de corps JSON */
      }
      return { ok: false, error: detail || `Serveur de clonage : HTTP ${res.status}`, status: 502 };
    }
    const audio = Buffer.from(await res.arrayBuffer());
    if (!audio.length) return { ok: false, error: "Audio vide.", status: 502 };
    return { ok: true, audio, contentType: res.headers.get("content-type") || "audio/wav" };
  } catch (e) {
    return {
      ok: false,
      error: `Serveur de clonage injoignable (${e instanceof Error ? e.message : "erreur réseau"}).`,
      status: 502,
    };
  }
}
