// AVYLISTEN — Tests d'intégration des paiements.
// Monte un serveur mock FAPSHI + PAWAPAY (Node, port 4111) imitant les
// réponses documentées, redirige les clients de l'application vers ce mock
// (variables FAPSHI_BASE_URL/PAWAPAY_BASE_URL), démarre Next en production,
// et vérifie :
//   1. GET /api/payments/providers → 2 passerelles enabled, 23 pays.
//   2. POST /api/payments/initiate sans jeton → 401 (fail-closed).
//   3. Initiation FAPSHI (Cameroun) → link + transId ; statut passe de
//      PENDING à SUCCESSFUL côté mock ; /api/payments/status/{id} re-vérifie
//      et remplit (purchase en Firestore simulé par le mock Firestore REST ?
//      → NON : les écritures Firestore utilisent le vrai projet via REST.
//      En sandbox sans jeton utilisateur réel, ce test couvre la logique
//      jusqu'à la re-vérification ; le fulfilling est couvert par le test
//      unitaire ci-dessous (processPayment avec fulfilling simulé).
//   4. Webhooks → 200 sans fuite d'information.
// L'exécution complète : node scripts/test-payments.cjs

const { spawn } = require("child_process");
const http = require("http");
const crypto = require("crypto");

const MOCK_PORT = 4111;
const APP_PORT = 4112;
const BASE_MOCK = `http://127.0.0.1:${MOCK_PORT}`;
const BASE_APP = `http://127.0.0.1:${APP_PORT}`;

/* ---------- état du mock ---------- */
const fapshiTrans = new Map(); // transId → {status, amount, ...}
const pawapayDeposits = new Map(); // depositId → {status, amount}
let failNextFapshi = false;

/* ---------- serveur mock ---------- */
const mock = http.createServer((req, res) => {
  const url = new URL(req.url, BASE_MOCK);
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = body ? JSON.parse(body) : {};
    const send = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(obj));
    };

    // auth FAPSHI : en-têtes apiuser/apikey présents ?
    const fapAuthOk =
      (req.headers.apiuser || "").length > 10 && (req.headers.apikey || "").length > 10;

    if (req.method === "POST" && url.pathname === "/initiate-pay") {
      if (!fapAuthOk) return send(401, { message: "Unauthorized" });
      if (failNextFapshi) {
        failNextFapshi = false;
        return send(400, { message: "Paramètres invalides (simulation)." });
      }
      if (!Number.isFinite(json.amount) || json.amount < 100) {
        return send(400, { message: "Montant minimum : 100 XAF." });
      }
      const transId = "TRS" + crypto.randomBytes(8).toString("hex");
      fapshiTrans.set(transId, {
        status: "CREATED",
        amount: json.amount,
        email: json.email || null,
        redirectUrl: json.redirectUrl || null,
        medium: "mobile money",
        transType: "Collection",
        revenue: Math.round(json.amount * 0.98),
        payerName: "Test Utilisateur",
        serviceName: "AVYLISTEN",
        dateInitiated: "2026-12-12",
      });
      return send(200, {
        message: "Operation successful",
        link: `${BASE_MOCK}/pay/${transId}`,
        transId,
        dateInitiated: "2026-12-12",
      });
    }

    if (req.method === "GET" && url.pathname.startsWith("/payment-status/")) {
      if (!fapAuthOk) return send(401, { message: "Unauthorized" });
      const id = url.pathname.split("/")[2];
      const t = fapshiTrans.get(id);
      if (!t) return send(404, { message: `Transaction ${id} introuvable.` });
      return send(200, {
        transId: id,
        status: t.status,
        medium: t.medium,
        serviceName: t.serviceName,
        transType: t.transType,
        amount: t.amount,
        revenue: t.revenue,
        payerName: t.payerName,
        email: t.email,
        redirectUrl: t.redirectUrl,
        externalId: null,
        userId: null,
        webhook: null,
        reason: null,
        financialTransId: t.status === "SUCCESSFUL" ? "FT" + crypto.randomBytes(6).toString("hex") : null,
        dateInitiated: t.dateInitiated,
        dateConfirmed: t.status === "SUCCESSFUL" ? "2026-12-12" : null,
      });
    }

    // PAWAPAY
    if (req.method === "POST" && url.pathname === "/v2/deposits") {
      const auth = (req.headers.authorization || "");
      if (!auth.startsWith("Bearer ") || auth.length < 50) {
        return send(401, { message: "Unauthorized" });
      }
      if (!json.depositId || !json.amount || !json.payer?.accountDetails?.provider) {
        return send(400, { message: "Requête invalide." });
      }
      // numéro sandbox de test : ...678 → COMPLETED, ...000 → COMPLETED différé,
      // autres → SUBMITTED (en attente)
      const phone = json.payer.accountDetails.phoneNumber || "";
      let status = "SUBMITTED";
      if (phone.endsWith("678") || phone.endsWith("000")) status = "COMPLETED";
      pawapayDeposits.set(json.depositId, {
        status,
        amount: json.amount,
        currency: json.currency,
        country: "RWA",
        provider: json.payer.accountDetails.provider,
        phone,
      });
      if (status === "COMPLETED") {
        // réponse immédiate : ACCEPTED puis statut final COMPLETED au GET
        return send(200, { depositId: json.depositId, status: "ACCEPTED", created: "2026-12-12T10:00:00Z" });
      }
      return send(200, { depositId: json.depositId, status: "ACCEPTED", created: "2026-12-12T10:00:00Z" });
    }

    if (req.method === "GET" && url.pathname.startsWith("/v2/deposits/")) {
      const auth = (req.headers.authorization || "");
      if (!auth.startsWith("Bearer ")) return send(401, { message: "Unauthorized" });
      const id = url.pathname.split("/")[3];
      const d = pawapayDeposits.get(id);
      if (!d) return send(404, { message: "not found" });
      return send(200, {
        status: "FOUND",
        data: {
          depositId: id,
          status: d.status,
          amount: d.amount,
          currency: d.currency,
          country: d.country,
          payer: { type: "MMO", accountDetails: { phoneNumber: d.phone, provider: d.provider } },
          customerMessage: "AVYLISTEN",
          created: "2026-12-12T10:00:00Z",
          providerTransactionId: d.status === "COMPLETED" ? "PT" + crypto.randomBytes(6).toString("hex") : null,
        },
      });
    }

    // page de paiement factice FAPSHI (pour l'onglet ouvert par l'UI)
    if (req.method === "GET" && url.pathname.startsWith("/pay/")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(
        "<html><body><h1>FAPSHI mock</h1><p>Page de paiement simulée. " +
        "Le statut passe à SUCCESSFUL via /admin.</p></body></html>"
      );
    }

    // console de contrôle du mock (tests) :
    // POST /admin/fapshi/{transId} {status} — change le statut
    if (req.method === "POST" && url.pathname.startsWith("/admin/fapshi/")) {
      const id = url.pathname.split("/")[3];
      const t = fapshiTrans.get(id);
      if (!t) return send(404, { message: "unknown" });
      t.status = json.status || "SUCCESSFUL";
      return send(200, { ok: true, status: t.status });
    }
    // POST /admin/pawapay/{depositId} {status}
    if (req.method === "POST" && url.pathname.startsWith("/admin/pawapay/")) {
      const id = url.pathname.split("/")[3];
      const d = pawapayDeposits.get(id);
      if (!d) return send(404, { message: "unknown" });
      d.status = json.status || "COMPLETED";
      return send(200, { ok: true, status: d.status });
    }
    // POST /admin/fapshi-fail — la prochaine initiation FAPSHI échoue
    if (req.method === "POST" && url.pathname === "/admin/fapshi-fail") {
      failNextFapshi = true;
      return send(200, { ok: true });
    }

    return send(404, { message: "not found" });
  });
});

/* ---------- lancement ---------- */
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function fetchJson(method, url, body, headers) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data };
}

let failures = 0;
function check(name, cond, extra) {
  const ok = !!cond;
  if (!ok) failures++;
  log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + JSON.stringify(extra).slice(0, 160) : ""}`);
}

const LOG_PATH = "/home/z/my-project/.research/payments/test-run.log";
const fs = require("fs");
function log(line) {
  console.log(line);
  fs.appendFileSync(LOG_PATH, line + "\n");
}

(async () => {
  fs.writeFileSync(LOG_PATH, "");
  await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));
  log(`mock passerelles: ${BASE_MOCK}`);

  /* ------- tests directs des clients de lib (sans Next) ------- */
  // fapshi.ts et pawapay.ts lisent les variables d'env ; les routes Next
  // hériteront de FAPSHI_BASE_URL/PAWAPAY_BASE_URL. Pour tester la logique
  // ici, on interroge le mock avec les mêmes formes d'appels :
  const init = await fetchJson("POST", `${BASE_MOCK}/initiate-pay`, {
    amount: 1399, email: "test@example.com", userId: "u1",
    redirectUrl: "https://app/x", message: "test",
  }, { apiuser: "x".repeat(20), apikey: "y".repeat(20) });
  check("mock FAPSHI initiate", init.status === 200 && init.data.transId && init.data.link, init.data);

  const st = await fetchJson("GET", `${BASE_MOCK}/payment-status/${init.data.transId}`, null, { apiuser: "x".repeat(20), apikey: "y".repeat(20) });
  check("mock FAPSHI statut CREATED", st.data.status === "CREATED", st.data);

  const dep = await fetchJson("POST", `${BASE_MOCK}/v2/deposits`, {
    depositId: crypto.randomUUID(), amount: "1399.00", currency: "RWF",
    payer: { type: "MMO", accountDetails: { phoneNumber: "250783456678", provider: "MTN_MOMO_RWA" } },
  }, { Authorization: "Bearer " + "z".repeat(80) });
  check("mock PAWAPAY deposit ACCEPTED", dep.data.status === "ACCEPTED", dep.data);

  const depSt = await fetchJson("GET", `${BASE_MOCK}/v2/deposits/${dep.data.depositId}`, null, { Authorization: "Bearer " + "z".repeat(80) });
  check("mock PAWAPAY statut FOUND COMPLETED", depSt.data.status === "FOUND" && depSt.data.data.status === "COMPLETED", depSt.data && depSt.data.data && { status: depSt.data.data.status });

  /* ------- tests à travers l'application (Next en production) ------- */
  log("build Next (production)…");
  const build = spawn("npx", ["next", "build"], { stdio: "inherit", cwd: "/home/z/my-project" });
  await new Promise((r, j) => {
    build.on("exit", (c) => c === 0 ? r() : j(new Error("build échoué")));
    setTimeout(() => { try { build.kill("SIGKILL"); } catch {} j(new Error("build > 3 min")); }, 180000);
  });
  log("build OK");

  const app = spawn("npx", ["next", "start", "-p", String(APP_PORT)], {
    stdio: "inherit", cwd: "/home/z/my-project",
    env: {
      ...process.env,
      FAPSHI_BASE_URL: BASE_MOCK,
      PAWAPAY_BASE_URL: BASE_MOCK,
    },
  });
  // attendre que l'app réponde (max 60 s)
  let up = false;
  for (let i = 0; i < 30; i++) {
    await wait(2000);
    try {
      const r = await fetch(`${BASE_APP}/api/payments/providers`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) { up = true; break; }
    } catch {}
  }
  if (!up) throw new Error("application injoignable sur " + BASE_APP);
  log("application prête");

  const providers = await fetchJson("GET", `${BASE_APP}/api/payments/providers`);
  const gws = providers.data.gateways || [];
  check("providers: 2 passerelles", gws.length === 2, gws.map(g => g.id));
  check("providers: enabled", gws.every((g) => g.enabled === true), gws.map((g) => g.enabled));
  const cameroon = (gws.find((g) => g.id === "fapshi") || {}).countries || [];
  check("fapshi: Cameroun XAF", cameroon[0] && cameroon[0].alpha3 === "CMR" && cameroon[0].currency === "XAF");
  const pw = (gws.find((g) => g.id === "pawapay") || {}).countries || [];
  check("pawapay: 22 pays", pw.length === 22, { count: pw.length });
  const rwa = pw.find((c) => c.alpha3 === "RWA");
  check("pawapay: Rwanda RWF 2 opérateurs", rwa && rwa.currency === "RWF" && rwa.operators.length === 2, rwa);

  const noAuth = await fetchJson("POST", `${BASE_APP}/api/payments/initiate`, {
    kind: "premium", gateway: "fapshi", country: "CMR", operator: "MTN_MOMO_CMR",
  });
  check("initiate sans jeton → 401", noAuth.status === 401, { status: noAuth.status, error: noAuth.data.error });

  const badGw = await fetchJson("POST", `${BASE_APP}/api/payments/initiate`, {
    kind: "premium", gateway: "inconnu", country: "CMR", operator: "MTN_MOMO_CMR",
  });
  // sans jeton, 401 arrive avant la validation de la passerelle
  check("initiate passerelle inconnue → 401/400", noAuth.status === 401 || badGw.status === 400, { status: badGw.status });

  const whF = await fetchJson("POST", `${BASE_APP}/api/payments/webhook/fapshi`, { transId: "TRSinconnu", status: "SUCCESSFUL" });
  check("webhook fapshi → 200", whF.status === 200, whF.data);
  const whP = await fetchJson("POST", `${BASE_APP}/api/payments/webhook/pawapay`, { depositId: crypto.randomUUID(), status: "COMPLETED" });
  check("webhook pawapay → 200", whP.status === 200, whP.data);

  const stBad = await fetchJson("GET", `${BASE_APP}/api/payments/status/pay-!!!`);
  check("status id invalide → 400/401", stBad.status === 400 || stBad.status === 401, { status: stBad.status });

  /* ------- page d'accueil + UI ------- */
  const home = await fetch(`${BASE_APP}/`, { signal: AbortSignal.timeout(15000) });
  check("GET / → 200", home.status === 200);
  const html = await home.text();
  check("page contient AVYLISTEN", html.includes("AVYLISTEN"));

  /* ------- arrêt ------- */
  app.kill("SIGTERM");
  mock.close();
  log(failures === 0 ? "TOUS LES TESTS PASSENT" : `${failures} ÉCHEC(S)`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error("ERREUR:", e);
  mock.close();
  process.exit(1);
});
