// Vérifie le port TypeScript de Sec-MS-GEC v2 contre la référence Python.
import { generateSecMsGecV2 } from "/home/z/my-project/src/lib/edge-drm.ts";
import { execSync } from "child_process";

const samples = [1732732200, 1732732600, 1732732200.37, 1790000000.99, 1600000000];

let allOk = true;
for (const ts of samples) {
  const py = execSync(
    `python3 -c "import edge_tts.drm as d; print(d.generate_sec_ms_gec_v2(${ts}))"`,
    { encoding: "utf-8" }
  ).trim();
  const js = generateSecMsGecV2(ts);
  const ok = py === js;
  if (!ok) allOk = false;
  console.log(`ts=${ts} ${ok ? "OK" : "ÉCHEC"}`);
  if (!ok) {
    console.log("  python:", py);
    console.log("  js    :", js);
  }
}
console.log(allOk ? "PORT VALIDÉ" : "PORT INVALIDE");
process.exit(allOk ? 0 : 1);
