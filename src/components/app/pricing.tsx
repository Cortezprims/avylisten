"use client";

// AVYLISTEN — Page des offres : comparaison Gratuit / Premium.
// Premium : 1 399 FCFA/mois ; 13 990 FCFA/an (2 mois offerts).

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useApp, effectiveUserPlan } from "@/lib/store";
import { PLANS, formatXAF } from "@/lib/plans";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Crown,
  Download,
  FileText,
  Languages,
  Mic,
  Minus,
  Volume2,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Row {
  icon: React.ReactNode;
  label: string;
  free: React.ReactNode;
  premium: React.ReactNode;
}

const ROWS: Row[] = [
  { icon: <BookOpen className="size-4" />, label: "Documents simultanés", free: "3", premium: "Illimités" },
  { icon: <FileText className="size-4" />, label: "Taille de fichier max", free: "1 Mo", premium: "20 Mo" },
  { icon: <FileText className="size-4" />, label: "Texte extrait max", free: "50 000 caractères", premium: "500 000 caractères" },
  { icon: <Mic className="size-4" />, label: "Voix du navigateur", free: <Check className="size-4 text-emerald-600" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <Volume2 className="size-4" />, label: "Moteur Google TTS", free: <Check className="size-4 text-emerald-600" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <Crown className="size-4" />, label: "Voix neuronales PRO (Z.ai + Edge)", free: "15 min / mois", premium: "Illimitées" },
  { icon: <Waves className="size-4" />, label: "Voix IA locale (Kokoro, hors-ligne)", free: <Minus className="size-4 text-muted-foreground" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <Waves className="size-4" />, label: "Voicestudio : profils de voix", free: "1 profil", premium: "Illimités" },
  { icon: <Waves className="size-4" />, label: "Mélangeur de voix IA (Voicestudio)", free: <Minus className="size-4 text-muted-foreground" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <Mic className="size-4" />, label: "Clonage natif de votre voix (analyse locale)", free: <Check className="size-4 text-emerald-600" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <Mic className="size-4" />, label: "Clonage neuronal studio (ElevenLabs)", free: <Minus className="size-4 text-muted-foreground" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <BookOpen className="size-4" />, label: "Dictionnaire de prononciation", free: "5 règles", premium: "300 règles" },
  { icon: <Languages className="size-4" />, label: "Langues", free: "7 langues", premium: "7 langues · 80+ voix" },
  { icon: <Mic className="size-4" />, label: "Plage de vitesse", free: "0,75x – 1,5x", premium: "0,5x – 2x" },
  { icon: <Mic className="size-4" />, label: "Plage de ton", free: "0,75 – 1,25", premium: "0,5 – 1,5" },
  { icon: <Download className="size-4" />, label: "Export audio (MP3 / WAV)", free: <Minus className="size-4 text-muted-foreground" />, premium: <Check className="size-4 text-emerald-600" /> },
  { icon: <BookOpen className="size-4" />, label: "Marque-pages par document", free: "3", premium: "Illimités" },
  { icon: <BookOpen className="size-4" />, label: "Statistiques d'écoute", free: "7 jours", premium: "90 jours + objectifs" },
  { icon: <Download className="size-4" />, label: "Synchronisation cloud", free: <Minus className="size-4 text-muted-foreground" />, premium: <Check className="size-4 text-emerald-600" /> },
];

export function PricingView() {
  const user = useApp((s) => s.user);
  const goBack = useApp((s) => s.goBack);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const navigate = useApp((s) => s.navigate);
  const [yearly, setYearly] = useState(false);

  const effective = effectiveUserPlan(user);
  const monthlyEquivalent = Math.round(PLANS.premium.priceYearlyXAF / 12);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <Button variant="ghost" size="sm" className="mb-4 -ml-2 gap-1.5" onClick={goBack}>
        <ArrowLeft className="size-4" /> Retour
      </Button>

      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">Offres AVYLISTEN</h1>
        <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
          Commencez gratuitement. Passez à Premium (1 399 FCFA/mois) pour débloquer le Voicestudio
          complet, les voix neuronales PRO, les documents lourds et l&apos;export audio.
        </p>
        <div className="mt-5 inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-1">
          <button
            onClick={() => setYearly(false)}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              !yearly ? "bg-background shadow-sm" : "text-muted-foreground"
            )}
          >
            Mensuel
          </button>
          <button
            onClick={() => setYearly(true)}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              yearly ? "bg-background shadow-sm" : "text-muted-foreground"
            )}
          >
            Annuel
            <Badge className="ml-1.5 bg-emerald-500/90 text-[10px] font-bold text-black">-17 %</Badge>
          </button>
        </div>
      </div>

      {/* cartes de prix */}
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <p className="font-semibold">Gratuit</p>
            <p className="mt-2 text-4xl font-extrabold">0 FCFA</p>
            <p className="mt-1 text-sm text-muted-foreground">pour toujours, sans carte bancaire</p>
            <ul className="mt-5 space-y-2.5 text-sm">
              {[
                "3 documents · 1 Mo · 50 000 caractères",
                "Moteurs Google TTS + voix du navigateur",
                "15 min/mois d'essai des voix PRO",
                "7 langues, surlignage, reprise",
                "1 profil de voix (Voicestudio)",
                "Minuterie de sommeil · lecture enchaînée",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span className="text-muted-foreground">{f}</span>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              className="mt-6 w-full"
              disabled={effective === "free" && !!user}
              onClick={() => (user ? setUpgradeOpen(true) : navigate("auth"))}
            >
              {user
                ? effective === "free"
                  ? "Plan actuel"
                  : "Inclus dans Premium"
                : "Créer un compte"}
            </Button>
          </CardContent>
        </Card>

        <Card className="relative border-primary/40 shadow-xl">
          <div className="absolute right-4 top-4">
            <Badge className="bg-amber-500/90 font-bold text-black">Recommandé</Badge>
          </div>
          <CardContent className="p-6">
            <p className="flex items-center gap-1.5 font-semibold">
              <Crown className="size-4 text-amber-500" /> Premium
            </p>
            <p className="mt-2 text-4xl font-extrabold">
              {formatXAF(yearly ? PLANS.premium.priceYearlyXAF : PLANS.premium.priceMonthlyXAF)}
              <span className="text-base font-medium text-muted-foreground">
                {yearly ? " /an" : " /mois"}
              </span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {yearly
                ? `2 mois offerts — soit ${formatXAF(monthlyEquivalent)}/mois`
                : `ou ${formatXAF(PLANS.premium.priceYearlyXAF)} /an (2 mois offerts)`}
            </p>
            <ul className="mt-5 space-y-2.5 text-sm">
              {[
                "Documents illimités · 20 Mo · 500 000 caractères",
                "Toutes les voix PRO illimitées + Voix IA locale (hors-ligne)",
                "Voicestudio complet : profils illimités, mélangeur, clonage de voix",
                "Vitesse 0,5x – 2x et ton étendu · export MP3/WAV",
                "Marque-pages illimités + cloud + statistiques 90 jours",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span className="text-muted-foreground">{f}</span>
                </li>
              ))}
            </ul>
            {effective === "premium" ? (
              <div className="mt-6 rounded-lg border border-primary/40 bg-primary/10 p-3 text-center text-sm font-medium">
                {user?.isAdmin
                  ? "Compte administrateur — Premium actif"
                  : "Votre plan Premium est actif"}
              </div>
            ) : (
              <Button className="mt-6 w-full" onClick={() => setUpgradeOpen(true)}>
                <Crown className="mr-2 size-4" /> Souscrire à Premium
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      {/* tableau comparatif */}
      <div className="mt-10 overflow-x-auto rounded-2xl border border-border">
        <div className="grid min-w-[480px] grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-border bg-muted/50 px-4 py-3 text-sm font-semibold">
          <span>Fonctionnalité</span>
          <span className="w-20 text-center">Gratuit</span>
          <span className="w-20 text-center">Premium</span>
        </div>
        {ROWS.map((row, i) => (
          <div
            key={row.label}
            className={cn(
              "grid min-w-[480px] grid-cols-[1fr_auto_auto] items-center gap-4 px-4 py-3 text-sm",
              i % 2 === 1 && "bg-muted/30"
            )}
          >
            <span className="flex items-center gap-2 text-muted-foreground">
              <span className="text-primary">{row.icon}</span>
              {row.label}
            </span>
            <span className="w-20 text-center font-medium">{row.free}</span>
            <span className="w-20 text-center font-medium">{row.premium}</span>
          </div>
        ))}
      </div>

      <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
        Paiement en démonstration (Mobile Money / carte simulés). Les codes promo sont créés par
        l&apos;administrateur (espace admin → ventes). L&apos;intégration d&apos;une passerelle
        réelle (Orange Money, MTN MoMo, Stripe) activera les paiements en production.
      </p>
    </div>
  );
}
