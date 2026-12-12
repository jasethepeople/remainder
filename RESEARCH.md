# REMAINDER — research: conditional life expectancy + data spot-verification

Researched 2026-12-10. Research only; no app code was changed. All model outputs below were
computed by running the exact JS in §1.3 under node (not hand-estimated).

## Bottom line

1. **The data in the app is real.** All 10 spot-checked baselines (US/JP/NG/IN/UA × both sexes)
   match UN WPP 2024 (2023) to rounding. US and Japan cause rates match WHO's published country
   pages to the displayed decimal. Nigeria causes are plausible but one entry needs a check (§2.2).
2. **The arithmetic is the problem, and it is severe.** `remaining = e0 − age` has RMSE **6.4 years**
   against published life tables and tells every user older than their country's e0 that they have
   0.4 years left (the floor). A 65-year-old Nigerian man gets 0.4 years; the UN table says 12.0.
   The replacement model below has RMSE **0.46 years**, max error 0.80, on the same 32 anchors.
3. **One presentation bug worth fixing regardless:** the cause bar normalizes the top six causes
   to 100%, so the percentages are not shares of deaths (§2.3). US male ischaemic heart disease
   renders as ~40% of the bar; it is roughly 16% of all deaths.

---

# 1. Conditional life expectancy method

## 1.1 Chosen method: Siler (child + Makeham + Gompertz) hazard, level solved from e0

One hazard function, three additive components:

```
mu(x) = 0.6·child·exp(−0.6x)      early-childhood mortality, decaying
      + c                           Makeham background (infection, injury, violence)
      + a·exp(b·x)                  Gompertz senescence
```

with the shape parameters made functions of e0, and the Gompertz **level `a` solved numerically
so the model reproduces the country's e0 exactly**. Then `e(age) = ∫ S(t)/S(age) dt`.

Parameters (fitted, see §1.4 honesty note):

| Parameter | Formula | e0=54 | e0=77 | e0=88 |
|---|---|---|---|---|
| Gompertz ageing rate `b` | `0.10 + 0.0005·(e0−75)` | 0.090 | 0.101 | 0.106 |
| Cumulative child hazard | `0.004 + 0.0001·max(0, 80−e0)²` | 0.072 | 0.005 | 0.004 |
| Makeham `c` (`d=max(0,85−e0)`) | `0.00006·d + 0.000004·d²` | 0.0057 | 0.0007 | 0 |
| Gompertz level `a` | bisection until model e(0) = e0 | — | — | — |

### Why this one, and not the alternatives

- **Plain Gompertz/Gompertz–Makeham calibrated to e0 alone fails at the low end.** Nigeria's e0 of
  54 is mostly child and infectious mortality, not fast ageing: a Nigerian who reaches 65 still has
  12.0 years (UN). A model with no child term has to burn that mortality in adulthood to hit e0=54,
  and then badly understates e(65) and e(80). The e0-dependent child + background terms are what
  let one equation span e0 = 54 to 88. This is the whole ballgame for a 40-country table.
- **`b` rising with e0** encodes rectangularization: long-lived populations die in a narrower age
  window. Without it, Japan female e(80) overshot by ~1.2 years; with it, +0.72.
- **A fixed e(x)/e0 ratio curve** (SSA shape scaled) is simpler but structurally wrong: e(65)/e0 is
  0.22 for Nigerian men and 0.24 for US men, while e(15)/e0 is 0.89 vs 0.81 — the shape itself
  changes with e0, which a single ratio curve cannot express. It also needs an embedded table and
  interpolation, i.e. more code and more opaque constants than the hazard model.
- **Real UN conditional tables per country** would be strictly better and they exist (WPP 2024
  publishes complete single-age life tables; see §1.6). If Jason ever wants the upgrade, that is
  the upgrade: 40 countries × 2 sexes × e(x) every 5 years ≈ 1,600 numbers, ~12 KB. The model
  below is the right answer *given only e0*, which was the constraint, and it is within half a year.
- A Kannisto logistic cap on old-age hazard was tested and **rejected**: the fit pushed the cap so
  high it did nothing at the anchor ages, so it was dropped rather than kept as decoration. Cost:
  e(100) for very high e0 runs a little generous (Japan F ≈ 3.4). Acceptable; see floors.

## 1.2 Validation anchors (published)

- **SSA 2022 period life table** (2025 Trustees Report), exact-age life expectancy:
  male e(0)=74.74, e(40)=37.67, e(65)=17.48, e(80)=8.11, e(90)=3.91;
  female e(0)=80.18, e(40)=41.86, e(65)=20.12, e(80)=9.49, e(90)=4.62.
  https://www.ssa.gov/oact/STATS/table4c6_2022_TR2025.html
  (CDC's 2022 US life tables agree: e0 74.8 M / 80.2 F, e(65) 17.5 / 20.2 —
  https://www.cdc.gov/nchs/data/nvsr/nvsr74/nvsr74-02.pdf)
- **UN WPP 2024, 2023**, e(0)/e(15)/e(65)/e(80) by sex, as tabulated from the UN DESA release:
  https://en.wikipedia.org/wiki/List_of_countries_by_life_expectancy
  (UN source: https://desapublications.un.org/publications/world-population-prospects-2024-summary-results ;
  Japan e(65) 20.0 M / 24.8 F independently corroborated at https://snaplongevity.com/country/japan
  and https://thedeathcalculator.com/life-expectancy-by-country/ , which also gives Nigeria
  e(65) 12.0 M / 12.3 F and India 14.8 / 16.1.)

Note the SSA and UN US rows are *different e0s* (74.74 vs 76.86 for men) — that is useful, not a
conflict: the model is fed each source's own e0 and must reproduce that source's shape.

## 1.3 Exact code (vanilla JS, tested under node)

Replaces the body of the estimate in `buildEstimate`. ~30 lines, no table, runs in <5 ms
(50 bisection steps × 481-point grid; cache per e0 if desired, not necessary).

```js
function remainingLife(e0, age, adjustmentYears = 0) {
  e0 = Math.min(90, Math.max(45, e0));
  age = Math.min(115, Math.max(0, age));
  const A = Math.min(4, Math.max(-12, adjustmentYears));
  const HR = Math.exp(-A / 10);
  const b = 0.10 + 0.0005 * (e0 - 75);                    // Gompertz ageing rate
  const child = 0.004 + 0.0001 * Math.max(0, 80 - e0) ** 2; // cum. child hazard
  const d = Math.max(0, 85 - e0);
  const c = 0.00006 * d + 0.000004 * d * d;               // Makeham background
  const STEP = 0.25, N = 480;                             // 0..120
  const base = [], gom = [];
  for (let i = 0; i <= N; i++) { const x = i * STEP;
    base.push(child * (1 - Math.exp(-0.6 * x)) + c * x);
    gom.push((Math.exp(b * x) - 1) / b); }
  const survival = a => base.map((v, i) => Math.exp(-v - a * gom[i]));
  const integral = S => { let s = 0; for (let i = 0; i < N; i++) s += (S[i] + S[i+1]) / 2 * STEP; return s; };
  let lo = 1e-8, hi = 0.01;                               // solve Gompertz level a: e(0)=e0
  for (let k = 0; k < 50; k++) { const m = Math.sqrt(lo * hi);
    if (integral(survival(m)) > e0) lo = m; else hi = m; }
  const S = survival(Math.sqrt(lo * hi));
  const i0 = Math.min(N - 1, Math.round(age / STEP));
  let e = 0;
  for (let i = i0; i < N; i++) {
    const s1 = Math.pow(S[i] / S[i0], HR), s2 = Math.pow(S[i+1] / S[i0], HR);
    e += (s1 + s2) / 2 * STEP; }
  return Math.min(Math.max(0.4, e), Math.max(0.4, 120 - age));
}
```

Wiring: `remainingYears = remainingLife(baseline, age, adjustmentFor(inputs))` and
`adjustedLifeExpectancy = age + remainingYears` (the "halfway" line and milestones then stay
coherent at every age). Delete the `baseline ± 12/15` clamp — the clamp now lives on the
adjustment total inside the function. Age is rounded to the 0.25-year grid; if the countdown
should move smoothly with exact age, interpolate between the two neighbouring grid points or
set `STEP = 0.05` (still trivial cost).

## 1.4 Predicted vs actual

Model fed **only e0**. Error = model − published. "App now" = `max(0.4, e0 − age)`.

| Table | e0 | Anchor | Model | Actual | Error | App now |
|---|---|---|---|---|---|---|
| SSA22 US M | 74.74 | e(40) | 38.14 | 37.67 | +0.47 | 34.7 |
| | | e(65) | 16.98 | 17.48 | −0.50 | 9.7 |
| | | e(80) | 7.78 | 8.11 | −0.33 | 0.4 |
| | | e(90) | 3.93 | 3.91 | +0.02 | 0.4 |
| SSA22 US F | 80.18 | e(40) | 41.81 | 41.86 | −0.05 | 40.2 |
| | | e(65) | 19.52 | 20.12 | −0.60 | 15.2 |
| | | e(80) | 9.33 | 9.49 | −0.16 | 0.4 |
| | | e(90) | 4.82 | 4.62 | +0.20 | 0.4 |
| UN23 US M | 76.86 | e(15)/e(65)/e(80) | 63.07 / 17.87 / 8.31 | 62.47 / 18.67 / 8.87 | +0.60 / −0.80 / −0.56 | 61.9 / 11.9 / 0.4 |
| UN23 US F | 81.85 | e(15)/e(65)/e(80) | 67.46 / 20.45 / 9.93 | 67.38 / 21.22 / 10.17 | +0.08 / −0.77 / −0.24 | 66.8 / 16.8 / 1.8 |
| UN23 JP M | 81.69 | e(15)/e(65)/e(80) | 67.31 / 20.36 / 9.87 | 66.93 / 19.98 / 9.27 | +0.38 / +0.38 / +0.60 | 66.7 / 16.7 / 1.7 |
| UN23 JP F | 87.74 | e(15)/e(65)/e(80) | 73.10 / 24.69 / 12.92 | 72.98 / 24.85 / 12.20 | +0.12 / −0.16 / +0.72 | 72.7 / 22.7 / 7.7 |
| UN23 NG M | 54.18 | e(15)/e(65)/e(80) | 47.66 / 12.30 / 5.48 | 48.20 / 11.99 / 5.11 | −0.54 / +0.31 / +0.37 | 39.2 / 0.4 / 0.4 |
| UN23 NG F | 54.74 | e(15)/e(65)/e(80) | 47.99 / 12.38 / 5.51 | 48.74 / 12.28 / 5.33 | −0.75 / +0.10 / +0.18 | 39.7 / 0.4 / 0.4 |
| UN23 IN M | 70.52 | e(15)/e(65)/e(80) | 58.15 / 15.52 / 6.97 | 57.75 / 14.76 / 7.29 | +0.40 / +0.76 / −0.32 | 55.5 / 5.5 / 0.4 |
| UN23 IN F | 73.60 | e(15)/e(65)/e(80) | 60.46 / 16.55 / 7.53 | 60.95 / 16.10 / 7.71 | −0.49 / +0.45 / −0.18 | 58.6 / 8.6 / 0.4 |
| UN23 UA M | 66.90 | e(15)/e(65)/e(80) | 55.61 / 14.54 / 6.46 | 52.52 / 14.74 / 8.37 | **+3.09** / −0.20 / **−1.91** | 51.9 / 1.9 / 0.4 |
| UN23 UA F | 80.20 | e(15)/e(65)/e(80) | 65.97 / 19.53 / 9.33 | 65.81 / 19.91 / 10.48 | +0.16 / −0.38 / −1.15 | 65.2 / 15.2 / 0.4 |

**Excluding Ukraine: n=32, RMSE 0.46 yr, max |error| 0.80 yr. Current app on the same anchors:
RMSE 6.39 yr.**

Honesty notes, do not skip:

- **This is an in-sample fit.** The five shape constants were grid-searched against these anchors
  (Ukraine excluded from the objective). 0.46 is therefore a floor on true error, not a forecast
  of it. What makes it defensible anyway: 5 constants against 32 points spanning e0 54–88, the
  functional form is the standard one, and no country gets its own knob. Expect ~0.5–1.0 yr on the
  other 35 countries, worse where mortality has an unusual shape.
- **Ukraine is the known failure, and it is informative.** War mortality is concentrated in young
  and middle-aged men, so e0 = 66.9 coexists with e(80) = 8.37 — old survivors live almost as long
  as American ones. No function of e0 alone can know that. Same warning, smaller, for RU, SD, YE,
  AF, MM (conflict), ZA/KE/UG (HIV-shaped adult mortality), and TR 2023 (earthquake year — the
  cause data literally contains "Natural disasters" at 50.5/100k for men). For those, treat the
  output as ±2 years and consider the real-tables upgrade in §1.6 if it matters.
- Sex enters only through e0. That works because the female advantage is mostly a level shift,
  but it is why JP F e(80) is the second-largest residual.

## 1.5 Lifestyle adjustments: proportional hazards, not year subtraction

Do not scale the years by an ad-hoc age factor. Convert the total adjustment to a **hazard ratio**
and raise the conditional survival curve to that power (already in the code above):

```
A  = clamp(adjustmentFor(inputs), −12, +4)     // nominal years, as currently coded
HR = exp(−A / 10)
S_adjusted(t | age) = S(t | age) ^ HR
remaining = ∫ S_adjusted
```

Why this is the right shape: it is the standard Cox proportional-hazards move, it can never produce
negative or absurd remaining life, the year-effect shrinks automatically as remaining life shrinks,
and risks combine multiplicatively instead of additively. The divisor **10** was calibrated so the
nominal years mean roughly what they say **at age 40 in a mid-e0 country** (where most of the
underlying literature estimates live): −7 nominal → −6.8 years at 40 for US men, −6.4 Japan F,
−7.6 Nigeria M. HR for current smoking alone = e^0.7 = **2.01**, which is squarely the published
all-cause hazard ratio for current vs never smokers (~2). That coincidence is the sanity check.

What the user actually sees (computed):

| Case | Age 40 | Age 65 | Age 80 | Age 90 |
|---|---|---|---|---|
| US M baseline (e0 76.9) | 39.5 | 17.9 | 8.3 | 4.2 |
| US M current smoker (−7) | 32.7 (−6.8) | 12.9 (−5.0) | ~5.3 (−3.0) | 2.5 (−1.8) |
| US M worst case (clamped −12) | — | 9.9 (−8.0) | — | — |
| US M exercise 5+/wk (+1.8) | — | 19.3 (+1.4) | — | — |
| NG M baseline (e0 54.2) | 29.2 | 12.3 | 5.5 | 2.8 |
| NG M smoker (−7) | 21.7 (−7.6) | 8.1 (−4.3) | — | 1.5 (−1.3) |
| JP F baseline (e0 87.7) | 48.2 | 24.7 | 12.9 | 7.1 |
| JP F smoker (−7) | 41.8 (−6.4) | 19.1 (−5.5) | — | 4.5 (−2.7) |

The 90-year-old smoker loses 1.8 of 4.2 years, not 7 of 4. Exactly the behaviour wanted, with no
special-casing.

Adjustment-set warnings (values themselves were out of scope, but these affect credibility):

1. **The baseline is a population average, the adjustments are written against a healthy
   reference.** e0 already includes the smokers, the sedentary and the obese. Giving a never-smoker
   0 and a current smoker −7 double-counts smoking prevalence and systematically understates
   everyone. Clean fix if Jason wants it: recentre so the population-average answer scores ≈0,
   e.g. never +1.5 / former 0 / current −5.5, and similar small positives for BMI 20–25, exercise
   3–4×, sleep 7–9, no family history. Right now the only positive in the whole instrument is
   exercise 5+ (+1.8), so the app can essentially only ever tell people they are below average —
   which is both statistically impossible and, for this product, maybe a deliberate tone choice.
   Flagging, not deciding.
2. **Overlap:** smoking, BMI 30+, no exercise, short sleep and family history are correlated and
   partly the same causal pathway. Raw worst case is −15.8; the **−12 clamp** is the overlap
   discount. Keep a clamp even if the number changes.
3. Individual magnitudes are broadly literature-shaped (smoking −7 is if anything conservative vs
   the ~10 years in Doll/Peto and Jha et al.; BMI 30+ −3, inactivity −2, short sleep −1.6 all
   plausible) but they are **not sourced in the code**, and the footer currently implies everything
   is UN/WHO. See §2.4.

## 1.6 Floors, ceilings, edges

- `e0` clamped to [45, 90] (table range is 54.2–87.7; the clamp only guards future data edits).
- `age` clamped to [0, 115]; grid ends at 120, so remaining is inherently ≤ 120 − age.
- Remaining floored at **0.4 yr** (keeps the existing product behaviour; with the new model the
  floor is almost never hit — e(115) ≈ 0.5–1.0 — instead of being hit by every older user).
- Adjustment total clamped to **[−12, +4]** → HR ∈ [0.67, 3.32].
- Expected age at death is then always > current age and increases with current age. That last
  property is the one users notice: surviving a year should buy you something, not cost a year.
- Under-18 users: the model is fine mathematically (child term), but the lifestyle questions are
  adult instruments. Consider an age gate or softening copy — product call.
- **Upgrade path if exactness is ever worth 12 KB:** UN WPP 2024 publishes complete life tables
  (single age, by sex, 2023) for all 40 countries. Embed e(x) at 5-year steps, interpolate, keep
  the hazard-ratio adjustment on top of the implied survival curve. That also fixes Ukraine.

---

# 2. Data spot-verification

## 2.1 Baselines — UN WPP 2024 (2023): all match

App `LIFE_TABLE` vs UN DESA WPP 2024 2023 estimates (tabulated at
https://en.wikipedia.org/wiki/List_of_countries_by_life_expectancy , cross-checked against
https://bondingmap.com/born-in , https://timeversary.com/life-expectancy-calculator/ and, for
Ukraine, https://www.populationpyramid.net/mortality/ukraine/2023/ and
https://snaplongevity.com/country/ukraine ):

| Country | Sex | App | UN 2023 | Verdict |
|---|---|---|---|---|
| US | M | 76.9 | 76.86 | match |
| US | F | 81.8 | 81.85 | match (rounds 81.8/81.9) |
| JP | M | 81.7 | 81.69 | match |
| JP | F | 87.7 | 87.74 | match |
| NG | M | 54.2 | 54.18 | match |
| NG | F | 54.7 | 54.74 | match |
| IN | M | 70.5 | 70.52 | match |
| IN | F | 73.6 | 73.60 | match |
| UA | M | 66.9 | 66.90 | match |
| UA | F | 80.2 | 80.20 | match |

**The footer claim "UN WPP 2024, 2023" is accurate.** Two caveats about the source itself, worth
knowing before a user or reviewer raises them:

- **UN US numbers run ~1–2 years above US domestic tables.** SSA/CDC 2022: 74.7–74.8 M, 80.2 F.
  World Bank 2023 series: 75.8 M / 81.1 F (https://claridas.com/articles/life-expectancy-gender-gap-217-economies-2023/).
  The app's 76.9 / 81.8 is the UN's 2023 estimate, which assumes a fuller post-COVID rebound.
  Defensible and consistent across countries — just don't claim CDC.
- **Nigeria is the most contested e0 on earth.** UN says 54.5 both sexes (lowest of 193 member
  states); WHO's own 2023 life table says ~62.9 and IHME GBD 2023 says 64.5
  (https://www.healthdata.org/explore-gbd-2023-study-estimates-claude). That is a **10-year**
  spread between reputable sources, driven by absent death registration. The app is faithful to
  its cited source; the number itself is soft. Same, smaller, for CD, SD, AF, YE, AO, ET.
- Ukraine 2023 (66.9 M / 80.2 F, gap 13.3 yr — the largest in the world) is a wartime period
  estimate. Correct as cited, volatile by construction; WPP's 2024 projection already rebounds
  men to 69.8.

## 2.2 Causes — WHO GHE 2023: US and Japan exact, Nigeria one flag

WHO GHE 2023 (deaths by cause, age, sex, country, 2000–2023; published 2026) —
https://www.who.int/data/gho/data/themes/mortality-and-global-health-estimates/ghe-leading-causes-of-death?Country=United+States+of+America&Year=2020&Sex=Male
Values are **crude death rates per 100,000, all ages**, which is what `cause-data.js` holds.

**United States** (WHO country page https://data.who.int/countries/840 ):
male IHD 157.2, Alzheimer/dementias 57.2, COPD 46.9, drug use disorders 43.8, stroke 43.7,
lung cancers 40.8 — app: 157.22 / 57.23 / 46.88 / 43.76 / 43.69 / 40.81. **Exact, same order.**
Female IHD 114.5, Alzheimer 114.4, stroke 58.1, COPD 52.9, lung 37.4 — app 114.51 / 114.38 /
58.14 / 52.85 / 37.40, plus hypertensive heart disease 32.54 in sixth. **Exact.**

**Japan** (https://data.who.int/countries/392 ):
male IHD 166.4, stroke 104.7, lung 95.6, lower respiratory infections 90.3, COPD 54.5, colon/rectum
52.3 — app 166.4 / 104.69 / 95.59 / 90.3 / 54.47 / 52.26. **Exact, same order** (WHO ranks stomach
cancer 47.6, kidney 46.3, COVID-19 42.5, Alzheimer 41.4 below them, so the top six is right).
Female IHD 178.8, stroke 116.3, Alzheimer 77.6, LRI 72.9, colon/rectum 48.6 — app 178.81 / 116.31 /
77.57 / 72.93 / 48.58, kidney 47.49 sixth (WHO page shows kidney 47.5). **Exact.**

**Nigeria** (https://data.who.int/countries/566?page=healthstatus — WHO itself warns death
registration is "unavailable or unusable for Nigeria", estimates to be read with caution):
app male = LRI 97.69, malaria 84.13, diarrhoeal 60.59, IHD 44.50, **meningitis 42.64**, stroke 38.49;
female = LRI 83.45, malaria 78.90, diarrhoeal 51.36, meningitis 41.67, stroke 41.66, IHD 41.12.
Verdict: **top three plausible and correctly ordered; the rest unverifiable from public pages, with
one specific suspicion.** WHO's previously published Nigeria profile (2021 estimates) had LRI 89.7,
malaria 84.2, diarrhoeal 69.9, **tuberculosis 57.7**, IHD 33.9, birth asphyxia 33.7, stroke 33.3
(https://thedailycircular.ng/2026/10/08/who-says-chronic-diseases/). Tuberculosis is **absent** from
the app's Nigeria top six for both sexes, and meningitis appears at ~42/100k, where GBD 2023 puts
Nigeria's meningitis mortality — the highest in the world — at 30/100k both sexes
(https://www.medscape.com/viewarticle/meningitis-deaths-top-250-000-year-despite-global-decline-2026a1000aji).
GHE 2023 is a genuine revision ("not comparable to previously-released WHO estimates") and TB could
have been revised down, so this is **not proven wrong** — but TB vanishing while meningitis jumps is
exactly what a label/index slip in extraction would look like, and it should be checked against the
GHE 2023 crude-rates download before launch. Cheap check, high embarrassment value.
Related: `CAUSE_LABELS` contains **no COVID-19 at all**. For US/JP 2023 that happens not to matter
(COVID ranks below sixth), but any country where COVID was top-six in 2023 will silently show the
seventh cause as sixth. Confirm the extraction didn't filter it.

Also note Turkey carries "Natural disasters" (50.5 M / 70.4 F) — that is the February 2023
earthquakes, correctly in the 2023 data, and a strange thing to show a user as a personal cause of
death distribution. Same class of issue as Ukraine/Russia/Sudan "Collective violence". Real data,
odd product surface; consider excluding disaster/conflict causes from the personal bar, or not —
honesty has its own appeal here.

## 2.3 Presentation problems in the cause bar (data fine, rendering not)

1. **Top six normalized to 100%.** `causeDistribution` divides by the sum of the six stored rates.
   US male IHD therefore renders ≈ 157/390 ≈ **40%**, when IHD is roughly 16% of all US deaths
   (WHO: 16% globally, 9.5M of 60.8M in 2023). Every percentage in the dossier is inflated by
   roughly 2–2.5×, and the bar implies these six are the only ways to die. Fix options, in order of
   honesty per unit of work: (a) store the all-cause crude rate per country/sex and add an "All
   other causes" segment; (b) relabel as "share among the six leading causes"; (c) drop percentages,
   show rates per 100,000. (a) is one extra number per row and is the right one.
2. **All-ages crude rates shown to adults.** In Nigeria, India, Pakistan etc. the leading causes are
   heavily child mortality (malaria, diarrhoeal, meningitis, preterm, birth asphyxia — Pakistan and
   Afghanistan literally show preterm/birth causes to adult users). The note in the UI does say
   "all ages… not an individual forecast", which covers it legally but not experientially. GHE 2023
   publishes by age group; an adult (30+ or 15–69 / 70+) cut would be a real upgrade and is the same
   download.
3. **The input multipliers are invented** (smoking ×1.6 neoplasm/respiratory, BMI ×1.5
   cardio/diabetes, inactivity ×1.3 cardio) and, because of the renormalization, raising one cause
   silently lowers the others. Directionally sensible, magnitudes unsourced. Either source them or
   say "illustrative weighting" in the note. Note also `causeCategory` classifies tuberculosis as
   respiratory and "Trachea, bronchus, lung cancers" as neoplasm (cancer checked first) — fine —
   but Alzheimer, drug use, road injury, self-harm, kidney and liver all fall to "other" and never
   move with any input.

## 2.4 Recommended corrections / footer

Data corrections needed: **none to the baselines; none proven to US/JP causes.** Before launch,
verify two extraction questions against the GHE 2023 crude-rate file: Nigeria TB/meningitis, and
whether COVID-19 was filtered out of the label set.

Footer: the current line is accurate about the two datasets but silent about the two things that
are *not* UN/WHO — the lifestyle adjustments and the conditional model. Suggested replacement:

> REMAINDER IS AN ESTIMATE, NOT A FORECAST. BASELINES: UN WORLD POPULATION PROSPECTS 2024 (2023).
> CAUSES: WHO GLOBAL HEALTH ESTIMATES 2023, ALL AGES. REMAINING LIFE IS MODELLED FROM THE BASELINE
> WITH A STANDARD MORTALITY CURVE; LIFESTYLE ADJUSTMENTS ARE APPROXIMATE AND ILLUSTRATIVE.

If the cause bar keeps top-six normalization, the dossier note must say "share among the six
leading causes", not imply share of deaths.

---

## Sources

- SSA, Period Life Table 2022 (2025 Trustees Report): https://www.ssa.gov/oact/STATS/table4c6_2022_TR2025.html
- CDC/NCHS, United States Life Tables 2022: https://www.cdc.gov/nchs/data/nvsr/nvsr74/nvsr74-02.pdf
- UN DESA, World Population Prospects 2024 summary: https://desapublications.un.org/publications/world-population-prospects-2024-summary-results
- UN 2023 e(0/15/65/80) by sex, tabulated: https://en.wikipedia.org/wiki/List_of_countries_by_life_expectancy
- UN WPP 2024 country tables (cross-checks): https://bondingmap.com/born-in · https://snaplongevity.com/country/japan · https://snaplongevity.com/country/ukraine · https://www.populationpyramid.net/mortality/ukraine/2023/ · https://thedeathcalculator.com/life-expectancy-by-country/ · https://timeversary.com/life-expectancy-calculator/
- World Bank 2023 sex-specific series (comparison): https://claridas.com/articles/life-expectancy-gender-gap-217-economies-2023/
- WHO GHE 2023, leading causes of death: https://www.who.int/data/gho/data/themes/mortality-and-global-health-estimates/ghe-leading-causes-of-death?Country=United+States+of+America&Year=2020&Sex=Male
- WHO country pages: https://data.who.int/countries/840 · https://data.who.int/countries/392 · https://data.who.int/countries/566?page=healthstatus
- Nigeria WHO profile reporting (2021 estimates): https://thedailycircular.ng/2026/10/08/who-says-chronic-diseases/
- IHME GBD 2023 Nigeria (source-spread check): https://www.healthdata.org/explore-gbd-2023-study-estimates-claude
- GBD 2023 meningitis, Nigeria 30/100k: https://www.medscape.com/viewarticle/meningitis-deaths-top-250-000-year-despite-global-decline-2026a1000aji

Method lineage (standard, not novel): Gompertz (1825) senescence term, Makeham (1860) background
term, Siler (1979) three-component hazard with a decaying juvenile term, Cox proportional hazards
for the lifestyle adjustment. The only fitted part is the five constants mapping e0 → shape.
