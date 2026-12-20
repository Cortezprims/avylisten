// AVYLISTEN — API Voicestudio : clonage de voix RÉEL et gratuit (AvyClone).
// L'échantillon (WAV nettoyé côté navigateur) est envoyé au serveur de
// clonage (Qwen3-TTS, Apache-2.0 — voir clone-server/). Aucune API payante.
// Réservé au plan Premium / administrateur (le calcul a un coût d'hébergement).
//
// POST multipart : audio (WAV), ref_text (texte lu), x_vector_only ("true"|"false")
//   → { ok, providerVoiceId }
// GET → { configured, ready, model, device }  (réveille aussi le serveur)

import { NextRequest, NextResponse } from "next/server";
import { requireUser, userPlan } from "@/lib/server-auth";
import { cloneConfig, cloneHealth, cloneRegister } from "@/lib/clone-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 20 s en WAV 24 kHz 16 bits ≈ 960 Ko

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  if (!user.admin) {
    const idToken = req.headers.get("x-avy-idtoken")?.replace(/^Bearer\s+/i, "").trim() || "";
    if ((await userPlan(user, idToken)) !== "premium") {
      return NextResponse.json(
        {
          error:
            "Le clonage de voix IA est réservé au plan Premium (1 399 FCFA/mois). Le profil « voix proche » reste gratuit.",
        },
        { status: 402 }
      );
    }
  }

  if (!cloneConfig()) {
    return NextResponse.json(
      {
        error:
          "Le serveur de clonage n'est pas encore configuré (variables AVY_CLONE_URL et AVY_CLONE_TOKEN). Voir clone-server/README.md.",
        code: "not_configured",
      },
      { status: 503 }
    );
  }

  let audio: File | null = null;
  let refText = "";
  let xVectorOnly = false;
  try {
    const form = await req.formData();
    const f = form.get("audio");
    if (f instanceof File) audio = f;
    refText = String(form.get("ref_text") ?? "").trim().slice(0, 1200);
    xVectorOnly = String(form.get("x_vector_only") ?? "") === "true";
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!audio || !audio.size) {
    return NextResponse.json({ error: "Aucun enregistrement fourni." }, { status: 400 });
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Enregistrement trop lourd (max 4 Mo)." }, { status: 400 });
  }
  // sans transcription, le serveur utilise le mode « empreinte vocale seule » (moins fidèle)
  if (!refText) xVectorOnly = true;

  const out = await cloneRegister(audio, refText, xVectorOnly);
  if (!out.ok) {
    return NextResponse.json({ error: out.error }, { status: out.status === 503 ? 503 : 502 });
  }
  return NextResponse.json({
    ok: true,
    providerVoiceId: out.voiceId,
    engine: "avyclone",
    message: "Voix clonée. Sélectionnez ce profil dans le lecteur.",
  });
}

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error;
  if (!cloneConfig()) return NextResponse.json({ configured: false, ready: false });
  const h = await cloneHealth();
  return NextResponse.json({
    configured: true,
    ready: h.ok && h.ready !== false,
    // false = serveur éteint/en veille : le premier appel le réveille (~1-3 min)
    reachable: h.ok,
    model: h.model,
    device: h.device,
  });
}
