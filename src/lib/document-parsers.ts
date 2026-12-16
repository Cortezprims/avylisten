// AVYLISTEN — Extraction de texte depuis PDF, DOCX, TXT, Markdown, RTF, HTML
// Tout se fait côté client : vos documents ne quittent jamais votre appareil.

import { cleanText, markdownToPlain } from "./text-processing";

export type DocFormat = "pdf" | "docx" | "txt" | "md" | "html" | "rtf";

export interface ParsedDocument {
  text: string;
  format: DocFormat;
  pages?: number;
}

export class DocumentParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentParseError";
  }
}

export const ACCEPTED_EXTENSIONS = ["pdf", "docx", "txt", "md", "markdown", "html", "htm", "rtf"];

export const FORMAT_LABELS: Record<DocFormat, string> = {
  pdf: "PDF",
  docx: "Word (DOCX)",
  txt: "Texte (TXT)",
  md: "Markdown",
  html: "HTML",
  rtf: "RTF",
};

export function extensionOf(fileName: string): string {
  const parts = fileName.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

export function fileToFormat(fileName: string): DocFormat | null {
  const ext = extensionOf(fileName);
  switch (ext) {
    case "pdf":
      return "pdf";
    case "docx":
      return "docx";
    case "txt":
      return "txt";
    case "md":
    case "markdown":
      return "md";
    case "html":
    case "htm":
      return "html";
    case "rtf":
      return "rtf";
    default:
      return null;
  }
}

/** Parseur RTF minimaliste (groupe par groupe, sans dépendance externe). */
export function rtfToText(rtf: string): string {
  let out = "";
  let i = 0;
  const skipGroups = new Set([
    "fonttbl",
    "colortbl",
    "stylesheet",
    "info",
    "pict",
    "object",
    "header",
    "footer",
    "listtable",
    "listoverridetable",
    "generator",
  ]);
  // pile : true = groupe à ignorer
  const stack: boolean[] = [false];

  while (i < rtf.length) {
    const ch = rtf[i];
    if (ch === "{") {
      // regarde le premier mot de contrôle du groupe
      const rest = rtf.slice(i + 1, i + 40);
      const m = rest.match(/^\\([a-zA-Z]+)/);
      const skipping = stack[stack.length - 1] || (m ? skipGroups.has(m[1]) : false);
      stack.push(skipping);
      i++;
    } else if (ch === "}") {
      stack.pop();
      if (stack.length === 0) stack.push(false);
      i++;
    } else if (ch === "\\") {
      i++;
      const ctrl = rtf.slice(i).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (ctrl) {
        const [, word, param] = ctrl;
        i += ctrl[0].length;
        const skipping = stack[stack.length - 1];
        if (!skipping) {
          if (word === "par" || word === "line") out += "\n";
          else if (word === "tab") out += " ";
          else if (word === "u" && param) {
            const code = parseInt(param, 10);
            out += String.fromCharCode(code < 0 ? code + 65536 : code);
          }
        }
      } else if (rtf[i] === "'") {
        // caractère hexadécimal (cp1252)
        const hex = rtf.slice(i + 1, i + 3);
        i += 3;
        if (!stack[stack.length - 1]) {
          out += cp1252Char(parseInt(hex, 16));
        }
      } else {
        i++;
      }
    } else if (ch === "\n" || ch === "\r") {
      i++;
    } else {
      if (!stack[stack.length - 1]) out += ch;
      i++;
    }
  }
  return out;
}

const CP1252_EXTRA: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡",
  0x88: "ˆ", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x91: "‘", 0x92: "’",
  0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™",
  0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
};

function cp1252Char(code: number): string {
  if (CP1252_EXTRA[code]) return CP1252_EXTRA[code];
  if (code >= 0x20 && code < 0x7f) return String.fromCharCode(code);
  return "";
}

/** Extrait le texte d'un fichier HTML. */
export function htmlToText(html: string): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    // secours serveur : expression régulière basique
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ");
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript").forEach((el) => el.remove());
  return doc.body?.textContent ?? "";
}

/** Extrait le texte d'un PDF avec pdf.js (côté client). */
export async function pdfToText(
  file: File,
  onProgress?: (page: number, total: number) => void
): Promise<ParsedDocument> {
  const pdfjs = await import("pdfjs-dist");
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let pageText = "";
    for (const item of content.items as Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>) {
      if (typeof item.str !== "string") continue;
      const y = item.transform ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
        pageText += "\n";
      }
      pageText += item.str;
      if (item.hasEOL) pageText += "\n";
      if (y !== null) lastY = y;
    }
    pages.push(pageText);
    onProgress?.(p, pdf.numPages);
  }
  const text = pages.join("\n\n");
  if (!text.trim()) {
    throw new DocumentParseError(
      "Ce PDF ne contient pas de texte extractible (probablement un scan d'images). Essayez un PDF textuel ou un fichier Word/TXT."
    );
  }
  return { text: cleanText(text), format: "pdf", pages: pdf.numPages };
}

/** Extrait le texte d'un DOCX avec mammoth (côté client). */
export async function docxToText(file: File): Promise<ParsedDocument> {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = result?.value ?? "";
  if (!text.trim()) {
    throw new DocumentParseError("Aucun texte n'a pu être extrait de ce document Word.");
  }
  return { text: cleanText(text), format: "docx" };
}

/** Point d'entrée principal : extrait le texte nettoyé d'un fichier. */
export async function parseDocument(
  file: File,
  onProgress?: (label: string) => void
): Promise<ParsedDocument> {
  const format = fileToFormat(file.name);
  if (!format) {
    throw new DocumentParseError(
      `Format non pris en charge (${extensionOf(file.name) || "inconnu"}). Formats acceptés : PDF, DOCX, TXT, MD, HTML, RTF.`
    );
  }

  onProgress?.("Lecture du fichier…");

  if (format === "pdf") {
    onProgress?.("Extraction du texte du PDF…");
    return pdfToText(file, (page, total) =>
      onProgress?.(`Extraction du texte du PDF… (page ${page}/${total})`)
    );
  }

  if (format === "docx") {
    onProgress?.("Extraction du texte du document Word…");
    return docxToText(file);
  }

  const raw = await file.text();

  if (format === "txt") {
    onProgress?.("Analyse du fichier texte…");
    return { text: cleanText(raw), format: "txt" };
  }
  if (format === "md") {
    onProgress?.("Analyse du fichier Markdown…");
    return { text: cleanText(markdownToPlain(raw)), format: "md" };
  }
  if (format === "html") {
    onProgress?.("Extraction du texte HTML…");
    return { text: cleanText(htmlToText(raw)), format: "html" };
  }
  if (format === "rtf") {
    onProgress?.("Extraction du texte RTF…");
    return { text: cleanText(rtfToText(raw)), format: "rtf" };
  }

  throw new DocumentParseError("Format non pris en charge.");
}
