"use client";

// AVYLISTEN — Onboarding après inscription : bienvenue, langue/voix, astuces

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { useApp } from "@/lib/store";
import { LANGS, ENGINES, sampleSentence } from "@/lib/tts-engines";
import { ttsManager } from "@/lib/tts-manager";
import {
  Headphones,
  Keyboard,
  MoonStar,
  PlayCircle,
  Smartphone,
  Sparkles,
  Volume2,
} from "lucide-react";

export function OnboardingModal() {
  const open = useApp((s) => s.onboardingOpen);
  const setOpen = useApp((s) => s.setOnboardingOpen);
  const user = useApp((s) => s.user);
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const [testing, setTesting] = useState(false);

  const firstName = user?.name?.split(" ")[0] ?? "bienvenue";

  const steps = [
    {
      icon: <Sparkles className="size-10 text-primary" />,
      title: `Bienvenue, ${firstName} !`,
      body: (
        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            AVYLISTEN transforme vos <strong className="text-foreground">PDF, Word, TXT et
            Markdown</strong> en lecture audio. Importez un document, choisissez une voix, et
            écoutez pendant que vous vaquez à d&apos;autres occupations.
          </p>
          <p>
            Vos documents sont analysés <strong className="text-foreground">directement sur votre
            appareil</strong> : ils ne quittent jamais votre poche, sauf si vous activez la
            synchronisation cloud.
          </p>
        </div>
      ),
    },
    {
      icon: <Volume2 className="size-10 text-primary" />,
      title: "Choisissez vos préférences vocales",
      body: (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">Langue de lecture par défaut</p>
            <Select value={prefs.lang} onValueChange={(v) => setPrefs({ lang: v })}>
              <SelectTrigger className="w-full">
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
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">Moteur vocal par défaut</p>
            <Select value={prefs.engine} onValueChange={(v) => setPrefs({ engine: v as typeof prefs.engine })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automatique — le meilleur disponible</SelectItem>
                {ENGINES.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              La bascule automatique choisit toujours un moteur de secours si l&apos;un d&apos;eux
              tombe en panne.
            </p>
          </div>
          <Button
            variant="outline"
            className="w-full gap-2"
            disabled={testing}
            onClick={async () => {
              setTesting(true);
              await ttsManager.testVoice(
                { engine: prefs.engine, lang: prefs.lang, rate: 1, pitch: 1, volume: 1 },
                sampleSentence(prefs.lang)
              );
              setTesting(false);
            }}
          >
            <PlayCircle className="size-4" />
            {testing ? "Lecture…" : "Tester une voix"}
          </Button>
        </div>
      ),
    },
    {
      icon: <Keyboard className="size-10 text-primary" />,
      title: "Quelques astuces",
      body: (
        <div className="space-y-3 text-sm text-muted-foreground">
          <p className="flex items-start gap-2">
            <Headphones className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              <strong className="text-foreground">Contrôles de l&apos;écran verrouillé :</strong> la
              lecture continue en arrière-plan, même écran éteint.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Keyboard className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              <strong className="text-foreground">Raccourcis clavier :</strong> Espace =
              lecture/pause, flèches gauche/droite = phrase précédente/suivante.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <MoonStar className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              <strong className="text-foreground">Minuterie de sommeil :</strong> programmez
              l&apos;arrêt de la lecture après 5 à 60 minutes.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Smartphone className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              <strong className="text-foreground">Installer l&apos;application :</strong> depuis le
              menu de Chrome/Safari, « Ajouter à l&apos;écran d&apos;accueil ».
            </span>
          </p>
        </div>
      ),
    },
  ];

  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];
  const last = stepIndex === steps.length - 1;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setStepIndex(0);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader className="items-center text-center">
          <div className="mb-2 flex justify-center">{step.icon}</div>
          <DialogTitle>{step.title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-[240px]">{step.body}</div>
        <div className="space-y-3">
          <Progress value={((stepIndex + 1) / steps.length) * 100} className="h-1.5" />
          <div className="flex justify-between gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false);
                setStepIndex(0);
              }}
            >
              Passer
            </Button>
            {last ? (
              <Button
                onClick={() => {
                  setOpen(false);
                  setStepIndex(0);
                }}
              >
                Commencer
              </Button>
            ) : (
              <Button onClick={() => setStepIndex((i) => i + 1)}>Suivant</Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
