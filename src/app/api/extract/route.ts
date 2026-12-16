// AVYLISTEN — Extraction de texte depuis une URL (articles, pages web).
// Protections : liste blanche de schémas, blocage des adresses internes
// (SSRF), plafond de taille, délai d'attente, strip des balises.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 Mo
const TIMEOUT_MS = 15_000;

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h === "0.0.0.0" ||
    h === "metadata.google.internal"
  ) {
    return true;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    if (a === 10 || a === 127) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true; // lien-local / cloud metadata
    if (a === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  return false;
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if ("error" in auth) return auth.error;

  let url = "";
  try {
    const body = (await req.json()) as { url?: string };
    url = (body.url ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Corps de requête invalide." }, { status: 400 });
  }
  if (!url) {
    return NextResponse.json({ error: "Aucune URL fournie." }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: "URL invalide." }, { status: 400 });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json(
      { error: "Seuls http:// et https:// sont acceptés." },
      { status: 400 }
    );
  }
  if (isPrivateHost(parsed.hostname)) {
    return NextResponse.json(
      { error: "Cette adresse n'est pas autorisée (réseau interne)." },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; AVYLISTEN/1.0; +https://avylisten) AppleWebKit/537.36 Chrome/120 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "fr,en;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: `La page a répondu ${res.status}.` },
        { status: 502 }
      );
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (!/text\/html|application\/xhtml|text\/plain/i.test(contentType)) {
      return NextResponse.json(
        { error: "La page n'est pas un document HTML/texte." },
        { status: 400 }
      );
    }
    const reader = res.body?.getReader();
    if (!reader) throw new Error("flux indisponible");
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.length;
        if (total > MAX_HTML_BYTES) {
          await reader.cancel().catch(() => null);
          return NextResponse.json(
            { error: "Page trop volumineuse (max 2 Mo)." },
            { status: 413 }
          );
        }
        chunks.push(value);
      }
    }
    const html = Buffer.concat(chunks).toString("utf-8");

    // extraction : titre + texte propre
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawTitle = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
    const title = decodeEntities(rawTitle).slice(0, 120) || parsed.hostname;

    const text = htmlToPlainText(html);
    if (text.trim().length < 40) {
      return NextResponse.json(
        { error: "Aucun texte exploitable trouvé sur cette page." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      ok: true,
      title,
      text: text.trim().slice(0, 400_000),
      url: parsed.toString(),
      bytes: total,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "erreur réseau";
    return NextResponse.json(
      { error: `Extraction impossible : ${msg}` },
      { status: 502 }
    );
  }
}

/* ---------- extraction côté serveur (sans DOMParser) ---------- */

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)));
}

function htmlToPlainText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|iframe|form|nav|footer|header|aside)[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
