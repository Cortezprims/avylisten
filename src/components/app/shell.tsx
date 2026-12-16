"use client";

// AVYLISTEN — Coquille de l'application : en-tête, bouton retour, menu utilisateur.
// Plan affiché = plan effectif (l'admin voit toujours Premium).

import { useTheme } from "next-themes";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useApp, effectiveUserPlan } from "@/lib/store";
import { AvyLogo, AvyWordmark } from "./logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { fbSignOutUser } from "@/lib/firebase";
import {
  ArrowLeft,
  BookOpen,
  Crown,
  Download,
  Library,
  LogOut,
  Moon,
  Package,
  Settings,
  ShieldCheck,
  Home,
  Search,
  ShoppingBag,
  Smartphone,
  Store,
  Sun,
  Upload,
  Waves,
} from "lucide-react";

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  if (!mounted) return <Button variant="ghost" size="icon" aria-label="Changer de thème" />;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Changer de thème"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
    >
      {theme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </Button>
  );
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Détecte Safari iOS (pas de beforeinstallprompt) pour le guide manuel. */
function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
}

export function InstallPwaButton({ compact = false }: { compact?: boolean }) {
  const canInstall = useApp((s) => s.canInstall);
  const setCanInstall = useApp((s) => s.setCanInstall);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
      setCanInstall(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    // Safari iOS : jamais d'événement — on affiche le bouton avec un guide
    if (isIOS() && !isStandalone()) setCanInstall(true);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, [setCanInstall]);

  if (!canInstall || isStandalone()) return null;

  return (
    <Button
      variant="outline"
      size={compact ? "sm" : "default"}
      className="gap-1.5"
      onClick={async () => {
        if (isIOS()) {
          setIosHint(true);
          return;
        }
        if (!promptEvent) return;
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === "accepted") setCanInstall(false);
      }}
    >
      <Download className="size-4" />
      {compact ? "Installer" : "Installer l'application"}
      {iosHint && (
        <span
          role="tooltip"
          className="absolute top-full right-0 z-50 mt-2 w-56 rounded-lg border border-border bg-popover p-3 text-left text-xs leading-relaxed text-popover-foreground shadow-lg"
        >
          Sur iPhone : appuyez sur le bouton <strong>Partager</strong> puis «&nbsp;Sur l&apos;écran
          d&apos;accueil&nbsp;». L&apos;application s&apos;installe comme une app native.
        </span>
      )}
    </Button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const view = useApp((s) => s.view);
  const navStack = useApp((s) => s.navStack);
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const { toast } = useToast();

  const showBack = navStack.length > 1 && view !== "landing";
  const initials = user?.name
    ?.split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const plan = effectiveUserPlan(user);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
          {showBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={goBack}
              aria-label="Retour à la page précédente"
              className="shrink-0"
            >
              <ArrowLeft className="size-5" />
            </Button>
          )}
          <button
            className="flex items-center gap-2.5"
            onClick={() => {
              if (view !== "landing") navigate("library");
            }}
            aria-label="Accueil AVYLISTEN"
          >
            <AvyLogo size={34} animated />
            <AvyWordmark className="hidden text-lg sm:inline" />
          </button>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <InstallPwaButton compact />
            <Button
              variant="ghost"
              size="sm"
              className="h-9 gap-2 rounded-lg border border-border bg-muted/40 px-2 text-muted-foreground hover:text-foreground sm:px-3"
              onClick={() => useApp.getState().setPaletteOpen(true)}
              aria-label="Rechercher (Ctrl+K)"
            >
              <Search className="size-4" />
              <span className="hidden md:inline">Rechercher…</span>
              <kbd className="ml-1 hidden rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground xl:inline-flex">
                Ctrl K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Boutique d'ebooks"
              className="sm:hidden"
              onClick={() => navigate("marketplace")}
            >
              <Store className="size-[18px]" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="hidden gap-1.5 sm:inline-flex"
              onClick={() => navigate("marketplace")}
            >
              <Store className="size-4" /> Boutique
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Voicestudio"
              className="sm:hidden"
              onClick={() => navigate("voicestudio")}
            >
              <Waves className="size-[18px]" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="hidden gap-1.5 sm:inline-flex"
              onClick={() => navigate("voicestudio")}
            >
              <Waves className="size-4" /> Voicestudio
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Ajouter un document"
              className="sm:hidden"
              onClick={() => navigate("upload")}
            >
              <Upload className="size-[18px]" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Ma bibliothèque"
              onClick={() => navigate("library")}
            >
              <Library className="size-[18px]" />
            </Button>
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="ml-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Menu du compte"
                >
                  <Avatar className="size-9 border border-border">
                    <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
                      {initials || "?"}
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>
                  <div className="flex flex-col">
                    <span className="truncate text-sm font-semibold">{user?.name}</span>
                    <span className="truncate text-xs font-normal text-muted-foreground">
                      {user?.email}
                    </span>
                    <span className="mt-1.5">
                      {plan === "premium" ? (
                        user?.isAdmin ? (
                          <Badge className="bg-violet-500/90 text-[10px] font-bold text-white">
                            <ShieldCheck className="mr-1 size-3" /> Admin · Premium illimité
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/90 text-[10px] font-bold text-black">
                            <Crown className="mr-1 size-3" /> Premium
                          </Badge>
                        )
                      ) : (
                        <Badge variant="secondary" className="text-[10px] font-bold">
                          Plan gratuit
                        </Badge>
                      )}
                    </span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("voicestudio")} className="gap-2">
                  <Waves className="size-4" /> Voicestudio (mes voix)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("marketplace")} className="gap-2">
                  <Store className="size-4" /> Boutique d&apos;ebooks
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("purchases")} className="gap-2">
                  <ShoppingBag className="size-4" /> Mes achats
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("library")} className="gap-2">
                  <Library className="size-4" /> Ma bibliothèque
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("upload")} className="gap-2">
                  <Upload className="size-4" /> Ajouter un document
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("pricing")} className="gap-2">
                  <Package className="size-4" /> Offres et abonnement
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("settings")} className="gap-2">
                  <Settings className="size-4" /> Paramètres
                </DropdownMenuItem>
                {user?.isAdmin && (
                  <DropdownMenuItem
                    onClick={() => navigate("admin")}
                    className="gap-2 text-primary focus:text-primary"
                  >
                    <ShieldCheck className="size-4" /> Espace administrateur
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                {plan === "free" && (
                  <DropdownMenuItem
                    onClick={() => setUpgradeOpen(true)}
                    className="gap-2 text-amber-600 focus:text-amber-600 dark:text-amber-400 dark:focus:text-amber-400"
                  >
                    <Crown className="size-4" /> Passer à Premium
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  className="gap-2 text-destructive focus:text-destructive"
                  onClick={async () => {
                    try {
                      await fbSignOutUser();
                    } catch {
                      /* déjà déconnecté */
                    }
                    useApp.getState().signOutUser();
                    toast({ title: "Déconnexion réussie", description: "À très vite sur AVYLISTEN." });
                  }}
                >
                  <LogOut className="size-4" /> Se déconnecter
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <MobileTabBar currentView={view} />
      <footer className="mt-auto border-t border-border/70 py-6 pb-24 md:pb-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <AvyLogo size={20} animated={false} />
            <span>AVYLISTEN © 2026 — Vos documents, en audio.</span>
          </div>
          <div className="flex items-center gap-4">
            <button className="hover:text-foreground" onClick={() => useApp.getState().setCguOpen(true)}>
              CGU
            </button>
            <span className="inline-flex items-center gap-1">
              <Smartphone className="size-3.5" /> Installable sur mobile ·{" "}
              <BookOpen className="size-3.5" /> multi-moteurs
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* Barre d'onglets mobile (bas d'écran, ≤ md)                          */
/* ------------------------------------------------------------------ */

function MobileTabBar({ currentView }: { currentView: string }) {
  const navigate = useApp((s) => s.navigate);
  const setPaletteOpen = useApp((s) => s.setPaletteOpen);
  const user = useApp((s) => s.user);

  const items: { view: string; label: string; icon: React.ReactNode; go: () => void; hidden?: boolean }[] = [
    { view: "library", label: "Bibliothèque", icon: <Library className="size-5" />, go: () => navigate("library") },
    { view: "upload", label: "Ajouter", icon: <Upload className="size-5" />, go: () => navigate("upload") },
    { view: "voicestudio", label: "Voix", icon: <Waves className="size-5" />, go: () => navigate("voicestudio") },
    { view: "marketplace", label: "Boutique", icon: <Store className="size-5" />, go: () => navigate("marketplace") },
    {
      view: "more",
      label: "Plus",
      icon: <Search className="size-5" />,
      go: () => setPaletteOpen(true),
    },
  ];

  return (
    <nav
      aria-label="Barre de navigation mobile"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-background/95 backdrop-blur-lg md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex h-16 max-w-md items-stretch">
        {items.map((it) => {
          const active =
            (it.view === "library" && currentView === "library") ||
            (it.view === "upload" && currentView === "upload") ||
            (it.view === "voicestudio" && currentView === "voicestudio") ||
            (it.view === "marketplace" && (currentView === "marketplace" || currentView === "purchases"));
          return (
            <button
              key={it.view}
              onClick={it.go}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? "text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className={active ? "scale-110 transition-transform" : "transition-transform"}>
                {it.icon}
              </span>
              {it.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
