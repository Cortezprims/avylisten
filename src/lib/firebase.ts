// AVYLISTEN — Firebase : authentification (email + Google) et synchronisation Firestore.
// Chaque opération est protégée : si Firebase est indisponible (réseau,
// domaine non autorisé, Firestore non activé), l'application le signale
// dans l'interface (cloud désactivé).

import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  type Auth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  updateProfile,
  sendEmailVerification as fbSendEmailVerification,
  sendPasswordResetEmail as fbSendPasswordResetEmail,
  reload as fbReload,
  signOut as fbSignOut,
  onAuthStateChanged as fbOnAuthStateChanged,
  type User,
  type ActionCodeSettings,
} from "firebase/auth";
import {
  getFirestore,
  type Firestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  limit,
} from "firebase/firestore";

export const firebaseConfig = {
  apiKey: "AIzaSyBD3SXpHkO69c8iQlq0cbWiqvJKoNpS_dY",
  authDomain: "avylisten.firebaseapp.com",
  projectId: "avylisten",
  storageBucket: "avylisten.firebasestorage.app",
  messagingSenderId: "202838969809",
  appId: "1:202838969809:web:ad2c63522aa4e4fcab24f0",
  measurementId: "G-JY9NYT15CJ",
};

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let fsInstance: Firestore | null = null;

/** Initialise Firebase paresseusement (côté client uniquement). */
export function getFirebase(): { app: FirebaseApp; auth: Auth; fs: Firestore } | null {
  if (typeof window === "undefined") return null;
  if (app && authInstance && fsInstance) {
    return { app, auth: authInstance, fs: fsInstance };
  }
  try {
    app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
    fsInstance = getFirestore(app);
    return { app, auth: authInstance, fs: fsInstance };
  } catch (e) {
    console.warn("[AVYLISTEN] Firebase indisponible :", e);
    return null;
  }
}

/* ---------- erreurs en français ---------- */

const AUTH_ERRORS: Record<string, string> = {
  "auth/invalid-email": "Adresse e-mail invalide.",
  "auth/user-not-found": "Aucun compte ne correspond à cette adresse.",
  "auth/wrong-password": "Mot de passe incorrect.",
  "auth/invalid-credential": "Identifiants incorrects. Vérifiez votre e-mail et votre mot de passe.",
  "auth/email-already-in-use": "Un compte existe déjà avec cette adresse e-mail. Connectez-vous.",
  "auth/weak-password": "Mot de passe trop faible : au moins 6 caractères.",
  "auth/too-many-requests": "Trop de tentatives. Réessayez dans quelques minutes.",
  "auth/popup-closed-by-user": "Fenêtre Google fermée avant la fin de la connexion.",
  "auth/unauthorized-domain":
    "Ce domaine n'est pas autorisé dans votre console Firebase (Authentication → Paramètres → Domaines autorisés).",
  "auth/operation-not-allowed":
    "Ce mode de connexion n'est pas activé dans votre console Firebase (Authentication → Sign-in method).",
  "auth/network-request-failed":
    "Connexion à Firebase impossible. Vérifiez votre réseau.",
};

export function firebaseErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  if (code && AUTH_ERRORS[code]) return AUTH_ERRORS[code];
  if (code) return `Erreur Firebase (${code.replace("auth/", "")}).`;
  return "Une erreur inattendue est survenue. Réessayez.";
}

/* ---------- authentification ---------- */

export interface AvyUser {
  uid: string;
  email: string;
  name: string;
  kind: "firebase";
  /** l'adresse a été vérifiée via le lien envoyé par e-mail */
  emailVerified: boolean;
}

function toAvyUser(user: User, fallbackEmail = ""): AvyUser {
  return {
    uid: user.uid,
    email: user.email ?? fallbackEmail,
    name: user.displayName || user.email?.split("@")[0] || "Lecteur",
    kind: "firebase",
    emailVerified: !!user.emailVerified,
  };
}

export async function fbSignUp(
  name: string,
  email: string,
  password: string
): Promise<AvyUser> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase indisponible");
  const cred = await createUserWithEmailAndPassword(fb.auth, email, password);
  if (name) {
    await updateProfile(cred.user, { displayName: name }).catch(() => null);
  }
  // envoi du lien de vérification d'adresse e-mail
  const actionCode: ActionCodeSettings = {
    url: typeof window !== "undefined" ? window.location.origin : "https://avylisten.firebaseapp.com",
    handleCodeInApp: false,
  };
  await fbSendEmailVerification(cred.user, actionCode).catch(() => null);
  await cred.user.reload().catch(() => null);
  return toAvyUser(cred.user, email);
}

export async function fbSignIn(email: string, password: string): Promise<AvyUser> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase indisponible");
  const cred = await signInWithEmailAndPassword(fb.auth, email, password);
  return toAvyUser(cred.user, email);
}

export async function fbSignInGoogle(): Promise<AvyUser> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase indisponible");
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(fb.auth, provider);
  return toAvyUser(cred.user);
}

/** Renvoie le lien de vérification (renvoi manuel depuis l'écran dédié). */
export async function fbSendVerification(): Promise<boolean> {
  const fb = getFirebase();
  if (!fb || !fb.auth.currentUser) return false;
  const actionCode: ActionCodeSettings = {
    url: typeof window !== "undefined" ? window.location.origin : "https://avylisten.firebaseapp.com",
    handleCodeInApp: false,
  };
  try {
    await fbSendEmailVerification(fb.auth.currentUser, actionCode);
    return true;
  } catch {
    return false;
  }
}

/** Re-vérifie l'état emailVerified (après clic dans la boîte mail). */
export async function fbRefreshVerification(): Promise<AvyUser | null> {
  const fb = getFirebase();
  if (!fb || !fb.auth.currentUser) return null;
  try {
    await fbReload(fb.auth.currentUser);
  } catch {
    return null;
  }
  return toAvyUser(fb.auth.currentUser);
}

/** Envoie un lien de réinitialisation de mot de passe. */
export async function fbSendReset(email: string): Promise<boolean> {
  const fb = getFirebase();
  if (!fb) return false;
  const actionCode: ActionCodeSettings = {
    url:
      typeof window !== "undefined"
        ? window.location.origin + "/?view=auth"
        : "https://avylisten.firebaseapp.com/?view=auth",
    handleCodeInApp: false,
  };
  try {
    await fbSendPasswordResetEmail(fb.auth, email.trim(), actionCode);
    return true;
  } catch {
    return false;
  }
}

/** Identité Firebase courante (null si personne). */
export function fbCurrentUser(): AvyUser | null {
  const fb = getFirebase();
  if (!fb || !fb.auth.currentUser) return null;
  return toAvyUser(fb.auth.currentUser);
}

/** Jeton d'identité Firebase (assertions serveur /api/*). */
export async function fbIdToken(force = false): Promise<string | null> {
  const fb = getFirebase();
  if (!fb || !fb.auth.currentUser) return null;
  try {
    return await fb.auth.currentUser.getIdToken(force);
  } catch {
    return null;
  }
}

export async function fbSignOutUser(): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  await fbSignOut(fb.auth);
}

export function fbWatchAuth(cb: (user: AvyUser | null) => void): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  return fbOnAuthStateChanged(fb.auth, (user: User | null) => {
    cb(user ? toAvyUser(user) : null);
  });
}

/* ---------- Firestore : profil + bibliothèque (avec statut cloud) ---------- */

export interface CloudDocMeta {
  id: string;
  title: string;
  fileName: string;
  format: string;
  charCount: number;
  wordCount: number;
  estMinutes: number;
  createdAt: number;
  updatedAt: number;
  blocks: string[];
  fullText: string;
  progress: {
    blockIndex: number;
    listenedSeconds: number;
    completed: boolean;
    percent: number;
  };
  bookmarks: { blockIndex: number; label: string; createdAt: number }[];
}

/** Teste si Firestore répond (cloud réellement activé ?). */
export async function probeFirestore(): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb || !fb.fs) return false;
    await getDoc(doc(fb.fs, "_health", "ping"));
    return true;
  } catch (e) {
    const code =
      typeof e === "object" && e !== null && "code" in e
        ? String((e as { code: unknown }).code)
        : "";
    // "permission-denied" signifie que Firestore répond mais refuse : le cloud est actif
    if (code === "permission-denied") return true;
    return false;
  }
}

export async function fsSaveProfile(
  uid: string,
  data: Record<string, unknown>
): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await setDoc(doc(fb.fs, "users", uid), data, { merge: true });
    return true;
  } catch (e) {
    console.warn("[AVYLISTEN] Sync profil Firestore échouée :", e);
    return false;
  }
}

export async function fsLoadProfile(
  uid: string
): Promise<Record<string, unknown> | null> {
  try {
    const fb = getFirebase();
    if (!fb) return null;
    const snap = await getDoc(doc(fb.fs, "users", uid));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Sauvegarde un document dans le cloud (métadonnées + texte si raisonnable). */
export async function fsSaveDoc(uid: string, docMeta: CloudDocMeta): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    const payload =
      docMeta.charCount <= 300_000
        ? docMeta
        : { ...docMeta, blocks: [], fullText: "" }; // trop lourd : métadonnées seules
    await setDoc(doc(fb.fs, "users", uid, "docs", docMeta.id), payload, { merge: true });
    return true;
  } catch {
    return false;
  }
}

export async function fsDeleteDoc(uid: string, docId: string): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await deleteDoc(doc(fb.fs, "users", uid, "docs", docId));
    return true;
  } catch {
    return false;
  }
}

export async function fsLoadDocs(uid: string): Promise<CloudDocMeta[] | null> {
  try {
    const fb = getFirebase();
    if (!fb) return null;
    const snap = await getDocs(collection(fb.fs, "users", uid, "docs"));
    const out: CloudDocMeta[] = [];
    snap.forEach((d) => {
      const data = d.data() as CloudDocMeta;
      if (data && data.id) out.push(data);
    });
    return out;
  } catch {
    return null;
  }
}

export async function fsUpdateDocProgress(
  uid: string,
  docId: string,
  progress: CloudDocMeta["progress"]
): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await updateDoc(doc(fb.fs, "users", uid, "docs", docId), { progress, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

/* ---------- administration : profils utilisateurs ---------- */

export interface UserProfileInfo {
  uid: string;
  email: string;
  displayName?: string;
  plan?: string;
  role?: string;
  createdAt?: number;
  updatedAt?: number;
  premiumActivatedAt?: number;
  lastActiveAt?: number;
}

/** Liste les profils utilisateurs (réservé à l'administrateur). */
export async function fsListUsers(max = 200): Promise<UserProfileInfo[] | null> {
  try {
    const fb = getFirebase();
    if (!fb) return null;
    const snap = await getDocs(query(collection(fb.fs, "users"), limit(max)));
    const out: UserProfileInfo[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      out.push({
        uid: d.id,
        email: (data.email as string) || "",
        displayName: (data.displayName as string) || undefined,
        plan: (data.plan as string) || "free",
        role: (data.role as string) || undefined,
        createdAt: Number(data.createdAt) || undefined,
        updatedAt: Number(data.updatedAt) || undefined,
        premiumActivatedAt: Number(data.premiumActivatedAt) || undefined,
        lastActiveAt: Number(data.lastActiveAt) || undefined,
      });
    });
    out.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return out;
  } catch {
    return null;
  }
}

/** Modifie le plan d'un utilisateur (admin). */
export async function fsSetUserPlan(uid: string, plan: "free" | "premium"): Promise<boolean> {
  try {
    const fb = getFirebase();
    if (!fb) return false;
    await setDoc(
      doc(fb.fs, "users", uid),
      { plan, updatedAt: Date.now() },
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}
