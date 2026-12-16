// AVYLISTEN — Accès Firestore côté serveur via l'API REST, avec le jeton
// ID Firebase de l'utilisateur : exactement le même modèle de sécurité que
// le SDK client (les règles firestore.rules s'appliquent). Aucune credential
// de service à provisionner : la même configuration que le navigateur
// fonctionne sur Vercel.
//
// Sémantique :
//   fsUpdate → PATCH + updateMask (fusion : seuls les champs listés sont
//              modifiés — équivalent setDoc merge).
//   fsCreate → PATCH sans updateMask (crée le document à chemin fixe ;
//              équivalent setDoc sans merge).

const PROJECT_ID = process.env.FIRESTORE_PROJECT_ID || "avylisten";
const FIRESTORE_BASE = "https://firestore.googleapis.com/v1";

export interface FsValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  mapValue?: { fields?: Record<string, FsValue> };
  arrayValue?: { values?: FsValue[] };
}

export type FsFields = Record<string, FsValue>;

export function toFsValue(v: unknown): FsValue {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    return Number.isInteger(v)
      ? { integerValue: String(v) }
      : { doubleValue: String(v) };
  }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === "object") return { mapValue: { fields: toFsFields(v as Record<string, unknown>) } };
  return { stringValue: String(v) };
}

export function toFsFields(obj: Record<string, unknown>): FsFields {
  const out: FsFields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    out[k] = toFsValue(v);
  }
  return out;
}

export function fromFsValue(v: FsValue): unknown {
  if (v === null) return null;
  if (v.nullValue !== undefined) return null;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.arrayValue?.values) return v.arrayValue.values.map(fromFsValue);
  if (v.mapValue?.fields) return fromFsFields(v.mapValue.fields);
  if (v.timestampValue) return v.timestampValue;
  return null;
}

export function fromFsFields(fields: FsFields | undefined): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromFsValue(v);
  return out;
}

function docUrl(path: string): string {
  return `${FIRESTORE_BASE}/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
}

async function fsError(res: Response): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  return data.error?.message || `Firestore HTTP ${res.status}`;
}

/** PATCH avec updateMask : fusion des champs listés uniquement. */
export async function fsUpdate(
  path: string,
  idToken: string,
  fields: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const keys = Object.keys(fields).filter((k) => fields[k] !== undefined);
  if (!keys.length) return { ok: true };
  try {
    const url =
      docUrl(path) +
      "?" +
      keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields: toFsFields(fields) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, error: await fsError(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Firestore injoignable." };
  }
}

/** PATCH sans updateMask : crée (ou remplace) le document à chemin fixe. */
export async function fsCreate(
  path: string,
  idToken: string,
  fields: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(docUrl(path), {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields: toFsFields(fields) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, error: await fsError(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Firestore injoignable." };
  }
}

/** GET d'un document Firestore. */
export async function fsGet(
  path: string,
  idToken: string
): Promise<{ ok: boolean; found: boolean; data?: Record<string, unknown>; error?: string }> {
  try {
    const res = await fetch(docUrl(path), {
      method: "GET",
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return { ok: true, found: false };
    if (!res.ok) return { ok: false, found: false, error: await fsError(res) };
    const doc = (await res.json()) as { fields?: FsFields };
    return { ok: true, found: true, data: fromFsFields(doc.fields) };
  } catch (e) {
    return { ok: false, found: false, error: e instanceof Error ? e.message : "Firestore injoignable." };
  }
}

/** Incrémente `uses` d'un code promo (règle : +1 max, champ uses seul). */
export async function fsIncrementPromoUse(
  code: string,
  idToken: string
): Promise<{ ok: boolean; error?: string }> {
  const read = await fsGet(`config/promo/codes/${code}`, idToken);
  if (!read.ok || !read.found) return { ok: false, error: "Code promo introuvable." };
  const uses = Number(read.data?.uses ?? 0);
  return fsUpdate(`config/promo/codes/${code}`, idToken, { uses: uses + 1 });
}
