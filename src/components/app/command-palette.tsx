"use client";

// AVYLISTEN — Palette de commandes (Ctrl+K / ⌘K).
// Recherche universelle : pages, sections, onglets Voicestudio, actions,
// documents de la bibliothèque et profils de voix. Accessible partout :
// bouton « Rechercher » dans l'en-tête, raccourci clavier, et bouton
// dédié dans la barre d'onglets mobile.

import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useApp, effectiveUserPlan, type VoiceProfile } from "@/lib/store";
import { getLimits, PLANS, formatXAF } from "@/lib/plans";
import { ENGINE_MAP } from "@/lib/tts-engines";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Command as CommandIcon,
  Crown,
  FileUp,
  FlaskConical,
  Headphones,
  Library,
  ListMusic,
  Mic,
  Moon,
  Package,
  Play,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  Timer,
  Volume2,
  Waves,
} from "lucide-react";
import { useTheme } from "next-themes";

interface Action {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: React.ReactNode;
  keywords?: string;
  run: () => void;
}

export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const user = useApp((s) => s.user);
  const docs = useApp((s) => s.docs);
  const voiceProfiles = useApp((s) => s.voiceProfiles);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const setSleepTimer = useApp((s) => s.setSleepTimer);
  const setTheme = useTheme().setTheme;
  const theme = useTheme().theme;
  const plan = effectiveUserPlan(user);

  /* raccourci clavier Ctrl+K / ⌘K */
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(!openRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  /* garde la valeur d'ouverture pour le handler (pas de re-render) */
  

  const go = useCallback(
    (view: Parameters<typeof navigate>[0], arg?: string) => {
      setOpen(false);
      navigate(view, arg);
    },
    [navigate, setOpen]
  );

  /* ---------- construction des actions ---------- */
  const actions = useMemo<Action[]>(() => {
    const list: Action[] = [];

    /* navigation — pages principales */
    list.push(
      {
        id: "nav-library",
        label: "Ma bibliothèque",
        hint: "Tous mes documents",
        group: "Navigation",
        icon: <Library className="size-4" />,
        keywords: "documents biblio liste",
        run: () => go("library"),
      },
      {
        id: "nav-upload",
        label: "Ajouter un document",
        hint: "Fichier, texte collé, URL, scan OCR",
        group: "Navigation",
        icon: <FileUp className="size-4" />,
        keywords: "importer pdf docx ajouter ocr url coller",
        run: () => go("upload"),
      },
      {
        id: "nav-marketplace",
        label: "Boutique d'ebooks",
        hint: "Catalogue public",
        group: "Navigation",
        icon: <Store className="size-4" />,
        keywords: "boutique acheter ebooks librairie",
        run: () => go("marketplace"),
      },
      {
        id: "nav-purchases",
        label: "Mes achats",
        hint: "Ebooks achetés, import pour écoute",
        group: "Navigation",
        icon: <ShoppingBag className="size-4" />,
        keywords: "achats payés ebooks importés",
        run: () => go("purchases"),
      },
      {
        id: "nav-pricing",
        label: "Offres et abonnement",
        hint: `${formatXAF(PLANS.premium.priceMonthlyXAF)}/mois`,
        group: "Navigation",
        icon: <Package className="size-4" />,
        keywords: "tarifs premium plan abonnement 1399",
        run: () => go("pricing"),
      },
      {
        id: "nav-settings",
        label: "Paramètres",
        hint: "Compte, préférences, données",
        group: "Navigation",
        icon: <Settings className="size-4" />,
        keywords: "réglages compte thème export",
        run: () => go("settings"),
      }
    );
    if (user?.isAdmin) {
      list.push({
        id: "nav-admin",
        label: "Espace administrateur",
        hint: "Clés TTS, ebooks, ventes, utilisateurs",
        group: "Navigation",
        icon: <Sparkles className="size-4" />,
        keywords: "admin clés api ventes utilisateurs",
        run: () => go("admin"),
      });
    }

    /* Voicestudio — sections profondes */
    list.push(
      {
        id: "vs-home",
        label: "Voicestudio",
        hint: "Accueil du studio de voix",
        group: "Voicestudio",
        icon: <Waves className="size-4" />,
        keywords: "voicestudio voix studio profils",
        run: () => go("voicestudio"),
      },
      {
        id: "vs-profiles",
        label: "Profils de voix",
        hint: "Créer / gérer mes profils",
        group: "Voicestudio",
        icon: <AudioLines className="size-4" />,
        keywords: "profils voix personnalisees creer",
        run: () => go("voicestudio", "tab:profiles"),
      },
      {
        id: "vs-blend",
        label: "Mélangeur de voix IA",
        hint: "Mélanger des voix Kokoro locales",
        group: "Voicestudio",
        icon: <FlaskConical className="size-4" />,
        keywords: "melangeur blend kokoro ia locale",
        run: () => go("voicestudio", "tab:blend"),
      },
      {
        id: "vs-clone",
        label: "Cloner ma voix",
        hint: "Analyse locale (gratuit) — ElevenLabs en option",
        group: "Voicestudio",
        icon: <Mic className="size-4" />,
        keywords: "clonage cloner ma voix enregistrement micro",
        run: () => go("voicestudio", "tab:clone"),
      },
      {
        id: "vs-dict",
        label: "Dictionnaire de prononciation",
        hint: "Corriger les noms propres",
        group: "Voicestudio",
        icon: <BookOpen className="size-4" />,
        keywords: "prononciation dictionnaire noms propres",
        run: () => go("voicestudio", "tab:dict"),
      }
    );

    /* actions rapides */
    list.push(
      {
        id: "act-continue",
        label: "Reprendre la lecture",
        hint: docs.find((d) => !d.progress?.completed)?.title ?? "Aucun document en cours",
        group: "Actions rapides",
        icon: <Play className="size-4" />,
        keywords: "lire ecouter reprendre lecture",
        run: () => {
          const next =
            docs.find((d) => !d.progress?.completed) ??
            docs.find((d) => d.progress && d.progress.percent > 0 && d.progress.percent < 100) ??
            docs[0];
          if (next) {
            setOpen(false);
            navigate("player", next.id);
          }
        },
      },
      {
        id: "act-sleep",
        label: "Minuterie de sommeil : 30 minutes",
        hint: "Arrête la lecture à la fin",
        group: "Actions rapides",
        icon: <Timer className="size-4" />,
        keywords: "sommeil minuterie sleep timer arreter",
        run: () => {
          setSleepTimer(30);
          setOpen(false);
        },
      },
      {
        id: "act-theme",
        label: theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre",
        group: "Actions rapides",
        icon: theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />,
        keywords: "theme sombre clair dark light",
        run: () => {
          setTheme(theme === "dark" ? "light" : "dark");
          setOpen(false);
        },
      }
    );
    if (plan === "free") {
      list.push({
        id: "act-premium",
        label: "Passer à Premium",
        hint: `${formatXAF(PLANS.premium.priceMonthlyXAF)}/mois — toutes les voix, Voicestudio complet`,
        group: "Actions rapides",
        icon: <Crown className="size-4" />,
        keywords: "premium abonnement 1399 fcfa",
        run: () => {
          setOpen(false);
          setUpgradeOpen(true);
        },
      });
    }

    /* documents de la bibliothèque */
    for (const d of docs.slice(0, 30)) {
      list.push({
        id: `doc-${d.id}`,
        label: d.title,
        hint: `Écouter — ${d.progress?.percent ?? 0} %`,
        group: "Documents",
        icon: <Headphones className="size-4" />,
        keywords: d.fileName,
        run: () => {
          setOpen(false);
          navigate("player", d.id);
        },
      });
    }

    /* profils de voix */
    for (const p of voiceProfiles) {
      list.push({
        id: `profile-${p.id}`,
        label: `Voix « ${p.name} »`,
        hint: `Appliquer — ${ENGINE_MAP[p.engine]?.short ?? p.engine} · ${p.lang.toUpperCase()}`,
        group: "Mes voix",
        icon: <Volume2 className="size-4" />,
        keywords: p.label,
        run: () => {
          setOpen(false);
          useApp.getState().setPrefs({
            voiceProfileId: p.id,
            engine: p.engine,
            lang: p.lang,
            rate: p.rate,
            pitch: p.pitch,
            volume: p.volume,
          });
          navigate("library");
        },
      });
    }

    return list;
  }, [docs, voiceProfiles, user, theme, plan, go, setOpen, navigate, setSleepTimer, setUpgradeOpen, setTheme]);

  const groups = useMemo(() => {
    const map = new Map<string, Action[]>();
    for (const a of actions) {
      if (!map.has(a.group)) map.set(a.group, []);
      map.get(a.group)!.push(a);
    }
    return Array.from(map.entries());
  }, [actions]);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command>
        <CommandInput placeholder="Rechercher : page, section, action, document, voix…" />
        <CommandList className="avy-scroll">
          <CommandEmpty>Aucun résultat. Essayez « bibliothèque », « cloner », « premium »…</CommandEmpty>
          {groups.map(([group, items], i) => (
            <div key={group}>
              {i > 0 && <CommandSeparator />}
              <CommandGroup heading={group}>
                {items.map((a) => (
                  <CommandItem
                    key={a.id}
                    value={`${a.label} ${a.hint ?? ""} ${a.keywords ?? ""}`}
                    onSelect={() => a.run()}
                  >
                    {a.icon}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{a.label}</span>
                      {a.hint && (
                        <span className="block truncate text-xs text-muted-foreground">{a.hint}</span>
                      )}
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </CommandItem>
                ))}
              </CommandGroup>
            </div>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
