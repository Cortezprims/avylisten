// AVYLISTEN — Gestionnaire de lecture multi-moteurs TTS.
// Moteurs : Z.ai, Edge, Google, Kokoro (IA locale, navigateur), Web Speech
// + moteurs payants (clés admin). Bascule automatique en cas de panne,
// préchargement du chunk suivant, quota d'essai PRO, minuteries de sommeil,
// Media Session, dictionnaire de prononciation, profils de voix
// personnalisés (Voicestudio) et lecture enchaînée.
// Chaque requête serveur est authentifiée (jeton Firebase ID).

"use client";

import {
  buildFallbackChain,
  defaultPersonaFor,
  ENGINE_MAP,
  isEnginePremium,
  personasFor,
  PAID_API_ENGINES,
  type EngineId,
  type EngineOrAuto,
  type PersonaDef,
} from "./tts-engines";
import { useApp, computePercent, applyPronunciationDict, type VoiceProfile } from "./store";
import { getLimits, proMinutesLeft } from "./plans";
import { fbIdToken } from "./firebase";
import { ensureKokoro, isKokoroReady, kokoroSynthesize, pcmToWav } from "./kokoro-tts";
import { normalizeForSpeech } from "./speech-normalize";
import { idbGetVoiceRef } from "./idb";
import { mergeWavBlobs } from "./wav-utils";

export interface PlaybackOptions {
  engine: EngineOrAuto;
  lang: string;
  personaId?: string | null;
  /** profil Voicestudio appliqué par-dessus les réglages */
  voiceProfile?: VoiceProfile | null;
  rate: number;
  pitch: number;
  volume: number;
}

interface LoadTarget {
  docId: string;
  blocks: string[];
  title: string;
}

const blobCache = new Map<string, Blob>();
const MAX_CACHE = 40;

function cacheKey(
  engine: EngineId,
  text: string,
  voice: string,
  lang: string,
  pitchSt = 0,
  rate = 1
): string {
  return `${engine}::${voice}::${lang}::p${pitchSt}::r${Math.round(rate * 100)}::${text}`;
}


function cachePut(key: string, blob: Blob) {
  if (blobCache.size >= MAX_CACHE) {
    const first = blobCache.keys().next().value;
    if (first) blobCache.delete(first);
  }
  blobCache.set(key, blob);
}

/** Découpe un bloc en sous-segments compatibles avec la limite du moteur. */
function subChunksFor(engine: EngineId, block: string): string[] {
  const max = ENGINE_MAP[engine]?.maxChunk ?? 300;
  if (block.length <= max) return [block];
  const out: string[] = [];
  let rest = block;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.55) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Vitesse déjà appliquée par le moteur lui-même (dans la synthèse). Le
 * lecteur ne doit pas la rejouer : avant, Edge et les moteurs à clé API
 * étaient accélérés deux fois (SSML puis playbackRate) — à ×1,5 on
 * entendait ×2,25.
 */
function engineAppliedSpeed(engine: EngineId, rate: number): number {
  switch (engine) {
    case "zai":
    case "edge":
    case "openai":
    case "azure":
    case "gcloud":
      return rate;
    case "elevenlabs":
      return clamp(rate, 0.7, 1.2); // plage acceptée par l'API
    default:
      return 1; // google, avyclone : aucun réglage de vitesse côté moteur
  }
}

/** Multiplicateur de hauteur (Web Speech) → demi-tons. */
function pitchMultiplierToSemitones(mult: number): number {
  return mult > 0 ? 12 * Math.log2(mult) : 0;
}

let webVoicesReady = false;
function warmupWebVoices(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve();
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    if (voices.length || webVoicesReady) {
      webVoicesReady = true;
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      webVoicesReady = true;
      resolve();
    };
    window.speechSynthesis.addEventListener("voiceschanged", finish, { once: true });
    setTimeout(finish, 900);
  });
}

export function webVoicesForLang(lang: string): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const bcp = lang === "en" ? "en" : lang;
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith(bcp));
}

function pickWebVoice(lang: string, preferredName?: string): SpeechSynthesisVoice | null {
  const voices = webVoicesForLang(lang);
  if (!voices.length) return null;
  if (preferredName && preferredName !== "auto") {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const bcp =
    lang === "en" ? "en-US" :
    lang === "pt" ? "pt-BR" :
    lang === "ar" ? "ar-SA" : `${lang}-FR`;
  const bcpExact = voices.find((v) => v.lang.replace("_", "-") === bcp);
  return bcpExact ?? voices[0];
}

class TtsManager {
  private target: LoadTarget | null = null;
  private options: PlaybackOptions | null = null;
  private chain: EngineId[] = [];
  private chainPos = 0;
  private blockIndex = 0;
  private subIndex = 0;
  private generation = 0;
  private activeEngine: EngineId | null = null;
  private audio: HTMLAudioElement | null = null;
  private objectUrl: string | null = null;
  private prefetching = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private endedCallback: (() => void) | null = null;

  /**
   * Texte réellement envoyé au moteur : dictionnaire de prononciation de
   * l'utilisateur, puis normalisation (chiffres, monnaies, abréviations).
   * Le texte affiché et surligné reste l'original.
   */
  private prepareText(raw: string): string {
    const withDict = applyPronunciationDict(raw, useApp.getState().dictEntries);
    return normalizeForSpeech(withDict, this.options?.lang ?? "fr") || withDict;
  }

  /** Synthétise un segment (hors lecture) : utilisé par l'export audio. */
  async synthesizeForExport(
    engine: EngineId,
    text: string,
    options: PlaybackOptions
  ): Promise<Blob> {
    if (engine === "kokoro") return this.synthesizeKokoro(text, options);
    return this.fetchAudio(engine, text, options);
  }

  /* ---------- configuration ---------- */

  load(target: LoadTarget, options: PlaybackOptions, startIndex = 0) {
    this.stopInternal();
    this.target = target;
    this.options = options;
    this.blockIndex = Math.min(Math.max(0, startIndex), Math.max(0, target.blocks.length - 1));
    this.subIndex = 0;
    this.chainPos = 0;
    useApp.getState().setPlayer({
      status: "idle",
      blockIndex: this.blockIndex,
      engineId: null,
      message: null,
      fallbackNote: null,
    });
  }

  setOptions(options: PlaybackOptions) {
    const engineChanged =
      this.options && options.engine !== this.options.engine;
    this.options = options;
    if (engineChanged) {
      this.chainPos = 0;
    }
  }

  get currentEngine(): EngineId | null {
    return this.activeEngine;
  }

  get currentIndex(): number {
    return this.blockIndex;
  }

  onEnded(cb: (() => void) | null) {
    this.endedCallback = cb;
  }

  /* ---------- contrôles ---------- */

  async play() {
    if (!this.target || !this.options) return;
    const gen = ++this.generation;
    useApp.getState().setPlayer({ status: "loading", message: null });

    await warmupWebVoices();
    if (gen !== this.generation) return;

    this.buildChain();
    await this.speakCurrent(gen);
  }

  pause() {
    const st = useApp.getState().player.status;
    if (st === "playing" || st === "loading") {
      this.generation++; // invalide les callbacks en cours
      this.pauseInternal();
      useApp.getState().setPlayer({ status: "paused" });
      this.stopTicker();
    }
  }

  resume() {
    const st = useApp.getState().player.status;
    if ((st === "paused" || st === "idle" || st === "error") && this.target) {
      this.play();
    }
  }

  toggle() {
    const st = useApp.getState().player.status;
    if (st === "playing" || st === "loading") this.pause();
    else this.resume();
  }

  stop() {
    this.generation++;
    this.stopInternal();
    this.stopTicker();
    useApp.getState().setPlayer({ status: "idle" });
  }

  next() {
    if (!this.target) return;
    if (this.blockIndex < this.target.blocks.length - 1) {
      this.jumpTo(this.blockIndex + 1);
    }
  }

  prev() {
    if (!this.target) return;
    if (this.blockIndex > 0) {
      this.jumpTo(this.blockIndex - 1);
    }
  }

  jumpTo(index: number) {
    if (!this.target) return;
    const wasPlaying =
      useApp.getState().player.status === "playing" ||
      useApp.getState().player.status === "loading";
    this.blockIndex = Math.min(Math.max(0, index), this.target.blocks.length - 1);
    this.subIndex = 0;
    useApp.getState().setPlayer({ blockIndex: this.blockIndex });
    this.saveProgress();
    if (wasPlaying) {
      this.generation++;
      this.stopInternal();
      this.play();
    }
  }

  /** Teste une voix (phrase d'exemple) hors lecture. */
  async testVoice(
    options: PlaybackOptions,
    sample: string
  ): Promise<{ ok: boolean; engine?: EngineId; error?: string }> {
    const gen = this.generation; // ne pas casser la lecture en cours
    await warmupWebVoices();
    const chain = this.buildTestChain(options);
    for (const engine of chain) {
      try {
        if (engine === "web") {
          await this.speakWebOne(sample, options, gen, true);
        } else if (engine === "kokoro") {
          if (!isKokoroReady()) continue;
          const blob = await this.synthesizeKokoro(sample, options);
          await this.playBlob(blob, options, gen, true);
        } else {
          await this.fetchAudio(engine, sample, options);
          const blob = await this.playBlobViaFetch(engine, sample, options, gen, true);
          if (!blob) continue;
        }
        return { ok: true, engine };
      } catch {
        continue;
      }
    }
    return { ok: false, error: "Aucun moteur vocal n'a répondu. Vérifiez votre connexion internet." };
  }

  private buildTestChain(options: PlaybackOptions): EngineId[] {
    const state = useApp.getState();
    const chain = buildFallbackChain(
      options.engine,
      effectivePlan(),
      options.lang,
      { kokoroReady: isKokoroReady() }
    ).filter((e) => !PAID_API_ENGINES.includes(e) || state.paidEngines.includes(e));
    return chain;
  }

  /* ---------- interne ---------- */

  private buildChain() {
    if (!this.options) return;
    const state = useApp.getState();
    const chain = buildFallbackChain(this.options.engine, effectivePlan(), this.options.lang, {
      kokoroReady: isKokoroReady(),
    });
    // les moteurs payants ne sont utilisés que si l'administrateur a
    // enregistré (et vérifié) une clé API : sinon on les retire de la chaîne
    this.chain = chain.filter(
      (e) => !PAID_API_ENGINES.includes(e) || state.paidEngines.includes(e)
    );
    this.chainPos = 0;
  }

  private engineAllowed(engine: EngineId): boolean {
    const { usage, paidEngines } = useApp.getState();
    const plan = effectivePlan();
    if (PAID_API_ENGINES.includes(engine) && !paidEngines.includes(engine)) {
      // moteur payant sans clé API configurée par l'administrateur
      return false;
    }
    if (engine === "kokoro") {
      // l'IA locale n'est utilisée que si déjà chargée (choix explicite)
      return isKokoroReady();
    }
    if (plan === "premium") return true;
    if (isEnginePremium(engine)) {
      const left = proMinutesLeft(usage, "free");
      return left !== null && left > 0;
    }
    return true;
  }

  private async speakCurrent(gen: number) {
    if (!this.target || !this.options) return;
    const { blocks } = this.target;
    if (this.blockIndex >= blocks.length) {
      useApp.getState().setPlayer({ status: "idle" });
      this.stopTicker();
      this.saveProgress(true);
      this.endedCallback?.();
      return;
    }

    // saute les moteurs non autorisés / épuisés
    while (this.chainPos < this.chain.length) {
      const candidate = this.chain[this.chainPos];
      if (this.engineAllowed(candidate)) break;
      this.chainPos++;
    }
    if (this.chainPos >= this.chain.length) {
      useApp.getState().setPlayer({
        status: "error",
        message:
          "Votre quota mensuel de voix PRO est épuisé. Passez à Premium (1 399 FCFA/mois) pour des voix illimitées, ou choisissez le moteur Google / Navigateur (gratuit).",
      });
      this.stopTicker();
      return;
    }

    const engine = this.chain[this.chainPos];
    const rawBlock = blocks[this.blockIndex];
    // dictionnaire de prononciation + normalisation du texte parlé
    const block = this.prepareText(rawBlock);

    if (this.activeEngine !== engine) {
      const previous = this.activeEngine;
      this.activeEngine = engine;
      useApp.getState().setPlayer({
        engineId: engine,
        fallbackNote:
          previous !== null
            ? `Moteur ${ENGINE_MAP[previous].short} indisponible — bascule automatique sur ${ENGINE_MAP[engine].short}`
            : null,
      });
    }

    useApp.getState().setPlayer({
      status: "playing",
      blockIndex: this.blockIndex,
      message: null,
    });
    this.startTicker(engine);
    this.saveProgress();

    try {
      if (engine === "web") {
        await this.speakWeb(block, gen);
      } else if (engine === "kokoro") {
        await this.speakKokoro(block, gen);
      } else {
        await this.speakAudio(engine, block, gen);
      }
    } catch (e) {
      if (gen !== this.generation) return; // arrêt volontaire
      // échec du moteur : bascule sur le suivant
      this.chainPos++;
      if (this.chainPos < this.chain.length) {
        useApp.getState().setPlayer({
          status: "loading",
          fallbackNote: `Moteur ${ENGINE_MAP[engine].short} indisponible — essai de ${ENGINE_MAP[this.chain[this.chainPos]].short}…`,
        });
        await this.speakCurrent(gen);
      } else {
        useApp.getState().setPlayer({
          status: "error",
          message:
            "Tous les moteurs vocaux sont injoignables. Vérifiez votre connexion internet, puis réessayez.",
        });
        this.stopTicker();
      }
    }
  }

  private async speakWeb(block: string, gen: number) {
    await this.speakWebOne(block, this.options!, gen, false);
    if (gen !== this.generation) return;
    await this.advance(gen);
  }

  /** Kokoro : synthèse locale puis lecture du WAV. */
  private async speakKokoro(block: string, gen: number) {
    const chunks = subChunksFor("kokoro", block);
    for (let i = this.subIndex; i < chunks.length; i++) {
      this.subIndex = i;
      const chunk = chunks[i];
      if (gen !== this.generation) return;
      const blob = await this.synthesizeKokoro(chunk, this.options!);
      const ok = await this.playBlob(blob, this.options!, gen, false);
      if (!ok) throw new Error("Échec du moteur local Kokoro");
      if (gen !== this.generation) return;
    }
    this.subIndex = 0;
    await this.advance(gen);
  }

  private async synthesizeKokoro(text: string, options: PlaybackOptions): Promise<Blob> {
    const persona = this.personaForEngine("kokoro", options);
    // profils Voicestudio : voice peut être un mélange « a+b*0.4 »
    const profileVoice = options.voiceProfile?.engine === "kokoro"
      ? options.voiceProfile.voice
      : null;
    const voice = profileVoice || persona?.voice || "ff_siwis";
    const kProfile = options.voiceProfile?.engine === "kokoro" ? options.voiceProfile : null;
    const speed = clamp(kProfile ? kProfile.rate : options.rate, 0.5, 2);
    const key = cacheKey("kokoro", text, voice, options.lang, 0, speed);
    const cached = blobCache.get(key);
    if (cached) return cached;
    const blob = await kokoroSynthesize(text, {
      voice,
      speed,
      lang: options.lang,
    });
    cachePut(key, blob);
    return blob;
  }

  private speakWebOne(
    text: string,
    options: PlaybackOptions,
    gen: number,
    oneShot: boolean
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        reject(new Error("Web Speech indisponible"));
        return;
      }
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const persona = this.personaForEngine("web", options);
      const voice = pickWebVoice(options.lang, persona?.voice);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? defaultBcp47(options.lang);
      u.rate = clamp(options.rate, 0.5, 2);
      u.pitch = clamp(options.pitch, 0.5, 1.8);
      u.volume = clamp(options.volume, 0, 1);

      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        if (err) reject(err);
        else resolve();
      };
      // garde-fou : si jamais aucun événement ne survient (bug de certains navigateurs)
      const guard = setTimeout(
        () => finish(),
        Math.max(20_000, text.length * 220)
      );
      u.onend = () => finish();
      u.onerror = (ev) => {
        if (gen !== this.generation && !oneShot) {
          finish();
          return;
        }
        finish(new Error(`Web Speech: ${ev.error ?? "erreur"}`));
      };
      synth.speak(u);
    });
  }

  private async speakAudio(engine: EngineId, block: string, gen: number) {
    const chunks = subChunksFor(engine, block);
    for (let i = this.subIndex; i < chunks.length; i++) {
      this.subIndex = i;
      const chunk = chunks[i];
      if (gen !== this.generation) return;
      const ok = await this.playBlobViaFetch(engine, chunk, this.options!, gen, false);
      if (!ok) throw new Error(`Échec du moteur ${engine}`);
      if (gen !== this.generation) return;
    }
    this.subIndex = 0;
    await this.advance(gen);
  }

  /** Joue un Blob déjà synthétisé (Kokoro). */
  private playBlob(
    blob: Blob,
    options: PlaybackOptions,
    gen: number,
    oneShot: boolean
  ): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const url = URL.createObjectURL(blob);
      this.objectUrl = url;
      const audio = new Audio(url);
      this.audio = audio;
      audio.volume = clamp(options.volume, 0, 1);
      // la vitesse est déjà appliquée par Kokoro lors de la synthèse
      audio.playbackRate = 1;

      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        clearTimeout(guard);
        URL.revokeObjectURL(url);
        if (this.audio === audio) this.audio = null;
        resolve(ok);
      };
      const guard = setTimeout(() => finish(true), Math.max(40_000, blob.size * 8));
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      audio.play().catch(() => finish(false));
    });
  }

  private async playBlobViaFetch(
    engine: EngineId,
    text: string,
    options: PlaybackOptions,
    gen: number,
    oneShot: boolean
  ): Promise<boolean> {
    let blob: Blob;
    try {
      blob = await this.fetchAudio(engine, text, options);
    } catch {
      return false;
    }
    if (gen !== this.generation && !oneShot) return false;

    return new Promise<boolean>((resolve) => {
      const url = URL.createObjectURL(blob);
      this.objectUrl = url;
      const audio = new Audio(url);
      this.audio = audio;
      audio.volume = clamp(options.volume, 0, 1);
      // seule la part de vitesse que le moteur n'a pas appliquée est rejouée
      {
        const rate = this.effectiveRate(engine, options);
        const residual = clamp(rate / engineAppliedSpeed(engine, rate), 0.5, 2);
        try {
          audio.preservesPitch = true;
        } catch {
          /* non supporté */
        }
        audio.playbackRate = residual;
      }

      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        clearTimeout(guard);
        URL.revokeObjectURL(url);
        if (this.audio === audio) this.audio = null;
        resolve(ok);
      };
      const guard = setTimeout(() => finish(true), Math.max(40_000, text.length * 400));
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      audio
        .play()
        .then(() => {
          // préchargement du morceau suivant pendant l'écoute
          if (!oneShot) void this.prefetchNext(engine);
        })
        .catch(() => finish(false));
    });
  }

  /** Vitesse voulue pour ce moteur : le profil Voicestudio du moteur prime. */
  private effectiveRate(engine: EngineId, options: PlaybackOptions): number {
    const profile = options.voiceProfile?.engine === engine ? options.voiceProfile : null;
    return clamp(profile ? profile.rate : options.rate, 0.5, 2);
  }

  private async fetchAudio(
    engine: EngineId,
    text: string,
    options: PlaybackOptions
  ): Promise<Blob> {
    const persona = this.personaForEngine(engine, options);
    // profil Voicestudio du même moteur : sa voix prime
    const profile = options.voiceProfile?.engine === engine ? options.voiceProfile : null;
    const voice = profile?.providerVoiceId || profile?.voice || (persona?.voice ?? "");
    const lang = engine === "google" ? persona?.voice || options.lang : options.lang;
    const rate = this.effectiveRate(engine, options);

    // Hauteur (Edge) : le clonage « voix proche » mesure un décalage en
    // demi-tons (profile.pitchSt). BUG corrigé : on lisait profile.pitch, le
    // multiplicateur Web Speech (≈ 1), donc la hauteur mesurée n'était jamais
    // appliquée (toujours +1 demi-ton). Sans pitchSt, on convertit le
    // multiplicateur du profil (ou du style) en demi-tons.
    const pitchSt =
      engine === "edge"
        ? Math.round(
            2 *
              (typeof profile?.pitchSt === "number"
                ? profile.pitchSt
                : pitchMultiplierToSemitones(profile?.pitch ?? options.pitch))
          ) / 2
        : 0;

    const key = cacheKey(engine, text, voice, lang, pitchSt, rate);
    const cached = blobCache.get(key);
    if (cached) return cached;

    const body =
      engine === "edge"
        ? { engine, text, voice, lang, speed: rate, pitchSt }
        : { engine, text, voice, lang, speed: rate };
    let res = await this.postTts(body);

    // AvyClone : le serveur gratuit s'endort / redémarre et oublie les voix.
    // On ré-enregistre alors l'échantillon conservé sur cet appareil.
    if (engine === "avyclone" && res.status === 404 && profile) {
      const healed = await this.reregisterClone(profile);
      res = await this.postTts({ ...body, voice: healed });
    }

    if (!res.ok) {
      let detail = "";
      try {
        const data = (await res.json()) as { error?: string };
        detail = data.error ?? "";
      } catch {
        /* pas de corps */
      }
      throw new Error(detail || `Moteur ${engine} injoignable (${res.status})`);
    }
    const blob = await res.blob();
    if (!blob.size) throw new Error("Réponse audio vide");
    cachePut(key, blob);
    return blob;
  }

  private async postTts(body: Record<string, unknown>): Promise<Response> {
    // jeton d'identité : la route /api/tts est authentifiée
    const idToken = (await fbIdToken()) ?? "";
    return fetch("/api/tts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { "x-avy-idtoken": idToken } : {}),
      },
      body: JSON.stringify(body),
    });
  }

  /** Ré-enregistre sur le serveur de clonage l'échantillon local du profil. */
  private async reregisterClone(profile: VoiceProfile): Promise<string> {
    const ref = await idbGetVoiceRef(profile.id).catch(() => undefined);
    if (!ref) {
      throw new Error(
        "L'échantillon de cette voix n'est pas présent sur cet appareil. Ouvrez le Voicestudio et ré-enregistrez votre voix."
      );
    }
    const idToken = (await fbIdToken()) ?? "";
    const form = new FormData();
    form.append("audio", ref.blob, "reference.wav");
    form.append("ref_text", ref.refText);
    const res = await fetch("/api/voicestudio/clone-free", {
      method: "POST",
      headers: idToken ? { "x-avy-idtoken": idToken } : {},
      body: form,
    });
    const data = (await res.json().catch(() => ({}))) as { providerVoiceId?: string; error?: string };
    if (!res.ok || !data.providerVoiceId) {
      throw new Error(data.error ?? "Le serveur de clonage ne répond pas.");
    }
    return data.providerVoiceId;
  }

  private prefetchNext(engine: EngineId) {
    if (this.prefetching || !this.target || !this.options) return;
    this.prefetching = true;
    try {
      if (engine === "kokoro") {
        this.prefetching = false;
        return; // synthèse locale : pas de préchargement réseau
      }
      // même texte que celui qui sera réellement lu (dictionnaire +
      // normalisation) ; sinon la clé de cache ne correspond pas et le
      // préchargement est perdu. Segment suivant = 1er sous-segment du
      // bloc suivant (et non le bloc entier, trop long pour certains moteurs).
      const current = subChunksFor(engine, this.prepareText(this.target.blocks[this.blockIndex] ?? ""));
      let nextChunk: string | undefined;
      if (current.length > this.subIndex + 1) {
        nextChunk = current[this.subIndex + 1];
      } else {
        const nextBlock = this.target.blocks[this.blockIndex + 1];
        if (nextBlock) nextChunk = subChunksFor(engine, this.prepareText(nextBlock))[0];
      }
      if (nextChunk) {
        this.fetchAudio(engine, nextChunk, this.options)
          .catch(() => null)
          .finally(() => {
            this.prefetching = false;
          });
      } else {
        this.prefetching = false;
      }
    } catch {
      this.prefetching = false;
    }
  }

  private async advance(gen: number) {
    if (!this.target) return;
    if (gen !== this.generation) return;
    if (this.blockIndex >= this.target.blocks.length - 1) {
      useApp.getState().setPlayer({ status: "idle" });
      this.stopTicker();
      this.saveProgress(true);
      this.endedCallback?.();
      return;
    }
    this.blockIndex++;
    this.subIndex = 0;
    useApp.getState().setPlayer({ blockIndex: this.blockIndex });
    this.saveProgress();
    // petit délai pour laisser respirer le moteur et éviter les ratés réseau
    await sleep(220);
    if (gen !== this.generation) return;
    await this.speakCurrent(gen);
  }

  private personaForEngine(
    engine: EngineId,
    options: PlaybackOptions
  ): PersonaDef | null {
    const list = personasFor(engine, options.lang);
    if (!list.length) return null;
    const chosenId =
      options.personaId && list.some((p) => p.id === options.personaId)
        ? options.personaId
        : null;
    if (chosenId) return list.find((p) => p.id === chosenId) ?? list[0];
    return defaultPersonaFor(engine, options.lang);
  }

  private saveProgress(completed = false) {
    if (!this.target) return;
    const { docId, blocks } = this.target;
    const store = useApp.getState();
    const percent = completed
      ? 100
      : computePercent(this.blockIndex, blocks.length);
    store.saveDocProgress(
      docId,
      {
        blockIndex: this.blockIndex,
        listenedSeconds: store.docs.find((d) => d.id === docId)?.progress.listenedSeconds ?? 0,
        completed,
        percent,
      },
      { completed }
    );
  }

  private startTicker(engine: EngineId) {
    this.stopTicker();
    const pro = isEnginePremium(engine);
    this.tickTimer = setInterval(() => {
      const store = useApp.getState();
      store.addListeningSeconds(1, pro);
      // minuterie de sommeil
      const end = store.sleepTimerEnd;
      if (end && Date.now() >= end) {
        this.stop();
        store.setSleepTimer(null);
        store.setPlayer({
          status: "idle",
          message: "Minuterie de sommeil terminée : lecture arrêtée. Bonne nuit !",
        });
      }
    }, 1000);
  }

  private stopTicker() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private pauseInternal() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignoré */
      }
    }
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        /* ignoré */
      }
      this.audio = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  private stopInternal() {
    this.pauseInternal();
    this.stopTicker();
    this.activeEngine = null;
    this.subIndex = 0;
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
      } catch {
        /* ignoré */
      }
    }
  }

  /** Configure les contrôles de l'écran de verrouillage (Media Session). */
  setupMediaSession(title: string) {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: "AVYLISTEN",
        album: "Lecture de document",
      });
      navigator.mediaSession.setActionHandler("play", () => this.resume());
      navigator.mediaSession.setActionHandler("pause", () => this.pause());
      navigator.mediaSession.setActionHandler("nexttrack", () => this.next());
      navigator.mediaSession.setActionHandler("previoustrack", () => this.prev());
    } catch {
      /* ignoré */
    }
  }
}

function defaultBcp47(lang: string): string {
  const map: Record<string, string> = {
    fr: "fr-FR",
    en: "en-US",
    es: "es-ES",
    de: "de-DE",
    it: "it-IT",
    pt: "pt-BR",
    ar: "ar-SA",
  };
  return map[lang] ?? "fr-FR";
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Plan effectif unifié (admin = premium partout). */
function effectivePlan(): "free" | "premium" {
  const state = useApp.getState();
  const user = state.user;
  if (!user) return "free";
  return user.isAdmin ? "premium" : user.plan;
}

/* ---------- singleton ---------- */

export const ttsManager = new TtsManager();

/* ---------- helpers d'export audio ---------- */

export async function exportDocAudio(
  blocks: string[],
  engine: EngineId,
  options: PlaybackOptions,
  onProgress?: (done: number, total: number) => void
): Promise<Blob> {
  // Corrections : (1) tous les sous-segments sont exportés (seul le premier
  // l'était : le reste de chaque bloc était perdu) ; (2) la voix, la vitesse
  // et la hauteur du lecteur sont respectées ; (3) les WAV (Kokoro,
  // AvyClone) sont fusionnés en un seul fichier valide au lieu d'être
  // simplement concaténés avec leurs en-têtes.
  const lang = options.lang;
  const wavEngine = engine === "kokoro" || engine === "avyclone";
  const parts: Blob[] = [];
  const total = blocks.length;
  const dict = useApp.getState().dictEntries;
  for (let i = 0; i < total; i++) {
    const prepared = normalizeForSpeech(applyPronunciationDict(blocks[i], dict), lang);
    for (const chunk of subChunksFor(engine, prepared)) {
      try {
        if (engine === "kokoro" && !isKokoroReady()) continue;
        parts.push(await ttsManager.synthesizeForExport(engine, chunk, options));
      } catch {
        /* segment ignoré */
      }
    }
    onProgress?.(i + 1, total);
  }
  if (wavEngine) return mergeWavBlobs(parts);
  return new Blob(parts, { type: "audio/mpeg" });
}

/** Charge le moteur IA local à la demande (téléchargement ~92 Mo). */
export async function loadLocalVoiceEngine(
  onProgress?: (info: { stage: string; progress?: number; detail?: string }) => void
): Promise<void> {
  await ensureKokoro(onProgress);
}
