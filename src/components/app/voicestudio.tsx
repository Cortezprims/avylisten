"use client";

// AVYLISTEN — Voicestudio : création et gestion de voix personnalisées.
//  - Profils de voix : moteur + voix + vitesse/pitch/volume, aperçu instantané
//    (gratuit : 1 profil ; premium : illimité).
//  - Studio IA locale : mélangeur de voix Kokoro exécuté dans le navigateur
//    (premium ; premier chargement ~92 Mo).
//  - Cloner ma voix : upload d'un enregistrement → ElevenLabs (via la clé
//    administrateur ; premium).
//  - Dictionnaire de prononciation : substitutions appliquées avant chaque
//    synthèse (gratuit : 5 entrées ; premium : 300).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp, effectiveUserPlan, type VoiceProfile } from "@/lib/store";
import { getLimits } from "@/lib/plans";
import {
  ENGINES,
  ENGINE_MAP,
  LANGS,
  PAID_API_ENGINES,
  personasFor,
  sampleSentence,
  type EngineId,
  type PersonaDef,
} from "@/lib/tts-engines";
import { ttsManager, loadLocalVoiceEngine } from "@/lib/tts-manager";
import type { VoiceAnalysisSummary, DerivedVoice, VoiceAnalysis } from "@/lib/voice-analysis";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { isKokoroReady } from "@/lib/kokoro-tts";
import { fbIdToken } from "@/lib/firebase";
import { idbPutVoiceRef } from "@/lib/idb";
import {
  prepareReferenceBlob,
  readingTextsFor,
  REF_MAX_SECONDS,
  type ReferenceQuality,
} from "@/lib/voice-reference";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { v4 as uuidv4 } from "uuid";
import {
  AudioLines,
  BookOpenText,
  CheckCircle2,
  Copy,
  Cpu,
  FlaskConical,
  Gauge,
  Info,
  Loader2,
  Mic,
  Music2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  Waves,
} from "lucide-react";

const VOICE_COLORS = [
  "from-rose-500 to-orange-400",
  "from-violet-500 to-fuchsia-400",
  "from-sky-500 to-cyan-400",
  "from-emerald-500 to-lime-400",
  "from-amber-500 to-yellow-400",
  "from-indigo-500 to-blue-400",
];

function randomColor(): string {
  return VOICE_COLORS[Math.floor(Math.random() * VOICE_COLORS.length)];
}

/* ------------------------------------------------------------------ */
/* Composant principal                                                 */
/* ------------------------------------------------------------------ */

export function VoicestudioView() {
  // onglet profond : « voicestudio » + tab:profiles|blend|clone|dict
  // (palette de commandes, liens du lecteur, barre mobile)
  const deepTab = useApp((s) => s.navStack[s.navStack.length - 1]?.docId);
  const initialTab =
    typeof deepTab === "string" && deepTab.startsWith("tab:")
      ? deepTab.slice(4)
      : null;
  const [tab, setTab] = useState(
    initialTab && ["profiles", "blend", "clone", "dict"].includes(initialTab)
      ? initialTab
      : "profiles"
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <Waves className="size-7 text-primary" /> Voicestudio
        </h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">
          Créez des voix sur mesure : profils personnalisés, mélange d&apos;IA locales,
          clonage de votre propre voix et dictionnaire de prononciation. Vos voix sont
          utilisables partout dans AVYLISTEN : lecture de documents, ebooks payés et export audio.
        </p>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="gap-6">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4">
          <TabsTrigger value="profiles" className="gap-1.5 py-2">
            <AudioLines className="size-4" />
            <span className="hidden sm:inline">Profils de voix</span>
            <span className="sm:hidden">Profils</span>
          </TabsTrigger>
          <TabsTrigger value="blend" className="gap-1.5 py-2">
            <FlaskConical className="size-4" />
            <span className="hidden sm:inline">Studio IA locale</span>
            <span className="sm:hidden">Mélangeur</span>
          </TabsTrigger>
          <TabsTrigger value="clone" className="gap-1.5 py-2">
            <Mic className="size-4" />
            <span className="hidden sm:inline">Cloner ma voix</span>
            <span className="sm:hidden">Clonage</span>
          </TabsTrigger>
          <TabsTrigger value="dict" className="gap-1.5 py-2">
            <BookOpenText className="size-4" />
            <span className="hidden sm:inline">Prononciation</span>
            <span className="sm:hidden">Dict.</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profiles">
          <ProfilesTab onGoBlend={() => setTab("blend")} onGoClone={() => setTab("clone")} />
        </TabsContent>
        <TabsContent value="blend">
          <BlendTab />
        </TabsContent>
        <TabsContent value="clone">
          <CloneTab />
        </TabsContent>
        <TabsContent value="dict">
          <DictTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Onglet 1 — Profils de voix (gratuit : 1 ; premium : illimité)        */
/* ------------------------------------------------------------------ */

function ProfilesTab({
  onGoBlend,
  onGoClone,
}: {
  onGoBlend: () => void;
  onGoClone: () => void;
}) {
  const user = useApp((s) => s.user);
  const voiceProfiles = useApp((s) => s.voiceProfiles);
  const upsertVoiceProfile = useApp((s) => s.upsertVoiceProfile);
  const deleteVoiceProfile = useApp((s) => s.deleteVoiceProfile);
  const paidEngines = useApp((s) => s.paidEngines);
  const prefs = useApp((s) => s.prefs);
  const { toast } = useToast();

  const plan = effectiveUserPlan(user);
  const limits = getLimits(plan);
  const atLimit = limits.maxVoiceProfiles !== null && voiceProfiles.length >= limits.maxVoiceProfiles;

  /* formulaire */
  const [editing, setEditing] = useState<VoiceProfile | null>(null);
  const [name, setName] = useState("");
  const [engine, setEngine] = useState<EngineId>("edge");
  const [lang, setLang] = useState(prefs.lang ?? "fr");
  const [voiceId, setVoiceId] = useState("");
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [volume, setVolume] = useState(1);
  const [testing, setTesting] = useState(false);
  const [openHowTo, setOpenHowTo] = useState(false);

  const enginesAvailable = useMemo(
    () =>
      ENGINES.filter((e) => {
        if (PAID_API_ENGINES.includes(e.id)) return paidEngines.includes(e.id);
        if (e.id === "kokoro") return isKokoroReady();
        return true;
      }),
    [paidEngines]
  );

  const personas: PersonaDef[] = useMemo(() => personasFor(engine, lang), [engine, lang]);

  useEffect(() => {
    if (!personas.find((p) => p.voice === voiceId) && !editing) {
      setVoiceId(personas[0]?.voice ?? "");
    }
  }, [personas, voiceId, editing]);

  const canSave = name.trim().length >= 2 && !!voiceId && !!ENGINE_MAP[engine];

  const resetForm = () => {
    setEditing(null);
    setName("");
    setVoiceId(personas[0]?.voice ?? "");
    setRate(1);
    setPitch(1);
    setVolume(1);
  };

  const save = () => {
    if (!canSave) return;
    if (!editing && atLimit) {
      toast({
        title: "Limite atteinte",
        description: `Votre plan ${limits.label} autorise ${limits.maxVoiceProfiles} profil${limits.maxVoiceProfiles === 1 ? "" : "s"}. Passez à Premium (1 399 FCFA/mois) pour des profils illimités.`,
        variant: "destructive",
      });
      return;
    }
    const persona = personas.find((p) => p.voice === voiceId);
    const profile: VoiceProfile = {
      id: editing?.id ?? uuidv4(),
      name: name.trim(),
      engine,
      lang,
      voice: voiceId,
      label: persona?.label ?? voiceId,
      rate,
      pitch,
      volume,
      style: "",
      color: editing?.color ?? randomColor(),
      createdAt: editing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      clonedFrom: editing?.clonedFrom,
      providerVoiceId: editing?.providerVoiceId,
    };
    upsertVoiceProfile(profile);
    toast({
      title: editing ? "Profil mis à jour" : "Profil créé",
      description: `« ${profile.name} » est disponible dans le lecteur (moteur ${ENGINE_MAP[engine].short}).`,
    });
    resetForm();
  };

  const preview = async () => {
    if (!voiceId) return;
    setTesting(true);
    try {
      const res = await ttsManager.testVoice(
        {
          engine,
          lang,
          personaId: null,
          voiceProfile: {
            id: "preview",
            name: name || "Aperçu",
            engine,
            lang,
            voice: voiceId,
            label: "",
            rate,
            pitch,
            volume,
            style: "",
            color: "",
            createdAt: 0,
            updatedAt: 0,
          },
          rate,
          pitch,
          volume,
        },
        sampleSentence(lang)
      );
      if (!res.ok) throw new Error(res.error);
    } catch (e) {
      toast({
        title: "Aperçu impossible",
        description: e instanceof Error ? e.message : "Réessayez.",
        variant: "destructive",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      {/* éditeur */}
      <Card className="border-border/80">
        <CardContent className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              {editing ? <Waves className="size-5 text-primary" /> : <Plus className="size-5 text-primary" />}
              {editing ? `Modifier « ${editing.name} »` : "Nouveau profil de voix"}
            </h2>
            <Badge variant={plan === "premium" ? "default" : "secondary"} className="gap-1">
              {plan === "premium" ? <Sparkles className="size-3" /> : null}
              {plan === "premium" ? "Illimité" : `${voiceProfiles.length}/${limits.maxVoiceProfiles}`}
            </Badge>
          </div>

          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="vs-name">Nom du profil</Label>
                <Input
                  id="vs-name"
                  placeholder="Ex : Ma voix de révision"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Langue</Label>
                <Select value={lang} onValueChange={setLang}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LANGS.map((l) => (
                      <SelectItem key={l.code} value={l.code}>
                        {l.label} — {l.nativeLabel}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Moteur vocal</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {enginesAvailable.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => setEngine(e.id)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      engine === e.id
                        ? "border-primary bg-primary/10"
                        : "hover:bg-muted/60"
                    }`}
                  >
                    <span className="block text-sm font-medium">{e.short}</span>
                    <span className="block text-[11px] leading-tight text-muted-foreground">
                      {e.badge}
                      {PAID_API_ENGINES.includes(e.id) && !paidEngines.includes(e.id) ? " (clé requise)" : ""}
                      {e.id === "kokoro" && !isKokoroReady() ? " (à charger)" : ""}
                    </span>
                  </button>
                ))}
              </div>
              {PAID_API_ENGINES.includes(engine) && !paidEngines.includes(engine) && (
                <p className="text-xs text-muted-foreground">
                  Ce moteur nécessite une clé API configurée par l&apos;administrateur.
                </p>
              )}
            </div>

            {personas.length > 0 && (
              <div className="space-y-1.5">
                <Label>Voix de base</Label>
                <Select value={voiceId} onValueChange={setVoiceId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {personas.map((p) => (
                      <SelectItem key={p.voice} value={p.voice}>
                        {p.label} — {p.desc}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-1.5"><Gauge className="size-4" /> Vitesse</span>
                  <span className="tabular-nums text-muted-foreground">×{rate.toFixed(2)}</span>
                </div>
                <Slider
                  value={[rate]}
                  min={0.5}
                  max={2}
                  step={0.05}
                  onValueChange={([v]) => setRate(v)}
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-1.5"><Music2 className="size-4" /> Tonalité</span>
                  <span className="tabular-nums text-muted-foreground">×{pitch.toFixed(2)}</span>
                </div>
                <Slider
                  value={[pitch]}
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  onValueChange={([v]) => setPitch(v)}
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-1.5"><Volume2 className="size-4" /> Volume</span>
                  <span className="tabular-nums text-muted-foreground">{Math.round(volume * 100)}%</span>
                </div>
                <Slider
                  value={[volume]}
                  min={0.1}
                  max={1}
                  step={0.05}
                  onValueChange={([v]) => setVolume(v)}
                />
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Astuce : une vitesse entre ×0,9 et ×1,1 et une tonalité légèrement en dessous de 1
                donnent le rendu le plus naturel sur les voix Edge et IA locale.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={save} disabled={!canSave} className="gap-1.5">
                <CheckCircle2 className="size-4" />
                {editing ? "Enregistrer" : "Créer le profil"}
              </Button>
              <Button variant="outline" onClick={preview} disabled={testing || !voiceId} className="gap-1.5">
                {testing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                Aperçu
              </Button>
              {editing && (
                <Button variant="ghost" onClick={resetForm}>
                  Annuler
                </Button>
              )}
              <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setOpenHowTo(true)}>
                <Info className="size-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* liste des profils */}
      <div className="space-y-3">
        {voiceProfiles.length === 0 && (
          <Card className="border-dashed">
            <CardContent className="p-6 text-center">
              <AudioLines className="mx-auto size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium">Aucun profil pour l&apos;instant</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Créez votre premier profil à droite : choisissez un moteur, une voix, réglez
                la vitesse, écoutez l&apos;aperçu, puis « Créer le profil ». Il apparaîtra dans
                le lecteur, dans tous vos documents et ebooks.
              </p>
            </CardContent>
          </Card>
        )}
        {voiceProfiles.map((p) => (
          <Card key={p.id} className="border-border/80">
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${p.color} text-white`}>
                <AudioLines className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {ENGINE_MAP[p.engine]?.short} · {p.label} · {p.lang.toUpperCase()} · ×{p.rate.toFixed(2)}
                  {p.clonedFrom ? " · clonée" : ""}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setEditing(p);
                    setName(p.name);
                    setEngine(p.engine);
                    setLang(p.lang);
                    setVoiceId(p.voice);
                    setRate(p.rate);
                    setPitch(p.pitch);
                    setVolume(p.volume);
                  }}
                  aria-label="Modifier"
                >
                  <Waves className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteVoiceProfile(p.id)}
                  aria-label="Supprimer"
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs leading-relaxed">
          <p className="font-medium text-primary">Envie d&apos;aller plus loin ?</p>
          <div className="mt-2 flex flex-col gap-1.5">
            <button className="text-left underline-offset-2 hover:underline" onClick={onGoBlend}>
              Mélanger deux voix IA locales (créer un timbre inédit)
            </button>
            <button className="text-left underline-offset-2 hover:underline" onClick={onGoClone}>
              Cloner votre propre voix à partir d&apos;un enregistrement
            </button>
          </div>
        </div>
      </div>

      <Dialog open={openHowTo} onOpenChange={setOpenHowTo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Comment utiliser vos profils</DialogTitle>
            <DialogDescription>
              Ouvrez n&apos;importe quel document (ou ebook payé importé) dans le lecteur.
              Dans le panneau « Voix », vos profils apparaissent en tête de la liste des voix.
              Sélectionnez-en un : la vitesse, la tonalité et le volume enregistrés s&apos;appliquent
              automatiquement. Les profils fonctionnent avec la lecture enchaînée et l&apos;export audio
              (Premium).
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Onglet 2 — Studio IA locale (mélangeur Kokoro, premium)              */
/* ------------------------------------------------------------------ */

interface BlendVoice {
  name: string;
  weight: number; // 0..100
}

function BlendTab() {
  const user = useApp((s) => s.user);
  const upsertVoiceProfile = useApp((s) => s.upsertVoiceProfile);
  const prefs = useApp((s) => s.prefs);
  const { toast } = useToast();
  const plan = effectiveUserPlan(user);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressStage, setProgressStage] = useState("");
  const [ready, setReady] = useState(false);
  const [voices, setVoices] = useState<BlendVoice[]>([]);
  const [blendName, setBlendName] = useState("");
  const [lang, setLang] = useState(prefs.lang ?? "fr");
  const [testing, setTesting] = useState(false);

  // voix Kokoro disponibles pour la langue (via catalogue personas)
  const available: PersonaDef[] = useMemo(() => personasFor("kokoro", lang), [lang]);

  useEffect(() => {
    setReady(isKokoroReady());
  }, []);

  useEffect(() => {
    // deux voix par défaut
    setVoices(
      available.slice(0, 2).map((p, i) => ({ name: p.voice, weight: i === 0 ? 60 : 40 }))
    );
  }, [available]);

  const totalWeight = voices.reduce((s, v) => s + v.weight, 0);

  const loadEngine = async () => {
    setLoading(true);
    setProgress(0);
    try {
      await loadLocalVoiceEngine((info) => {
        setProgressStage(
          info.stage === "import"
            ? "Chargement de la librairie IA…"
            : info.stage === "phonemizer"
              ? "Chargement du phonétiseur…"
              : info.stage === "model"
                ? `Téléchargement du modèle (${Math.round((info.progress ?? 0) * 100)} %)…`
                : info.stage === "ready"
                  ? "Prêt !"
                  : ""
        );
        if (typeof info.progress === "number") setProgress(info.progress);
      });
      setReady(true);
      toast({
        title: "Moteur IA local prêt",
        description: "Il est maintenant utilisable partout, même hors-ligne (le navigateur le garde en cache).",
      });
    } catch (e) {
      toast({
        title: "Chargement impossible",
        description: e instanceof Error ? e.message : "Vérifiez votre connexion et réessayez.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const addVoice = () => {
    const used = new Set(voices.map((v) => v.name));
    const next = available.find((p) => !used.has(p.voice));
    if (!next) return;
    setVoices([...voices, { name: next.voice, weight: Math.round(100 / (voices.length + 1)) }]);
  };

  const blendId = (): string => {
    // « v1+w2*0.4 » — somme des poids normalisée à 1
    return voices
      .map((v) => `${v.name}*${((v.weight / (totalWeight || 1)).toFixed(3))}`)
      .join("+");
  };

  const preview = async () => {
    if (!ready || !voices.length) return;
    setTesting(true);
    try {
      const { kokoroSynthesize } = await import("@/lib/kokoro-tts");
      const blob = await kokoroSynthesize(sampleSentence(lang), {
        voice: blendId(),
        speed: 1,
        lang,
      });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (e) {
      toast({
        title: "Aperçu impossible",
        description: e instanceof Error ? e.message : "Réessayez.",
        variant: "destructive",
      });
    } finally {
      setTesting(false);
    }
  };

  const saveBlend = () => {
    if (!blendName.trim() || !voices.length) return;
    upsertVoiceProfile({
      id: uuidv4(),
      name: blendName.trim(),
      engine: "kokoro",
      lang,
      voice: blendId(),
      label: voices.map((v) => v.name).join(" + "),
      rate: 1,
      pitch: 1,
      volume: 1,
      style: "",
      color: randomColor(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    toast({
      title: "Mélange enregistré",
      description: `« ${blendName.trim()} » est disponible dans le lecteur (moteur Voix IA locale).`,
    });
    setBlendName("");
  };

  if (plan !== "premium") {
    return (
      <Card className="border-border/80">
        <CardContent className="p-8 text-center">
          <Cpu className="mx-auto size-10 text-primary/70" />
          <h2 className="mt-4 text-lg font-semibold">Studio IA locale — Premium</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            Le mélangeur de voix exécute le modèle open source Kokoro-82M <em>dans votre
            navigateur</em> : aucune donnée n&apos;est envoyée, et la synthèse fonctionne
            hors-ligne. Cette fonctionnalité est incluse dans le plan Premium (1 399 FCFA/mois).
          </p>
          <Button className="mt-4" onClick={() => useApp.getState().setUpgradeOpen(true)}>
            Passer à Premium
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {!ready && (
        <Card className="border-border/80">
          <CardContent className="p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Cpu className="size-5 text-primary" /> Charger le moteur IA local
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Téléchargement unique d&apos;environ 92 Mo (modèle Kokoro-82M quantifié,
              Apache-2.0). Votre navigateur le met en cache : ensuite, la synthèse est
              instantanée et fonctionne hors-ligne. Aucune donnée ne quitte votre appareil.
            </p>
            {loading ? (
              <div className="mt-4 space-y-2">
                <Progress value={progress * 100} />
                <p className="text-xs text-muted-foreground">{progressStage}</p>
              </div>
            ) : (
              <Button className="mt-4 gap-1.5" onClick={loadEngine}>
                <Download className="size-4" /> Télécharger le moteur
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {ready && (
        <Card className="border-border/80">
          <CardContent className="p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <FlaskConical className="size-5 text-primary" /> Mélangeur de voix
              </h2>
              <Badge variant="default" className="gap-1">
                <Cpu className="size-3" /> IA locale prête
              </Badge>
            </div>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Langue</Label>
                  <Select
                    value={lang}
                    onValueChange={(v) => setLang(v)}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LANGS.filter((l) => personasFor("kokoro", l.code).length > 0).map((l) => (
                        <SelectItem key={l.code} value={l.code}>
                          {l.label} — {l.nativeLabel}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="blend-name">Nom du mélange</Label>
                  <Input
                    id="blend-name"
                    placeholder="Ex : Voix douce révision"
                    value={blendName}
                    onChange={(e) => setBlendName(e.target.value)}
                    maxLength={40}
                  />
                </div>
              </div>

              <div className="space-y-3">
                {voices.map((v, i) => (
                  <div key={v.name} className="rounded-xl border bg-muted/30 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <Select
                        value={v.name}
                        onValueChange={(name) =>
                          setVoices(voices.map((x, j) => (j === i ? { ...x, name } : x)))
                        }
                      >
                        <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {available.map((p) => (
                            <SelectItem key={p.voice} value={p.voice}>
                              {p.label} — {p.desc}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="w-20 text-right text-sm tabular-nums">
                        {Math.round((v.weight / (totalWeight || 1)) * 100)} %
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        aria-label="Retirer"
                        onClick={() => setVoices(voices.filter((_, j) => j !== i))}
                        disabled={voices.length <= 2}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    <Slider
                      className="mt-3"
                      value={[v.weight]}
                      min={0}
                      max={100}
                      step={1}
                      onValueChange={([w]) =>
                        setVoices(voices.map((x, j) => (j === i ? { ...x, weight: w } : x)))
                      }
                    />
                  </div>
                ))}
                <div className="flex gap-2">
                  <Button variant="outline" onClick={addVoice} disabled={voices.length >= 3} className="gap-1.5">
                    <Plus className="size-4" /> Ajouter une voix
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={preview} disabled={testing || !voices.length} className="gap-1.5">
                  {testing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                  Écouter le mélange
                </Button>
                <Button
                  variant="outline"
                  onClick={saveBlend}
                  disabled={!blendName.trim() || !voices.length}
                  className="gap-1.5"
                >
                  <CheckCircle2 className="size-4" /> Enregistrer comme profil
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Onglet 3 — Cloner ma voix (analyse locale native ; ElevenLabs en     */
/* option premium pour un rendu studio)                                */
/* ------------------------------------------------------------------ */

function CloneTab() {
  const user = useApp((s) => s.user);
  const upsertVoiceProfile = useApp((s) => s.upsertVoiceProfile);
  const paidEngines = useApp((s) => s.paidEngines);
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const { toast } = useToast();
  const plan = effectiveUserPlan(user);

  const [elevenStatus, setElevenStatus] = useState<"checking" | "available" | "unavailable">("checking");
  const [recording, setRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [name, setName] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [analysis, setAnalysis] = useState<null | {
    summary: VoiceAnalysisSummary;
    derived: DerivedVoice;
    raw: VoiceAnalysis;
  }>(null);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* ---- clonage IA réel (AvyClone) + enregistrement guidé ---- */
  const [prepared, setPrepared] = useState<null | { wav: Blob; quality: ReferenceQuality }>(null);
  const [preparing, setPreparing] = useState(false);
  const [readIdx, setReadIdx] = useState(0);
  const [readExactly, setReadExactly] = useState(true);
  const [avyStatus, setAvyStatus] = useState<"checking" | "ready" | "asleep" | "unconfigured">("checking");
  const [cloning, setCloning] = useState(false);
  const [avyPreviewing, setAvyPreviewing] = useState(false);
  const voiceProfilesHaveAvy = useApp((st) => st.voiceProfiles.some((p) => p.engine === "avyclone"));
  const readingTexts = useMemo(() => readingTextsFor(prefs.lang ?? "fr"), [prefs.lang]);
  const readingText = readingTexts[readIdx % readingTexts.length];

  /* état du serveur de clonage (cet appel le réveille s'il dort) */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = (await fbIdToken()) ?? "";
        const res = await fetch("/api/voicestudio/clone-free", {
          headers: token ? { "x-avy-idtoken": token } : {},
        });
        if (!res.ok) throw new Error("status");
        const d = (await res.json()) as { configured?: boolean; ready?: boolean; reachable?: boolean };
        if (cancelled) return;
        setAvyStatus(!d.configured ? "unconfigured" : d.ready ? "ready" : "asleep");
      } catch {
        if (!cancelled) setAvyStatus("unconfigured");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* disponibilité ElevenLabs (option) */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = (await fbIdToken()) ?? "";
        const res = await fetch("/api/voicestudio/clone", {
          headers: token ? { "x-avy-idtoken": token } : {},
        });
        if (res.status === 401 || res.status === 403) {
          if (!cancelled) setElevenStatus("unavailable");
          return;
        }
        const data = (await res.json()) as { available?: boolean };
        if (!cancelled) setElevenStatus(data.available ? "available" : "unavailable");
      } catch {
        if (!cancelled) setElevenStatus("unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [recordedUrl]);

  /* ---------- enregistrement ---------- */
  const startRecording = async () => {
    setAnalysis(null);
    try {
      // réduction de bruit et annulation d'écho du navigateur ; pas de gain
      // automatique (il pompe le niveau et dégrade le timbre)
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
        setRecordedBlob(blob);
        setRecordedUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
        void prepareRecording(blob);
      };
      rec.start();
      mediaRecorder.current = rec;
      setRecording(true);
      setRecordedBlob(null);
      setPrepared(null);
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      toast({
        title: "Micro inaccessible",
        description: "Autorisez l'accès au micro dans votre navigateur, puis réessayez.",
        variant: "destructive",
      });
    }
  };

  const stopRecording = () => {
    mediaRecorder.current?.stop();
    setRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
  };

  /* nettoie l'enregistrement (bruit, silences, niveau) et mesure sa qualité */
  const prepareRecording = async (blob: Blob) => {
    setPreparing(true);
    try {
      const { wav, quality } = await prepareReferenceBlob(blob);
      setPrepared({ wav, quality });
    } catch (e) {
      setPrepared(null);
      toast({
        title: "Enregistrement illisible",
        description: e instanceof Error ? e.message : "Réessayez.",
        variant: "destructive",
      });
    } finally {
      setPreparing(false);
    }
  };

  /* ---------- clonage IA RÉEL (AvyClone, gratuit, open source) ---------- */
  const cloneAvy = async () => {
    if (!prepared || !name.trim()) return;
    setCloning(true);
    try {
      const token = (await fbIdToken()) ?? "";
      // la transcription n'est fiable que si la personne a lu le texte affiché
      // en entier et que l'échantillon n'a pas été tronqué
      const useText = readExactly && prepared.quality.seconds < REF_MAX_SECONDS - 0.3;
      const form = new FormData();
      form.append("audio", prepared.wav, "reference.wav");
      form.append("ref_text", useText ? readingText : "");
      form.append("x_vector_only", useText ? "false" : "true");
      const res = await fetch("/api/voicestudio/clone-free", {
        method: "POST",
        headers: token ? { "x-avy-idtoken": token } : {},
        body: form,
      });
      const data = (await res.json()) as { ok?: boolean; providerVoiceId?: string; error?: string };
      if (!res.ok || !data.ok || !data.providerVoiceId) {
        throw new Error(data.error ?? "Clonage refusé.");
      }
      const id = uuidv4();
      // l'échantillon reste sur cet appareil : permet de ré-enregistrer la voix
      // automatiquement si le serveur gratuit redémarre
      await idbPutVoiceRef({
        id,
        blob: prepared.wav,
        refText: useText ? readingText : "",
        savedAt: Date.now(),
      }).catch(() => null);
      upsertVoiceProfile({
        id,
        name: name.trim(),
        engine: "avyclone",
        lang: prefs.lang ?? "fr",
        voice: data.providerVoiceId,
        providerVoiceId: data.providerVoiceId,
        label: name.trim(),
        rate: 1,
        pitch: 1,
        volume: 1,
        style: "",
        color: randomColor(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        clonedFrom: "avyclone",
        refText: useText ? readingText : "",
      });
      toast({
        title: "Voix clonée 🎙️ (IA)",
        description: `« ${name.trim()} » est prête. Écoutez l'aperçu, puis sélectionnez-la dans le lecteur.`,
      });
      setName("");
      return id;
    } catch (e) {
      toast({
        title: "Clonage impossible",
        description: e instanceof Error ? e.message : "Réessayez dans un instant.",
        variant: "destructive",
      });
    } finally {
      setCloning(false);
    }
  };

  /* aperçu strict de la voix clonée : jamais de bascule silencieuse sur une autre voix */
  const previewAvy = async () => {
    const mine = useApp.getState().voiceProfiles.filter((p) => p.engine === "avyclone");
    const profile = mine.sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!profile) return;
    setAvyPreviewing(true);
    try {
      const blob = await ttsManager.synthesizeForExport("avyclone", sampleSentence(profile.lang), {
        engine: "avyclone",
        lang: profile.lang,
        personaId: null,
        voiceProfile: profile,
        rate: 1,
        pitch: 1,
        volume: 1,
      });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (e) {
      toast({
        title: "Aperçu impossible",
        description: e instanceof Error ? e.message : "Le serveur de clonage ne répond pas.",
        variant: "destructive",
      });
    } finally {
      setAvyPreviewing(false);
    }
  };

  /* ---------- clonage NATIF (analyse locale, gratuit) ---------- */
  const cloneNative = async () => {
    if (!recordedBlob) return;
    setAnalyzing(true);
    try {
      const { decodeToPcm, analyzeVoice, deriveVoiceFromAnalysis, summarize } =
        await import("@/lib/voice-analysis-browser");
      const lang = prefs.lang ?? "fr";
      const { pcm, sampleRate } = await decodeToPcm(recordedBlob);
      const raw = analyzeVoice(pcm, sampleRate);

      const edgePersonas = personasFor("edge", lang).map((p) => ({ voice: p.voice, gender: p.gender }));
      const kokoroPersonas = personasFor("kokoro", lang).map((p) => ({ voice: p.voice, gender: p.gender }));
      const derived = deriveVoiceFromAnalysis(raw, lang, edgePersonas, kokoroPersonas);
      const summary = summarize(raw, derived);
      setAnalysis({ summary, derived, raw });
      if (derived.confidence === "faible") {
        toast({
          title: "Analyse peu fiable",
          description: derived.notes || "Réenregistrez 15-30 s dans un endroit calme pour une meilleure voix.",
        });
      }
    } catch (e) {
      toast({
        title: "Analyse impossible",
        description: e instanceof Error ? e.message : "Réessayez.",
        variant: "destructive",
      });
    } finally {
      setAnalyzing(false);
    }
  };

  /* aperçu de la voix clonée native */
  const previewNative = async () => {
    if (!analysis) return;
    try {
      const p: VoiceProfile = {
        id: "preview",
        name: name || "Aperçu",
        engine: "edge",
        lang: prefs.lang ?? "fr",
        voice: analysis.derived.edgeVoice,
        label: analysis.derived.edgeVoice,
        rate: analysis.derived.speed,
        pitch: 1,
        pitchSt: analysis.derived.pitchSt,
        volume: 1,
        style: "",
        color: "",
        createdAt: 0,
        updatedAt: 0,
        clonedFrom: "analysis",
      };
      const res = await ttsManager.testVoice(
        {
          engine: "edge",
          lang: p.lang,
          personaId: null,
          voiceProfile: p,
          rate: p.rate,
          pitch: 1,
          volume: 1,
        },
        sampleSentence(p.lang)
      );
      if (!res.ok) throw new Error(res.error);
    } catch (e) {
      toast({
        title: "Aperçu impossible",
        description: e instanceof Error ? e.message : "Réessayez.",
        variant: "destructive",
      });
    }
  };

  /* enregistre le profil cloné natif */
  const saveNative = () => {
    if (!analysis || !name.trim()) return;
    upsertVoiceProfile({
      id: uuidv4(),
      name: name.trim(),
      engine: "edge",
      lang: prefs.lang ?? "fr",
      voice: analysis.derived.edgeVoice,
      label: `voix de ${analysis.derived.gender === "F" ? "femme" : "homme"}`,
      rate: analysis.derived.speed,
      pitch: 1,
      pitchSt: analysis.derived.pitchSt,
      volume: 1,
      style: "",
      color: randomColor(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      clonedFrom: "analysis",
      analysis: analysis.summary,
    });
    toast({
      title: "Voix clonée 🎉 (native)",
      description: `Tessiture ${analysis.summary.f0Hz} Hz reproduite avec un décalage de ${analysis.derived.pitchSt > 0 ? "+" : ""}${analysis.derived.pitchSt} demi-tons. Sélectionnez « ${name.trim()} » dans le lecteur.`,
    });
    setRecordedBlob(null);
    setAnalysis(null);
    setName("");
  };

  /* ---------- clonage ElevenLabs (option, premium) ---------- */
  const uploadElevenLabs = async () => {
    if (!recordedBlob || !name.trim()) return;
    setUploading(true);
    try {
      const token = (await fbIdToken()) ?? "";
      const form = new FormData();
      form.append("audio", recordedBlob, "recording.webm");
      form.append("name", name.trim());
      const res = await fetch("/api/voicestudio/clone", {
        method: "POST",
        headers: token ? { "x-avy-idtoken": token } : {},
        body: form,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        providerVoiceId?: string;
        error?: string;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Clonage refusé.");
      }
      upsertVoiceProfile({
        id: uuidv4(),
        name: name.trim(),
        engine: "elevenlabs",
        lang: prefs.lang ?? "fr",
        voice: data.providerVoiceId ?? "",
        label: name.trim(),
        rate: 1,
        pitch: 1,
        volume: 1,
        style: "",
        color: randomColor(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        clonedFrom: "elevenlabs",
        providerVoiceId: data.providerVoiceId,
      });
      toast({
        title: "Voix clonée 🎙️ (ElevenLabs)",
        description: data.message ?? "Sélectionnez-la dans le lecteur (moteur ElevenLabs).",
      });
      setRecordedBlob(null);
      setName("");
    } catch (e) {
      toast({
        title: "Clonage ElevenLabs impossible",
        description: e instanceof Error ? e.message : "Réessayez plus tard.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-border/80">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Mic className="size-5 text-primary" /> Enregistrez votre voix
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Lisez le texte ci-dessous à voix naturelle (10 à 20 secondes), dans une pièce
                calme, le téléphone à environ 15 cm de la bouche. L&apos;enregistrement est
                nettoyé et analysé <strong className="text-foreground">sur votre appareil</strong> ;
                il n&apos;est envoyé au serveur de clonage que si vous demandez le clonage IA.
              </p>
            </div>
            <Badge variant="secondary" className="gap-1">
              <ShieldCheck className="size-3" /> Gratuit
            </Badge>
          </div>

          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-primary">Texte à lire</p>
                {readingTexts.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setReadIdx((i) => i + 1)}
                    disabled={recording}
                  >
                    Autre texte
                  </Button>
                )}
              </div>
              <p className="text-base leading-relaxed">{readingText}</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="clone-name">Nom de la voix clonée</Label>
              <Input
                id="clone-name"
                placeholder="Ex : Ma voix"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!recording ? (
                <Button onClick={startRecording} disabled={!!recordedBlob} className="gap-1.5">
                  <Mic className="size-4" /> {recordedBlob ? "Enregistré" : "Démarrer l'enregistrement"}
                </Button>
              ) : (
                <Button variant="destructive" onClick={stopRecording} className="gap-1.5">
                  <span className="size-2 animate-pulse rounded-full bg-white" />
                  Arrêter ({seconds}s)
                </Button>
              )}
              {recordedUrl && <audio controls src={recordedUrl} className="h-10 max-w-full" />}
              {recordedBlob && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setRecordedBlob(null);
                    setPrepared(null);
                    setAnalysis(null);
                  }}
                  className="text-muted-foreground"
                >
                  Refaire
                </Button>
              )}
            </div>

            {preparing && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Nettoyage et analyse de l&apos;enregistrement…
              </p>
            )}
            {prepared && (
              <div
                className={`rounded-xl border p-3 text-sm ${
                  prepared.quality.grade === "excellente" || prepared.quality.grade === "bonne"
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-amber-500/40 bg-amber-500/5"
                }`}
              >
                <p className="font-medium">
                  Qualité de l&apos;échantillon : {prepared.quality.grade}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({prepared.quality.seconds} s utiles · rapport signal/bruit {prepared.quality.snrDb} dB)
                  </span>
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                  {prepared.quality.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={cloneNative}
                disabled={!recordedBlob || analyzing}
                className="gap-1.5"
              >
                {analyzing ? <Loader2 className="size-4 animate-spin" /> : <Waves className="size-4" />}
                Créer une voix proche (gratuit, local)
              </Button>
              {analysis && (
                <>
                  <Button variant="outline" onClick={previewNative} className="gap-1.5">
                    <Play className="size-4" /> Écouter le résultat
                  </Button>
                  <Button
                    onClick={saveNative}
                    disabled={!name.trim()}
                    className="gap-1.5"
                  >
                    <CheckCircle2 className="size-4" /> Enregistrer comme profil
                  </Button>
                </>
              )}
            </div>

            {analysis && (
              <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-lg font-bold">{analysis.summary.f0Hz} Hz</p>
                    <p className="text-xs text-muted-foreground">hauteur médiane</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold">
                      {analysis.summary.gender === "F" ? "Femme" : "Homme"}
                    </p>
                    <p className="text-xs text-muted-foreground">genre estimé</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold">{analysis.summary.syllPerSec}</p>
                    <p className="text-xs text-muted-foreground">syllabes/s</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold">
                      {analysis.derived.pitchSt > 0 ? "+" : ""}
                      {analysis.derived.pitchSt} st
                    </p>
                    <p className="text-xs text-muted-foreground">décalage appliqué</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Voix de base : <strong className="text-foreground">{analysis.derived.edgeVoice}</strong>{" "}
                  (Edge) ; vitesse ×{analysis.derived.speed} ; confiance {analysis.derived.confidence}.
                  {analysis.derived.kokoroVoice
                    ? ` Voix IA locale compatible : ${analysis.derived.kokoroVoice}.`
                    : ""}
                </p>
                {analysis.derived.notes && (
                  <p className="mt-1.5 text-xs text-amber-600">{analysis.derived.notes}</p>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* clonage IA réel : AvyClone (Qwen3-TTS, open source, gratuit) */}
      <Card className="border-primary/40">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <Sparkles className="size-5 text-primary" /> Clonage IA de ma voix
                <Badge>Premium</Badge>
              </h3>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Une IA open source apprend le timbre de votre voix à partir de l&apos;enregistrement
                ci-dessus, puis lit vos documents avec{" "}
                <strong className="text-foreground">votre voix</strong> — sans abonnement à un service
                payant. Ne clonez que votre propre voix, ou celle d&apos;une personne qui y consent.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {plan !== "premium" ? (
              <div className="text-center">
                <p className="text-sm text-muted-foreground">
                  Le clonage IA est inclus dans le plan Premium (1 399 FCFA/mois). La « voix proche »
                  ci-dessus reste gratuite.
                </p>
                <Button className="mt-3" onClick={() => useApp.getState().setUpgradeOpen(true)}>
                  Passer à Premium
                </Button>
              </div>
            ) : avyStatus === "checking" ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Connexion au serveur de clonage…
              </p>
            ) : avyStatus === "unconfigured" ? (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Le serveur de clonage n&apos;est pas encore branché. L&apos;administrateur doit le
                déployer (guide : <code>clone-server/README.md</code>) puis renseigner{" "}
                <code>AVY_CLONE_URL</code> et <code>AVY_CLONE_TOKEN</code>. En attendant, utilisez la
                « voix proche » gratuite.
              </p>
            ) : (
              <>
                {avyStatus === "asleep" && (
                  <p className="text-xs text-amber-600">
                    Le serveur de clonage est en veille ou en cours de chargement : le premier clonage
                    peut prendre 1 à 3 minutes. Patientez, c&apos;est normal.
                  </p>
                )}
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div>
                    <Label htmlFor="read-exact" className="text-sm">
                      J&apos;ai lu exactement le texte affiché
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Améliore nettement la ressemblance. Désactivez si vous avez lu autre chose.
                    </p>
                  </div>
                  <Switch id="read-exact" checked={readExactly} onCheckedChange={setReadExactly} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={cloneAvy}
                    disabled={!prepared || !name.trim() || cloning || prepared.quality.seconds < 5}
                    className="gap-1.5"
                  >
                    {cloning ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                    {cloning ? "Clonage en cours…" : "Cloner ma voix (IA)"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={previewAvy}
                    disabled={avyPreviewing || !voiceProfilesHaveAvy}
                    className="gap-1.5"
                  >
                    {avyPreviewing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                    Écouter ma voix clonée
                  </Button>
                </div>
                {!prepared && (
                  <p className="text-xs text-muted-foreground">
                    Enregistrez d&apos;abord votre voix et donnez-lui un nom.
                  </p>
                )}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* option premium : rendu studio ElevenLabs */}
      <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
        <Card className="border-border/80">
          <CollapsibleTrigger asChild>
            <CardContent className="flex cursor-pointer items-center justify-between gap-3 p-5">
              <div>
                <h3 className="flex items-center gap-2 font-semibold">
                  <Sparkles className="size-4 text-amber-500" /> Rendu studio (ElevenLabs)
                  <Badge variant="outline">Premium</Badge>
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Option premium : clonage neuronal plus fidèle du timbre, via la clé API de
                  l&apos;administrateur. L&apos;analyse locale reste le mode par défaut.
                </p>
              </div>
              <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${advancedOpen ? "rotate-180" : ""}`} />
            </CardContent>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="border-t border-border pt-5">
              {plan !== "premium" ? (
                <div className="text-center">
                  <p className="text-sm text-muted-foreground">
                    Le rendu studio est inclus dans le plan Premium (1 399 FCFA/mois).
                    L&apos;analyse locale, elle, reste gratuite.
                  </p>
                  <Button className="mt-3" onClick={() => useApp.getState().setUpgradeOpen(true)}>
                    Passer à Premium
                  </Button>
                </div>
              ) : elevenStatus === "checking" ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Vérification de la clé ElevenLabs…
                </p>
              ) : elevenStatus === "unavailable" ? (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Clé ElevenLabs{" "}
                  {paidEngines.includes("elevenlabs")
                    ? "désactivée — l'admin peut la revérifier depuis son espace."
                    : "non configurée pour l'instant."}{" "}
                  L&apos;analyse locale (ci-dessus) fonctionne sans aucune clé.
                </p>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Envoyer aussi cet enregistrement au service neuronal ? Un rendu plus fidèle
                    du timbre sera ajouté comme profil ElevenLabs (en plus de la version locale).
                  </p>
                  <Button
                    variant="outline"
                    onClick={uploadElevenLabs}
                    disabled={!recordedBlob || !name.trim() || uploading}
                    className="gap-1.5"
                  >
                    {uploading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                    Cloner avec ElevenLabs (option)
                  </Button>
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Onglet 4 — Dictionnaire de prononciation                             */
/* ------------------------------------------------------------------ */

function DictTab() {
  const user = useApp((s) => s.user);
  const entries = useApp((s) => s.dictEntries);
  const addDictEntry = useApp((s) => s.addDictEntry);
  const removeDictEntry = useApp((s) => s.removeDictEntry);
  const { toast } = useToast();
  const plan = effectiveUserPlan(user);
  const limits = getLimits(plan);

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);

  const atLimit = limits.maxDictEntries !== null && entries.length >= limits.maxDictEntries;

  const add = () => {
    if (!from.trim() || !to.trim()) return;
    if (atLimit && !entries.find((e) => e.from === from.trim())) {
      toast({
        title: "Limite atteinte",
        description: `Votre plan autorise ${limits.maxDictEntries} entrées. Passez à Premium pour 300 entrées.`,
        variant: "destructive",
      });
      return;
    }
    addDictEntry({
      from: from.trim(),
      to: to.trim(),
      caseSensitive,
      createdAt: Date.now(),
    });
    setFrom("");
    setTo("");
    toast({ title: "Règle ajoutée", description: `« ${from.trim()} » sera lu « ${to.trim()} ».` });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="border-border/80">
        <CardContent className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <BookOpenText className="size-5 text-primary" /> Dictionnaire de prononciation
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Corrigez la prononciation des noms propres, sigles et mots étrangers avant la
            synthèse : la règle remplace le texte par sa « phonétique » à chaque lecture,
            sur tous les moteurs. Exemple : <strong>AVYLISTEN</strong> → « avy listen »,
            ou <strong>Koudou</strong> → « kou dou ».
          </p>

          <div className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dict-from">Écrit dans le texte</Label>
                <Input
                  id="dict-from"
                  placeholder="Ex : Koudou"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dict-to">À lire comme</Label>
                <Input
                  id="dict-to"
                  placeholder="Ex : kou dou"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="dict-case"
                checked={caseSensitive}
                onCheckedChange={setCaseSensitive}
              />
              <Label htmlFor="dict-case" className="text-sm font-normal">
                Respecter la casse (remplace uniquement l&apos;orthographe exacte)
              </Label>
            </div>
            <Button onClick={add} disabled={!from.trim() || !to.trim()} className="gap-1.5">
              <Plus className="size-4" /> Ajouter la règle
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Badge variant="secondary">
            {entries.length}/{limits.maxDictEntries === null ? "∞" : limits.maxDictEntries} règles
          </Badge>
        </div>
        {entries.length === 0 && (
          <Card className="border-dashed">
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              Aucune règle. Ajoutez-en une à gauche pour corriger les noms propres.
            </CardContent>
          </Card>
        )}
        {entries.map((e) => (
          <Card key={e.from} className="border-border/80">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">
                  <span className="font-semibold">{e.from}</span>
                  <span className="mx-2 text-muted-foreground">→</span>
                  <span className="text-primary">{e.to}</span>
                </p>
                {e.caseSensitive && (
                  <p className="text-[11px] text-muted-foreground">Respecte la casse</p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive"
                aria-label="Supprimer"
                onClick={() => removeDictEntry(e.from)}
              >
                <Trash2 className="size-4" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* icône locale (non exportée par lucide-react sous ce nom) */
function Download({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}
