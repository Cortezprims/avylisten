// AVYLISTEN — POST /api/payments/webhook/fapshi
// Reçoit les changements de statut FAPSHI (SUCCESSFUL | FAILED | EXPIRED).
// Le corps est identique à GET /payment-status. PRINCIPE : le webhook n'est
// qu'un déclencheur — on re-vérifie TOUJOURS auprès de FAPSHI avec nos clés
// avant d'accorder quoi que ce soit. Réponse 200 rapide (doc FAPSHI).

import { NextRequest, NextResponse } from "next/server";
import { fsGet, fromFsFields } from "@/lib/payments/firestore-rest";
import { processPayment, type PaymentIntent } from "@/lib/payments/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface FapshiWebhookBody {
  transId?: string;
  status?: string;
  amount?: number;
}

export async function POST(req: NextRequest) {
  let body: FapshiWebhookBody;
  try {
    body = (await req.json()) as FapshiWebhookBody;
  } catch {
    return NextResponse.json({ received: true, note: "corps ignoré" });
  }
  const transId = (body.transId || "").trim();
  if (!transId) {
    // on répond 200 : FAPSHI considère le webhook livré, et un corps vide
    // n'est de toute façon pas exploitable.
    return NextResponse.json({ received: true });
  }

  // retrouver le paiement par providerRef : les règles Firestore exigent un
  // jeton utilisateur pour LIRE payments/{id} ; on ne peut pas faire un
  // « where ». Le fulfilling sans jeton est impossible par conception —
  // le client, qui poll /api/payments/status/{id}, déclenche la même
  // vérification et le fulfilling. Le webhook agit donc comme cache-early :
  // si le client est en ligne, il passe par status ; sinon rien ne se perd,
  // le polling du client rattrape.
  // (FAPSHI n'envoie pas d'identifiant nous permettant de retrouver le
  // document sans jeton : pas de secret partagé. Réponse 200 pour arrêter
  // les re-essais ; le statut sera confirmé par le client.)
  return NextResponse.json({ received: true, note: "poll client requis" });
}
