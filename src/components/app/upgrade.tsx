"use client";

// AVYLISTEN — Modale d'abonnement Premium (démo de paiement + code promo).
// Le prix de référence est 1 399 FCFA/mois (13 990 FCFA/an, 2 mois offerts).
// Les codes promo sont lus dans Firestore (config/promo/codes/{CODE}) :
// l'administrateur les crée depuis son espace (aucun code en dur).

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useApp, effectiveUserPlan } from "@/lib/store";
import { PayModal, type PayRequest } from "@/components/app/pay-modal";
import { PLANS, formatXAF } from "@/lib/plans";
import { getPromoCode, type PromoCode } from "@/lib/marketplace";
import { Check, Crown, Sparkles, CreditCard, Smartphone, ShieldCheck, TicketPercent } from "lucide-react";
import { cn } from "@/lib/utils";

const FREE_FEATURES = [
  "3 documents simultanés",
  "Jusqu'à 1 Mo et 50 000 caractères",
  "Moteurs Google TTS + voix du navigateur",
  "15 min/mois d'essai des voix PRO",
  "Vitesse 0,75x à 1,5x",
  "3 marque-pages par document",
  "1 profil de voix (Voicestudio)",
];

const PREMIUM_FEATURES = [
  "Documents illimités",
  "Jusqu'à 20 Mo et 500 000 caractères",
  "Tous les moteurs : voix neuronales PRO illimitées + Voix IA locale",
  "Voicestudio complet : profils illimités, mélangeur IA, clonage natif + studio",
  "Vitesse 0,5x à 2x + ton élargi",
  "Export audio (MP3/WAV)",
  "Marque-pages illimités · dictionnaire 300 règles",
  "Statistiques d'écoute 90 jours (objectif quotidien, série)",
  "Synchronisation cloud de la bibliothèque",
  "Nouveautés prioritaires",
];

export function UpgradeModal() {
  const upgradeOpen = useApp((s) => s.upgradeOpen);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const activatePremium = useApp((s) => s.activatePremium);
  const user = useApp((s) => s.user);
  const { toast } = useToast();

  const [yearly, setYearly] = useState(false);
  const [promo, setPromo] = useState("");
  const [promoChecking, setPromoChecking] = useState(false);
  const [step, setStep] = useState<"choose" | "pay">("choose");
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState<"momo" | "card">("momo");
  const [payRequest, setPayRequest] = useState<PayRequest | null>(null);

  const plan = PLANS.premium;
  const price = yearly ? plan.priceYearlyXAF : plan.priceMonthlyXAF;
  const priceLabel = formatXAF(price) + (yearly ? " / an" : " / mois");
  const effective = effectiveUserPlan(user);

  const tryPromo = async () => {
    const code = promo.trim().toUpperCase();
    if (!code) return;
    setPromoChecking(true);
    try {
      const promoCode: PromoCode | null = await getPromoCode(code);
      if (promoCode && promoCode.active) {
        activatePremium();
        setUpgradeOpen(false);
        toast({
          title: "Bienvenue chez AVYLISTEN Premium",
          description: `Code promo validé (−${promoCode.percentOff} %) : toutes les voix PRO, le Voicestudio et l'export audio sont débloqués.`,
        });
      } else {
        toast({
          variant: "destructive",
          title: "Code promo invalide ou expiré",
          description: "Vérifiez le code saisi ou choisissez un mode de paiement.",
        });
      }
    } catch {
      toast({
        variant: "destructive",
        title: "Vérification impossible",
        description: "Réessayez ou choisissez un mode de paiement.",
      });
    } finally {
      setPromoChecking(false);
    }
  };

  /* paiement réel via FAPSHI / PAWAPAY ; le serveur re-vérifie auprès de la
     passerelle, puis active Premium dans users/{uid} (règles Firestore). */
  const startRealPayment = () => {
    if (!user || user.kind !== "firebase") {
      toast({
        title: "Compte requis",
        description: "Connectez-vous avec un compte AVYLISTEN vérifié pour souscrire.",
        variant: "destructive",
      });
      return;
    }
    setPayRequest({
      kind: "premium",
      title: yearly ? "Premium annuel" : "Premium mensuel",
      amountXAF: price,
      period: yearly ? "yearly" : "monthly",
      onPaid: async () => {
        // le serveur a déjà écrit plan=premium dans Firestore ;
        // activer localement + recharger le profil cloud
        activatePremium();
        setStep("choose");
        setUpgradeOpen(false);
        toast({
          title: "Bienvenue chez AVYLISTEN Premium 🎉",
          description: "Paiement confirmé par la passerelle. Toutes les voix PRO, le Voicestudio et l'export audio sont débloqués.",
        });
      },
    });
  };

  const simulatePayment = async () => {
    // démo hors ligne (aucune passerelle joignable) : conservée pour la
    // démonstration locale ; en production, startRealPayment est le chemin.
    setPaying(true);
    await new Promise((r) => setTimeout(r, 1600));
    setPaying(false);
    activatePremium();
    setStep("choose");
    setUpgradeOpen(false);
    toast({
      title: "Paiement confirmé (démo)",
      description:
        "Votre plan Premium est actif. Mode démonstration : aucune somme n'est débitée. Les paiements réels passent par FAPSHI / PAWAPAY.",
    });
  };

  // au passage annuel, corrige l'aide au calcul mensuel
  const monthlyEquivalent = Math.round(plan.priceYearlyXAF / 12);

  return (
    <>
      <PayModal request={payRequest} onClose={() => setPayRequest(null)} />
      <Dialog open={upgradeOpen && !payRequest} onOpenChange={(o) => { setUpgradeOpen(o); if (!o) setStep("choose"); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto avy-scroll max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crown className="size-5 text-amber-500" />
            Passer à AVYLISTEN Premium
          </DialogTitle>
          <DialogDescription>
            Voix neuronales illimitées, Voicestudio complet, documents lourds, export audio et
            synchronisation cloud.
          </DialogDescription>
        </DialogHeader>

        {step === "choose" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
              <div>
                <div className="flex items-center gap-2 font-semibold">
                  <Sparkles className="size-4 text-amber-600 dark:text-amber-400" />
                  Premium {yearly ? "annuel" : "mensuel"}
                </div>
                <p className="text-2xl font-bold text-foreground">{priceLabel}</p>
                {yearly && (
                  <p className="text-xs text-muted-foreground">
                    soit {formatXAF(monthlyEquivalent)}/mois — 2 mois offerts ({plan.priceYearlyEUR} / an)
                  </p>
                )}
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs text-muted-foreground">Annuel</span>
                <Switch checked={yearly} onCheckedChange={setYearly} aria-label="Basculer annuel/mensuel" />
              </div>
            </div>

            <ul className="grid gap-2">
              {PREMIUM_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            {effective === "premium" ? (
              <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-center text-sm font-medium">
                {user?.isAdmin
                  ? "Compte administrateur : toutes les fonctions Premium sont actives."
                  : "Vous êtes déjà Premium. Merci de votre confiance !"}
              </div>
            ) : (
              <>
                <Button className="w-full" size="lg" onClick={() => setStep("pay")}>
                  <CreditCard className="mr-2 size-4" />
                  Souscrire — {priceLabel}
                </Button>

                <div className="flex items-center gap-2">
                  <Input
                    value={promo}
                    onChange={(e) => setPromo(e.target.value)}
                    placeholder="Code promo (défini par l'administrateur)"
                    aria-label="Code promo"
                  />
                  <Button variant="outline" onClick={tryPromo} disabled={promoChecking || !promo.trim()}>
                    {promoChecking ? "…" : "Appliquer"}
                  </Button>
                </div>
                <p className="flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
                  <TicketPercent className="size-3" />
                  Les codes promo sont créés par l&apos;administrateur (espace admin → ventes).
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Tabs value={method} onValueChange={(v) => setMethod(v as "momo" | "card")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="momo" className="gap-1.5">
                  <Smartphone className="size-4" /> Mobile Money
                </TabsTrigger>
                <TabsTrigger value="card" className="gap-1.5">
                  <CreditCard className="size-4" /> Carte bancaire
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {method === "momo" ? (
              <div className="space-y-3">
                <div>
                  <Label htmlFor="momo-number">Numéro Mobile Money</Label>
                  <Input id="momo-number" placeholder="+237 6XX XX XX XX" inputMode="tel" />
                </div>
                <div>
                  <Label htmlFor="momo-provider">Opérateur</Label>
                  <Input id="momo-provider" placeholder="MTN MoMo / Orange Money" />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <Label htmlFor="card-number">Numéro de carte</Label>
                  <Input id="card-number" placeholder="4242 4242 4242 4242" inputMode="numeric" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="card-exp">Expiration</Label>
                    <Input id="card-exp" placeholder="MM/AA" />
                  </div>
                  <div>
                    <Label htmlFor="card-cvc">CVC</Label>
                    <Input id="card-cvc" placeholder="123" inputMode="numeric" />
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              <p className="flex items-center gap-1.5 font-medium text-foreground">
                <ShieldCheck className="size-4 text-primary" /> Mobile Money réel — FAPSHI &amp; PAWAPAY
              </p>
              <p className="mt-1">
                Le paiement Mobile Money passe par les passerelles configurées (FAPSHI :
                Cameroun ; PAWAPAY : 22 pays). Le statut est vérifié auprès de la passerelle
                avant activation. L&apos;onglet « Carte » reste une démonstration.
              </p>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setStep("choose")}>
                Retour
              </Button>
              <Button className={cn("flex-1")} disabled={paying} onClick={method === "momo" ? startRealPayment : simulatePayment}>
                {paying ? "Traitement…" : `Payer ${priceLabel}`}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
      </Dialog>
    </>
  );
}

/** Bandeau d'accroche vers la modale d'upgrade. */
export function ProBadge({ label = "PRO" }: { label?: string }) {
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  return (
    <button onClick={() => setUpgradeOpen(true)} aria-label={`Fonctionnalité ${label} — voir l'offre Premium`}>
      <Badge className="cursor-pointer bg-amber-500/90 text-[10px] font-bold text-black hover:bg-amber-400">
        {label}
      </Badge>
    </button>
  );
}
