// AVYLISTEN — Moteur « Voix IA locale » (Kokoro-82M, Apache-2.0).
// Exécution 100 % navigateur via Transformers.js (CDN) + phonétiseur
// espeak-ng WASM. Aucune donnée ne quitte l'appareil ; après le premier
// chargement (~92 Mo, mis en cache par le navigateur), la synthèse
// fonctionne hors-ligne.
//
// Implémentation validée sur prototype (.research/kokoro) : forward ONNX
// avec style vecteur (1×256) pris dans le .bin de voix à l'offset
// 256*min(n,509), tenseur speed, sortie waveform @24 kHz. Post-traitement
// phonétique misaki/espeak identique à kokoro-js.

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const LIB_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.web.min.js";
const ESP_URL = "https://cdn.jsdelivr.net/npm/espeak-phonemizer@0.2.0/dist/espeak.mjs";
const ESP_BASE = "https://cdn.jsdelivr.net/npm/espeak-phonemizer@0.2.0/dist";
const VOICES_URL = `https://huggingface.co/${MODEL}/resolve/main/voices`;
const SR = 24000;

export interface KokoroProgressInfo {
  stage: "import" | "phonemizer" | "model" | "voices" | "ready";
  /** 0..1 sur le téléchargement du modèle */
  progress?: number;
  detail?: string;
}

export interface KokoroSynthOptions {
  voice: string;
  speed?: number;
  lang?: string;
  onProgress?: (info: KokoroProgressInfo) => void;
}

interface EspPart { phonemes: string; terminator: string }
interface EspModule {
  initialize(base: string): Promise<void>;
  setVoice(v: string): Promise<void>;
  getPhonemes(text: string): EspPart[];
}

type TensorCtor = new (type: "float32", data: Float32Array, dims: number[]) => object;
interface TransformersLib {
  Tensor: TensorCtor;
  AutoModel: { from_pretrained(id: string, opts: Record<string, unknown>): Promise<KokoroModel> };
}
interface KokoroModel {
  session: { inputNames: string[] };
  (inputs: Record<string, object>): Promise<{ waveform: { data: Float32Array; dims: number[] } }>;
}

/* ---- état module (chargé une fois par onglet) ---- */
let libPromise: Promise<TransformersLib> | null = null;
let espPromise: Promise<EspModule> | null = null;
let modelPromise: Promise<KokoroModel> | null = null;
const voiceCache = new Map<string, Float32Array>();
let cachedSynthId = "";

function loadLib(): Promise<TransformersLib> {
  if (!libPromise) {
    libPromise = import(/* webpackIgnore: true */ LIB_URL).then(
      (m) => m as TransformersLib
    );
  }
  return libPromise;
}

function loadEsp(): Promise<EspModule> {
  if (!espPromise) {
    espPromise = import(/* webpackIgnore: true */ ESP_URL).then(
      async (m) => {
        const esp = m as unknown as EspModule;
        await esp.initialize(ESP_BASE);
        return esp;
      }
    );
  }
  return espPromise;
}

function loadModel(
  onProgress?: (info: KokoroProgressInfo) => void
): Promise<KokoroModel> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const lib = await loadLib();
      let lastPct = -1;
      const model = await lib.AutoModel.from_pretrained(MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p: { status?: string; progress?: number; file?: string }) => {
          if (p && p.status === "progress" && typeof p.progress === "number") {
            const pct = Math.round(p.progress);
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress?.({ stage: "model", progress: pct / 100, detail: p.file });
            }
          }
        },
      });
      return model;
    })();
  }
  return modelPromise;
}

async function loadVoice(name: string): Promise<Float32Array> {
  const cached = voiceCache.get(name);
  if (cached) return cached;
  const res = await fetch(`${VOICES_URL}/${name}.bin`);
  if (!res.ok) throw new Error(`voix ${name} indisponible (HTTP ${res.status})`);
  const buf = await res.arrayBuffer();
  const data = new Float32Array(buf);
  voiceCache.set(name, data);
  return data;
}

/* ---- phonétisation espeak-ng + post-traitement misaki ---- */
const ESP_VOICE: Record<string, string> = {
  a: "en-us", b: "en-gb-x-rp", e: "es", f: "fr", i: "it", p: "pt-br", h: "hi",
};
const E2M: [string, string][] = [
  ["aɪ", "I"], ["aʊ", "W"], ["eɪ", "A"], ["oʊ", "O"], ["əʊ", "Q"],
  ["ɔɪ", "Y"], ["dʒ", "ʤ"], ["dz", "ʣ"], ["ts", "ʦ"], ["tʃ", "ʧ"],
];

function kokoroPost(ps: string, langPrefix: string): string {
  if (langPrefix === "a" || langPrefix === "b") {
    let out = ps
      .replace(/kəkˈoːɹoʊ/g, "kˈoʊkəɹoʊ")
      .replace(/ʲ/g, "j")
      .replace(/r/g, "ɹ")
      .replace(/x/g, "k")
      .replace(/ɬ/g, "l")
      .replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g, "z");
    if (langPrefix === "a") out = out.replace(/(?<=nˈaɪn)ti(?!ː)/g, "di");
    return out;
  }
  let out = ps;
  for (const [o, n] of E2M) out = out.split(o).join(n);
  return out.replace(/\^/g, "").replace(/-/g, "");
}

async function phonemize(esp: EspModule, text: string, voice: string): Promise<string> {
  const langPrefix = voice[0];
  const espVoice = ESP_VOICE[langPrefix];
  if (!espVoice) throw new Error(`voix ${voice} : langue non prise en charge par le moteur local`);
  await esp.setVoice(espVoice);
  const src = text
    .replace(/«/g, "“").replace(/»/g, "”")
    .replace(/\(/g, "«").replace(/\)/g, "»");
  const parts = esp.getPhonemes(src);
  const raw = parts.map((p) => p.phonemes + p.terminator).join(" ");
  return kokoroPost(raw, langPrefix).replace(/«/g, "(").replace(/»/g, ")");
}

/* ---- WAV ---- */
export function pcmToWav(samples: Float32Array, sampleRate = SR): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const ws = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  ws(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  ws(8, "WAVE");
  ws(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ws(36, "data");
  v.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

/* ---- API publique ---- */

/** Charge le moteur (import CDN + phonétiseur + modèle + voix). Idempotent. */
export async function ensureKokoro(
  onProgress?: (info: KokoroProgressInfo) => void
): Promise<void> {
  onProgress?.({ stage: "import" });
  await loadLib();
  onProgress?.({ stage: "phonemizer" });
  await loadEsp();
  await loadModel(onProgress);
  onProgress?.({ stage: "ready" });
  cachedSynthId = "";
}

/** Le moteur est-il déjà chargé dans cet onglet ? */
export function isKokoroReady(): boolean {
  return modelPromise !== null;
}

/**
 * Synthèse locale. `voice` = nom de voix Kokoro (ex. ff_siwis) ou
 * identifiant de mélange « v1+v2*0.35+v3*0.2 » (somme des poids = 1,
 * construit par le Voicestudio). Retourne un Blob WAV 24 kHz.
 */
export async function kokoroSynthesize(
  text: string,
  opts: KokoroSynthOptions
): Promise<Blob> {
  if (!text.trim()) throw new Error("texte vide");
  const esp = await loadEsp();
  const lib = await loadLib();
  const model = await loadModel();

  // mélange éventuel de voix (Voicestudio — moyenne pondérée normalisée)
  const terms = opts.voice.split("+").map((t) => t.trim()).filter(Boolean);
  let style: Float32Array | null = null;
  let primary = terms[0].split("*")[0].trim();
  if (terms.length > 1) {
    let weights: { name: string; w: number }[] = [];
    for (const t of terms) {
      const [name, wRaw] = t.split("*");
      const w = wRaw ? parseFloat(wRaw) : 1 / terms.length;
      weights.push({ name: name.trim(), w: isNaN(w) ? 0 : w });
    }
    const total = weights.reduce((a, x) => a + x.w, 0);
    if (total <= 0) weights = weights.map((x) => ({ ...x, w: 1 / weights.length }));
    primary = weights[0].name;
    const blended = new Float32Array(510 * 256);
    let loaded = 0;
    for (const { name, w } of weights) {
      const data = await loadVoice(name);
      const ratio = w / (total || 1);
      for (let i = 0; i < blended.length && i < data.length; i++) blended[i] += data[i] * ratio;
      loaded++;
    }
    if (!loaded) throw new Error("aucune voix à mélanger");
    style = blended;
  }

  const phonemes = await phonemize(esp, text, primary);
  const speed = Math.max(0.5, Math.min(2, opts.speed ?? 1));

  // tokenize via la lib (AutoTokenizer non requis ici : le pipeline est
  // enveloppé par AutoTokenizer du modèle — on le charge à la demande)
  const tokLib = await loadTokenizer();
  const { input_ids } = await tokLib(phonemes, { truncation: true });
  const n = (input_ids.dims as number[]).at(-1)! - 2;
  const offset = 256 * Math.min(Math.max(n, 0), 509);

  let voiceData: Float32Array;
  if (style) {
    voiceData = style;
  } else {
    voiceData = await loadVoice(primary);
  }
  const styleVec = voiceData.subarray(offset, offset + 256);

  const inputs = {
    input_ids,
    style: new lib.Tensor("float32", styleVec as Float32Array, [1, 256]),
    speed: new lib.Tensor("float32", new Float32Array([speed]), [1]),
  };
  const out = await model(inputs);
  const waveform = out.waveform?.data ?? (out as unknown as { waveform: Float32Array }).waveform;
  if (!waveform || !waveform.length) throw new Error("audio vide");
  cachedSynthId = opts.voice;
  return pcmToWav(waveform as Float32Array, SR);
}

/* AutoTokenizer chargé une fois ; le module CDN expose tout en racine. */
let tokPromise: Promise<(t: string, o?: { truncation?: boolean }) => { input_ids: { dims: number[] } }> | null = null;
function loadTokenizer() {
  if (!tokPromise) {
    tokPromise = loadLib().then(
      (lib) =>
        ((lib as unknown as {
          AutoTokenizer: {
            from_pretrained(id: string, opts?: Record<string, unknown>): Promise<(t: string, o?: { truncation?: boolean }) => { input_ids: { dims: number[] } }>;
          };
        }).AutoTokenizer.from_pretrained(MODEL, { dtype: "q8" }))
    );
  }
  return tokPromise;
}

/** Identifiant de la dernière voix synthétisée (info UI). */
export function lastSynthVoice(): string {
  return cachedSynthId;
}
