// AVYLISTEN — Registre des passerelles de paiement.
// FAPSHI (Cameroun) + PAWAPAY (22 pays d'Afrique).
//
// Ce module est partagé client/serveur : il ne contient AUCUN secret,
// uniquement la géographie (pays, opérateurs, devises) et les frais
// connus. Les clés API vivent dans les variables d'environnement du
// serveur (voir PAYMENTS.md / .env.example).

export type GatewayId = "fapshi" | "pawapay";

export interface MnoOperator {
  /** code opérateur de la passerelle (ex. MTN_MOMO_CMR) */
  code: string;
  /** nom affiché */
  label: string;
}

export interface CountrySpec {
  /** code ISO alpha-3 utilisé par les passerelles (CMR, RWA…) */
  alpha3: string;
  /** code ISO alpha-2 (affichage drapeau emoji) */
  alpha2: string;
  /** nom français du pays */
  name: string;
  /** indicatif téléphonique E.164 sans « + » */
  dial: string;
  /** longueur du numéro national SANS indicatif (à titre indicatif pour l'UI) */
  nationalLength: [number, number];
  /** devise utilisée par la passerelle dans ce pays */
  currency: string;
  /** la passerelle admet-elle des décimales dans le montant ? */
  decimals: boolean;
  /** opérateurs mobile money disponibles */
  operators: MnoOperator[];
}

export interface GatewaySpec {
  id: GatewayId;
  label: string;
  /** description courte affichée dans l'UI */
  blurb: string;
  countries: CountrySpec[];
  /** environnements (base URL par défaut) */
  baseUrl: string;
  /** délai conseillé entre deux polls de statut (ms) */
  pollIntervalMs: number;
}

/* ------------------------------------------------------------------ */
/* PAWAPAY — providers par pays (doc officielle « Providers », v2)      */
/* ------------------------------------------------------------------ */

const PW = (code: string, label: string): MnoOperator => ({ code, label });

const PAWAPAY_COUNTRIES: CountrySpec[] = [
  { alpha3: "BEN", alpha2: "BJ", name: "Bénin", dial: "229", nationalLength: [8, 10], currency: "XOF", decimals: false, operators: [PW("MTN_MOMO_BEN", "MTN MoMo"), PW("MOOV_BEN", "Moov Money")] },
  { alpha3: "BFA", alpha2: "BF", name: "Burkina Faso", dial: "226", nationalLength: [8, 8], currency: "XOF", decimals: false, operators: [PW("MOOV_BFA", "Moov Money"), PW("ORANGE_BFA", "Orange Money")] },
  { alpha3: "CMR", alpha2: "CM", name: "Cameroun", dial: "237", nationalLength: [9, 9], currency: "XAF", decimals: false, operators: [PW("MTN_MOMO_CMR", "MTN MoMo"), PW("ORANGE_CMR", "Orange Money")] },
  { alpha3: "CAF", alpha2: "CF", name: "République centrafricaine", dial: "236", nationalLength: [8, 8], currency: "XAF", decimals: false, operators: [PW("ORANGE_CAF", "Orange Money")] },
  { alpha3: "CIV", alpha2: "CI", name: "Côte d’Ivoire", dial: "225", nationalLength: [10, 10], currency: "XOF", decimals: false, operators: [PW("MTN_MOMO_CIV", "MTN MoMo"), PW("ORANGE_CIV", "Orange Money"), PW("MOOV_CIV", "Moov Money"), PW("WAVE_CIV", "Wave")] },
  { alpha3: "COD", alpha2: "CD", name: "RD Congo", dial: "243", nationalLength: [9, 9], currency: "CDF", decimals: true, operators: [PW("VODACOM_MPESA_COD", "Vodacom M-Pesa"), PW("AIRTEL_COD", "Airtel Money"), PW("ORANGE_COD", "Orange Money")] },
  { alpha3: "ETH", alpha2: "ET", name: "Éthiopie", dial: "251", nationalLength: [9, 9], currency: "ETB", decimals: true, operators: [PW("MPESA_ETH", "M-Pesa Safaricom"), PW("TELEBIRR_ETH", "Telebirr"), PW("CBE_BIRR_ETH", "CBE Birr")] },
  { alpha3: "GAB", alpha2: "GA", name: "Gabon", dial: "241", nationalLength: [7, 8], currency: "XAF", decimals: true, operators: [PW("AIRTEL_GAB", "Airtel Money"), PW("MOOV_GAB", "Moov Money")] },
  { alpha3: "GHA", alpha2: "GH", name: "Ghana", dial: "233", nationalLength: [9, 9], currency: "GHS", decimals: true, operators: [PW("MTN_MOMO_GHA", "MTN MoMo"), PW("AIRTELTIGO_GHA", "AT Money"), PW("VODAFONE_GHA", "Vodafone Cash")] },
  { alpha3: "KEN", alpha2: "KE", name: "Kenya", dial: "254", nationalLength: [9, 9], currency: "KES", decimals: true, operators: [PW("MPESA_KEN", "M-Pesa")] },
  { alpha3: "LSO", alpha2: "LS", name: "Lesotho", dial: "266", nationalLength: [8, 8], currency: "LSL", decimals: true, operators: [PW("MPESA_LSO", "M-Pesa")] },
  { alpha3: "MWI", alpha2: "MW", name: "Malawi", dial: "265", nationalLength: [9, 9], currency: "MWK", decimals: true, operators: [PW("AIRTEL_MWI", "Airtel Money"), PW("TNM_MWI", "TNM Mpamba")] },
  { alpha3: "MOZ", alpha2: "MZ", name: "Mozambique", dial: "258", nationalLength: [9, 9], currency: "MZN", decimals: true, operators: [PW("MOVITEL_MOZ", "Movitel e-Mola"), PW("VODACOM_MOZ", "Vodacom M-Pesa")] },
  { alpha3: "NGA", alpha2: "NG", name: "Nigeria", dial: "234", nationalLength: [10, 10], currency: "NGN", decimals: true, operators: [PW("AIRTEL_NGA", "Airtel Money"), PW("MTN_MOMO_NGA", "MTN MoMo")] },
  { alpha3: "COG", alpha2: "CG", name: "République du Congo", dial: "242", nationalLength: [9, 9], currency: "XAF", decimals: false, operators: [PW("AIRTEL_COG", "Airtel Money"), PW("MTN_MOMO_COG", "MTN MoMo")] },
  { alpha3: "RWA", alpha2: "RW", name: "Rwanda", dial: "250", nationalLength: [9, 9], currency: "RWF", decimals: false, operators: [PW("AIRTEL_RWA", "Airtel Money"), PW("MTN_MOMO_RWA", "MTN MoMo")] },
  { alpha3: "SEN", alpha2: "SN", name: "Sénégal", dial: "221", nationalLength: [9, 9], currency: "XOF", decimals: false, operators: [PW("FREE_SEN", "Free Money"), PW("ORANGE_SEN", "Orange Money"), PW("WAVE_SEN", "Wave")] },
  { alpha3: "SLE", alpha2: "SL", name: "Sierra Leone", dial: "232", nationalLength: [8, 8], currency: "SLE", decimals: true, operators: [PW("ORANGE_SLE", "Orange Money")] },
  { alpha3: "TZA", alpha2: "TZ", name: "Tanzanie", dial: "255", nationalLength: [9, 9], currency: "TZS", decimals: true, operators: [PW("AIRTEL_TZA", "Airtel Money"), PW("VODACOM_TZA", "Vodacom M-Pesa"), PW("TIGO_TZA", "Mixx by Yas"), PW("HALOTEL_TZA", "Halopesa")] },
  { alpha3: "UGA", alpha2: "UG", name: "Ouganda", dial: "256", nationalLength: [9, 9], currency: "UGX", decimals: false, operators: [PW("AIRTEL_OAPI_UGA", "Airtel Money"), PW("MTN_MOMO_UGA", "MTN MoMo")] },
  { alpha3: "ZMB", alpha2: "ZM", name: "Zambie", dial: "260", nationalLength: [9, 9], currency: "ZMW", decimals: true, operators: [PW("AIRTEL_OAPI_ZMB", "Airtel Money"), PW("MTN_MOMO_ZMB", "MTN MoMo"), PW("ZAMTEL_ZMB", "Zamtel Kwacha")] },
  { alpha3: "ZWE", alpha2: "ZW", name: "Zimbabwe", dial: "263", nationalLength: [9, 10], currency: "USD", decimals: true, operators: [PW("ECOCASH_ZWE", "EcoCash")] },
];

/* ------------------------------------------------------------------ */
/* FAPSHI — Cameroun uniquement                                         */
/* ------------------------------------------------------------------ */

const FAPSHI_COUNTRIES: CountrySpec[] = [
  {
    alpha3: "CMR", alpha2: "CM", name: "Cameroun", dial: "237", nationalLength: [9, 9],
    currency: "XAF", decimals: false,
    operators: [PW("MTN_MOMO_CMR", "MTN MoMo"), PW("ORANGE_CMR", "Orange Money")],
  },
];

export const GATEWAYS: Record<GatewayId, GatewaySpec> = {
  fapshi: {
    id: "fapshi",
    label: "FAPSHI",
    blurb: "Mobile Money Cameroun (MTN MoMo, Orange Money) — liens de paiement sécurisés",
    countries: FAPSHI_COUNTRIES,
    baseUrl: process.env.FAPSHI_BASE_URL || "https://live.fapshi.com",
    pollIntervalMs: 5000,
  },
  pawapay: {
    id: "pawapay",
    label: "PAWAPAY",
    blurb: "Mobile Money — 22 pays d'Afrique (MTN, Orange, M-Pesa, Wave, Airtel…)",
    countries: PAWAPAY_COUNTRIES,
    baseUrl: process.env.PAWAPAY_BASE_URL || "https://api.pawapay.io",
    pollIntervalMs: 5000,
  },
};

export const GATEWAY_IDS: GatewayId[] = ["fapshi", "pawapay"];

/** Trouve la spec d'un pays pour une passerelle. */
export function countryForGateway(gw: GatewayId, alpha3: string): CountrySpec | null {
  return GATEWAYS[gw].countries.find((c) => c.alpha3 === alpha3) ?? null;
}

/** Liste des pays couverts par AU MOINS une passerelle (pour l'UI). */
export function allSupportedCountries(): { alpha3: string; name: string; dial: string; gateways: GatewayId[] }[] {
  const map = new Map<string, { alpha3: string; name: string; dial: string; gateways: GatewayId[] }>();
  for (const gid of GATEWAY_IDS) {
    for (const c of GATEWAYS[gid].countries) {
      const hit = map.get(c.alpha3);
      if (hit) hit.gateways.push(gid);
      else map.set(c.alpha3, { alpha3: c.alpha3, name: c.name, dial: c.dial, gateways: [gid] });
    }
  }
  return Array.from(map.values());
}

/** Vérifie la disponibilité d'une passerelle (variables d'env présentes). */
export function gatewayEnabled(gw: GatewayId): boolean {
  if (gw === "fapshi") {
    return !!(process.env.FAPSHI_API_USER && process.env.FAPSHI_API_KEY);
  }
  return !!process.env.PAWAPAY_API_TOKEN;
}

export interface GatewayStatus {
  id: GatewayId;
  label: string;
  blurb: string;
  enabled: boolean;
  countries: { alpha3: string; alpha2: string; name: string; dial: string; currency: string; decimals: boolean; operators: MnoOperator[] }[];
}

/** Statut PUBLIC (aucun secret) pour l'UI. */
export function gatewayStatuses(): GatewayStatus[] {
  return GATEWAY_IDS.map((gid) => {
    const g = GATEWAYS[gid];
    return {
      id: g.id,
      label: g.label,
      blurb: g.blurb,
      enabled: gatewayEnabled(gid),
      countries: g.countries.map((c) => ({
        alpha3: c.alpha3,
        alpha2: c.alpha2,
        name: c.name,
        dial: c.dial,
        currency: c.currency,
        decimals: c.decimals,
        operators: c.operators,
      })),
    };
  });
}

/** Normalise un numéro E.164 : « +237 6 90 00 00 00 » → « 237690000000 ». */
export function normalizeMsisdn(raw: string): string {
  return raw.replace(/[^0-9]/g, "").replace(/^0+/, "");
}

/** Valide le numéro pour un pays donné (longueur indicative + indicatif). */
export function validateMsisdn(alpha3: string, raw: string): { ok: boolean; msisdn: string; reason?: string } {
  const clean = normalizeMsisdn(raw);
  const specs = GATEWAY_IDS.map((g) => countryForGateway(g, alpha3)).filter(Boolean) as CountrySpec[];
  const spec = specs[0];
  if (!spec) return { ok: false, msisdn: "", reason: "Pays non supporté." };
  if (!clean) return { ok: false, msisdn: "", reason: "Numéro requis." };
  let national = clean;
  if (clean.startsWith(spec.dial)) national = clean.slice(spec.dial.length);
  if (national.startsWith("00" + spec.dial)) national = national.slice(2 + spec.dial.length);
  const len = national.length;
  if (len < spec.nationalLength[0] || len > spec.nationalLength[1]) {
    return {
      ok: false,
      msisdn: "",
      reason: `Numéro ${spec.name} invalide (attendu ${spec.nationalLength[0]}-${spec.nationalLength[1]} chiffres après +${spec.dial}).`,
    };
  }
  return { ok: true, msisdn: spec.dial + national };
}

/** Opérateur deviné depuis le code pays + le préfixe opérateur (heuristique, l'UI laisse le choix). */
export function guessOperator(alpha3: string, gateway: GatewayId, msisdn: string): MnoOperator | null {
  const spec = countryForGateway(gateway, alpha3);
  if (!spec) return null;
  const list = spec.operators;
  const idx = msisdn.length % list.length;
  return list[idx] ?? list[0];
}
