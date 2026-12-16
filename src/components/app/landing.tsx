"use client";

// AVYLISTEN — Page publique d'accueil : hero, fonctionnalités, moteurs, tarifs, FAQ

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useApp } from "@/lib/store";
import { AvyLogo, AvyWordmark, EqualizerBars } from "./logo";
import { ENGINES, sampleSentence } from "@/lib/tts-engines";
import { ttsManager } from "@/lib/tts-manager";
import { PLANS, formatXAF } from "@/lib/plans";
import { InstallPwaButton } from "./shell";
import {
  ArrowRight,
  BookOpen,
  Cloud,
  FileText,
  Gauge,
  Headphones,
  Highlighter,
  Languages,
  Lock,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Volume2,
  Wifi,
} from "lucide-react";

const FEATURES = [
  {
    icon: <FileText className="size-5" />,
    title: "Tous vos formats",
    text: "PDF, Word (DOCX), TXT, Markdown, HTML et RTF sont analysés directement sur votre appareil, sans envoi de fichier vers un serveur.",
  },
  {
    icon: <Volume2 className="size-5" />,
    title: "9 moteurs vocaux",
    text: "Voix neuronales (Z.ai, Edge, IA locale Kokoro), Google TTS, voix du navigateur et moteurs payants (clés admin). Si un moteur tombe, la lecture bascule automatiquement.",
  },
  {
    icon: <Languages className="size-5" />,
    title: "7 langues",
    text: "Français, anglais, espagnol, allemand, italien, portugais et arabe — avec personnages masculins et féminins.",
  },
  {
    icon: <Gauge className="size-5" />,
    title: "Contrôle total",
    text: "Vitesse de lecture de 0,5x à 2x, ton grave à aigu, volume, styles de narration (posé, dynamique, conteur, révision express).",
  },
  {
    icon: <Highlighter className="size-5" />,
    title: "Surlignage et reprise",
    text: "Le texte suivi est surligné en temps réel. Votre progression est mémorisée : reprenez exactement où vous vous étiez arrêté.",
  },
  {
    icon: <Lock className="size-5" />,
    title: "100 % confidentiel",
    text: "L'extraction de texte est locale (dans votre navigateur). Seule la synthèse vocale passe par les moteurs choisis.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Importez",
    text: "Glissez-déposez votre PDF, mémoire, cours ou livre. Le texte est extrait en quelques secondes.",
  },
  {
    n: "02",
    title: "Personnalisez",
    text: "Choisissez la langue, le personnage, le ton, la vitesse et le style de narration. Testez avant de lancer.",
  },
  {
    n: "03",
    title: "Écoutez",
    text: "Écoutez en faisant du sport, la cuisine ou les trajets. Minuterie de sommeil, marque-pages et écran verrouillé inclus.",
  },
];

const FAQ = [
  {
    q: "Mes documents sont-ils envoyés sur vos serveurs ?",
    a: "Non. L'extraction de texte (PDF, Word, TXT…) se fait entièrement dans votre navigateur. Seuls les segments de texte à synthétiser sont transmis aux moteurs vocaux choisis. Si vous activez la synchronisation cloud, votre bibliothèque est copiée sur votre espace Firebase personnel.",
  },
  {
    q: "Que se passe-t-il si un moteur vocal tombe en panne ?",
    a: "AVYLISTEN intègre 9 moteurs Text-To-Speech : AvyVoice Neural, 90+ voix Edge de Microsoft, l'IA locale Kokoro (dans votre navigateur), Google TTS, les voix du navigateur et 4 moteurs payants activables par l'administrateur. En cas d'échec d'un moteur, la lecture bascule automatiquement sur le suivant, sans interruption pour vous.",
  },
  {
    q: "Quelle est la différence entre le plan gratuit et Premium ?",
    a: "Le plan gratuit permet de tester AVYLISTEN (3 documents, 50 000 caractères, voix standard, 1 profil de voix). Premium à 1 399 FCFA/mois débloque les documents illimités jusqu'à 20 Mo et 500 000 caractères, toutes les voix neuronales PRO, l'IA locale, le Voicestudio complet (profils illimités, mélangeur, clonage de voix), l'export audio et la synchronisation cloud.",
  },
  {
    q: "Puis-je écouter hors-ligne ?",
    a: "Oui. L'application est installable (PWA) et l'interface fonctionne hors-ligne. Les voix du navigateur fonctionnent sans connexion ; les moteurs cloud nécessitent internet.",
  },
  {
    q: "Puis-je installer AVYLISTEN sur mon téléphone ?",
    a: "Absolument. Depuis Chrome ou Safari, ouvrez le menu puis « Ajouter à l'écran d'accueil ». AVYLISTEN s'installe comme une application native, sans store.",
  },
  {
    q: "Comment supprimer mes données ?",
    a: "Tout se trouve dans Paramètres → Mes données : export de la bibliothèque ou suppression complète, en un clic. Sur simple demande, votre compte est également supprimé (délai de 90 jours maximum, voir article 9 des CGU).",
  },
];

export function LandingView() {
  const navigate = useApp((s) => s.navigate);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const user = useApp((s) => s.user);
  const [demoPlaying, setDemoPlaying] = useState(false);

  const playDemo = async () => {
    setDemoPlaying(true);
    await ttsManager.testVoice(
      { engine: "web", lang: "fr", rate: 1, pitch: 1, volume: 1 },
      sampleSentence("fr")
    );
    setDemoPlaying(false);
  };

  return (
    <div className="min-h-screen">
      {/* barre de navigation publique */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <AvyLogo size={34} animated />
            <AvyWordmark className="text-lg [display:none] min-[420px]:block" />
          </div>
          <nav className="ml-8 hidden items-center gap-6 text-sm text-muted-foreground lg:flex">
            <a href="#fonctionnalites" className="transition-colors hover:text-foreground">Fonctionnalités</a>
            <a href="#moteurs" className="transition-colors hover:text-foreground">Moteurs vocaux</a>
            <a href="#voicestudio" className="transition-colors hover:text-foreground">Voicestudio</a>
            <a href="#tarifs" className="transition-colors hover:text-foreground">Tarifs</a>
            <a href="#faq" className="transition-colors hover:text-foreground">FAQ</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <InstallPwaButton compact />
            {user ? (
              <Button onClick={() => navigate("library")} className="gap-1.5">
                Ma bibliothèque <ArrowRight className="size-4" />
              </Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => navigate("auth")} className="hidden sm:inline-flex">
                  Se connecter
                </Button>
                <Button onClick={() => navigate("auth")} className="gap-1.5 px-3 sm:px-4">
                  <span className="hidden xs:inline sm:inline">Essayer </span>gratuitement
                  <ArrowRight className="size-4" />
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,oklch(0.765_0.14_165/18%),transparent)]"
        />
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-2 lg:pb-24 lg:pt-20">
          <div className="min-w-0 space-y-6">
            <Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1 text-left whitespace-normal sm:whitespace-nowrap">
              <Sparkles className="size-3.5 shrink-0 text-primary" />
              <span className="text-[11px] sm:text-xs">
                Nouveau — Voicestudio, clonage de voix &amp; boutique d&apos;ebooks
              </span>
            </Badge>
            <h1 className="text-balance text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Écoutez vos documents, <span className="avy-text-gradient">libérez vos yeux.</span>
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              AVYLISTEN transforme vos <strong className="text-foreground">PDF, mémoires, cours et
              livres</strong> en lecture audio. Choisissez votre voix, votre langue et votre
              vitesse — et écoutez en faisant autre chose.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" onClick={() => navigate("auth")} className="h-12 gap-2 px-6 text-base">
                <Headphones className="size-5" />
                Commencer gratuitement
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 gap-2 px-6 text-base"
                onClick={() => navigate("marketplace")}
              >
                <Store className="size-5" />
                Explorer la boutique
              </Button>
              <Button
                size="lg"
                variant="ghost"
                className="h-12 gap-2 px-6 text-base"
                onClick={playDemo}
                disabled={demoPlaying}
              >
                <Play className="size-5" />
                {demoPlaying ? "Lecture…" : "Écouter une démo"}
              </Button>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-primary" /> Sans carte bancaire
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-4 text-primary" /> Documents privés
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="size-4 text-primary" /> Installable sur mobile
              </span>
            </div>
          </div>

          {/* visuel : grande carte lecteur */}
          <div className="relative mx-auto w-full min-w-0 max-w-md">
            <div
              className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-primary/10 blur-2xl [clip-path:inset(0_round(2.5rem))]"
              aria-hidden="true"
              style={{ left: 0, right: 0, top: "-1.5rem", bottom: "-1.5rem", inset: "auto" }}
            />
            <Card className="rounded-3xl border-border/80 shadow-xl">
              <CardContent className="space-y-4 p-6">
                <div className="flex items-center gap-3">
                  <div className="relative flex size-14 items-center justify-center rounded-2xl bg-primary/10">
                    {demoPlaying && (
                      <span className="avy-pulse-ring absolute inset-0 rounded-2xl border-2 border-primary" />
                    )}
                    <BookOpen className="size-6 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="min-w-0 truncate font-semibold">Mémoire de Master — Chapitre 3.pdf</p>
                    <p className="text-xs text-muted-foreground">18 240 mots · environ 1 h 58 min</p>
                  </div>
                  <EqualizerBars count={4} className="ml-auto" />
                </div>
                <div className="space-y-2 rounded-2xl bg-muted/60 p-4 text-sm leading-7">
                  <p className="text-muted-foreground/80">L&apos;analyse des données révèle que…</p>
                  <p className="rounded-lg bg-primary/15 px-2 py-1.5 font-medium text-foreground">
                    …la variable dépendante évolue significativement selon les trois groupes étudiés (p &lt; 0,05),
                  </p>
                  <p className="text-muted-foreground/80">ce qui confirme notre hypothèse initiale…</p>
                </div>
                <div className="flex items-center gap-3">
                  <Button size="sm" className="gap-1.5 rounded-full">
                    <Play className="size-4" /> Lecture
                  </Button>
                  <div className="flex-1">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full w-[34%] rounded-full bg-primary" />
                    </div>
                  </div>
                  <span className="text-xs tabular-nums text-muted-foreground">34 %</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">Voix : Céline</Badge>
                  <Badge variant="secondary">Français</Badge>
                  <Badge variant="secondary">1,0x</Badge>
                  <Badge className="bg-amber-500/90 text-[10px] font-bold text-black">PRO</Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* fonctionnalités */}
      <section id="fonctionnalites" className="border-t border-border/60 py-16 lg:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Conçu pour écouter <span className="avy-text-gradient">sans compromis</span>
            </h2>
            <p className="mt-3 text-muted-foreground">
              Tout ce qu&apos;il faut pour transformer n&apos;importe quel document en expérience
              d&apos;écoute agréable.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <Card key={f.title} className="group transition-all hover:-translate-y-0.5 hover:shadow-lg">
                <CardContent className="p-6">
                  <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    {f.icon}
                  </div>
                  <h3 className="mb-1.5 font-semibold">{f.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{f.text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* comment ça marche */}
      <section className="border-t border-border/60 bg-muted/30 py-16 lg:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <h2 className="mb-10 text-3xl font-bold tracking-tight sm:text-4xl">
            Trois étapes, et vous écoutez
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="relative rounded-2xl border border-border bg-background p-6">
                <span className="avy-text-gradient text-4xl font-extrabold">{s.n}</span>
                <h3 className="mb-1.5 mt-2 text-lg font-semibold">{s.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* moteurs vocaux */}
      <section id="moteurs" className="border-t border-border/60 py-16 lg:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <Badge variant="secondary" className="mb-3 gap-1.5">
              <Wifi className="size-3.5" /> Fiabilité maximale
            </Badge>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Neuf moteurs, <span className="avy-text-gradient">zéro interruption</span>
            </h2>
            <p className="mt-3 text-muted-foreground">
              AVYLISTEN s&apos;appuie sur plusieurs technologies de synthèse vocale gratuites.
              Si l&apos;une d&apos;elles est indisponible, la lecture bascule automatiquement sur la
              suivante.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {ENGINES.map((e) => (
              <Card key={e.id} className="overflow-hidden">
                <CardContent className="flex items-start gap-4 p-5">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Volume2 className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{e.name}</h3>
                      <Badge
                        className={
                          e.badge === "PRO"
                            ? "bg-amber-500/90 text-[10px] font-bold text-black"
                            : ""
                        }
                        variant={e.badge === "PRO" ? "default" : "secondary"}
                      >
                        {e.badge}
                      </Badge>
                      {e.offline && (
                        <Badge variant="outline" className="gap-1 text-[10px]">
                          <Wifi className="size-3" /> hors-ligne
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{e.description}</p>
                    <div className="mt-2 flex items-center gap-1" aria-label={`Qualité ${e.quality} sur 5`}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <span
                          key={i}
                          className={
                            i < e.quality
                              ? "h-1.5 w-6 rounded-full bg-primary"
                              : "h-1.5 w-6 rounded-full bg-muted"
                          }
                        />
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Voicestudio */}
      <section id="voicestudio" className="border-t border-border/60 bg-muted/30 py-16 lg:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <Badge variant="secondary" className="mb-3 gap-1.5">
              <Sparkles className="size-3.5 text-primary" /> Nouveau
            </Badge>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Voicestudio — <span className="avy-text-gradient">votre voix, sur mesure</span>
            </h2>
            <p className="mt-3 text-muted-foreground">
              Créez des profils de voix, mélangez des IA locales, clonez votre propre voix à
              partir d&apos;un enregistrement et corrigez la prononciation des noms propres.
              Vos voix s&apos;appliquent partout : documents, ebooks payés, export audio.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                t: "Profils de voix",
                d: "Moteur + voix + vitesse + ton + volume, avec aperçu instantané. Gratuit : 1 profil ; Premium : illimités.",
              },
              {
                t: "Mélangeur d'IA locales",
                d: "Mélangez 2-3 voix du moteur Kokoro (exécuté dans votre navigateur, hors-ligne) pour créer un timbre inédit.",
              },
              {
                t: "Clonage de voix",
                d: "Enregistrez-vous : l'analyse 100 % locale (hauteur, débit) reproduit votre tessiture — gratuitement. Option studio neuronal en Premium.",
              },
              {
                t: "Paiement Mobile Money",
                d: "Ebooks et abonnement Premium payés par Mobile Money : FAPSHI (Cameroun) et PAWAPAY (22 pays d'Afrique). Confirmation vérifiée auprès de la passerelle.",
              },
              {
                t: "Dictionnaire de prononciation",
                d: "« AVYLISTEN » → « avy listen », noms propres, sigles : appliqué à chaque lecture, sur tous les moteurs.",
              },
            ].map((x) => (
              <Card key={x.t} className="transition-all hover:-translate-y-0.5 hover:shadow-lg">
                <CardContent className="p-5">
                  <h3 className="font-semibold">{x.t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{x.d}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* tarifs */}
      <section id="tarifs" className="border-t border-border/60 bg-muted/30 py-16 lg:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <h2 className="mb-3 text-3xl font-bold tracking-tight sm:text-4xl">Un tarif simple et clair</h2>
          <p className="mb-10 max-w-2xl text-muted-foreground">
            Commencez gratuitement. Passez à Premium quand vous voulez pour les documents lourds,
            les voix professionnelles et l&apos;export MP3.
          </p>
          <div className="grid gap-6 md:grid-cols-2 lg:max-w-3xl">
            <Card>
              <CardContent className="p-6">
                <p className="font-semibold">Gratuit</p>
                <p className="mt-1 text-3xl font-extrabold">0 FCFA</p>
                <p className="mt-1 text-sm text-muted-foreground">pour toujours</p>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  <li>3 documents · 1 Mo · 50 000 caractères</li>
                  <li>Moteurs Google TTS + navigateur</li>
                  <li>15 min/mois de voix PRO</li>
                  <li>1 profil de voix (Voicestudio)</li>
                </ul>
                <Button variant="outline" className="mt-5 w-full" onClick={() => navigate("auth")}>
                  Créer un compte
                </Button>
              </CardContent>
            </Card>
            <Card className="relative border-primary/40 shadow-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <p className="font-semibold">Premium</p>
                  <Badge className="bg-amber-500/90 font-bold text-black">Recommandé</Badge>
                </div>
                <p className="mt-1 text-3xl font-extrabold">
                  {formatXAF(PLANS.premium.priceMonthlyXAF)}
                  <span className="text-base font-medium text-muted-foreground"> /mois</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  ou {formatXAF(PLANS.premium.priceYearlyXAF)} /an — 2 mois offerts
                </p>
                <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                  <li>Documents illimités · 20 Mo · 500 000 caractères</li>
                  <li>Toutes les voix PRO + IA locale hors-ligne</li>
                  <li>Voicestudio complet : profils illimités, mélangeur, clonage</li>
                  <li>Export audio + synchronisation cloud</li>
                </ul>
                <Button className="mt-5 w-full" onClick={() => navigate("pricing")}>
                  Voir l&apos;offre Premium
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-border/60 py-16 lg:py-20">
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
          <h2 className="mb-8 text-3xl font-bold tracking-tight sm:text-4xl">Questions fréquentes</h2>
          <Accordion type="single" collapsible className="w-full">
            {FAQ.map((f, i) => (
              <AccordionItem key={i} value={`item-${i}`}>
                <AccordionTrigger className="text-left">{f.q}</AccordionTrigger>
                <AccordionContent className="text-left leading-relaxed text-muted-foreground">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA final */}
      <section className="border-t border-border/60 bg-muted/30 py-16">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 text-center sm:px-6">
          <AvyLogo size={64} />
          <h2 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
            Vos prochaines 200 pages ne vous demanderont plus les yeux
          </h2>
          <p className="max-w-xl text-muted-foreground">
            Rejoignez AVYLISTEN, importez votre premier document et laissez la voix faire le reste.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="lg" className="h-12 gap-2 px-6 text-base" onClick={() => navigate("auth")}>
              <Headphones className="size-5" /> Commencer gratuitement
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 px-6 text-base"
              onClick={() => setUpgradeOpen(true)}
            >
              <Cloud className="mr-2 size-5" /> Voir Premium
            </Button>
          </div>
        </div>
      </section>

      {/* footer */}
      <footer className="border-t border-border/60 py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <AvyLogo size={22} animated={false} />
            <span>AVYLISTEN © 2026</span>
          </div>
          <div className="flex items-center gap-5">
            <button className="hover:text-foreground" onClick={() => useApp.getState().setCguOpen(true)}>
              Conditions Générales d&apos;Utilisation
            </button>
            <span>Fait avec soin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
