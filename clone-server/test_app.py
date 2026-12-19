"""Tests de l'API avec le moteur factice : AVY_FAKE_ENGINE=1 CLONE_TOKEN=secret pytest -q"""
import io, os, time
os.environ["AVY_FAKE_ENGINE"] = "1"
os.environ["CLONE_TOKEN"] = "secret"
import numpy as np, soundfile as sf
from fastapi.testclient import TestClient
import app as appmod

H = {"Authorization": "Bearer secret"}

def wav_bytes(seconds=6.0, sr=24000, f=150):
    t = np.arange(int(seconds * sr)) / sr
    buf = io.BytesIO(); sf.write(buf, (0.3 * np.sin(2 * np.pi * f * t)).astype(np.float32), sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()

def client():
    c = TestClient(appmod.app)
    c.__enter__()
    for _ in range(50):
        if appmod.state["ready"]: break
        time.sleep(0.05)
    return c

def test_health_public_is_minimal():
    c = client(); j = c.get("/health").json()
    assert j["ok"] and "model" not in j
    assert c.get("/health", headers=H).json()["model"] == "fake"

def test_auth_required():
    c = client()
    assert c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes())}).status_code == 401
    assert c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes())}, headers={"Authorization": "Bearer bad"}).status_code == 401

def test_register_is_deterministic_and_speak_works():
    c = client()
    r1 = c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes())}, data={"ref_text": "bonjour"}, headers=H)
    r2 = c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes())}, data={"ref_text": "bonjour"}, headers=H)
    assert r1.status_code == 200 and r1.json() == r2.json()
    vid = r1.json()["voice_id"]
    s = c.post("/v1/speak", json={"voice_id": vid, "text": "Bonjour tout le monde.", "language": "French"}, headers=H)
    assert s.status_code == 200 and s.headers["content-type"] == "audio/wav"
    data, sr = sf.read(io.BytesIO(s.content)); assert sr == 24000 and len(data) > 4000

def test_unknown_voice_404_and_validation():
    c = client()
    assert c.post("/v1/speak", json={"voice_id": "nope", "text": "x"}, headers=H).status_code == 404
    vid = c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes())}, headers=H).json()["voice_id"]
    assert c.post("/v1/speak", json={"voice_id": vid, "text": " "}, headers=H).status_code == 400
    assert c.post("/v1/speak", json={"voice_id": vid, "text": "a" * 5000}, headers=H).status_code == 400

def test_reference_validation():
    c = client()
    assert c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes(1.0))}, headers=H).status_code == 400
    assert c.post("/v1/voices", files={"audio": ("a.wav", b"not audio")}, headers=H).status_code == 400

def test_delete_voice():
    c = client()
    vid = c.post("/v1/voices", files={"audio": ("a.wav", wav_bytes())}, headers=H).json()["voice_id"]
    assert c.delete(f"/v1/voices/{vid}", headers=H).json()["deleted"] is True
    assert c.post("/v1/speak", json={"voice_id": vid, "text": "x"}, headers=H).status_code == 404
