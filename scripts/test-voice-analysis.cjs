#!/usr/bin/env node
/* AVYLISTEN — Validation du module d'analyse vocale (voice-analysis.ts).
   Entrées : voix réelles vérifiées (WAV Kokoro produits en navigateur,
   MP3 Edge 24 kHz) + variantes pitchées synthétiques. Le module est
   transpilé mentalement : le code métier est réimporté depuis le source TS
   via un require après suppression des types (esbuild no-server). */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = "/home/z/my-project";
const TMP = path.join(ROOT, ".research", "voice-analysis-test");
fs.mkdirSync(TMP, { recursive: true });

/* 1. Transpile voice-analysis.ts en CJS via tsc (fiable, pas de regex) */
const tsSrc = path.join(ROOT, "src/lib/voice-analysis.ts");
execSync(
  `npx tsc "${tsSrc}" --target es2020 --module commonjs --moduleResolution node --skipLibCheck --outDir "${TMP}"`,
  { stdio: "pipe", cwd: ROOT }
);
const jsPath = path.join(TMP, "voice-analysis.js");
const { analyzeVoice, deriveVoiceFromAnalysis, summarize } = require(jsPath);

/* 2. Décodage audio -> PCM Float32 mono */
function decodeToPcm(file, targetSr) {
  const raw = fs.readFileSync(file);
  // WAV natif Kokoro : PCM16 mono 24 kHz
  if (file.endsWith(".wav")) {
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const sr = dv.getUint32(24, true);
    const dataOff = 44;
    const n = Math.floor((raw.length - dataOff) / 2);
    const pcm = new Float32Array(n);
    for (let i = 0; i < n; i++) pcm[i] = dv.getInt16(dataOff + i * 2, true) / 32768;
    return { pcm, sr };
  }
  // MP3 Edge : décodage via ffmpeg
  const out = path.join(TMP, "tmp.wav");
  execSync(`ffmpeg -y -v error -i "${file}" -ac 1 -ar ${targetSr} -f wav -acodec pcm_s16le "${out}"`, { stdio: "pipe" });
  return decodeToPcm(out, targetSr);
}

/* 3. Décalage de hauteur (rééchantillonnage local) pour simuler voix M/F */
function pitchShift(pcm, sr, semitones) {
  if (!semitones) return pcm;
  const factor = Math.pow(2, semitones / 12);
  const newLen = Math.round(pcm.length / factor);
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const src = i * factor;
    const i0 = Math.floor(src);
    const frac = src - i0;
    const a = pcm[i0] ?? pcm[pcm.length - 1];
    const b = pcm[i0 + 1] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/* --- voix Edge de base françaises (catalogue) --- */
const EDGE_FR = [
  { voice: "fr-FR-DeniseNeural", gender: "F" },
  { voice: "fr-FR-HenriNeural", gender: "M" },
];
const KOKORO_FR = [{ voice: "ff_siwis", gender: "F" }];

const cases = [];
const kokoroFr = path.join(ROOT, ".research/kokoro/out/kokoro-fr_ff_siwis.wav");
cases.push({ name: "kokoro ff_siwis (F, naturelle)", file: kokoroFr, sr: 24000, expect: "F" });
cases.push({ name: "kokoro ff_siwis −8 st (voix grave)", file: kokoroFr, sr: 24000, expect: "M", shift: -8 });
const denise = path.join(ROOT, ".research/edge/audio/voices/fr-FR-DeniseNeural.mp3");
if (fs.existsSync(denise)) {
  cases.push({ name: "edge DeniseNeural (F)", file: denise, sr: 24000, expect: "F" });
  cases.push({ name: "edge DeniseNeural −10 st (grave)", file: denise, sr: 24000, expect: "M", shift: -10 });
}
const henri = path.join(ROOT, ".research/edge/audio/voices/fr-FR-HenriNeural.mp3");
if (fs.existsSync(henri)) {
  cases.push({ name: "edge HenriNeural (M)", file: henri, sr: 24000, expect: "M" });
  cases.push({ name: "edge HenriNeural +10 st (aigu)", file: henri, sr: 24000, expect: "F", shift: 10 });
}

let pass = 0;
for (const c of cases) {
  let { pcm, sr } = decodeToPcm(c.file, c.sr);
  if (c.shift) pcm = pitchShift(pcm, sr, c.shift);
  const a = analyzeVoice(pcm, sr);
  const d = deriveVoiceFromAnalysis(a, "fr", EDGE_FR, KOKORO_FR);
  const okGender = d.gender === c.expect;
  const speedOk = a.syllableRate > 1.5 && a.syllableRate < 8;
  const ok = okGender && speedOk;
  if (ok) pass++;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${c.name}`.padEnd(40) +
    `F0=${a.f0Median}Hz p10/p90=${a.f0P10}/${a.f0P90} ` +
    `voisé=${a.voicedRatio} syll/s=${a.syllableRate} ` +
    `→ genre=${d.gender} pitch=${d.pitchSt > 0 ? "+" : ""}${d.pitchSt}st ` +
    `vitesse=${d.speed} conf=${d.confidence} ` +
    `edge=${d.edgeVoice} kokoro=${d.kokoroVoice || "—"}`
  );
  if (!okGender) console.log(`     ↑ attendu ${c.expect}`);
  if (d.notes) console.log(`     notes: ${d.notes}`);
}
console.log(`\n${pass}/${cases.length} cas validés`);
process.exit(pass === cases.length ? 0 : 1);
