// AVYLISTEN — OCR navigateur (Tesseract.js via CDN).
// La reconnaissance s'effectue entièrement dans le navigateur : aucune
// image n'est envoyée sur un serveur. Pour les PDF scannés, les pages
// sont rendues en canvas via pdfjs (déjà embarqué) puis lues une à une.

const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";
const TESSERACT_CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1";
const TESSERACT_LANG = "https://tessdata.projectnaptha.com/4.0.0";

/** Langue OCR à partir de la langue de lecture. */
const OCR_LANG: Record<string, string> = {
  fr: "fra",
  en: "eng",
  es: "spa",
  de: "deu",
  it: "ita",
  pt: "por",
  ar: "ara",
};

interface TesseractWorkerLike {
  recognize(image: unknown): Promise<{ data: { text: string } }>;
  terminate(): Promise<unknown>;
}

interface TesseractModule {
  createWorker(
    lang: string,
    oem: number,
    options: {
      workerPath: string;
      corePath: string;
      langPath: string;
      logger?: (m: { status: string; progress: number }) => void;
    }
  ): Promise<TesseractWorkerLike>;
}

let workerPromise: Promise<TesseractWorkerLike> | null = null;
let workerLang = "";

async function getWorker(
  lang: string,
  onStage?: (label: string, progress: number) => void
): Promise<TesseractWorkerLike> {
  if (workerPromise && workerLang === lang) return workerPromise;
  if (workerPromise) {
    // changement de langue : nettoie l'ancien worker
    workerPromise
      .then((w) => w.terminate().catch(() => null))
      .catch(() => null);
  }
  workerLang = lang;
  workerPromise = (async () => {
    const mod = (await import(/* webpackIgnore: true */ TESSERACT_URL)) as TesseractModule;
    onStage?.("Chargement du moteur OCR…", 0.05);
    const worker = await mod.createWorker(lang, 1, {
      workerPath: TESSERACT_URL,
      corePath: TESSERACT_CORE,
      langPath: TESSERACT_LANG,
      logger: (m) => {
        if (m.status === "recognizing text") {
          onStage?.("Lecture du texte…", 0.3 + m.progress * 0.65);
        } else if (m.status.includes("loading")) {
          onStage?.("Préparation du moteur OCR…", 0.1 + m.progress * 0.2);
        }
      },
    });
    return worker;
  })();
  return workerPromise;
}

/** Rend les N premières pages d'un PDF en canvas (via pdfjs embarqué). */
async function pdfPagesToImages(
  file: File,
  maxPages: number,
  onStage?: (label: string, progress: number) => void
): Promise<{ canvas: HTMLCanvasElement; index: number }[]> {
  const pdfjs = await import("pdfjs-dist");
  const globalWorker = (pdfjs as unknown as {
    GlobalWorkerOptions: { workerSrc: string };
  }).GlobalWorkerOptions;
  if (!globalWorker.workerSrc) {
    globalWorker.workerSrc = "/pdf.worker.min.mjs";
  }
  const data = await file.arrayBuffer();
  const pdf = await (pdfjs as unknown as {
    getDocument(opts: {
      data: ArrayBuffer;
    }): {
      promise: Promise<{
        numPages: number;
        getPage(n: number): Promise<PdfPage>;
      }>;
    };
  }).getDocument({ data }).promise;
  const pages: { canvas: HTMLCanvasElement; index: number }[] = [];
  const count = Math.min(pdf.numPages, maxPages);
  for (let i = 1; i <= count; i++) {
    onStage?.(`Page ${i}/${count}…`, (i - 1) / Math.max(1, count));
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push({ canvas, index: i });
  }
  return pages;
}

interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: {
    canvasContext: CanvasRenderingContext2D;
    viewport: unknown;
  }): { promise: Promise<void> };
}

export interface OcrOptions {
  /** nombre max de pages lues */
  pages?: number;
  /** langue de lecture (fr, en…) */
  lang?: string;
  onStage?: (label: string, progress: number) => void;
}

/** Extrait le texte d'une image (PNG/JPG/WebP) ou d'un PDF scanné. */
export async function ocrImage(
  file: File,
  opts: OcrOptions = {}
): Promise<{ text: string; pages: number }> {
  const maxPages = Math.max(1, Math.min(opts.pages ?? 3, 30));
  const lang = OCR_LANG[opts.lang ?? "fr"] ?? "fra";
  const { onStage } = opts;

  let images: { source: unknown; index: number }[] = [];

  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const pages = await pdfPagesToImages(file, maxPages, onStage);
    if (!pages.length) throw new Error("Aucune page n'a pu être lue dans ce PDF.");
    images = pages.map((p) => ({ source: p.canvas, index: p.index }));
  } else if (file.type.startsWith("image/")) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image illisible."));
        el.src = url;
      });
      images = [{ source: img, index: 1 }];
    } finally {
      URL.revokeObjectURL(url);
    }
  } else {
    throw new Error("Format non pris en charge pour l'OCR (image ou PDF uniquement).");
  }

  const worker = await getWorker(lang, onStage);
  const parts: string[] = [];
  let done = 0;
  for (const { source, index } of images) {
    onStage?.(`Reconnaissance page ${index}…`, 0.3 + (done / images.length) * 0.6);
    const result = await worker.recognize(source);
    const text = (result.data.text ?? "").trim();
    if (text) parts.push(text);
    done++;
  }
  onStage?.("Terminé", 1);
  const text = parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) throw new Error("Aucun texte n'a pu être reconnu.");
  return { text, pages: images.length };
}
