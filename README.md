# Avylisten — Code source complet

Application web de lecture audio de documents (Text-To-Speech) développée avec
**Next.js 16**, **TypeScript**, **Tailwind CSS 4**, **shadcn/ui**, **Prisma** et
**Firebase**. Boutique d'ebooks intégrée et espace administrateur complet.

## Contenu de l'archive

```
avylisten/
├── src/
│   ├── app/                      # Pages Next.js (App Router)
│   │   ├── page.tsx              # Point d'entrée, routage des écrans
│   │   ├── layout.tsx            # Layout racine (thème, police, Toaster)
│   │   ├── globals.css           # Design system (couleurs, thème sombre)
│   │   └── api/
│   │       ├── tts/route.ts        # Route TTS unifiée (4 moteurs gratuits + 4 payants)
│   │       └── admin/
│   │           ├── keys/route.ts   # Gestion des clés API TTS payantes (admin)
│   │           └── verify/route.ts # Vérification des identifiants administrateur
│   ├── components/
│   │   ├── app/                  # Écrans de l'application
│   │   │   ├── landing.tsx       # Page d'accueil publique
│   │   │   ├── auth.tsx          # Inscription / connexion (email + Google)
│   │   │   ├── cgu.tsx           # Conditions générales d'utilisation
│   │   │   ├── onboarding.tsx    # Tour de bienvenue
│   │   │   ├── library.tsx       # Bibliothèque de documents
│   │   │   ├── upload.tsx        # Import de documents
│   │   │   ├── player.tsx        # Lecteur audio avec suivi de lecture
│   │   │   ├── settings.tsx      # Paramètres (voix, vitesse, pitch...)
│   │   │   ├── pricing.tsx       # Page tarifs (free / premium)
│   │   │   ├── upgrade.tsx       # Passage Premium
│   │   │   ├── marketplace.tsx   # Boutique d'ebooks publique + checkout + Mes achats
│   │   │   ├── admin.tsx         # Espace administrateur (5 onglets)
│   │   │   ├── shell.tsx         # Coque de navigation (sidebar / header)
│   │   │   └── logo.tsx          # Logo Avylisten
│   │   └── ui/                   # Composants shadcn/ui (button, dialog...)
│   ├── lib/
│   │   ├── tts-manager.ts        # Gestionnaire multi-moteurs TTS + fallback
│   │   ├── tts-engines.ts        # Catalogue des 8 moteurs et de toutes les voix
│   │   ├── tts-keys.ts           # Canal des clés API payantes (stockage serveur)
│   │   ├── admin-config.ts       # Configuration du compte administrateur
│   │   ├── admin-auth.ts         # Secret d'API des routes administrateur
│   │   ├── marketplace.ts        # Ebooks, achats, ventes, codes promo
│   │   ├── document-parsers.ts   # Parsers PDF, DOCX, TXT, MD, RTF, HTML
│   │   ├── text-processing.ts    # Nettoyage/segmentation du texte
│   │   ├── firebase.ts           # Auth + Firestore + fonctions admin
│   │   ├── store.ts              # Store global Zustand (état + persistance)
│   │   ├── idb.ts                # Couche IndexedDB (stockage local)
│   │   ├── plans.ts              # Système freemium (limites, quotas)
│   │   ├── edge-drm.ts           # Synthèse vocale Edge (Microsoft)
│   │   └── db.ts                 # Client Prisma
│   └── hooks/                    # Hooks React (use-mobile, use-toast)
├── public/
│   ├── icons/                    # Icônes PWA (192, 512, maskable, apple)
│   ├── manifest.webmanifest      # Manifeste PWA
│   ├── sw.js                     # Service worker (offline)
│   ├── logo.svg                  # Logo vectoriel
│   └── pdf.worker.min.mjs        # Worker PDF.js (parsing des PDF)
├── prisma/schema.prisma          # Schéma de base de données
├── firestore.rules               # Règles de sécurité Firestore (à publier)
├── scripts/                      # Scripts utilitaires (icônes, tests...)
├── package.json                  # Dépendances et scripts npm
├── .env.example                  # Variables d'environnement à configurer
└── ...                           # Configs TS / Tailwind / ESLint / Next
```

## Prérequis

- **Node.js 20+** ou **Bun**
- Un compte Firebase (gratuit) pour l'authentification et la synchronisation

## Installation

1. Décompressez l'archive puis installez les dépendances :

   ```bash
   cd avylisten
   bun install        # ou : npm install
   ```

2. Copiez le fichier d'environnement et créez la base SQLite :

   ```bash
   cp .env.example .env
   mkdir -p db
   bun run db:generate
   bun run db:push    # ou : npx prisma db push
   ```

3. **Configuration Firebase** — ouvrez `src/lib/firebase.ts` et remplacez les
   constantes de configuration (`firebaseConfig`) par celles de votre projet
   Firebase (Console Firebase → Paramètres du projet → Vos applications).
   Activez l'authentification **Email/Mot de passe** et **Google**, puis
   créez une base **Firestore**.

4. **Règles Firestore** — copiez le contenu de `firestore.rules` dans :
   Console Firebase → Firestore Database → Règles → Publier.
   (Voir la section « Règles Firestore » ci-dessous.)

5. Lancez le serveur de développement :

   ```bash
   bun run dev        # ou : npm run dev
   ```

   L'application est accessible sur **http://localhost:3000**.

## Compte administrateur

L'espace administrateur est accessible avec :

| Champ | Valeur |
|---|---|
| E-mail / Compte Google | `avydigitalbusiness@gmail.com` |
| Mot de passe | défini par la variable `AVY_ADMIN_PASSWORD` (voir ci-dessous) |

**Important** : créez d'abord ce compte dans Firebase (inscription avec cet
e-mail et le mot de passe que vous avez choisi). La connexion détecte automatiquement l'e-mail
administrateur et :

- attribue le rôle **Administrateur** (badge dans le menu) ;
- débloque **toutes les fonctionnalités Premium** (documents illimités, toutes
  les voix, export MP3, jusqu'à 20 Mo par fichier) ;
- redirige vers l'**espace administrateur** après connexion.

Dans l'espace admin (5 onglets) :
- **Vue d'ensemble** : statistiques (ebooks, ventes, revenus, moteurs actifs) ;
- **Moteurs TTS** : ajoutez vos clés API OpenAI / ElevenLabs / Azure / Google
  Cloud — elles sont testées par une synthèse réelle, puis le moteur et ses
  voix sont activés automatiquement dans toute l'application ;
- **Marketplace** : ajoutez, modifiez, publiez vos ebooks en vente ;
- **Ventes & promos** : historique des ventes + création de codes promo ;
- **Utilisateurs** : liste des comptes, donner/retirer Premium.

Surcharge possible via variables d'environnement (recommandé en production) :

```bash
AVY_ADMIN_EMAIL=avydigitalbusiness@gmail.com
AVY_ADMIN_PASSWORD=choisissez-un-mot-de-passe-long-et-unique
AVY_ADMIN_SECRET=un-secret-long-et-aleatoire
```

## Moteurs Text-To-Speech

L'application embarque **huit moteurs TTS avec bascule automatique** en cas
de défaillance (fallback) :

| Moteur | Type | Usage |
|---|---|---|
| **ElevenLabs** | Payant (clé admin) | Voix ultra-réalistes, multilingues |
| **OpenAI TTS** | Payant (clé admin) | Voix naturelles (Alloy, Nova, Echo…) |
| **Azure Speech** | Payant (clé admin) | Centaines de voix neuronales Microsoft |
| **Google Cloud TTS** | Payant (clé admin) | Voix WaveNet / Neural2 |
| **AvyVoice Neural (Z.ai)** | Gratuit | Voix neuronales très naturelles |
| **Voix Edge (Microsoft)** | Gratuit | Denise, Henri, Vivienne… |
| **Google TTS** | Gratuit | Fiabilité Google, multilingue |
| **Web Speech** | Navigateur | Hors-ligne, sans quota |

Les moteurs payants ne s'activent que lorsque l'administrateur a enregistré
une clé API valide dans l'espace administrateur. Les clés sont stockées sur
le serveur (`data/tts-keys.json`, dossier ignoré par git) et ne sont **jamais**
exposées aux utilisateurs.

## Règles Firestore

Le fichier `firestore.rules` est inclus à la racine du projet. Copiez son
contenu dans Console Firebase → Firestore Database → Règles, puis cliquez
sur **Publier**. Résumé :

- `users/{uid}` : chaque utilisateur lit/modifie **son** profil ; l'admin
  lit et ajuste tous les profils ;
- `users/{uid}/docs/*` : bibliothèque privée de chaque utilisateur ;
- `ebooks/*` : catalogue **public** en lecture (visiteurs non connectés) ;
  écriture réservée à l'admin ;
- `purchases/*` : lecture par le propriétaire ou l'admin ; création par
  l'acheteur avec son uid (prix/statut non falsifiables) ; remboursement
  réservé à l'admin ;
- `config/promo/codes/*` : codes promo lisibles à l'achat, créés/supprimés
  par l'admin ;
- tout le reste : refus par défaut.

## Boutique d'ebooks (Marketplace)

- **Publique** : les visiteurs parcourent le catalogue sans compte
  (recherche, catégories, tris, fiches détaillées avec aperçu gratuit) ;
- **Achat** : l'utilisateur est redirigé vers l'authentification s'il n'est
  pas connecté (inscription en 30 secondes), puis checkout (Mobile Money,
  carte, portefeuille — paiement simulé, branchement PSP en production) ;
- **Mes achats** : téléchargement du contenu et **import en un clic** dans
  la bibliothèque pour l'écoute Text-To-Speech.

## Scripts utiles

```bash
bun run dev         # Développement (http://localhost:3000)
bun run build       # Build de production
bun run start       # Serveur de production
bun run lint        # Vérification ESLint
bun run db:push     # Synchronise le schéma Prisma avec la base
```

## Comptes et plans

- **Plan gratuit** : 3 documents, 1 Mo/fichier, 50 000 caractères,
  15 min/mois de voix PRO, 3 marque-pages ;
- **Plan Premium** : illimité (2900 FCFA/mois ou 29 000 FCFA/an) ;
- **Administrateur** : tous les droits Premium, gratuitement et sans limite ;
- Les limites exactes sont définies dans `src/lib/plans.ts`.


---

## LIVRAISON 2 (10/12/2026) — Voicestudio, design, 1 399 FCFA, PWA

Voir `RAPPORT-MISE-A-JOUR.md` pour le détail. Points clés :
- Voicestudio complet (profils, mélangeur IA locale Kokoro vérifié, clonage ElevenLabs via clé admin, dictionnaire de prononciation).
- Premium à 1 399 FCFA/mois partout ; plan effectif admin = Premium.
- Vérification d'e-mail obligatoire ; mode local supprimé ; mot de passe oublié.
- Sécurité serveur : sessions admin HMAC (2 h), /api/tts authentifié + quotas, /api/extract anti-SSRF, ebooks : texte intégral dans ebooks/{id}/content/full (lecture : admin/gratuit/achat).
- +64 voix Edge vérifiées, moteur « Voix IA locale », imports texte/URL/OCR, stats d'écoute, lecture enchaînée, PWA v2 (manifest enrichi, SW offline, install iOS).
- Vérifié : tsc 0 erreur, eslint 0/0, build OK, curl 401/403, manifest 4 raccourcis, deep links 200.
- Paiement toujours simulé (brancher un PSP réel dans UpgradeModal pour la production).


## LIVRAISON 3 (10/12/2026)
Clonage de voix natif dans le Voicestudio (analyse locale : hauteur/genre/débit → pitch Edge en demi-tons) — ElevenLabs en option premium. Palette de commandes Ctrl+K, bouton Rechercher, barre d'onglets mobile. Détail : RAPPORT-MISE-A-JOUR.md.


## LIVRAISON 4 (12/12/2026)
Paiements Mobile Money réels : FAPSHI (Cameroun) + PAWAPAY (22 pays) pour la boutique d'ebooks et l'abonnement Premium. Modale partagée, re-vérification serveur auprès de la passerelle, règles Firestore payments, conversion XAF→devise locale, config Vercel (.env.example, PAYMENTS.md). Tests 16/16. Détail : RAPPORT-MISE-A-JOUR.md / PAYMENTS.md.


## LIVRAISON 5 (17/12/2026) — Voix et clonage améliorés (outils 100 % gratuits)

Détail complet : `RAPPORT-AMELIORATIONS.md`. Points clés :
- **Clonage IA réel** (AvyClone, Qwen3-TTS Apache-2.0) : dossier `clone-server/` (gratuit, hébergeable sur Hugging Face Spaces) + route `/api/voicestudio/clone-free` + enregistrement guidé avec nettoyage audio et rapport de qualité.
- **Corrections de bugs** : hauteur de voix jamais appliquée (« voix proche »), vitesse doublée (Edge et moteurs à clé), textes Kokoro tronqués, export audio incomplet/corrompu, quota Premium limité à 1 500 caractères/jour, préchargement inefficace, césure de mots.
- **Qualité de lecture** : normalisation du français (nombres, FCFA, heures, dates, abréviations), Edge en 96 kbit/s avec repli automatique.
- Tests : `node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/test-*.mjs` ; serveur : `cd clone-server && AVY_FAKE_ENGINE=1 CLONE_TOKEN=secret pytest -q`.
