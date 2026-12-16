# Déploiement AVYLISTEN sur Vercel

## État du dépôt (16/12/2026)

L'import du code source AVYLISTEN est **terminé et vérifié** : les 145 fichiers
de la liste d'import sont présents sur la branche `main` et identiques
octet/octet à la référence locale (comparaison SHA des blobs git).

Les 8 fichiers qui divergeaient (versions antérieures poussées depuis une
archive ZIP) ont été rétablis en versions canoniques :

| Fichier | Correctif |
| --- | --- |
| `package.json` | Versions npm valides : `@radix-ui/react-collapsible ^1.1.11` et `@radix-ui/react-tabs ^1.1.12` (les versions divergentes n'existaient pas sur npm et faisaient échouer `npm install`) |
| `vercel.json` | Ajout de l'en-tête `Cache-Control: no-store` sur `/api/payments/*` (les statuts de paiement ne doivent jamais être mis en cache) |
| `scripts/verify-edge-port.mjs` | Import relatif `../src/lib/edge-drm.ts` (plus de chemin absolu du sandbox) |
| `scripts/generate-icons.mjs` | Version canonique (`import.meta.dirname`) |
| `scripts/package_source.py` | Version canonique |
| `examples/websocket/frontend.tsx` | Parenthèse fermée ligne 170 (erreur de syntaxe TypeScript) |
| `scripts/edge-voices-probe.mjs` | Ordre des opérandes rétabli ligne 854 |
| `README.md` | Version canonique du projet (fonctionnalités, stack, structure, déploiement) |

Le dépôt est donc prêt pour le déploiement — aucune étape de correction
manuelle n'est nécessaire.

---

## Étape 1 — Importer le projet dans Vercel

1. Ouvrez https://vercel.com/new
2. **Import Git Repository** → sélectionnez `Cortezprims/avylisten` → **Import**
   (si le dépôt n'apparaît pas : *Adjust GitHub App Permissions* → accorder
   l'accès au dépôt)
3. Framework Preset : **Next.js** — détecté automatiquement, ne rien modifier
   (la région `fra1` et la commande d'installation sont déjà fixées dans
   `vercel.json`)
4. **Deploy** — le premier build prend généralement 2 à 4 minutes. Le script
   `postinstall` copie le worker pdf.js, génère les icônes via sharp et lance
   `prisma generate`.

## Étape 2 — Renseigner les variables d'environnement

Project Settings → **Environment Variables** → collez les 15 variables du
fichier [`env.vercel.txt`](./env.vercel.txt) (cocher **Production ET Preview**) :

| Groupe | Variables |
| --- | --- |
| Paiements FAPSHI | `FAPSHI_API_USER`, `FAPSHI_API_KEY` |
| Paiements Pawapay | `PAWAPAY_API_TOKEN` |
| Administration | `AVY_ADMIN_EMAIL`, `AVY_ADMIN_PASSWORD`, `AVY_ADMIN_SECRET` |
| Stockage serveur | `AVY_DATA_DIR=/tmp/avy-data` |
| Firestore | `FIRESTORE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `MEASUREMENT_ID` |
| Build (Prisma scaffold) | `DATABASE_URL=file:./db/custom.db` |

Les clés de paiement se récupèrent dans les dashboards :
- FAPSHI : https://dashboard.fapshi.com → Paramètres API
- Pawapay : https://dashboard.pawapay.com → API Keys → générer un JWT

Après ajout des variables : **Deployments** → redéployer (ou Push un commit)
pour que les nouvelles variables soient prises en compte.

## Étape 3 — Vérifications post-déploiement

1. Ouvrir `https://<domaine>/` → la landing AVYLISTEN s'affiche
2. `https://<domaine>/api/payments/providers` → les passerelles configurées
   apparaissent avec `"enabled": true`
3. `Ctrl/Cmd + K` → la palette de commandes s'ouvre
4. Menu du navigateur → « Installer l'application » → la PWA s'installe
5. `/admin` → connexion avec le compte admin → espace administrateur accessible

## Étape 4 — Firebase (si fonctions cloud utilisées)

1. Console Firebase → Authentication → **Settings → Authorized domains** →
   ajouter le domaine Vercel (`<projet>.vercel.app`)
2. Firestore → **Rules** → publier le contenu de `firestore.rules` du dépôt

## Étape 5 — Webhooks des passerelles (recommandé)

Sans webhook, le statut des paiements est vérifié par polling serveur (fonctionne,
mais moins réactif). Pour recevoir les notifications en temps réel :

- **FAPSHI** : dashboard → Paramètres API → webhook →
  `https://<domaine>/api/payments/webhook/fapshi`
- **Pawapay** : dashboard → configuration → callback →
  `https://<domaine>/api/payments/webhook/pawapay`

---

## Limites connues sur le plan gratuit Vercel

- **Données serveur éphémères** : `AVY_DATA_DIR` pointe vers `/tmp`, qui n'est
  pas persistant entre les instances (clés TTS saisies dans l'espace admin,
  échantillons de voix). Les données métier (utilisateurs, ebooks, achats,
  journal des paiements) sont dans Firestore et persistent.
- **SQLite/Prisma** : le schéma est un scaffold du template, non utilisé au
  runtime — aucune base SQL à provisionner.
- Chaque push sur `main` déclenche un redéploiement automatique.

## Sécurité du dépôt

Le dépôt étant **public**, aucun secret ne doit y être stocké :
`env.vercel.txt` est distribué en modèle avec valeurs vides ; conservez vos
valeurs réelles hors dépôt (gestionnaire de mots de passe ou variables
Vercel directement).
