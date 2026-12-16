// AVYLISTEN — Configuration du compte administrateur (côté client).
// Le rôle admin est attribué au compte Firebase dont l'email figure
// dans ADMIN_EMAILS (adresse vérifiée exigée par les règles Firestore).

export const ADMIN_EMAILS = ["avydigitalbusiness@gmail.com"] as const;

/** Vrai si l'utilisateur courant (email vérifié) est administrateur. */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(
    email.trim().toLowerCase() as (typeof ADMIN_EMAILS)[number]
  );
}

/**
 * Authentifie l'espace administrateur : envoie l'e-mail, le mot de passe
 * ET le jeton d'identité Firebase courant. Le serveur vérifie le tout et
 * délivre une session signée de 2 h (jamais le mot de passe).
 */
export async function verifyAdminCredentials(
  email: string,
  password: string
): Promise<{ ok: boolean; session?: string; error?: string }> {
  try {
    // jeton d'identité du compte connecté
    const { fbIdToken } = await import("./firebase");
    const idToken = await fbIdToken();
    const res = await fetch("/api/admin/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, idToken }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      session?: string;
      error?: string;
    };
    return { ok: !!data.ok, session: data.session, error: data.error };
  } catch {
    return { ok: false, error: "API administrateur injoignable." };
  }
}
