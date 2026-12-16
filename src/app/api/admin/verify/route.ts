// AVYLISTEN — Vérification des identifiants administrateur.
// POST { email, password, idToken } : compare les identifiants admin avec
// les variables d'environnement, vérifie le jeton Firebase ID du compte
// admin (e-mail vérifié) et délivre une session signée de 2 h.

import { NextRequest, NextResponse } from "next/server";
import {
  authenticateAdmin,
  tooManyAttempts,
  registerFailure,
  clearAttempts,
} from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string; idToken?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête invalide." }, { status: 400 });
  }

  const email = (body.email ?? "").trim();
  const password = body.password ?? "";
  const idToken = (body.idToken ?? "").trim();

  if (!email || !password) {
    return NextResponse.json(
      { error: "E-mail et mot de passe requis." },
      { status: 400 }
    );
  }

  const ip = clientIp(req);
  if (tooManyAttempts(ip)) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429 }
    );
  }

  const result = await authenticateAdmin(email, password, idToken);
  if (!result.ok) {
    registerFailure(ip);
    // petite pause pour ralentir le brute force
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: result.error }, { status: 401 });
  }

  clearAttempts(ip);
  return NextResponse.json({ ok: true, session: result.session });
}
