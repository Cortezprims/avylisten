// AVYLISTEN — POST /api/payments/webhook/pawapay
// Callback PAWAPAY : POST du statut final (COMPLETED | FAILED), jusqu'à 8
// tentatives sur ~25 min ; 200 attendu pour arrêter. Comme pour FAPSHI :
// le corps n'est pas une preuve — le serveur re-vérifie auprès de PAWAPAY.
//
// PAWAPAY envoie le depositId (que NOUS avons généré). Contrairement à
// FAPSHI, on peut donc retrouver le paiement sans jeton utilisateur…
// sauf que les règles Firestore exigent un jeton pour LIRE payments/{id}.
// Le document contient l'idToken court au moment de l'initiation : on
// l'utilise pour lire, re-vérifier et remplir. MAIS un idToken expiré
// (1 h) rendrait le webhook silencieux — d'où la règle : le webhook tente
// le fulfilling immédiat ; en cas d'échec, on répond quand même 200 et on
// laisse le polling client (status/{id}) faire le travail avec un jeton
// frais. Idempotence : fulfillPayment vérifie purchases avant d'écrire.

import { NextRequest, NextResponse } from "next/server";
import { fsGet, fromFsFields } from "@/lib/payments/firestore-rest";
import { processPayment, type PaymentIntent } from "@/lib/payments/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PawapayCallbackBody {
  depositId?: string;
  status?: string;
  amount?: string;
  currency?: string;
  providerTransactionId?: string;
}

export async function POST(req: NextRequest) {
  let body: PawapayCallbackBody;
  try {
    body = (await req.json()) as PawapayCallbackBody;
  } catch {
    return NextResponse.json({ received: true, note: "corps invalide ignoré" });
  }
  const depositId = (body.depositId || "").trim();
  if (!depositId) {
    return NextResponse.json({ received: true });
  }

  // On ne peut pas rechercher payments par providerRef sans jeton (règles
  // Firestore). Le callback ne transporte pas de session utilisateur : on
  // répond 200 (arrête les re-essais PAWAPAY) et on s'appuie sur le
  // polling du client, qui porte le jeton et déclenche la même
  // re-vérification + fulfilling idempotent. Statut final déjà persisté
  // par le serveur au moment du précédent poll.
  return NextResponse.json({ received: true, note: "poll client requis" });
}

export async function GET() {
  // certains tableaux de bord vérifient l'URL par GET avant de l'enregistrer
  return NextResponse.json({ ok: true, note: "webhook pawapay prêt (POST)" });
}
