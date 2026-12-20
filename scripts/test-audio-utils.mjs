// Tests : fusion WAV et conversion hauteur → Hz Edge
// node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/test-audio-utils.mjs
import { buildWav, parseWav, mergeWavBytes } from "../src/lib/wav-utils.ts";
import { semitonesToEdgeHz } from "../src/lib/edge-pitch.ts";

let pass = 0, fail = 0;
const ok = (label, cond, extra = "") => {
  if (cond) pass++; else { fail++; console.log(`✗ ${label} ${extra}`); }
};

// --- WAV
const mk = (n, val) => {
  const d = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { d[2 * i] = val & 255; d[2 * i + 1] = (val >> 8) & 255; }
  return buildWav(d, 24000);
};
const a = mk(2400, 1000), b = mk(4800, -1000);
const merged = mergeWavBytes([a, b], 100);
const p = parseWav(merged);
ok("fusion : WAV valide", p !== null);
ok("fusion : 24 kHz mono 16 bits", p && p.sampleRate === 24000 && p.channels === 1 && p.bitsPerSample === 16);
// 2400 + 4800 échantillons + 100 ms de silence (2400 échantillons) = 9600 échantillons
ok("fusion : durée = 2 segments + silence", p && p.data.length === (2400 + 4800 + 2400) * 2, `(obtenu ${p && p.data.length / 2})`);
ok("fusion : en-tête RIFF cohérent", new DataView(merged.buffer).getUint32(4, true) === merged.length - 8);

// WAV avec chunk LIST avant data (comme certains encodeurs)
const base = mk(100, 5);
const list = new Uint8Array(8 + 4);
list.set([76, 73, 83, 84], 0); new DataView(list.buffer).setUint32(4, 4, true);
const withList = new Uint8Array(base.length + list.length);
withList.set(base.subarray(0, 36), 0); withList.set(list, 36); withList.set(base.subarray(36), 36 + list.length);
const pl = parseWav(withList);
ok("analyse : chunk LIST ignoré", pl && pl.data.length === 200, `(obtenu ${pl && pl.data.length})`);

// format différent ignoré
const other = buildWav(new Uint8Array(200), 16000);
const m2 = parseWav(mergeWavBytes([a, other], 0));
ok("fusion : format différent ignoré", m2 && m2.data.length === 4800);
ok("analyse : pas un WAV", parseWav(new Uint8Array(100)) === null);

// --- hauteur Edge
const F = "fr-FR-DeniseNeural", M = "fr-FR-HenriNeural";
ok("hauteur : 0 st = 0 Hz", semitonesToEdgeHz(F, 0) === 0);
ok("hauteur : voix féminine +2 st ≈ +24 Hz", semitonesToEdgeHz(F, 2) === 24, `(obtenu ${semitonesToEdgeHz(F, 2)})`);
ok("hauteur : voix masculine +2 st ≈ +15 Hz", semitonesToEdgeHz(M, 2) === 15, `(obtenu ${semitonesToEdgeHz(M, 2)})`);
ok("hauteur : −3 st voix masculine négatif", semitonesToEdgeHz(M, -3) < 0);
ok("hauteur : borné à +50 Hz", semitonesToEdgeHz(F, 12) === 50);
ok("hauteur : borné à −50 Hz", semitonesToEdgeHz(F, -12) === -50 || semitonesToEdgeHz(F, -12) >= -50);
ok("hauteur : ancien calcul (±4 Hz max) dépassé", Math.abs(semitonesToEdgeHz(F, 6)) > 4);

console.log(`\n${pass} réussis, ${fail} échoués`);
process.exit(fail ? 1 : 0);
