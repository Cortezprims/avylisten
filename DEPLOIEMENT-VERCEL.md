# AVYLISTEN — Déploiement sur Vercel

Guide pas-à-pas pour mettre AVYLISTEN en ligne sur Vercel à partir du dépôt
GitHub **`Cortezprims/avylisten`** (branche `main`).

---

## 1. État du dépôt — correctifs appliqués

Les 8 fichiers qui bloquaient le build Vercel ont été corrigés et poussés sur
`main` (vérification byte-par-byte faite sur `raw.githubusercontent.com`) :

| # | Fichier | Correctif |
|---|---------|-----------|
| 1 | `package.json` | Versions de dépendances valides (`@radix-ui/react-collapsible`, `@radix-ui/react-tabs`, …) → `npm install` passe |
| 2 | `vercel.json` | `framework: nextjs`, `installCommand: npm install`, région `fra1`, `Cache-Control: no-store` sur `/api/payments/*` |
| 3 | `README.md` | Version corrigée |
| 4 | `scripts/edge-voices-probe.mjs` | Ligne 854 rétablie : `sameBytesAsControl: base ? base.bytes === c.bytes : null` |
| 5 | `scripts/verify-edge-port.mjs` | Chemins de sandbox supprimés |
| 6 | `scripts/generate-icons.mjs` | Version corrigée |
| 7 | `scripts/package_source.py` | Version corrigée |
| 8 | `examples/websocket/frontend.tsx` | En-tête `Cache-Control` ajouté (~lignes 165-175) |

Ajouts pour le déploiement :

- `env.vercel.txt` — modèle public des variables d'environnement (valeurs
  secrètes **volontairement vides**).
- `DEPLOIEMENT-VERCEL.md` — le présent guide.

Le build n'a plus aucun bloqueur connu : les 3 étapes du `postinstall`
(`copy-pdf-worker.mjs`, `generate-icons.mjs`, `prisma generate`) ont été
testées avec succès.

---

## 2. Prérequis

- Un compte [Vercel](https://vercel.com) (le plan Hobby suffit ; l'équipe
  `avydigitalbusiness-5115` existe déjà).
- Le dépôt GitHub `Cortezprims/avylisten` accessible par l'application Vercel
  sur GitHub.
- Les secrets réels, à récupérer une seule fois :
  - **FAPSHI** : <https://dashboard.fapshi.com> → Paramètres API
    (`FAPSHI_API_USER`, `FAPSHI_API_KEY`) ;
  - **Pawapay** : <https://dashboard.pawapay.com> → API Keys → générer un JWT
    (`PAWAPAY_API_TOKEN`) ;
  - **Firebase** : console Firebase → Paramètres du projet → Vos applications
    (Web) → configuration (`FIREBASE_*`, `MEASUREMENT_ID`) ;
  - **Admin** : e-mail + mot de passe admin, et un secret HMAC généré avec
    `openssl rand -hex 32` (`AVY_ADMIN_SECRET`).

---

## 3. Étape 1 — Importer le dépôt

1. Ouvrir <https://vercel.com/new>.
2. Si `avylisten` n'apparaît pas dans la liste des dépôts : cliquer
   **Adjust GitHub App Permissions** et cocher `Cortezprims/avylisten`.
3. Cliquer **Import** en face du dépôt. Nom du projet suggéré : `avylisten`.

---

## 4. Étape 2 — Variables d'environnement

Avant de cliquer sur **Deploy**, ouvrir la section **Environment Variables** et
coller le contenu de `env.vercel.txt` (les noms à gauche, vos valeurs réelles à
droite). Cocher **Production** et **Preview** pour chaque variable.

| Variable | Obligatoire | Source |
|----------|:-----------:|--------|
| `FAPSHI_API_USER` | pour payer | Dashboard FAPSHI |
| `FAPSHI_API_KEY` | pour payer | Dashboard FAPSHI |
| `PAWAPAY_API_TOKEN` | pour payer | Dashboard Pawapay (JWT) |
| `AVY_ADMIN_EMAIL` | oui | Votre e-mail admin |
| `AVY_ADMIN_PASSWORD` | oui | Mot de passe admin |
| `AVY_ADMIN_SECRET` | **oui** | `openssl rand -hex 32` |
| `AVY_DATA_DIR` | non | Laisser `/tmp/avy-data` |
| `FIRESTORE_PROJECT_ID` | oui | Console Firebase |
| `FIREBASE_API_KEY` | oui | Console Firebase (clé Web, publique par conception) |
| `FIREBASE_AUTH_DOMAIN` | oui | Console Firebase |
| `FIREBASE_STORAGE_BUCKET` | oui | Console Firebase |
| `FIREBASE_MESSAGING_SENDER_ID` | oui | Console Firebase |
| `FIREBASE_APP_ID` | oui | Console Firebase |
| `MEASUREMENT_ID` | non | Console Firebase (Analytics) |
| `DATABASE_URL` | non | `file:./db/custom.db` (scaffold Prisma) |
| `FAPSHI_BASE_URL` | non | Défaut : `https://live.fapshi.com` |
| `PAWAPAY_BASE_URL` | non | Défaut : `https://api.pawapay.io` |

> Sans les variables FAPSHI/PAWAPAY, l'application démarre normalement ; les
> paiements restent simplement désactivés (`/api/payments/providers` → liste
> vide). Elles peuvent donc être ajoutées après coup.

> `AVY_ADMIN_SECRET` est **obligatoire** sur Vercel : le système de fichiers y
> est en lecture seule, le repli « clé éphémère » de `src/lib/admin-auth.ts`
> ferait expirer les sessions admin à chaque démarrage de fonction.

---

## 5. Étape 3 — Déployer

Vercel détecte Next.js automatiquement. `vercel.json` impose déjà :

- `framework` : `nextjs` — build `next build` par défaut, rien à modifier ;
- `installCommand` : `npm install` (le `postinstall` copie le worker PDF,
  génère les icônes et lance `prisma generate`) ;
- région `fra1` (Francfort, la plus proche de l'Afrique centrale) ;
- `Cache-Control: no-store` sur `/api/payments/*`.

Cliquer **Deploy** et attendre la fin du build (2 à 4 minutes). L'URL de
production ressemble à `https://avylisten.vercel.app` (ou
`https://<projet>.vercel.app`).

---

## 6. Étape 4 — Après le premier déploiement

1. **Firebase Authorized domains** — console Firebase → Authentication →
   Settings → Authorized domains : ajouter le domaine de production
   (`<projet>.vercel.app`). Sinon, la connexion Firebase sera refusée depuis
   le domaine Vercel.
2. **Webhooks de paiement** (URL de callback à coller dans chaque dashboard) :
   - FAPSHI : `https://<domaine>/api/payments/webhook/fapshi` ;
   - Pawapay : `https://<domaine>/api/payments/webhook/pawapay`.
3. Si des variables ont été ajoutées **après** le déploiement, faire
   **Redeploy** (Vercel → Deployments → ⋯ → Redeploy) pour qu'elles soient
   prises en compte.

---

## 7. Étape 5 — Vérifications

| Test | Attendu |
|------|---------|
| `GET https://<domaine>/api` | Réponse JSON de santé |
| `GET https://<domaine>/api/payments/providers` | Liste des providers actifs (FAPSHI / Pawapay si configurés) |
| Connexion Firebase depuis l'app | Aucune erreur « domaine non autorisé » |
| Connexion admin (e-mail + mot de passe + compte Firebase correspondant) | Jeton de session délivré par `/api/admin/verify` |
| Upload d'un document → extraction → TTS | Pipeline complet fonctionnel |

---

## 8. Dépannage

| Symptôme | Cause probable / solution |
|----------|---------------------------|
| Build échoue sur `npm install` | Vérifier que le dépôt utilisé est bien `Cortezprims/avylisten` @ `main` (correctif `package.json` déjà appliqué) |
| Build échoue sur `prisma generate` | `DATABASE_URL` absente → ajouter `file:./db/custom.db` |
| `/api/payments/providers` renvoie `[]` | Variables FAPSHI/PAWAPAY manquantes ou mal orthographiées |
| Connexion Firebase refusée | Domaine Vercel absent des **Authorized domains** Firebase |
| Sessions admin qui expirent immédiatement | `AVY_ADMIN_SECRET` non définie |
| Fichiers qui disparaissent entre les requêtes | Stockage serverless éphémère (`/tmp`) — comportement attendu ; les données persistantes passent par Firestore |
| Webhooks jamais reçus | Vérifier l'URL exacte (`/api/payments/webhook/fapshi` et `/api/payments/webhook/pawapay`) et le protocole `https` |

---

## 9. Note de sécurité importante

Le mot de passe admin par défaut est présent en clair dans
`src/lib/admin-auth.ts` comme valeur de repli. Le dépôt étant public :

1. définir **obligatoirement** `AVY_ADMIN_PASSWORD` et `AVY_ADMIN_EMAIL` dans
   Vercel (elles priment sur le repli) ;
2. à terme, supprimer le repli du code source et changer le mot de passe.
