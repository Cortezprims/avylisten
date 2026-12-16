"use client";

// AVYLISTEN — Marketplace / Boutique d'ebooks : catalogue public (visiteurs
// non connectés bienvenus), recherche, catégories, fiche détaillée, achat
// (redirection vers l'authentification si nécessaire), mes achats.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useApp } from "@/lib/store";
import { PayModal, type PayRequest } from "@/components/app/pay-modal";
import { useToast } from "@/hooks/use-toast";
import {
  fetchEBooks,
  fetchEBookContent,
  fetchMyPurchases,
  purchaseEBook,
  getPromoCode,
  formatXAF,
  priceInEUR,
  type EBook,
  type Purchase,
  type PromoCode,
  EBOOK_CATEGORIES,
} from "@/lib/marketplace";
import {
  segmentText,
  textStats,
} from "@/lib/text-processing";
import { v4 as uuidv4 } from "uuid";
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  CloudOff,
  CreditCard,
  Download,
  Headphones,
  Loader2,
  Lock,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  Tag,
  Trash2,
  Volume2,
} from "lucide-react";

/* ==================================================================== */
/* Vue boutique                                                          */
/* ==================================================================== */

export function MarketplaceView() {
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const marketEbookId = useApp((s) => s.marketEbookId);
  const openMarketEbook = useApp((s) => s.openMarketEbook);
  const addDocument = useApp((s) => s.addDocument);
  const { toast } = useToast();

  const [ebooks, setEbooks] = useState<EBook[] | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [sort, setSort] = useState<"recent" | "price-asc" | "price-desc" | "popular">("recent");
  const [checkout, setCheckout] = useState<EBook | null>(null);

  const loadEbooks = useCallback(async () => {
    const list = await fetchEBooks();
    setEbooks(list);
  }, []);

  const loadPurchases = useCallback(async () => {
    if (!user || user.kind !== "firebase") {
      setPurchases([]);
      return;
    }
    setPurchases(await fetchMyPurchases(user.uid));
  }, [user]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial (données externes)
  useEffect(() => { void loadEbooks(); }, [loadEbooks]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial (données externes)
  useEffect(() => { void loadPurchases(); }, [loadPurchases]);

  const ownedIds = useMemo(
    () => new Set(purchases.map((p) => p.ebookId)),
    [purchases]
  );

  const detail = useMemo(
    () => ebooks?.find((e) => e.id === marketEbookId) ?? null,
    [ebooks, marketEbookId]
  );

  const filtered = useMemo(() => {
    if (!ebooks) return [];
    let list = [...ebooks];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.author.toLowerCase().includes(q) ||
          (e.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    }
    if (category !== "all") list = list.filter((e) => e.category === category);
    if (sort === "price-asc") list.sort((a, b) => a.priceXAF - b.priceXAF);
    else if (sort === "price-desc") list.sort((a, b) => b.priceXAF - a.priceXAF);
    else if (sort === "popular") list.sort((a, b) => b.salesCount - a.salesCount);
    else list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }, [ebooks, search, category, sort]);

  /* ---------- fiche détaillée ---------- */
  if (detail) {
    return (
      <EbookDetailView
        ebook={detail}
        owned={ownedIds.has(detail.id)}
        onBack={() => useApp.setState({ marketEbookId: null })}
        onBuy={() => setCheckout(detail)}
      />
    );
  }

  /* ---------- catalogue ---------- */
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="-ml-2" onClick={goBack} aria-label="Retour">
              <ArrowLeft className="size-5" />
            </Button>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              <Store className="mr-2 inline size-7 text-primary" />
              Boutique AVYLISTEN
            </h1>
          </div>
          <p className="mt-1 text-muted-foreground">
            Ebooks et documents sélectionnés, prêts à être écoutés en audio.
          </p>
        </div>
        {user && (
          <Button variant="outline" className="gap-2" onClick={() => navigate("purchases")}>
            <ShoppingBag className="size-4" />
            Mes achats {purchases.length > 0 && `(${purchases.length})`}
          </Button>
        )}
      </div>

      {!user && (
        <Card className="mb-6 border-primary/30 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="text-sm">
                <p className="font-medium">Parcourez librement, achetez avec un compte</p>
                <p className="text-muted-foreground">
                  La consultation est libre. Pour acheter un ebook, créez un compte gratuit en 30 secondes.
                </p>
              </div>
            </div>
            <Button size="sm" onClick={() => navigate("auth")} className="gap-1.5">
              Créer mon compte
            </Button>
          </CardContent>
        </Card>
      )}

      {/* recherche + filtres */}
      <div className="mb-6 flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un ebook, un auteur…"
            className="pl-9"
            aria-label="Rechercher un ebook"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-[190px]" aria-label="Catégorie">
            <SelectValue placeholder="Catégorie" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes catégories</SelectItem>
            {EBOOK_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
          <SelectTrigger className="w-[160px]" aria-label="Trier">
            <SelectValue placeholder="Trier" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Nouveautés</SelectItem>
            <SelectItem value="popular">Meilleures ventes</SelectItem>
            <SelectItem value="price-asc">Prix croissant</SelectItem>
            <SelectItem value="price-desc">Prix décroissant</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* catalogue */}
      {ebooks === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <Skeleton className="h-32 w-full rounded-xl" />
                <Skeleton className="mt-3 h-5 w-3/4" />
                <Skeleton className="mt-2 h-4 w-1/2" />
                <Skeleton className="mt-3 h-9 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center sm:p-16">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10">
              <BookOpen className="size-7 text-primary" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">
                {ebooks.length === 0 ? "La boutique ouvre bientôt" : "Aucun résultat"}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {ebooks.length === 0
                  ? "L'équipe AVYLISTEN prépare une sélection d'ebooks à écouter. Revenez très vite !"
                  : "Essayez d'autres mots-clés ou changez de catégorie."}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((eb) => {
            const owned = ownedIds.has(eb.id);
            const discount =
              eb.compareAtXAF && eb.compareAtXAF > eb.priceXAF
                ? Math.round((1 - eb.priceXAF / eb.compareAtXAF) * 100)
                : 0;
            return (
              <Card key={eb.id} className="group flex flex-col transition-shadow hover:shadow-md">
                <CardContent className="flex flex-1 flex-col p-4 sm:p-5">
                  {/* couverture */}
                  <button
                    className="relative mb-3 flex h-36 w-full items-center justify-center rounded-xl bg-gradient-to-br text-5xl transition-transform group-hover:scale-[1.02]"
                    style={{}}
                    onClick={() => openMarketEbook(eb.id)}
                    aria-label={`Voir ${eb.title}`}
                  >
                    <span className={`absolute inset-0 rounded-xl bg-gradient-to-br ${eb.coverColor ?? "from-emerald-500 to-teal-700"} opacity-90`} />
                    <span className="relative z-10 drop-shadow-lg">{eb.coverEmoji ?? "📘"}</span>
                    {eb.featured && (
                      <Badge className="absolute left-2 top-2 z-10 gap-1 bg-amber-400/95 text-[10px] font-bold text-black">
                        <Star className="size-3" /> À la une
                      </Badge>
                    )}
                    {discount > 0 && (
                      <Badge className="absolute right-2 top-2 z-10 bg-rose-500/95 text-[10px] font-bold text-white">
                        -{discount}%
                      </Badge>
                    )}
                  </button>

                  <h3 className="truncate font-semibold group-hover:text-primary">{eb.title}</h3>
                  <p className="truncate text-xs text-muted-foreground">par {eb.author}</p>
                  <p className="mt-1.5 line-clamp-2 min-h-[2.4em] text-xs text-muted-foreground/90">
                    {eb.description}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary" className="text-[10px]">{eb.category}</Badge>
                    {eb.pages ? (
                      <Badge variant="outline" className="text-[10px]">{eb.pages} pages</Badge>
                    ) : null}
                    <Badge variant="outline" className="gap-1 text-[10px]">
                      <Headphones className="size-3" /> Audio prêt
                    </Badge>
                  </div>

                  <div className="mt-auto pt-3">
                    <div className="flex items-baseline gap-2">
                      <span className="text-lg font-bold text-primary">
                        {eb.priceXAF === 0 ? "Gratuit" : formatXAF(eb.priceXAF)}
                      </span>
                      {eb.compareAtXAF && eb.compareAtXAF > eb.priceXAF && (
                        <span className="text-xs text-muted-foreground line-through">
                          {formatXAF(eb.compareAtXAF)}
                        </span>
                      )}
                    </div>
                    {eb.priceXAF > 0 && (
                      <p className="text-[11px] text-muted-foreground">≈ {priceInEUR(eb.priceXAF)}</p>
                    )}
                    {owned ? (
                      <Button
                        variant="secondary"
                        className="mt-2 w-full gap-1.5"
                        onClick={() => navigate("purchases")}
                      >
                        <CheckCircle2 className="size-4" /> Possédé — Mes achats
                      </Button>
                    ) : (
                      <Button className="mt-2 w-full gap-1.5" onClick={() => openMarketEbook(eb.id)}>
                        <ShoppingCart className="size-4" /> Voir la fiche
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* modale de paiement — key : état réinitialisé à chaque ebook */}
      <CheckoutDialog
        key={checkout?.id ?? "none"}
        ebook={checkout}
        user={user}
        onClose={() => setCheckout(null)}
        onDone={async () => {
          setCheckout(null);
          await loadPurchases();
          navigate("purchases");
        }}
      />
    </div>
  );
}

/* ==================================================================== */
/* Fiche détaillée d'un ebook                                            */
/* ==================================================================== */

function EbookDetailView({
  ebook,
  owned,
  onBack,
  onBuy,
}: {
  ebook: EBook;
  owned: boolean;
  onBack: () => void;
  onBuy: () => void;
}) {
  const navigate = useApp((s) => s.navigate);
  // statistiques depuis les métadonnées (jamais du contenu intégral,
  // qui n'est pas présent dans le document public)
  const stats = useMemo(() => {
    if (ebook.wordCount || ebook.estMinutes) {
      return {
        wordCount: ebook.wordCount ?? 0,
        estMinutes: ebook.estMinutes ?? Math.max(1, Math.round((ebook.charCount ?? 0) / 900)),
        charCount: ebook.charCount ?? 0,
      };
    }
    // ebook ancien sans métadonnées : estimation depuis l'aperçu
    const fallback = textStats(ebook.preview);
    return {
      wordCount: Math.max(fallback.wordCount, ebook.preview.split(/\s+/).length),
      estMinutes: Math.max(1, Math.round(fallback.estMinutes * 4)),
      charCount: fallback.charCount * 4,
    };
  }, [ebook]);
  const estMinutes = Math.max(1, stats.estMinutes);
  const discount =
    ebook.compareAtXAF && ebook.compareAtXAF > ebook.priceXAF
      ? Math.round((1 - ebook.priceXAF / ebook.compareAtXAF) * 100)
      : 0;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <Button variant="ghost" size="sm" className="mb-4 -ml-2 gap-1.5" onClick={onBack}>
        <ArrowLeft className="size-4" /> Retour à la boutique
      </Button>

      <Card>
        <CardContent className="p-5 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row">
            {/* couverture */}
            <div className="mx-auto sm:mx-0">
              <div
                className={`relative flex h-64 w-48 items-center justify-center rounded-2xl bg-gradient-to-br ${ebook.coverColor ?? "from-emerald-500 to-teal-700"} text-7xl shadow-lg`}
              >
                <span className="drop-shadow-xl">{ebook.coverEmoji ?? "📘"}</span>
                {ebook.featured && (
                  <Badge className="absolute -right-2 top-2 gap-1 bg-amber-400/95 text-[10px] font-bold text-black">
                    <Star className="size-3" /> À la une
                  </Badge>
                )}
              </div>
            </div>

            {/* infos */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{ebook.category}</Badge>
                <Badge variant="outline" className="gap-1">
                  <Volume2 className="size-3" /> Lecture audio incluse
                </Badge>
                {ebook.salesCount > 0 && (
                  <Badge variant="outline" className="gap-1">
                    <BadgeCheck className="size-3" /> {ebook.salesCount} vente
                    {ebook.salesCount > 1 ? "s" : ""}
                  </Badge>
                )}
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{ebook.title}</h1>
              <p className="mt-1 text-muted-foreground">par {ebook.author}</p>
              <p className="mt-4 leading-relaxed text-muted-foreground">{ebook.description}</p>

              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="text-lg font-bold">{stats.wordCount.toLocaleString("fr-FR")}</p>
                  <p className="text-xs text-muted-foreground">mots</p>
                </div>
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="text-lg font-bold">{estMinutes} min</p>
                  <p className="text-xs text-muted-foreground">d&apos;écoute</p>
                </div>
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="text-lg font-bold">{ebook.language.toUpperCase()}</p>
                  <p className="text-xs text-muted-foreground">langue</p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-primary">
                      {ebook.priceXAF === 0 ? "Gratuit" : formatXAF(ebook.priceXAF)}
                    </span>
                    {discount > 0 && (
                      <>
                        <span className="text-sm text-muted-foreground line-through">
                          {formatXAF(ebook.compareAtXAF!)}
                        </span>
                        <Badge className="bg-rose-500/95 text-[10px] font-bold text-white">-{discount}%</Badge>
                      </>
                    )}
                  </div>
                  {ebook.priceXAF > 0 && (
                    <p className="text-xs text-muted-foreground">≈ {priceInEUR(ebook.priceXAF)}</p>
                  )}
                </div>
                {owned ? (
                  <Button variant="secondary" className="gap-1.5" onClick={() => navigate("purchases")}>
                    <CheckCircle2 className="size-4" /> Déjà dans mes achats
                  </Button>
                ) : (
                  <Button className="gap-1.5" onClick={onBuy}>
                    <ShoppingCart className="size-4" />
                    {ebook.priceXAF === 0 ? "Obtenir gratuitement" : "Acheter cet ebook"}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* aperçu */}
          {ebook.preview && (
            <div className="mt-8">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Aperçu gratuit
              </h2>
              <div className="avy-scroll max-h-64 overflow-y-auto rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
                {ebook.preview}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Achetez l&apos;ebook pour accéder à l&apos;intégralité du texte et à la lecture audio.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ==================================================================== */
/* Modale de paiement (checkout)                                         */
/* ==================================================================== */

export function CheckoutDialog({
  ebook,
  user,
  onClose,
  onDone,
}: {
  ebook: EBook | null;
  user: ReturnType<typeof useApp.getState>["user"];
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const navigate = useApp((s) => s.navigate);
  const { toast } = useToast();
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<PromoCode | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [method, setMethod] = useState<"mobile-money" | "card" | "wallet">("mobile-money");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"form" | "processing">("form");
  const [payRequest, setPayRequest] = useState<PayRequest | null>(null);

  if (!ebook) return null;

  // Utilisateur non connecté → redirection vers l'authentification
  if (!user) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="size-5 text-primary" /> Compte requis pour l&apos;achat
            </DialogTitle>
            <DialogDescription>
              Vous consultez la boutique en tant que visiteur. Pour acheter « {ebook.title} »,
              connectez-vous ou créez un compte gratuit — cela ne prend que 30 secondes.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button className="gap-1.5" onClick={() => { onClose(); navigate("auth"); }}>
              Se connecter / Créer un compte
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Continuer ma visite
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const finalPrice = promo
    ? Math.max(0, Math.round(ebook.priceXAF * (1 - promo.percentOff / 100)))
    : ebook.priceXAF;

  const applyPromo = async () => {
    setPromoError(null);
    if (!promoInput.trim()) return;
    const found = await getPromoCode(promoInput);
    if (found) {
      setPromo(found);
      toast({
        title: `Code ${found.code} appliqué`,
        description: `Remise de ${found.percentOff} % sur cet achat.`,
      });
    } else {
      setPromo(null);
      setPromoError("Code promo invalide, expiré ou déjà utilisé.");
    }
  };

  const pay = async () => {
    if (!user || user.kind !== "firebase") {
      toast({
        title: "Compte Firebase requis",
        description: "L'achat nécessite un compte AVYLISTEN vérifié (e-mail ou Google).",
        variant: "destructive",
      });
      return;
    }
    setBusy(true);
    setStep("processing");
    const res = await purchaseEBook({
      uid: user.uid,
      userEmail: user.email,
      userName: user.name,
      ebook,
      promoCode: promo?.code ?? null,
      paymentMethod: method,
    });
    setBusy(false);
    if (res.ok) {
      toast({
        title: "Achat confirmé 🎉",
        description: `« ${ebook.title} » est disponible dans vos achats, prêt à être écouté.`,
      });
      await onDone();
    } else {
      setStep("form");
      toast({
        title: "Achat impossible",
        description: res.error ?? "Une erreur est survenue.",
        variant: "destructive",
      });
    }
  };

  return (
    <>
      <PayModal request={payRequest} onClose={() => setPayRequest(null)} />
      <Dialog open onOpenChange={(o) => !o && !busy && !payRequest && onClose()}>
        <DialogContent className="max-w-md">
          {step === "processing" ? (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <Loader2 className="size-10 animate-spin text-primary" />
            <div>
              <p className="font-semibold">Paiement en cours…</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {method === "mobile-money"
                  ? "Validez la transaction sur votre téléphone Mobile Money."
                  : method === "card"
                    ? "Autorisation bancaire en cours…"
                    : "Débit du portefeuille AVYLISTEN…"}
              </p>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CreditCard className="size-5 text-primary" /> Finaliser l&apos;achat
              </DialogTitle>
              <DialogDescription>
                « {ebook.title} » — {ebook.author}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {/* récap prix */}
              <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Prix</span>
                  <span>{formatXAF(ebook.priceXAF)}</span>
                </div>
                {promo && (
                  <div className="mt-1 flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span className="inline-flex items-center gap-1">
                      <Tag className="size-3" /> Code {promo.code} (-{promo.percentOff} %)
                    </span>
                    <span>-{formatXAF(ebook.priceXAF - finalPrice)}</span>
                  </div>
                )}
                <div className="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
                  <span>Total à payer</span>
                  <span className="text-primary">{formatXAF(finalPrice)}</span>
                </div>
                {finalPrice > 0 && (
                  <p className="mt-1 text-right text-xs text-muted-foreground">
                    ≈ {priceInEUR(finalPrice)}
                  </p>
                )}
              </div>

              {/* code promo */}
              <div className="space-y-1.5">
                <Label htmlFor="promo">Code promo (optionnel)</Label>
                <div className="flex gap-2">
                  <Input
                    id="promo"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="EX : BIENVENUE10"
                    aria-label="Code promo"
                  />
                  <Button variant="outline" onClick={applyPromo}>
                    Appliquer
                  </Button>
                </div>
                {promoError && <p className="text-xs text-destructive">{promoError}</p>}
              </div>

              {/* méthode de paiement */}
              <div className="space-y-1.5">
                <Label>Méthode de paiement</Label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMethod("mobile-money")}
                    className={`rounded-xl border p-3 text-center text-xs font-medium transition-colors ${
                      method === "mobile-money"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    📱 Mobile Money
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod("card")}
                    className={`rounded-xl border p-3 text-center text-xs font-medium transition-colors ${
                      method === "card"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    💳 Carte
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod("wallet")}
                    className={`rounded-xl border p-3 text-center text-xs font-medium transition-colors ${
                      method === "wallet"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:border-primary/40"
                    }`}
                  >
                    👛 Portefeuille
                  </button>
                </div>
              </div>

              <Button className="w-full gap-1.5" onClick={pay} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {finalPrice === 0 ? "Obtenir gratuitement" : `Payer ${formatXAF(finalPrice)}`}
              </Button>
              <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                Paiement réel par Mobile Money (FAPSHI : Cameroun · PAWAPAY : 22 pays
                d&apos;Afrique). L&apos;ebook est ajouté à « Mes achats » dès la confirmation
                par la passerelle.
              </p>
            </div>
          </>
        )}
      </DialogContent>
      </Dialog>
    </>
  );
}

/* ==================================================================== */
/* Mes achats : bibliothèque d'ebooks achetés                            */
/* ==================================================================== */

export function PurchasesView() {
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const addDocument = useApp((s) => s.addDocument);
  const { toast } = useToast();

  const [purchases, setPurchases] = useState<Purchase[] | null>(null);
  const [ebooks, setEbooks] = useState<Map<string, EBook>>(new Map());
  const [importing, setImporting] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      // catalogue PUBLIC uniquement (plus de fuite des brouillons) ;
      // le contenu intégral est chargé à la demande, après contrôle d'achat
      const [purchasesList, published] = await Promise.all([
        fetchMyPurchases(user.uid),
        fetchEBooks(false),
      ]);
      setPurchases(purchasesList);
      setEbooks(new Map(published.map((e) => [e.id, e])));
    })();
  }, [user]);

  /** Importe l'ebook acheté dans la bibliothèque pour l'écoute TTS. */
  const importToLibrary = async (p: Purchase) => {
    const ebook = ebooks.get(p.ebookId);
    if (!ebook) {
      toast({
        title: "Ebook introuvable",
        description: "Le contenu de cet ebook n'est plus disponible.",
        variant: "destructive",
      });
      return;
    }
    setImporting(p.id);
    try {
      // contenu intégral : chargé uniquement pour l'acheteur (règles Firestore)
      const { text, ok, reason } = await fetchEBookContent(ebook.id, user?.uid ?? null);
      if (!ok || !text.trim()) {
        throw new Error(reason ?? "Contenu indisponible.");
      }
      const segmented = segmentText(text);
      const stats = textStats(text);
      const id = uuidv4();
      const now = Date.now();
      await addDocument({
        id,
        title: ebook.title,
        fileName: `${ebook.title}.${ebook.format === "epub-txt" ? "txt" : ebook.format}`,
        format: "ebook",
        charCount: stats.charCount,
        wordCount: stats.wordCount,
        estMinutes: stats.estMinutes,
        createdAt: now,
        updatedAt: now,
        progress: { blockIndex: 0, listenedSeconds: 0, completed: false, percent: 0 },
        bookmarks: [],
        blocks: segmented.blocks,
        fullText: text,
      });
      toast({
        title: "Ebook importé dans votre bibliothèque",
        description: `« ${ebook.title} » est prêt à être écouté.`,
      });
      navigate("library");
    } catch (e) {
      toast({
        title: "Import impossible",
        description:
          e instanceof Error
            ? e.message
            : "Une erreur est survenue lors de l'import (votre achat n'est peut-être pas encore enregistré).",
        variant: "destructive",
      });
    } finally {
      setImporting(null);
    }
  };

  /** Télécharge le contenu texte de l'ebook acheté. */
  const downloadEbook = async (p: Purchase) => {
    const ebook = ebooks.get(p.ebookId);
    if (!ebook) return;
    const { text, ok } = await fetchEBookContent(ebook.id, user?.uid ?? null);
    if (!ok || !text) {
      toast({
        title: "Contenu indisponible",
        description: "Le téléchargement nécessite un achat enregistré.",
        variant: "destructive",
      });
      return;
    }
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ebook.title.replace(/[\\/:*?"<>|]/g, "-")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast({ title: "Téléchargement lancé", description: ebook.title });
  };

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 text-center sm:px-6">
        <Lock className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 text-xl font-bold">Connectez-vous pour voir vos achats</h1>
        <Button className="mt-4" onClick={() => navigate("auth")}>
          Se connecter
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <Button variant="ghost" size="sm" className="mb-4 -ml-2 gap-1.5" onClick={goBack}>
        <ArrowLeft className="size-4" /> Retour
      </Button>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Mes achats</h1>
      <p className="mt-1 text-muted-foreground">
        Vos ebooks achetés : téléchargez-les ou importez-les dans votre bibliothèque pour
        une lecture audio immédiate.
      </p>

      {purchases === null ? (
        <div className="mt-6 space-y-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : purchases.length === 0 ? (
        <Card className="mt-6 border-dashed">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center sm:p-14">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10">
              <ShoppingBag className="size-7 text-primary" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">Aucun achat pour le moment</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                Rendez-vous dans la boutique pour découvrir les ebooks disponibles.
              </p>
            </div>
            <Button className="gap-2" onClick={() => navigate("marketplace")}>
              <Store className="size-4" /> Explorer la boutique
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-6 space-y-3">
          {purchases.map((p) => {
            const ebook = ebooks.get(p.ebookId);
            return (
              <Card key={p.id}>
                <CardContent className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                  <div
                    className={`flex size-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${ebook?.coverColor ?? "from-emerald-500 to-teal-700"} text-2xl`}
                  >
                    {ebook?.coverEmoji ?? "📘"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold">{p.ebookTitle}</h3>
                    <p className="text-xs text-muted-foreground">
                      Acheté le{" "}
                      {new Date(p.purchasedAt).toLocaleDateString("fr-FR", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}{" "}
                      · {formatXAF(p.amountXAF)}
                      {p.promoCode ? ` (code ${p.promoCode})` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadEbook(p)}>
                      <Download className="size-4" /> Télécharger
                    </Button>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      onClick={() => importToLibrary(p)}
                      disabled={importing === p.id}
                    >
                      {importing === p.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Headphones className="size-4" />
                      )}
                      Écouter en audio
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
