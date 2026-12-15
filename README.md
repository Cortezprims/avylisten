# AVYLISTEN

**AVYLISTEN** est une application web de lecture et de synthèse vocale : elle
transforme vos documents (PDF, DOCX, TXT, MD, images avec OCR) en audio
naturel grâce à plusieurs moteurs de synthèse vocale, avec une boutique
d'ebooks, un abonnement Premium, des passerelles Mobile Money et une
administration complète.

## Fonctionnalités

- **Synthèse vocale multi-moteurs** : moteurs locaux gratuits côté navigateur
  (Kokoro, voix système, Edge TTS) et moteurs premium côté serveur (OpenAI,
  ElevenLabs, Azure, Google Cloud — clés fournies par l'administrateur).
- **Voicestudio** : clonage de voix à partir d'un échantillon, analyse de la
  voix (genre, âge estimé, tone), lecture des ebooks avec la voix clonée.
- **Bibliothèque** : import de documents, lecture PDF intégrée (pdf.js),
  position de lecture mémorisée, synchronisation cloud (Firestore).
- **Marketplace** : boutique d'ebooks — navigation libre, achat par Mobile
  Money, import dans la bibliothèque et lecture immédiate en TTS.
- **Paiements Mobile Money** : FAPSHI (Cameroun, FCFA) et Pawapay (22 pays,
  devise locale) — voir [PAYMENTS.md](./PAYMENTS.md).
- **Abonnement Premium** : 1 399 FCFA/mois — voix premium, clonage illimité,
  export audio, etc. L'administrateur dispose de l'accès Premium complet.
- **Espace administrateur** : console protégée (session 2 h signée, liée au
  compte Firebase admin) — gestion des clés API TTS, des ebooks publiés, des
  prix et du catalogue.
- **Command palette** (barre de raccourcis `Ctrl/Cmd + K`) : navigation rapide
  vers toutes les pages, actions et fonctions.
- **PWA** : installable depuis le navigateur, fonctionne hors ligne
  (service worker), responsive mobile/tablette/desktop.
- **Authentification** : email/mot de passe + Google, vérification d'email,
  réinitialisation de mot de passe, règles Firestore strictes.

## Stack technique

| Couche | Technologie |
| --- | --- |
| Front | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Radix UI, Zustand, Framer Motion |
| Synthèse vocale | Web Speech API, Kokoro (WASM navigateur), Edge TTS (SSML), OpenAI / ElevenLabs / Azure / Google Cloud (serveur) |
| Documents | pdf.js, mammoth (DOCX), react-markdown, OCR (reconnaissance d'images) |
| Backend | Routes API Next.js (Node.js runtime) — aucune clé secrète côté client |
| Cloud | Firebase Auth + Firestore (règles strictes : `firestore.rules`) |
| Paiements | FAPSHI, Pawapay (serveur uniquement) |

## Structure du projet

```
├── src/
│   ├── app/                    # App Router Next.js
│   │   ├── api/
│   │   │   ├── payments/       # initiate, status, providers, webhooks
│   │   │   ├── admin/          # clés TTS (protégé), vérification session
│   │   │   ├── tts/            # synthèse serveur (authentifiée)
│   │   │   ├── extract/        # extraction de texte des documents
│   │   │   └── voicestudio/    # clonage de voix
│   │   ├── page.tsx            # point d'entrée (app complète)
│   │   └── globals.css
│   ├── components/
│   │   ├── app/                # écrans : landing, auth, library, player,
│   │   │                       # marketplace, voicestudio, admin, pay-modal…
│   │   └── ui/                 # composants shadcn/ui
│   ├── lib/                    # logique : TTS, Firebase, paiements,
│   │                           # marketplace, plans, auth serveur…
│   └── hooks/
├── public/                     # manifest PWA, service worker, icônes*
│   └── icons/                  # *régénérées par scripts/generate-icons.mjs
├── scripts/                    # postinstall, génération d'icônes, outils dev
├── prisma/schema.prisma        # scaffold template (non utilisé au runtime)
├── firestore.rules              # règles Firestore à déployer
├── PAYMENTS.md                 # documentation des passerelles de paiement
└── vercel.json
```

## Démarrage rapide

```bash
npm install          # exécute aussi copy-pdf-worker + génération des icônes
cp .env.example .env # puis renseigner les clés (facultatives en local)
npm run dev          # http://localhost:3000
```

Sans aucune clé configurée, l'application fonctionne : voix locales gratuites,
documents, bibliothèque locale. Les fonctions cloud (sync, marketplace,
paiements) s'activent dès que Firebase/Auth est joignable et que les clés
correspondantes existent.

## Variables d'environnement

Voir [`.env.example`](./.env.example) pour la liste complète avec
commentaires. Les essentielles en production :

| Variable | Rôle | Obligatoire |
| --- | --- | --- |
| `FAPSHI_API_USER` + `FAPSHI_API_KEY` | Passerelle FAPSHI (Cameroun) | Pour les paiements CM |
| `PAWAPAY_API_TOKEN` | Passerelle Pawapay (JWT) | Pour les paiements (22 pays) |
| `AVY_ADMIN_EMAIL` + `AVY_ADMIN_PASSWORD` | Connexion espace admin | Recommandé |
| `AVY_ADMIN_SECRET` | Signature des sessions admin | Recommandé |
| `AVY_DATA_DIR` | Dossier des données serveur | `/tmp/avy-data` sur Vercel |
| `FIRESTORE_PROJECT_ID` | Projet Firestore | `avylisten` par défaut |

> **Sécurité** : aucune clé n'est exposée au navigateur. Tous les appels aux
> passerelles et aux moteurs TTS payants passent par des routes API serveur.

## Déploiement sur Vercel

1. **Importer le dépôt** : [vercel.com/new](https://vercel.com/new) → choisir
   ce dépôt → framework **Next.js** détecté automatiquement (region `fra1`,
   install `npm install` via `vercel.json`).
2. **Environment Variables** (Production + Preview) : voir le tableau
   ci-dessus. `AVY_DATA_DIR=/tmp/avy-data`.
3. **Deploy**. Vérifications post-déploiement :
   - `https://<domaine>/api/payments/providers` → passerelles `enabled: true` ;
   - installation PWA depuis le navigateur ;
   - `Ctrl/Cmd + K` → commande palette.
4. **Webhooks passerelles** (recommandé, le statut est sinon vérifié par
   polling serveur) :
   - FAPSHI : `https://<domaine>/api/payments/webhook/fapshi`
   - Pawapay : `https://<domaine>/api/payments/webhook/pawapay`
5. **Firestore** : déployer les règles —
   `firebase deploy --only firestore:rules` (fichier `firestore.rules`).

### Notes serverless

- `AVY_DATA_DIR` pointe vers `/tmp` : les données serveur (clés TTS stockées
  via l'espace admin, échantillons de voix) sont **éphémères** entre les
  instances. Les données métier (users, ebooks, achats, paiements) sont dans
  Firestore et persistent. Pour un stockage serveur durable, brancher un
  stockage managé (voir `src/lib/tts-keys.ts`).
- SQLite/Prisma (`prisma/schema.prisma`) est un scaffold du template, non
  utilisé au runtime — aucune base SQL à provisionner.

## Administration

- Compte admin par défaut : `AVY_ADMIN_EMAIL` (sinon le compte Firebase
  configuré dans `src/lib/admin-config.ts`).
- Connexion → session signée 2 h (`AVY_ADMIN_SECRET`), liée à l'UID Firebase
  admin.
- L'admin a l'accès Premium complet sans abonnement.

## Sécurité

- Règles Firestore strictes (`firestore.rules`) : textes intégraux des ebooks
  payants dans une sous-collection réservée (admin + acheteurs), journal
  `payments/{id}` immuable côté client, champ `plan` non falsifiable.
- Routes TTS serveur authentifiées (quota selon plan).
- Aucune clé secrète dans le dépôt ni le bundle client (`/data/` est ignoré
  par git).

## Licence

Projet privé — © AVYLISTEN / Avy Digital Business. Tous droits réservés.
