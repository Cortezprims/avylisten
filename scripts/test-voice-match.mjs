// node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/test-voice-match.mjs
import { analyzeVoice, deriveVoiceFromAnalysis } from "../src/lib/voice-analysis.ts";
import { semitonesToEdgeHz } from "../src/lib/edge-pitch.ts";
let pass = 0, fail = 0;
const ok = (l, c, x = "") => { if (c) pass++; else { fail++; console.log(`✗ ${l} ${x}`); } };
const SR = 16000;
const tone = (f0, sec = 12) => {
  const x = new Float32Array(SR * sec);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    const gate = Math.floor(t * 4) % 5 === 4 ? 0 : 1; // syllabes
    let v = 0; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * f0 * h * t) / h;
    x[i] = 0.25 * v * gate;
  }
  return x;
};
const edge = [{ voice: "fr-FR-DeniseNeural", gender: "F" }, { voice: "fr-FR-HenriNeural", gender: "M" }];
for (const [f0, gender] of [[110, "M"], [135, "M"], [190, "F"], [230, "F"]]) {
  const a = analyzeVoice(tone(f0), SR);
  const d = deriveVoiceFromAnalysis(a, "fr", edge, []);
  ok(`f0 ${f0} Hz mesuré à ±5 %`, Math.abs(a.f0Median - f0) / f0 < 0.05, `(${a.f0Median})`);
  ok(`f0 ${f0} Hz → genre ${gender}`, d.gender === gender, `(${d.gender})`);
  const voice = d.gender === "F" ? "fr-FR-DeniseNeural" : "fr-FR-HenriNeural";
  const hz = semitonesToEdgeHz(voice, d.pitchSt);
  // la hauteur finale visée (base + décalage appliqué) doit se rapprocher de f0, dans la limite ±50 Hz
  const base = d.gender === "F" ? 200 : 120;
  const target = Math.max(base - 50, Math.min(base + 50, f0));
  ok(`f0 ${f0} Hz → hauteur finale ≈ cible`, Math.abs(base + hz - target) <= 4, `(base ${base} + ${hz} Hz vs cible ${target})`);
}
console.log(`\n${pass} réussis, ${fail} échoués`); process.exit(fail ? 1 : 0);
