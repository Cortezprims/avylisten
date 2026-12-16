// AVYLISTEN — Décodage audio côté navigateur pour l'analyse vocale.
// Wrapper fin autour de voice-analysis.ts : ajoute le décodage
// Web Audio (webm/ogg/mp3/wav → PCM mono Float32 à 16 kHz) sans changer
// l'API validée (scripts/test-voice-analysis.cjs, 6/6).

export {
  analyzeVoice,
  deriveVoiceFromAnalysis,
  summarize,
} from "./voice-analysis";
export type {
  VoiceAnalysis,
  DerivedVoice,
  VoiceAnalysisSummary,
} from "./voice-analysis";

/**
 * Décode un enregistrement (webm/ogg du MediaRecorder, mp3, wav…) en PCM
 * mono Float32, rééchantillonné à 16 kHz (suffisant pour la hauteur F0 <
 * 400 Hz, conforme aux tests). Aucun fichier n'est envoyé sur le réseau.
 */
export async function decodeToPcm(
  blob: Blob,
  targetRate = 16000
): Promise<{ pcm: Float32Array; sampleRate: number }> {
  if (typeof AudioContext === "undefined") {
    throw new Error("Web Audio indisponible dans ce navigateur.");
  }
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    // mono
    let pcm: Float32Array;
    if (buf.numberOfChannels === 1) {
      pcm = buf.getChannelData(0).slice();
    } else {
      const a = buf.getChannelData(0);
      const b = buf.getChannelData(1);
      pcm = new Float32Array(a.length);
      for (let i = 0; i < a.length; i++) pcm[i] = (a[i] + b[i]) / 2;
    }
    // rééchantillonnage linéaire vers targetRate
    if (buf.sampleRate === targetRate) {
      return { pcm, sampleRate: targetRate };
    }
    const ratio = buf.sampleRate / targetRate;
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
    return { pcm: out, sampleRate: targetRate };
  } finally {
    void ctx.close().catch(() => null);
  }
}
