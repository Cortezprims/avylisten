"use client";

// AVYLISTEN — Paramètres : compte, statut cloud, préférences, données, CGU

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTheme } from "next-themes";
import { useApp, effectiveUserPlan } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { idbApproxSize, idbGetAllDocs } from "@/lib/idb";
import { fbSignOutUser } from "@/lib/firebase";
import { getLimits, proMinutesLeft, formatXAF, PLANS } from "@/lib/plans";
import { LANGS, ENGINES, VOICE_STYLES, PAID_API_ENGINES } from "@/lib/tts-engines";
import { formatDuration, formatBytes } from "@/lib/text-processing";
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Crown,
  Database,
  Download,
  FileJson,
  Gauge,
  Languages,
  Loader2,
  LogOut,
  Mic,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Type,
} from "lucide-react";

export function SettingsView() {
  const user = useApp((s) => s.user);
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const usage = useApp((s) => s.usage);
  const docs = useApp((s) => s.docs);
  const cloudStatus = useApp((s) => s.cloudStatus);
  const setCguOpen = useApp((s) => s.setCguOpen);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const clearAllDocuments = useApp((s) => s.clearAllDocuments);
  const signOutUser = useApp((s) => s.signOutUser);
  const navigate = useApp((s) => s.navigate);
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();

  const [checking, setChecking] = useState(false);
  const [storageSize, setStorageSize] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const plan = effectiveUserPlan(user);
  const paidEngines = useApp((s) => s.paidEngines);
  const limits = getLimits(plan);
  const proLeft = proMinutesLeft(usage, plan);

  const refreshCloud = async () => {
    setChecking(true);
    await useApp.getState().hydrateLibrary();
    setStorageSize(await idbApproxSize().catch(() => 0));
    setChecking(false);
    const status = useApp.getState().cloudStatus;
    toast({
      title: status === "online" ? "Cloud opérationnel" : "Cloud indisponible",
      description:
        status === "online"
          ? "Firebase répond : votre bibliothèque est synchronisée."
          : "Firebase Firestore ne répond pas (base non activée ou règles restrictives). Vos documents restent en stockage local.",
    });
  };

  const exportLibrary = async () => {
    setExporting(true);
    try {
      const all = await idbGetAllDocs();
      const data = {
        application: "AVYLISTEN",
        exportedAt: new Date().toISOString(),
        user: { name: user?.name, email: user?.email, plan, verified: !!user?.emailVerified },
        documents: all.map((d) => ({
          title: d.title,
          fileName: d.fileName,
          format: d.format,
          charCount: d.charCount,
          wordCount: d.wordCount,
          progress: d.progress,
          bookmarks: d.bookmarks,
          text: d.fullText,
        })),
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `avylisten-bibliotheque-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Bibliothèque exportée", description: `${all.length} documents sauvegardés en JSON.` });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Paramètres</h1>
        <p className="mt-1 text-muted-foreground">Compte, voix, confidentialité et données.</p>
      </div>

      {/* compte */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mon compte</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-xl font-bold text-primary">
              {user?.name?.[0]?.toUpperCase() ?? "?"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{user?.name}</p>
              <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {plan === "premium" ? (
                  <Badge className="gap-1 bg-amber-500/90 font-bold text-black">
                    <Crown className="size-3" /> Premium
                  </Badge>
                ) : (
                  <Badge variant="secondary">Plan gratuit</Badge>
                )}
                {user?.isAdmin && (
                  <Badge className="gap-1 bg-primary/15 font-bold text-primary">
                    Administrateur
                  </Badge>
                )}
                <Badge variant="outline" className="gap-1">
                  {user?.emailVerified ? "E-mail vérifié" : "Vérification en attente"}
                </Badge>
              </div>
            </div>
          </div>

          {plan === "free" && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <p className="text-sm font-medium">
                Premium — {formatXAF(PLANS.premium.priceMonthlyXAF)}/mois ou{" "}
                {formatXAF(PLANS.premium.priceYearlyXAF)}/an
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Documents illimités, toutes les voix PRO, Voicestudio complet (clonage, mélangeur IA), export audio, cloud.
                {proLeft !== null && ` Actuellement : ${proLeft} min de voix PRO restantes ce mois.`}
              </p>
              <Button size="sm" className="mt-3 gap-1.5" onClick={() => setUpgradeOpen(true)}>
                <Crown className="size-4" /> Passer à Premium
              </Button>
            </div>
          )}

          <Button
            variant="outline"
            className="gap-2 text-destructive hover:text-destructive"
            onClick={async () => {
              try {
                await fbSignOutUser();
              } catch {
                /* déjà déconnecté */
              }
              signOutUser();
              navigate("landing");
              toast({ title: "Déconnexion réussie" });
            }}
          >
            <LogOut className="size-4" /> Se déconnecter
          </Button>
        </CardContent>
      </Card>

      {/* statut cloud */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Statut du cloud (Firebase)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl border border-border p-3">
              {cloudStatus === "online" ? (
                <CheckCircle2 className="mt-0.5 size-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="mt-0.5 size-5 text-muted-foreground" />
              )}
              <div>
                <p className="text-sm font-medium">Authentification Firebase</p>
                <p className="text-xs text-muted-foreground">
                  Connecté avec succès ({user?.email}).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-border p-3">
              {cloudStatus === "online" ? (
                <Cloud className="mt-0.5 size-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="mt-0.5 size-5 text-muted-foreground" />
              )}
              <div>
                <p className="text-sm font-medium">Firestore (synchronisation)</p>
                <p className="text-xs text-muted-foreground">
                  {cloudStatus === "online"
                    ? "Bibliothèque synchronisée avec le cloud."
                    : cloudStatus === "checking"
                      ? "Vérification en cours…"
                      : "Non disponible — stockage local uniquement."}
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={refreshCloud} disabled={checking}>
              {checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Revérifier la connexion cloud
            </Button>
            {storageSize !== null && (
              <span className="text-xs text-muted-foreground">
                Stockage local : {formatBytes(storageSize)} ({docs.length} documents)
              </span>
            )}
          </div>
          {cloudStatus === "offline" && (
            <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">Pour activer le cloud sur votre projet Firebase :</p>
              <p className="mt-1">
                1) Console Firebase → Firestore Database → Créer une base · 2) Règles de sécurité
                autorisant l&apos;écriture sur <code className="rounded bg-muted px-1">users/&#123;uid&#125;</code> ·
                3) Authentication → Sign-in method : activer E-mail/Mot de passe et Google.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* préférences de lecture */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Préférences de lecture</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-sm">
                <Languages className="size-4 text-primary" /> Langue par défaut
              </Label>
              <Select value={prefs.lang} onValueChange={(v) => setPrefs({ lang: v })}>
                <SelectTrigger className="w-full" aria-label="Langue par défaut">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGS.map((l) => (
                    <SelectItem key={l.code} value={l.code}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-sm">
                <Mic className="size-4 text-primary" /> Moteur par défaut
              </Label>
              <Select value={prefs.engine} onValueChange={(v) => setPrefs({ engine: v as typeof prefs.engine })}>
                <SelectTrigger className="w-full" aria-label="Moteur par défaut">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automatique</SelectItem>
                  {ENGINES.filter(
                    (e) => !PAID_API_ENGINES.includes(e.id) || paidEngines.includes(e.id)
                  ).map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.short}
                      {PAID_API_ENGINES.includes(e.id) ? " ✓" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="s-rate" className="flex items-center gap-1.5 text-sm">
                <Gauge className="size-4 text-primary" /> Vitesse par défaut
              </Label>
              <span className="text-sm font-semibold tabular-nums text-primary">
                {prefs.rate.toFixed(2).replace(".", ",")}x
              </span>
            </div>
            <Slider
              id="s-rate"
              min={limits.rateMin}
              max={limits.rateMax}
              step={0.05}
              value={[prefs.rate]}
              onValueChange={([v]) => setPrefs({ rate: v })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="s-volume" className="text-sm">Volume par défaut</Label>
              <span className="text-sm font-semibold tabular-nums text-primary">
                {Math.round(prefs.volume * 100)} %
              </span>
            </div>
            <Slider
              id="s-volume"
              min={0}
              max={1}
              step={0.05}
              value={[prefs.volume]}
              onValueChange={([v]) => setPrefs({ volume: v })}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-sm">
                <Type className="size-4 text-primary" /> Taille du texte
              </Label>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">A</span>
                <Slider
                  min={14}
                  max={24}
                  step={1}
                  value={[prefs.fontSize]}
                  onValueChange={([v]) => setPrefs({ fontSize: v })}
                  aria-label="Taille du texte"
                  className="flex-1"
                />
                <span className="text-lg font-medium">A</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">Défilement automatique</Label>
              <div className="flex items-center gap-2">
                <Switch
                  checked={prefs.autoScroll}
                  onCheckedChange={(v) => setPrefs({ autoScroll: v })}
                  aria-label="Défilement automatique"
                />
                <span className="text-sm text-muted-foreground">
                  {prefs.autoScroll ? "Suivre le texte lu" : "Manuel"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm">Style de narration par défaut</Label>
            <Select value={prefs.style} onValueChange={(v) => setPrefs({ style: v })}>
              <SelectTrigger className="w-full" aria-label="Style de narration par défaut">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VOICE_STYLES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label} — {s.desc}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button variant="outline" size="sm" onClick={() => useApp.getState().resetPrefs()}>
            Réinitialiser les préférences
          </Button>
        </CardContent>
      </Card>

      {/* interface */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Interface</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={theme === "light" ? "default" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setTheme("light")}
            >
              <Sun className="size-4" /> Clair
            </Button>
            <Button
              variant={theme === "dark" ? "default" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setTheme("dark")}
            >
              <Moon className="size-4" /> Sombre
            </Button>
            <Button
              variant={theme === "system" ? "default" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setTheme("system")}
            >
              <Monitor className="size-4" /> Système
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Temps d&apos;écoute cumulé : {formatDuration(usage.totalListenedSeconds)}.
          </p>
        </CardContent>
      </Card>

      {/* données */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mes données</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Conformément à l&apos;article 9 des CGU, vous gardez le contrôle total : exportez ou
            supprimez tout, quand vous voulez.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="gap-1.5" onClick={exportLibrary} disabled={exporting}>
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <FileJson className="size-4" />}
              Exporter ma bibliothèque (JSON)
            </Button>
            <Button
              variant="outline"
              className="gap-1.5 text-destructive hover:text-destructive"
              onClick={async () => {
                await clearAllDocuments();
                toast({
                  title: "Bibliothèque vidée",
                  description: "Tous les documents locaux ont été supprimés.",
                });
              }}
            >
              <Trash2 className="size-4" /> Supprimer tous les documents
            </Button>
          </div>
          <Button variant="ghost" className="gap-1.5" onClick={() => setCguOpen(true)}>
            <Database className="size-4" /> Consulter les Conditions Générales d&apos;Utilisation
          </Button>
          <p className="text-xs text-muted-foreground">
            <Download className="mr-1 inline size-3" />
            L&apos;export JSON contient le texte extrait et vos marque-pages.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
