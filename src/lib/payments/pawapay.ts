// AVYLISTEN — Client PAWAPAY Merchant API v2 (serveur uniquement).
// Doc : https://docs.pawapay.io — production https://api.pawapay.io
// Auth : Bearer token. Déposits : POST /v2/deposits, UUIDv4 depositId
// généré PAR NOUS (réconciliation), statut final par callback ou polling
// GET /v2/deposits/{depositId} : COMPLETED | FAILED (200 {status:FOUND,data}).

import { GATEWAYS } from "./registry";

const BASE = () => process.env.PAWAPAY_BASE_URL || GATEWAYS.pawapay.baseUrl;

function authHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${process.env.PAWAPAY_API_TOKEN || ""}`,
    "Content-Type": "application/json",
  };
}

export interface PawapayInitiateResult {
  ok: boolean;
  accepted: boolean;
  depositId?: string;
  status?: string;
  failureCode?: string;
  failureMessage?: string;
  error?: string;
}

/**
 * POST /v2/deposits — demande de paiement (l'utilisateur valide un PIN
 * sur son téléphone). Nous générons le depositId (UUIDv4) AVANT l'appel.
 */
export async function pawapayInitiateDeposit(params: {
  depositId: string;
  amount: string;
  currency: string;
  phoneNumber: string;
  provider: string;
  customerMessage?: string;
}): Promise<PawapayInitiateResult> {
  try {
    const body = {
      depositId: params.depositId,
      amount: params.amount,
      currency: params.currency,
      payer: {
        type: "MMO",
        accountDetails: {
          phoneNumber: params.phoneNumber,
          provider: params.provider,
        },
      },
      ...(params.customerMessage ? { customerMessage: params.customerMessage } : {}),
    };
    const res = await fetch(`${BASE()}/v2/deposits`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      failureReason?: { failureCode?: string; failureMessage?: string };
      message?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        accepted: false,
        error: data.message || `PAWAPAY a refusé la requête (HTTP ${res.status}).`,
      };
    }
    const st = data.status ?? "";
    if (st === "ACCEPTED") {
      return { ok: true, accepted: true, depositId: params.depositId, status: st };
    }
    // DUPLICATE_IGNORED, REJECTED, …
    return {
      ok: true,
      accepted: false,
      depositId: params.depositId,
      status: st,
      failureCode: data.failureReason?.failureCode,
      failureMessage: data.failureReason?.failureMessage ?? data.message,
    };
  } catch (e) {
    return { ok: false, accepted: false, error: e instanceof Error ? e.message : "PAWAPAY injoignable." };
  }
}

export type PawapayFinalStatus = "COMPLETED" | "FAILED" | "SUBMITTED" | "ACCEPTED" | "UNKNOWN";

export interface PawapayStatusResult {
  ok: boolean;
  found: boolean;
  status: PawapayFinalStatus;
  amount?: string;
  currency?: string;
  country?: string;
  provider?: string;
  providerTransactionId?: string;
  customerMessage?: string;
  error?: string;
}

/** GET /v2/deposits/{depositId} — statut en cours (polling). */
export async function pawapayDepositStatus(depositId: string): Promise<PawapayStatusResult> {
  try {
    const res = await fetch(`${BASE()}/v2/deposits/${encodeURIComponent(depositId)}`, {
      method: "GET",
      headers: authHeaders(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, found: false, status: "UNKNOWN", error: data.message || `HTTP ${res.status}` };
    }
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      data?: {
        status?: string;
        amount?: string;
        currency?: string;
        country?: string;
        providerTransactionId?: string;
        customerMessage?: string;
        payer?: { accountDetails?: { provider?: string } };
      };
      message?: string;
    };
    if (data.status === "FOUND" && data.data) {
      const d = data.data;
      const st = (d.status ?? "UNKNOWN").toUpperCase();
      const final: PawapayFinalStatus =
        st === "COMPLETED" || st === "FAILED" || st === "SUBMITTED" || st === "ACCEPTED"
          ? (st as PawapayFinalStatus)
          : "UNKNOWN";
      return {
        ok: true,
        found: true,
        status: final,
        amount: d.amount,
        currency: d.currency,
        country: d.country,
        provider: d.payer?.accountDetails?.provider,
        providerTransactionId: d.providerTransactionId,
        customerMessage: d.customerMessage,
      };
    }
    if (data.status === "NOT_FOUND") {
      return { ok: true, found: false, status: "UNKNOWN", error: "Dépôt inconnu." };
    }
    return { ok: false, found: false, status: "UNKNOWN", error: data.message || "Réponse inattendue." };
  } catch (e) {
    return { ok: false, found: false, status: "UNKNOWN", error: e instanceof Error ? e.message : "PAWAPAY injoignable." };
  }
}
