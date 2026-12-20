// node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/test-voice-reference.mjs
import { prepareReferencePcm, highPass, normalizePeak, trimSilence, pcmToWavBytes, REF_SAMPLE_RATE } from "../src/lib/voice-reference.ts";
import { parseWav } from "../src/lib/wav-utils.ts";

let pass = 0, fail = 0;
const ok = (l, c, x = "") => { if (c) pass++; else { fail++; console.log(`✗ ${l} ${x}`); } };

const SR = 16000;
// parole synthétique : salves de voyelles (f0 140 Hz + harmoniques) séparées de silences, + bruit
function speech(seconds, { noise = 0.002, amp = 0.3, lead = 1.0, trail = 1.0, dc = 0 } = {}) {
  const n = Math.round(seconds * SR);
  const x = new Float32Array(n);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const inSpeech = t > lead && t < seconds - trail && Math.floor((t - lead) * 3) % 4 !== 3; // pauses périodiques
    let v = 0;
    if (inSpeech) for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * 140 * h * t) / h;
    x[i] = amp * v * 0.5 + noise * rnd() + dc;
  }
  return x;
}

// 1) échantillon propre de 12 s avec 1 s de silence de chaque côté
const clean = prepareReferencePcm(speech(14), SR);
ok("sortie à 24 kHz", clean.sampleRate === REF_SAMPLE_RATE);
ok("silences de début/fin supprimés", clean.quality.seconds < 12.6 && clean.quality.seconds > 6, `(${clean.quality.seconds} s)`);
let peak = 0; for (const v of clean.pcm) peak = Math.max(peak, Math.abs(v));
ok("pic normalisé ≈ −1 dBFS", peak > 0.87 && peak < 0.92, `(${peak.toFixed(3)})`);
ok("bruit faible → SNR > 25 dB", clean.quality.snrDb > 25, `(${clean.quality.snrDb})`);
ok("qualité excellente ou bonne", ["excellente", "bonne"].includes(clean.quality.grade), clean.quality.grade);

// 2) bruyant
const noisy = prepareReferencePcm(speech(14, { noise: 0.08 }), SR);
ok("bruit fort détecté (SNR plus bas)", noisy.quality.snrDb < clean.quality.snrDb - 10, `(${noisy.quality.snrDb} vs ${clean.quality.snrDb})`);
ok("conseil bruit de fond", noisy.quality.tips.some((t) => /bruit/i.test(t)));

// 3) trop court
const short = prepareReferencePcm(speech(4, { lead: 0.2, trail: 0.2 }), SR);
ok("court → conseil durée", short.quality.tips.some((t) => /court/i.test(t)));
ok("court → qualité dégradée", ["moyenne", "faible"].includes(short.quality.grade), short.quality.grade);

// 4) saturé
const hot = speech(14, { amp: 4 });
for (let i = 0; i < hot.length; i++) hot[i] = Math.max(-1, Math.min(1, hot[i]));
const clipped = prepareReferencePcm(hot, SR);
ok("saturation détectée", clipped.quality.clipRatio > 0.005 && clipped.quality.tips.some((t) => /sature/i.test(t)), `(${clipped.quality.clipRatio})`);

// 5) trop long → plafonné à 25 s
const long = prepareReferencePcm(speech(40, { lead: 0.5, trail: 0.5 }), SR);
ok("plafonné à 25 s", long.quality.seconds <= 25.05, `(${long.quality.seconds})`);

// 6) composante continue supprimée
const dc = highPass(speech(4, { dc: 0.2 }), SR, 80);
let mean = 0; for (let i = SR; i < dc.length; i++) mean += dc[i]; mean /= dc.length - SR;
ok("composante continue supprimée", Math.abs(mean) < 0.01, `(${mean.toFixed(4)})`);

// 7) WAV de sortie valide
const wav = parseWav(pcmToWavBytes(clean.pcm, clean.sampleRate));
ok("WAV 24 kHz mono 16 bits", wav && wav.sampleRate === 24000 && wav.channels === 1 && wav.bitsPerSample === 16);
ok("WAV : durée cohérente", wav && Math.abs(wav.data.length / 2 / 24000 - clean.quality.seconds) < 0.05);

// 8) silence pur ne plante pas
const sil = prepareReferencePcm(new Float32Array(SR * 3), SR);
ok("silence pur géré", sil.quality.grade === "faible" || sil.quality.grade === "moyenne");

console.log(`\n${pass} réussis, ${fail} échoués`);
process.exit(fail ? 1 : 0);
