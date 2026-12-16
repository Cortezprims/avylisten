// Port TypeScript de l'algorithme DRM Sec-MS-GEC v2 de Microsoft Edge TTS.
// Référence : edge-tts 7.3.0 (drm.py) — porté fidèlement, vérifié contre
// la sortie Python pour plusieurs horodatages.

const WIN_EPOCH = 11644473600;
const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";

// SHA-256 : état et constantes modifiés (algorithme personnalisé Microsoft)
const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
] as const;

const SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a, 0x6c006f49, 0x04bd35ab,
  0xfeb0a7e4, 0x03effbd2,
] as const;

const SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba, 0xa622ee8c, 0xd1dd9491,
  0xc0dd25a0, 0xf9e70ab6, 0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
] as const;

const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

const SHA256_ADJUSTMENT = 0xc9dc06a7;
const SHA256_BLOCK_CONSTANTS = [
  ...SHA256_ROUND_CONSTANTS.slice(0, 14),
  SHA256_ADJUSTMENT,
  ...SHA256_ROUND_CONSTANTS.slice(15),
];
const SHA256_SIGMA0_ADJUSTMENT = 0x059c0b80;
const SHA256_SIGMA1_ADJUSTMENT = 0x000b92c0;

const CS64_COEFFICIENTS: [number, number][] = [
  [0xe82e91b1, 0xb32700d0],
  [0x44de24c6, 0x88dff51d],
  [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5],
  [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6],
  [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464],
  [0xbed20560, 0x3c3c74f3],
  [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1],
  [0xcb49e3c6, 0xc5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;

const U32 = 0xffffffff;
const imul = Math.imul;
const u = (x: number) => x >>> 0;

function rol16(value: number): number {
  value >>>= 0;
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function wordsLe4Even(data: Uint8Array): number[] {
  const pad = (-data.length) % 4;
  const padded = new Uint8Array(data.length + (pad > 0 ? pad : 0));
  padded.set(data);
  const words: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push(
      (padded[i] | (padded[i + 1] << 8) | (padded[i + 2] << 16) | (padded[i + 3] << 24)) >>> 0
    );
  }
  if (words.length % 2) words.push(0);
  return words;
}

function sigma0(value: number): number {
  return (
    ((value >>> 7) ^ (value << 25) ^ (value >>> 18) ^ (value << 14) ^ (value >>> 3)) >>> 0
  );
}

function sigma1(value: number): number {
  return (
    ((value >>> 17) ^ (value << 15) ^ (value >>> 19) ^ (value << 13) ^ (value >>> 10)) >>> 0
  );
}

/** Tours SHA-256 (avec reprise possible au round 14). */
function sha256Rounds(
  state: number[],
  words: number[],
  firstRound = 0
): number[] {
  let [a, b, c, d, e, f, g, h] = state;
  const constants = firstRound === 14 ? SHA256_BLOCK_CONSTANTS : SHA256_ROUND_CONSTANTS;
  const aligned = Math.min(64, Math.floor((firstRound + 7) / 8) * 8);

  // rotations composées : v * (2^32 + 1) puis décalage vers la droite.
  // En BigInt : le produit dépasse la précision exacte des Number (2^53).
  const bigRot = (v: number, sh: number) =>
    Number(((BigInt(v >>> 0) * 0x100000001n) >> BigInt(sh)) & 0xffffffffn);
  const sigmaE = () => bigRot(e, 6) ^ bigRot(e, 11) ^ bigRot(e, 25);
  const sigmaA = () => bigRot(a, 2) ^ bigRot(a, 13) ^ bigRot(a, 22);

  for (let index = firstRound; index < aligned; index++) {
    const t1 =
      h + sigmaE() + (g ^ (e & (f ^ g))) + constants[index] + words[index];
    const t2 = sigmaA() + ((a & b) | (c & (a | b)));
    // affectation simultanée (comme le tuple Python)
    [a, b, c, d, e, f, g, h] = [u(t1 + t2), a, b, c, u(d + t1), e, f, g];
  }

  for (let index = aligned; index < 64; index += 8) {
    let t1 = h + sigmaE() + (g ^ (e & (f ^ g))) + constants[index] + words[index];
    let t2 = sigmaA() + ((a & b) | (c & (a | b)));
    d = u(d + t1);
    h = u(t1 + t2);

    t1 = g + (bigRot(d, 6) ^ bigRot(d, 11) ^ bigRot(d, 25)) + (f ^ (d & (e ^ f))) + constants[index + 1] + words[index + 1];
    t2 = (bigRot(h, 2) ^ bigRot(h, 13) ^ bigRot(h, 22)) + ((h & a) | (b & (h | a)));
    c = u(c + t1);
    g = u(t1 + t2);

    t1 = f + (bigRot(c, 6) ^ bigRot(c, 11) ^ bigRot(c, 25)) + (e ^ (c & (d ^ e))) + constants[index + 2] + words[index + 2];
    t2 = (bigRot(g, 2) ^ bigRot(g, 13) ^ bigRot(g, 22)) + ((g & h) | (a & (g | h)));
    b = u(b + t1);
    f = u(t1 + t2);

    t1 = e + (bigRot(b, 6) ^ bigRot(b, 11) ^ bigRot(b, 25)) + (d ^ (b & (c ^ d))) + constants[index + 3] + words[index + 3];
    t2 = (bigRot(f, 2) ^ bigRot(f, 13) ^ bigRot(f, 22)) + ((f & g) | (h & (f | g)));
    a = u(a + t1);
    e = u(t1 + t2);

    t1 = d + (bigRot(a, 6) ^ bigRot(a, 11) ^ bigRot(a, 25)) + (c ^ (a & (b ^ c))) + constants[index + 4] + words[index + 4];
    t2 = (bigRot(e, 2) ^ bigRot(e, 13) ^ bigRot(e, 22)) + ((e & f) | (g & (e | f)));
    h = u(h + t1);
    d = u(t1 + t2);

    t1 = c + (bigRot(h, 6) ^ bigRot(h, 11) ^ bigRot(h, 25)) + (b ^ (h & (a ^ b))) + constants[index + 5] + words[index + 5];
    t2 = (bigRot(d, 2) ^ bigRot(d, 13) ^ bigRot(d, 22)) + ((d & e) | (f & (d | e)));
    g = u(g + t1);
    c = u(t1 + t2);

    t1 = b + (bigRot(g, 6) ^ bigRot(g, 11) ^ bigRot(g, 25)) + (a ^ (g & (h ^ a))) + constants[index + 6] + words[index + 6];
    t2 = (bigRot(c, 2) ^ bigRot(c, 13) ^ bigRot(c, 22)) + ((c & d) | (e & (c | d)));
    f = u(f + t1);
    b = u(t1 + t2);

    t1 = a + (bigRot(f, 6) ^ bigRot(f, 11) ^ bigRot(f, 25)) + (h ^ (f & (g ^ h))) + constants[index + 7] + words[index + 7];
    t2 = (bigRot(b, 2) ^ bigRot(b, 13) ^ bigRot(b, 22)) + ((b & c) | (d & (b | c)));
    e = u(e + t1);
    a = u(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h];
}

function expandSchedule(words: number[], firstWord = 16): void {
  for (let index = firstWord; index < 64; index++) {
    const x = words[index - 2];
    const y = words[index - 15];
    const s1 = ((x >>> 17) ^ (x << 15) ^ (x >>> 19) ^ (x << 13) ^ (x >>> 10)) >>> 0;
    const s0 = ((y >>> 7) ^ (y << 25) ^ (y >>> 18) ^ (y << 14) ^ (y >>> 3)) >>> 0;
    words[index] = (s1 + words[index - 7] + s0 + words[index - 16]) >>> 0;
  }
}

let sha256InitCache: { data: string; state: number[] } | null = null;

function sha256Init(data: Uint8Array): number[] {
  const key = Buffer.from(data).toString("latin1");
  if (sha256InitCache && sha256InitCache.data === key) return sha256InitCache.state.slice();

  const be = (bytes: Uint8Array) => {
    let v = 0;
    for (const b of bytes) v = v * 256 + b;
    return v;
  };
  const words: number[] = [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    be(data.subarray(0, 3)),
    be(data.subarray(3, 7)),
  ];
  for (let index = 16; index < 30; index++) {
    let value = SHA256_SCHEDULE[index - 16];
    if (index - 2 >= 14) {
      value +=
        index === 16
          ? sigma1(words[index - 2]) ^ SHA256_SIGMA1_ADJUSTMENT
          : sigma1(words[index - 2]);
    }
    if (index - 7 >= 14) value += words[index - 7];
    if (index - 15 >= 14) {
      value +=
        index === 29
          ? sigma0(words[index - 15]) ^ SHA256_SIGMA0_ADJUSTMENT
          : sigma0(words[index - 15]);
    }
    words[index] = value >>> 0;
  }
  words[30] =
    (sigma1(words[28]) +
      words[23] +
      sigma0(words[15]) +
      words[14] +
      SHA256_ADJUSTMENT -
      SHA256_ROUND_CONSTANTS[14]) >>>
    0;
  expandSchedule(words, 31);
  const working = sha256Rounds([...SHA256_STATE], words, 14);
  const state = SHA256_INITIAL.map((x, i) => u(x + working[i]));
  sha256InitCache = { data: key, state };
  return state.slice();
}

function sha256Digest(data: Uint8Array): Uint8Array {
  if (data.length < 7) throw new Error("Token salt must contain at least seven bytes");
  const length = 57 + data.length;
  const tailLen = ((55 - length) % 64 + 64) % 64;
  const padded: number[] = [];
  for (let i = 7; i < data.length; i++) padded.push(data[i]);
  padded.push(0x80);
  for (let i = 0; i < tailLen; i++) padded.push(0);
  // longueur en bits sur 8 octets, big-endian
  const bits = length * 8;
  for (let i = 7; i >= 0; i--) padded.push(Math.floor(bits / 2 ** (8 * i)) & 0xff);

  let state = sha256Init(data.subarray(0, 7));
  const bytes = new Uint8Array(padded);
  for (let offset = 0; offset < bytes.length; offset += 64) {
    const words: number[] = [];
    for (let i = 0; i < 16; i++) {
      const o = offset + i * 4;
      words.push(
        ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0
      );
    }
    expandSchedule(words);
    const working = sha256Rounds(state, words);
    state = state.map((x, i) => u(x + working[i]));
  }
  const out = new Uint8Array(32);
  state.forEach((word, i) => {
    out[i * 4] = (word >>> 24) & 0xff;
    out[i * 4 + 1] = (word >>> 16) & 0xff;
    out[i * 4 + 2] = (word >>> 8) & 0xff;
    out[i * 4 + 3] = word & 0xff;
  });
  return out;
}

function cs64Digest(data: Uint8Array, digest: Uint8Array): [number, number] {
  const readLE32 = (off: number) =>
    (digest[off] | (digest[off + 1] << 8) | (digest[off + 2] << 16) | (digest[off + 3] << 24)) >>> 0;
  const keyA = readLE32(0) | 1;
  const keyB = readLE32(4) | 1;
  const factors = [imul(keyA, CS64_FACTOR) >>> 0, imul(keyB, CS64_FACTOR) >>> 0];

  const terms: number[] = CS64_COEFFICIENTS.map(([coefficient], i) =>
    imul(coefficient, factors[i % 2]) >>> 0
  );
  const offsets: number[] = CS64_COEFFICIENTS.map(([, offset]) => offset);

  wordsLe4Even(new Uint8Array([0, ...data])).forEach((word, index) => {
    let term = imul(word, index % 2 === 0 ? keyA : keyB);
    let offset = imul(rol16(word), index % 2 === 0 ? 0xef0569fb : 0xc31713db);
    if (index === 0) {
      term += imul(CS64_ADJUSTMENT0, factors[0]);
      offset += CS64_ADJUSTMENT1;
    }
    terms.push(term >>> 0);
    offsets.push(offset >>> 0);
  });

  let swapAcc = 0;
  let swapLast = 0;
  let st = 0;
  let acc = 0;
  for (let index = 0; index < terms.length; index += 2) {
    const x = terms[index];
    const y = terms[index + 1];
    let t = rol16((offsets[index] + x) >>> 0);
    let q = imul(t, 0x76f50f34) >>> 0;
    swapAcc += (imul(rol16(q), 0xc3efea97) + q) >>> 0;
    t = rol16((offsets[index + 1] + y) >>> 0);
    q = imul(t, 0x1881ce3c) >>> 0;
    swapLast = (imul(rol16(q), 0x35bd1ec9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    st = imul(st, keyA) + x;
    st = imul(rol16(st >>> 0), 0xcf98b111) >>> 0;
    st = imul(rol16(st), 0x87085b9f) >>> 0;
    st = imul(rol16(st), 0x12ceb96d) >>> 0;
    st = imul(rol16(st), 0x257e1d83) >>> 0;
    acc += st;
    t = imul(st, keyB) + y;
    t = imul(rol16(t >>> 0), 0xa27416f5) >>> 0;
    t = imul(rol16(t), 0xd38396ff) >>> 0;
    st = imul(rol16(imul(rol16(t), 0x7c932b89) >>> 0), 0xbfa49f69) >>> 0;
    acc = (acc + st) >>> 0;
  }
  return [swapLast ^ st, swapAcc ^ acc];
}

function toHexBE(n: number, pad = 8): string {
  return (n >>> 0).toString(16).padStart(pad, "0").toUpperCase();
}

/** Génère le jeton Sec-MS-GEC v2 (format "CS16-SHA256"). */
export function generateSecMsGecV2(unixTimestamp: number): string {
  let ticks = unixTimestamp + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= 1e7; // S_TO_NS / 100
  const strToHash = `${ticks.toFixed(0)}${TRUSTED_CLIENT_TOKEN}`;
  const bytes = new Uint8Array(Buffer.from(strToHash, "ascii"));
  const digest = sha256Digest(bytes);
  const [csA, csB] = cs64Digest(bytes, digest);

  // struct.pack("<II", csA, csB).hex().upper()
  const csBuf = Buffer.alloc(8);
  csBuf.writeUInt32LE(csA >>> 0, 0);
  csBuf.writeUInt32LE(csB >>> 0, 4);
  const cs64 = csBuf.toString("hex").toUpperCase();
  const sha256Hex = Buffer.from(digest).toString("hex").toUpperCase();
  return `${cs64}-${sha256Hex}`;
}

export const EDGE_TRUSTED_CLIENT_TOKEN = TRUSTED_CLIENT_TOKEN;
