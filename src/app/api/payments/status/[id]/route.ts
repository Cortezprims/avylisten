// AVYLISTEN — GET /api/payments/status/[id]
// Retourne le statut d'un paiement, après re-vérification auprès de la
// passerelle (jamais de confiance au corps d'un webhook). Authentifié :
// seul le propriétaire du paiement peut le consulter.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/server-auth";
import { fsGet, fromFsFields } from "@/lib/payments/firestore-rest";
import {
  processPayment,
  publicIntent,
  type PaymentIntent,
} from "@/lib/payments/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error as NextResponse;
  const { user } = auth;
  const idToken = req.headers.get("x-avy-idtoken")?.replace(/^Bearer\s+/i, "").trim() || "";

  const { id } = await ctx.params;
  if (!/^pay-[a-z0-9-]{6,40}$/.test(id)) {
    return NextResponse.json({ error: "Identifiant de paiement invalide." }, { status: 400 });
  }

  // lecture du document payments/{id} avec le jeton de l'utilisateur :
  // les règles Firestore n'autorisent que le propriétaire (uid match).
  const doc = await fsGet(`payments/${id}`, idToken);
  if (!doc.ok) {
    return NextResponse.json(
      { error: "Paiement illisible. Réessayez dans un instant." },
      { status: 502 }
    );
  }
  if (!doc.found) {
    return NextResponse.json({ error: "Paiement introuvable." }, { status: 404 });
  }
  const data = doc.data as Record<string, unknown>;
  if (data.uid !== user.uid) {
    return NextResponse.json({ error: "Ce paiement ne vous appartient pas." }, { status: 403 });
  }

  const stored = data as unknown as PaymentIntent;
  let intent: PaymentIntent = { ...stored, idToken };
  // re-vérification + fulfilling ; le jeton frais du client remplace
  // celui (peut-être expiré) stocké à l'initiation
  const res = await processPayment(intent, { freshIdToken: idToken });
  intent = res.intent;

  const out = publicIntent(intent);
  return NextResponse.json({
    ...out,
    fulfilled: res.fulfilled ?? (intent.status === "paid" ? { ok: true } : undefined),
  });
}
