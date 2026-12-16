"use client";

// AVYLISTEN — Bibliothèque : liste des documents, statistiques, quota, statut cloud

import { useMemo, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
} from "recharts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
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
import { useApp, effectiveUserPlan, todayKey, type DocMeta } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { getLimits, proMinutesLeft } from "@/lib/plans";
import { formatDuration } from "@/lib/text-processing";
import { FORMAT_LABELS } from "@/lib/document-parsers";
import {
  BookOpen,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudOff,
  Cloud,
  FileText,
  Flame,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Target,
  Trash2,
  Timer,
  TrendingUp,
  Upload,
} from "lucide-react";

const FORMAT_COLORS: Record<string, string> = {
  pdf: "bg-red-500/10 text-red-600 dark:text-red-400",
  docx: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  txt: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
  md: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  html: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  rtf: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  paste: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
  url: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  ocr: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  ebook: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
};

function formatIcon(f: string) {
  return FORMAT_COLORS[f] ?? "bg-muted text-muted-foreground";
}

export function LibraryView() {
  const user = useApp((s) => s.user);
  const docs = useApp((s) => s.docs);
  const navigate = useApp((s) => s.navigate);
  const deleteDocument = useApp((s) => s.deleteDocument);
  const renameDocument = useApp((s) => s.renameDocument);
  const cloudStatus = useApp((s) => s.cloudStatus);
  const usage = useApp((s) => s.usage);
  const stats = useApp((s) => s.stats);
  const setDailyGoal = useApp((s) => s.setDailyGoal);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"recent" | "title" | "progress">("recent");
  const [renaming, setRenaming] = useState<DocMeta | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<DocMeta | null>(null);

  const plan = effectiveUserPlan(user);
  const limits = getLimits(plan);
  const proLeft = proMinutesLeft(usage, plan);

  /* ---------- statistiques d'écoute (7 derniers jours) ---------- */
  const last7 = useMemo(() => {
    const out: { day: string; minutes: number; label: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const secs = stats.byDay[key] ?? 0;
      out.push({
        day: key,
        minutes: Math.round(secs / 60),
        label: d.toLocaleDateString("fr-FR", { weekday: "short" }),
      });
    }
    return out;
  }, [stats.byDay]);

  const todayMinutes = Math.round((stats.byDay[todayKey()] ?? 0) / 60);
  const goalPct = Math.min(100, Math.round((todayMinutes / stats.dailyGoalMinutes) * 100));

  const filtered = useMemo(() => {
    let list = [...docs];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.fileName.toLowerCase().includes(q)
      );
    }
    if (sort === "title") list.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    else if (sort === "progress")
      list.sort((a, b) => (b.progress?.percent ?? 0) - (a.progress?.percent ?? 0));
    else list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return list;
  }, [docs, search, sort]);

  const totalListened = docs.reduce((s, d) => s + (d.progress?.listenedSeconds ?? 0), 0);
  const completedCount = docs.filter((d) => d.progress?.completed).length;
  const quotaUsed = limits.maxDocs ? Math.min(docs.length, limits.maxDocs) : docs.length;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* en-tête */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Bonjour {user?.name?.split(" ")[0] ?? ""},
          </h1>
          <p className="mt-1 text-muted-foreground">
            Que voulez-vous écouter aujourd&apos;hui ?
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => navigate("upload")} className="gap-2">
            <Plus className="size-4" /> Ajouter un document
          </Button>
        </div>
      </div>

      {/* bandeau statut cloud + quota */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className={
            cloudStatus === "online"
              ? "gap-1.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "gap-1.5"
          }
        >
          {cloudStatus === "online" ? (
            <>
              <Cloud className="size-3.5" /> Cloud synchronisé (Firebase)
            </>
          ) : cloudStatus === "checking" ? (
            <>Vérification du cloud…</>
          ) : (
            <>
              <CloudOff className="size-3.5" /> Stockage local sur cet appareil
            </>
          )}
        </Badge>
        {plan === "free" && (
          <>
            <Badge variant="outline" className="gap-1.5">
              <BookOpen className="size-3.5" />
              {quotaUsed} / {limits.maxDocs} documents
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <Timer className="size-3.5" />
              {proLeft} min de voix PRO
            </Badge>
          </>
        )}
        {plan === "premium" && (
          <Badge variant="outline" className="gap-1.5 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
            <CheckCircle2 className="size-3.5" /> Premium actif
          </Badge>
        )}
      </div>

      {/* statistiques */}
      <div className="mb-8 grid grid-cols-3 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-muted-foreground">
              <BookOpen className="size-4 text-primary" />
              <span className="text-xs font-medium uppercase tracking-wide sm:text-sm">Documents</span>
            </div>
            <p className="mt-2 text-2xl font-bold sm:text-3xl">{docs.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="size-4 text-primary" />
              <span className="text-xs font-medium uppercase tracking-wide sm:text-sm">Temps d&apos;écoute</span>
            </div>
            <p className="mt-2 text-2xl font-bold sm:text-3xl">{formatDuration(totalListened)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-2 text-muted-foreground">
              <CheckCircle2 className="size-4 text-primary" />
              <span className="text-xs font-medium uppercase tracking-wide sm:text-sm">Terminés</span>
            </div>
            <p className="mt-2 text-2xl font-bold sm:text-3xl">{completedCount}</p>
          </CardContent>
        </Card>
      </div>

      {/* objectif du jour + série + graphique */}
      <div className="mb-8 grid gap-3 sm:gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Target className="size-4 text-primary" />
                <span className="text-xs font-medium uppercase tracking-wide sm:text-sm">
                  Objectif du jour
                </span>
              </div>
              <Badge
                variant="outline"
                className={
                  goalPct >= 100
                    ? "gap-1.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "gap-1.5"
                }
              >
                {goalPct >= 100 ? <Check className="size-3" /> : null}
                {todayMinutes} / {stats.dailyGoalMinutes} min
              </Badge>
            </div>
            <Progress value={goalPct} className="mt-3 h-2" aria-label={`Objectif du jour ${goalPct}%`} />
            <div className="mt-3 flex items-center gap-3">
              <Slider
                className="flex-1"
                value={[stats.dailyGoalMinutes]}
                min={5}
                max={120}
                step={5}
                onValueChange={([v]) => setDailyGoal(v)}
                aria-label="Régler l'objectif quotidien (minutes)"
              />
              <span className="w-24 text-right text-xs text-muted-foreground">
                {stats.dailyGoalMinutes} min/jour
              </span>
            </div>
          </CardContent>
        </Card>
        <Card className={stats.streak >= 3 ? "border-amber-500/40 bg-amber-500/5" : undefined}>
          <CardContent className="flex h-full items-center gap-4 p-4 sm:p-5">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-amber-500/15">
              <Flame className="size-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold leading-none">
                {stats.streak}
                <span className="ml-1 text-sm font-medium text-muted-foreground">
                  jour{stats.streak > 1 ? "s" : ""}
                </span>
              </p>
              <p className="mt-1 text-xs leading-tight text-muted-foreground">
                {stats.streak >= 3
                  ? "Excellente régularité, continuez !"
                  : stats.streak >= 1
                    ? "Série en cours : écoutez demain pour la garder."
                    : "Écoutez aujourd'hui pour démarrer une série."}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-8">
        <CardContent className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-muted-foreground">
              <TrendingUp className="size-4 text-primary" />
              <span className="text-xs font-medium uppercase tracking-wide sm:text-sm">
                Écoute des 7 derniers jours
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              {last7.reduce((s, d) => s + d.minutes, 0)} min au total
            </span>
          </div>
          <div className="h-28 sm:h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                <ChartTooltip
                  cursor={{ fill: "hsl(var(--muted))" }}
                  formatter={(value: number) => [`${value} min`, "Écoute"]}
                />
                <Bar dataKey="minutes" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* barre de recherche + tri */}
      {docs.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un document…"
              className="pl-9"
              aria-label="Rechercher un document"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-1.5">
                {sort === "recent" ? "Récents" : sort === "title" ? "Titre A-Z" : "Progression"}
                <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setSort("recent")}>Récents</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSort("title")}>Titre A-Z</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSort("progress")}>Progression</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* liste / vide */}
      {docs.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center sm:p-16">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10">
              <Upload className="size-7 text-primary" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">Votre bibliothèque est vide</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                Importez votre premier PDF, document Word ou fichier texte : AVYLISTEN extrait le
                texte et le transforme en lecture audio.
              </p>
            </div>
            <Button onClick={() => navigate("upload")} className="gap-2">
              <Plus className="size-4" /> Ajouter mon premier document
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
          {filtered.map((doc) => {
            const percent = doc.progress?.completed ? 100 : doc.progress?.percent ?? 0;
            const remaining = Math.max(0, Math.round(doc.estMinutes * (1 - percent / 100)));
            return (
              <Card key={doc.id} className="group transition-shadow hover:shadow-md">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-xs font-bold uppercase ${formatIcon(doc.format)}`}
                    >
                      {doc.format === "md" ? "MD" : doc.format.slice(0, 3)}
                    </div>
                    <div className="min-w-0 flex-1 cursor-pointer" onClick={() => navigate("player", doc.id)}>
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-semibold group-hover:text-primary">
                          {doc.title}
                        </h3>
                        {doc.progress?.completed && (
                          <Badge className="gap-1 bg-emerald-500/90 text-[10px] text-black">
                            <Check className="size-3" /> Terminé
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {FORMAT_LABELS[doc.format]} · {doc.wordCount.toLocaleString("fr-FR")} mots ·{" "}
                        {doc.estMinutes} min {remaining < doc.estMinutes && !doc.progress?.completed && `· reste ${remaining} min`}
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Progress value={percent} className="h-1.5 flex-1" aria-label={`Progression ${percent}%`} />
                        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">
                          {percent}%
                        </span>
                      </div>
                      {doc.bookmarks?.length > 0 && (
                        <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <BookMarked className="size-3" /> {doc.bookmarks.length} marque-page
                          {doc.bookmarks.length > 1 ? "s" : ""}
                        </p>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="shrink-0"
                          aria-label={`Options pour ${doc.title}`}
                        >
                          <MoreVertical className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => {
                            setRenaming(doc);
                            setRenameValue(doc.title);
                          }}
                          className="gap-2"
                        >
                          <Pencil className="size-4" /> Renommer
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="gap-2"
                          onClick={() => {
                            useApp.getState().saveDocProgress(
                              doc.id,
                              { blockIndex: 0, listenedSeconds: 0, completed: false, percent: 0 },
                              { completed: false }
                            );
                            toast({ title: "Progression réinitialisée", description: doc.title });
                          }}
                        >
                          <RotateCcw className="size-4" /> Réinitialiser la progression
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="gap-2 text-destructive focus:text-destructive"
                          onClick={() => setDeleting(doc)}
                        >
                          <Trash2 className="size-4" /> Supprimer
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button
                      size="icon"
                      className="shrink-0 rounded-full"
                      aria-label={percent > 0 ? `Continuer ${doc.title}` : `Écouter ${doc.title}`}
                      onClick={() => navigate("player", doc.id)}
                    >
                      <Play className="size-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {/* carte d'ajout */}
          {(!limits.maxDocs || docs.length < limits.maxDocs) && (
            <button
              onClick={() => navigate("upload")}
              className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
              aria-label="Ajouter un document"
            >
              <Plus className="size-8" />
              <span className="text-sm font-medium">Ajouter un document</span>
            </button>
          )}
        </div>
      )}

      {/* quota plein */}
      {limits.maxDocs !== null && docs.length >= limits.maxDocs && (
        <Card className="mt-4 border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="text-sm">
              <p className="font-medium">Limite du plan gratuit atteinte ({limits.maxDocs} documents)</p>
              <p className="text-muted-foreground">
                Passez à Premium pour importer autant de documents que vous voulez.
              </p>
            </div>
            <Button size="sm" onClick={() => setUpgradeOpen(true)}>
              Passer à Premium
            </Button>
          </CardContent>
        </Card>
      )}

      {/* modale renommage */}
      <Dialog
        open={!!renaming}
        onOpenChange={(o) => {
          if (!o) setRenaming(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Renommer le document</DialogTitle>
            <DialogDescription>Un titre clair, pour le retrouver facilement.</DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            placeholder="Nouveau titre"
            aria-label="Nouveau titre"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRenaming(null)}>
              Annuler
            </Button>
            <Button
              onClick={() => {
                if (renaming && renameValue.trim()) {
                  renameDocument(renaming.id, renameValue.trim());
                  toast({ title: "Document renommé" });
                }
                setRenaming(null);
              }}
            >
              Enregistrer
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* confirmation suppression */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce document ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {deleting?.title} » sera définitivement retiré de votre bibliothèque locale
              {cloudStatus === "online" ? " et du cloud" : ""}. Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleting) {
                  deleteDocument(deleting.id);
                  toast({ title: "Document supprimé", description: deleting.title });
                }
                setDeleting(null);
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
