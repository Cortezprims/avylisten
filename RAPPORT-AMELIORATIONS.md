# AVYLISTEN — Rapport d'améliorations voix & clonage (17/12/2026)

Contrainte respectée : **aucun outil payant**. Tout ce qui est ajouté est open source ou gratuit.

## 1. Pourquoi le Voice Studio « ne marchait pas bien »

| Constat | Cause réelle dans le code |
|---|---|
| Le « clonage natif » ne ressemblait à rien | Il ne clone pas : il choisit une voix Edge du même genre et décale sa hauteur. Et ce décalage n'était **jamais appliqué** : (a) le lecteur lisait `profile.pitch` (≈ 1) au lieu de `profile.pitchSt` → toujours +1 demi-ton ; (b) la conversion vers Edge plafonnait à **±4 Hz** (inaudible) au lieu de ±50 Hz. |
| Le vrai clonage exigeait ElevenLabs | Clonage payant (et indisponible sur leur offre gratuite). |
| Voix « basiques » | Peu de choix de qualité réellement gratuits + texte mal préparé pour la lecture (chiffres, FCFA, heures lus de travers). |

## 2. Ce qui a été ajouté

### Clonage IA réel et gratuit — AvyClone
- `clone-server/` : serveur (FastAPI) autour de **Qwen3-TTS 0,6B-Base** (Apache-2.0, usage commercial OK, français pris en charge, clonage dès ~3 s d'audio). Déploiement gratuit sur Hugging Face Spaces (guide pas à pas dans `clone-server/README.md`, faisable depuis un téléphone). Testé avec un moteur factice (6/6) — **le vrai modèle n'a pas pu être exécuté dans mon environnement** (pas d'accès à Hugging Face ni de GPU).
- `src/app/api/voicestudio/clone-free/route.ts` + `src/lib/clone-server.ts` : l'application appelle le serveur côté serveur (jeton jamais visible du navigateur). Réservé Premium/admin.
- Moteur `avyclone` dans `/api/tts` et dans le lecteur : **reconnexion automatique** si le serveur gratuit redémarre (l'échantillon est conservé sur l'appareil, IndexedDB) ; bascule sur un autre moteur s'il est injoignable.
- Enregistrement guidé : texte à lire (transcription connue = meilleur clonage), micro avec réduction de bruit, **nettoyage automatique** (filtre grave, silences, niveau) et **rapport de qualité** avec conseils (`src/lib/voice-reference.ts`).
- « Voix proche » (gratuite) conservée, désormais correcte (hauteur réellement appliquée).

### Qualité de lecture (tous moteurs)
- `src/lib/speech-normalize.ts` : « 1 399 FCFA » → « mille trois cent quatre-vingt-dix-neuf francs CFA », heures, dates, %, unités, ordinaux, siècles, abréviations (Dr, M., etc.), URL/e-mails. Texte affiché inchangé.
- Edge : sortie 96 kbit/s avec repli automatique à 48 kbit/s si refusé.

## 3. Bugs corrigés
1. Hauteur de voix des profils jamais appliquée (voir §1).
2. **Vitesse doublée** pour Edge et moteurs à clé API (SSML puis `playbackRate`) ; Kokoro idem.
3. Kokoro : fin des segments tronquée silencieusement (limite 510 phonèmes) → segments plus courts.
4. **Export audio** : seul le 1er sous-segment de chaque bloc était exporté, voix/vitesse ignorées, WAV concaténés avec leurs en-têtes (fichier corrompu) → réécrit, WAV fusionnés proprement.
5. **Quota** : les comptes Premium étaient limités à **1 500 caractères/jour** sur les moteurs avancés → plafond anti-abus à 150 000.
6. Préchargement du segment suivant inefficace (texte différent de celui lu).
7. Césure de fin de ligne jamais recollée (regex `-]` erronée).
8. Export : moteur « google » forcé même si un autre était choisi.

## 4. À faire de votre côté
1. Déployer `clone-server/` (30 min, gratuit) puis ajouter `AVY_CLONE_URL` et `AVY_CLONE_TOKEN` dans Vercel/Netlify.
2. **Sécurité (important)** : le mot de passe administrateur figurait en clair dans le README et comme valeur par défaut dans `src/lib/admin-auth.ts`. J'ai retiré le README, mais le **code garde le repli par défaut** pour ne pas vous bloquer. Définissez `AVY_ADMIN_PASSWORD` et `AVY_ADMIN_SECRET` en production avec un **nouveau** mot de passe (l'ancien doit être considéré comme exposé), puis supprimez le repli.

## 5. Limites honnêtes
- Le serveur gratuit (CPU) est **lent** (≈ 1 à 5 s de calcul par seconde d'audio) et s'endort après ~48 h : bon pour tester, courts textes, export ; pour lire de longs livres avec votre voix, un petit GPU sera nécessaire plus tard (même code).
- Qualité réelle du clone non mesurée ici : à écouter après déploiement. Meilleurs résultats : 10-20 s, pièce calme, texte lu en entier.
- Voix Kokoro (IA locale) : une seule voix française (`ff_siwis`) existe ; Edge reste le meilleur choix gratuit pour le français.
- `next build` n'a pas pu aller au bout ici (Google Fonts injoignable depuis mon environnement) ; `tsc` passe (0 nouvelle erreur) et les 3 erreurs ESLint restantes existaient déjà dans le code d'origine.
- Moteurs écartés : XTTS-v2, Voxtral TTS, Fish Audio S2 (poids non commerciaux) ; Chatterbox (retiré en août 2026).

## 6. Tests
`node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/test-speech-normalize.mjs` (66), `test-audio-utils.mjs` (14), `test-voice-reference.mjs` (15), `test-voice-match.mjs` (12) ; serveur : `cd clone-server && AVY_FAKE_ENGINE=1 CLONE_TOKEN=secret pytest -q` (6).
