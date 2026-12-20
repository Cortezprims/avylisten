// AVYLISTEN — Normalisation du texte avant synthèse vocale.
//
// Les moteurs TTS gratuits lisent mal les chiffres, les monnaies et les
// abréviations (« 1 399 FCFA », « 14h30 », « Dr », « 3,5 % »…). Ce module
// transforme le texte en ce qu'une personne dirait à voix haute. Il ne
// modifie QUE le texte envoyé au moteur : le texte affiché et surligné
// dans le lecteur reste intact.
//
// Fonctions pures, sans dépendance : testable sous Node (voir
// scripts/test-speech-normalize.mjs).

/* ------------------------------------------------------------------ */
/* Nombres en toutes lettres (français)                                */
/* ------------------------------------------------------------------ */

const UNITS = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
  "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize",
  "dix-sept", "dix-huit", "dix-neuf",
];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

/** 0..99. `finalS` : « quatre-vingts » prend un s en fin de nombre. */
function below100(n: number, finalS: boolean): string {
  if (n < 20) return UNITS[n];
  if (n < 70) {
    const t = Math.floor(n / 10);
    const u = n % 10;
    if (u === 0) return TENS[t];
    if (u === 1) return `${TENS[t]} et un`;
    return `${TENS[t]}-${UNITS[u]}`;
  }
  if (n < 80) {
    // 70..79 : soixante-dix, soixante et onze, soixante-douze…
    const r = n - 60;
    if (r === 11) return "soixante et onze";
    return `soixante-${UNITS[r]}`;
  }
  // 80..99 : quatre-vingt(s)…
  if (n === 80) return finalS ? "quatre-vingts" : "quatre-vingt";
  return `quatre-vingt-${UNITS[n - 80]}`;
}

/** 0..999. */
function below1000(n: number, finalS: boolean): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h > 0) {
    if (h === 1) parts.push("cent");
    else parts.push(`${UNITS[h]} cent${r === 0 && finalS ? "s" : ""}`);
  }
  if (r > 0 || h === 0) parts.push(below100(r, finalS));
  return parts.join(" ");
}

/** Entier naturel (jusqu'à 999 999 999 999 999) en toutes lettres. */
export function frNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  let n = Math.floor(Math.abs(value));
  if (n > 999_999_999_999_999) return String(value);
  const neg = value < 0;
  if (n === 0) return "zéro";

  const scales: { v: number; one: string; many: string }[] = [
    { v: 1_000_000_000_000, one: "billion", many: "billions" },
    { v: 1_000_000_000, one: "milliard", many: "milliards" },
    { v: 1_000_000, one: "million", many: "millions" },
  ];
  const out: string[] = [];
  for (const s of scales) {
    const g = Math.floor(n / s.v);
    if (g > 0) {
      out.push(`${below1000(g, true)} ${g > 1 ? s.many : s.one}`);
      n -= g * s.v;
    }
  }
  const thousands = Math.floor(n / 1000);
  if (thousands > 0) {
    // « mille » est invariable ; « un mille » n'existe pas
    out.push(thousands === 1 ? "mille" : `${below1000(thousands, false)} mille`);
    n -= thousands * 1000;
  }
  if (n > 0) out.push(below1000(n, true));
  return (neg ? "moins " : "") + out.join(" ");
}

/** Nombre ordinal court (1er, 2e, 3e…) en toutes lettres. */
export function frOrdinal(n: number, feminine = false): string {
  if (n === 1) return feminine ? "première" : "premier";
  let w = frNumber(n);
  if (w.endsWith("s") && !w.endsWith("trois") && !w.endsWith("six")) {
    // « quatre-vingts » → « quatre-vingtième », « deux cents » → « deux centième »
    w = w.slice(0, -1);
  }
  if (w.endsWith("e")) w = w.slice(0, -1); // quatre → quatr
  else if (w.endsWith("f")) w = w.slice(0, -1) + "v"; // neuf → neuv
  else if (w.endsWith("q")) w = w + "u"; // cinq → cinqu
  return `${w}ième`;
}

/* ------------------------------------------------------------------ */
/* Données                                                             */
/* ------------------------------------------------------------------ */

const MONTHS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

const CURRENCIES_FR: { src: string; one: string; many: string }[] = [
  { src: "(?:F\\.?\\s?CFA|FCFA|XAF|XOF)", one: "franc CFA", many: "francs CFA" },
  { src: "(?:€|EUR|euros?)", one: "euro", many: "euros" },
  { src: "(?:\\$|USD|dollars?)", one: "dollar", many: "dollars" },
  { src: "(?:£|GBP)", one: "livre sterling", many: "livres sterling" },
];

const UNIT_WORDS_FR: Record<string, [string, string]> = {
  km: ["kilomètre", "kilomètres"],
  m: ["mètre", "mètres"],
  cm: ["centimètre", "centimètres"],
  mm: ["millimètre", "millimètres"],
  kg: ["kilogramme", "kilogrammes"],
  g: ["gramme", "grammes"],
  mg: ["milligramme", "milligrammes"],
  l: ["litre", "litres"],
  ml: ["millilitre", "millilitres"],
  ha: ["hectare", "hectares"],
  mo: ["mégaoctet", "mégaoctets"],
  go: ["gigaoctet", "gigaoctets"],
  ko: ["kilooctet", "kilooctets"],
};

const ABBREVIATIONS_FR: [RegExp, string][] = [
  [/\bMme\b\.?/g, "Madame"],
  [/\bMmes\b\.?/g, "Mesdames"],
  [/\bMlle\b\.?/g, "Mademoiselle"],
  [/\bMM\.(?=\s)/g, "Messieurs"],
  [/\bM\.(?=\s+[A-ZÉÈÀ])/g, "Monsieur"],
  [/\bDr\b\.?/g, "Docteur"],
  [/\bPr\b\.?(?=\s+[A-ZÉÈÀ])/g, "Professeur"],
  [/\bMe\b(?=\s+[A-ZÉÈÀ][a-zéèê]+)/g, "Maître"],
  [/\betc\.(?=\s|$)/gi, "et cetera"],
  [/\bn°\s?(?=\d)/gi, "numéro "],
  [/\bN°\s?(?=\d)/g, "numéro "],
  [/\bav\.\s?J\.?-?C\.?/gi, "avant Jésus-Christ"],
  [/\bap\.\s?J\.?-?C\.?/gi, "après Jésus-Christ"],
  [/\bcf\.(?=\s)/gi, "voir"],
  [/\bc-à-d\.?/gi, "c'est-à-dire"],
  [/\bp\.\s?ex\./gi, "par exemple"],
  [/\bex\.(?=\s)/gi, "exemple"],
  [/\bS\.A\.R\.L\.?/g, "SARL"],
  [/\bCEMAC\b/g, "CEMAC"],
];

/* ------------------------------------------------------------------ */
/* Aides                                                               */
/* ------------------------------------------------------------------ */

/** « 1 399 », « 1.399 », « 1 399 » → 1399 (sinon NaN). */
function parseGrouped(raw: string): number {
  const cleaned = raw.replace(/[\s\u00a0\u202f.]/g, "");
  return /^\d+$/.test(cleaned) ? Number(cleaned) : NaN;
}

function plural(n: number, one: string, many: string): string {
  return n > 1 ? many : one;
}

function romanToInt(s: string): number {
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = map[s[i]];
    const next = map[s[i + 1]] ?? 0;
    total += cur < next ? -cur : cur;
  }
  return total;
}

/** Décimale « 3,5 » ou « 3.5 » → « trois virgule cinq ». */
function decimalToWords(intPart: string, frac: string): string {
  const i = parseGrouped(intPart);
  if (Number.isNaN(i)) return `${intPart},${frac}`;
  // les zéros initiaux se disent un par un : 3,05 → trois virgule zéro cinq
  let fracWords = "";
  let rest = frac;
  while (rest.startsWith("0")) {
    fracWords += "zéro ";
    rest = rest.slice(1);
  }
  if (rest) fracWords += frNumber(Number(rest));
  return `${frNumber(i)} virgule ${fracWords.trim()}`;
}

/* ------------------------------------------------------------------ */
/* Normalisation française                                             */
/* ------------------------------------------------------------------ */

const NUM = "\\d{1,3}(?:[\\s\\u00a0\\u202f]\\d{3})+|\\d+";

function normalizeFr(input: string): string {
  let t = input;

  // URL et e-mails : illisibles à voix haute
  t = t.replace(/https?:\/\/\S+|www\.\S+/gi, "lien");
  t = t.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "adresse e-mail");

  // abréviations courantes
  for (const [re, rep] of ABBREVIATIONS_FR) t = t.replace(re, rep);

  // siècles : XIXe siècle, XXIe siècle
  t = t.replace(/\b([IVXLC]{1,6})(?:e|ème|eme|er|ère)\s+(siècles?)/g, (_m, rom: string, sw: string) => {
    const n = romanToInt(rom);
    return `${n === 1 ? "premier" : frOrdinal(n)} ${sw}`;
  });

  // dates jj/mm/aaaa et jj.mm.aaaa et jj-mm-aaaa
  t = t.replace(/\b(0?[1-9]|[12]\d|3[01])[/.\-](0?[1-9]|1[0-2])[/.\-](\d{4})\b/g, (_m, d: string, mo: string, y: string) => {
    const day = Number(d) === 1 ? "premier" : frNumber(Number(d));
    return `${day} ${MONTHS_FR[Number(mo) - 1]} ${frNumber(Number(y))}`;
  });

  // heures : 14h30, 9 h, 18H05
  t = t.replace(/\b([01]?\d|2[0-3])\s?[hH]\s?([0-5]\d)?\b/g, (_m, h: string, mi: string | undefined) => {
    const hours = Number(h);
    // « une heure », « vingt et une heures » (féminin)
    const hw = `${frNumber(hours).replace(/\bun$/, "une")} ${plural(hours, "heure", "heures")}`;
    if (!mi) return hw;
    return Number(mi) === 0 ? hw : `${hw} ${frNumber(Number(mi))}`;
  });

  // monnaies : « 1 399 FCFA », « 25,50 € », « 3 000 000 XAF »
  for (const cur of CURRENCIES_FR) {
    const re = new RegExp(`(${NUM})(?:[,.](\\d{1,2}))?\\s?${cur.src}(?![A-Za-zÀ-ÿ])`, "gi");
    t = t.replace(re, (_m, whole: string, cents?: string) => {
      const w = parseGrouped(whole);
      if (Number.isNaN(w)) return _m;
      let s = `${frNumber(w)} ${plural(w, cur.one, cur.many)}`;
      if (cents) {
        const c = Number(cents.padEnd(2, "0"));
        if (c > 0) s += ` ${frNumber(c)}`;
      }
      return s;
    });
  }

  // pourcentages : « 3,5 % », « 12% »
  t = t.replace(new RegExp(`(${NUM})(?:[,.](\\d+))?\\s?%`, "g"), (_m, whole: string, frac?: string) => {
    return (frac ? decimalToWords(whole, frac) : frNumber(parseGrouped(whole))) + " pour cent";
  });

  // unités : « 5 km », « 2,5 kg »
  t = t.replace(
    new RegExp(`(${NUM})(?:[,.](\\d+))?\\s?(km|cm|mm|kg|mg|ml|ha|ko|mo|go|m|g|l)\\b(?!['’.]\\w)`, "g"),
    (m, whole: string, frac: string | undefined, unit: string) => {
      const words = UNIT_WORDS_FR[unit.toLowerCase()];
      if (!words) return m;
      const w = parseGrouped(whole);
      if (Number.isNaN(w)) return m;
      if (frac) return `${decimalToWords(whole, frac)} ${words[1]}`;
      return `${frNumber(w)} ${plural(w, words[0], words[1])}`;
    }
  );

  // ordinaux : 1er, 1re, 2e, 2ème, 3è, 21e
  t = t.replace(/\b(\d{1,4})(er|re|ère|e|è|ème|eme|nd|nde)\b/g, (_m, n: string, suf: string) => {
    const num = Number(n);
    const fem = suf === "re" || suf === "ère" || suf === "nde";
    return frOrdinal(num, fem);
  });

  // décimales : 3,5 / 12.75 (évite les numéros de version a.b.c)
  t = t.replace(/\b(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*|\d+),(\d+)\b/g, (_m, whole: string, frac: string) =>
    decimalToWords(whole, frac)
  );
  t = t.replace(/(?<![\d.])\b(\d+)\.(\d{1,2})\b(?!\.?\d)/g, (_m, whole: string, frac: string) =>
    decimalToWords(whole, frac)
  );

  // entiers restants (avec séparateurs de milliers)
  t = t.replace(new RegExp(`\\b(?:${NUM})\\b`, "g"), (m) => {
    const n = parseGrouped(m);
    return Number.isNaN(n) || n > 999_999_999_999_999 ? m : frNumber(n);
  });

  // 1.399 : séparateur point de milliers
  t = t.replace(/\b(\d{1,3}(?:\.\d{3})+)\b/g, (m) => {
    const n = parseGrouped(m);
    return Number.isNaN(n) ? m : frNumber(n);
  });

  return t;
}

/* ------------------------------------------------------------------ */
/* Nettoyage commun à toutes les langues                               */
/* ------------------------------------------------------------------ */

function commonCleanup(input: string): string {
  let t = input;
  // puces / symboles décoratifs lus à voix haute par certains moteurs
  t = t.replace(/[•◦▪■□●○◆◇★☆►▶➤✔✓✗✘→←↑↓]/g, ", ");
  t = t.replace(/[_*#~^`|\\]+/g, " ");
  // ponctuation répétée : « !!! », « ??? », « ..... »
  t = t.replace(/([!?])\1{1,}/g, "$1");
  t = t.replace(/\.{4,}/g, "…");
  // tirets de liste / de séparation
  t = t.replace(/(^|\s)[-–—]{2,}(\s|$)/g, "$1, $2");
  // espaces avant ponctuation et espaces multiples
  t = t.replace(/\s+([,.;:!?])/g, "$1");
  t = t.replace(/[ \t\u00a0\u202f]{2,}/g, " ");
  return t.trim();
}

/**
 * Prépare un texte pour la synthèse vocale.
 * @param lang code de langue court (fr, en, es…). Seul le français reçoit
 * la conversion des chiffres (les moteurs anglais/espagnol… les lisent déjà
 * correctement) ; le nettoyage commun s'applique à toutes les langues.
 */
export function normalizeForSpeech(text: string, lang = "fr"): string {
  const base = commonCleanup(text);
  return lang === "fr" ? commonCleanup(normalizeFr(base)) : base;
}
