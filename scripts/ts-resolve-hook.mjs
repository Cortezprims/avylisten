// Hook de résolution : permet d'importer sous Node des modules TypeScript
// sans extension (« ./tts-engines » → « ./tts-engines.ts »), comme le fait Next.js.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier) && context.parentURL) {
    const base = path.dirname(fileURLToPath(context.parentURL));
    const candidate = path.resolve(base, specifier + ".ts");
    if (existsSync(candidate)) return nextResolve(pathToFileURL(candidate).href, context);
  }
  return nextResolve(specifier, context);
}
