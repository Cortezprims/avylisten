"use client";

// AVYLISTEN — Modale de paiement réelle (FAPSHI / PAWAPAY).
// Partagée par la boutique d'ebooks (checkout) et l'abonnement Premium.
//
// Parcours : 1) choix du pays → 2) passerelles disponibles pour ce pays →
// 3) opérateur + numéro (PAWAPAY) ou lien (FAPSHI) → 4) initiation réelle
// /api/payments/initiate → 5) polling /api/payments/status/{id} toutes les
// 5 s (re-vérification côté serveur à chaque fois) → 6) fulfilling
// automatique (achat enregistré / Premium activé) + redirect.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useApp } from "@/lib/store";
import { fbIdToken } from "@/lib/firebase";
import { formatXAF, PLANS } from "@/lib/plans";
import { xafToLocal, currencyLabel } from "@/lib/payments/currency";
import { countryForGateway, GATEWAYS, type GatewayId } from "@/lib/payments/registry";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Loader2,
  MapPin,
  Smartphone,
  Timer,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface PayRequest {
  kind: "ebook" | "premium";
  title: string;
  amountXAF: number;
  ebookId?: string;
  promoCode?: string | null;
  period?: "monthly" | "yearly";
  onPaid: () => void | Promise<void>;
}

interface GatewayInfo {
  id: GatewayId;
  label: string;
  blurb: string;
  enabled: boolean;
  countries: {
    alpha3: string;
    alpha2: string;
    name: string;
    dial: string;
    currency: string;
    decimals: boolean;
    operators: { code: string; label: string }[];
  }[];
}

interface CountryInfo {
  alpha3: string;
  alpha2: string;
  name: string;
  dial: string;
  currency: string;
  decimals: boolean;
  gw: { id: GatewayId; label: string; enabled: boolean; operators: { code: string; label: string }[] }[];
}

const CACHED_GATEWAYS: GatewayInfo[] = [];

export function PayModal({
  request,
  onClose,
}: {
  request: PayRequest | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const user = useApp((s) => s.user);
  const [gateways, setGateways] = useState<GatewayInfo[]>(CACHED_GATEWAYS);
  const [country, setCountry] = useState<string>("CMR"); // Cameroun par défaut
  const [gateway, setGateway] = useState<GatewayId | "">("");
  const [operator, setOperator] = useState<string>("");
  const [msisdn, setMsisdn] = useState<string>("");
  const [phase, setPhase] = useState<"form" | "init" | "pending" | "done" | "error">("form");
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [payLink, setPayLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [seconds, setSeconds] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const paidRef = useRef(false);

  /* liste des pays fusionnée */
  const countries: CountryInfo[] = useMemo(() => {
    const map = new Map<string, CountryInfo>();
    for (const g of gateways) {
      for (const c of g.countries) {
        const existing = map.get(c.alpha3);
        if (existing) {
          existing.gw.push({
            id: g.id,
            label: g.label,
            enabled: g.enabled,
            operators: c.operators,
          });
        } else {
          map.set(c.alpha3, {
            alpha3: c.alpha3,
            alpha2: c.alpha2,
            name: c.name,
            dial: c.dial,
            currency: c.currency,
            decimals: c.decimals,
            gw: [{ id: g.id, label: g.label, enabled: g.enabled, operators: c.operators }],
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [gateways]);

  const current = countries.find((c) => c.alpha3 === country) ?? null;
  const enabledForCountry = current?.gw.filter((g) => g.enabled) ?? [];
  
  /* chargement des passerelles (une seule fois, cache module) */
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/payments/providers");
        const data = (await res.json()) as { gateways?: GatewayInfo[] };
        if (data.gateways) {
          CACHED_GATEWAYS.length = 0;
          CACHED_GATEWAYS.push(...data.gateways);
          setGateways(data.gateways);
        }
      } catch {
        /* la modale affichera « passerelles indisponibles » */
      }
    })();
  }, []);

  /* dérivés au rendu (pas d'effet) : passerelle/opérateur par défaut
     quand le pays change ; montant local calculé directement. */
  const effectiveGateway: GatewayId | "" = enabledForCountry.some((g) => g.id === gateway)
    ? gateway
    : enabledForCountry[0]?.id ?? "";
  const gwInfo = enabledForCountry.find((g) => g.id === effectiveGateway) ?? null;
  const effectiveOperator =
    gwInfo && gwInfo.operators.some((o) => o.code === operator)
      ? operator
      : gwInfo?.operators[0]?.code ?? "";
  const localAmount = current
    ? xafToLocal(request?.amountXAF ?? 0, current.currency, current.decimals)
    : "";
  const activeGw = gwInfo;
  
  /* chronomètre d'attente : l'abonnement au timer est un système externe ;
     la remise à zéro se fait au moment du passage en attente (initiate). */
  useEffect(() => {
    if (phase !== "pending") return;
    timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [phase]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  /* polling du statut : le serveur re-vérifie auprès de la passerelle
     à CHAQUE requête, puis remplit (achat / premium). */
  const pollStatus = useCallback(
    async (id: string) => {
      try {
        const token = (await fbIdToken()) ?? "";
        const res = await fetch(`/api/payments/status/${id}`, {
          headers: token ? { "x-avy-idtoken": token } : {},
        });
        if (!res.ok) return; // transitoire : on continue de poller
        const data = (await res.json()) as {
          status?: string;
          payLink?: string;
          failureReason?: string;
          fulfilled?: { ok?: boolean; error?: string };
        };
        if (data.status === "paid" && !paidRef.current) {
          paidRef.current = true;
          stopPolling();
          setPhase("done");
          try {
            await request?.onPaid();
          } catch {
            /* le callback gère ses propres erreurs d'UI */
          }
          return;
        }
        if (data.status === "failed" || data.status === "expired" || data.status === "rejected") {
          stopPolling();
          setPhase("error");
          setErrorMsg(
            data.failureReason ||
              (data.status === "expired"
                ? "Le paiement a expiré (24 h). Relancez un nouveau paiement."
                : "Le paiement a échoué. Vérifiez votre solde Mobile Money puis réessayez.")
          );
        }
      } catch {
        /* réseau : nouvelle tentative au tick suivant */
      }
    },
    [request, stopPolling]
  );

  const startPolling = useCallback(
    (id: string) => {
      stopPolling();
      void pollStatus(id);
      pollRef.current = setInterval(() => void pollStatus(id), 5000);
    },
    [pollStatus, stopPolling]
  );

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);



  /* ---------- initiation ---------- */
  const initiate = async () => {
    if (!request) return;
    if (!user || user.kind !== "firebase") {
      toast({
        title: "Compte requis",
        description: "Connectez-vous avec un compte AVYLISTEN vérifié pour payer.",
        variant: "destructive",
      });
      return;
    }
    if (!activeGw) {
      toast({
        title: "Passerelle indisponible",
        description: "Aucune passerelle configurée pour ce pays. Contactez l'administrateur.",
        variant: "destructive",
      });
      return;
    }
    if (activeGw?.id === "pawapay" && msisdn.replace(/[^0-9]/g, "").length < 8) {
      toast({
        title: "Numéro requis",
        description: `Saisissez votre numéro Mobile Money (format +${current?.dial}…).`,
        variant: "destructive",
      });
      return;
    }
    setPhase("init");
    setErrorMsg("");
    try {
      const token = (await fbIdToken()) ?? "";
      const res = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-avy-idtoken": token } : {}),
        },
        body: JSON.stringify({
          kind: request.kind,
          gateway: activeGw?.id ?? "",
          country,
          operator,
          msisdn: activeGw?.id === "pawapay" ? msisdn.replace(/[^0-9]/g, "") : undefined,
          ebookId: request.ebookId,
          ebookTitle: request.title,
          priceXAF: request.amountXAF,
          promoCode: request.promoCode ?? null,
          period: request.period,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        paymentId?: string;
        payLink?: string;
        amountLocal?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.paymentId) {
        setPhase("error");
        setErrorMsg(data.error || "L'initiation a échoué. Réessayez.");
        return;
      }
      setPaymentId(data.paymentId);
      if (data.payLink) setPayLink(data.payLink);
      setSeconds(0);
      setPhase("pending");
      startPolling(data.paymentId);
      if (activeGw?.id === "fapshi" && data.payLink) {
        // le lien FAPSHI s'ouvre dans un nouvel onglet ; la modale poursuit
        // le suivi. Certains navigateurs bloquent window.open asynchrone :
        // on affiche aussi un bouton.
        window.open(data.payLink, "_blank", "noopener,noreferrer");
      }
    } catch (e) {
      setPhase("error");
      setErrorMsg(e instanceof Error ? e.message : "Réseau indisponible.");
    }
  };

  if (!request) return null;

  const price = request.amountXAF;
  const noGateways = countries.length === 0;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && phase !== "init") { stopPolling(); onClose(); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto avy-scroll max-w-md">
        {phase === "done" ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <CheckCircle2 className="size-14 text-emerald-500" />
            <div>
              <p className="text-lg font-semibold">Paiement confirmé</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                {request.kind === "premium"
                  ? "Votre plan Premium est actif. Merci de votre confiance !"
                  : `« ${request.title} » est disponible dans « Mes achats », prêt à être écouté.`}
              </p>
            </div>
            <Button onClick={() => { stopPolling(); onClose(); }} className="gap-1.5">
              Continuer <ArrowRight className="size-4" />
            </Button>
          </div>
        ) : phase === "error" ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <AlertTriangle className="size-12 text-amber-500" />
            <div>
              <p className="text-lg font-semibold">Paiement interrompu</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">{errorMsg}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => { setPhase("form"); setPaymentId(null); setPayLink(null); }}
              >
                Réessayer
              </Button>
              <Button variant="ghost" onClick={() => { stopPolling(); onClose(); }}>
                Fermer
              </Button>
            </div>
          </div>
        ) : phase === "pending" ? (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <Loader2 className="size-12 animate-spin text-primary" />
            <div>
              <p className="text-lg font-semibold">
                {activeGw?.id === "fapshi" ? "Complétez le paiement" : "Validez sur votre téléphone"}
              </p>
              <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted-foreground">
                {activeGw?.id === "fapshi"
                  ? "Le lien FAPSHI s'est ouvert dans un nouvel onglet. Suivi automatique en cours…"
                  : `Un prompt a été envoyé sur votre téléphone ${current?.name ? `(${current.name})` : ""}. Saisissez votre code PIN Mobile Money pour valider le paiement.`}
              </p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
              </p>
              <p className="text-xs text-muted-foreground">
                Montant : {localAmount} {currencyLabel(current?.currency ?? "XAF")} ≈ {formatXAF(price)}
              </p>
            </div>
            {payLink && (
              <Button variant="outline" className="gap-1.5" asChild>
                <a href={payLink} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4" /> Ouvrir le lien de paiement
                </a>
              </Button>
            )}
            <Button
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => { stopPolling(); onClose(); }}
            >
              <Timer className="mr-1 size-4" /> Annuler le suivi
            </Button>
            <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
              Le suivi se poursuit automatiquement. Si vous fermez cette fenêtre, le paiement
              reste actif {activeGw?.id === "fapshi" ? "24 h" : "quelques minutes"} ; il sera
              confirmé à votre prochaine visite.
            </p>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Smartphone className="size-5 text-primary" /> Paiement Mobile Money
              </DialogTitle>
              <DialogDescription>
                {request.kind === "premium" ? "Abonnement AVYLISTEN Premium" : `« ${request.title} »`} —{" "}
                <span className="font-semibold text-foreground">{formatXAF(price)}</span>
              </DialogDescription>
            </DialogHeader>

            {noGateways ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
                <p className="font-medium">Aucune passerelle active</p>
                <p className="mt-1 text-muted-foreground">
                  FAPSHI et PAWAPAY ne sont pas encore configurés. L&apos;administrateur doit
                  renseigner les variables d&apos;environnement (voir PAYMENTS.md).
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* récap */}
                <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total à payer</span>
                    <span className="font-semibold text-primary">
                      {localAmount} {currencyLabel(current?.currency ?? "XAF")}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        ≈ {formatXAF(price)}
                      </span>
                    </span>
                  </div>
                  {request.promoCode && (
                    <p className="mt-1 text-right text-xs text-emerald-600">
                      Code {request.promoCode} appliqué à la confirmation.
                    </p>
                  )}
                </div>

                {/* pays */}
                <div className="space-y-1.5">
                  <Label htmlFor="pay-country" className="flex items-center gap-1.5">
                    <MapPin className="size-3.5" /> Pays
                  </Label>
                  <div className="relative">
                    <select
                      id="pay-country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background pl-3 pr-9 text-sm outline-none focus:border-primary"
                    >
                      {countries.map((c) => (
                        <option key={c.alpha3} value={c.alpha3}>
                          {c.name} (+{c.dial})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </div>

                {/* passerelle */}
                {enabledForCountry.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Passerelle</Label>
                    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(2, enabledForCountry.length)}, 1fr)` }}>
                      {enabledForCountry.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setGateway(g.id)}
                          className={cn(
                            "rounded-xl border p-3 text-left transition-colors",
                            gateway === g.id
                              ? "border-primary bg-primary/10"
                              : "border-border hover:border-primary/40"
                          )}
                        >
                          <span className="block text-sm font-semibold">{g.label}</span>
                          <span className="block text-xs text-muted-foreground">
                            {current?.currency} · {g.operators.map((o) => o.label.split(" ")[0]).join(", ")}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* opérateur */}
                {activeGw && activeGw.operators.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Opérateur Mobile Money</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {activeGw.operators.map((o) => (
                        <button
                          key={o.code}
                          type="button"
                          onClick={() => setOperator(o.code)}
                          className={cn(
                            "rounded-xl border p-2.5 text-xs font-medium transition-colors",
                            operator === o.code
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border hover:border-primary/40"
                          )}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* numéro (PAWAPAY) */}
                {activeGw?.id === "pawapay" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="pay-msisdn">Numéro Mobile Money</Label>
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                        +{current?.dial}
                      </span>
                      <Input
                        id="pay-msisdn"
                        inputMode="tel"
                        placeholder="6XX XX XX XX"
                        value={msisdn}
                        onChange={(e) => setMsisdn(e.target.value)}
                        aria-label="Numéro Mobile Money"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Le numéro doit correspondre à l&apos;opérateur choisi ({activeGw.operators.find((o) => o.code === effectiveOperator)?.label}).
                    </p>
                  </div>
                )}

                {activeGw?.id === "fapshi" && (
                  <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                    FAPSHI génère un lien de paiement sécurisé : il s&apos;ouvre dans un nouvel onglet
                    (MTN MoMo / Orange Money, Cameroun). Le statut est suivi automatiquement ici.
                  </p>
                )}

                <Button className="w-full gap-1.5" onClick={initiate} disabled={phase === "init" || !activeGw}>
                  {phase === "init" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Smartphone className="size-4" />
                  )}
                  Payer {localAmount} {currencyLabel(current?.currency ?? "XAF")}
                </Button>
                <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                  Paiement réel via {activeGw?.label ?? "—"} · mobile money · votre numéro
                  n&apos;est utilisé que pour cette transaction.
                </p>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
