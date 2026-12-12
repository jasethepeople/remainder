// Dossier v2 math tests: the paid sections must be the SAME model as the
// free countdown, levers must be model reruns, edges must not go negative.
import fs from "node:fs";

function extract(src, name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error(`missing ${name}`);
  let d = 0, k = src.indexOf("{", i);
  for (; k < src.length; k++) { if (src[k] === "{") d++; if (src[k] === "}") { d--; if (!d) break; } }
  return src.slice(i, k + 1);
}
const pub = fs.readFileSync(new URL("./public/app.js", import.meta.url), "utf8");
const remainingLife = eval(`(${extract(pub, "remainingLife")})`);
const adjustmentFor = eval(`(${extract(pub, "adjustmentFor")})`);

const priv = fs.readFileSync(new URL("./private/dossier.js", import.meta.url), "utf8");
const mathSrc = priv.slice(priv.indexOf("/*__MATH_START__*/") + 18, priv.indexOf("/*__MATH_END__*/"));
const { survivalModel, survivalAt, oddsMarks, medianAge, leverAnalysis, weeksFor, countsFor, birthdaysBetween } =
  eval(`(() => { ${mathSrc}; return { survivalModel, survivalAt, oddsMarks, medianAge, leverAnalysis, weeksFor, countsFor, birthdaysBetween }; })()`);

let n = 0, fails = [];
function ok(cond, name, extra = "") { n++; if (!cond) fails.push(`${name} ${extra}`); else console.log(`ok ${name} ${extra}`); }

// 1. Consistency: integral of survival curve == countdown estimate
const cases = [
  ["US M 40 ref", 76.9, 40, 0], ["US M 40 smoker", 76.9, 40, -7],
  ["US F 65 ref", 81.8, 65, 0], ["JP F 30 athlete", 87.7, 30, 1.8],
  ["NG M 40", 54.2, 40, 0], ["US M 80", 76.9, 80, 0],
  ["US M 25 worst-ish", 76.9, 25, -11], ["UA M 55", 66.9, 55, -2],
  ["US F 18", 81.8, 18, 0], ["US M 90", 76.9, 90, 0]
];
for (const [name, e0, age, adj] of cases) {
  const m = survivalModel(e0, age, adj);
  const countdown = remainingLife(e0, age, adj);
  ok(Math.abs(m.expected - countdown) < 0.01, `curve integral == countdown: ${name}`,
    `curve=${m.expected.toFixed(3)} countdown=${countdown.toFixed(3)}`);
  ok(m.points[0].p === 1, `starts at 100%: ${name}`);
  let mono = true;
  for (let i = 1; i < m.points.length; i++) if (m.points[i].p > m.points[i-1].p + 1e-12) mono = false;
  ok(mono, `monotone decreasing: ${name}`);
  ok(m.points.every(p => p.p >= 0 && p.p <= 1), `probabilities in [0,1]: ${name}`);
}

// 2. Odds sanity
const us40 = survivalModel(76.9, 40, 0);
ok(survivalAt(us40, 65) > 0.75 && survivalAt(us40, 65) < 0.97, "US M 40 alive at 65 sane", survivalAt(us40,65).toFixed(3));
ok(survivalAt(us40, 90) > 0.05 && survivalAt(us40, 90) < 0.45, "US M 40 alive at 90 sane", survivalAt(us40,90).toFixed(3));
ok(survivalAt(us40, 40) === 1, "alive today = 1");
const med = medianAge(us40);
ok(Math.abs(survivalAt(us40, med) - 0.5) < 0.01, "median is the 50% age", `median=${med.toFixed(1)}`);
ok(med > 40 + remainingLife(76.9, 40, 0) - 6 && med < 40 + remainingLife(76.9, 40, 0) + 6, "median near mean");
const marks = oddsMarks(us40, 40);
ok(marks[0].age === 45 && marks.every((m,i) => i===0 || m.p <= marks[i-1].p), "marks every 5y, decreasing", marks.map(m=>`${m.age}:${Math.round(m.p*100)}%`).join(" "));
ok(oddsMarks(survivalModel(76.9, 97, 0), 97).length >= 1, "very old still gets marks");
ok(oddsMarks(survivalModel(81.8, 5, 0), 5).length >= 10, "very young gets many marks");

// smoker curve strictly under reference
const sm = survivalModel(76.9, 40, -7);
ok([60,70,80].every(a => survivalAt(sm,a) < survivalAt(us40,a)), "smoker odds under reference at 60/70/80");

// 3. Levers are reruns, sane signs and sizes
const base = { dob:"1986-01-01", sex:"male", country:"US", smoking:"current", bmi:"30plus", exercise:"none", sleep:"under6", family:"no" };
// adj = -7-3-2-1.6 = -13.6 -> capped case handled separately below
const smokerOnly = { ...base, bmi:"20-25", exercise:"3-4", sleep:"7-9" };
const r1 = leverAnalysis(76.9, 40, smokerOnly, remainingLife, adjustmentFor);
const quit = r1.levers.find(l => l.key === "smoking");
ok(quit.deltaYears > 2 && quit.deltaYears < 8, "quit at 40 buys sane years", quit.deltaYears.toFixed(2));
ok(Math.abs(quit.deltaYears - (remainingLife(76.9,40,adjustmentFor({...smokerOnly,smoking:"former"})) - r1.current)) < 1e-9,
  "quit delta IS the model rerun, not hardcoded");
const optimal = { ...base, smoking:"never", bmi:"20-25", exercise:"5plus", sleep:"7-9" };
const r2 = leverAnalysis(76.9, 40, optimal, remainingLife, adjustmentFor);
ok(r2.levers.every(l => l.optimal && l.deltaYears === 0), "already-optimal levers = optimal/0");
ok(Math.abs(r2.combined.deltaYears) < 1e-9, "optimal combined = 0");
const former = leverAnalysis(76.9, 50, { ...smokerOnly, smoking:"former" }, remainingLife, adjustmentFor);
ok(former.levers.find(l=>l.key==="smoking").optimal, "former smoker: no fake lever");
const sedentary = leverAnalysis(76.9, 40, { ...optimal, exercise:"none" }, remainingLife, adjustmentFor);
ok(sedentary.levers.find(l=>l.key==="exercise").deltaYears > 0.5, "exercise lever positive",
  sedentary.levers.find(l=>l.key==="exercise").deltaYears.toFixed(2));
const cappedCase = leverAnalysis(76.9, 40, { ...base, family:"yes" }, remainingLife, adjustmentFor);
ok(cappedCase.capped === true, "worst inputs detected as capped", `adj=${cappedCase.currentAdj}`);
ok(cappedCase.levers.every(l => l.optimal || l.deltaYears > 0.001 || l.cappedOut),
  "capped levers labeled, never silent zero", cappedCase.levers.map(l=>`${l.key}:${l.deltaYears.toFixed(2)}${l.cappedOut?"(capped)":""}`).join(" "));
ok(cappedCase.combined.deltaYears > 3, "combined still large when capped", cappedCase.combined.deltaYears.toFixed(2));
const old = leverAnalysis(76.9, 90, smokerOnly, remainingLife, adjustmentFor);
ok(old.levers.find(l=>l.key==="smoking").deltaYears > 0 && old.levers.find(l=>l.key==="smoking").deltaYears < quit.deltaYears,
  "quit at 90 positive but smaller than at 40", old.levers.find(l=>l.key==="smoking").deltaYears.toFixed(2));
ok(r1.combined.deltaYears >= Math.max(...r1.levers.map(l=>l.deltaYears)) - 1e-9, "combined >= biggest single lever");

// 4. Weeks + counts edges
const w = weeksFor(40, remainingLife(76.9,40,0));
ok(w.lived === Math.floor(40*365.2425/7) && w.total === w.lived + w.remaining && w.remaining > 1500,
  "weeks sane at 40", JSON.stringify(w));
ok(weeksFor(115, 0.4).remaining >= 0 && weeksFor(0, 80).lived === 0, "weeks edges non-negative");
ok(weeksFor(119, 0.4).total < 7000, "weeks grid bounded", String(weeksFor(119,0.4).total));
const c = countsFor(38.5, 38);
ok(c.sunrises === Math.round(38.5*365.2425) && c.fullMoons > 400 && c.heartbeats > 1e9 && c.seasons === 154,
  "counts sane", JSON.stringify(c));
ok(Object.values(countsFor(0.4, 0)).every(v => v >= 0), "counts never negative (0.4y)");
ok(Object.values(countsFor(-3, -1)).every(v => v >= 0), "counts never negative (hostile input)");
const bd = birthdaysBetween(new Date(1986,5,15), new Date(2026,11,10), new Date(2064,5,14));
ok(bd === 37, "birthdays counted on actual date", String(bd));
ok(birthdaysBetween(new Date(1986,5,15), new Date(2026,11,10), new Date(2027,5,15)) === 1, "birthday on end date counts");

// 5. No hardcoded lever years in the math block
ok(!/deltaYears:\s*[0-9]/.test(mathSrc.replace(/deltaYears: 0/g,"")), "no hardcoded delta years");

console.log(`\n${n - fails.length}/${n} dossier math tests pass`);
if (fails.length) { console.error("FAIL:", fails); process.exit(1); }
console.log("DOSSIER MATH TESTS PASS");
