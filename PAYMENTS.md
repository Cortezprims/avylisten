# AVYLISTEN — Paiements Mobile Money (FAPSHI + PAWAPAY)

Deux passerelles de paiement réelles sont intégrées, pour la boutique
d'ebooks (marketplace) **et** l'abonnement Premium.

## Couverture

| Passerelle | Pays | Devise(s) |
| --- | --- | --- |
| **FAPSHI** | Cameroun uniquement | XAF (FCFA) |
| **PAWAPAY** | 22 pays : Bénin, Burkina Faso, Cameroun, Centrafrique, Côte d'Ivoire, RD Congo, Éthiopie, Gabon, Ghana, Kenya, Lesotho, Malawi, Mozambique, Nigeria, Congo-Brazzaville, Rwanda, Sénégal, Sierra Leone, Tanzanie, Ouganda, Zambie, Zimbabwe | devise locale par pays (XOF, XAF, GHS, KES, ETB, ZMW, MWK, MZN, NGN, RWF, SLE, TZS, UGX, CDF, USD) |

Chaque pays expose ses opérateurs réels (MTN MoMo, Orange Money, M-Pesa,
Wave, Airtel Money, Moov, EcoCash…) — liste complète dans
`src/lib/payments/registry.ts`, alignée sur la documentation officielle des
deux passerelles.

> Le Cameroun est couvert par les deux passerelles : l'utilisateur choisit.

## Parcours de paiement (sécurisé)

1. L'utilisateur choisit le **pays** → les passerelles disponibles pour ce
   pays s'affichent → l'**opérateur** (et son **numéro** pour PAWAPAY).
2. Le serveur (`/api/payments/initiate`) enregistre l'intention dans
   `payments/{id}` (Firestore, règles strictes) **avant** d'appeler la
   passerelle.
3. FAPSHI génère un **lien de paiement** (nouvel onglet) ; PAWAPAY envoie un
   **prompt PIN** sur le téléphone du payeur.
4. La modale interroge `/api/payments/status/{id}` toutes les 5 s. À chaque
   appel, le serveur **re-vérifie le statut directement auprès de la
   passerelle** (jamais de confiance au corps d'un webhook) :
   - FAPSHI : `GET /payment-status/{transId}` — `SUCCESSFUL|FAILED|EXPIRED`
   - PAWAPAY : `GET /v2/deposits/{depositId}` — `COMPLETED|FAILED`
5. Dès confirmation **par la passerelle**, le serveur exécute le fulfilling :
   - achat ebook → document `purchases/{uid}_{ebookId}` (idempotent) ;
   - abonnement Premium → `users/{uid}.plan = "premium"`.

Les webhooks (`/api/payments/webhook/fapshi`, `/api/payments/webhook/pawapay`)
répondent 200 : le modèle de sécurité (règles Firestore) exige un jeton
utilisateur pour écrire, donc la confirmation repose sur le polling du
client, qui porte ce jeton. C'est le même niveau de garantie : la source de
vérité reste la passerelle, interrogée par le serveur.

## Conversion des devises

Les prix AVYLISTEN sont en XAF. Pour les pays PAWAPAY dont la devise
n'est pas le FCFA, le serveur convertit (table `src/lib/payments/currency.ts`,
taux de référence BCEAO/BEAC ±3 %) et arrondit selon les règles de la
passerelle (décimales supportées ou pas). L'écran de paiement montre
toujours le **montant local + l'équivalent XAF** avant confirmation.

## Configuration (Vercel)

1. Importez le dépôt dans Vercel (framework Next.js détecté).
2. **Settings → Environment Variables** (Production + Preview) :
   - `FAPSHI_API_USER`, `FAPSHI_API_KEY` (FAPSHI, Cameroun)
   - `PAWAPAY_API_TOKEN` (PAWAPAY, 22 pays)
   - `FIRESTORE_PROJECT_ID=avylisten`
   - facultatif : `FAPSHI_BASE_URL`, `PAWAPAY_BASE_URL` (sandbox/tests)
3. Déployez. `GET /api/payments/providers` doit lister les deux passerelles
   avec `enabled: true`.
4. Dans le tableau de bord FAPSHI, pointez le webhook (par service) vers
   `https://<votre-domaine>/api/payments/webhook/fapshi`. Dans le tableau de
   bord PAWAPAY (Callbacks), `https://<votre-domaine>/api/payments/webhook/pawapay`.

Sans ces variables, l'application fonctionne normalement ; la modale de
paiement affiche « Aucune passerelle active » et l'onglet démo reste
disponible.

## Fichiers clés

- `src/lib/payments/registry.ts` — pays/opérateurs/devises (public)
- `src/lib/payments/fapshi.ts`, `pawapay.ts` — clients passerelles (serveur)
- `src/lib/payments/core.ts` — initiation, vérification, fulfilling
- `src/lib/payments/firestore-rest.ts` — écritures Firestore (jeton utilisateur)
- `src/app/api/payments/*` — routes REST
- `src/components/app/pay-modal.tsx` — modale partagée marketplace + premium
- `firestore.rules` — règles `payments/{id}` (immuabilité montant/ebook)
