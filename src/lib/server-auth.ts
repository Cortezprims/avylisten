// AVYLISTEN — Authentification serveur des routes API.
// Toute route sensible exige un jeton d'identité Firebase (header
// x-avy-idtoken) vérifié auprès de l'API Identity Toolkit de Google.
// Le plan de l'utilisateur est lu dans Firestore via l'API REST avec le
// jeton de l'utilisateur lui-même (fail-closed sauf pour l'admin).
// Les quotas protègent /api/tts contre les abus.

import crypto from "crypto";

export const ADMIN_EMAIL = "avydigitalbusiness@gmail.com";
const WEB_API_KEY = "AIzaSyBD3SXpHkO69c8iQlq0cbWiqvJKoNpS_dY";
const PROJECT_ID = "avylisten";

const IDENTITY_BASE =
  process.env.IDENTITYTOOLKIT_URL?.trim() ||
  "https://identitytoolkit.googleapis.com/v1";
const FIRESTORE_BASE =
  process.env.FIRESTORE_URL?.trim() ||
  "https://firestore.googleapis.com/v1";

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  admin: boolean;
}

interface LookupResponse {
  users?: {
    localId: string;
    email: string;
    emailVerified: boolean;
    disabled?: boolean;
  }[];
}

/* ---------- vérification du jeton d'identité ---------- */

const tokenCache = new Map<
  string,
  { at: number; user: VerifiedUser | null }
>();
const TOKEN_CACHE_MS = 4 * 60_000;

/**
 * Vérifie le jeton d'identité Firebase. Retourne l'utilisateur ou null.
 * Le résultat est mis en cache 4 minutes (clé = sha256 du jeton).
 */
export async function verifyIdToken(
  token: string
): Promise<VerifiedUser | null> {
  const key = crypto.createHash("sha256").update(token).digest("hex");
  const hit = tokenCache.get(key);
  if (hit && Date.now() - hit.at < TOKEN_CACHE_MS) return hit.user;

  let user: VerifiedUser | null = null;
  try {
    const res = await fetch(
      `${IDENTITY_BASE}/accounts:lookup?key=${WEB_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as LookupResponse;
      const u = data.users?.[0];
      if (u && !u.disabled && u.email) {
        user = {
          uid: u.localId,
          email: u.email.toLowerCase(),
          emailVerified: !!u.emailVerified,
          admin: u.email.toLowerCase() === ADMIN_EMAIL,
        };
      }
    }
  } catch {
    user = null;
  }
  tokenCache.set(key, { at: Date.now(), user });
  return user;
}

/** Extrait et vérifie le jeton depuis une requête. 401 si invalide. */
export async function requireUser(
  req: Request
): Promise<{ user: VerifiedUser } | { error: Response }> {
  const token =
    req.headers.get("x-avy-idtoken")?.replace(/^Bearer\s+/i, "").trim() || "";
  if (!token) {
    return {
      error: Response.json(
        { error: "Authentification requise. Reconnectez-vous." },
        { status: 401 }
      ),
    };
  }
  const user = await verifyIdToken(token);
  if (!user) {
    return {
      error: Response.json(
        { error: "Session expirée. Reconnectez-vous." },
        { status: 401 }
      ),
    };
  }
  if (!user.emailVerified) {
    return {
      error: Response.json(
        { error: "Adresse e-mail non vérifiée." },
        { status: 403 }
      ),
    };
  }
  return { user };
}

/* ---------- plan de l'utilisateur (Firestore REST) ---------- */

const planCache = new Map<string, { at: number; plan: "free" | "premium" }>();
const PLAN_CACHE_MS = 5 * 60_000;

interface FirestoreDoc {
  fields?: Record<string, { stringValue?: string; integerValue?: string }>;
}

/**
 * Lit le plan de l'utilisateur dans Firestore (users/{uid}) via l'API REST,
 * avec le jeton de l'utilisateur (règles Firestore : lecture de son propre
 * profil). Fail-closed : en cas d'erreur, « free », sauf pour l'admin.
 */
export async function userPlan(
  user: VerifiedUser,
  idToken: string
): Promise<"free" | "premium"> {
  if (user.admin) return "premium";
  const cached = planCache.get(user.uid);
  if (cached && Date.now() - cached.at < PLAN_CACHE_MS) return cached.plan;
  let plan: "free" | "premium" = "free";
  try {
    const res = await fetch(
      `${FIRESTORE_BASE}/projects/${PROJECT_ID}/databases/(default)/documents/users/${user.uid}?mask.fieldPaths=plan`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (res.ok) {
      const doc = (await res.json()) as FirestoreDoc;
      const v = doc.fields?.plan?.stringValue;
      if (v === "premium") plan = "premium";
    }
  } catch {
    plan = "free";
  }
  planCache.set(user.uid, { at: Date.now(), plan });
  return plan;
}

/* ---------- quotas /api/tts ---------- */

interface Bucket {
  /** fenêtre d'une minute : nombre de requêtes */
  minute: { at: number; count: number };
  /** fenêtre d'un jour : caractères synthétisés via moteurs payants */
  day: { dayKey: string; chars: number };
}
const buckets = new Map<string, Bucket>();

const MAX_REQUESTS_PER_MINUTE = 60;
/** caractères/jour via moteurs payants (clés admin) pour un compte gratuit */
const FREE_PAID_DAILY_CHARS = 1500;
/** Plafond quotidien anti-abus des comptes Premium sur les moteurs à clé API / clonage. */
const PREMIUM_PAID_DAILY_CHARS = 150_000;

export function dayKeyNow(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Applique les limites. Retourne une réponse d'erreur si dépassé.
 * `chars` = caractères de la requête courante ; `paidEngine` = moteur
 * consommant une clé API administrateur.
 */
export function enforceQuota(
  uid: string,
  admin: boolean,
  chars: number,
  paidEngine: boolean,
  premium = false
): Response | null {
  const now = Date.now();
  let b = buckets.get(uid);
  if (!b) {
    b = { minute: { at: now, count: 0 }, day: { dayKey: dayKeyNow(), chars: 0 } };
    buckets.set(uid, b);
  }
  if (now - b.minute.at >= 60_000) {
    b.minute = { at: now, count: 0 };
  }
  b.minute.count += 1;
  if (b.minute.count > MAX_REQUESTS_PER_MINUTE) {
    return Response.json(
      { error: "Trop de requêtes vocales. Patientez quelques secondes." },
      { status: 429 }
    );
  }
  const today = dayKeyNow();
  if (b.day.dayKey !== today) {
    b.day = { dayKey: today, chars: 0 };
  }
  if (paidEngine && !admin) {
    const cap = premium ? PREMIUM_PAID_DAILY_CHARS : FREE_PAID_DAILY_CHARS;
    if (b.day.chars + chars > cap) {
      return Response.json(
        {
          error: premium
            ? "Plafond quotidien de voix avancées atteint (protection anti-abus). Reprenez demain ou utilisez les voix Edge / IA locale, sans limite."
            : "Quota quotidien de voix Premium atteint pour votre plan gratuit (reprenez demain ou passez au plan Premium à 1 399 FCFA/mois).",
        },
        { status: 429 }
      );
    }
    b.day.chars += chars;
  }
  return null;
}

/** Purge périodique des buckets inactifs (> 25 h). */
export function purgeBuckets(): void {
  const today = dayKeyNow();
  for (const [uid, b] of buckets) {
    if (b.day.dayKey !== today && Date.now() - b.minute.at > 3_600_000) {
      buckets.delete(uid);
    }
  }
}
