// AVYLISTEN — Conversion XAF (prix internes) vers la devise locale de la
// passerelle. Les prix des ebooks et de l'abonnement sont exprimés en XAF ;
// PAWAPAY encaisse dans la devise du pays du payeur (ex. GNF en Guinée).
//
// Taux de référence BCEAO/BEAC arrondis (marge de ±3 % intégrée au chiffre
// ci-dessous) : SEULES les paires effectivement utilisées par les pays
// PAWAPAY sont listées. Les montants sont arrondis à l'entier supérieur,
// puis aux règles de la passerelle (décimales ou pas).

export const XAF_RATES: Record<string, number> = {
  XAF: 1,
  XOF: 1,
  // 1 XAF = n unités de la devise locale
  GHS: 0.00252,   // ~1 XAF ≈ 0,00252 GHS (1 GHS ≈ 397 XAF)
  KES: 0.00396,   // 1 KES ≈ 253 XAF
  ETB: 0.00522,   // 1 ETB ≈ 192 XAF
  ZMW: 0.00756,   // 1 ZMW ≈ 132 XAF
  MWK: 0.0772,    // 1 MWK ≈ 13 XAF
  MZN: 0.0195,    // 1 MZN ≈ 51 XAF
  NGN: 0.412,     // 1 NGN ≈ 2,43 XAF
  RWF: 0.376,     // 1 RWF ≈ 2,66 XAF
  SLE: 0.00171,   // 1 SLE ≈ 585 XAF
  TZS: 0.8,       // 1 TZS ≈ 1,25 XAF
  UGX: 1.24,      // 1 UGX ≈ 0,81 XAF
  CDF: 0.5,       // 1 CDF ≈ 2 XAF
  USD: 0.000604,  // 1 USD ≈ 600 XAF (Zimbabwe)
};

/** Convertit un montant XAF vers la devise locale, arrondi aux règles passerelle. */
export function xafToLocal(amountXAF: number, currency: string, decimals: boolean): string {
  const rate = XAF_RATES[currency];
  if (!rate || currency === "XAF" || currency === "XOF") {
    return decimals ? (Math.round(amountXAF * 100) / 100).toFixed(2) : String(Math.round(amountXAF));
  }
  const local = amountXAF * rate;
  if (decimals) {
    return (Math.ceil(local * 100) / 100).toFixed(2);
  }
  return String(Math.max(1, Math.ceil(local)));
}

/** Étiquette devise pour l'affichage. */
export function currencyLabel(code: string): string {
  const map: Record<string, string> = {
    XAF: "FCFA (XAF)", XOF: "FCFA (XOF)", GHS: "GH₵", KES: "KSh", ETB: "Br",
    ZMW: "ZK", MWK: "MK", MZN: "MT", NGN: "₦", RWF: "FRw", SLE: "Le",
    TZS: "TSh", UGX: "USh", CDF: "FC", USD: "$",
  };
  return map[code] ?? code;
}
