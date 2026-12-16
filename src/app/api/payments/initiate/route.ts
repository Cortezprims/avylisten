// AVYLISTEN — POST /api/payments/initiate
// Crée un paiement réel auprès de la passerelle choisie (FAPSHI ou PAWAPAY)
// et enregistre l'intention dans payments/{id}. Authentifié (x-avy-idtoken).

import { NextRequest } from "next/server";
import { initiatePayment } from "@/lib/payments/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return initiatePayment(req);
}
