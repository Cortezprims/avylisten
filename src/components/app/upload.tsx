"use client";

// AVYLISTEN — Import de document : glisser-déposer, texte collé, URL,
// OCR (image/PDF scanné), extraction, aperçu, limites.

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useApp, effectiveUserPlan, type DocFormatId } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { fbIdToken } from "@/lib/firebase";
import { getLimits } from "@/lib/plans";
import {
  parseDocument,
  fileToFormat,
  DocumentParseError,
} from "@/lib/document-parsers";
import { segmentText, textStats, formatBytes } from "@/lib/text-processing";
import { v4 as uuidv4 } from "uuid";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  FileUp,
  Globe,
  Loader2,
  Play,
  Plus,
  ScanText,
  Scissors,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Phase =
  | { step: "idle" }
  | { step: "parsing"; label: string }
  | { step: "ocr"; label: string; progress?: number }
  | {
      step: "ready";
      source: string; // nom affiché (fichier / URL / etc.)
      title: string;
      blocks: string[];
      fullText: string;
      format: DocFormatId;
      sizeBytes: number;
    }
  | { step: "error"; message: string; retry?: () => void };

export function UploadView() {
  const user = useApp((s) => s.user);
  const docs = useApp((s) => s.docs);
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const addDocument = useApp((s) => s.addDocument);
  const setUpgradeOpen = useApp((s) => s.setUpgradeOpen);
  const { toast } = useToast();

  const [dragOver, setDragOver] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [mode, setMode] = useState<"file" | "paste" | "url" | "ocr">("file");
  const [pastedText, setPastedText] = useState("");
  const [pastedTitle, setPastedTitle] = useState("");
  const [url, setUrl] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);

  const plan = effectiveUserPlan(user);
  const limits = getLimits(plan);
  const quotaReached = !!limits.maxDocs && docs.length >= limits.maxDocs;

  /* ---------- fichier ---------- */
  const processFile = useCallback(
    async (file: File) => {
      const format = fileToFormat(file.name);
      if (!format) {
        setPhase({
          step: "error",
          message:
            "Format non pris en charge. AVYLISTEN accepte : PDF, DOCX, TXT, Markdown, HTML et RTF (ou l'onglet Texte/URL/OCR).",
          retry: () => setPhase({ step: "idle" }),
        });
        return;
      }
      const sizeMb = file.size / (1024 * 1024);
      if (sizeMb > limits.maxFileMb) {
        setPhase({
          step: "error",
          message: `Ce fichier pèse ${formatBytes(file.size)} — la limite de votre plan est ${limits.maxFileMb} Mo. Réduisez le fichier ou passez à Premium (jusqu'à 20 Mo).`,
          retry: () => setPhase({ step: "idle" }),
        });
        return;
      }
      if (quotaReached) {
        setPhase({
          step: "error",
          message: `Vous avez atteint la limite de ${limits.maxDocs} documents du plan gratuit. Supprimez un document ou passez à Premium.`,
          retry: () => setPhase({ step: "idle" }),
        });
        return;
      }

      setPhase({ step: "parsing", label: "Lecture du fichier…" });
      try {
        const parsed = await parseDocument(file, (label) => {
          setPhase({ step: "parsing", label });
        });
        if (!parsed.text.trim()) {
          // PDF probablement scanné : proposer l'OCR
          setPhase({
            step: "error",
            message:
              "Aucun texte trouvé : ce fichier est probablement un scan (image). Utilisez l'onglet « Scan / OCR » pour le lire par reconnaissance optique.",
            retry: () => setPhase({ step: "idle" }),
          });
          return;
        }
        finishReady({
          source: file.name,
          title: file.name.replace(/\.[^.]+$/, ""),
          fullText: parsed.text,
          format: parsed.format as DocFormatId,
          sizeBytes: file.size,
        });
      } catch (e) {
        setPhase({
          step: "error",
          message:
            e instanceof DocumentParseError
              ? e.message
              : "Impossible de lire ce fichier. Vérifiez qu'il n'est pas protégé par mot de passe.",
          retry: () => setPhase({ step: "idle" }),
        });
      }
    },
    [limits.maxFileMb, limits.maxDocs, quotaReached]  
  );

  /* ---------- texte collé ---------- */
  const processPasted = () => {
    const text = pastedText.trim();
    if (text.length < 10) {
      setPhase({ step: "error", message: "Collez au moins quelques phrases.", retry: () => setPhase({ step: "idle" }) });
      return;
    }
    if (quotaReached) {
      setPhase({ step: "error", message: `Limite de ${limits.maxDocs} documents atteinte. Passez à Premium.`, retry: () => setPhase({ step: "idle" }) });
      return;
    }
    finishReady({
      source: "Texte collé",
      title: pastedTitle.trim() || "Texte collé",
      fullText: text,
      format: "paste",
      sizeBytes: new Blob([text]).size,
    });
  };

  /* ---------- URL ---------- */
  const processUrl = async () => {
    const u = url.trim();
    if (!u) return;
    if (quotaReached) {
      setPhase({ step: "error", message: `Limite de ${limits.maxDocs} documents atteinte. Passez à Premium.`, retry: () => setPhase({ step: "idle" }) });
      return;
    }
    setPhase({ step: "parsing", label: "Extraction de la page…" });
    try {
      const token = (await fbIdToken()) ?? "";
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-avy-idtoken": token } : {}),
        },
        body: JSON.stringify({ url: u }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        title?: string;
        text?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.text) {
        throw new Error(data.error ?? "Extraction impossible.");
      }
      finishReady({
        source: u,
        title: data.title || u,
        fullText: data.text,
        format: "url",
        sizeBytes: new Blob([data.text]).size,
      });
    } catch (e) {
      setPhase({
        step: "error",
        message: e instanceof Error ? e.message : "Extraction impossible.",
        retry: () => setPhase({ step: "idle" }),
      });
    }
  };

  /* ---------- OCR ---------- */
  const processOcr = async (file: File) => {
    if (quotaReached) {
      setPhase({ step: "error", message: `Limite de ${limits.maxDocs} documents atteinte. Passez à Premium.`, retry: () => setPhase({ step: "idle" }) });
      return;
    }
    if (file.size > limits.maxFileMb * 1024 * 1024) {
      setPhase({ step: "error", message: `Fichier trop lourd (max ${limits.maxFileMb} Mo).`, retry: () => setPhase({ step: "idle" }) });
      return;
    }
    setPhase({ step: "ocr", label: "Chargement du moteur OCR…", progress: 0 });
    try {
      const { ocrImage } = await import("@/lib/ocr");
      const { text } = await ocrImage(file, {
        pages: limits.ocrPages,
        onStage: (label, progress) =>
          setPhase({ step: "ocr", label, progress }),
      });
      if (!text.trim()) throw new Error("Aucun texte détecté sur l'image.");
      finishReady({
        source: file.name,
        title: file.name.replace(/\.[^.]+$/, ""),
        fullText: text,
        format: "ocr",
        sizeBytes: file.size,
      });
    } catch (e) {
      setPhase({
        step: "error",
        message: e instanceof Error ? e.message : "OCR impossible.",
        retry: () => setPhase({ step: "idle" }),
      });
    }
  };

  /* ---------- commun ---------- */
  const finishReady = (input: {
    source: string;
    title: string;
    fullText: string;
    format: DocFormatId;
    sizeBytes: number;
  }) => {
    setPhase({ step: "ready", ...input, blocks: [] });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const pickFile = () => inputRef.current?.click();

  const ready = phase.step === "ready" ? phase : null;
  const stats = ready ? textStats(ready.fullText) : null;
  const segmented = ready ? segmentText(ready.fullText) : null;

  const charLimitExceeded = !!stats && stats.charCount > limits.maxChars;

  const addToLibrary = async (goToPlayer: boolean) => {
    if (!ready || !segmented || !stats) return;
    const useBlocks = charLimitExceeded
      ? truncatedBlocks(segmented.blocks, limits.maxChars)
      : segmented.blocks;
    const usedText = useBlocks.join("\n\n");
    const usedStats = textStats(usedText);

    const id = uuidv4();
    const now = Date.now();
    await addDocument({
      id,
      title: ready.title.trim() || "Document sans titre",
      fileName: ready.source,
      format: ready.format,
      charCount: usedStats.charCount,
      wordCount: usedStats.wordCount,
      estMinutes: usedStats.estMinutes,
      createdAt: now,
      updatedAt: now,
      progress: { blockIndex: 0, listenedSeconds: 0, completed: false, percent: 0 },
      bookmarks: [],
      blocks: useBlocks,
      fullText: usedText,
    });

    toast({
      title: charLimitExceeded
        ? "Document ajouté (extrait tronqué)"
        : "Document ajouté à la bibliothèque",
      description: charLimitExceeded
        ? `Seuls les ${limits.maxChars.toLocaleString("fr-FR")} premiers caractères ont été conservés (limite du plan gratuit).`
        : `${usedStats.wordCount.toLocaleString("fr-FR")} mots prêts à être écoutés.`,
    });

    setPhase({ step: "idle" });
    setPastedText("");
    setPastedTitle("");
    setUrl("");
    if (goToPlayer) navigate("player", id);
    else navigate("library");
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Button variant="ghost" size="sm" className="mb-4 -ml-2 gap-1.5" onClick={goBack}>
        <ArrowLeft className="size-4" /> Retour
      </Button>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Ajouter un document</h1>
      <p className="mt-1 text-muted-foreground">
        Fichier, texte collé, page web ou scan : vos documents sont analysés{" "}
        <strong className="text-foreground">sur votre appareil</strong> (l&apos;extraction
        d&apos;URL passe par le serveur AVYLISTEN sans être conservée).
      </p>

      {/* modes d'import */}
      <div className="mt-6 space-y-4">
        <Tabs value={mode} onValueChange={(v) => { setMode(v as typeof mode); setPhase({ step: "idle" }); }}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4">
            <TabsTrigger value="file" className="gap-1.5 py-2">
              <FileUp className="size-4" /> <span className="hidden sm:inline">Fichier</span>
            </TabsTrigger>
            <TabsTrigger value="paste" className="gap-1.5 py-2">
              <ClipboardPaste className="size-4" /> <span className="hidden sm:inline">Texte collé</span>
            </TabsTrigger>
            <TabsTrigger value="url" className="gap-1.5 py-2">
              <Globe className="size-4" /> <span className="hidden sm:inline">Page web</span>
            </TabsTrigger>
            <TabsTrigger value="ocr" className="gap-1.5 py-2">
              <ScanText className="size-4" /> <span className="hidden sm:inline">Scan / OCR</span>
            </TabsTrigger>
          </TabsList>

          {/* ---- fichier ---- */}
          <TabsContent value="file" className="mt-4">
            {phase.step === "idle" && (
              <div>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Zone de dépôt de fichier"
                  onClick={pickFile}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") pickFile();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  className={cn(
                    "flex min-h-[240px] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-8 text-center transition-all",
                    dragOver
                      ? "border-primary bg-primary/10"
                      : "border-border hover:border-primary/50 hover:bg-muted/40"
                  )}
                >
                  <div
                    className={cn(
                      "flex size-16 items-center justify-center rounded-2xl bg-primary/10",
                      dragOver && "scale-110 transition-transform"
                    )}
                  >
                    <FileUp className="size-7 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold">Glissez votre document ici</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      ou <span className="font-medium text-primary">parcourez vos fichiers</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {["PDF", "DOCX", "TXT", "Markdown", "HTML", "RTF"].map((label) => (
                      <Badge key={label} variant="secondary" className="text-xs">
                        {label}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ---- texte collé ---- */}
          <TabsContent value="paste" className="mt-4">
            {phase.step === "idle" && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="paste-title">Titre (optionnel)</Label>
                  <Input
                    id="paste-title"
                    placeholder="Ex : Notes de révision chapitre 4"
                    value={pastedTitle}
                    onChange={(e) => setPastedTitle(e.target.value)}
                    maxLength={80}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="paste-text">Texte à écouter</Label>
                  <Textarea
                    id="paste-text"
                    placeholder="Collez ici n'importe quel texte : notes, article, courrier, résumé de cours…"
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    className="min-h-[220px]"
                  />
                  <p className="text-xs text-muted-foreground">
                    {pastedText.trim() ? textStats(pastedText).charCount.toLocaleString("fr-FR") : 0} caractères ·{" "}
                    {pastedText.trim() ? textStats(pastedText).estMinutes : 0} min estimées
                  </p>
                </div>
                <Button onClick={processPasted} disabled={pastedText.trim().length < 10} className="gap-1.5">
                  <Play className="size-4" /> Analyser ce texte
                </Button>
              </div>
            )}
          </TabsContent>

          {/* ---- URL ---- */}
          <TabsContent value="url" className="mt-4">
            {phase.step === "idle" && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="import-url">Adresse de la page</Label>
                  <Input
                    id="import-url"
                    type="url"
                    placeholder="https://exemple.com/article"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Articles, billets de blog, pages de documentation. La page est récupérée par le
                  serveur AVYLISTEN (protection anti-abus intégrée) et le texte extrait n&apos;est
                  pas conservé.
                </p>
                <Button onClick={processUrl} disabled={!url.trim()} className="gap-1.5">
                  <Globe className="size-4" /> Extraire le texte
                </Button>
              </div>
            )}
          </TabsContent>

          {/* ---- OCR ---- */}
          <TabsContent value="ocr" className="mt-4">
            {phase.step === "idle" && (
              <div className="space-y-4">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Choisir une image ou un PDF scanné"
                  onClick={() => ocrInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") ocrInputRef.current?.click();
                  }}
                  className="flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border p-8 text-center transition-all hover:border-primary/50 hover:bg-muted/40"
                >
                  <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10">
                    <ScanText className="size-6 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold">Image ou PDF scanné</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      La reconnaissance optique s&apos;effectue{" "}
                      <strong className="text-foreground">dans votre navigateur</strong> (Tesseract.js).
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Votre plan autorise {limits.ocrPages} page{limits.ocrPages > 1 ? "s" : ""} OCR par
                  document. Pour de longs scans, passez à Premium (30 pages).
                </p>
                <input
                  ref={ocrInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  aria-hidden="true"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) processOcr(file);
                    e.target.value = "";
                  }}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* limites du plan */}
        {phase.step === "idle" && mode === "file" && (
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
            <p className="font-medium">Limites de votre plan {plan === "premium" ? "Premium" : "gratuit"} :</p>
            <p className="mt-1 text-muted-foreground">
              {limits.maxDocs === null ? "Documents illimités" : `${docs.length}/${limits.maxDocs} documents`} ·{" "}
              {limits.maxFileMb} Mo par fichier ·{" "}
              {limits.maxChars.toLocaleString("fr-FR")} caractères extraits
            </p>
          </div>
        )}

        {/* analyse en cours */}
        {phase.step === "parsing" && (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
              <Loader2 className="size-10 animate-spin text-primary" />
              <div>
                <p className="font-semibold">Analyse en cours…</p>
                <p className="mt-1 text-sm text-muted-foreground">{phase.label}</p>
              </div>
              <Progress value={undefined} className="w-full max-w-xs" />
            </CardContent>
          </Card>
        )}

        {/* OCR en cours */}
        {phase.step === "ocr" && (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
              <ScanText className="size-10 text-primary" />
              <div>
                <p className="font-semibold">Reconnaissance optique…</p>
                <p className="mt-1 text-sm text-muted-foreground">{phase.label}</p>
              </div>
              {typeof phase.progress === "number" && (
                <div className="w-full max-w-xs space-y-1.5">
                  <Progress value={phase.progress * 100} />
                  <p className="text-xs text-muted-foreground">
                    {Math.round(phase.progress * 100)} %
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* erreur */}
        {phase.step === "error" && (
          <div className="space-y-4">
            <Card className="border-destructive/40 bg-destructive/5">
              <CardContent className="flex items-start gap-3 p-5">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
                <div className="flex-1">
                  <p className="font-medium">Impossible d&apos;importer ce document</p>
                  <p className="mt-1 text-sm text-muted-foreground">{phase.message}</p>
                </div>
              </CardContent>
            </Card>
            <div className="flex flex-wrap gap-2">
              {phase.retry && (
                <Button variant="outline" onClick={phase.retry}>
                  Réessayer
                </Button>
              )}
              {plan === "free" && (
                <Button onClick={() => setUpgradeOpen(true)} className="gap-1.5">
                  <Sparkles className="size-4" /> Passer à Premium
                </Button>
              )}
              <Button variant="ghost" onClick={() => setPhase({ step: "idle" })}>
                Choisir un autre document
              </Button>
            </div>
          </div>
        )}

        {/* aperçu prêt */}
        {ready && stats && segmented && (
          <div className="space-y-5">
            <Card>
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10">
                    <CheckCircle2 className="size-6 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="doc-title" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Titre du document
                    </label>
                    <Input
                      id="doc-title"
                      className="mt-1"
                      value={ready.title}
                      onChange={(e) => setPhase({ ...ready, title: e.target.value })}
                    />
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      Source : {ready.source}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg bg-muted/60 p-3 text-center">
                    <p className="text-lg font-bold">{stats.wordCount.toLocaleString("fr-FR")}</p>
                    <p className="text-xs text-muted-foreground">mots</p>
                  </div>
                  <div className="rounded-lg bg-muted/60 p-3 text-center">
                    <p className="text-lg font-bold">{segmented.blocks.length}</p>
                    <p className="text-xs text-muted-foreground">segments</p>
                  </div>
                  <div className="rounded-lg bg-muted/60 p-3 text-center">
                    <p className="text-lg font-bold">{stats.estMinutes} min</p>
                    <p className="text-xs text-muted-foreground">durée estimée</p>
                  </div>
                  <div className="rounded-lg bg-muted/60 p-3 text-center">
                    <p className="text-lg font-bold">{formatBytes(ready.sizeBytes)}</p>
                    <p className="text-xs text-muted-foreground">source</p>
                  </div>
                </div>

                {charLimitExceeded && (
                  <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                    <p className="flex items-center gap-2 font-medium">
                      <Scissors className="size-4 text-amber-600" />
                      Document long : {stats.charCount.toLocaleString("fr-FR")} caractères
                      (limite gratuite : {limits.maxChars.toLocaleString("fr-FR")})
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Vous pouvez importer un <strong>extrait tronqué</strong> aux{" "}
                      {limits.maxChars.toLocaleString("fr-FR")} premiers caractères, ou passer à
                      Premium pour jusqu&apos;à 500 000 caractères.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setUpgradeOpen(true)}>
                        <Sparkles className="mr-1.5 size-4" /> Passer à Premium
                      </Button>
                    </div>
                  </div>
                )}

                <div className="mt-5">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Aperçu du texte extrait
                  </p>
                  <div className="avy-scroll max-h-64 overflow-y-auto rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
                    {ready.fullText.slice(0, 1200)}
                    {ready.fullText.length > 1200 && (
                      <span className="text-muted-foreground/60"> …</span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-wrap gap-2">
              <Button
                className="gap-2"
                onClick={() => addToLibrary(true)}
                disabled={charLimitExceeded && segmented.blocks.length === 0}
              >
                <Play className="size-4" />
                {charLimitExceeded ? "Écouter l'extrait tronqué" : "Écouter maintenant"}
              </Button>
              <Button variant="outline" className="gap-2" onClick={() => addToLibrary(false)}>
                <Plus className="size-4" /> Ajouter à la bibliothèque
              </Button>
              <Button variant="ghost" onClick={() => setPhase({ step: "idle" })} disabled={quotaReached}>
                Choisir un autre document
              </Button>
            </div>
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.markdown,.html,.htm,.rtf"
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) processFile(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function truncatedBlocks(blocks: string[], maxChars: number): string[] {
  const out: string[] = [];
  let total = 0;
  for (const b of blocks) {
    if (total + b.length > maxChars) {
      const remaining = maxChars - total;
      if (remaining > 100) out.push(b.slice(0, remaining) + "…");
      break;
    }
    out.push(b);
    total += b.length;
  }
  return out;
}
