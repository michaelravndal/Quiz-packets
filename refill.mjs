// Fyller på bank-pack.json med nye spørsmål og låter via Anthropic API.
// Kjøres av GitHub Actions (se .github/workflows/refill.yml). Krever Node 20+.
// Miljø: ANTHROPIC_API_KEY (påkrevd), MODEL (valgfri), API_BASE (valgfri, for test).
import { readFileSync, writeFileSync } from "node:fs";

const FILE = process.env.PACK_FILE || "bank-pack.json";
const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.MODEL || "claude-sonnet-5-5";
const BASE = process.env.API_BASE || "https://api.anthropic.com";
const N_FACTS = Number(process.env.N_FACTS || 40);
const N_TRACKS = Number(process.env.N_TRACKS || 40);
const N_BINGO = Number(process.env.N_BINGO || 15);
const N_MIC = Number(process.env.N_MIC || 10);
if (!KEY) throw new Error("ANTHROPIC_API_KEY mangler");

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const pack = JSON.parse(readFileSync(FILE, "utf8"));
const today = new Date().toISOString().slice(0, 10);

async function claude(system, user, { web = false } = {}) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const body = { model: MODEL, max_tokens: 16000, system, messages: [{ role: "user", content: user }] };
    if (web) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 8 }];
    const res = await fetch(`${BASE}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    });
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
    console.warn(`Forsøk ${attempt} feilet, prøver igjen`);
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
  throw new Error("Fikk ikke brukbart svar fra Claude");
}

// ---------- Fakta ----------
const seenFacts = new Set(pack.facts.map((f) => norm(f.prompt)));
const topics = ["sport", "politikk", "kunst", "diverse"];
const per = Math.ceil(N_FACTS / topics.length);
let facts = [];
for (const topic of topics) {
  const avoid = pack.facts.filter((f) => f.topic === topic).map((f) => f.prompt).slice(-150);
  const out = await claude(
    "Du skriver flervalgsspørsmål til en pub-quiz på norsk (bokmål). Hvert spørsmål har ett riktig svar og tre troverdige, men tydelig gale svar. " +
      "Bruk bare fakta som er sikre og ikke endrer seg (unngå «nåværende» rekorder og titler). Korte spørsmål, korte svar. Lett til middels vanskelighet, for et bredt publikum. " +
      'Svar bare med en JSON-liste: [{"prompt":"","answer":"","wrong":["","",""],"note":"én kort forklaring"}]',
    JSON.stringify({ oppgave: `Skriv ${per + 4} nye spørsmål`, tema: topic, ikke_gjenta: avoid }),
  );
  facts.push(...out.map((q) => ({ ...q, topic })));
}
facts = facts.filter(
  (q) => q && q.prompt && q.answer && Array.isArray(q.wrong) && new Set(q.wrong.map(norm)).size >= 3 && !q.wrong.map(norm).includes(norm(q.answer)),
).filter((q) => {
  const k = norm(q.prompt);
  if (seenFacts.has(k)) return false;
  seenFacts.add(k);
  return true;
});
facts.forEach((q, i) => (q.id = `a${today.replaceAll("-", "")}-${String(i + 1).padStart(3, "0")}`));

// Andre runde: Claude faktasjekker med nettsøk og fjerner alt som er usikkert.
if (facts.length) {
  const verdict = await claude(
    "Du er faktasjekker for en quiz. Sjekk hvert spørsmål mot pålitelige kilder på nettet. Behold bare spørsmål der det oppgitte svaret er riktig, entydig og " +
      "de tre andre svarene er klart gale. Fjern alt du er usikker på. Svar bare med JSON: {\"behold\":[\"id\",...]}",
    JSON.stringify(facts.map(({ id, prompt, answer, wrong }) => ({ id, prompt, answer, wrong }))),
    { web: true },
  );
  const keep = new Set(verdict.behold || []);
  console.log(`Faktasjekk: beholder ${keep.size} av ${facts.length}`);
  facts = facts.filter((q) => keep.has(q.id));
}
pack.facts.push(...facts);

// ---------- Låter til quiz ----------
const seenTracks = new Set(pack.tracks.map((t) => norm(`${t.artist} ${t.title}`)));
let tracks = await claude(
  "Du lager en liste over kjente låter til en musikkquiz (hits fra 1960 til i dag, bred appell, også norske og eurovision). " +
    'Bruk norske landnavn (f.eks. «Storbritannia», «USA», «Norge»). Bare låter du er sikker på artist, tittel og utgivelsesår for. Svar bare med JSON: [{"artist":"","title":"","year":1999,"country":""}]',
  JSON.stringify({ oppgave: `List ${N_TRACKS + 10} nye låter`, ikke_gjenta: pack.tracks.map((t) => `${t.artist} - ${t.title}`).slice(-200) }),
);
tracks = tracks.filter((t) => t.artist && t.title && Number.isInteger(t.year) && t.year > 1950 && t.country).filter((t) => {
  const k = norm(`${t.artist} ${t.title}`);
  if (seenTracks.has(k)) return false;
  seenTracks.add(k);
  return true;
}).slice(0, N_TRACKS);
pack.tracks.push(...tracks);

// ---------- Bingo ----------
const bingoNames = {
  hiphop: "hiphop", 70: "70-tallet", 80: "80-tallet", 90: "90-tallet", 2000: "2000-tallet",
  eurovision: "Eurovision", movie: "filmmusikk", showtunes: "musikaler/showtunes", norsk: "norske hits",
};
for (const id of Object.keys(pack.bingo)) {
  const have = pack.bingo[id].split("\n").filter(Boolean);
  const seen = new Set(have.map(norm));
  const out = await claude(
    'Du lager låtlister til musikkbingo. Bare kjente, populære låter. Format per linje: «Tittel - Artist». Svar bare med JSON: ["Tittel - Artist", ...]',
    JSON.stringify({ kategori: bingoNames[id] || id, oppgave: `List ${N_BINGO + 5} nye låter`, ikke_gjenta: have.slice(-120) }),
  );
  const add = out.filter((l) => typeof l === "string" && / - /.test(l)).filter((l) => !seen.has(norm(l))).slice(0, N_BINGO);
  pack.bingo[id] = [...have, ...add].join("\n");
}

// ---------- Grab the mic ----------
const seenMic = new Set(pack.mic.map((m) => norm(`${m.artist} ${m.title}`)));
let mic = await claude(
  "Du velger kjente allsangvennlige låter til «rop ut artist eller tittel». Sjangre: Pop, Rock, Disco & soul, Country & folk, Jazz & swing, Reggae. " +
    'Tags kan være «Allsang» eller «Ballader». Svar bare med JSON: [{"title":"","artist":"","year":1990,"genre":"Pop","tags":["Allsang"]}]',
  JSON.stringify({ oppgave: `List ${N_MIC + 5} nye låter`, ikke_gjenta: pack.mic.map((m) => `${m.artist} - ${m.title}`) }),
);
mic = mic.filter((m) => m.title && m.artist && Number.isInteger(m.year) && m.genre).filter((m) => {
  const k = norm(`${m.artist} ${m.title}`);
  if (seenMic.has(k)) return false;
  seenMic.add(k);
  return true;
}).map((m) => ({ ...m, tags: Array.isArray(m.tags) ? m.tags : [] })).slice(0, N_MIC);
pack.mic.push(...mic);

pack.updated = today;
writeFileSync(FILE, JSON.stringify(pack, null, 1) + "\n");
console.log(`Ferdig: +${facts.length} spørsmål, +${tracks.length} låter, +${mic.length} mic. Totalt ${pack.facts.length} spørsmål.`);
