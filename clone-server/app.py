"""AvyClone — serveur de clonage de voix (Qwen3-TTS, licence Apache-2.0).

API minimale appelée par l'application AVYLISTEN (côté serveur Next.js) :

  GET  /health            état du serveur (modèle prêt ?)
  POST /v1/voices         enregistre un échantillon -> voice_id (déterministe)
  POST /v1/speak          synthétise un texte avec une voix -> audio WAV
  DELETE /v1/voices/{id}  oublie une voix

Sécurité : toutes les routes (sauf /health minimal) exigent
« Authorization: Bearer <CLONE_TOKEN> ».

Variables d'environnement :
  CLONE_TOKEN   secret partagé avec AVY_CLONE_TOKEN côté application (obligatoire)
  QWEN_MODEL    défaut « Qwen/Qwen3-TTS-12Hz-0.6B-Base » (1.7B-Base = plus fidèle, GPU conseillé)
  AVY_FAKE_ENGINE=1  moteur factice (tests sans GPU ni téléchargement)
"""
from __future__ import annotations

import hashlib
import hmac
import io
import os
import threading
import time
from contextlib import asynccontextmanager
from collections import OrderedDict
from typing import Any

import numpy as np
import soundfile as sf
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

TOKEN = os.environ.get("CLONE_TOKEN", "").strip()
MODEL_ID = os.environ.get("QWEN_MODEL", "Qwen/Qwen3-TTS-12Hz-0.6B-Base").strip()
MAX_VOICES = int(os.environ.get("MAX_VOICES", "300"))
MAX_TEXT_CHARS = int(os.environ.get("MAX_TEXT_CHARS", "1000"))
MIN_REF_SECONDS = 3.0
MAX_REF_SECONDS = 35.0
LANGUAGES = {
    "Auto", "French", "English", "Spanish", "German", "Italian",
    "Portuguese", "Russian", "Chinese", "Japanese", "Korean",
}


# --------------------------------------------------------------------------- #
# Moteurs                                                                      #
# --------------------------------------------------------------------------- #
class FakeEngine:
    """Moteur factice : renvoie un bip proportionnel au texte (tests d'intégration)."""

    name = "fake"
    device = "none"

    def load(self) -> None:
        pass

    def make_prompt(self, wav: np.ndarray, sr: int, ref_text: str, x_vector_only: bool) -> Any:
        return {"f0": 120 + (len(wav) % 80)}

    def synth(self, prompt: Any, text: str, language: str) -> tuple[np.ndarray, int]:
        sr = 24000
        t = np.arange(int(sr * max(0.4, len(text) / 15))) / sr
        return (0.2 * np.sin(2 * np.pi * prompt["f0"] * t)).astype(np.float32), sr


class QwenEngine:
    """Qwen3-TTS Base : clonage de voix en quelques secondes d'audio."""

    name = MODEL_ID

    def __init__(self) -> None:
        self.model = None
        self.device = "cpu"

    def load(self) -> None:
        import torch
        from qwen_tts import Qwen3TTSModel

        cuda = torch.cuda.is_available()
        self.device = "cuda:0" if cuda else "cpu"
        kwargs: dict[str, Any] = {
            "device_map": self.device,
            "dtype": torch.bfloat16 if cuda else torch.float32,
        }
        if cuda:
            try:
                import flash_attn  # noqa: F401

                kwargs["attn_implementation"] = "flash_attention_2"
            except Exception:
                pass
        self.model = Qwen3TTSModel.from_pretrained(MODEL_ID, **kwargs)

    def make_prompt(self, wav: np.ndarray, sr: int, ref_text: str, x_vector_only: bool) -> Any:
        return self.model.create_voice_clone_prompt(
            ref_audio=(wav, sr),
            ref_text=None if x_vector_only else ref_text,
            x_vector_only_mode=x_vector_only,
        )

    def synth(self, prompt: Any, text: str, language: str) -> tuple[np.ndarray, int]:
        # ~13 caractères/s de parole, 12,5 jetons/s : borne anti-boucle infinie
        max_new = int(min(2048, max(96, len(text) * 2.2 + 64)))
        wavs, sr = self.model.generate_voice_clone(
            text=text,
            language=language,
            voice_clone_prompt=prompt,
            max_new_tokens=max_new,
        )
        return np.asarray(wavs[0], dtype=np.float32), int(sr)


engine = FakeEngine() if os.environ.get("AVY_FAKE_ENGINE") == "1" else QwenEngine()
state = {"ready": False, "error": ""}
voices: "OrderedDict[str, dict[str, Any]]" = OrderedDict()
gen_lock = threading.Lock()  # un seul calcul à la fois (un seul modèle en mémoire)


def _load_in_background() -> None:
    try:
        engine.load()
        state["ready"] = True
    except Exception as exc:  # noqa: BLE001
        state["error"] = f"{type(exc).__name__}: {exc}"


# --------------------------------------------------------------------------- #
# Application                                                                  #
# --------------------------------------------------------------------------- #
@asynccontextmanager
async def lifespan(_: FastAPI):
    if not TOKEN:
        print("[AvyClone] ATTENTION : CLONE_TOKEN absent — toutes les routes protégées refuseront l'accès.")
    threading.Thread(target=_load_in_background, daemon=True).start()
    yield


app = FastAPI(title="AvyClone", version="1.0", lifespan=lifespan)


def _auth(authorization: str | None) -> None:
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not TOKEN or not hmac.compare_digest(supplied.encode(), TOKEN.encode()):
        raise HTTPException(status_code=401, detail="Jeton invalide.")


def _require_ready() -> None:
    if state["error"]:
        raise HTTPException(status_code=500, detail=f"Chargement du modèle échoué : {state['error']}")
    if not state["ready"]:
        raise HTTPException(status_code=503, detail="Le modèle se charge (1 à 3 minutes après un réveil). Réessayez.")


@app.get("/health")
def health(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    out: dict[str, Any] = {"ok": True, "ready": state["ready"]}
    try:
        _auth(authorization)
    except HTTPException:
        return out  # sans jeton : état minimal uniquement
    out.update(model=engine.name, device=engine.device, voices=len(voices), error=state["error"] or None)
    return out


def _to_mono(data: np.ndarray) -> np.ndarray:
    if data.ndim > 1:
        data = data.mean(axis=1)
    return data.astype(np.float32)


@app.post("/v1/voices")
async def register_voice(
    audio: UploadFile = File(...),
    ref_text: str = Form(""),
    x_vector_only: str = Form("false"),
    authorization: str | None = Header(default=None),
) -> dict[str, str]:
    _auth(authorization)
    _require_ready()
    raw = await audio.read()
    if not raw or len(raw) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Échantillon vide ou trop lourd (max 8 Mo).")
    try:
        data, sr = sf.read(io.BytesIO(raw), dtype="float32", always_2d=False)
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Format audio illisible : envoyez un fichier WAV.") from None
    wav = _to_mono(np.asarray(data))
    seconds = len(wav) / float(sr)
    if seconds < MIN_REF_SECONDS:
        raise HTTPException(status_code=400, detail=f"Échantillon trop court ({seconds:.1f} s) : minimum {MIN_REF_SECONDS:.0f} s.")
    if seconds > MAX_REF_SECONDS:
        wav = wav[: int(MAX_REF_SECONDS * sr)]

    ref_text = ref_text.strip()
    xvec = x_vector_only.lower() == "true" or not ref_text
    voice_id = hashlib.sha256(raw + ref_text.encode() + (b"x" if xvec else b"f")).hexdigest()[:24]

    if voice_id not in voices:
        with gen_lock:
            prompt = engine.make_prompt(wav, int(sr), ref_text, xvec)
        voices[voice_id] = {"prompt": prompt, "created": time.time(), "xvec": xvec}
        while len(voices) > MAX_VOICES:
            voices.popitem(last=False)
    voices.move_to_end(voice_id)
    return {"voice_id": voice_id}


class SpeakBody(BaseModel):
    voice_id: str
    text: str
    language: str = "Auto"


def _postprocess(wav: np.ndarray, sr: int) -> np.ndarray:
    """Coupe les silences de bord, ajoute des fondus courts et plafonne le pic."""
    if not len(wav):
        return wav
    peak = float(np.max(np.abs(wav)))
    if peak > 0:
        keep = np.where(np.abs(wav) > peak * 0.01)[0]
        if len(keep):
            pad = int(0.05 * sr)
            wav = wav[max(0, keep[0] - pad) : keep[-1] + pad + 1]
    fade = min(int(0.01 * sr), len(wav) // 2)
    if fade > 0:
        ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
        wav = wav.copy()
        wav[:fade] *= ramp
        wav[-fade:] *= ramp[::-1]
    peak = float(np.max(np.abs(wav))) or 1.0
    if peak > 0.97:
        wav = wav * (0.97 / peak)
    return wav


@app.post("/v1/speak")
def speak(body: SpeakBody, authorization: str | None = Header(default=None)) -> Response:
    _auth(authorization)
    _require_ready()
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Texte vide.")
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(status_code=400, detail=f"Texte trop long (max {MAX_TEXT_CHARS} caractères).")
    language = body.language if body.language in LANGUAGES else "Auto"
    entry = voices.get(body.voice_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Voix inconnue : ré-enregistrez l'échantillon.")
    voices.move_to_end(body.voice_id)
    try:
        with gen_lock:
            wav, sr = engine.synth(entry["prompt"], text, language)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Synthèse échouée : {type(exc).__name__}") from exc
    wav = _postprocess(wav, sr)
    buf = io.BytesIO()
    sf.write(buf, wav, sr, format="WAV", subtype="PCM_16")
    return Response(content=buf.getvalue(), media_type="audio/wav")


@app.delete("/v1/voices/{voice_id}")
def delete_voice(voice_id: str, authorization: str | None = Header(default=None)) -> dict[str, bool]:
    _auth(authorization)
    return {"deleted": voices.pop(voice_id, None) is not None}
