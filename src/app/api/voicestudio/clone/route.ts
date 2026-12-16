// AVYLISTEN — API Voicestudio : clonage de voix (ElevenLabs) via la clé
// administrateur. La clé ne transite jamais côté client : le serveur
// lit data/tts-keys.json et appelle l'API ElevenLabs lui-même.
// L'utilisateur fournit un enregistrement audio (multipart) + un nom ;
// le serveur crée la voix clonée sur le compte ElevenLabs de l'admin et
// retourne le voice_id à enregistrer dans le profil de l'utilisateur.

import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { requireUser } from "@/lib/server-auth";
import { getKey } from "@/lib/tts-keys";
import { isAdminRequest } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Répertoire temporaire des enregistrements de clonage. */
const CLONE_DIR = path.join(
  process.env.AVY_DATA_DIR && process.env.AVY_DATA_DIR.trim()
    ? process.env.AVY_DATA_DIR
    : path.join(process.cwd(), "data"),
  "voice-clones"
);

const MAX_AUDIO_MB = 10;
const ALLOWED = new Set(["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp3", "audio/wav", "audio/mp4", "audio/x-m4a", "audio/"]);

/** Retourne la clé ElevenLabs active, ou null. */
function elevenKey(): { apiKey: string } | null {
  const rec = getKey("elevenlabs");
  if (!rec || rec.status !== "active") return null;
  return { apiKey: rec.apiKey };
}

/* POST /api/voicestudio/clone — clone une voix depuis un enregistrement.
   Body multipart : audio (fichier), name (nom du profil). */
export async function POST(req: NextRequest) {
  /* ---- authentification utilisateur ---- */
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  /* ---- plan : clonage réservé Premium/admin ---- */
  if (!user.admin) {
    const idToken = req.headers.get("x-avy-idtoken")?.replace(/^Bearer\s+/i, "").trim() || "";
    const { userPlan } = await import("@/lib/server-auth");
    const plan = await userPlan(user, idToken);
    if (plan !== "premium") {
      return NextResponse.json(
        {
          error:
            "Le clonage de voix est réservé au plan Premium (1 399 FCFA/mois). Créez un profil de voix personnalisé (gratuit) ou passez à Premium.",
        },
        { status: 402 }
      );
    }
  }

  /* ---- clé ElevenLabs de l'admin requise ---- */
  const key = elevenKey();
  if (!key) {
    return NextResponse.json(
      {
        error:
          "Le clonage de voix nécessite une clé API ElevenLabs configurée par l'administrateur (moteurs payants). En attendant, créez des profils de voix personnalisés — gratuits et illimités en lecture.",
      },
      { status: 503 }
    );
  }

  /* ---- lecture multipart ---- */
  let audio: File | null = null;
  let name = "";
  try {
    const form = await req.formData();
    const file = form.get("audio");
    name = String(form.get("name") ?? "").trim().slice(0, 60);
    if (file instanceof File) audio = file;
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!audio) {
    return NextResponse.json({ error: "Aucun enregistrement fourni." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Donnez un nom à votre voix." }, { status: 400 });
  }
  if (audio.size > MAX_AUDIO_MB * 1024 * 1024) {
    return NextResponse.json(
      { error: `Enregistrement trop lourd (max ${MAX_AUDIO_MB} Mo).` },
      { status: 400 }
    );
  }
  if (audio.type && !ALLOWED.has(audio.type)) {
    return NextResponse.json(
      { error: `Format audio non pris en charge (${audio.type}).` },
      { status: 400 }
    );
  }

  /* ---- sauvegarde locale (audit) ---- */
  try {
    if (!fs.existsSync(CLONE_DIR)) fs.mkdirSync(CLONE_DIR, { recursive: true });
    const safe = `${user.uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ext = (audio.name.split(".").pop() || "webm").replace(/[^a-z0-9]/gi, "").slice(0, 5);
    fs.writeFileSync(
      path.join(CLONE_DIR, `${safe}.${ext}`),
      Buffer.from(await audio.arrayBuffer()),
      { mode: 0o600 }
    );
  } catch {
    /* audit optionnel : échec sans blocage */
  }

  /* ---- appel ElevenLabs /v1/voices/add ---- */
  try {
    const form = new FormData();
    form.append("name", `AVYLISTEN — ${name} (${user.email})`);
    form.append("files", audio, audio.name || "recording.webm");
    form.append("description", "Voix clonée depuis AVYLISTEN Voicestudio");
    const res = await fetch("https://api.elevenlabs.io/v1/voices/add", {
      method: "POST",
      headers: { "xi-api-key": key.apiKey },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 300);
      return NextResponse.json(
        {
          error:
            res.status === 401
              ? "Clé ElevenLabs refusée (401). L'administrateur doit vérifier sa clé."
              : `ElevenLabs a refusé la création (${res.status}) : ${text}`,
        },
        { status: 502 }
      );
    }
    const data = (await res.json()) as { voice_id?: string };
    if (!data.voice_id) {
      return NextResponse.json(
        { error: "ElevenLabs n'a pas renvoyé d'identifiant de voix." },
        { status: 502 }
      );
    }
    return NextResponse.json({
      ok: true,
      providerVoiceId: data.voice_id,
      engine: "elevenlabs",
      message: `Voix « ${name} » clonée avec succès. Sélectionnez-la dans le lecteur (moteur ElevenLabs).`,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error: `Clonage impossible : ${e instanceof Error ? e.message : "erreur réseau"}. Réessayez plus tard.`,
      },
      { status: 502 }
    );
  }
}

/* GET /api/voicestudio/clone — statut du clonage (clé admin dispo ?) */
export async function GET(req: NextRequest) {
  // statut public (utilisateur connecté) : la disponibilité seulement
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error;
  const available = elevenKey() !== null;
  // l'admin peut lister ses voix ElevenLabs
  if (isAdminRequest(req)) {
    const key = elevenKey();
    if (key) {
      try {
        const res = await fetch("https://api.elevenlabs.io/v1/voices", {
          headers: { "xi-api-key": key.apiKey },
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            voices?: { voice_id: string; name: string; category?: string }[];
          };
          return NextResponse.json({
            available: true,
            adminVoices: (data.voices ?? []).slice(0, 50).map((v) => ({
              id: v.voice_id,
              name: v.name,
              category: v.category,
            })),
          });
        }
      } catch {
        /* ignoré */
      }
    }
  }
  return NextResponse.json({ available });
}
