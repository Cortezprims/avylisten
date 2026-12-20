// AVYLISTEN — Nettoyage, segmentation et statistiques de texte

export interface TextStats {
  charCount: number;
  wordCount: number;
  estMinutes: number; // durée de lecture audio estimée à vitesse 1.0 (~155 mots/min)
}

export interface SegmentResult {
  blocks: string[];
  fullText: string;
}

/** Nettoie un texte brut extrait d'un document. */
export function cleanText(raw: string): string {
  let t = raw.replace(/\r\n?/g, "\n");

  // Recolle les mots coupés en fin de ligne (césure) : "mot-\nsuite" -> "motsuite"
  t = t.replace(/([a-zàâçéèêëîïôûùüÿñæœ])-[ \t]*\n[ \t]*([a-zàâçéèêëîïôûùüÿñæœ])/gi, "$1$2");

  // Supprime les numéros de page isolés et les lignes de tirets/points de séparation
  t = t
    .split("\n")
    .filter((line) => {
      const s = line.trim();
      if (!s) return true;
      if (/^\d{1,5}$/.test(s)) return false; // numéro de page seul
      if (/^[-–—_=*·.•\s]{4,}$/.test(s)) return false; // séparateur décoratif
      return true;
    })
    .join("\n");

  // Normalise les espaces, garde les sauts de paragraphe
  t = t
    .replace(/[ \t\u00a0\u200b]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return t;
}

/** Convertit un Markdown léger en texte parlé propre. */
export function markdownToPlain(md: string): string {
  let t = md;
  t = t.replace(/```[\s\S]*?```/g, (m) => m.replace(/```/g, "")); // blocs de code -> texte
  t = t.replace(/`([^`]*)`/g, "$1");
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, ""); // images
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"); // liens -> libellé
  t = t.replace(/^#{1,6}\s+/gm, ""); // titres
  t = t.replace(/^>\s?/gm, ""); // citations
  t = t.replace(/^(\s*)[-*+]\s+/gm, "$1"); // listes
  t = t.replace(/(\*\*|__)(.*?)\1/g, "$2"); // gras
  t = t.replace(/(\*|_)(.*?)\1/g, "$2"); // italique
  t = t.replace(/~~(.*?)~~/g, "$1"); // barré
  t = t.replace(/\|/g, " "); // tableaux
  return t;
}

/** Coupe un texte en phrases. */
function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?…]+[.!?…]*["'»")\\]*\\s*/g);
  if (!matches) return text.trim() ? [text.trim()] : [];
  return matches.map((s) => s.trim()).filter(Boolean);
}

/**
 * Segmente un texte nettoyé en blocs lisibles (~2 phrases, ≤ 320 caractères).
 * Chaque bloc est une unité de lecture : surlignage, navigation et découpage TTS.
 */
export function segmentText(text: string, maxLen = 300): SegmentResult {
  const cleaned = cleanText(text);
  const blocks: string[] = [];
  const paragraphs = cleaned.split(/\n{2,}/);

  for (const para of paragraphs) {
    const lines = para.split("\n").join(" ").trim();
    if (!lines) continue;
    const sentences = splitSentences(lines);

    let current = "";
    let sentenceCount = 0;
    const push = () => {
      const block = current.trim();
      if (block) blocks.push(block);
      current = "";
      sentenceCount = 0;
    };

    for (const sentence of sentences) {
      // Phrase unique trop longue : découpe par morceaux de ~maxLen
      if (sentence.length > maxLen) {
        if (current.trim()) push();
        let rest = sentence;
        while (rest.length > maxLen) {
          let cut = rest.lastIndexOf(" ", maxLen);
          if (cut < maxLen * 0.6) cut = maxLen;
          blocks.push(rest.slice(0, cut).trim());
          rest = rest.slice(cut).trim();
        }
        current = rest + " ";
        continue;
      }
      if (current.length + sentence.length > maxLen || sentenceCount >= 3) {
        push();
      }
      current += sentence + " ";
      sentenceCount++;
    }
    push();
  }

  return { blocks, fullText: cleaned };
}

export function textStats(text: string): TextStats {
  const charCount = text.length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    charCount,
    wordCount,
    estMinutes: Math.max(1, Math.round(wordCount / 155)),
  };
}

/** Formate une durée en secondes vers "1 h 05 min" ou "12 min". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${m} min`;
}

/** Formate une taille de fichier. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}
