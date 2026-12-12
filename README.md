# REMAINDER

**Live: https://remainder.meshpointsystems.com**

Eight questions. One number: a free, live countdown of your estimated remaining
time. If you want the deeper picture, an optional one-time **$9.99 dossier** —
your odds age by age, what buys time back, your life in weeks, the counts, and a
practical checklist for what you leave behind.

No account. No sign-up. **Your answers never leave your browser** — the math
runs on your device, and the server never sees them. No tracking, no ads.

## Honesty first

- The number is an **actuarial estimate, not a death date**. Nobody knows that
  date; this is a model built on real life tables, presented as one.
- Baselines are **UN World Population Prospects 2024** life expectancy at birth
  for 40 countries, spot-verified against the published tables (see
  `RESEARCH.md`).
- Remaining time is **conditional on being alive today** — it is not
  "life expectancy at birth minus your age" (that naive formula understates a
  70-year-old's remaining years by more than half; see `RESEARCH.md` for the
  comparison, RMSE 6.4 years vs 0.46 for the model below).
- Lifestyle adjustments are **illustrative proportional-hazard shifts**, not
  UN/WHO figures and not medical advice. The dossier says so where it shows
  them.

## How the math works

- A **Siler hazard model** (competing infant / constant / Gompertz senescent
  mortality) is calibrated per country and sex so the model's life expectancy
  at birth equals the UN baseline.
- Your remaining life expectancy is the integral of the survival curve
  **conditional on having reached your current age**.
- Lifestyle answers (smoking, exercise, BMI, sleep, family history) enter as
  proportional hazards on the senescent term, clamped to a −12-year worst case
  that the dossier labels **CAPPED** instead of hiding.
- The paid dossier's survival curve, coin-flip (median) age, "what buys time
  back" levers and counts are all computed by **re-running this same model** —
  lever deltas are never hardcoded (a test asserts exactly that).
- Cause-of-death shares use WHO Global Health Estimates 2023 where available
  and are labelled as shares among the six leading causes, not of all deaths.

## Architecture

Zero-dependency Node server (`server.js`, only `node:http/fs/path/crypto`):

- `public/` — the free app, served statically. Fully usable without paying.
- `private/dossier.js` — the paid dossier module and its cause data. It is
  **never shipped to the browser up front**: the server delivers it only
  against a valid HMAC entitlement token, `GET /api/dossier`.
- `POST /api/checkout` creates a Stripe Checkout Session ($9.99, USD,
  metadata `app=remainder`).
- `POST /api/claim` verifies the session **directly with Stripe's API**
  (paid, 999 cents, USD, correct metadata) before minting a one-per-session
  entitlement token. There is no webhook and no `?paid=1` shortcut — an unpaid
  or forged session gets a 403, a replayed claim a 409.
- The token is kept by the buyer (including an `#access=` restore link), so
  there are no accounts and no password database to breach.

## Run it locally

```sh
cp .env.example .env   # fill in a Stripe TEST key + any token secret
set -a; . ./.env; set +a
node server.js         # http://127.0.0.1:3235
```

Checkout is disabled (503) when no Stripe key is set; the free app works
regardless.

## Tests

```sh
node test-math.mjs      # conditional-expectancy model vs published anchors
node test-dossier.mjs   # 69 dossier checks: survival curve, lever reruns, counts
```

## Repository layout note

This repo mirrors the deployed tree on the production server: `server.js`,
`public/` (web root), `private/`, tests, `RESEARCH.md`. Stale pre-deploy
drafts that once sat at the local project root are intentionally not included;
`public/` is the live truth.

## License

MIT — see `LICENSE`. Built to be given away.
