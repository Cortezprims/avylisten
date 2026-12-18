---
title: AvyClone
emoji: 🎙️
colorFrom: green
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
license: apache-2.0
---

# AvyClone — serveur de clonage de voix pour AVYLISTEN

Serveur gratuit et open source (Qwen3-TTS, licence **Apache-2.0**, usage commercial autorisé)
qui clone une voix à partir de 5 à 20 secondes d'enregistrement.
L'application AVYLISTEN l'appelle **depuis son serveur** : jeton et adresse ne sont jamais visibles du navigateur.

## Déploiement gratuit sur Hugging Face Spaces (faisable depuis un téléphone)

1. Créez un compte gratuit sur huggingface.co.
2. **New → Space** : nom `avyclone`, SDK **Docker → Blank**, matériel **CPU basic · 2 vCPU · 16 Go (gratuit)**, visibilité **Public** (la sécurité repose sur le jeton).
3. Dans l'onglet **Files** du Space : ajoutez les 4 fichiers de ce dossier (`README.md`, `Dockerfile`, `requirements.txt`, `app.py`).
4. Onglet **Settings → Variables and secrets → New secret** : nom `CLONE_TOKEN`, valeur = une longue phrase aléatoire (30+ caractères). Notez-la.
5. Le Space se construit (10-20 min la première fois : téléchargement du modèle ≈ 2,5 Go). Quand l'état est « Running », l'adresse est
   `https://VOTRE-COMPTE-avyclone.hf.space`.
6. Dans Vercel/Netlify (variables d'environnement de l'application AVYLISTEN), ajoutez :
   - `AVY_CLONE_URL` = `https://VOTRE-COMPTE-avyclone.hf.space`
   - `AVY_CLONE_TOKEN` = la même valeur que `CLONE_TOKEN`
   puis redéployez.

## À savoir (limites honnêtes du matériel gratuit)

- **CPU = lent** : prévoyez environ 1 à 5 secondes de calcul par seconde d'audio. Idéal pour tester, pour de courts textes et pour l'export ; la lecture continue d'un long livre sera saccadée. Un petit GPU (Space payant, ou votre propre machine) rend la lecture fluide — le code est identique.
- **Mise en veille** : un Space gratuit s'endort après environ 48 h sans visite ; le premier appel le réveille (1 à 3 min). AVYLISTEN réessaie et bascule sur une autre voix en attendant.
- **Pas de stockage durable** : les voix sont en mémoire. AVYLISTEN conserve votre échantillon sur votre appareil et le ré-enregistre automatiquement si le serveur a redémarré.
- Modèle plus fidèle : variable `QWEN_MODEL=Qwen/Qwen3-TTS-12Hz-1.7B-Base` (GPU conseillé).

## Test local (sans GPU, moteur factice)

```bash
pip install -r requirements.txt pytest httpx
AVY_FAKE_ENGINE=1 CLONE_TOKEN=secret pytest -q test_app.py
```

## Usage responsable

Ne clonez que votre propre voix ou celle d'une personne qui y a consenti explicitement.
