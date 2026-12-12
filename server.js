// REMAINDER — tiny zero-dependency server.
// Free app is static. The dossier module + cause data live in private/ and are
// delivered ONLY with a valid HMAC entitlement token, issued after the server
// verifies a paid Stripe Checkout Session directly with Stripe's API.
// User inputs never reach this server: the dossier runs in the buyer's browser.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const PRIVATE = path.join(ROOT, "private");
const DATA = process.env.REMAINDER_DATA_DIR || path.join(ROOT, "data");
const PORT = Number(process.env.PORT || 3235);
const HOST = process.env.HOST || "127.0.0.1";
const SITE = (process.env.REMAINDER_SITE_URL || "https://remainder.meshpointsystems.com").replace(/\/$/, "");
const PRICE_CENTS = 999; // $9.99 — Jason, Dec 10 2026

const STRIPE_KEY =
  process.env.STRIPE_SECRET_KEY ||
  process.env.STRIPE_LIVE_SECRET_KEY ||
  process.env.STRIPE_API_KEY ||
  "";
const TOKEN_SECRET = process.env.REMAINDER_TOKEN_SECRET || "";
if (!TOKEN_SECRET) { console.error("REMAINDER_TOKEN_SECRET missing"); process.exit(1); }
if (!STRIPE_KEY) console.error("WARNING: no Stripe key in env; checkout disabled");

fs.mkdirSync(DATA, { recursive: true });
const STORE = path.join(DATA, "claimed-sessions.json");
function loadStore() { try { return JSON.parse(fs.readFileSync(STORE, "utf8")); } catch { return {}; } }
function saveStore(s) { const t = STORE + ".tmp"; fs.writeFileSync(t, JSON.stringify(s), { mode: 0o600 }); fs.renameSync(t, STORE); }

// ---- entitlement tokens: base64url(payload).base64url(hmac) ----
function b64u(b) { return Buffer.from(b).toString("base64url"); }
function mintToken(sessionId) {
  const payload = { v: 1, app: "remainder", iat: Math.floor(Date.now() / 1000),
    sid: crypto.createHash("sha256").update(sessionId).digest("hex").slice(0, 16) };
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifyToken(token) {
  if (typeof token !== "string" || token.length > 512) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expect = crypto.createHmac("sha256", TOKEN_SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString()); return p.app === "remainder" ? p : null; }
  catch { return null; }
}

// ---- Stripe (REST, no SDK) ----
async function stripe(method, apiPath, params) {
  const res = await fetch(`https://api.stripe.com${apiPath}`, {
    method,
    headers: { Authorization: `Bearer ${STRIPE_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function send(res, code, body, type = "application/json", extra = {}) {
  res.writeHead(code, { "Content-Type": type, "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer", ...extra });
  res.end(body);
}
function json(res, code, obj) { send(res, code, JSON.stringify(obj)); }
function readBody(req) {
  return new Promise((resolve) => { let d = ""; req.on("data", c => { d += c; if (d.length > 8192) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(d || "{}")); } catch { resolve({}); } }); });
}

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/health") return json(res, 200, { ok: true, app: "remainder", checkout: Boolean(STRIPE_KEY) });

    if (url.pathname === "/api/checkout" && req.method === "POST") {
      if (!STRIPE_KEY) return json(res, 503, { error: "checkout unavailable" });
      const { status, json: s } = await stripe("POST", "/v1/checkout/sessions", {
        mode: "payment",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(PRICE_CENTS),
        "line_items[0][price_data][product_data][name]": "REMAINDER — The Dossier",
        "line_items[0][price_data][product_data][description]": "Your odds age by age, what buys time back, life in weeks, the counts, cause-of-death distribution, inheritance checklist, and PDF. One payment, kept on your device.",
        "metadata[app]": "remainder",
        success_url: `${SITE}/?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${SITE}/#dossier`,
      });
      if (status !== 200 || !s.url) { console.error("stripe session failed", status, s.error?.code || ""); return json(res, 502, { error: "checkout failed" }); }
      return json(res, 200, { url: s.url });
    }

    if (url.pathname === "/api/claim" && req.method === "POST") {
      if (!STRIPE_KEY) return json(res, 503, { error: "checkout unavailable" });
      const { session_id } = await readBody(req);
      if (typeof session_id !== "string" || !/^cs_(live|test)_[A-Za-z0-9]+$/.test(session_id))
        return json(res, 400, { error: "bad session" });
      const store = loadStore();
      if (store[session_id]) return json(res, 409, { error: "already claimed" });
      const { status, json: s } = await stripe("GET", `/v1/checkout/sessions/${session_id}`);
      if (status !== 200) return json(res, 403, { error: "session not found" });
      const ok = s.payment_status === "paid" && s.amount_total === PRICE_CENTS &&
        s.currency === "usd" && s.metadata?.app === "remainder" && s.mode === "payment";
      if (!ok) return json(res, 403, { error: "not a paid REMAINDER session" });
      // Re-check under fresh read, then record BEFORE issuing.
      const store2 = loadStore();
      if (store2[session_id]) return json(res, 409, { error: "already claimed" });
      store2[session_id] = { claimedAt: new Date().toISOString() };
      saveStore(store2);
      return json(res, 200, { token: mintToken(session_id) });
    }

    if (url.pathname === "/api/dossier") {
      const auth = req.headers.authorization || "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!verifyToken(token)) return json(res, 401, { error: "no valid entitlement" });
      const code = fs.readFileSync(path.join(PRIVATE, "dossier.js"));
      return send(res, 200, code, "text/javascript; charset=utf-8", { "Cache-Control": "private, no-store" });
    }

    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "not found" });

    // Static free app only. Allowlist, no traversal.
    const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) return send(res, 404, "not found", "text/plain");
    const file = path.join(PUBLIC, name);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile())
      return send(res, 404, "not found", "text/plain");
    return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || "application/octet-stream",
      { "Cache-Control": name === "index.html" ? "no-cache" : "public, max-age=3600" });
  } catch (e) { console.error(e.message); return json(res, 500, { error: "server error" }); }
});
server.listen(PORT, HOST, () => console.log(`remainder on ${HOST}:${PORT} checkout=${Boolean(STRIPE_KEY)}`));
