// AVYLISTEN — Authentification des routes API administrateur.
// Le client connecté en tant qu'admin fournit :
//   - l'e-mail + le mot de passe du compte admin (vérifiés côté serveur
//     par comparaison avec les variables AVY_ADMIN_EMAIL / AVY_ADMIN_PASSWORD),
//   - ET le jeton d'identité Firebase du compte admin, vérifié auprès de
//     Google (e-mail + adresse vérifiée). Sans jeton valide : refus.
// Le serveur délivre alors un jeton de session signé (HMAC-SHA256, clé
// aléatoire persistée dans data/) valable 2 heures ; le client le renvoie
// dans l'en-tête x-avy-admin pour les routes /api/admin/*.
// Plus aucun secret dérivable : la clé HMAC est générée une fois puis
// persistée dans data/admin-secret.key (ou AVY_ADMIN_SECRET).

import { NextRequest } from "next/server";
import crypto from "crypto";
import fs from "fs";
import path from "path";

import { ADMIN_EMAIL, verifyIdToken } from "./server-auth";

export { ADMIN_EMAIL };

const DATA_DIR =
  process.env.AVY_DATA_DIR && process.env.AVY_DATA_DIR.trim()
    ? process.env.AVY_DATA_DIR
    : path.join(process.cwd(), "data");

const SECRET_FILE = path.join(DATA_DIR, "admin-secret.key");

let cachedKey: Buffer | null = null;

/** Clé HMAC du serveur : aléatoire, persistée, jamais dérivée d'un e-mail. */
function hmacKey(): Buffer {
  if (cachedKey) return cachedKey;
  const env = process.env.AVY_ADMIN_SECRET;
  if (env && env.trim()) {
    cachedKey = Buffer.from(env.trim(), "utf8");
    return cachedKey;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      const raw = fs.readFileSync(SECRET_FILE);
      if (raw.length >= 32) {
        cachedKey = raw;
        return cachedKey;
      }
    }
    const key = crypto.randomBytes(48);
    fs.writeFileSync(SECRET_FILE, key, { mode: 0o600 });
    cachedKey = key;
    return cachedKey;
  } catch {
    // dernier recours (système de fichiers en lecture seule) : clé éphémère
    cachedKey = crypto.randomBytes(48);
    return cachedKey;
  }
}

/* ---------- sessions admin ---------- */

const SESSION_TTL_MS = 2 * 60 * 60 * 1000;

interface SessionPayload {
  admin: true;
  iat: number;
  exp: number;
}

/** Délivre un jeton de session admin (2 h). */
export function issueAdminSession(adminToken: string): {
  session: string;
  adminToken: string;
} {
  const now = Date.now();
  const payload: SessionPayload = { admin: true, iat: now, exp: now + SESSION_TTL_MS };
  const body = JSON.stringify(payload);
  const sig = crypto.createHmac("sha256", hmacKey()).update(body).digest("base64url");
  const session = `${Buffer.from(body).toString("base64url")}.${sig}`;
  return { session, adminToken };
}

function parseSession(token: string): SessionPayload | null {
  try {
    const [body, sig] = token.split(".");
    if (!body || !sig) return null;
    const expected = crypto
      .createHmac("sha256", hmacKey())
      .update(Buffer.from(body, "base64url").toString("utf8"))
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!payload.admin || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Vérifie une requête /api/admin/* : jeton de session valide. */
export function isAdminRequest(req: NextRequest): boolean {
  const provided = req.headers.get("x-avy-admin") ?? "";
  if (!provided) return false;
  return parseSession(provided) !== null;
}

/**
 * Authentification complète de l'espace admin :
 * e-mail + mot de passe (comparaison à temps constant) + jeton Firebase ID
 * du compte admin. Retourne une session signée.
 */
export async function authenticateAdmin(
  email: string,
  password: string,
  idToken: string
): Promise<{ ok: true; session: string } | { ok: false; error: string }> {
  const expectedEmail = (process.env.AVY_ADMIN_EMAIL || ADMIN_EMAIL).trim().toLowerCase();
  const expectedPassword = process.env.AVY_ADMIN_PASSWORD || "Savy3377";

  const emailMatch = (() => {
    const a = Buffer.from(email.trim().toLowerCase());
    const b = Buffer.from(expectedEmail);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  })();
  const pwMatch = (() => {
    const a = Buffer.from(password, "utf8");
    const b = Buffer.from(expectedPassword, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  })();
  if (!emailMatch || !pwMatch) {
    return { ok: false, error: "Identifiants administrateur incorrects." };
  }

  // le jeton d'identité doit appartenir au compte admin, vérifié
  if (!idToken) {
    return { ok: false, error: "Session Firebase requise (reconnectez-vous)." };
  }
  const user = await verifyIdToken(idToken);
  if (!user || !user.admin) {
    return { ok: false, error: "Ce compte n'est pas administrateur." };
  }
  if (!user.emailVerified) {
    return { ok: false, error: "L'adresse e-mail administrateur doit être vérifiée." };
  }

  const { session } = issueAdminSession(idToken);
  return { ok: true, session };
}

/* ---------- limitation des tentatives ---------- */

const attempts = new Map<string, { at: number; count: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60_000;

export function tooManyAttempts(ip: string): boolean {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now - a.at >= WINDOW_MS) {
    attempts.set(ip, { at: now, count: 1 });
    return false;
  }
  a.count += 1;
  return a.count > MAX_ATTEMPTS;
}

export function registerFailure(ip: string): void {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now - a.at >= WINDOW_MS) {
    attempts.set(ip, { at: now, count: 1 });
  }
}

export function clearAttempts(ip: string): void {
  attempts.delete(ip);
}
