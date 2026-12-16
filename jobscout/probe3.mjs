#!/usr/bin/env node
import fs from "node:fs";
/**
 * probe3 — aggregate-to-ATS discovery: fetch job aggregates, find postings
 * whose apply URL points DIRECTLY at a Greenhouse ATS, verify location via
 * boards-api, and filter by the configured role keywords. Read-only.
 */
import { setRegions, regionCheck, regionAllowed } from "./src/plan.js";
import { CONFIG } from "./src/store.js";
import { fetchWithTimeout } from "./src/http.js";

const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
setRegions(cfg.regions.allow, cfg.regions.deny, cfg.regions.countryRestrictive);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROLE = cfg.roleKeywords;
const EXCL = cfg.excludeKeywords ?? [];

function roleMatch(title, tags = "") {
  const hay = `${title} ${tags}`.toLowerCase();
  if (EXCL.some((k) => hay.includes(k))) return null;
  return ROLE.filter((k) => hay.includes(k));
}

function atsLink(u) {
  if (!u) return null;
  let m = u.match(/job-boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i) || u.match(/boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i);
  if (m) return { ats: "greenhouse", board: m[1], id: m[2], url: u };
  m = u.match(/jobs\.ashbyhq\.com\/([a-z0-9_.-]+)\/([0-9a-f-]{36})/i);
  if (m) return { ats: "ashby", board: m[1], id: m[2], url: u };
  return null;
}

const found = [];
const seen = new Set();

// RemoteOK — apply_url often direct ATS
try {
  const r = await fetchWithTimeout("https://remoteok.com/api", { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/159" } }, 25_000);
  const j = await r.json();
  for (const job of j.slice(1)) {
    const hits = roleMatch(job.position, [job.tags?.join(" "), job.location].join(" "));
    if (!hits) continue;
    const ats = atsLink(job.apply_url || job.url);
    if (!ats || ats.ats !== "greenhouse") continue;
    const key = `${job.company}|${job.position}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ role: job.position, company: job.company, loc: job.location || "", url: `https://job-boards.greenhouse.io/${ats.board}/jobs/${ats.id}`, atsBoard: ats.board, atsId: ats.id, posted: job.date, hits, source: "remoteok" });
  }
  console.error(`remoteok: ${found.length} GH matches`);
} catch (e) { console.error("remoteok err:", e.message); }

// Remotive — job.apply_base_url? postings via API list url to remotive page; scrape listing page for ATS link later. Use their API and check "url".
try {
  const r = await fetchWithTimeout("https://remotive.com/api/remote-jobs?category=software-dev&limit=60", { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/159" } }, 25_000);
  const j = await r.json();
  for (const job of j.jobs ?? []) {
    const hits = roleMatch(job.title, job.tags?.join(" ") ?? "");
    if (!hits) continue;
    // remotive API gives url to remotive page; the ATS link is on the page — fetch it
    const page = await fetchWithTimeout(job.url, { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/159" } }, 20_000).then((r2) => r2.text()).catch(() => "");
    const atsM = page.match(/https:\/\/job-boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i) || page.match(/https:\/\/boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i);
    if (!atsM) continue;
    const key = `${job.company_name}|${job.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ role: job.title, company: job.company_name, loc: job.candidate_required_location ?? "", url: `https://job-boards.greenhouse.io/${atsM[1]}/jobs/${atsM[2]}`, atsBoard: atM_safe(atsM), atsId: atsM[2], posted: job.publication_date?.slice(0, 10), hits, source: "remotive" });
  }
  function atM_safe(m) { return m[1]; }
  console.error(`remotive: ${found.filter((f) => f.source === "remotive").length} GH matches`);
} catch (e) { console.error("remotive err:", e.message); }

// Jobicy
try {
  const r = await fetchWithTimeout("https://jobicy.com/api/v2/remote-jobs?count=50&industry=dev", { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/159" } }, 25_000);
  const j = await r.json();
  for (const job of j.jobs ?? []) {
    const hits = roleMatch(job.jobTitle, job.jobTags ?? "");
    if (!hits) continue;
    const page = await fetchWithTimeout(job.url, { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/159" } }, 20_000).then((r2) => r2.text()).catch(() => "");
    const atsM = page.match(/https:\/\/job-boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i) || page.match(/https:\/\/boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i);
    if (!atsM) continue;
    const key = `${job.companyName}|${job.jobTitle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ role: job.jobTitle, company: job.companyName, loc: job.jobGeo ?? "", url: `https://job-boards.greenhouse.io/${atsM[1]}/jobs/${atsM[2]}`, atsBoard: atsM[1], atsId: atsM[2], posted: job.pubDate?.slice(0, 10), hits, source: "jobicy" });
  }
  console.error(`jobicy: ${found.filter((f) => f.source === "jobicy").length} GH matches`);
} catch (e) { console.error("jobicy err:", e.message); }

// verify location via boards-api for each candidate
const verified = [];
for (const c of found) {
  const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${c.atsBoard}/jobs/${c.atsId}`, { headers: { "User-Agent": "job-scout/0.1" } }, 20_000).catch(() => null);
  if (!res || !res.ok) { c.atsLocation = "unresolvable"; continue; }
  const j = await res.json().catch(() => null);
  c.atsLocation = j?.location?.name ?? "?";
  c.firstPublished = j?.first_published?.slice(0, 10) ?? "?";
  const region = regionCheck(c.atsLocation, []);
  c.regionOk = region.allowed || region.unknown;
  if (c.regionOk) verified.push(c);
  await sleep(400);
}

fs.writeFileSync("data/probe3-candidates.json", JSON.stringify(verified, null, 1));
console.error(`total ${found.length} GH-direto · ${verified.length} elegíveis na região`);
for (const c of verified.sort((a, b) => (a.firstPublished < b.firstPublished ? 1 : -1))) {
  console.log(`[${c.firstPublished}] ${c.role} @ ${c.company}`);
  console.log(`      ${c.atsLocation} · ${c.url.slice(0, 100)}`);
  console.log(`      hits: ${c.hits.slice(0, 4).join(", ")}`);
}
