// AVYLISTEN — Analyse vocale locale (Voicestudio / clonage natif).
// Toute l'analyse s'exécute dans le navigateur sur l'enregistrement de
// l'utilisateur : hauteur (F0) par autocorrélation, débit de syllabes par
// enveloppe d'énergie, ratio de voix voisée. Aucune donnée ne quitte
// l'appareil ; il n'y a pas de téléchargement de modèle.
//
// Les paramètres dérivés (décalage de hauteur en demi-tons, vitesse,
// choix de la voix de base par genre estimé) sont ensuite appliqués par
// les moteurs Edge (prosodie SSML, réellement appliquée — vérifiée),
// Kokoro (voix locale) et Web Speech.

export interface VoiceAnalysis {
  /** durée en secondes */
  seconds: number;
  /** hauteur médiane en Hz (voix voisées uniquement) */
  f0Median: number;
  /** dispersion de la hauteur (déciles 10/90) */
  f0P10: number;
  f0P90: number;
  /** part des frames avec voix voisée détectée (0..1) */
  voicedRatio: number;
  /** syllabes par seconde */
  syllableRate: number;
  /** niveau moyen RMS en dB (relatif pleine échelle) */
  rmsDb: number;
  /** nombre de frames analysés */
  frames: number;
}

export interface DerivedVoice {
  /** "F" | "M" estimé depuis la hauteur (indéterminé si hauteur médiane) */
  gender: "F" | "M";
  /** confiance de l'analyse : élevée / moyenne / faible */
  confidence: "haute" | "moyenne" | "faible";
  /** voix Edge de base recommandée (nom complet) */
  edgeVoice: string;
  /** voix Kokoro locale de base (vide si la langue n'en a pas) */
  kokoroVoice: string;
  /** décalage de hauteur en demi-tons pour reproduire la tessiture */
  pitchSt: number;
  /** vitesse de lecture dérivée du débit de parole */
  speed: number;
  notes: string;
}

/* ---------- constantes ---------- */

const FRAME_MS = 40;
const HOP_MS = 15;
const F0_MIN_HZ = 60;
const F0_MAX_HZ = 400;
const VOICED_THRESHOLD = 0.35;
/** débit de syllabes d'une lecture « normale » à vitesse 1,0 (fr) */
const NOMINAL_SYLL_PER_SEC = 4.2;
/** hauteurs typiques des voix neuronales de base (Hz) */
const BASE_F0 = { F: 200, M: 120 }; // identique à EDGE_BASE_F0 (edge-pitch.ts)

/* ---------- analyse ---------- */

export function analyzeVoice(pcm: Float32Array, sampleRate: number): VoiceAnalysis {
  const frameLen = Math.round((FRAME_MS / 1000) * sampleRate);
  const hop = Math.round((HOP_MS / 1000) * sampleRate);
  const totalFrames = pcm.length > frameLen ? Math.floor((pcm.length - frameLen) / hop) + 1 : 0;

  const f0s: number[] = [];
  let voiced = 0;
  let sumSq = 0;
  for (let i = 0; i < totalFrames; i++) {
    const start = i * hop;
    let energy = 0;
    for (let j = 0; j < frameLen; j++) {
      const v = pcm[start + j];
      sumSq += v * v;
      energy += v * v;
    }
    const rms = Math.sqrt(energy / frameLen);
    if (rms < 0.008) continue; // silence
    const f0 = estimateF0Frame(pcm, start, frameLen, sampleRate);
    if (f0 > 0) {
      f0s.push(f0);
      voiced++;
    }
  }
  f0s.sort((a, b) => a - b);
  const p = (q: number) => (f0s.length ? f0s[Math.min(f0s.length - 1, Math.floor(q * f0s.length))] : 0);
  const f0Median = p(0.5);

  const syllableRate = countSyllables(pcm, sampleRate) / Math.max(0.5, pcm.length / sampleRate);
  const rmsDb = 10 * Math.log10(Math.sqrt(sumSq / Math.max(1, pcm.length)) + 1e-9);

  return {
    seconds: pcm.length / sampleRate,
    f0Median: round(f0Median, 1),
    f0P10: round(p(0.1), 1),
    f0P90: round(p(0.9), 1),
    voicedRatio: totalFrames ? round(voiced / totalFrames, 3) : 0,
    syllableRate: round(syllableRate, 2),
    rmsDb: round(rmsDb, 1),
    frames: totalFrames,
  };
}

/** Autocorrélation normalisée sur une frame ; -1 si non voisée. */
function estimateF0Frame(
  pcm: Float32Array,
  start: number,
  frameLen: number,
  sampleRate: number
): number {
  const minLag = Math.floor(sampleRate / F0_MAX_HZ);
  const maxLag = Math.floor(sampleRate / F0_MIN_HZ);
  if (frameLen < maxLag * 2) return -1;

  // fenêtre de Hamming
  const w = new Float32Array(frameLen);
  for (let i = 0; i < frameLen; i++) {
    w[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (frameLen - 1));
  }
  let e0 = 0;
  for (let i = 0; i < frameLen; i++) {
    const v = pcm[start + i] * w[i];
    e0 += v * v;
  }
  if (e0 <= 0) return -1;

  let bestLag = -1;
  let bestVal = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let e1 = 0;
    for (let i = 0; i + lag < frameLen; i++) {
      const a = pcm[start + i] * w[i];
      const b = pcm[start + i + lag] * w[i + lag];
      sum += a * b;
      e1 += b * b;
    }
    const norm = sum / Math.sqrt(e0 * e1 + 1e-12);
    if (norm > bestVal) {
      bestVal = norm;
      bestLag = lag;
    }
  }
  if (bestVal < VOICED_THRESHOLD || bestLag < 0) return -1;
  // interpolation parabolique autour du maximum
  const at = (l: number) => {
    if (l < minLag || l > maxLag) return -1;
    let s = 0;
    let e1 = 0;
    for (let i = 0; i + l < frameLen; i++) {
      const a = pcm[start + i] * w[i];
      const b = pcm[start + i + l] * w[i + l];
      s += a * b;
      e1 += b * b;
    }
    return s / Math.sqrt(e0 * e1 + 1e-12);
  };
  const ym = at(bestLag - 1);
  const y0 = bestVal;
  const yp = at(bestLag + 1);
  let shift = 0;
  if (ym >= 0 && yp >= 0) {
    const denom = ym - 2 * y0 + yp;
    if (Math.abs(denom) > 1e-9) shift = (0.5 * (ym - yp)) / denom;
  }
  const lag = bestLag + Math.max(-1, Math.min(1, shift));
  return sampleRate / lag;
}

/** Compte les noyaux de syllabes : pics de l'enveloppe d'énergie. */
function countSyllables(pcm: Float32Array, sampleRate: number): number {
  const win = Math.round(0.02 * sampleRate); // 20 ms
  const env: number[] = [];
  for (let i = 0; i + win <= pcm.length; i += win) {
    let e = 0;
    for (let j = 0; j < win; j++) e += pcm[i + j] * pcm[i + j];
    env.push(Math.sqrt(e / win));
  }
  if (!env.length) return 0;
  const sorted = [...env].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
  const threshold = Math.max(0.02, p95 * 0.28);
  const minGapFrames = Math.round(0.16 / 0.02); // 160 ms entre noyaux
  let count = 0;
  let lastPeak = -minGapFrames;
  let aboveFor = 0;
  for (let i = 0; i < env.length; i++) {
    if (env[i] > threshold) {
      aboveFor++;
    } else {
      aboveFor = 0;
    }
    const isPeak =
      i > 0 &&
      i < env.length - 1 &&
      env[i] >= env[i - 1] &&
      env[i] > env[i + 1] &&
      env[i] > threshold &&
      aboveFor >= 2;
    if (isPeak && i - lastPeak >= minGapFrames) {
      count++;
      lastPeak = i;
    }
  }
  return count;
}

/* ---------- dérivation ---------- */

/**
 * Traduit l'analyse en réglages vocaux : genre estimé, voix de base par
 * langue, décalage de hauteur (demi-tons) pour retrouver la tessiture,
 * vitesse de lecture. `personas` = voix disponibles (labels de voix Edge /
 * Kokoro déjà connues du catalogue, avec leur genre).
 */
export function deriveVoiceFromAnalysis(
  a: VoiceAnalysis,
  lang: string,
  edgePersonas: { voice: string; gender: "F" | "M" }[],
  kokoroPersonas: { voice: string; gender: "F" | "M" }[]
): DerivedVoice {
  const f0 = a.f0Median;
  const gender: "F" | "M" = f0 > 0 && f0 < 150 ? "M" : "F";
  const mid = (BASE_F0.F + BASE_F0.M) / 2;
  const decisive = f0 > 0 && Math.abs(f0 - (gender === "F" ? BASE_F0.F : BASE_F0.M)) < Math.abs(f0 - mid) * 1.6;

  const pick = (list: { voice: string; gender: "F" | "M" }[]) =>
    list.find((p) => p.gender === gender) ?? list[0];

  const edgeVoice = edgePersonas.length ? pick(edgePersonas).voice : "fr-FR-DeniseNeural";
  const kokoroVoice = kokoroPersonas.length ? pick(kokoroPersonas).voice : "";

  const base = BASE_F0[gender];
  const pitchSt = f0 > 0 ? clampRound(12 * Math.log2(f0 / base), -12, 12) : 0;
  const speed = clampRound(a.syllableRate > 0 ? a.syllableRate / NOMINAL_SYLL_PER_SEC : 1, 0.7, 1.35);

  const enough = a.seconds >= 8 && a.voicedRatio >= 0.25;
  const confidence: DerivedVoice["confidence"] =
    enough && a.frames > 200 && decisive ? "haute" : enough ? "moyenne" : "faible";

  const notes: string[] = [];
  if (a.seconds < 8) notes.push("Enregistrement court : visez 15-30 s pour une meilleure analyse.");
  if (a.voicedRatio < 0.25) notes.push("Peu de voix détectée (trop de silence ou bruit de fond) : réenregistrez au calme.");
  if (f0 <= 0) notes.push("Hauteur non mesurable : le profil utilisera la voix de base sans décalage.");
  if (Math.abs(pitchSt) >= 10) notes.push("Décalage de hauteur important : l'aperçu peut sonner artificiel, réduisez-le si besoin.");

  return {
    gender,
    confidence,
    edgeVoice,
    kokoroVoice,
    pitchSt,
    speed,
    notes: notes.join(" "),
  };
}

/* ---------- utilitaires ---------- */

function clampRound(v: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
}

function round(v: number, digits: number): number {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}

/** Résumé compact stocké dans le profil de voix. */
export interface VoiceAnalysisSummary {
  f0Hz: number;
  gender: "F" | "M";
  syllPerSec: number;
  seconds: number;
}

export function summarize(a: VoiceAnalysis, d: DerivedVoice): VoiceAnalysisSummary {
  return {
    f0Hz: a.f0Median,
    gender: d.gender,
    syllPerSec: a.syllableRate,
    seconds: Math.round(a.seconds),
  };
}
