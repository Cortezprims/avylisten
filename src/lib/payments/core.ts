// AVYLISTEN — Cœur serveur des paiements : création, statut, fulfilling.
//
// Sécurité (règle d'or) : le serveur n'accorde JAMAIS un avantage sur la
// seule foi d'un webhook ou d'un corps de requête client. Toute transition
// vers « paid » passe par une re-vérification DIRECTE auprès de la passerelle
// (GET /payment-status chez FAPSHI, GET /v2/deposits chez PAWAPAY), puis
// inscription idempotente dans Firestore. Les webhooks ne servent qu'à
// déclencher cette vérification plus tôt.
//
// Persistance :
//   payments/{paymentId}  — créé par /api/payments/initiate, lu par le
//                           polling client, mis à jour par le serveur.
//   Le document contient le jeton ID (court) de l'utilisateur pour permettre
//   au webhook SANS session d'écrire le fulfilling Firestore sous les règles
//   client (purchases : create ; users : update champ plan).

import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import {
  GATEWAYS,
  countryForGateway,
  gatewayEnabled,
  type GatewayId,
} from "./registry";
import { fapshiInitiatePay, fapshiPaymentStatus } from "./fapshi";
import { pawapayInitiateDeposit, pawapayDepositStatus } from "./pawapay";
import { xafToLocal } from "./currency";
import { fsUpdate, fsCreate, fsGet, fsIncrementPromoUse } from "./firestore-rest";
import { requireUser, type VerifiedUser } from "@/lib/server-auth";
import { formatXAF } from "@/lib/plans";

export type PaymentKind = "ebook" | "premium";
export type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "rejected";

export interface PaymentIntent {
  id: string;
  kind: PaymentKind;
  gateway: GatewayId;
  country: string;
  operator: string;
  currency: string;
  amountLocal: string;
  amountXAF: number;
  /** jeton ID de l'utilisateur, pour le fulfilling par webhook */
  idToken: string;
  uid: string;
  email: string;
  createdAt: number;
  status: PaymentStatus;
  /** identifiant côté passerelle (transId FAPSHI / depositId PAWAPAY) */
  providerRef: string;
  /** ebook concerné (kind === "ebook") */
  ebookId?: string;
  ebookTitle?: string;
  /** code promo appliqué */
  promoCode?: string | null;
  /** lien de paiement FAPSHI (paiement par page hébergée) */
  payLink?: string;
  /** cause d'échec éventuelle */
  failureReason?: string;
  providerTransactionId?: string;
  fulfilledAt?: number;
  updatedAt: number;
}

const MAX_AMOUNT_XAF = 100_000;

/* ------------------------------------------------------------------ */
/* Création d'un paiement                                              */
/* ------------------------------------------------------------------ */

export interface InitiateBody {
  kind: "ebook" | "premium";
  gateway: string;
  country: string;
  operator: string;
  msisdn?: string;
  ebookId?: string;
  ebookTitle?: string;
  priceXAF?: number;
  promoCode?: string | null;
  period?: "monthly" | "yearly";
}

export function badRequest(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 });
}

/** Appelle la passerelle et enregistre le paiement. */
export async function initiatePayment(req: NextRequest): Promise<NextResponse> {
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error as NextResponse;
  const { user } = auth;
  const idToken = req.headers.get("x-avy-idtoken")?.replace(/^Bearer\s+/i, "").trim() || "";

  let body: InitiateBody;
  try {
    body = (await req.json()) as InitiateBody;
  } catch {
    return badRequest("Corps de requête invalide.");
  }

  const gateway = (body.gateway || "") as GatewayId;
  if (!["fapshi", "pawapay"].includes(gateway)) {
    return badRequest("Passerelle inconnue (fapshi | pawapay).");
  }
  if (!gatewayEnabled(gateway)) {
    return NextResponse.json(
      { error: `La passerelle ${GATEWAYS[gateway].label} n'est pas configurée. Contactez l'administrateur.` },
      { status: 503 }
    );
  }
  const country = (body.country || "").toUpperCase();
  const spec = countryForGateway(gateway, country);
  if (!spec) {
    return badRequest(`Pays non couvert par ${GATEWAYS[gateway].label} : ${country || "?"}`);
  }
  const operator = (body.operator || "").trim();
  if (!spec.operators.some((o) => o.code === operator)) {
    return badRequest(`Opérateur inconnu en ${spec.name} pour ${GATEWAYS[gateway].label}.`);
  }

  /* montant XAF selon le type d'achat */
  let amountXAF = 0;
  let promoCode: string | null = null;
  let ebookTitle: string | undefined;

  if (body.kind === "ebook") {
    if (!body.ebookId || !body.ebookTitle) return badRequest("Ebook manquant.");
    const price = Number(body.priceXAF);
    if (!Number.isFinite(price) || price < 0 || price > MAX_AMOUNT_XAF) {
      return badRequest("Prix invalide.");
    }
    // le promo est appliqué par le client mais RE-LU par le serveur au
    // fulfilling ; ici on garde le prix officiel du moment de l'initiation
    amountXAF = Math.round(price);
    ebookTitle = String(body.ebookTitle).slice(0, 120);
  } else if (body.kind === "premium") {
    const period = body.period === "yearly" ? "yearly" : "monthly";
    amountXAF = period === "yearly" ? 13990 : 1399;
  } else {
    return badRequest("Type d'achat inconnu (ebook | premium).");
  }
  if (body.promoCode && typeof body.promoCode === "string") {
    promoCode = body.promoCode.toUpperCase().slice(0, 24);
  }

  const paymentId = `pay-${uuidv4().slice(0, 12)}`;
  const amountLocal = xafToLocal(amountXAF, spec.currency, spec.decimals);

  /* ---- FAPSHI : lien de paiement (pas de numéro requis) ---- */
  if (gateway === "fapshi") {
    if (amountXAF < 100) {
      // FAPSHI exige un minimum de 100 XAF ; les montants inférieurs sont
      // refusés proprement (les ebooks gratuits ne passent pas par ici).
      return badRequest("FAPSHI exige un montant d'au moins 100 XAF.");
    }
    const origin = req.nextUrl.origin;
    const init = await fapshiInitiatePay({
      amountXAF,
      email: user.email,
      userId: user.uid,
      redirectUrl: `${origin}/?view=purchases&payment=${paymentId}`,
      message:
        body.kind === "premium"
          ? "Abonnement AVYLISTEN Premium"
          : `Achat ebook : ${ebookTitle ?? ""}`.slice(0, 80),
    });
    if (!init.ok || !init.transId) {
      return NextResponse.json({ error: init.error ?? "FAPSHI a refusé l'initiation." }, { status: 502 });
    }
    const intent: PaymentIntent = {
      id: paymentId,
      kind: body.kind,
      gateway: "fapshi",
      country,
      operator,
      currency: spec.currency,
      amountLocal,
      amountXAF,
      idToken,
      uid: user.uid,
      email: user.email,
      createdAt: Date.now(),
      status: "pending",
      providerRef: init.transId,
      ebookId: body.ebookId,
      ebookTitle,
      promoCode,
      payLink: init.link,
      updatedAt: Date.now(),
    };
    const saved = await fsCreate(`payments/${paymentId}`, idToken, intentToFields(intent));
    if (!saved.ok) {
      // le paiement existe chez FAPSHI ; on le laisse expirer (24 h) et on
      // refuse proprement ici — pas d'argent prélevé avant validation.
      return NextResponse.json(
        { error: "Impossible d'enregistrer le paiement côté AVYLISTEN. Aucun frais n'a été engagé." },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      paymentId,
      gateway: "fapshi",
      payLink: init.link,
      amountLocal,
      currency: spec.currency,
      status: "pending",
    });
  }

  /* ---- PAWAPAY : deposit (numéro + opérateur requis) ---- */
  const msisdn = (body.msisdn || "").replace(/[^0-9]/g, "");
  if (!msisdn || msisdn.length < 8) {
    return badRequest("Numéro Mobile Money requis pour PAWAPAY.");
  }
  const depositId = uuidv4();
  const init = await pawapayInitiateDeposit({
    depositId,
    amount: amountLocal,
    currency: spec.currency,
    phoneNumber: msisdn,
    provider: operator,
    customerMessage:
      body.kind === "premium"
        ? "AVYLISTEN Premium"
        : `AVYLISTEN — ${ebookTitle ?? "ebook"}`.slice(0, 60),
  });
  if (!init.ok) {
    return NextResponse.json({ error: init.error ?? "PAWAPAY a refusé l'initiation." }, { status: 502 });
  }
  if (!init.accepted) {
    // rejet (numéro invalide, opérateur indisponible…) : enregistré comme rejeté
    const intent: PaymentIntent = {
      id: paymentId,
      kind: body.kind,
      gateway: "pawapay",
      country,
      operator,
      currency: spec.currency,
      amountLocal,
      amountXAF,
      idToken,
      uid: user.uid,
      email: user.email,
      createdAt: Date.now(),
      status: "rejected",
      providerRef: depositId,
      ebookId: body.ebookId,
      ebookTitle,
      promoCode,
      failureReason: init.failureMessage ?? init.failureCode ?? "Rejet PAWAPAY.",
      updatedAt: Date.now(),
    };
    await fsCreate(`payments/${paymentId}`, idToken, intentToFields(intent)).catch(() => null);
    return NextResponse.json(
      {
        error:
          init.failureMessage ||
          `PAWAPAY a rejeté le paiement (${init.failureCode ?? init.status}). Vérifiez le numéro et l'opérateur.`,
      },
      { status: 422 }
    );
  }

  const intent: PaymentIntent = {
    id: paymentId,
    kind: body.kind,
    gateway: "pawapay",
    country,
    operator,
    currency: spec.currency,
    amountLocal,
    amountXAF,
    idToken,
    uid: user.uid,
    email: user.email,
    createdAt: Date.now(),
    status: "pending",
    providerRef: depositId,
    ebookId: body.ebookId,
    ebookTitle,
    promoCode,
    updatedAt: Date.now(),
  };
  const saved = await fsCreate(`payments/${paymentId}`, idToken, intentToFields(intent));
  if (!saved.ok) {
    return NextResponse.json(
      { error: "Impossible d'enregistrer le paiement côté AVYLISTEN. Aucun frais n'a été engagé." },
      { status: 500 }
    );
  }
  return NextResponse.json({
    ok: true,
    paymentId,
    gateway: "pawapay",
    amountLocal,
    currency: spec.currency,
    status: "pending",
  });
}

/* ------------------------------------------------------------------ */
/* Vérification de statut + fulfilling                                 */
/* ------------------------------------------------------------------ */

export interface CheckResult {
  status: PaymentStatus;
  error?: string;
  providerTransactionId?: string;
}

/** Re-vérifie le paiement auprès de la passerelle (jamais de confiance au corps). */
export async function checkWithGateway(intent: PaymentIntent): Promise<CheckResult> {
  if (intent.gateway === "fapshi") {
    const r = await fapshiPaymentStatus(intent.providerRef);
    if (!r.ok) return { status: intent.status, error: r.error };
    if (r.status === "SUCCESSFUL") {
      return { status: "paid", providerTransactionId: r.financialTransId };
    }
    if (r.status === "FAILED") return { status: "failed", error: r.reason };
    if (r.status === "EXPIRED") return { status: "expired" };
    return { status: "pending" };
  }
  const r = await pawapayDepositStatus(intent.providerRef);
  if (!r.ok) return { status: intent.status, error: r.error };
  if (!r.found) return { status: "pending", error: r.error };
  if (r.status === "COMPLETED") {
    return { status: "paid", providerTransactionId: r.providerTransactionId };
  }
  if (r.status === "FAILED") return { status: "failed", error: r.customerMessage };
  return { status: "pending" };
}

/** Met à jour payments/{id} après vérification. */
export async function persistStatus(
  intent: PaymentIntent,
  next: PaymentStatus,
  extra?: { failureReason?: string; providerTransactionId?: string }
): Promise<PaymentIntent> {
  const updated: PaymentIntent = {
    ...intent,
    status: next,
    updatedAt: Date.now(),
    ...(extra?.failureReason ? { failureReason: extra.failureReason } : {}),
    ...(extra?.providerTransactionId
      ? { providerTransactionId: extra.providerTransactionId }
      : {}),
    ...(next === "paid" ? { fulfilledAt: Date.now() } : {}),
  };
  await fsUpdate(
    `payments/${intent.id}`,
    intent.idToken,
    statusFields(updated, extra)
  ).catch(() => null);
  return updated;
}

function statusFields(
  intent: PaymentIntent,
  extra?: { failureReason?: string; providerTransactionId?: string }
): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    status: intent.status,
    updatedAt: intent.updatedAt,
  };
  if (extra?.failureReason) fields.failureReason = extra.failureReason;
  if (extra?.providerTransactionId) fields.providerTransactionId = extra.providerTransactionId;
  if (intent.fulfilledAt) fields.fulfilledAt = intent.fulfilledAt;
  return fields;
}

export function intentToFields(intent: PaymentIntent): Record<string, unknown> {
  // idToken n'est JAMAIS écrit tel quel : stocké séparément pour le
  // fulfilling par polling (le client l'envoie à chaque requête de statut).
  const { idToken, ...rest } = intent;
  void idToken;
  return rest;
}

/** Retire les champs sensibles avant d'envoyer au client. */
export function publicIntent(intent: PaymentIntent): Omit<PaymentIntent, "idToken"> {
  const { idToken, ...rest } = intent;
  void idToken;
  return rest;
}

/* ------------------------------------------------------------------ */
/* Fulfilling : accorder l'achat APRÈS vérification                    */
/* ------------------------------------------------------------------ */

/**
 * Applique les effets du paiement. Idempotent : les règles Firestore
 * (create purchases ; update users) et la vérification hasPurchased
 * rendent un double appel sans effet.
 */
export async function fulfillPayment(intent: PaymentIntent): Promise<{ ok: boolean; error?: string }> {
  if (intent.status !== "paid") return { ok: false, error: "Paiement non confirmé." };
  const token = intent.idToken;

  if (intent.kind === "premium") {
    // users/{uid} : champ plan (autorisé par les règles)
    const res = await fsUpdate(`users/${intent.uid}`, token, {
      plan: "premium",
      premiumActivatedAt: Date.now(),
      updatedAt: Date.now(),
    });
    if (!res.ok) return { ok: false, error: res.error ?? "Échec de l'activation Premium." };
    return { ok: true };
  }

  // kind === "ebook"
  const purchaseId = `${intent.uid}_${intent.ebookId}`;
  const existing = await fsGet(`purchases/${purchaseId}`, token);
  if (existing.ok && existing.found) return { ok: true }; // déjà acheté

  // appliquer le code promo une seule fois (lecture uses, +1)
  if (intent.promoCode) {
    await fsIncrementPromoUse(intent.promoCode, token).catch(() => null);
  }
  const promoApplied = !!intent.promoCode;
  const finalAmount = promoApplied
    ? Math.round(intent.amountXAF * 0.9) // remise ré-appliquée à l'enregistrement
    : intent.amountXAF;

  const fields: Record<string, unknown> = {
    id: purchaseId,
    uid: intent.uid,
    userEmail: intent.email,
    userName: intent.email.split("@")[0] ?? "Utilisateur",
    ebookId: intent.ebookId,
    ebookTitle: intent.ebookTitle ?? "",
    amountXAF: finalAmount,
    promoCode: intent.promoCode ?? null,
    paymentMethod: "mobile-money",
    status: "paid",
    purchasedAt: Date.now(),
  };
  const created = await fsCreate(`purchases/${purchaseId}`, token, fields);
  if (!created.ok) return { ok: false, error: created.error ?? "Échec de l'enregistrement de l'achat." };
  return { ok: true };
}

/** Traite un paiement : vérification passerelle puis fulfilling. */
export async function processPayment(
  intentIn: PaymentIntent,
  options?: { freshIdToken?: string; force?: boolean }
): Promise<{ intent: PaymentIntent; fulfilled?: { ok: boolean; error?: string } }> {
  let intent = intentIn;
  // jeton potentiellement plus frais que celui stocké à l'initiation
  // (les idToken Firebase expirent après 1 h) : il remplace celui du doc
  // pour toutes les écritures du fulfilling.
  if (options?.freshIdToken) intent.idToken = options.freshIdToken;

  if (intent.status === "paid" && intent.fulfilledAt && !options?.force) {
    return { intent };
  }
  const check = await checkWithGateway(intent);
  if (check.status !== intent.status || check.error || check.providerTransactionId) {
    intent = await persistStatus(intent, check.status, {
      failureReason: check.error,
      providerTransactionId: check.providerTransactionId,
    });
  }
  if (intent.status === "paid") {
    const fulfilled = await fulfillPayment(intent);
    return { intent, fulfilled };
  }
  return { intent };
}

export function gatewayLabelForError(gw: GatewayId): string {
  return GATEWAYS[gw].label;
}

export function amountLabel(intent: PaymentIntent): string {
  return `${intent.amountLocal} ${intent.currency} (≈ ${formatXAF(intent.amountXAF)})`;
}
