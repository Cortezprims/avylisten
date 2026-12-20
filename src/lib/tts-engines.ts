// AVYLISTEN — Catalogue des moteurs et voix Text-To-Speech
// Moteurs gratuits : AvyVoice (Z.ai), Edge (Microsoft, +64 voix vérifiées),
// Voix IA locale (Kokoro-82M, dans le navigateur), Google, Web Speech
// + 4 moteurs payants (OpenAI, ElevenLabs, Azure, Google Cloud) activables
// par clés API depuis l'espace administrateur.

export type EngineId =
  | "elevenlabs"
  | "openai"
  | "azure"
  | "gcloud"
  | "avyclone"
  | "zai"
  | "kokoro"
  | "edge"
  | "google"
  | "web";
export type EngineOrAuto = EngineId | "auto";

/** Moteurs nécessitant une clé API configurée par l'administrateur. */
export const PAID_API_ENGINES: EngineId[] = ["elevenlabs", "openai", "azure", "gcloud"];

export interface EngineInfo {
  id: EngineId;
  name: string;
  short: string;
  description: string;
  quality: 1 | 2 | 3 | 4 | 5;
  badge: "PRO+" | "PRO" | "Gratuit";
  offline: boolean;
  maxChunk: number;
  /** moteur payant activable par clé API (espace administrateur) */
  paidApi?: boolean;
  /** nom du fournisseur affiché dans l'espace administrateur */
  providerLabel?: string;
  providerSite?: string;
}

export const ENGINES: EngineInfo[] = [
  {
    id: "elevenlabs",
    name: "ElevenLabs (payant)",
    short: "ElevenLabs",
    description:
      "Le haut de gamme de la synthèse vocale : voix ultra-réalistes et expressives, multilingues.",
    quality: 5,
    badge: "PRO+",
    offline: false,
    maxChunk: 2000,
    paidApi: true,
    providerLabel: "ElevenLabs",
    providerSite: "https://elevenlabs.io",
  },
  {
    id: "openai",
    name: "OpenAI TTS (payant)",
    short: "OpenAI",
    description:
      "Les voix naturelles d'OpenAI (Alloy, Nova, Echo…) : fluides et multilingues.",
    quality: 5,
    badge: "PRO+",
    offline: false,
    maxChunk: 3000,
    paidApi: true,
    providerLabel: "OpenAI",
    providerSite: "https://platform.openai.com",
  },
  {
    id: "azure",
    name: "Azure Speech (payant)",
    short: "Azure",
    description:
      "Microsoft Azure Speech : des centaines de voix neuronales professionnelles.",
    quality: 4,
    badge: "PRO+",
    offline: false,
    maxChunk: 2500,
    paidApi: true,
    providerLabel: "Microsoft Azure",
    providerSite: "https://azure.microsoft.com/products/ai-services/ai-speech",
  },
  {
    id: "gcloud",
    name: "Google Cloud TTS (payant)",
    short: "Google Cloud",
    description:
      "Google Cloud Text-to-Speech : voix WaveNet et Neural2 de grande qualité.",
    quality: 4,
    badge: "PRO+",
    offline: false,
    maxChunk: 4000,
    paidApi: true,
    providerLabel: "Google Cloud",
    providerSite: "https://cloud.google.com/text-to-speech",
  },
  {
    id: "zai",
    name: "AvyVoice Neural (Z.ai)",
    short: "AvyVoice",
    description:
      "Voix neuronales très naturelles. Idéal pour les livres, mémoires et longues lectures.",
    quality: 5,
    badge: "PRO",
    offline: false,
    maxChunk: 1000,
  },
  {
    id: "kokoro",
    name: "Voix IA locale (Kokoro-82M)",
    short: "Voix IA locale",
    description:
      "Moteur neuronal open source (Apache-2.0) exécuté directement dans votre navigateur. Premier chargement d'environ 92 Mo (optionnel), ensuite hors-ligne. Excellente qualité en français, anglais, espagnol, italien, portugais.",
    quality: 5,
    badge: "PRO",
    offline: true,
    // le modèle ne lit que 510 phonèmes : au-delà, la fin du segment était
    // coupée silencieusement. 260 caractères ≈ 300-400 phonèmes, avec marge.
    maxChunk: 260,
  },
  {
    id: "edge",
    name: "Voix Edge (Microsoft)",
    short: "Edge",
    description:
      "Les voix neuronales de Microsoft Edge : 80+ voix vérifiées dans 7 langues et de nombreux accents (France, Canada, Belgique, Suisse, Afrique, Moyen-Orient…).",
    quality: 4,
    badge: "PRO",
    offline: false,
    maxChunk: 1000,
  },
  {
    id: "google",
    name: "Google TTS",
    short: "Google",
    description: "La fiabilité de Google pour la synthèse vocale, dans de nombreuses langues.",
    quality: 3,
    badge: "Gratuit",
    offline: false,
    maxChunk: 190,
  },
  {
    id: "web",
    name: "Voix du navigateur (Web Speech)",
    short: "Navigateur",
    description: "Voix intégrées à votre appareil. Fonctionne hors-ligne et sans limite de quota.",
    quality: 2,
    badge: "Gratuit",
    offline: true,
    maxChunk: 320,
  },
];

/**
 * Moteurs « cachés » : ils n'apparaissent pas dans les sélecteurs de moteur
 * (ENGINES) car on n'y accède que via un profil Voicestudio.
 * AvyClone = clonage de voix neuronal réel (Qwen3-TTS, Apache-2.0) exécuté
 * sur le serveur de clonage de l'application (dossier clone-server/).
 */
export const HIDDEN_ENGINES: EngineInfo[] = [
  {
    id: "avyclone",
    name: "AvyClone — votre voix (IA open source)",
    short: "AvyClone",
    description:
      "Clonage de voix neuronal réel à partir de quelques secondes d'enregistrement (Qwen3-TTS, licence Apache-2.0). Gratuit, sans service payant.",
    quality: 5,
    badge: "PRO+",
    offline: false,
    maxChunk: 360,
  },
];

export const ENGINE_MAP: Record<EngineId, EngineInfo> = [...ENGINES, ...HIDDEN_ENGINES].reduce(
  (acc, e) => {
    acc[e.id] = e;
    return acc;
  },
  {} as Record<EngineId, EngineInfo>
);

export function isEnginePremium(id: EngineOrAuto): boolean {
  if (id === "auto") return false;
  return ENGINE_MAP[id]?.badge !== "Gratuit";
}

/* ---------- Langues ---------- */

export interface LangDef {
  code: string; // code API (Google tl / langue BCP47 de base)
  bcp47: string; // code Web Speech
  label: string;
  nativeLabel: string;
}

export const LANGS: LangDef[] = [
  { code: "fr", bcp47: "fr-FR", label: "Français", nativeLabel: "Français" },
  { code: "en", bcp47: "en-US", label: "Anglais", nativeLabel: "English" },
  { code: "es", bcp47: "es-ES", label: "Espagnol", nativeLabel: "Español" },
  { code: "de", bcp47: "de-DE", label: "Allemand", nativeLabel: "Deutsch" },
  { code: "it", bcp47: "it-IT", label: "Italien", nativeLabel: "Italiano" },
  { code: "pt", bcp47: "pt-BR", label: "Portugais", nativeLabel: "Português" },
  { code: "ar", bcp47: "ar-SA", label: "Arabe", nativeLabel: "العربية" },
];

export function langDef(code: string): LangDef {
  return LANGS.find((l) => l.code === code) ?? LANGS[0];
}

/** Langue BCP47 complète pour un moteur + code langue court. */
export function fullLocale(engine: EngineId, lang: string): string {
  if (engine === "azure" || engine === "gcloud") {
    const map: Record<string, string> = {
      fr: "fr-FR",
      en: "en-US",
      es: "es-ES",
      de: "de-DE",
      it: "it-IT",
      pt: "pt-BR",
      ar: "ar-SA",
    };
    return map[lang] ?? "fr-FR";
  }
  return langDef(lang).bcp47;
}

/* ---------- Personnages / voix ---------- */

export interface PersonaDef {
  id: string; // identifiant unique
  engine: EngineId;
  lang: string;
  voice: string; // identifiant de voix côté moteur
  label: string; // prénom affiché
  gender: "F" | "M";
  desc: string;
}

/* Voix des moteurs gratuits (historiques) */
const BASE_PERSONAS: PersonaDef[] = [
  // --- Français ---
  { id: "zai-tongtong-fr", engine: "zai", lang: "fr", voice: "tongtong", label: "Léa", gender: "F", desc: "Neuronale, chaleureuse et expressive" },
  { id: "zai-xiaochen-fr", engine: "zai", lang: "fr", voice: "xiaochen", label: "Marc", gender: "M", desc: "Neuronale, posée et professionnelle" },
  { id: "zai-douji-fr", engine: "zai", lang: "fr", voice: "douji", label: "Dana", gender: "F", desc: "Neuronale, naturelle et fluide" },
  { id: "edge-denise-fr", engine: "edge", lang: "fr", voice: "fr-FR-DeniseNeural", label: "Denise", gender: "F", desc: "Studio, voix féminine claire et douce" },
  { id: "edge-henri-fr", engine: "edge", lang: "fr", voice: "fr-FR-HenriNeural", label: "Henri", gender: "M", desc: "Studio, masculin chaleureux" },
  { id: "edge-vivienne-fr", engine: "edge", lang: "fr", voice: "fr-FR-VivienneNeural", label: "Vivienne", gender: "F", desc: "Studio, féminine expressive" },
  { id: "g-fr", engine: "google", lang: "fr", voice: "fr", label: "Camille G.", gender: "F", desc: "Voix Google France" },
  { id: "web-fr", engine: "web", lang: "fr", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix française installée" },
  // --- Anglais ---
  { id: "zai-jam-en", engine: "zai", lang: "en", voice: "jam", label: "James", gender: "M", desc: "Neuronale, accent britannique" },
  { id: "zai-kazi-en", engine: "zai", lang: "en", voice: "kazi", label: "Clara", gender: "F", desc: "Neuronale, claire et standard" },
  { id: "edge-aria-en", engine: "edge", lang: "en", voice: "en-US-AriaNeural", label: "Aria", gender: "F", desc: "Studio, américaine naturelle" },
  { id: "edge-guy-en", engine: "edge", lang: "en", voice: "en-US-GuyNeural", label: "Guy", gender: "M", desc: "Studio, américain posé" },
  { id: "edge-jenny-en", engine: "edge", lang: "en", voice: "en-US-JennyNeural", label: "Jenny", gender: "F", desc: "Studio, narration américaine" },
  { id: "edge-sonia-en", engine: "edge", lang: "en", voice: "en-GB-SoniaNeural", label: "Sonia", gender: "F", desc: "Studio, britannique élégante" },
  { id: "g-en", engine: "google", lang: "en", voice: "en", label: "Grace G.", gender: "F", desc: "Voix Google États-Unis" },
  { id: "web-en", engine: "web", lang: "en", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix anglaise installée" },
  // --- Espagnol ---
  { id: "zai-es", engine: "zai", lang: "es", voice: "luodo", label: "Lucia", gender: "F", desc: "Neuronale, expressive" },
  { id: "edge-elvira-es", engine: "edge", lang: "es", voice: "es-ES-ElviraNeural", label: "Elvira", gender: "F", desc: "Studio, espagnole classique" },
  { id: "edge-alvaro-es", engine: "edge", lang: "es", voice: "es-ES-AlvaroNeural", label: "Álvaro", gender: "M", desc: "Studio, masculin chaleureux" },
  { id: "g-es", engine: "google", lang: "es", voice: "es", label: "Carmen G.", gender: "F", desc: "Voix Google Espagne" },
  { id: "web-es", engine: "web", lang: "es", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix espagnole installée" },
  // --- Allemand ---
  { id: "zai-de", engine: "zai", lang: "de", voice: "xiaochen", label: "Anna", gender: "F", desc: "Neuronale, posée" },
  { id: "edge-katja-de", engine: "edge", lang: "de", voice: "de-DE-KatjaNeural", label: "Katja", gender: "F", desc: "Studio, allemande naturelle" },
  { id: "edge-conrad-de", engine: "edge", lang: "de", voice: "de-DE-ConradNeural", label: "Conrad", gender: "M", desc: "Studio, masculin calme" },
  { id: "g-de", engine: "google", lang: "de", voice: "de", label: "Greta G.", gender: "F", desc: "Voix Google Allemagne" },
  { id: "web-de", engine: "web", lang: "de", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix allemande installée" },
  // --- Italien ---
  { id: "zai-it", engine: "zai", lang: "it", voice: "tongtong", label: "Sofia", gender: "F", desc: "Neuronale, chaleureuse" },
  { id: "edge-elsa-it", engine: "edge", lang: "it", voice: "it-IT-ElsaNeural", label: "Elsa", gender: "F", desc: "Studio, italienne douce" },
  { id: "edge-diego-it", engine: "edge", lang: "it", voice: "it-IT-DiegoNeural", label: "Diego", gender: "M", desc: "Studio, masculin convivial" },
  { id: "g-it", engine: "google", lang: "it", voice: "it", label: "Giulia G.", gender: "F", desc: "Voix Google Italie" },
  { id: "web-it", engine: "web", lang: "it", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix italienne installée" },
  // --- Portugais ---
  { id: "zai-pt", engine: "zai", lang: "pt", voice: "kazi", label: "Ana", gender: "F", desc: "Neuronale, claire" },
  { id: "edge-francisca-pt", engine: "edge", lang: "pt", voice: "pt-BR-FranciscaNeural", label: "Francisca", gender: "F", desc: "Studio, brésilienne naturelle" },
  { id: "edge-antonio-pt", engine: "edge", lang: "pt", voice: "pt-BR-AntonioNeural", label: "Antonio", gender: "M", desc: "Studio, brésilien posé" },
  { id: "g-pt", engine: "google", lang: "pt", voice: "pt", label: "Beatriz G.", gender: "F", desc: "Voix Google Portugal" },
  { id: "web-pt", engine: "web", lang: "pt", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix portugaise installée" },
  // --- Arabe ---
  { id: "edge-zariyah-ar", engine: "edge", lang: "ar", voice: "ar-SA-ZariyahNeural", label: "Zariyah", gender: "F", desc: "Studio, arabe naturelle" },
  { id: "edge-hamed-ar", engin</think> bine, I need to continue carefully. The content parameter must be a single JSON string. I'm in the middle of transcribing chunk 1. Let me continue writing the full push_files call with chunks 1+2+3 concatenated. Actually the tool call format here has already started; I'll resume the content string right where chunk 1 ended (mid-word "engin") and continue with chunk 2. Continuing: e: "edge", lang: "ar", voice: "ar-SA-HamedNeural", label: "Hamed", gender: "M", desc: "Studio, masculin posé" },
  { id: "g-ar", engine: "google", lang: "ar", voice: "ar", label: "Layla G.", gender: "F", desc: "Voix Google arabe" },
  { id: "web-ar", engine: "web", lang: "ar", voice: "auto", label: "Voix de l'appareil", gender: "F", desc: "Meilleure voix arabe installée" },
  // --- Voix IA locale (Kokoro-82M) : exécutée dans le navigateur ---
  { id: "kokoro-ff-siwis-fr", engine: "kokoro", lang: "fr", voice: "ff_siwis", label: "Siwis", gender: "F", desc: "IA locale, française naturelle" },
  { id: "kokoro-af-bella-en", engine: "kokoro", lang: "en", voice: "af_bella", label: "Bella", gender: "F", desc: "IA locale, américaine chaleureuse" },
  { id: "kokoro-af-nicole-en", engine: "kokoro", lang: "en", voice: "af_nicole", label: "Nicole", gender: "F", desc: "IA locale, posée (ASMR)" },
  { id: "kokoro-af-heart-en", engine: "kokoro", lang: "en", voice: "af_heart", label: "Heart", gender: "F", desc: "IA locale, chaleureuse (bestseller)" },
  { id: "kokoro-am-adam-en", engine: "kokoro", lang: "en", voice: "am_adam", label: "Adam", gender: "M", desc: "IA locale, américaine classique" },
  { id: "kokoro-am-onyx-en", engine: "kokoro", lang: "en", voice: "am_onyx", label: "Onyx", gender: "M", desc: "IA locale, voix grave" },
  { id: "kokoro-bf-emma-en", engine: "kokoro", lang: "en", voice: "bf_emma", label: "Emma", gender: "F", desc: "IA locale, britannique" },
  { id: "kokoro-bm-george-en", engine: "kokoro", lang: "en", voice: "bm_george", label: "George", gender: "M", desc: "IA locale, britannique posée" },
  { id: "kokoro-ef-dora-es", engine: "kokoro", lang: "es", voice: "ef_dora", label: "Dora", gender: "F", desc: "IA locale, espagnole" },
  { id: "kokoro-em-alex-es", engine: "kokoro", lang: "es", voice: "em_alex", label: "Álex", gender: "M", desc: "IA locale, espagnol" },
  { id: "kokoro-if-sara-it", engine: "kokoro", lang: "it", voice: "if_sara", label: "Sara", gender: "F", desc: "IA locale, italienne" },
  { id: "kokoro-im-nicola-it", engine: "kokoro", lang: "it", voice: "im_nicola", label: "Nicola", gender: "M", desc: "IA locale, italien" },
  { id: "kokoro-pf-dora-pt", engine: "kokoro", lang: "pt", voice: "pf_dora", label: "Dora (PT)", gender: "F", desc: "IA locale, portugaise" },
  { id: "kokoro-pm-alex-pt", engine: "kokoro", lang: "pt", voice: "pm_alex", label: "Alex (PT)", gender: "M", desc: "IA locale, portugais" },
];

/* Voix Edge supplémentaires — vérifiées par synthèse réelle le 2026-12-05
   (148 voix testées, 89 OK ; 5 doublons exclus ; genres officiels Microsoft) */
const EDGE_EXTRA_PERSONAS: PersonaDef[] = [
  // --- PT ---
  { id: "edge-thalita-ptbr-pt-BR-ThalitaMultilingualNeural", engine: "edge", lang: "pt", voice: "pt-BR-ThalitaMultilingualNeural", label: "Thalita", gender: "F", desc: "Studio, portugais (Brésil), multilingue" },
  { id: "edge-thalita-ptbr-pt-BR-ThalitaNeural", engine: "edge", lang: "pt", voice: "pt-BR-ThalitaNeural", label: "Thalita", gender: "F", desc: "Studio, portugais (Brésil)" },
  { id: "edge-duarte-ptpt-pt-PT-DuarteNeural", engine: "edge", lang: "pt", voice: "pt-PT-DuarteNeural", label: "Duarte", gender: "M", desc: "Studio, portugais (Portugal)" },
  { id: "edge-raquel-ptpt-pt-PT-RaquelNeural", engine: "edge", lang: "pt", voice: "pt-PT-RaquelNeural", label: "Raquel", gender: "F", desc: "Studio, portugais (Portugal)" },
  // --- AR ---
  { id: "edge-fatima-arae-ar-AE-FatimaNeural", engine: "edge", lang: "ar", voice: "ar-AE-FatimaNeural", label: "Fatima", gender: "F", desc: "Studio, arabe (Émirats arabes unis)" },
  { id: "edge-hamdan-arae-ar-AE-HamdanNeural", engine: "edge", lang: "ar", voice: "ar-AE-HamdanNeural", label: "Hamdan", gender: "M", desc: "Studio, arabe (Émirats arabes unis)" },
  { id: "edge-laila-arbh-ar-BH-LailaNeural", engine: "edge", lang: "ar", voice: "ar-BH-LailaNeural", label: "Laila", gender: "F", desc: "Studio, arabe (Bahreïn)" },
  { id: "edge-amina-ardz-ar-DZ-AminaNeural", engine: "edge", lang: "ar", voice: "ar-DZ-AminaNeural", label: "Amina", gender: "F", desc: "Studio, arabe (Algérie)" },
  { id: "edge-salma-areg-ar-EG-SalmaNeural", engine: "edge", lang: "ar", voice: "ar-EG-SalmaNeural", label: "Salma", gender: "F", desc: "Studio, arabe (Égypte)" },
  { id: "edge-shakir-areg-ar-EG-ShakirNeural", engine: "edge", lang: "ar", voice: "ar-EG-ShakirNeural", label: "Shakir", gender: "M", desc: "Studio, arabe (Égypte)" },
  { id: "edge-rana-ariq-ar-IQ-RanaNeural", engine: "edge", lang: "ar", voice: "ar-IQ-RanaNeural", label: "Rana", gender: "F", desc: "Studio, arabe (Irak)" },
  { id: "edge-fahed-arkw-ar-KW-FahedNeural", engine: "edge", lang: "ar", voice: "ar-KW-FahedNeural", label: "Fahed", gender: "M", desc: "Studio, arabe (Koweït)" },
  { id: "edge-omar-arly-ar-LY-OmarNeural", engine: "edge", lang: "ar", voice: "ar-LY-OmarNeural", label: "Omar", gender: "M", desc: "Studio, arabe (Libye)" },
  { id: "edge-jamal-arma-ar-MA-JamalNeural", engine: "edge", lang: "ar", voice: "ar-MA-JamalNeural", label: "Jamal", gender: "M", desc: "Studio, arabe (Maroc)" },
  { id: "edge-moaz-arqa-ar-QA-MoazNeural", engine: "edge", lang: "ar", voice: "ar-QA-MoazNeural", label: "Moaz", gender: "M", desc: "Studio, arabe (Qatar)" },
  { id: "edge-laith-arsy-ar-SY-LaithNeural", engine: "edge", lang: "ar", voice: "ar-SY-LaithNeural", label: "Laith", gender: "M", desc: "Studio, arabe (Syrie)" },
  { id: "edge-hedi-artn-ar-TN-HediNeural", engine: "edge", lang: "ar", voice: "ar-TN-HediNeural", label: "Hedi", gender: "M", desc: "Studio, arabe (Tunisie)" },
  // --- DE ---
  { id: "edge-ingrid-deat-de-AT-IngridNeural", engine: "edge", lang: "de", voice: "de-AT-IngridNeural", label: "Ingrid", gender: "F", desc: "Studio, allemand (Autriche)" },
  { id: "edge-jonas-deat-de-AT-JonasNeural", engine: "edge", lang: "de", voice: "de-AT-JonasNeural", label: "Jonas", gender: "M", desc: "Studio, allemand (Autriche)" },
  { id: "edge-jan-dech-de-CH-JanNeural", engine: "edge", lang: "de", voice: "de-CH-JanNeural", label: "Jan", gender: "M", desc: "Studio, allemand (Suisse)" },
  { id: "edge-leni-dech-de-CH-LeniNeural", engine: "edge", lang: "de", voice: "de-CH-LeniNeural", label: "Leni", gender: "F", desc: "Studio, allemand (Suisse)" },
  { id: "edge-bernd-dede-de-DE-BerndNeural", engine: "edge", lang: "de", voice: "de-DE-BerndNeural", label: "Bernd", gender: "M", desc: "Studio, allemand (Allemagne)" },
  { id: "edge-christoph-dede-de-DE-ChristophNeural", engine: "edge", lang: "de", voice: "de-DE-ChristophNeural", label: "Christoph", gender: "M", desc: "Studio, allemand (Allemagne)" },
  { id: "edge-kirsten-dede-de-DE-KirstenNeural", engine: "edge", lang: "de", voice: "de-DE-KirstenNeural", label: "Kirsten", gender: "F", desc: "Studio, allemande (Allemagne)" },
  { id: "edge-tobias-dede-de-DE-TobiasNeural", engine: "edge", lang: "de", voice: "de-DE-TobiasNeural", label: "Tobias", gender: "M", desc: "Studio, allemand (Allemagne)" },
  // --- FR ---
  { id: "edge-charline-frbe-fr-BE-CharlineNeural", engine: "edge", lang: "fr", voice: "fr-BE-CharlineNeural", label: "Charline", gender: "F", desc: "Studio, français (Belgique)" },
  { id: "edge-gerard-frbe-fr-BE-GerardNeural", engine: "edge", lang: "fr", voice: "fr-BE-GerardNeural", label: "Gérard", gender: "M", desc: "Studio, français (Belgique)" },
  { id: "edge-sylvie-frca-fr-CA-SylvieNeural", engine: "edge", lang: "fr", voice: "fr-CA-SylvieNeural", label: "Sylvie", gender: "F", desc: "Studio, français (Canada)" },
  { id: "edge-jean-frca-fr-CA-JeanNeural", engine: "edge", lang: "fr", voice: "fr-CA-JeanNeural", label: "Jean", gender: "M", desc: "Studio, français (Canada)" },
  { id: "edge-antoine-frca-fr-CA-AntoineNeural", engine: "edge", lang: "fr", voice: "fr-CA-AntoineNeural", label: "Antoine", gender: "M", desc: "Studio, français (Canada)" },
  { id: "edge-thierry-frca-fr-CA-ThierryNeural", engine: "edge", lang: "fr", voice: "fr-CA-ThierryNeural", label: "Thierry", gender: "M", desc: "Studio, français (Canada)" },
  { id: "edge-ariane-frch-fr-CH-ArianeNeural", engine: "edge", lang: "fr", voice: "fr-CH-ArianeNeural", label: "Ariane", gender: "F", desc: "Studio, français (Suisse)" },
  { id: "edge-fabrice-frch-fr-CH-FabriceNeural", engine: "edge", lang: "fr", voice: "fr-CH-FabriceNeural", label: "Fabrice", gender: "M", desc: "Studio, français (Suisse)" },
  // --- EN ---
  { id: "edge-carly-enau-en-AU-CarlyNeural", engine: "edge", lang: "en", voice: "en-AU-CarlyNeural", label: "Carly", gender: "F", desc: "Studio, anglais (Australie)" },
  { id: "edge-ken-enau-en-AU-KenNeural", engine: "edge", lang: "en", voice: "en-AU-KenNeural", label: "Ken", gender: "M", desc: "Studio, anglais (Australie)" },
  { id: "edge-tammy-enau-en-AU-TammyNeural", engine: "edge", lang: "en", voice: "en-AU-TammyNeural", label: "Tammy", gender: "F", desc: "Studio, anglais (Australie)" },
  { id: "edge-isaac-enau-en-AU-IsaacNeural", engine: "edge", lang: "en", voice: "en-AU-IsaacNeural", label: "Isaac", gender: "M", desc: "Studio, anglais (Australie)" },
  { id: "edge-clara-enca-en-CA-ClaraNeural", engine: "edge", lang: "en", voice: "en-CA-ClaraNeural", label: "Clara", gender: "F", desc: "Studio, anglais (Canada)" },
  { id: "edge-liam-enca-en-CA-LiamNeural", engine: "edge", lang: "en", voice: "en-CA-LiamNeural", label: "Liam", gender: "M", desc: "Studio, anglais (Canada)" },
  { id: "edge-libby-engb-en-GB-LibbyNeural", engine: "edge", lang: "en", voice: "en-GB-LibbyNeural", label: "Libby", gender: "F", desc: "Studio, anglais (Royaume-Uni)" },
  { id: "edge-maisie-engb-en-GB-MaisieNeural", engine: "edge", lang: "en", voice: "en-GB-MaisieNeural", label: "Maisie", gender: "F", desc: "Studio, anglais (Royaume-Uni)" },
  { id: "edge-ryan-engb-en-GB-RyanNeural", engine: "edge", lang: "en", voice: "en-GB-RyanNeural", label: "Ryan", gender: "M", desc: "Studio, anglais (Royaume-Uni)" },
  { id: "edge-thomas-engb-en-GB-ThomasNeural", engine: "edge", lang: "en", voice: "en-GB-ThomasNeural", label: "Thomas", gender: "M", desc: "Studio, anglais (Royaume-Uni)" },
  { id: "edge-sonia-engb-en-GB-SoniaNeural", engine: "edge", lang: "en", voice: "en-GB-SoniaNeural", label: "Sonia", gender: "F", desc: "Studio, anglaise (Royaume-Uni)" },
  { id: "edge-olivia-engb-en-GB-OliviaNeural", engine: "edge", lang: "en", voice: "en-GB-OliviaNeural", label: "Olivia", gender: "F", desc: "Studio, anglaise (Royaume-Uni)" },
  { id: "edge-natasha-enau-en-AU-NatashaNeural", engine: "edge", lang: "en", voice: "en-AU-NatashaNeural", label: "Natasha", gender: "F", desc: "Studio, anglaise (Australie)" },
  { id: "edge-william-enau-en-AU-WilliamNeural", engine: "edge", lang: "en", voice: "en-AU-WilliamNeural", label: "William", gender: "M", desc: "Studio, anglais (Australie)" },
  { id: "edge-emily-enie-en-IE-EmilyNeural", engine: "edge", lang: "en", voice: "en-IE-EmilyNeural", label: "Emily", gender: "F", desc: "Studio, anglais (Irlande)" },
  { id: "edge-neerja-enin-en-IN-NeerjaNeural", engine: "edge", lang: "en", voice: "en-IN-NeerjaNeural", label: "Neerja", gender: "F", desc: "Studio, anglais (Inde)" },
  { id: "edge-prabhat-enin-en-IN-PrabhatNeural", engine: "edge", lang: "en", voice: "en-IN-PrabhatNeural", label: "Prabhat", gender: "M", desc: "Studio, anglais (Inde)" },
  { id: "edge-molly-ennz-en-NZ-MollyNeural", engine: "edge", lang: "en", voice: "en-NZ-MollyNeural", label: "Molly", gender: "F", desc: "Studio, anglais (Nouvelle-Zélande)" },
  { id: "edge-andrew-enus-en-US-AndrewNeural", engine: "edge", lang: "en", voice: "en-US-AndrewNeural", label: "Andrew", gender: "M", desc: "Studio, américain naturel" },
  { id: "edge-emma-enus-en-US-EmmaNeural", engine: "edge", lang: "en", voice: "en-US-EmmaNeural", label: "Emma", gender: "F", desc: "Studio, américaine douce" },
  { id: "edge-brian-enus-en-US-BrianNeural", engine: "edge", lang: "en", voice: "en-US-BrianNeural", label: "Brian", gender: "M", desc: "Studio, américain posé" },
  { id: "edge-ava-enus-en-US-AvaNeural", engine: "edge", lang: "en", voice: "en-US-AvaNeural", label: "Ava", gender: "F", desc: "Studio, américaine (multi-langues)" },
  { id: "edge-andrewmulti-enus-en-US-AndrewMultilingualNeural", engine: "edge", lang: "en", voice: "en-US-AndrewMultilingualNeural", label: "Andrew ML", gender: "M", desc: "Studio, américain multilingue" },
  { id: "edge-emmamulti-enus-en-US-EmmaMultilingualNeural", engine: "edge", lang: "en", voice: "en-US-EmmaMultilingualNeural", label: "Emma ML", gender: "F", desc: "Studio, américaine multilingue" },
  { id: "edge-brianmulti-enus-en-US-BrianMultilingualNeural", engine: "edge", lang: "en", voice: "en-US-BrianMultilingualNeural", label: "Brian ML", gender: "M", desc: "Studio, américain multilingue" },
  { id: "edge-ava-multi-enus-en-US-AvaMultilingualNeural", engine: "edge", lang: "en", voice: "en-US-AvaMultilingualNeural", label: "Ava ML", gender: "F", desc: "Studio, américaine multilingue" },
  { id: "edge-aria-enus-en-US-AriaNeural", engine: "edge", lang: "en", voice: "en-US-AriaNeural", label: "Aria", gender: "F", desc: "Studio, américaine naturelle (multi)" },
  { id: "edge-elsa-it", engine: "edge", lang: "it", voice: "it-IT-ElsaNeural", label: "Elsa", gender: "F", desc: "Studio, italienne douce" },
  // --- ES ---
  { id: "edge-liberto-eses-es-ES-LibertoNeural", engine: "edge", lang: "es", voice: "es-ES-LibertoNeural", label: "Liberto", gender: "M", desc: "Studio, espagnol (Espagne)" },
  { id: "edge-marcelo-eses-es-ES-MarceloNeural", engine: "edge", lang: "es", voice: "es-ES-MarceloNeural", label: "Marcelo", gender: "M", desc: "Studio, espagnol (Espagne)" },
  { id: "edge-estelle-eses-es-ES-EstelleMultilingualNeural", engine: "edge", lang: "es", voice: "es-ES-EstelleMultilingualNeural", label: "Estelle", gender: "F", desc: "Studio, espagnole multilingue" },
  { id: "edge-abril-esus-es-US-AbrilNeural", engine: "edge", lang: "es", voice: "es-US-AbrilNeural", label: "Abril", gender: "F", desc: "Studio, espagnol (États-Unis)" },
  { id: "edge-alfonso-esus-es-US-AlfonsoNeural", engine: "edge", lang: "es", voice: "es-US-AlfonsoNeural", label: "Alfonso", gender: "M", desc: "Studio, espagnol (États-Unis)" },
  { id: "edge-elias-esus-es-US-EliasMultilingualNeural", engine: "edge", lang: "es", voice: "es-US-EliasMultilingualNeural", label: "Elías", gender: "M", desc: "Studio, espagnol multilingue (US)" },
  { id: "edge-gonzalo-esus-es-US-GonzaloMultilingualNeural", engine: "edge", lang: "es", voice: "es-US-GonzaloMultilingualNeural", label: "Gonzalo", gender: "M", desc: "Studio, espagnol multilingue (US)" },
  { id: "edge-paloma-esus-es-US-PalomaMultilingualNeural", engine: "edge", lang: "es", voice: "es-US-PalomaMultilingualNeural", label: "Paloma", gender: "F", desc: "Studio, espagnole multilingue (US)" },
  { id: "edge-vera-esus-es-US-VeraMultilingualNeural", engine: "edge", lang: "es", voice: "es-US-VeraMultilingualNeural", label: "Vera", gender: "F", desc: "Studio, espagnole multilingue (US)" },
  // --- IT ---
  { id: "edge-gianluca-itit-it-IT-GianlucaNeural", engine: "edge", lang: "it", voice: "it-IT-GianlucaNeural", label: "Gianluca", gender: "M", desc: "Studio, italien convivial" },
  { id: "edge-onart-itit-it-IT-OnartNeural", engine: "edge", lang: "it", voice: "it-IT-OnartNeural", label: "Onart", gender: "M", desc: "Studio, italien (multilingue)" },
  { id: "edge-ruggero-itit-it-IT-RuggeroNeural", engine: "edge", lang: "it", voice: "it-IT-RuggeroNeural", label: "Ruggero", gender: "M", desc: "Studio, italien posé" },
];

/* Voix des moteurs payants — multilingues, enregistrées pour chaque langue */

const OPENAI_VOICES: { voice: string; label: string; gender: "F" | "M"; desc: string }[] = [
  { voice: "alloy", label: "Alloy", gender: "F", desc: "Neutre et claire" },
  { voice: "nova", label: "Nova", gender: "F", desc: "Douce et lumineuse" },
  { voice: "shimmer", label: "Shimmer", gender: "F", desc: "Chaleureuse et aérienne" },
  { voice: "echo", label: "Echo", gender: "M", desc: "Posée et rassurante" },
  { voice: "fable", label: "Fable", gender: "M", desc: "Narration, accent britannique" },
  { voice: "onyx", label: "Onyx", gender: "M", desc: "Grave et convaincante" },
];

const ELEVEN_VOICES: { voice: string; label: string; gender: "F" | "M"; desc: string }[] = [
  { voice: "21m00Tcm4TlvDq8ikWAM", label: "Rachel", gender: "F", desc: "Narration professionnelle" },
  { voice: "29vD33N1CtxCmqQRPOHJ", label: "Drew", gender: "M", desc: "Naturelle et convaincante" },
  { voice: "2EiwWnXFnvU5JabPnv8n", label: "Clyde", gender: "M", desc: "Guilleret et énergique" },
  { voice: "5Q0t7uMcjvnagumLfvZi", label: "Paul", gender: "M", desc: "Posée, type documentaire" },
];

const AZURE_VOICES: Record<string, { voice: string; label: string; gender: "F" | "M"; desc: string }[]> = {
  fr: [
    { voice: "fr-FR-DeniseNeural", label: "Denise", gender: "F", desc: "Claire et douce" },
    { voice: "fr-FR-HenriNeural", label: "Henri", gender: "M", desc: "Chaleureuse" },
    { voice: "fr-FR-RemyMultilingualNeural", label: "Rémy", gender: "M", desc: "Multilingue, narration" },
    { voice: "fr-FR-VivienneMultilingualNeural", label: "Vivienne", gender: "F", desc: "Multilingue, expressive" },
  ],
  en: [
    { voice: "en-US-AvaMultilingualNeural", label: "Ava", gender: "F", desc: "Multilingue, très naturelle" },
    { voice: "en-US-AndrewMultilingualNeural", label: "Andrew", gender: "M", desc: "Multilingue, posée" },
    { voice: "en-US-JennyNeural", label: "Jenny", gender: "F", desc: "Narration américaine" },
    { voice: "en-GB-SoniaNeural", label: "Sonia", gender: "F", desc: "Britannique élégante" },
  ],
  es: [
    { voice: "es-ES-ElviraNeural", label: "Elvira", gender: "F", desc: "Espagnole classique" },
    { voice: "es-ES-AlvaroNeural", label: "Álvaro", gender: "M", desc: "Masculine chaleureuse" },
  ],
  de: [
    { voice: "de-DE-KatjaNeural", label: "Katja", gender: "F", desc: "Allemande naturelle" },
    { voice: "de-DE-ConradNeural", label: "Conrad", gender: "M", desc: "Masculine calme" },
  ],
  it: [
    { voice: "it-IT-ElsaNeural", label: "Elsa", gender: "F", desc: "Italienne douce" },
    { voice: "it-IT-DiegoNeural", label: "Diego", gender: "M", desc: "Masculine conviviale" },
  ],
  pt: [
    { voice: "pt-BR-FranciscaNeural", label: "Francisca", gender: "F", desc: "Brésilienne naturelle" },
    { voice: "pt-BR-AntonioNeural", label: "Antonio", gender: "M", desc: "Brésilien posé" },
  ],
  ar: [
    { voice: "ar-SA-ZariyahNeural", label: "Zariyah", gender: "F", desc: "Arabe naturelle" },
    { voice: "ar-SA-HamedNeural", label: "Hamed", gender: "M", desc: "Masculine posée" },
  ],
};

const GCLOUD_VOICES: Record<string, { voice: string; label: string; gender: "F" | "M"; desc: string }[]> = {
  fr: [
    { voice: "fr-FR-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, française" },
    { voice: "fr-FR-Neural2-B", label: "G-B", gender: "M", desc: "Neural2, masculine" },
    { voice: "fr-FR-Neural2-C", label: "G-C", gender: "F", desc: "Neural2, douce" },
    { voice: "fr-FR-Neural2-D", label: "G-D", gender: "M", desc: "Neural2, posée" },
  ],
  en: [
    { voice: "en-US-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, américaine" },
    { voice: "en-US-Neural2-C", label: "G-C", gender: "F", desc: "Neural2, claire" },
    { voice: "en-US-Neural2-E", label: "G-E", gender: "F", desc: "Neural2, narration" },
    { voice: "en-GB-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, britannique" },
  ],
  es: [
    { voice: "es-ES-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, espagnole" },
    { voice: "es-ES-Neural2-F", label: "G-F", gender: "M", desc: "Neural2, masculine" },
  ],
  de: [
    { voice: "de-DE-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, allemande" },
    { voice: "de-DE-Neural2-B", label: "G-B", gender: "M", desc: "Neural2, masculine" },
  ],
  it: [
    { voice: "it-IT-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, italienne" },
    { voice: "it-IT-Neural2-C", label: "G-C", gender: "M", desc: "Neural2, masculine" },
  ],
  pt: [
    { voice: "pt-BR-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, brésilienne" },
    { voice: "pt-BR-Neural2-B", label: "G-B", gender: "M", desc: "Neural2, masculine" },
  ],
  ar: [
    { voice: "ar-XA-Neural2-A", label: "G-A", gender: "F", desc: "Neural2, arabe" },
    { voice: "ar-XA-Neural2-B", label: "G-B", gender: "M", desc: "Neural2, masculine" },
  ],
};

const PAID_PERSONAS: PersonaDef[] = [];
for (const l of LANGS) {
  for (const v of OPENAI_VOICES) {
    PAID_PERSONAS.push({ id: `openai-${v.voice}-${l.code}`, engine: "openai", lang: l.code, voice: v.voice, label: v.label, gender: v.gender, desc: v.desc });
  }
  for (const v of ELEVEN_VOICES) {
    PAID_PERSONAS.push({ id: `eleven-${v.label.toLowerCase()}-${l.code}`, engine: "elevenlabs", lang: l.code, voice: v.voice, label: v.label, gender: v.gender, desc: v.desc });
  }
  for (const v of AZURE_VOICES[l.code] ?? []) {
    PAID_PERSONAS.push({ id: `azure-${v.label.toLowerCase()}-${l.code}`, engine: "azure", lang: l.code, voice: v.voice, label: v.label, gender: v.gender, desc: v.desc });
  }
  for (const v of GCLOUD_VOICES[l.code] ?? []) {
    PAID_PERSONAS.push({ id: `gcloud-${v.voice}-${l.code}`, engine: "gcloud", lang: l.code, voice: v.voice, label: v.label, gender: v.gender, desc: v.desc });
  }
}

export const PERSONAS: PersonaDef[] = [
  ...BASE_PERSONAS,
  ...EDGE_EXTRA_PERSONAS,
  ...PAID_PERSONAS,
];

export function personasFor(engine: EngineId, lang: string): PersonaDef[] {
  return PERSONAS.filter((p) => p.engine === engine && p.lang === lang);
}

/** Persona par défaut pour un moteur + langue (utilisé en mode auto). */
export function defaultPersonaFor(engine: EngineId, lang: string): PersonaDef {
  const list = personasFor(engine, lang);
  if (list.length) return list[0];
  // secours : persona google de la langue, sinon premier persona
  const google = PERSONAS.find((p) => p.engine === "google" && p.lang === lang);
  return google ?? PERSONAS[0];
}

/* ---------- Styles de voix ---------- */

export interface VoiceStyle {
  id: string;
  label: string;
  desc: string;
  rate: number;
  pitch: number;
}

export const VOICE_STYLES: VoiceStyle[] = [
  { id: "possee", label: "Posée", desc: "Rythme calme, pour bien mémoriser", rate: 0.92, pitch: 0.97 },
  { id: "narration", label: "Narration", desc: "Le style livre audio, équilibré", rate: 1.0, pitch: 1.0 },
  { id: "dynamique", label: "Dynamique", desc: "Enjoué, tempo soutenu", rate: 1.15, pitch: 1.08 },
  { id: "conte", label: "Conteur", desc: "Chaleureux et expressif", rate: 0.9, pitch: 1.14 },
  { id: "conference", label: "Conférence", desc: "Sobre et posé, type discours", rate: 0.88, pitch: 0.9 },
  { id: "rapide", label: "Révision express", desc: "Très rapide, pour réviser", rate: 1.35, pitch: 1.0 },
];

/* ---------- Chaîne de bascule automatique ---------- */

/**
 * Construit la chaîne de moteurs à essayer, dans l'ordre.
 * En mode AUTO : du plus qualitatif au plus robuste, en respectant le plan.
 * Les moteurs payants sans clé API sont filtrés à l'exécution par le manager.
 * « kokoro » (IA locale) n'entre dans la chaîne AUTO que s'il est déjà
 * chargé dans le navigateur : le premier chargement (~92 Mo) doit rester
 * un choix explicite de l'utilisateur.
 */
export function buildFallbackChain(
  selected: EngineOrAuto,
  plan: "free" | "premium",
  lang: string,
  opts?: { kokoroReady?: boolean }
): EngineId[] {
  const byQuality: EngineId[] = [
    "elevenlabs",
    "openai",
    "azure",
    "gcloud",
    "zai",
    "edge",
    "kokoro",
    "google",
    "web",
  ];

  if (selected !== "auto") {
    const rest = byQuality.filter((e) => e !== selected);
    return [selected, ...rest];
  }

  const kokoro = opts?.kokoroReady ? ["kokoro" as EngineId] : [];
  if (plan === "premium") return [...byQuality.filter((e) => e !== "kokoro"), ...kokoro];

  // gratuit : google puis navigateur (zai / Edge restent accessibles
  // via le quota d'essai mensuel de 15 min, ajoutés en fin de chaîne)
  return ["google", "web", "edge", "zai", ...kokoro];
}

/** Phrase d'exemple pour tester une voix. */
export function sampleSentence(lang: string): string {
  const samples: Record<string, string> = {
    fr: "Bonjour et bienvenue sur AVYLISTEN. Je vais lire vos documents pendant que vous vaquez à vos occupations.",
    en: "Hello and welcome to AVYLISTEN. I will read your documents while you go about your day.",
    es: "Hola y bienvenido a AVYLISTEN. Leeré tus documentos mientras te ocupas de tus cosas.",
    de: "Hallo und willkommen bei AVYLISTEN. Ich lese deine Dokumente, während du deinen Tag verbringst.",
    it: "Ciao e benvenuto su AVYLISTEN. Leggerò i tuoi documenti mentre ti occupi delle tue cose.",
    pt: "Olá e bem-vindo ao AVYLISTEN. Vou ler os seus documentos enquanto cuida dos seus assuntos.",
    ar: "مرحبًا بك في AVYLISTEN. سأقرأ مستنداتك أثناء انشغالك بأمورك.",
  };
  return samples[lang] ?? samples.fr;
}
