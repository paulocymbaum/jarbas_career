import fs from "node:fs";
import { fetchWithTimeout } from "./src/http.js";

const KEY = JSON.parse(fs.readFileSync("config.json", "utf8")).sources.serper.key;
const QUERIES = [
  'site:job-boards.greenhouse.io "remote" ("react" OR "python") "full-time"',
  'site:job-boards.greenhouse.io "remote" ("brazil" OR "latin america" OR "são paulo") engineer',
  'site:job-boards.greenhouse.io ("ai engineer" OR "machine learning" OR "llm") remote americas',
  'site:job-boards.greenhouse.io "full stack" remote ("brazil" OR "latam" OR "americas")',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seen = new Map();
for (const q of QUERIES) {
  try {
    const res = await fetchWithTimeout("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ q, gl: "br", hl: "en", num: 20 }),
    }, 30_000);
    if (!res.ok) { console.error(`query ${q.slice(0, 40)}: ${res.status}`); continue; }
    const j = await res.json();
    for (const r of j.organic ?? []) {
      const link = r.link ?? "";
      const m = link.match(/job-boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i) || link.match(/boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i);
      if (!m) continue;
      const key = `${m[1]}/${m[2]}`;
      if (seen.has(key)) continue;
      seen.set(key, {
        board: m[1], id: m[2], url: `https://job-boards.greenhouse.io/${m[1]}/jobs/${m[2]}`,
        title: (r.title ?? "").replace(/\s*[-–|]\s*(?:Greenhouse|Embed).*$/i, "").trim(),
        snippet: (r.snippet ?? "").slice(0, 160), date: r.date ?? "",
        query: q,
      });
    }
    console.error(`${q.slice(0, 50)}: ${j.organic?.length ?? 0} resultados`);
  } catch (e) { console.error(`query err:`, e.message.slice(0, 60)); }
  await sleep(2000);
}

console.error(`total GH postings descobertas: ${seen.size}`);
fs.writeFileSync("/tmp/opencode/gh-discovery.json", JSON.stringify([...seen.values()], null, 1));

// verificação autoritativa via boards-api (location + data reais)
const verified = [];
for (const job of seen.values()) {
  try {
    const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${job.board}/jobs/${job.id}`, { headers: { "User-Agent": "job-scout/0.1" } }, 20_000);
    if (!res.ok) continue;
    const j = await res.json();
    const content = (j.content ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const loc = j.location?.name ?? "";
    const firstPub = j.first_published?.slice(0, 10) ?? "?";
    // filtros do padrão: região + frescor + não-aplicada (applied.json)
    const locOk = /brazil|são paulo|sao paulo|latam|latin america|americas|worldwide|anywhere|remote/i.test(loc) && !/united states only|canada only|europe only|uk only|emea only|singapore|australia/i.test(loc);
    const ageDays = Math.floor((Date.now() - new Date(j.first_published ?? Date.now()).getTime()) / 86_400_000);
    verified.push({ board: job.board, id: job.id, title: j.title, company: job.board, loc, firstPub, ageDays, locOk, content: content.slice(0, 500), url: job.url });
    await sleep(300);
  } catch (e) { console.error(`verify err ${job.board}/${job.id}:`, e.message.slice(0, 50)); }
}
fs.writeFileSync("/tmp/opencode/gh-verified.json", JSON.stringify(verified, null, 1));
console.log(`verificadas: ${verified.length}`);
for (const v of verified.sort((a, b) => a.ageDays - b.ageDays)) {
  console.log(`[${v.ageDays}d] ${v.title.slice(0, 55)} @ ${v.board} · ${v.loc.slice(0, 45)} · ${v.url}`);
}
