"use client";

// AVYLISTEN — Espace administrateur : tableau de bord, gestion des clés API
// des moteurs TTS payants, gestion de la marketplace (ebooks en vente),
// codes promo et suivi des ventes.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApp } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import {
  verifyAdminCredentials,
} from "@/lib/admin-config";
import {
  fsListUsers,
  fsSetUserPlan,
  type UserProfileInfo,
} from "@/lib/firebase";
import {
  fetchEBooks,
  fetchEBookContent,
  saveEBook,
  deleteEBook,
  toggleEBookPublished,
  toggleEBookFeatured,
  fetchAllPurchases,
  listPromoCodes,
  savePromoCode,
  deletePromoCode,
  formatXAF,
  COVER_COLORS,
  EBOOK_CATEGORIES,
  type EBook,
  type Purchase,
  type PromoCode,
  type EBookDraft,
} from "@/lib/marketplace";
import { ENGINE_MAP, PAID_API_ENGINES, type EngineId } from "@/lib/tts-engines";
import { parseDocument } from "@/lib/document-parsers";
import {
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  Percent,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Unlock,
  UserRound,
  Users,
  FileUp,
} from "lucide-react";

/* ==================================================================== */
/* Porte d'entrée : connexion admin                                      */
/* ==================================================================== */

export function AdminView() {
  const user = useApp((s) => s.user);
  const adminSecret = useApp((s) => s.adminSecret);
  const setAdminSecret = useApp((s) => s.setAdminSecret);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const isAdminAccount = !!user && user.isAdmin;

  // déjà connecté avec le compte admin + secret en session → tableau de bord
  if (isAdminAccount && adminSecret) {
    return <AdminDashboard secret={adminSecret} />;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Renseignez l'e-mail et le mot de passe administrateur.");
      return;
    }
    setBusy(true);
    const res = await verifyAdminCredentials(email.trim(), password);
    setBusy(false);
    if (res.ok && res.session) {
      setAdminSecret(res.session);
      toast({ title: "Bienvenue, Administrateur 👑", description: "Espace déverrouillé." });
    } else {
      setError(res.error ?? "Identifiants incorrects.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-12 sm:px-6">
      <Card className="border-primary/30 shadow-lg">
        <CardContent className="p-6 sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10">
              <ShieldCheck className="size-8 text-primary" />
            </div>
            <h1 className="mt-4 text-xl font-bold">Espace administrateur</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Accès réservé au compte AVY Digital Business.
            </p>
          </div>

          {!isAdminAccount && (
            <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed">
              <p className="flex items-center gap-1.5 font-medium">
                <Lock className="size-3.5" /> Connexion au compte admin requise
              </p>
              <p className="mt-1 text-muted-foreground">
                Connectez-vous d&apos;abord avec le compte administrateur
                (avydigitalbusiness@gmail.com) via la page de connexion, puis
                revenez sur cet écran pour déverrouiller l&apos;espace.
              </p>
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">E-mail administrateur</Label>
              <Input
                id="admin-email"
                type="email"
                autoComplete="username"
                placeholder="avydigitalbusiness@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-password">Mot de passe administrateur</Label>
              <div className="relative">
                <Input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? "Masquer" : "Afficher"}
                >
                  <Unlock className="size-4" />
                </button>
              </div>
            </div>
            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}
            <Button type="submit" className="w-full gap-2" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              Déverrouiller l&apos;espace admin
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

/* ==================================================================== */
/* Tableau de bord                                                       */
/* ==================================================================== */

function AdminDashboard({ secret }: { secret: string }) {
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const refreshPaidEngines = useApp((s) => s.refreshPaidEngines);
  const { toast } = useToast();

  const [tab, setTab] = useState("overview");
  const [ebooks, setEbooks] = useState<EBook[] | null>(null);
  const [purchases, setPurchases] = useState<Purchase[] | null>(null);
  const [promos, setPromos] = useState<PromoCode[] | null>(null);
  const [keysInfo, setKeysInfo] = useState<Record<string, KeyInfo> | null>(null);
  const [editingEbook, setEditingEbook] = useState<EBookDraft & { id?: string } | null>(null);
  const [deletingEbook, setDeletingEbook] = useState<EBook | null>(null);
  const [deletingPromo, setDeletingPromo] = useState<PromoCode | null>(null);
  const [newPromo, setNewPromo] = useState({ code: "", percentOff: 10 });
  const [users, setUsers] = useState<UserProfileInfo[] | null>(null);

  interface KeyInfo {
    engine: string;
    status: "active" | "error" | "unverified";
    maskedKey?: string;
    label?: string;
    region?: string;
    lastError?: string;
    verifiedAt?: number;
  }

  const loadAll = useCallback(async () => {
    const [eb, pu, pr, us] = await Promise.all([
      fetchEBooks(true),
      fetchAllPurchases(),
      listPromoCodes(),
      fsListUsers(),
    ]);
    setEbooks(eb);
    setPurchases(pu);
    setPromos(pr);
    setUsers(us);
  }, []);

  const loadKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/keys", {
        headers: { "x-avy-admin": secret },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { keys?: KeyInfo[] };
      const map: Record<string, KeyInfo> = {};
      for (const k of data.keys ?? []) map[k.engine] = k;
      setKeysInfo(map);
    } catch {
      /* ignoré */
    }
  }, [secret]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial (données externes)
  useEffect(() => { void loadAll(); void loadKeys(); }, [loadAll, loadKeys]);

  /* ---------- stats ---------- */
  const stats = useMemo(() => {
    const totalRevenue = (purchases ?? [])
      .filter((p) => p.status === "paid")
      .reduce((s, p) => s + p.amountXAF, 0);
    const uniqueBuyers = new Set((purchases ?? []).map((p) => p.uid)).size;
    const activeKeys = Object.values(keysInfo ?? {}).filter((k) => k.status === "active").length;
    return {
      ebooks: ebooks?.length ?? 0,
      published: ebooks?.filter((e) => e.published).length ?? 0,
      purchases: purchases?.length ?? 0,
      totalRevenue,
      uniqueBuyers,
      activeKeys,
      totalKeys: PAID_API_ENGINES.length,
    };
  }, [ebooks, purchases, keysInfo]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* en-tête */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            <ShieldCheck className="size-7 text-primary" /> Espace administrateur
          </h1>
          <p className="mt-1 text-muted-foreground">
            {user?.name} — <span className="font-medium text-primary">{user?.email}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className="gap-1 bg-amber-500/90 text-[10px] font-bold text-black">
            <Crown className="size-3" /> Admin · Premium illimité
          </Badge>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { loadAll(); loadKeys(); }}>
            <RefreshCw className="size-4" /> Actualiser
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-3 sm:grid-cols-5">
          <TabsTrigger value="overview" className="gap-1.5">
            <TrendingUp className="size-4" /> <span className="hidden sm:inline">Vue d&apos;ensemble</span>
          </TabsTrigger>
          <TabsTrigger value="tts" className="gap-1.5">
            <KeyRound className="size-4" /> <span className="hidden sm:inline">Moteurs TTS</span>
          </TabsTrigger>
          <TabsTrigger value="market" className="gap-1.5">
            <Store className="size-4" /> <span className="hidden sm:inline">Marketplace</span>
          </TabsTrigger>
          <TabsTrigger value="sales" className="gap-1.5">
            <ShoppingBag className="size-4" /> <span className="hidden sm:inline">Ventes &amp; promos</span>
          </TabsTrigger>
          <TabsTrigger value="users" className="gap-1.5">
            <Users className="size-4" /> <span className="hidden sm:inline">Utilisateurs</span>
          </TabsTrigger>
        </TabsList>

        {/* ============ VUE D'ENSEMBLE ============ */}
        <TabsContent value="overview" className="mt-6 space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              icon={<BookOpen className="size-4 text-primary" />}
              label="Ebooks en boutique"
              value={String(stats.ebooks)}
              sub={`${stats.published} publiés`}
            />
            <StatCard
              icon={<ShoppingBag className="size-4 text-primary" />}
              label="Ventes"
              value={String(stats.purchases)}
              sub={`${stats.uniqueBuyers} client${stats.uniqueBuyers > 1 ? "s" : ""}`}
            />
            <StatCard
              icon={<TrendingUp className="size-4 text-primary" />}
              label="Revenus cumulés"
              value={formatXAF(stats.totalRevenue)}
            />
            <StatCard
              icon={<KeyRound className="size-4 text-primary" />}
              label="Moteurs TTS payants"
              value={`${stats.activeKeys}/${stats.totalKeys}`}
              sub="clés actives"
            />
          </div>

          {/* raccourcis */}
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={() => setTab("tts")}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10">
                  <KeyRound className="size-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Ajouter une clé TTS</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {stats.activeKeys > 0
                      ? `${stats.activeKeys} moteur(s) premium déjà actif(s)`
                      : "OpenAI, ElevenLabs, Azure, Google"}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={() => { setTab("market"); setEditingEbook({ title: "", author: "", description: "", category: EBOOK_CATEGORIES[0], priceXAF: 1000, language: "fr", format: "pdf", content: "", published: true }); }}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10">
                  <Plus className="size-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Mettre un ebook en vente</p>
                  <p className="truncate text-xs text-muted-foreground">Ajouter au catalogue</p>
                </div>
              </CardContent>
            </Card>
            <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={() => navigate("library")}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10">
                  <Sparkles className="size-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Toutes fonctions Premium</p>
                  <p className="truncate text-xs text-muted-foreground">Aucune limite sur ce compte</p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* dernières ventes */}
          <Card>
            <CardContent className="p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <TrendingUp className="size-4 text-primary" /> Dernières ventes
              </h3>
              {purchases === null ? (
                <Skeleton className="h-20 w-full" />
              ) : purchases.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aucune vente pour le moment. Publiez un ebook dans la marketplace
                  pour commencer à vendre.
                </p>
              ) : (
                <div className="space-y-2">
                  {purchases.slice(0, 5).map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{p.ebookTitle}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {p.userEmail} ·{" "}
                          {new Date(p.purchasedAt).toLocaleDateString("fr-FR")}
                        </p>
                      </div>
                      <Badge variant="secondary">{formatXAF(p.amountXAF)}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============ MOTEURS TTS PAYANTS ============ */}
        <TabsContent value="tts" className="mt-6 space-y-6">
          <Card className="border-primary/30 bg-primary/5">
            <CardContent className="p-4 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <Sparkles className="size-4 text-primary" /> Canal d&apos;implémentation TTS payant
              </p>
              <p className="mt-1 leading-relaxed text-muted-foreground">
                Collez ci-dessous la clé API d&apos;un fournisseur : AVYLISTEN la teste
                immédiatement (synthèse réelle d&apos;un court texte), puis active
                automatiquement le moteur et ses voix dans toute l&apos;application.
                Les clés sont stockées côté serveur et ne sont jamais exposées aux
                utilisateurs.
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            {PAID_API_ENGINES.map((engineId) => (
              <TtsKeyCard
                key={engineId}
                engineId={engineId}
                info={keysInfo?.[engineId] ?? null}
                secret={secret}
                onSaved={async () => {
                  await loadKeys();
                  await refreshPaidEngines();
                }}
              />
            ))}
          </div>
        </TabsContent>

        {/* ============ MARKETPLACE ============ */}
        <TabsContent value="market" className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Catalogue d&apos;ebooks</h2>
              <p className="text-sm text-muted-foreground">
                Ajoutez et mettez en vente vos ebooks et documents.
              </p>
            </div>
            <Button
              className="gap-1.5"
              onClick={() =>
                setEditingEbook({
                  title: "",
                  author: "",
                  description: "",
                  category: EBOOK_CATEGORIES[0],
                  priceXAF: 1000,
                  language: "fr",
                  format: "pdf",
                  content: "",
                  published: true,
                })
              }
            >
              <Plus className="size-4" /> Nouvel ebook
            </Button>
          </div>

          {ebooks === null ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          ) : ebooks.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                <Store className="size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Aucun ebook dans le catalogue. Ajoutez votre premier ebook pour
                  ouvrir la boutique.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {ebooks.map((eb) => (
                <Card key={eb.id}>
                  <CardContent className="flex flex-wrap items-center gap-4 p-4">
                    <div
                      className={`flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${eb.coverColor} text-2xl`}
                    >
                      {eb.coverEmoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate font-semibold">{eb.title}</h3>
                        {eb.featured && (
                          <Badge className="gap-1 bg-amber-400/95 text-[10px] font-bold text-black">
                            <Star className="size-3" /> À la une
                          </Badge>
                        )}
                        {!eb.published && (
                          <Badge variant="outline" className="text-[10px]">
                            Brouillon
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {eb.category} · {formatXAF(eb.priceXAF)} · {eb.salesCount} vente
                        {eb.salesCount > 1 ? "s" : ""} ·{" "}
                        {eb.charCount
                          ? `${(eb.charCount / 1000).toFixed(1)}k caractères`
                          : "contenu à migrer"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={eb.featured ? "Retirer de la une" : "Mettre à la une"}
                        onClick={async () => {
                          await toggleEBookFeatured(eb.id, !eb.featured);
                          await loadAll();
                        }}
                      >
                        <Star className={`size-4 ${eb.featured ? "fill-amber-400 text-amber-400" : ""}`} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={eb.published ? "Dépublier" : "Publier"}
                        onClick={async () => {
                          await toggleEBookPublished(eb.id, !eb.published);
                          await loadAll();
                        }}
                      >
                        {eb.published ? <BadgeCheck className="size-4 text-emerald-500" /> : <Lock className="size-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Modifier"
                        onClick={() =>
                          setEditingEbook({
                            id: eb.id,
                            title: eb.title,
                            author: eb.author,
                            description: eb.description,
                            category: eb.category,
                            priceXAF: eb.priceXAF,
                            compareAtXAF: eb.compareAtXAF,
                            language: eb.language,
                            pages: eb.pages,
                            format: eb.format,
                            content: "", // chargé juste après depuis la sous-collection
                            coverColor: eb.coverColor,
                            coverEmoji: eb.coverEmoji,
                            published: eb.published,
                            featured: eb.featured,
                          })
                        }
                      >
                        <Tag className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Supprimer"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDeletingEbook(eb)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ============ VENTES & PROMOS ============ */}
        <TabsContent value="sales" className="mt-6 space-y-6">
          {/* codes promo */}
          <Card>
            <CardContent className="p-4 sm:p-5">
              <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
                <Percent className="size-4 text-primary" /> Codes promo
              </h3>
              <p className="mb-4 text-xs text-muted-foreground">
                Créez des codes de réduction applicables à l&apos;achat d&apos;un ebook.
              </p>
              <div className="flex flex-wrap gap-2">
                <Input
                  className="max-w-[180px]"
                  placeholder="CODE"
                  value={newPromo.code}
                  onChange={(e) => setNewPromo({ ...newPromo, code: e.target.value.toUpperCase() })}
                  aria-label="Nouveau code promo"
                />
                <Input
                  className="max-w-[120px]"
                  type="number"
                  min={1}
                  max={100}
                  placeholder="%"
                  value={newPromo.percentOff || ""}
                  onChange={(e) => setNewPromo({ ...newPromo, percentOff: Number(e.target.value) })}
                  aria-label="Pourcentage de remise"
                />
                <Button
                  className="gap-1.5"
                  onClick={async () => {
                    if (!newPromo.code.trim()) return;
                    const res = await savePromoCode({
                      code: newPromo.code,
                      percentOff: newPromo.percentOff,
                    });
                    if (res.ok) {
                      toast({ title: `Code ${newPromo.code} créé` });
                      setNewPromo({ code: "", percentOff: 10 });
                      await loadAll();
                    } else {
                      toast({ title: "Code invalide", description: res.error, variant: "destructive" });
                    }
                  }}
                >
                  <Plus className="size-4" /> Créer
                </Button>
              </div>

              {promos === null ? (
                <Skeleton className="mt-4 h-16 w-full" />
              ) : promos.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">Aucun code promo actif.</p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  {promos.map((p) => (
                    <div
                      key={p.code}
                      className="flex items-center gap-2 rounded-full border border-border bg-muted/40 py-1 pl-3 pr-1 text-sm"
                    >
                      <Tag className="size-3.5 text-primary" />
                      <span className="font-mono font-semibold">{p.code}</span>
                      <span className="text-muted-foreground">-{p.percentOff}%</span>
                      <span className="text-xs text-muted-foreground">
                        {p.maxUses === null ? `${p.uses} util.` : `${p.uses}/${p.maxUses}`}
                      </span>
                      <button
                        className="rounded-full p-1 text-muted-foreground hover:text-destructive"
                        aria-label={`Supprimer ${p.code}`}
                        onClick={() => setDeletingPromo(p)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* toutes les ventes */}
          <Card>
            <CardContent className="p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <ShoppingBag className="size-4 text-primary" /> Historique des ventes
              </h3>
              {purchases === null ? (
                <Skeleton className="h-24 w-full" />
              ) : purchases.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune vente enregistrée.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="pb-2 pr-3 font-medium">Ebook</th>
                        <th className="pb-2 pr-3 font-medium">Client</th>
                        <th className="pb-2 pr-3 font-medium">Montant</th>
                        <th className="pb-2 font-medium">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {purchases.map((p) => (
                        <tr key={p.id} className="border-b border-border/50 last:border-0">
                          <td className="max-w-[220px] truncate py-2 pr-3 font-medium">{p.ebookTitle}</td>
                          <td className="max-w-[180px] truncate py-2 pr-3 text-muted-foreground">
                            {p.userEmail}
                          </td>
                          <td className="py-2 pr-3">{formatXAF(p.amountXAF)}</td>
                          <td className="py-2 text-muted-foreground">
                            {new Date(p.purchasedAt).toLocaleDateString("fr-FR")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        {/* ============ UTILISATEURS ============ */}
        <TabsContent value="users" className="mt-6 space-y-6">
          <Card>
            <CardContent className="p-4 sm:p-5">
              <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
                <Users className="size-4 text-primary" /> Comptes utilisateurs
              </h3>
              <p className="mb-4 text-xs text-muted-foreground">
                {users === null
                  ? "Chargement…"
                  : `${users.length} compte${users.length > 1 ? "s" : ""} · ${
                      users.filter((u) => u.plan === "premium").length
                    } Premium`}
              </p>

              {users === null ? (
                <Skeleton className="h-24 w-full" />
              ) : users.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aucun profil trouvé. Les profils apparaissent lorsque les
                  utilisateurs synchronisent leur bibliothèque (Firestore activé).
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="pb-2 pr-3 font-medium">Utilisateur</th>
                        <th className="pb-2 pr-3 font-medium">Plan</th>
                        <th className="pb-2 pr-3 font-medium">Dernière activité</th>
                        <th className="pb-2 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.uid} className="border-b border-border/50 last:border-0">
                          <td className="max-w-[240px] py-2 pr-3">
                            <p className="truncate font-medium">{u.displayName || u.email || u.uid}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {u.email || "e-mail non synchronisé"}
                            </p>
                          </td>
                          <td className="py-2 pr-3">
                            {u.plan === "premium" ? (
                              <Badge className="gap-1 bg-amber-500/90 text-[10px] font-bold text-black">
                                <Crown className="size-3" /> Premium
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-[10px]">
                                Gratuit
                              </Badge>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-xs text-muted-foreground">
                            {u.updatedAt
                              ? new Date(u.updatedAt).toLocaleDateString("fr-FR")
                              : "—"}
                          </td>
                          <td className="py-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={async () => {
                                const next = u.plan === "premium" ? "free" : "premium";
                                const ok = await fsSetUserPlan(u.uid, next);
                                if (ok) {
                                  toast({
                                    title: next === "premium" ? "Premium accordé" : "Premium retiré",
                                    description: u.email || u.uid,
                                  });
                                  await loadAll();
                                } else {
                                  toast({
                                    title: "Échec",
                                    description: "Vérifiez les règles Firestore (accès admin).",
                                    variant: "destructive",
                                  });
                                }
                              }}
                            >
                              {u.plan === "premium" ? (
                                <>
                                  <UserRound className="size-3.5" /> Retirer Premium
                                </>
                              ) : (
                                <>
                                  <Crown className="size-3.5" /> Donner Premium
                                </>
                              )}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* modale édition d'ebook */}
      {editingEbook && (
        <EbookEditDialog
          draft={editingEbook}
          onClose={() => setEditingEbook(null)}
          onSaved={async () => {
            setEditingEbook(null);
            await loadAll();
          }}
        />
      )}

      {/* confirmations */}
      <AlertDialog open={!!deletingEbook} onOpenChange={(o) => !o && setDeletingEbook(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {deletingEbook?.title} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;ebook sera retiré de la boutique. Les achats déjà effectués restent
              accessibles aux acheteurs. Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (deletingEbook) {
                  await deleteEBook(deletingEbook.id);
                  await loadAll();
                }
                setDeletingEbook(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletingPromo} onOpenChange={(o) => !o && setDeletingPromo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le code {deletingPromo?.code} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Il ne pourra plus être utilisé à l&apos;achat.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (deletingPromo) {
                  await deletePromoCode(deletingPromo.code);
                  await loadAll();
                }
                setDeletingPromo(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ==================================================================== */
/* Carte d'un moteur TTS payant                                          */
/* ==================================================================== */

function TtsKeyCard({
  engineId,
  info,
  secret,
  onSaved,
}: {
  engineId: EngineId;
  info: { status: string; maskedKey?: string; label?: string; region?: string; lastError?: string; verifiedAt?: number } | null;
  secret: string;
  onSaved: () => void | Promise<void>;
}) {
  const { toast } = useToast();
  const engine = ENGINE_MAP[engineId];
  const [apiKey, setApiKey] = useState("");
  const [region, setRegion] = useState(info?.region ?? "francecentral");
  const [label, setLabel] = useState(info?.label ?? "");
  const [busy, setBusy] = useState(false);

  const isActive = info?.status === "active";

  const save = async () => {
    if (!apiKey.trim()) {
      toast({
        title: "Clé manquante",
        description: "Collez d'abord la clé API du fournisseur.",
        variant: "destructive",
      });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-avy-admin": secret,
        },
        body: JSON.stringify({
          engine: engineId,
          apiKey: apiKey.trim(),
          region: engineId === "azure" ? region : undefined,
          label: label || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        hint?: string;
      };
      if (data.ok) {
        toast({
          title: `Moteur ${engine.short} activé 🎉`,
          description: data.message,
        });
        setApiKey("");
        await onSaved();
      } else {
        toast({
          title: `Clé ${engine.short} refusée`,
          description: (data.error ?? "") + (data.hint ? ` — ${data.hint}` : ""),
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Erreur réseau",
        description: "Impossible de contacter le serveur.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await fetch(`/api/admin/keys?engine=${engineId}`, {
        method: "DELETE",
        headers: { "x-avy-admin": secret },
      });
      toast({ title: `Clé ${engine.short} supprimée`, description: "Le moteur est désactivé." });
      await onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className={isActive ? "border-emerald-500/40" : ""}>
      <CardContent className="p-4 sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-semibold">{engine.providerLabel}</h3>
              <Badge
                className={
                  isActive
                    ? "gap-1 bg-emerald-500/90 text-[10px] font-bold text-black"
                    : "gap-1 text-[10px] font-bold"
                }
                variant={isActive ? undefined : "secondary"}
              >
                {isActive ? (
                  <>
                    <CheckCircle2 className="size-3" /> Actif
                  </>
                ) : info?.status === "error" ? (
                  "Erreur"
                ) : (
                  "Non configuré"
                )}
              </Badge>
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{engine.description}</p>
          </div>
        </div>

        {info?.maskedKey && (
          <p className="mb-2 rounded-lg bg-muted/50 px-2.5 py-1.5 font-mono text-xs text-muted-foreground">
            {info.maskedKey}
            {info.verifiedAt
              ? ` · vérifiée le ${new Date(info.verifiedAt).toLocaleDateString("fr-FR")}`
              : ""}
          </p>
        )}
        {info?.status === "error" && info.lastError && (
          <p className="mb-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
            {info.lastError}
          </p>
        )}

        <div className="space-y-2.5">
          <div className="space-y-1">
            <Label htmlFor={`key-${engineId}`} className="text-xs">
              Clé API {engineId === "gcloud" ? "(JSON du service account)" : ""}
            </Label>
            <div className="relative">
              <Textarea
                id={`key-${engineId}`}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  engineId === "gcloud"
                    ? '{ "type": "service_account", "client_email": "…", "private_key": "…" }'
                    : engineId === "azure"
                      ? "clé d'abonnement Azure Speech"
                      : "sk-…"
                }
                className={`pr-10 font-mono text-xs ${engineId === "gcloud" ? "min-h-[90px]" : "min-h-[44px]"}`}
                autoComplete="off"
              />
            </div>
          </div>

          {engineId === "azure" && (
            <div className="space-y-1">
              <Label htmlFor={`region-${engineId}`} className="text-xs">
                Région Azure
              </Label>
              <Input
                id={`region-${engineId}`}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="francecentral"
                className="font-mono text-xs"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="gap-1.5" onClick={save} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              {info?.maskedKey ? "Remplacer la clé" : "Ajouter et activer"}
            </Button>
            {info?.maskedKey && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={remove} disabled={busy}>
                <Trash2 className="size-4" /> Supprimer
              </Button>
            )}
            <a
              href={engine.providerSite}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center px-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Obtenir une clé
            </a>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            La clé est testée par une synthèse réelle puis stockée sur le serveur —
            jamais dans le navigateur des utilisateurs.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

/* ==================================================================== */
/* Modale création / édition d'ebook                                     */
/* ==================================================================== */

function legacyContentMissing(): boolean { return false; }

function EbookEditDialog({
  draft,
  onClose,
  onSaved,
}: {
  draft: EBookDraft & { id?: string; compareAtXAF?: number; pages?: number; coverColor?: string; coverEmoji?: string; featured?: boolean };
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [loadingContent, setLoadingContent] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

   
  useEffect(() => setForm(draft), [draft]);

  // à l'ouverture d'un ebook existant : charger le texte intégral
  // depuis la sous-collection protégée (le document public n'en a plus)
  useEffect(() => {
    if (!draft.id || form.content) return;
    setLoadingContent(true);
    fetchEBookContent(draft.id, null)
      .then(({ text, ok }) => {
        if (ok && text) setForm((f) => ({ ...f, content: text }));
        else if (legacyContentMissing()) setForm((f) => ({ ...f, content: f.content }));
      })
      .finally(() => setLoadingContent(false));
     
  }, [draft.id]);

  const charCount = form.content.length;
  const contentReady = !!form.content || loadingContent;
  const words = form.content.trim() ? form.content.trim().split(/\s+/).length : 0;

  const save = async () => {
    if (!form.title.trim()) {
      toast({ title: "Le titre est obligatoire.", variant: "destructive" });
      return;
    }
    if (!form.content.trim()) {
      toast({
        title: "Contenu requis",
        description: "Collez le texte complet de l'ebook (nécessaire pour la lecture audio).",
        variant: "destructive",
      });
      return;
    }
    setBusy(true);
    const res = await saveEBook(
      {
        title: form.title,
        author: form.author,
        description: form.description,
        category: form.category,
        priceXAF: form.priceXAF,
        compareAtXAF: form.compareAtXAF,
        language: form.language,
        pages: form.pages,
        format: form.format,
        content: form.content,
        coverColor: form.coverColor,
        coverEmoji: form.coverEmoji,
        published: form.published,
        featured: form.featured,
      },
      form.id
    );
    setBusy(false);
    if (res.ok) {
      toast({
        title: form.id ? "Ebook mis à jour" : "Ebook ajouté au catalogue",
        description: form.published
          ? "Il est visible dans la boutique."
          : "Il reste en brouillon (non visible en boutique).",
      });
      await onSaved();
    } else {
      toast({ title: "Échec de l'enregistrement", description: res.error, variant: "destructive" });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{form.id ? "Modifier l'ebook" : "Mettre un ebook en vente"}</DialogTitle>
          <DialogDescription>
            Le texte complet permettra aux acheteurs d&apos;écouter l&apos;ebook en audio
            (Text-To-Speech) et de le télécharger.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="eb-title">Titre *</Label>
            <Input
              id="eb-title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Ex : Le guide de la liberté financière"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eb-author">Auteur</Label>
            <Input
              id="eb-author"
              value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
              placeholder="Ex : Alvin Yinkou"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="eb-desc">Description</Label>
            <Textarea
              id="eb-desc"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Un résumé attrayant affiché sur la fiche de l'ebook…"
              rows={2}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eb-cat">Catégorie</Label>
            <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
              <SelectTrigger id="eb-cat">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EBOOK_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eb-lang">Langue</Label>
            <Select value={form.language} onValueChange={(v) => setForm({ ...form, language: v })}>
              <SelectTrigger id="eb-lang">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fr">Français</SelectItem>
                <SelectItem value="en">Anglais</SelectItem>
                <SelectItem value="es">Espagnol</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eb-price">Prix (FCFA) *</Label>
            <Input
              id="eb-price"
              type="number"
              min={0}
              value={form.priceXAF}
              onChange={(e) => setForm({ ...form, priceXAF: Number(e.target.value) })}
            />
            <p className="text-[11px] text-muted-foreground">0 = gratuit</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eb-compare">Prix barré (optionnel)</Label>
            <Input
              id="eb-compare"
              type="number"
              min={0}
              value={form.compareAtXAF ?? ""}
              onChange={(e) =>
                setForm({ ...form, compareAtXAF: e.target.value ? Number(e.target.value) : undefined })
              }
              placeholder="Ex : 5000"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eb-emoji">Emoji de couverture</Label>
            <div className="flex flex-wrap gap-1.5">
              {["📘", "📗", "📕", "💼", "💰", "🚀", "🧠", "🌱", "✨", "🎓"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={`flex size-9 items-center justify-center rounded-lg border text-lg transition-colors ${
                    (form.coverEmoji ?? "📘") === emoji
                      ? "border-primary bg-primary/10"
                      : "border-border hover:border-primary/40"
                  }`}
                  onClick={() => setForm({ ...form, coverEmoji: emoji })}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Couleur de couverture</Label>
            <div className="flex flex-wrap gap-1.5">
              {COVER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Couleur ${c}`}
                  className={`h-9 w-9 rounded-lg bg-gradient-to-br ${c} ${
                    (form.coverColor ?? COVER_COLORS[0]) === c
                      ? "ring-2 ring-primary ring-offset-2 ring-offset-background"
                      : ""
                  }`}
                  onClick={() => setForm({ ...form, coverColor: c })}
                />
              ))}
            </div>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="eb-content">Texte complet de l&apos;ebook *</Label>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => fileRef.current?.click()}
                >
                  <FileUp className="size-4" /> Importer un fichier
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.markdown,.html,.htm,.rtf"
                  className="hidden"
                  aria-hidden="true"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setLoadingContent(true);
                    try {
                      const parsed = await parseDocument(file, () => null);
                      if (parsed.text.trim()) {
                        setForm((f) => ({ ...f, content: parsed.text.trim() }));
                        if (!form.title) {
                          setForm((f) => ({ ...f, title: file.name.replace(/\.[^.]+$/, "") }));
                        }
                        toast({
                          title: "Fichier importé",
                          description: `${parsed.text.length.toLocaleString("fr-FR")} caractères extraits.`,
                        });
                      } else {
                        toast({ title: "Aucun texte trouvé dans ce fichier.", variant: "destructive" });
                      }
                    } catch (err) {
                      toast({
                        title: "Import impossible",
                        description: err instanceof Error ? err.message : "Fichier illisible.",
                        variant: "destructive",
                      });
                    } finally {
                      setLoadingContent(false);
                    }
                  }}
                />
              </div>
            </div>
            <Textarea
              id="eb-content"
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Collez ici l'intégralité du texte de l'ebook…"
              rows={8}
              className="font-mono text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              {charCount.toLocaleString("fr-FR")} caractères · {words.toLocaleString("fr-FR")} mots ·
              environ {Math.max(1, Math.round(words / 160))} pages estimées
            </p>
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch
              id="eb-published"
              checked={form.published}
              onCheckedChange={(v) => setForm({ ...form, published: v })}
            />
            <Label htmlFor="eb-published">Publié en boutique (visible des visiteurs)</Label>
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch
              id="eb-featured"
              checked={!!form.featured}
              onCheckedChange={(v) => setForm({ ...form, featured: v })}
            />
            <Label htmlFor="eb-featured">Mettre à la une</Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button onClick={save} disabled={busy} className="gap-1.5">
            {busy && <Loader2 className="size-4 animate-spin" />}
            {form.id ? "Enregistrer" : "Mettre en vente"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ==================================================================== */
/* Petite carte de statistique                                           */
/* ==================================================================== */

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          {icon}
          <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
        </div>
        <p className="mt-2 text-xl font-bold sm:text-2xl">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}
