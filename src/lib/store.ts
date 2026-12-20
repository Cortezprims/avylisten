// AVYLISTEN — Store global (Zustand) : navigation, session, bibliothèque, préférences

"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { v4 as uuidv4 } from "uuid";
import type { EngineId, EngineOrAuto } from "./tts-engines";
import { currentMonthKey, freshUsage, type UsageState } from "./plans";
import { isAdminEmail } from "./admin-config";
import {
  idbGetAllDocs,
  idbPutDoc,
  idbDeleteDoc,
  idbClearDocs,
} from "./idb";
import {
  fbWatchAuth,
  fsLoadDocs,
  fsLoadProfile,
  fsSaveDoc,
  fsDeleteDoc,
  fsSaveProfile,
  fsUpdateDocProgress,
  probeFirestore,
  type AvyUser,
} from "./firebase";

/* ---------- types ---------- */

export type View =
  | "landing"
  | "auth"
  | "verify"
  | "library"
  | "upload"
  | "player"
  | "voicestudio"
  | "settings"
  | "pricing"
  | "marketplace"
  | "purchases"
  | "admin";

export interface ViewState {
  view: View;
  docId?: string;
}

export type DocFormatId = "pdf" | "docx" | "txt" | "md" | "html" | "rtf" | "paste" | "url" | "ocr" | "ebook";

export interface DocBookmark {
  blockIndex: number;
  label: string;
  createdAt: number;
}

export interface DocProgress {
  blockIndex: number;
  listenedSeconds: number;
  completed: boolean;
  percent: number;
}

export interface DocMeta {
  id: string;
  title: string;
  fileName: string;
  format: DocFormatId;
  charCount: number;
  wordCount: number;
  estMinutes: number;
  createdAt: number;
  updatedAt: number;
  progress: DocProgress;
  bookmarks: DocBookmark[];
  fromCloud?: boolean;
}

export interface StoredDoc extends DocMeta {
  blocks: string[];
  fullText: string;
}

export interface SessionUser {
  uid: string;
  name: string;
  email: string;
  kind: "firebase";
  plan: "free" | "premium";
  /** rôle administrateur (email de la liste ADMIN_EMAILS) */
  isAdmin: boolean;
  /** adresse e-mail vérifiée par Firebase */
  emailVerified: boolean;
  /** la session a été confirmée par Firebase (pas un état persisté forgé) */
  sessionVerified: boolean;
  cguAcceptedAt: number;
  photoUrl?: string | null;
}

/**
 * En attente de vérification d'e-mail : session bloquée jusqu'au clic
 * dans le lien reçu. `user` reste null ; l'écran « Vérifiez votre e-mail »
 * s'affiche pour toute vue protégée.
 */
export interface PendingVerification {
  email: string;
  name: string;
  sentAt: number;
  uid: string;
}

/** Plan effectif : l'administrateur a accès à toutes les fonctions Premium. */
export function effectiveUserPlan(user: SessionUser | null): "free" | "premium" {
  if (!user) return "free";
  return user.isAdmin ? "premium" : user.plan;
}

export interface Prefs {
  engine: EngineOrAuto;
  lang: string;
  personaByEngine: Partial<Record<EngineId, string>>;
  /** profil Voicestudio actif (id) ou null */
  voiceProfileId: string | null;
  rate: number;
  pitch: number;
  volume: number;
  style: string;
  fontSize: number;
  autoScroll: boolean;
  /** lecture enchaînée : passer au document suivant en fin de lecture */
  continuous: boolean;
}

export interface PlayerState {
  status: "idle" | "loading" | "playing" | "paused" | "error";
  blockIndex: number;
  engineId: EngineId | null;
  message: string | null;
  fallbackNote: string | null;
}

/* ---------- Voicestudio : profils de voix personnalisés ---------- */

export interface VoiceProfile {
  id: string;
  name: string;
  engine: EngineId;
  lang: string;
  /** id de persona (voix de base) ou identifiant de mélange kokoro */
  voice: string;
  label: string;
  /** vitesse ×1.0 = normale ; issue de l'analyse ou des réglages */
  rate: number;
  /** hauteur multipl. (Web Speech) ; les moteurs serveur utilisent `pitch` en demi-tons */
  pitch: number;
  /** décalage de hauteur en DEMI-TONS mesuré sur la voix (clonage natif) */
  pitchSt?: number;
  volume: number;
  style: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  /** profil cloné depuis un enregistrement : "analysis" (natif) | "elevenlabs" */
  clonedFrom?: "analysis" | "elevenlabs" | "avyclone" | string;
  providerVoiceId?: string;
  /** texte lu lors de l'enregistrement (clonage AvyClone) */
  refText?: string;
  /** résumé de l'analyse vocale (affiché sur la carte du profil) */
  analysis?: { f0Hz: number; gender: "F" | "M"; syllPerSec: number; seconds: number };
  lastUsedAt?: number;
  usageCount?: number;
}

/* ---------- dictionnaire de prononciation ---------- */

export interface DictEntry {
  from: string;
  to: string;
  caseSensitive: boolean;
  createdAt: number;
}

/* ---------- statistiques d'écoute ---------- */

export interface StatsState {
  /** YYYY-MM-DD -> secondes écoutées */
  byDay: Record<string, number>;
  dailyGoalMinutes: number;
  /** date de la dernière écoute (pour la série) */
  lastListenDay: string | null;
  streak: number;
}

export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function freshStats(): StatsState {
  return { byDay: {}, dailyGoalMinutes: 20, lastListenDay: null, streak: 0 };
}

/* ---------- état global ---------- */

interface AppState {
  /* navigation */
  navStack: ViewState[];
  view: View;
  playerDocId: string | null;
  /** ebook ciblé par la vue marketplace (détail/achat) */
  marketEbookId: string | null;
  /** doc suivant pour la lecture enchaînée */
  continuousQueue: string[];

  /* session */
  authReady: boolean;
  user: SessionUser | null;
  pendingVerification: PendingVerification | null;
  cloudStatus: "checking" | "online" | "offline";
  /** secret d'API administrateur (session courante uniquement) */
  adminSecret: string | null;
  /** clés TTS payantes actives (statut public, sans secret) */
  paidEngines: string[];

  /* bibliothèque */
  docs: DocMeta[];
  libraryLoaded: boolean;

  /* préférences & usage */
  prefs: Prefs;
  usage: UsageState;
  stats: StatsState;

  /* Voicestudio */
  voiceProfiles: VoiceProfile[];
  dictEntries: DictEntry[];

  /* lecteur */
  player: PlayerState;
  sleepTimerEnd: number | null;

  /* modales */
  upgradeOpen: boolean;
  cguOpen: boolean;
  onboardingOpen: boolean;

  /* PWA */
  canInstall: boolean;

  /* palette de commandes (Ctrl+K) */
  paletteOpen: boolean;

  /* actions */
  navigate: (view: View, docId?: string) => void;
  goBack: () => void;
  onPopState: (state: { view: View; docId?: string } | null) => void;
  setView: (view: View, docId?: string) => void;
  openMarketEbook: (ebookId: string) => void;

  setUserFromFirebase: (u: AvyUser | null) => void;
  setPendingVerification: (p: PendingVerification | null) => void;
  markEmailVerified: () => void;
  signOutUser: () => void;
  updateUser: (patch: Partial<SessionUser>) => void;
  activatePremium: () => void;
  setCloudStatus: (s: "checking" | "online" | "offline") => void;

  setAdminSecret: (secret: string | null) => void;
  setPaidEngines: (engines: string[]) => void;
  refreshPaidEngines: () => Promise<void>;

  hydrateLibrary: () => Promise<void>;
  addDocument: (
    doc: StoredDoc
  ) => Promise<{ ok: boolean; error?: string }>;
  saveDocProgress: (
    docId: string,
    progress: DocProgress,
    options?: { completed?: boolean }
  ) => void;
  renameDocument: (docId: string, title: string) => void;
  deleteDocument: (docId: string) => Promise<void>;
  clearAllDocuments: () => Promise<void>;
  addBookmark: (docId: string, blockIndex: number, label: string) => void;
  removeBookmark: (docId: string, blockIndex: number) => void;

  setPrefs: (patch: Partial<Prefs>) => void;
  resetPrefs: () => void;

  addListeningSeconds: (seconds: number, proEngine: boolean) => void;
  setDailyGoal: (minutes: number) => void;
  setPlayer: (patch: Partial<PlayerState>) => void;
  setSleepTimer: (minutes: number | null) => void;
  setContinuousQueue: (docIds: string[]) => void;

  upsertVoiceProfile: (profile: VoiceProfile) => void;
  deleteVoiceProfile: (id: string) => void;
  setVoiceProfiles: (profiles: VoiceProfile[]) => void;

  addDictEntry: (entry: DictEntry) => void;
  removeDictEntry: (from: string) => void;
  setDictEntries: (entries: DictEntry[]) => void;

  setUpgradeOpen: (open: boolean) => void;
  setCguOpen: (open: boolean) => void;
  setOnboardingOpen: (open: boolean) => void;
  setCanInstall: (v: boolean) => void;
  setPaletteOpen: (v: boolean) => void;
}

export const DEFAULT_PREFS: Prefs = {
  engine: "auto",
  lang: "fr",
  personaByEngine: {},
  voiceProfileId: null,
  rate: 1,
  pitch: 1,
  volume: 1,
  style: "narration",
  fontSize: 17,
  autoScroll: true,
  continuous: true,
};

function fallbackView(hasUser: boolean): View {
  return hasUser ? "library" : "landing";
}

/* ---------- store ---------- */

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      navStack: [{ view: "landing" }],
      view: "landing",
      playerDocId: null,
      marketEbookId: null,
      continuousQueue: [],

      authReady: false,
      user: null,
      pendingVerification: null,
      cloudStatus: "checking",
      adminSecret: null,
      paidEngines: [],

      docs: [],
      libraryLoaded: false,

      prefs: DEFAULT_PREFS,
      usage: freshUsage(),
      stats: freshStats(),

      voiceProfiles: [],
      dictEntries: [],

      player: {
        status: "idle",
        blockIndex: 0,
        engineId: null,
        message: null,
        fallbackNote: null,
      },
      sleepTimerEnd: null,

      upgradeOpen: false,
      cguOpen: false,
      onboardingOpen: false,

      canInstall: false,

      paletteOpen: false,

      /* ----- navigation ----- */
      navigate: (view, docId) => {
        const stack = get().navStack;
        const nextStack = [...stack, { view, docId }];
        try {
          // Conserve l'état interne du routeur Next.js (évite un rechargement
          // complet lors du popstate) et ajoute nos données AVYLISTEN.
          window.history.pushState(
            {
              ...(window.history.state ?? {}),
              avy: { index: nextStack.length - 1, view, docId },
            },
            ""
          );
        } catch {
          /* ignoré */
        }
        set({
          navStack: nextStack,
          view,
          playerDocId: view === "player" ? docId ?? get().playerDocId : get().playerDocId,
          upgradeOpen: false,
          cguOpen: false,
        });
      },

      goBack: () => {
        const state = get();
        if (state.navStack.length > 1) {
          window.history.back();
        } else {
          const target = fallbackView(!!state.user);
          try {
            window.history.replaceState(
              {
                ...(window.history.state ?? {}),
                avy: { index: 0, view: target },
              },
              ""
            );
          } catch {
            /* ignoré */
          }
          set({ navStack: [{ view: target }], view: target, playerDocId: null });
        }
      },

      onPopState: (avy) => {
        if (!avy) return;
        const stack = get().navStack;
        const target = { view: avy.view, docId: avy.docId };
        // retour en arrière : l'état précédent correspond-il à l'avant-dernier ?
        if (stack.length > 1) {
          const prev = stack[stack.length - 2];
          if (prev.view === target.view && prev.docId === target.docId) {
            set({
              navStack: stack.slice(0, stack.length - 1),
              view: target.view,
              playerDocId:
                target.view === "player" ? target.docId ?? null : get().playerDocId,
            });
            return;
          }
        }
        // en avant ou état inconnu : on ajoute
        set({
          navStack: [...stack, target],
          view: target.view,
          playerDocId:
            target.view === "player" ? target.docId ?? null : get().playerDocId,
        });
      },

      setView: (view, docId) => {
        const stack = get().navStack;
        const nextStack = [...stack.slice(0, -1), { view, docId }];
        try {
          window.history.replaceState(
            {
              ...(window.history.state ?? {}),
              avy: { index: stack.length - 1, view, docId },
            },
            ""
          );
        } catch {
          /* ignoré */
        }
        set({
          navStack: nextStack,
          view,
          playerDocId: view === "player" ? docId ?? null : get().playerDocId,
        });
      },

      openMarketEbook: (ebookId) => {
        get().navigate("marketplace", ebookId);
      },

      /* ----- session ----- */
      setUserFromFirebase: (u) => {
        if (!u) {
          set({
            user: null,
            pendingVerification: null,
            authReady: true,
            adminSecret: null,
            paidEngines: [],
          });
          get().hydrateLibrary();
          return;
        }
        // fusionne le nom local (inscription) si l'état Firebase n'a pas encore
        // reçu le displayName (course entre updateProfile et l'observateur)
        const existing = get().user;
        const pending = get().pendingVerification;
        const sameUser = existing && existing.uid === u.uid;
        const resolvedName =
          u.name ||
          (sameUser ? existing.name : pending?.uid === u.uid ? pending.name : u.email.split("@")[0] || "Lecteur");
        const admin = isAdminEmail(u.email);
        const verified = u.emailVerified;
        const keepPlan =
          existing && existing.uid === u.uid && existing.plan === "premium"
            ? "premium"
            : "free";
        const user: SessionUser = {
          uid: u.uid,
          name: resolvedName,
          email: u.email,
          kind: "firebase",
          plan: admin ? "premium" : keepPlan, // l'admin a tous les droits Premium
          isAdmin: admin,
          emailVerified: verified,
          sessionVerified: true,
          cguAcceptedAt: existing?.cguAcceptedAt ?? Date.now(),
        };
        if (verified) {
          set({ user, pendingVerification: null, authReady: true });
        } else {
          // adresse non vérifiée : session bloquée, écran de vérification
          set({
            user: null,
            pendingVerification: {
              email: u.email,
              name: resolvedName,
              sentAt: Date.now(),
              uid: u.uid,
            },
            authReady: true,
            adminSecret: null,
            paidEngines: [],
          });
          get().hydrateLibrary();
          return;
        }
        // profil cloud (plan premium synchronisé) — l'admin reste admin par
        // allowlist d'e-mail ; le rôle Firestore ne peut pas l'ajouter
        fsLoadProfile(u.uid)
          .then((profile) => {
            if (!profile) return;
            const cur = get().user;
            if (!cur || cur.uid !== u.uid) return;
            const cloudPlan =
              cur.isAdmin || profile.plan === "premium" ? "premium" : "free";
            if (cur.plan !== cloudPlan) {
              set({ user: { ...cur, plan: cloudPlan } });
            }
          })
          .catch(() => null);
        // les moteurs TTS payants activés par l'admin sont publics côté client
        get().refreshPaidEngines();
        get().hydrateLibrary();
      },

      setPendingVerification: (p) => set({ pendingVerification: p }),

      markEmailVerified: () => {
        const pending = get().pendingVerification;
        if (!pending) return;
        // l'observateur fbWatchAuth fournira l'utilisateur complet ;
        // ici on mémorise que le lien a été cliqué pour l'UI
        set({ pendingVerification: { ...pending, sentAt: pending.sentAt } });
      },

      signOutUser: () => {
        set({
          user: null,
          pendingVerification: null,
          docs: [],
          libraryLoaded: false,
          view: "landing",
          navStack: [{ view: "landing" }],
          playerDocId: null,
          adminSecret: null,
          paidEngines: [],
          voiceProfiles: [],
          dictEntries: [],
        });
        get().hydrateLibrary();
      },

      updateUser: (patch) => {
        const user = get().user;
        if (!user) return;
        // champs sensibles jamais modifiables depuis le client :
        // plan, isAdmin, email, uid, emailVerified, sessionVerified
        const safe: Partial<SessionUser> = {};
        if (typeof patch.name === "string" && patch.name.trim()) safe.name = patch.name.trim();
        if (typeof patch.photoUrl !== "undefined") safe.photoUrl = patch.photoUrl;
        if (typeof patch.cguAcceptedAt === "number") safe.cguAcceptedAt = patch.cguAcceptedAt;
        const next = { ...user, ...safe };
        set({ user: next });
        fsSaveProfile(next.uid, {
          displayName: next.name,
          // l'e-mail est écrit dans le profil : permet à l'admin de lister
          // les comptes avec leur adresse (jamais falsifiable : les règles
          // Firestore exigent email == token.email)
          email: next.email,
          updatedAt: Date.now(),
          lastActiveAt: Date.now(),
        }).catch(() => null);
      },

      activatePremium: () => {
        const user = get().user;
        if (!user) return;
        set({ user: { ...user, plan: "premium" } });
        fsSaveProfile(user.uid, {
          plan: "premium",
          email: user.email,
          premiumActivatedAt: Date.now(),
          updatedAt: Date.now(),
        }).catch(() => null);
      },

      setCloudStatus: (s) => set({ cloudStatus: s }),

      /* ----- administration ----- */

      setAdminSecret: (secret) => set({ adminSecret: secret }),

      setPaidEngines: (engines) => set({ paidEngines: engines }),

      refreshPaidEngines: async () => {
        // interroge la route publique de statut des moteurs payants
        // (aucun secret divulgué : juste la liste des moteurs actifs)
        try {
          const res = await fetch("/api/admin/keys?status=1");
          if (!res.ok) return;
          const data = (await res.json()) as { activeEngines?: string[] };
          if (Array.isArray(data.activeEngines)) {
            set({ paidEngines: data.activeEngines });
          }
        } catch {
          /* hors ligne : on garde l'état courant */
        }
      },

      /* ----- bibliothèque ----- */
      hydrateLibrary: async () => {
        const { user } = get();
        let localDocs: StoredDoc[] = [];
        try {
          localDocs = await idbGetAllDocs();
        } catch {
          localDocs = [];
        }

        if (user && user.kind === "firebase" && user.sessionVerified) {
          const cloudOk = await probeFirestore();
          set({ cloudStatus: cloudOk ? "online" : "offline" });
          if (cloudOk) {
            const cloudDocs = await fsLoadDocs(user.uid);
            if (cloudDocs) {
              const map = new Map<string, StoredDoc>();
              for (const d of localDocs) map.set(d.id, d);
              for (const c of cloudDocs) {
                const local = map.get(c.id);
                if (!local) {
                  if (c.blocks?.length || c.fullText) {
                    map.set(c.id, c as StoredDoc);
                    await idbPutDoc(c as StoredDoc).catch(() => null);
                  } else {
                    map.set(c.id, c as StoredDoc); // métadonnées seules
                  }
                } else if ((c.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
                  const merged: StoredDoc = {
                    ...local,
                    ...c,
                    format: (c.format ?? local.format) as StoredDoc["format"],
                    blocks: c.blocks?.length ? c.blocks : local.blocks,
                    fullText: c.fullText || local.fullText,
                  };
                  map.set(c.id, merged);
                  await idbPutDoc(merged).catch(() => null);
                }
              }
              localDocs = Array.from(map.values());
            }
          }
        } else {
          set({ cloudStatus: "offline" });
        }

        const metas: DocMeta[] = localDocs
          .map(({ blocks: _b, fullText: _f, fromCloud: _c, ...meta }) => meta)
          .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        set({ docs: metas, libraryLoaded: true });
      },

      addDocument: async (doc) => {
        const { user, docs } = get();
        try {
          await idbPutDoc(doc);
          const { blocks: _b, fullText: _f, fromCloud: _c, ...meta } = doc;
          set({ docs: [meta, ...docs] });
          if (user && user.sessionVerified) {
            fsSaveDoc(user.uid, doc).then((ok) => {
              set({ cloudStatus: ok ? "online" : "offline" });
            });
          }
          return { ok: true };
        } catch (e) {
          return {
            ok: false,
            error: e instanceof Error ? e.message : "Impossible d'enregistrer le document.",
          };
        }
      },

      saveDocProgress: (docId, progress, options) => {
        const { docs, user } = get();
        const idx = docs.findIndex((d) => d.id === docId);
        if (idx === -1) return;
        const nextDocs = [...docs];
        nextDocs[idx] = {
          ...nextDocs[idx],
          progress: options?.completed
            ? { ...progress, completed: true }
            : progress,
          updatedAt: Date.now(),
        };
        set({ docs: nextDocs });
        // IDB + cloud (asynchrone, sans blocage)
        idbGetAllDocs().then(async (all) => {
          const stored = all.find((d) => d.id === docId);
          if (stored) {
            const next: StoredDoc = {
              ...stored,
              progress: options?.completed
                ? { ...progress, completed: true }
                : progress,
              updatedAt: Date.now(),
            };
            await idbPutDoc(next).catch(() => null);
          }
        });
        if (user && user.sessionVerified) {
          fsUpdateDocProgress(user.uid, docId, progress).catch(() => null);
        }
      },

      renameDocument: (docId, title) => {
        const { docs, user } = get();
        const idx = docs.findIndex((d) => d.id === docId);
        if (idx === -1) return;
        const nextDocs = [...docs];
        nextDocs[idx] = { ...nextDocs[idx], title, updatedAt: Date.now() };
        set({ docs: nextDocs });
        idbGetAllDocs().then(async (all) => {
          const stored = all.find((d) => d.id === docId);
          if (stored) {
            await idbPutDoc({ ...stored, title, updatedAt: Date.now() });
            if (user && user.sessionVerified) {
              fsSaveDoc(user.uid, { ...stored, title, updatedAt: Date.now() });
            }
          }
        });
      },

      deleteDocument: async (docId) => {
        const { user, docs } = get();
        await idbDeleteDoc(docId).catch(() => null);
        set({ docs: docs.filter((d) => d.id !== docId) });
        if (user && user.sessionVerified) {
          fsDeleteDoc(user.uid, docId).catch(() => null);
        }
      },

      clearAllDocuments: async () => {
        const { user } = get();
        await idbClearDocs().catch(() => null);
        set({ docs: [] });
        if (user && user.sessionVerified) {
          for (const d of get().docs) {
            fsDeleteDoc(user.uid, d.id).catch(() => null);
          }
        }
      },

      addBookmark: (docId, blockIndex, label) => {
        const { docs, user } = get();
        const idx = docs.findIndex((d) => d.id === docId);
        if (idx === -1) return;
        const bookmark = { blockIndex, label, createdAt: Date.now() };
        const nextDocs = [...docs];
        nextDocs[idx] = {
          ...nextDocs[idx],
          bookmarks: [...(nextDocs[idx].bookmarks ?? []), bookmark],
          updatedAt: Date.now(),
        };
        set({ docs: nextDocs });
        idbGetAllDocs().then(async (all) => {
          const stored = all.find((d) => d.id === docId);
          if (stored) {
            const next = { ...stored, bookmarks: [...(stored.bookmarks ?? []), bookmark], updatedAt: Date.now() };
            await idbPutDoc(next);
            if (user && user.sessionVerified) {
              fsSaveDoc(user.uid, next);
            }
          }
        });
      },

      removeBookmark: (docId, blockIndex) => {
        const { docs } = get();
        const idx = docs.findIndex((d) => d.id === docId);
        if (idx === -1) return;
        const nextDocs = [...docs];
        nextDocs[idx] = {
          ...nextDocs[idx],
          bookmarks: (nextDocs[idx].bookmarks ?? []).filter((b) => b.blockIndex !== blockIndex),
          updatedAt: Date.now(),
        };
        set({ docs: nextDocs });
        idbGetAllDocs().then(async (all) => {
          const stored = all.find((d) => d.id === docId);
          if (stored) {
            const next: StoredDoc = {
              ...stored,
              bookmarks: (stored.bookmarks ?? []).filter((b) => b.blockIndex !== blockIndex),
              updatedAt: Date.now(),
            };
            await idbPutDoc(next);
          }
        });
      },

      /* ----- préférences ----- */
      setPrefs: (patch) => {
        const prefs = { ...get().prefs, ...patch };
        set({ prefs });
      },

      resetPrefs: () => set({ prefs: DEFAULT_PREFS }),

      /* ----- usage, statistiques & lecteur ----- */
      addListeningSeconds: (seconds, proEngine) => {
        const usage = { ...get().usage };
        if (usage.monthKey !== currentMonthKey()) {
          usage.monthKey = currentMonthKey();
          usage.proSecondsUsed = 0;
        }
        usage.totalListenedSeconds += seconds;

        // statistiques par jour + série
        const stats = { ...get().stats };
        const day = todayKey();
        stats.byDay = { ...stats.byDay, [day]: (stats.byDay[day] ?? 0) + seconds };
        const yesterday = new Date(Date.now() - 86_400_000);
        const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
        if (stats.lastListenDay === day) {
          // déjà compté aujourd'hui
        } else if (stats.lastListenDay === yKey) {
          stats.streak += 1;
        } else {
          stats.streak = 1;
        }
        stats.lastListenDay = day;

        if (proEngine) usage.proSecondsUsed += seconds;
        set({ usage, stats });
      },

      setDailyGoal: (minutes) => {
        const stats = { ...get().stats, dailyGoalMinutes: Math.max(1, Math.round(minutes)) };
        set({ stats });
      },

      setPlayer: (patch) => {
        set({ player: { ...get().player, ...patch } });
      },

      setSleepTimer: (minutes) => {
        set({ sleepTimerEnd: minutes ? Date.now() + minutes * 60_000 : null });
      },

      setContinuousQueue: (docIds) => set({ continuousQueue: docIds }),

      /* ----- Voicestudio ----- */
      upsertVoiceProfile: (profile) => {
        const profiles = [...get().voiceProfiles];
        const idx = profiles.findIndex((p) => p.id === profile.id);
        const next = { ...profile, updatedAt: Date.now() };
        if (idx === -1) profiles.unshift(next);
        else profiles[idx] = next;
        set({ voiceProfiles: profiles });
      },

      deleteVoiceProfile: (id) => {
        set({ voiceProfiles: get().voiceProfiles.filter((p) => p.id !== id) });
        // supprime aussi l'échantillon de voix conservé sur l'appareil (clonage IA)
        void import("./idb").then((m) => m.idbDeleteVoiceRef(id)).catch(() => null);
      },

      setVoiceProfiles: (profiles) => set({ voiceProfiles: profiles }),

      /* ----- dictionnaire de prononciation ----- */
      addDictEntry: (entry) => {
        const entries = [...get().dictEntries];
        const idx = entries.findIndex((e) => e.from === entry.from);
        if (idx === -1) entries.unshift(entry);
        else entries[idx] = entry;
        set({ dictEntries: entries });
      },

      removeDictEntry: (from) => {
        set({ dictEntries: get().dictEntries.filter((e) => e.from !== from) });
      },

      setDictEntries: (entries) => set({ dictEntries: entries }),

      /* ----- modales ----- */
      setUpgradeOpen: (open) => set({ upgradeOpen: open }),
      setCguOpen: (open) => set({ cguOpen: open }),
      setOnboardingOpen: (open) => set({ onboardingOpen: open }),

      setCanInstall: (v) => set({ canInstall: v }),

      setPaletteOpen: (v) => set({ paletteOpen: v }),
    }),
    {
      name: "avylisten-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        prefs: state.prefs,
        usage: state.usage,
        docs: state.docs,
        stats: state.stats,
        voiceProfiles: state.voiceProfiles,
        dictEntries: state.dictEntries,
      }),
      onRehydrateStorage: () => (state) => {
        // la pile de navigation redémarre proprement
        if (state) {
          useApp.setState({
            navStack: [{ view: state.view === "player" ? "library" : state.view }],
            view: state.view === "player" ? "library" : state.view,
            playerDocId: null,
            adminSecret: null, // le secret admin ne survit pas à un rechargement
            pendingVerification: null,
            // l'état de session persisté n'est pas honoré tant que
            // Firebase n'a pas confirmé l'utilisateur (anti-falsification)
            user: null,
            player: {
              status: "idle",
              blockIndex: 0,
              engineId: null,
              message: null,
              fallbackNote: null,
            },
          });
        }
      },
    }
  )
);

/* ---------- helpers ---------- */

export function computePercent(blockIndex: number, total: number): number {
  if (!total) return 0;
  return Math.min(100, Math.round((blockIndex / total) * 100));
}

/** Démarre l'écoute de l'état Firebase Auth. À appeler au montage. */
export function initAuthWatch(): () => void {
  return fbWatchAuth((u) => {
    useApp.getState().setUserFromFirebase(u);
  });
}

/** Applique le dictionnaire de prononciation avant synthèse. */
export function applyPronunciationDict(
  text: string,
  entries: DictEntry[]
): string {
  let out = text;
  for (const e of entries) {
    if (!e.from || !e.to) continue;
    try {
      const pattern = e.caseSensitive
        ? new RegExp(e.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")
        : new RegExp(e.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      out = out.replace(pattern, e.to);
    } catch {
      /* entrée invalide : ignorée */
    }
  }
  return out;
}
