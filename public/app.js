// REMAINDER free client. The dossier module and its data are NOT in this bundle;
// the server delivers them only with a verified entitlement token.
const YEAR_MS = 365.2425 * 24 * 60 * 60 * 1000;
const INPUTS_KEY = "remainder_inputs";
const CHECKLIST_KEY = "remainder_checklist";
const CALCULATED_KEY = "remainder_calculated";
const TOKEN_KEY = "remainder_token";
// The baseline values are UN World Population Prospects 2024 estimates for 2023 by sex.

const LIFE_TABLE = {
  male: {
    IN: 70.5, CN: 75.2, US: 76.9, ID: 69.0, PK: 65.3, NG: 54.2, BR: 72.8, BD: 73.0,
    RU: 67.3, ET: 64.1, MX: 72.2, JP: 81.7, EG: 69.5, PH: 66.9, CD: 59.8, VN: 69.9,
    IR: 75.8, TR: 74.5, DE: 79.0, TH: 72.2, TZ: 64.2, GB: 79.4, FR: 80.4, ZA: 62.6,
    IT: 81.6, KE: 61.5, MM: 63.8, CO: 75.0, KR: 81.2, SD: 63.3, UG: 65.3, ES: 81.0,
    DZ: 74.9, IQ: 70.4, AR: 74.8, AF: 64.5, YE: 67.2, CA: 80.4, AO: 62.1, UA: 66.9
  },
  female: {
    IN: 73.6, CN: 80.9, US: 81.8, ID: 73.3, PK: 70.2, NG: 54.7, BR: 79.0, BD: 76.4,
    RU: 79.0, ET: 70.7, MX: 77.8, JP: 87.7, EG: 73.8, PH: 72.8, CD: 64.0, VN: 79.3,
    IR: 79.6, TR: 79.9, DE: 83.8, TH: 80.9, TZ: 69.8, GB: 83.2, FR: 86.1, ZA: 69.6,
    IT: 85.7, KE: 65.9, MM: 70.2, CO: 80.5, KR: 87.2, SD: 69.6, UG: 71.1, ES: 86.3,
    DZ: 77.7, IQ: 74.1, AR: 79.9, AF: 67.5, YE: 71.4, CA: 84.8, AO: 67.1, UA: 80.2
  }
};


const form = document.getElementById("intake-form");
const intakeScreen = document.getElementById("intake-screen");
const resultsScreen = document.getElementById("results-screen");
const formError = document.getElementById("form-error");
const dateInput = document.getElementById("dob");
const countryInput = document.getElementById("country");
const dossierContent = document.getElementById("dossier-content");
const paywall = document.getElementById("paywall");
const paymentLink = document.getElementById("payment-link");

function safeRead(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  return true;
}

function hasFlag(key) {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function timezoneCountry() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  const exact = [
    [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns)/, "CA"],
    [/^America\/(Sao_Paulo|Rio_Branco|Manaus|Recife|Belem)/, "BR"],
    [/^America\/(Bogota|Medellin)/, "CO"],
    [/^America\/(Buenos_Aires|Argentina)/, "AR"],
    [/^America\/(Mexico_City|Monterrey|Tijuana)/, "MX"],
    [/^America\//, "US"],
    [/^Europe\/London/, "GB"], [/^Europe\/Paris/, "FR"], [/^Europe\/Berlin/, "DE"],
    [/^Europe\/Rome/, "IT"], [/^Europe\/Madrid/, "ES"],
    [/^Europe\/(Kyiv|Kiev)/, "UA"], [/^Europe\/Moscow/, "RU"], [/^Europe\/Istanbul/, "TR"],
    [/^Asia\/Kolkata/, "IN"], [/^Asia\/(Shanghai|Urumqi)/, "CN"], [/^Asia\/Tokyo/, "JP"],
    [/^Asia\/Seoul/, "KR"], [/^Asia\/Jakarta/, "ID"], [/^Asia\/Karachi/, "PK"],
    [/^Asia\/Dhaka/, "BD"], [/^Asia\/Manila/, "PH"], [/^Asia\/Bangkok/, "TH"],
    [/^Asia\/Ho_Chi_Minh/, "VN"], [/^Asia\/Tehran/, "IR"], [/^Asia\/Baghdad/, "IQ"],
    [/^Africa\/Cairo/, "EG"], [/^Africa\/Lagos/, "NG"], [/^Africa\/Johannesburg/, "ZA"],
    [/^Africa\/Nairobi/, "KE"], [/^Africa\/Khartoum/, "SD"], [/^Africa\/Kampala/, "UG"],
    [/^Africa\/Dar_es_Salaam/, "TZ"], [/^Africa\/Kinshasa/, "CD"], [/^Africa\/Addis_Ababa/, "ET"]
  ];
  return exact.find(([pattern]) => pattern.test(zone))?.[1] || "US";
}

function localDateString(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function loadInputs() {
  const saved = safeRead(INPUTS_KEY, {});
  for (const control of form.elements) {
    if (!control.name || !(control.name in saved)) continue;
    const optionExists = control.tagName !== "SELECT" || [...control.options].some(option => option.value === saved[control.name]);
    if (optionExists) control.value = saved[control.name];
  }
  if (!saved.country || ![...countryInput.options].some(option => option.value === saved.country)) {
    countryInput.value = timezoneCountry();
  }
}

function formValues() {
  return Object.fromEntries([...form.elements]
    .filter(control => control.name)
    .map(control => [control.name, control.value]));
}

function saveInputs() {
  safeWrite(INPUTS_KEY, formValues());
}

function localDateFromInput(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

function calculateAge(dateOfBirth, now) {
  return (now.getTime() - dateOfBirth.getTime()) / YEAR_MS;
}

function adjustmentFor(inputs) {
  let adjustment = 0;
  if (inputs.smoking === "current") adjustment -= 7;
  if (inputs.smoking === "former") adjustment -= 1.5;
  if (inputs.bmi === "30plus") adjustment -= 3;
  if (inputs.bmi === "25-30") adjustment -= 0.8;
  if (inputs.bmi === "under20") adjustment -= 0.5;
  if (inputs.exercise === "none") adjustment -= 2;
  if (inputs.exercise === "5plus") adjustment += 1.8;
  if (inputs.sleep === "under6") adjustment -= 1.6;
  if (inputs.sleep === "9plus") adjustment -= 0.4;
  if (inputs.family === "yes") adjustment -= 2.2;
  if (inputs.family === "unknown") adjustment -= 0.6;
  return adjustment;
}

// Conditional remaining life expectancy: Siler hazard (child + Makeham + Gompertz),
// level solved so model e(0) equals the UN baseline exactly. Lifestyle adjustments
// enter as a proportional-hazards ratio, never year subtraction. Validated against
// SSA 2022 and UN WPP 2024 anchors: RMSE 0.46 yr (old e0-age: 6.39). See RESEARCH.md.
function remainingLife(e0, age, adjustmentYears = 0) {
  e0 = Math.min(90, Math.max(45, e0));
  age = Math.min(115, Math.max(0, age));
  const A = Math.min(4, Math.max(-12, adjustmentYears));
  const HR = Math.exp(-A / 10);
  const b = 0.10 + 0.0005 * (e0 - 75);
  const child = 0.004 + 0.0001 * Math.max(0, 80 - e0) ** 2;
  const d = Math.max(0, 85 - e0);
  const c = 0.00006 * d + 0.000004 * d * d;
  const STEP = 0.05, N = 2400;
  const base = [], gom = [];
  for (let i = 0; i <= N; i++) { const x = i * STEP;
    base.push(child * (1 - Math.exp(-0.6 * x)) + c * x);
    gom.push((Math.exp(b * x) - 1) / b); }
  const survival = a => base.map((v, i) => Math.exp(-v - a * gom[i]));
  const integral = S => { let s = 0; for (let i = 0; i < N; i++) s += (S[i] + S[i+1]) / 2 * STEP; return s; };
  let lo = 1e-8, hi = 0.01;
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

function buildEstimate(inputs) {
  const now = new Date();
  const dob = localDateFromInput(inputs.dob);
  const age = calculateAge(dob, now);
  const baseline = LIFE_TABLE[inputs.sex]?.[inputs.country] ?? (inputs.sex === "male" ? 79 : 83);
  const remainingYears = remainingLife(baseline, age, adjustmentFor(inputs));
  const adjustedLifeExpectancy = age + remainingYears;
  const deathDate = new Date(now.getTime() + remainingYears * YEAR_MS);
  return { now, age, baseline, adjustedLifeExpectancy, remainingYears, deathDate, inputs };
}

function renderCountdown(deathDate) {
  const remainingSeconds = Math.max(0, Math.floor((deathDate.getTime() - Date.now()) / 1000));
  const yearSeconds = Math.round(YEAR_MS / 1000);
  const years = Math.floor(remainingSeconds / yearSeconds);
  const yearRemainder = remainingSeconds - years * yearSeconds;
  const days = Math.floor(yearRemainder / 86400);
  const dayRemainder = yearRemainder - days * 86400;
  const hours = Math.floor(dayRemainder / 3600);
  const minuteRemainder = dayRemainder % 3600;
  const minutes = Math.floor(minuteRemainder / 60);
  const seconds = minuteRemainder % 60;
  document.getElementById("time-years").textContent = String(years);
  document.getElementById("time-days").textContent = String(days).padStart(3, "0");
  document.getElementById("time-hours").textContent = String(hours).padStart(2, "0");
  document.getElementById("time-minutes").textContent = String(minutes).padStart(2, "0");
  document.getElementById("time-seconds").textContent = String(seconds).padStart(2, "0");
}

function formatDate(date) {
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" }).format(date);
}

function renderEstimate(estimate) {
  const ageLine = document.getElementById("age-line");
  const ageNumber = document.createElement("span");
  ageNumber.className = "mono-number";
  ageNumber.textContent = String(Math.floor(estimate.age));
  const halfwayCopy = estimate.age >= estimate.adjustedLifeExpectancy / 2 ? "Halfway is behind you." : "Halfway is still ahead.";
  ageLine.replaceChildren(document.createTextNode("You are "), ageNumber, document.createTextNode(`. ${halfwayCopy}`));
  renderCountdown(estimate.deathDate);
  window.__remainderEstimate = estimate;
  if (window.__renderDossier) window.__renderDossier(estimate);
  window.clearInterval(window.remainderCountdown);
  window.remainderCountdown = window.setInterval(() => renderCountdown(estimate.deathDate), 1000);
}

function showResults() {
  const inputs = formValues();
  const estimate = buildEstimate(inputs);
  safeWrite(INPUTS_KEY, inputs);
  try {
    localStorage.setItem(CALCULATED_KEY, "1");
  } catch {
    formError.hidden = false;
    formError.textContent = "Your browser could not save this estimate. The result can still be viewed for this visit.";
  }
  renderEstimate(estimate);
  intakeScreen.hidden = true;
  resultsScreen.hidden = false;
  window.scrollTo(0, 0);
}

function validateDate() {
  if (!dateInput.value) return false;
  const dob = localDateFromInput(dateInput.value);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const minimum = new Date(today.getFullYear() - 120, today.getMonth(), today.getDate());
  return !Number.isNaN(dob.getTime()) && dob <= today && dob >= minimum;
}

function restoreCalculatedResult() {
  if (!hasFlag(CALCULATED_KEY) || !validateDate()) return;
  const values = formValues();
  if (!values.sex || !values.country) return;
  renderEstimate(buildEstimate(values));
  intakeScreen.hidden = true;
  resultsScreen.hidden = false;
}

const todayString = localDateString(new Date());
dateInput.max = todayString;
loadInputs();
saveInputs();

form.addEventListener("input", () => {
  saveInputs();
  try {
    localStorage.removeItem(CALCULATED_KEY);
  } catch {
    return;
  }
});

form.addEventListener("change", saveInputs);

form.addEventListener("submit", event => {
  event.preventDefault();
  formError.hidden = true;
  if (!form.reportValidity()) return;
  if (!validateDate()) {
    formError.hidden = false;
    formError.textContent = "Enter a date of birth within the last 120 years.";
    dateInput.focus();
    return;
  }
  showResults();
});

document.getElementById("open-dossier").addEventListener("click", () => {
  document.getElementById("dossier").scrollIntoView({ behavior: "instant", block: "start" });
});

document.getElementById("edit-inputs").addEventListener("click", () => {
  resultsScreen.hidden = true;
  intakeScreen.hidden = false;
  window.scrollTo(0, 0);
  dateInput.focus();
});


restoreCalculatedResult();

// ---- Real paywall: server verifies Stripe, issues signed token, delivers dossier ----
const payStatus = document.getElementById("pay-status");
function setStatus(t){ if(payStatus){ payStatus.textContent=t||""; payStatus.hidden=!t; } }
async function loadDossier(){
  const token = localStorage.getItem(TOKEN_KEY);
  if(!token) return false;
  const r = await fetch("/api/dossier",{headers:{Authorization:"Bearer "+token}});
  if(!r.ok){ if(r.status===401) localStorage.removeItem(TOKEN_KEY); return false; }
  const code = await r.text();
  const s=document.createElement("script"); s.textContent=code; document.body.append(s);
  paywall.hidden=true; dossierContent.hidden=false;
  dossierContent.classList.remove("is-locked"); dossierContent.classList.add("is-unlocked");
  dossierContent.removeAttribute("inert"); dossierContent.setAttribute("aria-hidden","false");
  const save=document.getElementById("access-note"); if(save) save.hidden=false;
  if(window.__remainderEstimate && window.__renderDossier) window.__renderDossier(window.__remainderEstimate);
  return true;
}
async function initPaywall(){
  // Access link restore: #access=TOKEN
  const m = location.hash.match(/access=([A-Za-z0-9._-]+)/);
  if(m){ localStorage.setItem(TOKEN_KEY,m[1]); history.replaceState(null,"",location.pathname+location.search); }
  const sid = new URLSearchParams(location.search).get("session_id");
  if(sid){
    setStatus("Confirming your payment with Stripe…");
    try{
      const r=await fetch("/api/claim",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({session_id:sid})});
      const j=await r.json().catch(()=>({}));
      if(r.ok && j.token){ localStorage.setItem(TOKEN_KEY,j.token); setStatus(""); }
      else setStatus(r.status===409 ? "This purchase was already claimed on a device. Use your saved access link there." : "Payment could not be confirmed yet. If you paid, wait a moment and reload this page.");
    }catch{ setStatus("Could not reach the server to confirm payment. Reload to try again."); }
    history.replaceState(null,"",location.pathname);
  }
  await loadDossier();
}
paymentLink.addEventListener("click", async (event)=>{
  event.preventDefault(); setStatus("Opening secure checkout…"); paymentLink.setAttribute("aria-disabled","true");
  try{
    const r=await fetch("/api/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    const j=await r.json().catch(()=>({}));
    if(r.ok && j.url){ location.href=j.url; return; }
    setStatus("Checkout is unavailable right now. Your free estimate above still works.");
  }catch{ setStatus("Checkout is unavailable right now. Your free estimate above still works."); }
  paymentLink.removeAttribute("aria-disabled");
});
const copyBtn=document.getElementById("copy-access");
if(copyBtn) copyBtn.addEventListener("click", async ()=>{
  const t=localStorage.getItem(TOKEN_KEY); if(!t) return;
  const link=location.origin+location.pathname+"#access="+t;
  try{ await navigator.clipboard.writeText(link); copyBtn.textContent="Access link copied — keep it private"; }
  catch{ prompt("Copy your private access link:",link); }
});
const restore=document.getElementById("restore-link");
if(restore) restore.addEventListener("click", async (e)=>{ e.preventDefault();
  if(await loadDossier()){ if(resultsScreen.hidden && hasFlag(CALCULATED_KEY)) restoreCalculatedResult(); }
  else setStatus("No purchase found on this device. Open your saved access link to restore."); });
initPaywall();
