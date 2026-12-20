// AVYLISTEN — Préparation de l'enregistrement de référence pour le clonage.
//
// La qualité d'un clone neuronal dépend avant tout de l'échantillon fourni.
// Cette étape (100 % dans le navigateur) :
//   1. décode l'enregistrement (webm/ogg/mp4/wav…) en mono ;
//   2. supprime le bruit de fond continu et la composante continue (filtre
//      passe-haut 80 Hz) ;
//   3. coupe les silences de début/fin et plafonne la durée (≤ 25 s) ;
//   4. normalise le niveau (pic à −1 dBFS) ;
//   5. mesure la qualité (durée utile, niveau, écrêtage, bruit) et produit
//      des conseils en français ;
//   6. encode en WAV mono 16 bits 24 kHz (aucun ffmpeg requis côté serveur).
//
// Les fonctions de traitement du signal sont pures (testées sous Node :
// scripts/test-voice-reference.mjs).

import { buildWav } from "./wav-utils";

export const REF_SAMPLE_RATE = 24000;
export const REF_MIN_SECONDS = 5;
export const REF_MAX_SECONDS = 25;

export interface ReferenceQuality {
  /** durée utile après suppression des silences (s) */
  seconds: number;
  /** niveau de la parole (RMS, dBFS) avant normalisation */
  speechDb: number;
  /** niveau du bruit de fond (dBFS) */
  noiseDb: number;
  /** rapport signal/bruit estimé (dB) */
  snrDb: number;
  /** part d'échantillons écrêtés (0..1) */
  clipRatio: number;
  /** note globale */
  grade: "excellente" | "bonne" | "moyenne" | "faible";
  /** conseils pour améliorer l'enregistrement */
  tips: string[];
}

export interface PreparedReference {
  pcm: Float32Array;
  sampleRate: number;
  quality: ReferenceQuality;
}

/* ------------------------------------------------------------------ */
/* Traitement du signal                                                */
/* ------------------------------------------------------------------ */

/** Filtre passe-haut du 1er ordre (supprime ronflements et composante continue). */
export function highPass(pcm: Float32Array, sampleRate: number, cutoffHz = 80): Float32Array {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  const out = new Float32Array(pcm.length);
  let prevIn = 0;
  let prevOut = 0;
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i];
    const y = alpha * (prevOut + x - prevIn);
    out[i] = y;
    prevIn = x;
    prevOut = y;
  }
  return out;
}

/** Rééchantillonnage linéaire (suffisant après filtrage, parole ≤ 12 kHz). */
export function resampleLinear(pcm: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return pcm;
  const ratio = from / to;
  const outLen = Math.floor(pcm.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const frac = src - i0;
    const x0 = pcm[i0] ?? 0;
    const x1 = pcm[i0 + 1] ?? x0;
    out[i] = x0 + (x1 - x0) * frac;
  }
  return out;
}

const db = (v: number) => 20 * Math.log10(v + 1e-9);

/** Enveloppe RMS par fenêtres de `winMs`. */
function rmsEnvelope(pcm: Float32Array, sampleRate: number, winMs = 20): number[] {
  const win = Math.max(1, Math.round((winMs / 1000) * sampleRate));
  const env: number[] = [];
  for (let i = 0; i + win <= pcm.length; i += win) {
    let e = 0;
    for (let j = 0; j < win; j++) e += pcm[i + j] * pcm[i + j];
    env.push(Math.sqrt(e / win));
  }
  return env;
}

function percentile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

/**
 * Supprime les silences de début et de fin (et raccourcit les longues
 * pauses internes à 400 ms) ; garde une marge de 120 ms autour de la parole.
 */
export function trimSilence(
  pcm: Float32Array,
  sampleRate: number
): { pcm: Float32Array; noiseRms: number; speechRms: number } {
  const winMs = 20;
  const win = Math.round((winMs / 1000) * sampleRate);
  const env = rmsEnvelope(pcm, sampleRate, winMs);
  if (!env.length) return { pcm, noiseRms: 0, speechRms: 0 };

  const sorted = [...env].sort((a, b) => a - b);
  const noiseRms = percentile(sorted, 0.1);
  const speechRms = percentile(sorted, 0.9);
  // seuil entre le bruit et la parole (au moins +6 dB au-dessus du bruit)
  const threshold = Math.max(noiseRms * 2, speechRms * 0.08, 0.002);

  const voiced = env.map((v) => v > threshold);
  const first = voiced.indexOf(true);
  const last = voiced.lastIndexOf(true);
  if (first < 0) return { pcm, noiseRms, speechRms };

  const margin = Math.round(120 / winMs);
  const from = Math.max(0, first - margin);
  const to = Math.min(env.length - 1, last + margin);

  // raccourcit les pauses internes > 400 ms (hésitations, respirations)
  const maxPause = Math.round(400 / winMs);
  const keepIdx: number[] = [];
  let silentRun = 0;
  for (let i = from; i <= to; i++) {
    if (voiced[i]) silentRun = 0;
    else silentRun++;
    if (silentRun <= maxPause) keepIdx.push(i);
  }
  const out = new Float32Array(keepIdx.length * win);
  keepIdx.forEach((frame, k) => out.set(pcm.subarray(frame * win, (frame + 1) * win), k * win));
  return { pcm: out, noiseRms, speechRms };
}

/** Normalise le pic à `peakDb` (dBFS). */
export function normalizePeak(pcm: Float32Array, peakDb = -1): Float32Array {
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak < 1e-6) return pcm;
  const gain = Math.pow(10, peakDb / 20) / peak;
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * gain;
  return out;
}

/** Fondu d'entrée/sortie de 15 ms (évite les « clics » aux coupures). */
export function applyFades(pcm: Float32Array, sampleRate: number, ms = 15): Float32Array {
  const n = Math.min(Math.round((ms / 1000) * sampleRate), Math.floor(pcm.length / 2));
  const out = new Float32Array(pcm);
  for (let i = 0; i < n; i++) {
    const g = i / n;
    out[i] *= g;
    out[out.length - 1 - i] *= g;
  }
  return out;
}

/** Choisit la fenêtre la plus « parlée » de `maxSeconds` si l'audio est trop long. */
export function pickBestWindow(pcm: Float32Array, sampleRate: number, maxSeconds: number): Float32Array {
  const maxLen = Math.round(maxSeconds * sampleRate);
  if (pcm.length <= maxLen) return pcm;
  const env = rmsEnvelope(pcm, sampleRate, 100);
  const winFrames = Math.round((maxSeconds * 1000) / 100);
  let best = 0;
  let bestScore = -1;
  let score = 0;
  for (let i = 0; i < env.length; i++) {
    score += env[i];
    if (i >= winFrames) score -= env[i - winFrames];
    if (i >= winFrames - 1 && score > bestScore) {
      bestScore = score;
      best = i - winFrames + 1;
    }
  }
  const start = Math.round((best * 100 * sampleRate) / 1000);
  return pcm.subarray(start, start + maxLen);
}

/** Évalue la qualité de l'échantillon et formule des conseils. */
export function assessQuality(
  seconds: number,
  speechRms: number,
  noiseRms: number,
  clipRatio: number
): ReferenceQuality {
  const speechDb = Math.round(db(speechRms) * 10) / 10;
  const noiseDb = Math.round(db(noiseRms) * 10) / 10;
  const snrDb = Math.round((speechDb - noiseDb) * 10) / 10;
  const tips: string[] = [];
  let points = 4;

  if (seconds < REF_MIN_SECONDS) {
    tips.push(`Enregistrement trop court (${seconds.toFixed(1)} s) : lisez le texte en entier, au moins ${REF_MIN_SECONDS} s.`);
    points -= 2;
  } else if (seconds < 10) {
    tips.push("Idéalement 10 à 20 secondes de parole continue pour une ressemblance maximale.");
    points -= 0.5;
  }
  if (snrDb < 15) {
    tips.push("Beaucoup de bruit de fond : placez-vous dans une pièce calme (fermez fenêtres, éteignez ventilateur/TV).");
    points -= 1.5;
  } else if (snrDb < 25) {
    tips.push("Un peu de bruit de fond : une pièce plus calme améliorerait encore le résultat.");
    points -= 0.5;
  }
  if (speechDb < -34) {
    tips.push("Voix très faible : rapprochez le téléphone de votre bouche (≈ 15 cm) et parlez plus fort.");
    points -= 1;
  }
  if (clipRatio > 0.005) {
    tips.push("Le son sature (trop fort) : éloignez un peu le micro ou baissez la voix.");
    points -= 1.5;
  }
  const grade: ReferenceQuality["grade"] =
    points >= 3.5 ? "excellente" : points >= 2.5 ? "bonne" : points >= 1.5 ? "moyenne" : "faible";
  if (!tips.length) tips.push("Enregistrement propre : excellent point de départ pour le clonage.");
  return { seconds: Math.round(seconds * 10) / 10, speechDb, noiseDb, snrDb, clipRatio, grade, tips };
}

/** Chaîne complète de traitement sur un PCM mono déjà décodé. */
export function prepareReferencePcm(pcm: Float32Array, sampleRate: number): PreparedReference {
  // taux de travail 24 kHz (celui du moteur de clonage)
  let x = sampleRate === REF_SAMPLE_RATE ? pcm : resampleLinear(pcm, sampleRate, REF_SAMPLE_RATE);
  x = highPass(x, REF_SAMPLE_RATE, 80);

  let clipped = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) >= 0.985) clipped++;
  const clipRatio = x.length ? clipped / x.length : 0;

  const trimmed = trimSilence(x, REF_SAMPLE_RATE);
  let y = pickBestWindow(trimmed.pcm, REF_SAMPLE_RATE, REF_MAX_SECONDS);
  y = applyFades(normalizePeak(y, -1), REF_SAMPLE_RATE);

  const quality = assessQuality(y.length / REF_SAMPLE_RATE, trimmed.speechRms, trimmed.noiseRms, clipRatio);
  return { pcm: y, sampleRate: REF_SAMPLE_RATE, quality };
}

/** PCM float → WAV 16 bits. */
export function pcmToWavBytes(pcm: Float32Array, sampleRate: number): Uint8Array {
  const data = new Uint8Array(pcm.length * 2);
  const v = new DataView(data.buffer);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buildWav(data, sampleRate, 1, 16);
}

/* ------------------------------------------------------------------ */
/* Côté navigateur                                                     */
/* ------------------------------------------------------------------ */

/** Décode un Blob audio en PCM mono (taux d'origine). */
export async function decodeBlobToMono(blob: Blob): Promise<{ pcm: Float32Array; sampleRate: number }> {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") {
    throw new Error("Web Audio indisponible dans ce navigateur.");
  }
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const n = buf.length;
    const mono = new Float32Array(n);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < n; i++) mono[i] += ch[i] / buf.numberOfChannels;
    }
    return { pcm: mono, sampleRate: buf.sampleRate };
  } finally {
    void ctx.close().catch(() => null);
  }
}

/** Blob enregistré → échantillon prêt pour le clonage (WAV + rapport qualité). */
export async function prepareReferenceBlob(
  blob: Blob
): Promise<{ wav: Blob; quality: ReferenceQuality; pcm: Float32Array; sampleRate: number }> {
  const { pcm, sampleRate } = await decodeBlobToMono(blob);
  const prepared = prepareReferencePcm(pcm, sampleRate);
  const wav = new Blob([pcmToWavBytes(prepared.pcm, prepared.sampleRate) as BlobPart], { type: "audio/wav" });
  return { wav, quality: prepared.quality, pcm: prepared.pcm, sampleRate: prepared.sampleRate };
}

/* ------------------------------------------------------------------ */
/* Textes de lecture guidés                                            */
/* ------------------------------------------------------------------ */

/**
 * Textes à lire pendant l'enregistrement. Connaître la transcription exacte
 * améliore sensiblement le clonage et évite d'avoir à la transcrire. Phrases
 * variées (questions, énumérations, chiffres) pour couvrir l'intonation.
 */
export const READING_TEXTS: Record<string, string[]> = {
  fr: [
    "Bonjour, j'aime écouter mes livres en voyageant. Aujourd'hui, je prends un moment pour enregistrer ma voix. Est-ce que vous m'entendez bien ? Je parle tranquillement, sans me presser, comme si je racontais une histoire à un ami.",
    "Le matin, j'aime boire un thé chaud, lire quelques pages, puis partir travailler. Quand la pluie tombe sur la ville, les rues deviennent calmes et lumineuses. Trois choses me font du bien : la lecture, la musique et les longues promenades.",
    "Voici comment je lis un document : calmement, avec des pauses naturelles. Parfois, la phrase est courte. Parfois, elle s'allonge un peu, jusqu'à ce que l'idée soit complète, puis je reprends mon souffle avant de continuer.",
  ],
  en: [
    "Hello, and thank you for listening. I enjoy hearing my books read aloud while I travel, so today I am recording my own voice. Can you hear me clearly? I am speaking calmly and naturally, as if telling a story to a friend.",
    "In the morning I like a cup of hot tea, a few pages of a good book, and a quiet walk before work. When the rain falls on the city, the streets become calm and bright. I enjoy reading, music, and long walks.",
  ],
  es: [
    "Hola, gracias por escucharme. Me gusta escuchar mis libros mientras viajo, así que hoy grabo mi propia voz. ¿Me oyes bien? Hablo con calma y naturalidad, como si le contara una historia a un amigo.",
  ],
  de: [
    "Hallo, vielen Dank fürs Zuhören. Ich höre meine Bücher gern beim Reisen, deshalb nehme ich heute meine eigene Stimme auf. Hören Sie mich gut? Ich spreche ruhig und natürlich, als würde ich einem Freund eine Geschichte erzählen.",
  ],
  it: [
    "Ciao, grazie per l'ascolto. Mi piace ascoltare i miei libri mentre viaggio, quindi oggi registro la mia voce. Mi senti bene? Parlo con calma e naturalezza, come se raccontassi una storia a un amico.",
  ],
  pt: [
    "Olá, obrigado por me ouvir. Gosto de ouvir os meus livros enquanto viajo, por isso hoje gravo a minha própria voz. Está a ouvir-me bem? Falo com calma e naturalidade, como se contasse uma história a um amigo.",
  ],
};

export function readingTextsFor(lang: string): string[] {
  return READING_TEXTS[lang] ?? READING_TEXTS.fr;
}
