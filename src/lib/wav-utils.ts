// AVYLISTEN — Fusion de fichiers WAV PCM 16 bits en un seul WAV valide.
// Concaténer simplement des WAV (en-têtes compris) produit un fichier
// corrompu que la plupart des lecteurs arrêtent après le premier segment.
// Module pur (testable sous Node avec des Uint8Array).

export interface ParsedWav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** données PCM brutes (sans en-tête) */
  data: Uint8Array;
}

/** Analyse un WAV PCM en parcourant les « chunks » (gère LIST, fact, etc.). */
export function parseWav(bytes: Uint8Array): ParsedWav | null {
  if (bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;

  let fmt: { sampleRate: number; channels: number; bits: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt ") {
      const format = view.getUint16(body, true);
      if (format !== 1 && format !== 0xfffe) return null; // PCM uniquement
      fmt = {
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (!fmt) return null;
      // certains encodeurs en flux écrivent 0xFFFFFFFF : on prend la fin du fichier
      const end = size === 0xffffffff || body + size > bytes.length ? bytes.length : body + size;
      return {
        sampleRate: fmt.sampleRate,
        channels: fmt.channels,
        bitsPerSample: fmt.bits,
        data: bytes.subarray(body, end),
      };
    }
    offset = body + size + (size % 2); // les chunks sont alignés sur 2 octets
  }
  return null;
}

/** Construit un WAV PCM à partir de données brutes. */
export function buildWav(
  data: Uint8Array,
  sampleRate: number,
  channels = 1,
  bitsPerSample = 16
): Uint8Array {
  const out = new Uint8Array(44 + data.length);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i);
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + data.length, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, (sampleRate * channels * bitsPerSample) / 8, true);
  v.setUint16(32, (channels * bitsPerSample) / 8, true);
  v.setUint16(34, bitsPerSample, true);
  w(36, "data");
  v.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

/**
 * Fusionne des WAV de même format. Les segments dont le format diffère du
 * premier (taux d'échantillonnage / canaux) sont ignorés plutôt que de
 * corrompre le fichier. Insère `gapMs` de silence entre les segments.
 */
export function mergeWavBytes(wavs: Uint8Array[], gapMs = 120): Uint8Array | null {
  const parsed = wavs.map(parseWav).filter((p): p is ParsedWav => p !== null);
  if (!parsed.length) return null;
  const ref = parsed[0];
  const same = parsed.filter(
    (p) =>
      p.sampleRate === ref.sampleRate &&
      p.channels === ref.channels &&
      p.bitsPerSample === ref.bitsPerSample
  );
  const bytesPerSecond = (ref.sampleRate * ref.channels * ref.bitsPerSample) / 8;
  const frameBytes = (ref.channels * ref.bitsPerSample) / 8;
  const gapBytes = Math.round((gapMs / 1000) * bytesPerSecond / frameBytes) * frameBytes;
  const total = same.reduce((n, p) => n + p.data.length, 0) + gapBytes * (same.length - 1);
  const data = new Uint8Array(total);
  let o = 0;
  same.forEach((p, i) => {
    data.set(p.data, o);
    o += p.data.length;
    if (i < same.length - 1) o += gapBytes; // silence = octets à zéro
  });
  return buildWav(data, ref.sampleRate, ref.channels, ref.bitsPerSample);
}

/** Version Blob pour le navigateur. */
export async function mergeWavBlobs(blobs: Blob[], gapMs = 120): Promise<Blob> {
  const arrays = await Promise.all(blobs.map(async (b) => new Uint8Array(await b.arrayBuffer())));
  const merged = mergeWavBytes(arrays, gapMs);
  if (!merged) return new Blob([], { type: "audio/wav" });
  return new Blob([merged as BlobPart], { type: "audio/wav" });
}
