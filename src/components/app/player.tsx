"use client";

// AVYLISTEN — Lecteur audio : texte surligné, panneau vocal complet,
// minuterie de sommeil, marque-pages, export MP3 (PRO) et raccourcis clavier.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useApp, effectiveUserPlan, type StoredDoc, type VoiceProfile } from "@/lib/store";
import { idbGetDoc } from "@/lib/idb";
import { ttsManager, exportDocAudio, type PlaybackOptions } from "@/lib/tts-manager";
import { isKokoroReady } from "@/lib/kokoro-tts";
import {
  ENGINE_MAP,
  PAID_API_ENGINES,
  ENGINES,
  LANGS,
  VOICE_STYLES,
  defaultPersonaFor,
  personasFor,
  sampleSentence,
  type EngineId,
} from "@/lib/tts-engines";
import { getLimits, proMinutesLeft, isPremiumEngine } from "@/lib/plans";
import { formatDuration } from "@/lib/text-processing";
import {
  ArrowLeft,
  BookmarkPlus,
  Bookmark,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Gauge,
  Keyboard,
  Languages,
  ListMusic,
  Loader2,
  Mic,
  MoonStar,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Trash2,
  Volume2,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/utils";

export function PlayerView() {
  const playerDocId = useApp((s) => s.playerDocId);
  const player = useApp((s) => s.player);
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const user = useApp((s) => s.user);
  const usage = useApp((s) => s.usage);
  const docs = useApp((s) => s.docs);
  const voiceProfiles = useApp((s) => s.voiceProfiles);
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const addBookmark = useApp((s) => s.addBookmark);
  const removeBookmark = useApp((s) => s.removeBookmark);
  const setSleepTimer = useApp((s) => s.setSleepTimer);
  const sleepTimerEnd = useApp((s) => s.sleepTimerEnd);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const { toast } = useToast();

  const [doc, setDoc] = useState<StoredDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [testing, setTesting] = useState(false);
  const [nowTick, setNowTick] = useState<number | null>(null);

  const readingRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLParagraphElement | null>(null);

  const plan = effectiveUserPlan(user);
  const paidEngines = useApp((s) => s.paidEngines);
  const limits = getLimits(plan);
  const proLeft = proMinutesLeft(usage, plan);
  const meta = docs.find((d) => d.id === playerDocId);

  const activeProfile: VoiceProfile | null = useMemo(
    () => voiceProfiles.find((p) => p.id === prefs.voiceProfileId) ?? null,
    [voiceProfiles, prefs.voiceProfileId]
  );

  /* ---- chargement du document ---- */
  useEffect(() => {
    let cancelled = false;
    if (!playerDocId) {
      navigate("library");
      return;
    }
    // le remontage du composant (clé = id du document) garantit l'état initial
    idbGetDoc(playerDocId)
      .then((d) => {
        if (cancelled) return;
        if (!d || !d.blocks?.length) {
          toast({
            variant: "destructive",
            title: "Document introuvable",
            description: "Ce document n'est plus disponible dans le stockage local.",
          });
          navigate("library");
          return;
        }
        setDoc(d);
        setLoading(false);
        ttsManager.load(
          { docId: d.id, blocks: d.blocks, title: d.title },
          playbackOptionsFromPrefs(prefs),
          d.progress?.blockIndex ?? 0
        );
        ttsManager.setupMediaSession(d.title);
      })
      .catch(() => {
        if (!cancelled) navigate("library");
      });
    return () => {
      cancelled = true;
    };
  }, [playerDocId]);

  /* ---- application des préférences au lecteur ---- */
  useEffect(() => {
    ttsManager.setOptions(playbackOptionsFromPrefs(prefs, activeProfile));
  }, [prefs, activeProfile]);

  /* ---- lecture enchaînée : document suivant à la fin ---- */
  useEffect(() => {
    const onEnded = () => {
      if (!prefs.continuous) return;
      const st = useApp.getState();
      const idx = st.docs.findIndex((d) => d.id === playerDocId);
      if (idx === -1) return;
      // prochain document non terminé, le plus récent d'abord
      const queue = st.docs.slice(0, idx).concat(st.docs.slice(idx + 1));
      const next =
        queue.find((d) => !d.progress?.completed && d.id !== playerDocId) ?? null;
      if (next) {
        toast({
          title: "Document suivant",
          description: `Lecture enchaînée : « ${next.title} ».`,
        });
        navigate("player", next.id);
      } else {
        toast({
          title: "Bibliothèque terminée 🎉",
          description: "Tous vos documents ont été lus. Ajoutez-en de nouveaux !",
        });
      }
    };
    ttsManager.onEnded(onEnded);
    return () => ttsManager.onEnded(null);
  }, [prefs.continuous, playerDocId, navigate, toast]);

  /* ---- auto-scroll vers le bloc actif ---- */
  useEffect(() => {
    if (!prefs.autoScroll || !activeRef.current) return;
    activeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [player.blockIndex, prefs.autoScroll]);

  /* ---- compte à rebours minuterie ---- */
  useEffect(() => {
    if (!sleepTimerEnd) return;
    const tick = () => setNowTick(Date.now());
    const t0 = setTimeout(tick, 50);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [sleepTimerEnd]);
  const sleepLeft =
    sleepTimerEnd && nowTick
      ? Math.max(0, Math.round((sleepTimerEnd - nowTick) / 1000))
      : null;

  /* ---- raccourcis clavier ---- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable) return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          ttsManager.toggle();
          break;
        case "ArrowRight":
          e.preventDefault();
          ttsManager.next();
          break;
        case "ArrowLeft":
          e.preventDefault();
          ttsManager.prev();
          break;
        case "ArrowUp":
          e.preventDefault();
          setPrefs({ rate: Math.min(limits.rateMax, prefs.rate + 0.25) });
          break;
        case "ArrowDown":
          e.preventDefault();
          setPrefs({ rate: Math.max(limits.rateMin, prefs.rate - 0.25) });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prefs.rate, limits.rateMax, limits.rateMin, setPrefs]);

  /* ---- arrêt à la sortie ---- */
  useEffect(() => {
    return () => {
      ttsManager.stop();
    };
  }, []);

  const options: PlaybackOptions = useMemo(
    () => playbackOptionsFromPrefs(prefs, activeProfile),
    [prefs, activeProfile]
  );

  const enginePersonas = personasFor(
    (prefs.engine === "auto" ? defaultPersonaFor("google", prefs.lang).engine : prefs.engine) as EngineId,
    prefs.lang
  );

  const testVoice = async () => {
    setTesting(true);
    const res = await ttsManager.testVoice(options, sampleSentence(prefs.lang));
    setTesting(false);
    if (!res.ok) {
      toast({ variant: "destructive", title: "Voix indisponible", description: res.error });
    } else if (res.engine) {
      toast({ title: `Aperçu lu par ${ENGINE_MAP[res.engine].short}` });
    }
  };

  const doExport = async () => {
    if (!doc) return;
    setExportProgress({ done: 0, total: Math.min(doc.blocks.length, 34) });
    const capped = doc.blocks.slice(0, 34); // ≈ 12 000 caractères max
    // moteur de l'export : profil actif, sinon moteur choisi (jamais « web » :
    // la voix du navigateur ne produit pas de fichier audio), sinon Edge
    const engine: EngineId =
      activeProfile?.engine ??
      (prefs.engine !== "auto" && prefs.engine !== "web" ? (prefs.engine as EngineId) : "edge");
    const blob = await exportDocAudio(capped, engine, options, (done, total) =>
      setExportProgress({ done, total })
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const ext = engine === "kokoro" || engine === "avyclone" ? "wav" : "mp3";
    a.download = `${doc.title.replace(/[^\w\sÀ-ÿ-]/g, "").slice(0, 60) || "avylisten"}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    setExportProgress(null);
    setExportOpen(false);
    toast({
      title: "Export audio terminé",
      description: `${capped.length} segments exportés avec le moteur ${ENGINE_MAP[engine].short} (extrait ${Math.min(100, Math.round((capped.length / doc.blocks.length) * 100))} %).`,
    });
  };

  if (loading || !doc) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  const current = player.blockIndex;
  const total = doc.blocks.length;
  const percent = doc.progress?.completed ? 100 : Math.min(100, Math.round((current / Math.max(1, total)) * 100));
  const remainingMin = Math.max(0, Math.round(doc.estMinutes * (1 - percent / 100)));
  const isPlaying = player.status === "playing" || player.status === "loading";
  const activeEngine = player.engineId ? ENGINE_MAP[player.engineId] : null;
  const enginePremium = activeEngine ? isPremiumEngine(activeEngine.id) : false;
  const bookmarks = doc.bookmarks ?? meta?.bookmarks ?? [];

  const VoicePanel = (
    <div className="space-y-5">
      {/* profils Voicestudio */}
      {voiceProfiles.length > 0 && (
        <div className="space-y-1.5">
          <Label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <Waves className="size-3.5" /> Mes profils (Voicestudio)
          </Label>
          <Select
            value={prefs.voiceProfileId ?? "none"}
            onValueChange={(v) => {
              const id = v === "none" ? null : v;
              setPrefs({ voiceProfileId: id });
              const p = voiceProfiles.find((x) => x.id === id);
              if (p) {
                // applique le profil : moteur + réglages enregistrés
                // (profils clonés : voix de base choisie par l'analyse +
                // décalage de hauteur en demi-tons pour retrouver la tessiture)
                setPrefs({
                  voiceProfileId: id,
                  engine: p.engine,
                  lang: p.lang,
                  rate: p.rate,
                  pitch: p.pitch,
                  volume: p.volume,
                });
                if (p.clonedFrom === "analysis") {
                  setPrefs({
                    voiceProfileId: id,
                    engine: "edge",
                    lang: p.lang,
                    personaByEngine: {
                      edge: personaIdForVoice("edge", p.lang, p.voice) ?? undefined,
                    },
                    rate: p.rate,
                    pitch: p.pitch,
                    volume: p.volume,
                  } as typeof prefs);
                }
                toast({
                  title: `Profil « ${p.name} » activé`,
                  description: `Moteur ${ENGINE_MAP[p.engine].short} · ${p.lang.toUpperCase()} · vitesse ×${p.rate.toFixed(2)}.`,
                });
              }
            }}
          >
            <SelectTrigger className="w-full" aria-label="Profil de voix Voicestudio">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Aucun profil (réglages manuels)</SelectItem>
              {voiceProfiles.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  <span className="flex items-center gap-1.5">
                    <span className={cn("size-2 rounded-full bg-gradient-to-br", p.color)} />
                    {p.name}
                    {p.clonedFrom ? " · clonée" : ""}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {activeProfile && (
            <p className="text-xs text-muted-foreground">
              {ENGINE_MAP[activeProfile.engine]?.short} · {activeProfile.label} —{" "}
              <button className="underline underline-offset-2" onClick={() => navigate("voicestudio")}>
                modifier dans le Voicestudio
              </button>
            </p>
          )}
        </div>
      )}
      {voiceProfiles.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-muted/30 p-3 text-xs leading-relaxed">
          <p className="font-medium">Créez votre voix signature</p>
          <p className="mt-0.5 text-muted-foreground">
            Le{" "}
            <button className="underline underline-offset-2" onClick={() => navigate("voicestudio")}>
              Voicestudio
            </button>{" "}
            permet de créer des profils de voix (voix clonée, mélange d&apos;IA), réutilisables sur
            tous vos documents et ebooks.
          </p>
        </div>
      )}

      {/* moteur */}
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Mic className="size-3.5" /> Moteur vocal
        </Label>
        <Select value={prefs.engine} onValueChange={(v) => setPrefs({ engine: v as typeof prefs.engine })}>
          <SelectTrigger className="w-full" aria-label="Moteur vocal">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Automatique — bascule intelligente</SelectItem>
            {ENGINES.filter(
              (e) =>
                (!PAID_API_ENGINES.includes(e.id) || paidEngines.includes(e.id)) &&
                (e.id !== "kokoro" || isKokoroReady())
            ).map((e) => (
              <SelectItem key={e.id} value={e.id} disabled={false}>
                <span className="flex items-center gap-2">
                  {e.short}
                  {e.badge === "PRO+" && (
                    <Badge className="bg-violet-500/90 px-1.5 py-0 text-[9px] font-bold text-white">PRO+</Badge>
                  )}
                  {e.badge === "PRO" && (
                    <Badge className="bg-amber-500/90 px-1.5 py-0 text-[9px] font-bold text-black">PRO</Badge>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {prefs.engine !== "auto" && isPremiumEngine(prefs.engine) && plan === "free" && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Voix PRO — {proLeft} min restantes ce mois (gratuit).{" "}
            <button className="underline underline-offset-2" onClick={() => setUpgradeOpen(true)}>
              Illimité avec Premium
            </button>
          </p>
        )}
      </div>

      {/* langue */}
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Languages className="size-3.5" /> Langue de lecture
        </Label>
        <Select value={prefs.lang} onValueChange={(v) => setPrefs({ lang: v })}>
          <SelectTrigger className="w-full" aria-label="Langue de lecture">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGS.map((l) => (
              <SelectItem key={l.code} value={l.code}>
                {l.label} — {l.nativeLabel}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* personnage */}
      {prefs.engine !== "auto" && (
        <div className="space-y-1.5">
          <Label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <Volume2 className="size-3.5" /> Personnage / voix
          </Label>
          <Select
            value={prefs.personaByEngine[prefs.engine as EngineId] ?? defaultPersonaFor(prefs.engine as EngineId, prefs.lang).id}
            onValueChange={(v) =>
              setPrefs({ personaByEngine: { ...prefs.personaByEngine, [prefs.engine as EngineId]: v } })
            }
          >
            <SelectTrigger className="w-full" aria-label="Personnage vocal">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {personasFor(prefs.engine as EngineId, prefs.lang).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{p.label}</span>
                    <span className="text-xs text-muted-foreground">{p.desc}</span>
                    {isPremiumEngine(p.engine) && (
                      <Badge className="bg-amber-500/90 px-1.5 py-0 text-[9px] font-bold text-black">PRO</Badge>
                    )}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* style */}
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Gauge className="size-3.5" /> Style de narration
        </Label>
        <Select value={prefs.style} onValueChange={(v) => applyStyle(v, setPrefs, prefs)}>
          <SelectTrigger className="w-full" aria-label="Style de narration">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VOICE_STYLES.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                <span className="flex flex-col">
                  <span className="font-medium">{s.label}</span>
                  <span className="text-xs text-muted-foreground">{s.desc}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* vitesse */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="rate" className="text-sm">Vitesse</Label>
          <span className="text-sm font-semibold tabular-nums text-primary">{prefs.rate.toFixed(2).replace(".", ",")}x</span>
        </div>
        <Slider
          id="rate"
          min={limits.rateMin}
          max={limits.rateMax}
          step={0.05}
          value={[prefs.rate]}
          onValueChange={([v]) => setPrefs({ rate: v })}
          aria-label="Vitesse de lecture"
        />
        {plan === "free" && (
          <p className="text-xs text-muted-foreground">
            Plage étendue 0,5x–2x avec{" "}
            <button className="underline underline-offset-2" onClick={() => setUpgradeOpen(true)}>
              Premium
            </button>
          </p>
        )}
      </div>

      {/* ton */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="pitch" className="text-sm">Ton de la voix</Label>
          <span className="text-sm font-semibold tabular-nums text-primary">{prefs.pitch.toFixed(2).replace(".", ",")}</span>
        </div>
        <Slider
          id="pitch"
          min={limits.pitchMin}
          max={limits.pitchMax}
          step={0.05}
          value={[prefs.pitch]}
          onValueChange={([v]) => setPrefs({ pitch: v })}
          aria-label="Ton de la voix"
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Grave</span>
          <span>Aigu</span>
        </div>
      </div>

      {/* volume */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="volume" className="text-sm">Volume</Label>
          <span className="text-sm font-semibold tabular-nums text-primary">{Math.round(prefs.volume * 100)} %</span>
        </div>
        <Slider
          id="volume"
          min={0}
          max={1}
          step={0.05}
          value={[prefs.volume]}
          onValueChange={([v]) => setPrefs({ volume: v })}
          aria-label="Volume"
        />
      </div>

      <div className="flex gap-2">
        <Button variant="outline" className="flex-1 gap-1.5" onClick={testVoice} disabled={testing}>
          {testing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
          Tester la voix
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Réinitialiser les réglages"
          onClick={() => setPrefs({ rate: 1, pitch: 1, volume: 1, style: "narration" })}
        >
          <RotateCcw className="size-4" />
        </Button>
      </div>

      {/* marque-pages */}
      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <Label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <BookMarked className="size-3.5" /> Marque-pages ({bookmarks.length}
            {limits.maxBookmarks ? `/${limits.maxBookmarks}` : ""})
          </Label>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            disabled={
              !!limits.maxBookmarks && bookmarks.length >= limits.maxBookmarks
            }
            onClick={() => {
              addBookmark(doc.id, current, `${doc.blocks[current]?.slice(0, 42) ?? "Position"}…`);
              toast({ title: "Marque-page ajouté", description: `Position ${current + 1} / ${total}` });
            }}
          >
            <BookmarkPlus className="size-3.5" /> Ajouter ici
          </Button>
        </div>
        {bookmarks.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Ajoutez un marque-page à la position actuelle pour y revenir plus tard.
          </p>
        ) : (
          <div className="max-h-40 space-y-1 overflow-y-auto avy-scroll pr-1">
            {bookmarks.map((b) => (
              <div
                key={b.blockIndex}
                className="group flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs"
              >
                <button
                  className="min-w-0 flex-1 truncate text-left hover:text-primary"
                  onClick={() => ttsManager.jumpTo(b.blockIndex)}
                  title={`Aller à la position ${b.blockIndex + 1}`}
                >
                  <Bookmark className="mr-1 inline size-3 text-primary" />
                  {b.label}
                </button>
                <button
                  className="opacity-60 hover:opacity-100"
                  onClick={() => removeBookmark(doc.id, b.blockIndex)}
                  aria-label="Supprimer ce marque-page"
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* lecture enchaînée */}
      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
        <div className="min-w-0">
          <Label htmlFor="continuous" className="flex items-center gap-1.5 text-sm">
            <ListMusic className="size-4 text-primary" /> Lecture enchaînée
          </Label>
          <p className="text-[11px] leading-tight text-muted-foreground">
            À la fin du document, lire automatiquement le suivant.
          </p>
        </div>
        <Switch
          id="continuous"
          checked={prefs.continuous}
          onCheckedChange={(v) => setPrefs({ continuous: v })}
        />
      </div>

      {/* raccourcis */}
      <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
        <p className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
          <Keyboard className="size-3.5" /> Raccourcis clavier
        </p>
        <p>Espace : lecture / pause · ← → : phrase précédente / suivante · ↑ ↓ : vitesse</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      {/* barre de titre du document */}
      <div className="border-b border-border/60 bg-muted/30">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Button variant="ghost" size="icon" onClick={goBack} aria-label="Retour" className="-ml-2 shrink-0">
            <ArrowLeft className="size-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold leading-tight">{doc.title}</h1>
            <p className="text-xs text-muted-foreground">
              {doc.blocks.length} segments · {doc.estMinutes} min · reste ~{remainingMin} min
            </p>
          </div>
          <div className="flex items-center gap-2">
            {activeEngine && (
              <Badge
                variant="outline"
                className={cn(
                  "hidden gap-1.5 sm:inline-flex",
                  enginePremium && "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                )}
              >
                <RefreshCw className={cn("size-3", isPlaying && "animate-spin")} />
                {activeEngine.name}
                {enginePremium && " · PRO"}
              </Badge>
            )}
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              aria-label="Exporter en MP3 (Premium)"
              onClick={() => (plan === "premium" ? setExportOpen(true) : setUpgradeOpen(true))}
            >
              <Download className="size-4" />
              <span className="hidden sm:inline">MP3</span>
              {plan !== "premium" && (
                <Badge className="bg-amber-500/90 px-1 py-0 text-[9px] font-bold text-black">PRO</Badge>
              )}
            </Button>
            {/* panneau vocal mobile */}
            <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
              <SheetTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1.5 lg:hidden">
                  <Settings2 className="size-4" />
                  <span className="hidden sm:inline">Voix</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="avy-scroll w-[320px] overflow-y-auto sm:w-[360px]">
                <SheetHeader className="text-left">
                  <SheetTitle>Réglages vocaux</SheetTitle>
                </SheetHeader>
                <div className="px-4 pb-8">{VoicePanel}</div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        {player.fallbackNote && (
          <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-center text-xs text-amber-700 dark:text-amber-400">
            {player.fallbackNote}
          </div>
        )}
        {player.status === "error" && (
          <div className="border-t border-destructive/30 bg-destructive/10 px-4 py-1.5 text-center text-xs text-destructive">
            {player.message}
          </div>
        )}
      </div>

      {/* corps : texte + panneau */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_320px]">
        <div
          ref={readingRef}
          className="avy-scroll avy-reading-pane max-h-[calc(100vh-16rem)] overflow-y-auto rounded-2xl border border-border bg-card p-5 sm:p-7"
          style={{ fontSize: `${prefs.fontSize}px` }}
        >
          {doc.blocks.map((block, i) => (
            <p
              key={i}
              ref={i === current ? activeRef : undefined}
              onClick={() => ttsManager.jumpTo(i)}
              className={cn(
                "mb-4 cursor-pointer rounded-lg p-1.5 transition-colors",
                i === current
                  ? "avy-block-active bg-primary/15 font-medium text-foreground"
                  : i < current
                    ? "text-muted-foreground/70 hover:bg-muted/60"
                    : "text-foreground/90 hover:bg-muted/60"
              )}
              title={`Aller à la position ${i + 1}`}
            >
              {block}
            </p>
          ))}
          <p className="mt-8 text-center text-xs text-muted-foreground">
            — Fin du document —
          </p>
        </div>

        <aside className="hidden lg:block">
          <Card className="sticky top-20">
            <CardContent className="avy-scroll max-h-[calc(100vh-12rem)] overflow-y-auto p-5">
              {VoicePanel}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* barre de lecture */}
      <div className="sticky bottom-0 z-30 border-t border-border bg-background/90 backdrop-blur-lg">
        <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
          <div className="mb-2 flex items-center gap-3">
            <Progress value={percent} className="h-1.5 flex-1" aria-label={`Progression ${percent}%`} />
            <span className="text-xs tabular-nums text-muted-foreground">
              {current + 1} / {total} · {percent} %
            </span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => ttsManager.prev()} aria-label="Segment précédent">
                <ChevronLeft className="size-5" />
              </Button>
              <Button
                size="icon"
                className="relative size-12 rounded-full shadow-lg"
                onClick={() => ttsManager.toggle()}
                aria-label={isPlaying ? "Pause" : "Lecture"}
              >
                {player.status === "loading" ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="size-5" />
                ) : (
                  <Play className="ml-0.5 size-5" />
                )}
                {isPlaying && (
                  <span className="avy-pulse-ring absolute inset-0 rounded-full border-2 border-primary" />
                )}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => ttsManager.next()} aria-label="Segment suivant">
                <ChevronRight className="size-5" />
              </Button>
            </div>

            <div className="ml-1 flex flex-wrap items-center gap-1.5 sm:ml-3">
              {[0.75, 1, 1.25, 1.5].map((r) => (
                <button
                  key={r}
                  onClick={() => setPrefs({ rate: r })}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs font-medium tabular-nums transition-colors",
                    Math.abs(prefs.rate - r) < 0.01
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/70"
                  )}
                  aria-label={`Vitesse ${r}x`}
                >
                  {String(r).replace(".", ",")}x
                </button>
              ))}
              <span className="hidden text-xs text-muted-foreground md:inline">· ↑ ↓ pour ajuster</span>
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              {sleepLeft !== null && (
                <Badge variant="outline" className="gap-1 tabular-nums">
                  <MoonStar className="size-3" /> {formatDuration(sleepLeft)}
                </Badge>
              )}
              <Select
                value={sleepTimerEnd ? "on" : "off"}
                onValueChange={(v) => {
                  const minutes = v === "off" ? null : parseInt(v, 10);
                  setSleepTimer(minutes);
                  if (minutes) {
                    toast({
                      title: `Minuterie programmée (${minutes} min)`,
                      description: "La lecture s'arrêtera automatiquement.",
                    });
                  }
                }}
              >
                <SelectTrigger className="h-9 w-[132px] text-xs" aria-label="Minuterie de sommeil">
                  <MoonStar className="size-4 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">Minuterie off</SelectItem>
                  <SelectItem value="5">5 minutes</SelectItem>
                  <SelectItem value="10">10 minutes</SelectItem>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                </SelectContent>
              </Select>
              {plan === "free" && (
                <button
                  onClick={() => setUpgradeOpen(true)}
                  className="hidden items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-400 sm:flex"
                >
                  <Crown className="size-3.5" /> Premium
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* modale export MP3 */}
      <Dialog open={exportOpen} onOpenChange={(o) => { if (!exportProgress) setExportOpen(o); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="size-5 text-primary" /> Export audio MP3
            </DialogTitle>
            <DialogDescription>
              Génération d&apos;un extrait MP3 des 34 premiers segments (~12 000 caractères) avec
              le moteur Google TTS. Le fichier sera téléchargé sur votre appareil.
            </DialogDescription>
          </DialogHeader>
          {exportProgress ? (
            <div className="space-y-2">
              <Progress value={(exportProgress.done / exportProgress.total) * 100} />
              <p className="text-center text-sm text-muted-foreground">
                Segment {exportProgress.done} / {exportProgress.total}…
              </p>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setExportOpen(false)}>
                Annuler
              </Button>
              <Button onClick={doExport} className="gap-1.5">
                <Download className="size-4" /> Exporter l&apos;extrait
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------- helpers ---------- */

/** Retrouve l'id de persona Edge/Kokoro à partir du nom de voix (profils clonés). */
function personaIdForVoice(engine: string, lang: string, voiceName: string): string | null {
  const list = personasFor(engine as EngineId, lang);
  return list.find((p) => p.voice === voiceName)?.id ?? null;
}

function playbackOptionsFromPrefs(
  prefs: {
    engine: string;
    lang: string;
    personaByEngine: Record<string, string | undefined>;
    rate: number;
    pitch: number;
    volume: number;
  },
  activeProfile?: VoiceProfile | null
): PlaybackOptions {
  const engine = prefs.engine === "auto" ? "auto" : (prefs.engine as EngineId);
  return {
    engine,
    lang: prefs.lang,
    personaId:
      engine !== "auto" ? prefs.personaByEngine[engine] ?? null : null,
    voiceProfile: activeProfile ?? null,
    rate: activeProfile?.rate ?? prefs.rate,
    pitch: activeProfile?.pitch ?? prefs.pitch,
    volume: activeProfile?.volume ?? prefs.volume,
  };
}

function applyStyle(
  styleId: string,
  setPrefs: (patch: { style?: string; rate?: number; pitch?: number }) => void,
  prefs: { rate: number; pitch: number; volume: number; style: string }
) {
  const style = VOICE_STYLES.find((s) => s.id === styleId);
  if (style) {
    setPrefs({ style: style.id, rate: style.rate, pitch: style.pitch });
  } else {
    setPrefs({ style: styleId });
  }
}
