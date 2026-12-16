// AVYLISTEN — GET /api/payments/providers
// Statut PUBLIC des passerelles : pays, opérateurs, devises, disponibilité.
// Aucun secret n'est exposé — juste la géographie et enabled/disabled.

import { NextResponse } from "next/server";
import { gatewayStatuses } from "@/lib/payments/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    gateways: gatewayStatuses(),
    anyEnabled: gatewayStatuses().some((g) => g.enabled),
  });
}
