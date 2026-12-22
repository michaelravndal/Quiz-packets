// Lager og fyller på lokale spørsmål per by (cities/<by>.json).
// 1) Åpne bestillinger («By: Hamar», etikett «city») gir ny byspakke, og bestillingen lukkes.
// 2) Hver byspakke får nye, faktasjekkede spørsmål (N_CITY per kjøring).
// Miljø: ANTHROPIC_API_KEY, GITHUB_TOKEN, GITHUB_REPOSITORY. Valgfritt: MODEL, MAX_NEW, N_CITY, ISSUE_NUMBER.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";

const KEY = process.env.ANTHROPIC_API_KEY;
const GH = process.env.GITHUB_TOKEN;
const REPO = process.env.GITHUB_REPOSITORY;
const MODEL = process.env.MODEL || "claude-sonnet-5-5";
const BASE = process.env.API_BASE || "https://api.anthropic.com";
const MAX_NEW = Number(process.env.MAX_NEW || 3);
const N_CITY = Number(process.env.N_CITY || 12);
const FIRST = Number(process.env.N_FIRST || 24);
if (!KEY) throw new Error("ANTHROPIC_API_KEY mangler");
mkdirSync("cities", { recursive: true });

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const slug = (c) => c.toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/å/g, "a").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const today = new Date().toISOString().slice(0, 10);

async function claude(system, user, { web = false } = {}) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const body = { model: MODEL, max_tokens: 16000, system, messages: [{ role: "user", content: user }] };
    if (web) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 8 }];
    let res;
    try {
      res = await fetch(`${BASE}/v1/messages`, {
        method: "POST",
        signal: AbortSignal.timeout(240000),
        headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      console.warn(`Forsøk ${attempt}: ${e.message}`);
      continue;
    }
    if (res.ok) {
      const j = await res.json();
      const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
      const a = text.indexOf("["), b = text.lastIndexOf("]");
      const o = text.indexOf("{"), p = text.lastIndexOf("}");
      try {
        if (a >= 0 && (o < 0 || a < o)) return JSON.parse(text.slice(a, b + 1));
        return JSON.parse(text.slice(o, p + 1));
      } catch {}
    } else if (res.status === 401) throw new Error("API-nøkkelen ble avvist");
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
  throw new Error("Fikk ikke brukbart svar fra Claude");
}

async function gh(path, method = "GET", body) {
  if (!GH || !REPO) return null;
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    method,
    headers: { authorization: `Bearer ${GH}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.ok ? res.json().catch(() => ({})) : null;
}

async function makeFacts(city, country, have, want) {
  const avoid = have.map((f) => f.prompt).slice(-150);
  let out = await claude(
    "Du skriver flervalgsspørsmål til en pub-quiz på norsk (bokmål) om én by. Hvert spørsmål har ett riktig svar og tre troverdige, men tydelig gale svar. " +
      "Spørsmålene skal handle om byen selv: severdigheter, historie, kjente folk, idrettslag, geografi, kultur og mat. Bruk bare fakta som er sikre og ikke endrer seg. " +
      "Er stedet ikke en virkelig by eller tettsted, svar med en tom liste []. " +
      'Svar bare med en JSON-liste: [{"prompt":"","answer":"","wrong":["","",""],"note":"én kort forklaring"}]',
    JSON.stringify({ oppgave: `Skriv ${want + 4} spørsmål`, by: city, land: country, ikke_gjenta: avoid }),
  );
  const seen = new Set(have.map((f) => norm(f.prompt)));
  out = out
    .filter((q) => q && q.prompt && q.answer && Array.isArray(q.wrong) && q.wrong.length === 3 && new Set(q.wrong.map(norm)).size === 3 && !q.wrong.map(norm).includes(norm(q.answer)))
    .filter((q) => {
      const k = norm(q.prompt);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  out.forEach((q, i) => (q.id = `c-${slug(city)}-${today.replaceAll("-", "")}-${String(i + 1).padStart(2, "0")}`));
  if (!out.length) return [];
  const verdict = await claude(
    "Du er faktasjekker for en quiz. Sjekk hvert spørsmål mot pålitelige kilder på nettet. Behold bare spørsmål der svaret er riktig, entydig og de tre andre svarene er klart gale. Fjern alt du er usikker på. " +
      'Svar bare med JSON: {"behold":["id",...]}',
    JSON.stringify(out.map(({ id, prompt, answer, wrong }) => ({ id, prompt, answer, wrong }))),
    { web: true },
  );
  const keep = new Set(verdict.behold || []);
  return out.filter((q) => keep.has(q.id)).slice(0, want).map((q) => ({ id: q.id, topic: "lokalt", place: city, prompt: q.prompt, answer: q.answer, wrong: q.wrong, note: q.note || "" }));
}

// ---------- 1. Bestillinger ----------
let created = 0;
// Manuell bestilling (e-postforespørsel godkjent av eier): CITY og COUNTRY fra workflow_dispatch.
const manual = (process.env.CITY || "").trim();
if (manual && /^[\p{L}][\p{L} .'’-]{1,40}$/u.test(manual) && !existsSync(`cities/${slug(manual)}.json`)) {
  const facts = await makeFacts(manual, process.env.COUNTRY || "ukjent", [], FIRST);
  if (facts.length >= 5) {
    writeFileSync(`cities/${slug(manual)}.json`, JSON.stringify({ version: 1, updated: today, facts }, null, 1));
    console.log(`Ny by (manuelt): ${manual}, ${facts.length} spørsmål`);
    created++;
  } else console.warn(`For få trygge spørsmål for ${manual}`);
}
const issues = manual ? [] : (await gh("/issues?state=open&per_page=50")) || [];
for (const issue of issues) {
  if (issue.pull_request) continue;
  // Bare eierens egne bestillinger, eller de eieren har merket «godkjent», lager ny by.
  const owner = (REPO || "").split("/")[0];
  const approved = issue.user?.login === owner || (issue.labels || []).some((l) => (l.name || l) === "godkjent");
  if (!approved) continue;
  if (process.env.ISSUE_NUMBER && String(issue.number) !== process.env.ISSUE_NUMBER) continue;
  if (created >= MAX_NEW) break;
  const m = /^By:\s*([\p{L}][\p{L} .'’-]{1,40})$/u.exec((issue.title || "").trim());
  if (!m) continue;
  const city = m[1].trim();
  const country = (/Land:\s*(.+)/.exec(issue.body || "") || [])[1]?.trim() || "ukjent";
  const file = `cities/${slug(city)}.json`;
  if (existsSync(file)) {
    await gh(`/issues/${issue.number}/comments`, "POST", { body: `Pakken for ${city} finnes allerede. Trykk «Hent nytt påfyll» i appen.` });
    await gh(`/issues/${issue.number}`, "PATCH", { state: "closed" });
    continue;
  }
  console.log(`Ny by: ${city}`);
  const facts = await makeFacts(city, country, [], FIRST);
  if (facts.length < 5) {
    await gh(`/issues/${issue.number}/comments`, "POST", { body: `Fant ikke nok trygge spørsmål for «${city}». Sjekk stavemåten og bestill på nytt.` });
    await gh(`/issues/${issue.number}`, "PATCH", { state: "closed" });
    continue;
  }
  writeFileSync(file, JSON.stringify({ version: 1, updated: today, facts }, null, 1));
  created++;
  await gh(`/issues/${issue.number}/comments`, "POST", { body: `Klart: ${facts.length} spørsmål for ${city}. Åpne appen på nytt og velg Lokalt.` });
  await gh(`/issues/${issue.number}`, "PATCH", { state: "closed" });
}

// ---------- 2. Månedlig påfyll ----------
if (process.env.SKIP_REFILL !== "1" && !manual) {
  for (const name of readdirSync("cities").filter((n) => n.endsWith(".json"))) {
    const file = `cities/${name}`;
    const pack = JSON.parse(readFileSync(file, "utf8"));
    const city = pack.facts?.[0]?.place;
    if (!city) continue;
    if (pack.updated === today) continue;
    const added = await makeFacts(city, "", pack.facts, N_CITY);
    if (!added.length) continue;
    pack.facts.push(...added);
    pack.updated = today;
    writeFileSync(file, JSON.stringify(pack, null, 1));
    console.log(`${city}: +${added.length}`);
  }
}
