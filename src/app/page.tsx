"use client";

// AVYLISTEN — Application web de lecture audio de documents.
// Page unique : toutes les vues (accueil, auth, vérification e-mail,
// bibliothèque, import, lecteur, voicestudio, paramètres, tarifs)
// sont gérées côté client.

import { useEffect, useSyncExternalStore } from "react";
import { useApp, initAuthWatch } from "@/lib/store";
import { AppShell } from "@/components/app/shell";
import { LandingView } from "@/components/app/landing";
import { AuthView, VerifyEmailView } from "@/components/app/auth";
import { LibraryView } from "@/components/app/library";
import { UploadView } from "@/components/app/upload";
import { PlayerView } from "@/components/app/player";
import { VoicestudioView } from "@/components/app/voicestudio";
import { SettingsView } from "@/components/app/settings";
import { PricingView } from "@/components/app/pricing";
import { MarketplaceView, PurchasesView } from "@/components/app/marketplace";
import { AdminView } from "@/components/app/admin";
import { CguModal } from "@/components/app/cgu";
import { UpgradeModal } from "@/components/app/upgrade";
import { OnboardingModal } from "@/components/app/onboarding";
import { CommandPalette } from "@/components/app/command-palette";
import { AvyLogo } from "@/components/app/logo";

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
      <AvyLogo size={80} animated />
      <div className="text-center">
        <p className="text-xl font-bold tracking-tight">
          AVY<span className="text-primary">LISTEN</span>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">Préparation de votre bibliothèque…</p>
      </div>
    </div>
  );
}

const PROTECTED_VIEWS = new Set([
  "library",
  "upload",
  "player",
  "voicestudio",
  "settings",
  "pricing",
  "purchases",
  "admin",
]);

const emptySubscribe = () => () => {};
const useMounted = () =>
  useSyncExternalStore(emptySubscribe, () => true, () => false);

export default function Page() {
  const mounted = useMounted();
  const view = useApp((s) => s.view);
  const user = useApp((s) => s.user);
  const authReady = useApp((s) => s.authReady);
  const pendingVerification = useApp((s) => s.pendingVerification);
  const playerDocId = useApp((s) => s.playerDocId);
  const paletteOpen = useApp((s) => s.paletteOpen);
  const setPaletteOpen = useApp((s) => s.setPaletteOpen);

  /* montage : auth Firebase + état initial */
  useEffect(() => {
    const unsub = initAuthWatch();
    const failSafe = setTimeout(() => {
      useApp.setState({ authReady: true });
    }, 3500);

    // état initial de l'historique + lien profond PWA (?view=)
    const url = new URL(window.location.href);
    const deep = url.searchParams.get("view");
    const validDeep =
      deep === "library" ||
      deep === "upload" ||
      deep === "marketplace" ||
      deep === "auth" ||
      deep === "pricing" ||
      deep === "voicestudio";
    if (validDeep) {
      useApp.setState({ view: deep, navStack: [{ view: deep }] });
      try {
        window.history.replaceState(
          { ...(window.history.state ?? {}), avy: { index: 0, view: deep } },
          ""
        );
      } catch {
        /* ignoré */
      }
    } else {
      try {
        window.history.replaceState(
          { ...(window.history.state ?? {}), avy: { index: 0, view: "landing" } },
          ""
        );
      } catch {
        /* ignoré */
      }
    }

    // service worker (application installable / mode hors-ligne)
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch(() => null);
    }

    return () => {
      clearTimeout(failSafe);
      unsub();
    };
  }, []);

  /* bouton retour du navigateur */
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const avy = (e.state as { avy?: { view: never; docId?: string } } | null)?.avy;
      useApp.getState().onPopState(avy ?? null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const palette = (
    <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} />
  );

  if (!mounted || !authReady) {
    return <Splash />;
  }

  /* vues publiques */
  if (view === "landing" && !user) {
    return (
      <>
        <LandingView />
        {palette}
        <CguModal />
        <UpgradeModal />
      </>
    );
  }

  if (view === "auth" && !pendingVerification) {
    return (
      <>
        <AuthView />
        {palette}
        <CguModal />
      </>
    );
  }

  /* session en attente de vérification d'e-mail : bloque tout */
  if (pendingVerification) {
    return (
      <>
        <VerifyEmailView />
        {palette}
        <CguModal />
      </>
    );
  }

  /* vues protégées (compte vérifié requis) */
  const needsAuth = PROTECTED_VIEWS.has(view) && !user;
  const activeView = needsAuth ? "auth" : view;

  /* la boutique est publique : accessible même sans compte */
  if (view === "marketplace" && !needsAuth) {
    return (
      <>
        <AppShell>
          <MarketplaceView />
        </AppShell>
        {palette}
        <CguModal />
        <UpgradeModal />
      </>
    );
  }

  return (
    <>
      <AppShell>
        {activeView === "landing" && user && <LandingView />}
        {activeView === "auth" && <AuthView />}
        {activeView === "library" && <LibraryView />}
        {activeView === "upload" && <UploadView />}
        {activeView === "player" && <PlayerView key={playerDocId ?? "player"} />}
        {activeView === "voicestudio" && <VoicestudioView />}
        {activeView === "settings" && <SettingsView />}
        {activeView === "pricing" && <PricingView />}
        {activeView === "marketplace" && <MarketplaceView />}
        {activeView === "purchases" && <PurchasesView />}
        {activeView === "admin" && <AdminView />}
      </AppShell>
      {palette}
      <CguModal />
      <UpgradeModal />
      <OnboardingModal />
    </>
  );
}
