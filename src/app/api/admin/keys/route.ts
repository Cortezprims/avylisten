// AVYLISTEN — Routes API d'administration des clés TTS payantes.
// Accès réservé au compte administrateur : jeton de session signé
// (voir src/lib/admin-auth.ts), délivré par /api/admin/verify.

import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/admin-auth";
import {
  listKeysPublic,
  saveKey,
  deleteKey,
  verifyKey,
  maskKey,
  type PaidEngineId,
} from "@/lib/tts-keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_ENGINES: PaidEngineId[] = ["openai", "elevenlabs", "azure", "gcloud"];

function badEngine(engine: string) {
  return NextResponse.json(
    { error: `Moteur inconnu : ${engine}. Moteurs payants : ${VALID_ENGINES.join(", ")}.` },
    { status: 400 }
  );
}

/* GET /api/admin/keys — liste des clés (masquées)
   GET /api/admin/keys?status=1 — statut PUBLIC : moteurs actifs (aucun secret) */
export async function GET(req: NextRequest) {
  // variante publique : la liste des moteurs payants actifs, pour l'interface
  if (req.nextUrl.searchParams.get("status")) {
    const activeEngines = listKeysPublic()
      .filter((k) => k.status === "active")
      .map((k) => k.engine);
    return NextResponse.json({ activeEngines });
  }
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur." }, { status: 403 });
  }
  return NextResponse.json({ keys: listKeysPublic() });
}

/* POST /api/admin/keys — ajoute/vérifie une clé */
export async function POST(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur." }, { status: 403 });
  }

  let body: { engine?: string; apiKey?: string; region?: string; label?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête invalide." }, { status: 400 });
  }

  const engine = (body.engine ?? "").trim() as PaidEngineId;
  const apiKey = (body.apiKey ?? "").trim();
  const region = (body.region ?? "").trim();
  const label = (body.label ?? "").trim();

  if (!VALID_ENGINES.includes(engine)) return badEngine(engine);
  if (!apiKey) {
    return NextResponse.json({ error: "Aucune clé API fournie." }, { status: 400 });
  }
  if (engine === "gcloud" && !apiKey.startsWith("{")) {
    return NextResponse.json(
      {
        error:
          "Google Cloud attend le JSON complet du service account (fichier téléchargé depuis la console GCP), pas une clé simple.",
      },
      { status: 400 }
    );
  }

  // 1. enregistre la clé
  saveKey(engine, apiKey, { region, label });

  // 2. la vérifie immédiatement avec une vraie synthèse
  const error = await verifyKey(engine, apiKey, region);
  if (error) {
    const { setStatus } = await import("@/lib/tts-keys");
    setStatus(engine, "error", error);
    return NextResponse.json(
      {
        ok: false,
        error,
        hint:
          engine === "azure"
            ? "Vérifiez la clé et la région Azure (ex. francecentral, westeurope)."
            : "Vérifiez la clé et les quotas/permissions du compte.",
        masked: maskKey(apiKey),
      },
      { status: 200 }
    );
  }

  const { setStatus } = await import("@/lib/tts-keys");
  setStatus(engine, "active");
  return NextResponse.json({
    ok: true,
    message: `Clé ${engine} vérifiée et moteur activé — les voix ${engine} sont maintenant disponibles dans AVYLISTEN.`,
    masked: maskKey(apiKey),
  });
}

/* DELETE /api/admin/keys?engine=xxx — supprime une clé */
export async function DELETE(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur." }, { status: 403 });
  }
  const engine = req.nextUrl.searchParams.get("engine")?.trim() as PaidEngineId | "";
  if (!engine) {
    return NextResponse.json({ error: "Paramètre engine manquant." }, { status: 400 });
  }
  if (!VALID_ENGINES.includes(engine)) return badEngine(engine);
  const removed = deleteKey(engine);
  return NextResponse.json({ ok: removed });
}
