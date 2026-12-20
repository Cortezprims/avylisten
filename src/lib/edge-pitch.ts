// AVYLISTEN — Conversion décalage de hauteur (demi-tons) → paramètre SSML Edge.
// Module pur (testable sous Node), séparé de la route API car Next.js
// interdit d'exporter autre chose que les gestionnaires HTTP depuis route.ts.

import { PERSONAS } from "./tts-engines";

/** Hauteur de base approximative des voix Edge (Hz), par genre. */
export const EDGE_BASE_F0 = { F: 200, M: 120 } as const;

/**
 * Décalage de hauteur en demi-tons → variation absolue en Hz.
 * Le service Read Aloud n'accepte que des écarts en Hz, bornés à ±50 Hz
 * (fermeture silencieuse au-delà, mesuré). L'ancien calcul donnait au
 * maximum ±4 Hz — inaudible : le décalage n'avait quasiment aucun effet.
 */
export function semitonesToEdgeHz(voice: string, semitones: number): number {
  const st = Math.max(-12, Math.min(12, semitones));
  if (!st) return 0;
  const gender = PERSONAS.find((p) => p.engine === "edge" && p.voice === voice)?.gender ?? "F";
  const base = EDGE_BASE_F0[gender];
  const hz = Math.round(base * (Math.pow(2, st / 12) - 1));
  return Math.max(-50, Math.min(50, hz));
}
