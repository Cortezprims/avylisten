// AVYLISTEN — Client FAPSHI (serveur uniquement).
// Doc : https://docs.fapshi.com — base live https://live.fapshi.com
// Auth : en-têtes apiuser + apikey. Cameroun, XAF, liens de paiement
// expirant après 24 h. Statuts : CREATED | PENDING | SUCCESSFUL | FAILED | EXPIRED.

import { GATEWAYS } from "./registry";

const BASE = () => process.env.FAPSHI_BASE_URL || GATEWAYS.fapshi.baseUrl;

function headers(): Record<string, string> {
  return {
    apiuser: process.env.FAPSHI_API_USER || "",
    apikey: process.env.FAPSHI_API_KEY || "",
    "Content-Type": "application/json",
  };
}

export interface FapshiInitiateResult {
  ok: boolean;
  link?: string;
  transId?: string;
  error?: string;
}

/** POST /initiate-pay — crée un lien de paiement FAPSHI. */
export async function fapshiInitiatePay(params: {
  amountXAF: number;
  email?: string;
  userId: string;
  redirectUrl: string;
  message?: string;
}): Promise<FapshiInitiateResult> {
  try {
    const body: Record<string, unknown> = {
      amount: Math.max(100, Math.round(params.amountXAF)),
      userId: params.userId,
      redirectUrl: params.redirectUrl,
      message: params.message ?? "Paiement AVYLISTEN",
    };
    if (params.email) body.email = params.email;
    const res = await fetch(`${BASE()}/initiate-pay`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      link?: string;
      transId?: string;
    };
    if (!res.ok || !data.link || !data.transId) {
      return { ok: false, error: data.message || `FAPSHI a refusé la requête (HTTP ${res.status}).` };
    }
    return { ok: true, link: data.link, transId: data.transId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "FAPSHI injoignable." };
  }
}

export type FapshiStatus =
  | "CREATED"
  | "PENDING"
  | "SUCCESSFUL"
  | "FAILED"
  | "EXPIRED"
  | "UNKNOWN";

export interface FapshiStatusResult {
  ok: boolean;
  status: FapshiStatus;
  amount?: number;
  currency?: string;
  medium?: string;
  financialTransId?: string;
  reason?: string;
  raw?: unknown;
  error?: string;
}

/** GET /payment-status/{transId} — 6 req/min max par transId (doc). */
export async function fapshiPaymentStatus(transId: string): Promise<FapshiStatusResult> {
  try {
    const res = await fetch(`${BASE()}/payment-status/${encodeURIComponent(transId)}`, {
      method: "GET",
      headers: headers(),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 400 || res.status === 404) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, status: "UNKNOWN", error: data.message || "Transaction inconnue." };
    }
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      amount?: number;
      currency?: string;
      medium?: string;
      financialTransId?: string;
      reason?: string;
      message?: string;
    };
    const st = (data.status ?? "UNKNOWN").toUpperCase() as FapshiStatus;
    if (!["CREATED", "PENDING", "SUCCESSFUL", "FAILED", "EXPIRED"].includes(st)) {
      return { ok: false, status: "UNKNOWN", error: data.message || "Statut inattendu." };
    }
    return {
      ok: true,
      status: st,
      amount: typeof data.amount === "number" ? data.amount : undefined,
      currency: data.currency,
      medium: data.medium,
      financialTransId: data.financialTransId,
      reason: data.reason,
      raw: data,
    };
  } catch (e) {
    return { ok: false, status: "UNKNOWN", error: e instanceof Error ? e.message : "FAPSHI injoignable." };
  }
}
