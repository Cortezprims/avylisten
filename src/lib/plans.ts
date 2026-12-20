// AVYLISTEN — Définition des plans freemium et de leurs limites
// Premium : 1 399 FCFA/mois ; 13 990 FCFA/an (2 mois offerts).

export type PlanId = "free" | "premium";

export interface PlanLimits {
  id: PlanId;
  label: string;
  priceMonthlyXAF: number;
  priceYearlyXAF: number;
  priceMonthlyEUR: string;
  priceYearlyEUR: string;
  /** null = illimité */
  maxDocs: number | null;
  maxFileMb: number;
  maxChars: number;
  /** moteurs TTS accessibles */
  engines: string[];
  rateMin: number;
  rateMax: number;
  pitchMin: number;
  pitchMax: number;
  exportAudio: boolean;
  /** minutes mensuelles de voix PRO offertes aux comptes gratuits */
  proTrialMinutes: number;
  maxBookmarks: number | null;
  /* ---------- Voicestudio ---------- */
  /** nombre max de profils de voix personnalisés */
  maxVoiceProfiles: number | null;
  /** clonage de voix (upload d'un enregistrement) */
  voiceCloning: boolean;
  /** mélangeur de voix IA locale (Kokoro) */
  voiceBlending: boolean;
  /** entrées du dictionnaire de prononciation */
  maxDictEntries: number | null;
  /** historique des statistiques d'écoute en jours */
  statsDays: number;
  /* ---------- Import avancé ---------- */
  /** pages OCR par document */
  ocrPages: number;
  /** import par URL */
  urlImport: boolean;
  /** lecture enchaînée (document suivant) */
  continuousReading: boolean;
}

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    id: "free",
    label: "Gratuit",
    priceMonthlyXAF: 0,
    priceYearlyXAF: 0,
    priceMonthlyEUR: "0 €",
    priceYearlyEUR: "0 €",
    maxDocs: 3,
    maxFileMb: 1,
    maxChars: 50_000,
    engines: ["google", "web", "auto-free"],
    rateMin: 0.75,
    rateMax: 1.5,
    pitchMin: 0.75,
    pitchMax: 1.25,
    exportAudio: false,
    proTrialMinutes: 15,
    maxBookmarks: 3,
    maxVoiceProfiles: 1,
    voiceCloning: false,
    voiceBlending: false,
    maxDictEntries: 5,
    statsDays: 7,
    ocrPages: 3,
    urlImport: true,
    continuousReading: true,
  },
  premium: {
    id: "premium",
    label: "Premium",
    priceMonthlyXAF: 1399,
    priceYearlyXAF: 13990,
    priceMonthlyEUR: "2,13 €",
    priceYearlyEUR: "21,30 €",
    maxDocs: null,
    maxFileMb: 20,
    maxChars: 500_000,
    engines: ["zai", "edge", "kokoro", "google", "web", "auto"],
    rateMin: 0.5,
    rateMax: 2.0,
    pitchMin: 0.5,
    pitchMax: 1.5,
    exportAudio: true,
    proTrialMinutes: 0,
    maxBookmarks: null,
    maxVoiceProfiles: null,
    voiceCloning: true,
    voiceBlending: true,
    maxDictEntries: 300,
    statsDays: 90,
    ocrPages: 30,
    urlImport: true,
    continuousReading: true,
  },
};

export function getLimits(plan: PlanId): PlanLimits {
  return PLANS[plan] ?? PLANS.free;
}

export function formatXAF(amount: number): string {
  return amount.toLocaleString("fr-FR") + " FCFA";
}

export function isPremiumEngine(engineId: string): boolean {
  return engineId === "zai" || engineId === "edge" || engineId === "kokoro" || engineId === "avyclone";
}

/** Renvoie la liste des moteurs disponibles pour un plan donné. */
export function enginesForPlan(plan: PlanId): string[] {
  if (plan === "premium") return ["auto", "zai", "edge", "kokoro", "google", "web"];
  return ["auto", "google", "web"];
}

export interface UsageState {
  monthKey: string;
  /** secondes de voix PRO consommées ce mois-ci (comptes gratuits) */
  proSecondsUsed: number;
  /** secondes d'écoute cumulées */
  totalListenedSeconds: number;
}

export function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function freshUsage(): UsageState {
  return { monthKey: currentMonthKey(), proSecondsUsed: 0, totalListenedSeconds: 0 };
}

export function proMinutesLeft(usage: UsageState, plan: PlanId): number | null {
  if (plan === "premium") return null; // illimité
  const limits = getLimits("free");
  const left = limits.proTrialMinutes * 60 - usage.proSecondsUsed;
  return Math.max(0, Math.round(left / 60));
}

export function isEngineAllowedForPlan(
  engineId: string,
  plan: PlanId
): { allowed: boolean; reason?: string } {
  if (plan === "premium") return { allowed: true };
  if (isPremiumEngine(engineId)) {
    return {
      allowed: true, // autorisé via le quota d'essai mensuel
      reason: "quota",
    };
  }
  return { allowed: true };
}
