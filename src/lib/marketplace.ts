// AVYLISTEN — Marketplace / E-commerce : catalogue d'ebooks et documents
// vendus par l'administrateur, achats des utilisateurs, codes promo.
//
// Collections Firestore :
//   ebooks/{id}                   — fiches produits PUBLIQUES (sans le texte
//                                  intégral : métadonnées + aperçu seulement)
//   ebooks/{id}/content/full      — texte intégral (lecture restreinte :
//                                  admin, ebook gratuit, ou achat enregistré)
//   purchases/{uid}_{id}          — un achat par utilisateur et par ebook
//   config/promo/codes/{CODE}     — codes promo créés par l'admin
//   users/{uid}                   — profils (plan)
//
// Sécurité : le contenu intégral n'est jamais stocké dans le document public ;
// les brouillons (published=false) ne sont plus exposés côté client ; les
// requêtes publiques filtrent sur published == true.

"use client";

import {
  getFirebase,
} from "./firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  getDocs as fsGetDocs,
  type Firestore,
} from "firebase/firestore";
import { v4 as uuidv4 } from "uuid";

/* ---------- types ---------- */

export interface EBook {
  id: string;
  title: string;
  author: string;
  description: string;
  category: string;
  /** prix en FCFA */
  priceXAF: number;
  /** prix avant remise (0 = pas de remise affichée) */
  compareAtXAF?: number;
  language: string;
  pages?: number;
  format: "pdf" | "docx" | "txt" | "md" | "epub-txt";
  /** texte intégral — uniquement présent après chargement autorisé */
  content: string;
  /** aperçu gratuit (premiers caractères) */
  preview: string;
  coverColor?: string;
  coverEmoji?: string;
  tags?: string[];
  published: boolean;
  featured?: boolean;
  createdAt: number;
  updatedAt: number;
  salesCount: number;
  /** statistiques (remplies à l'enregistrement) */
  charCount?: number;
  wordCount?: number;
  estMinutes?: number;
  /** champ hérité (avant migration) : présent si l'ancien document
      Firestore contient encore `content` ; sert à migrer */
  legacyContent?: string;
}

export interface Purchase {
  id: string; // "{uid}_{ebookId}"
  uid: string;
  userEmail: string;
  userName: string;
  ebookId: string;
  ebookTitle: string;
  amountXAF: number;
  promoCode?: string | null;
  /** méthode de paiement simulée */
  paymentMethod: "mobile-money" | "card" | "wallet";
  status: "paid" | "refunded";
  purchasedAt: number;
}

export interface PromoCode {
  code: string;
  /** pourcentage de remise (0-100) */
  percentOff: number;
  active: boolean;
  /** nombre maximal d'utilisations (null = illimité) */
  maxUses: number | null;
  uses: number;
  expiresAt: number | null;
  createdAt: number;
}

export const EBOOK_CATEGORIES = [
  "Développement personnel",
  "Business & Entrepreneuriat",
  "Technologie & IA",
  "Éducation & Formation",
  "Finance",
  "Santé & Bien-être",
  "Littérature & Fiction",
  "Religion & Spiritualité",
  "Autre",
] as const;

export const COVER_COLORS = [
  "from-emerald-500 to-teal-700",
  "from-sky-500 to-indigo-700",
  "from-amber-500 to-orange-700",
  "from-rose-500 to-pink-700",
  "from-violet-500 to-purple-700",
  "from-cyan-500 to-blue-700",
  "from-lime-500 to-green-700",
  "from-fuchsia-500 to-rose-700",
];

/* ---------- helpers ---------- */

function ebookFromData(id: string, data: Record<string, unknown>): EBook | null {
  if (!data || typeof data.title !== "string") return null;
  return {
    id,
    title: data.title,
    author: (data.author as string) || "AVYLISTEN",
    description: (data.description as string) || "",
    category: (data.category as string) || "Autre",
    priceXAF: Number(data.priceXAF) || 0,
    compareAtXAF: data.compareAtXAF ? Number(data.compareAtXAF) : undefined,
    language: (data.language as string) || "fr",
    pages: data.pages ? Number(data.pages) : undefined,
    format: (data.format as EBook["format"]) || "pdf",
    content: (data.content as string) || "", // legacy : souvent vide après migration
    preview: (data.preview as string) || "",
    coverColor: (data.coverColor as string) || COVER_COLORS[0],
    coverEmoji: (data.coverEmoji as string) || "📘",
    tags: (data.tags as string[]) || [],
    published: data.published !== false,
    featured: !!data.featured,
    createdAt: Number(data.createdAt) || Date.now(),
    updatedAt: Number(data.updatedAt) || Date.now(),
    salesCount: Number(data.salesCount) || 0,
    charCount: data.charCount ? Number(data.charCount) : undefined,
    wordCount: data.wordCount ? Number(data.wordCount) : undefined,
    estMinutes: data.estMinutes ? Number(data.estMinutes) : undefined,
  };
}

function sortEbooks(out: EBook[]): EBook[] {
  return out.sort(
    (a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.createdAt - a.createdAt
  );
}

/** Requête publique : ebooks publiés uniquement. */
function publishedQuery(fs: Firestore) {
  return query(collection(fs, "ebooks"), where("published", "==", true));
}

/* ---------- catalogue (public, sans authentification) ---------- */

/**
 * Charge les ebooks. Par défaut : publiés uniquement (les brouillons ne
 * quittent jamais le serveur). `all=true` est réservé à l'administrateur
 * (les règles Firestore l'exigent) — le filtre published reste appliqué
 * côté client pour trier, mais seuls les admins peuvent réellement lire
 * les brouillons.
 */
export async function fetchEBooks(all = false): Promise<EBook[]> {
  try {
    const fb = getFirebase();
    if (!fb) return [];
    const out: EBook[] = [];
    if (all) {
      // admin uniquement : les règles Firestore refuseront aux autres
      const snap = await getDocs(collection(fb.fs, "ebooks"));
      snap.forEach((d) => {
        const eb = ebookFromData(d.id, d.data());
        if (eb) out.push(eb);
      });
    } else {
      const snap = await getDocs(publishedQuery(fb.fs));
      snap.forEach((d) => {
        const eb = ebookFromData(d.id, d.data());
        if (eb && eb.published) out.push(eb);
      });
    }
    return sortEbooks(out);
  } catch {
    return [];
  }
}

export async function fetchEBook(id: string): Promise<EBook | null> {
  try {
    const fb = getFirebase();
    if (!fb) return null;
    const snap = await getDoc(doc(fb.fs, "ebooks", id));
    if (!snap.exists()) return null;
    return ebookFromData(snap.id, snap.data());
  } catch {
    return null;
  }
}

/**
 * Charge le texte intégral d'un ebook. Trois cas autorisés (appliqués par
 * les règles Firestore) : administrateur, ebook gratuit, achat enregistré.
 * Retourne "" si refusé.
 */
export async function fetchEBookContent(
  id: string,
  uid: string | null
): Promise<{ text: string; ok: boolean; reason?: string }> {
  try {
    const fb = getFirebase();
    if (!fb) return { text: "", ok: false, reason: "Firestore indisponible." };
    const snap = await getDoc(doc(fb.fs, "ebooks", id, "content", "full"));
    if (!snap.exists()) {
      // pas encore migré : l'ancien contenu peut être dans le document public
      const legacy = await getDoc(doc(fb.fs, "ebooks", id));
      const legacyContent = legacy.exists()
        ? ((legacy.data() as Record<string, unknown>).content as string) || ""
        : "";
      if (legacyContent) {
        // tente la migration immédiate (échouera silencieusement si non autorisé)
        void migrateEBookContent(id, legacyContent);
        return { text: legacyContent, ok: true };
      }
      return { text: "", ok: false, reason: "Contenu indisponible." };
    }
    const text = ((snap.data() as Record<string, unknown>).text as string) || "";
    return { text, ok: true };
  } catch {
    return { text: "", ok: false, reason: "Contenu protégé (achat requis)." };
  }
}

/** Copie un `content` hérité vers la sous-collection protégée (admin). */
export async function migrateEBookContent(
  id: string,
  content: string
): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await setDoc(
      doc(fb.fs, "ebooks", id, "content", "full"),
      { text: content, updatedAt: Date.now() },
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}

/* ---------- administration du catalogue ---------- */

export interface EBookDraft {
  title: string;
  author: string;
  description: string;
  category: string;
  priceXAF: number;
  compareAtXAF?: number;
  language: string;
  pages?: number;
  format: EBook["format"];
  content: string;
  coverColor?: string;
  coverEmoji?: string;
  tags?: string[];
  published: boolean;
  featured?: boolean;
}

/** Génère l'aperçu à partir du contenu. */
export function makePreview(content: string, maxLen = 700): string {
  const clean = content.replace(/\s+/g, " ").trim();
  return clean.length <= maxLen ? clean : clean.slice(0, maxLen) + "…";
}

export async function saveEBook(
  draft: EBookDraft,
  ebookId?: string
): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const fb = getFirebase();
    if (!fb) return { ok: false, error: "Firestore indisponible." };
    const id = ebookId ?? `eb-${uuidv4().slice(0, 12)}`;
    const now = Date.now();
    const clean = draft.content.replace(/\r\n/g, "\n").trim();
    const words = clean ? clean.split(/\s+/).length : 0;
    const payload: Record<string, unknown> = {
      title: draft.title.trim(),
      author: draft.author.trim() || "AVYLISTEN",
      description: draft.description.trim(),
      category: draft.category,
      priceXAF: Math.max(0, Math.round(draft.priceXAF)),
      compareAtXAF: draft.compareAtXAF ? Math.round(draft.compareAtXAF) : null,
      language: draft.language,
      pages: draft.pages ?? null,
      format: draft.format,
      // le texte intégral vit dans la sous-collection, PAS ici :
      // on ne garde que l'aperçu et les statistiques
      preview: makePreview(clean),
      charCount: clean.length,
      wordCount: words,
      estMinutes: Math.max(1, Math.round(words / 155)),
      coverColor: draft.coverColor || COVER_COLORS[Math.floor(Math.random() * COVER_COLORS.length)],
      coverEmoji: draft.coverEmoji || "📘",
      tags: draft.tags ?? [],
      published: draft.published,
      featured: draft.featured ?? false,
      updatedAt: now,
      // retire l'éventuel champ hérité
      content: "" as string,
    };
    const existing = await getDoc(doc(fb.fs, "ebooks", id));
    if (!existing.exists()) {
      payload.createdAt = now;
      payload.salesCount = 0;
    }
    await setDoc(doc(fb.fs, "ebooks", id), payload, { merge: true });
    // contenu intégral → sous-collection
    await setDoc(
      doc(fb.fs, "ebooks", id, "content", "full"),
      { text: clean, updatedAt: now },
      { merge: true }
    );
    return { ok: true, id };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Échec de l'enregistrement.",
    };
  }
}

export async function deleteEBook(id: string): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await deleteDoc(doc(fb.fs, "ebooks", id, "content", "full")).catch(() => null);
    await deleteDoc(doc(fb.fs, "ebooks", id));
    return true;
  } catch {
    return false;
  }
}

export async function toggleEBookPublished(id: string, published: boolean): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await updateDoc(doc(fb.fs, "ebooks", id), { published, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

export async function toggleEBookFeatured(id: string, featured: boolean): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await updateDoc(doc(fb.fs, "ebooks", id), { featured, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

/* ---------- achats ---------- */

export function purchaseId(uid: string, ebookId: string): string {
  return `${uid}_${ebookId}`;
}

/** L'utilisateur a-t-il déjà acheté cet ebook ? */
export async function hasPurchased(uid: string, ebookId: string): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    const snap = await getDoc(doc(fb.fs, "purchases", purchaseId(uid, ebookId)));
    return snap.exists() && (snap.data() as { status?: string }).status !== "refunded";
  } catch {
    return false;
  }
}

/** Tous les achats d'un utilisateur. */
export async function fetchMyPurchases(uid: string): Promise<Purchase[]> {
  try {
    const fb = getFirebase();
    if (!fb) return [];
    const q = query(
      collection(fb.fs, "purchases"),
      where("uid", "==", uid),
      orderBy("purchasedAt", "desc"),
      limit(200)
    );
    const snap = await fsGetDocs(q);
    return purchasesFromSnapshot(snap);
  } catch {
    // retry sans orderBy (index manquant)
    try {
      const fb = getFirebase();
      if (!fb) return [];
      const q = query(collection(fb.fs, "purchases"), where("uid", "==", uid), limit(200));
      const snap = await fsGetDocs(q);
      const out = purchasesFromSnapshot(snap);
      out.sort((a, b) => b.purchasedAt - a.purchasedAt);
      return out;
    } catch {
      return [];
    }
  }
}

function purchasesFromSnapshot(snap: {
  forEach: (cb: (d: { id: string; data: () => Record<string, unknown> }) => void) => void;
}): Purchase[] {
  const out: Purchase[] = [];
  snap.forEach((d) => {
    const data = d.data();
    out.push(purchaseFromData(d.id, data));
  });
  return out;
}

function purchaseFromData(id: string, data: Record<string, unknown>): Purchase {
  return {
    id,
    uid: (data.uid as string) || "",
    userEmail: (data.userEmail as string) || "",
    userName: (data.userName as string) || "",
    ebookId: (data.ebookId as string) || "",
    ebookTitle: (data.ebookTitle as string) || "",
    amountXAF: Number(data.amountXAF) || 0,
    promoCode: (data.promoCode as string) || null,
    paymentMethod: (data.paymentMethod as Purchase["paymentMethod"]) || "mobile-money",
    status: (data.status as Purchase["status"]) || "paid",
    purchasedAt: Number(data.purchasedAt) || Date.now(),
  };
}

/**
 * Achète un ebook (paiement simulé — Mobile Money, carte, portefeuille).
 * Dans cette version, le paiement est simulé côté client ; en production,
 * branchez ici un PSP (CinetPay, Stripe, PayPal…) et appelez recordPurchase
 * depuis le webhook confirmé.
 */
export async function purchaseEBook(params: {
  uid: string;
  userEmail: string;
  userName: string;
  ebook: EBook;
  promoCode?: string | null;
  paymentMethod: Purchase["paymentMethod"];
}): Promise<{ ok: boolean; error?: string }> {
  const { uid, ebook } = params;
  if (await hasPurchased(uid, ebook.id)) {
    return { ok: false, error: "Vous possédez déjà cet ebook." };
  }
  // simulation du paiement (toujours réussi après un court délai)
  await new Promise((r) => setTimeout(r, 1200));
  return recordPurchase(params);
}

/** Enregistre l'achat et incrémente le compteur de ventes. */
export async function recordPurchase(params: {
  uid: string;
  userEmail: string;
  userName: string;
  ebook: EBook;
  promoCode?: string | null;
  paymentMethod: Purchase["paymentMethod"];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const fb = getFirebase();
    if (!fb) return { ok: false, error: "Firestore indisponible." };
    const { uid, ebook } = params;

    let finalPrice = ebook.priceXAF;
    let appliedPromo: string | null = null;
    if (params.promoCode) {
      const promo = await getPromoCode(params.promoCode);
      if (promo && promo.active) {
        finalPrice = Math.max(0, Math.round(ebook.priceXAF * (1 - promo.percentOff / 100)));
        appliedPromo = promo.code;
        await incrementPromoUse(promo.code);
      }
    }

    const purchase: Purchase = {
      id: purchaseId(uid, ebook.id),
      uid,
      userEmail: params.userEmail,
      userName: params.userName,
      ebookId: ebook.id,
      ebookTitle: ebook.title,
      amountXAF: finalPrice,
      promoCode: appliedPromo,
      paymentMethod: params.paymentMethod,
      status: "paid",
      purchasedAt: Date.now(),
    };
    await setDoc(doc(fb.fs, "purchases", purchase.id), purchase);
    // compteur de ventes
    await updateDoc(doc(fb.fs, "ebooks", ebook.id), {
      salesCount: (ebook.salesCount ?? 0) + 1,
    }).catch(() => null);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Échec de l'enregistrement de l'achat.",
    };
  }
}

/* ---------- ventes (admin) ---------- */

export async function fetchAllPurchases(): Promise<Purchase[]> {
  try {
    const fb = getFirebase();
    if (!fb) return [];
    const snap = await getDocs(collection(fb.fs, "purchases"));
    const out = purchasesFromSnapshot(snap);
    out.sort((a, b) => b.purchasedAt - a.purchasedAt);
    return out;
  } catch {
    return [];
  }
}

/* ---------- codes promo ---------- */

export async function getPromoCode(code: string): Promise<PromoCode | null> {
  try {
    const fb = getFirebase();
    if (!fb) return null;
    const normalized = code.trim().toUpperCase();
    if (!normalized) return null;
    const snap = await getDoc(doc(fb.fs, "config", "promo", "codes", normalized));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const promo: PromoCode = {
      code: normalized,
      percentOff: Number(data.percentOff) || 0,
      active: data.active !== false,
      maxUses: data.maxUses == null ? null : Number(data.maxUses),
      uses: Number(data.uses) || 0,
      expiresAt: data.expiresAt ? Number(data.expiresAt) : null,
      createdAt: Number(data.createdAt) || Date.now(),
    };
    if (!promo.active) return null;
    if (promo.expiresAt && promo.expiresAt < Date.now()) return null;
    if (promo.maxUses !== null && promo.uses >= promo.maxUses) return null;
    return promo;
  } catch {
    return null;
  }
}

export async function savePromoCode(params: {
  code: string;
  percentOff: number;
  maxUses?: number | null;
  expiresAt?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const fb = getFirebase();
    if (!fb) return { ok: false, error: "Firestore indisponible." };
    const normalized = params.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,24}$/.test(normalized)) {
      return { ok: false, error: "Code invalide (3 à 24 caractères : A-Z, 0-9, -, _)." };
    }
    if (params.percentOff < 1 || params.percentOff > 100) {
      return { ok: false, error: "La remise doit être comprise entre 1 et 100 %." };
    }
    await setDoc(doc(fb.fs, "config", "promo", "codes", normalized), {
      code: normalized,
      percentOff: Math.round(params.percentOff),
      active: true,
      maxUses: params.maxUses ?? null,
      uses: 0,
      expiresAt: params.expiresAt ?? null,
      createdAt: Date.now(),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Échec." };
  }
}

export async function listPromoCodes(): Promise<PromoCode[]> {
  try {
    const fb = getFirebase();
    if (!fb) return [];
    const snap = await getDocs(collection(fb.fs, "config", "promo", "codes"));
    const out: PromoCode[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      out.push({
        code: (data.code as string) || d.id,
        percentOff: Number(data.percentOff) || 0,
        active: data.active !== false,
        maxUses: data.maxUses == null ? null : Number(data.maxUses),
        uses: Number(data.uses) || 0,
        expiresAt: data.expiresAt ? Number(data.expiresAt) : null,
        createdAt: Number(data.createdAt) || Date.now(),
      });
    });
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  } catch {
    return [];
  }
}

export async function deletePromoCode(code: string): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await deleteDoc(doc(fb.fs, "config", "promo", "codes", code.trim().toUpperCase()));
    return true;
  } catch {
    return false;
  }
}

async function incrementPromoUse(code: string): Promise<void> {
  try {
    const fb = getFirebase();
    if (!fb) return;
    const ref = doc(fb.fs, "config", "promo", "codes", code.trim().toUpperCase());
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { uses: (Number(snap.data().uses) || 0) + 1 });
    }
  } catch {
    /* ignoré */
  }
}

/* ---------- formatage ---------- */

export function formatXAF(amount: number): string {
  return amount.toLocaleString("fr-FR") + " FCFA";
}

export function priceInEUR(xaf: number): string {
  // taux indicatif 655,957 FCFA = 1 EUR
  const eur = xaf / 655.957;
  if (xaf === 0) return "0 €";
  return eur.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
