import { CONFIG, getDb, loadStore, DATA_DIR, UI_DIR } from "./store.js";
import { NETWORK_PROXY } from "./store.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
import { setRegions, scoreJob, regionCheck, regionAllowed, parseSalaryUsd } from "./plan.js";
import { fetchWithTimeout } from "./http.js";
import { scoreForProfile } from "./profiles.js";
import { fetchRemoteOK } from "./sources/remoteok.js";
import { fetchRemotive } from "./sources/remotive.js";
import { fetchWWR } from "./sources/wwr.js";
import { fetchLinkedIn } from "./sources/linkedin.js";
import { fetchHN } from "./sources/hn.js";
import { fetchWorkingNomads } from "./sources/workingnomads.js";
import { fetchSerper } from "./sources/serper.js";
import { fetchFindwork } from "./sources/findwork.js";
import { fetchGreenhouse, fetchLever } from "./sources/boards.js";
import { fetchAshby } from "./sources/ashby.js";
import { uiInspect } from "./ui.js";
import { writeDigest } from "./digest.js";
import { writeInventory } from "./inventory.js";
import fs from "node:fs";

const PROFILES = [
  { id: "ai-engineer", keywords: CONFIG.profileKeywords["ai-engineer"] },
  { id: "fullstack-engineer", keywords: CONFIG.profileKeywords["fullstack-engineer"] },
  { id: "product-engineer", keywords: CONFIG.profileKeywords["product-engineer"] },
];

const PRUNE_DAYS = 30;
const FRESH_DAYS = CONFIG.freshnessDays;

function isExcluded(job) {
  const hay = `${job.title} ${job.tags.join(" ")} ${job.salaryText ?? ""}`.toLowerCase();
  return (CONFIG.excludeKeywords ?? []).some((k) => hay.includes(k));
}

export async function runOnce({ ui = true } = {}) {
  setRegions(CONFIG.regions.allow, CONFIG.regions.deny, CONFIG.regions.countryRestrictive);
  const db = getDb();
  // ATS eligibility verification columns (migration — idempotent)
  for (const col of ["ats_location TEXT", "location_verified INTEGER"]) {
    try { db.exec(`ALTER TABLE jobs ADD COLUMN ${col}`); } catch {}
  }
  const now = new Date().toISOString();
  const freshCutoff = Date.now() - FRESH_DAYS * 86_400_000;
  const salaryFloorAnnual = CONFIG.ratePolicy?.floorAnnualUSD ?? CONFIG.minSalary;

  const sources = [
    ["remoteok", fetchRemoteOK],
    ["remotive", fetchRemotive],
    ["wwr", fetchWWR],
    ["linkedin", fetchLinkedIn],
    ["hn", fetchHN],
    ["workingnomads", fetchWorkingNomads],
    ["serper", fetchSerper],
    ["findwork", fetchFindwork],
    ["greenhouse", fetchGreenhouse],
    ["lever", fetchLever],
    ["ashby", fetchAshby],
  ];

  let added = 0, updated = 0, regionRejected = 0, freshCount = 0, relevantCount = 0;
  const sourcesOk = [], sourcesFailed = [];
  const all = [];
  // debounce entre fontes — requisições espaçadas não geram bloqueio de IP
  const debounceMs = CONFIG.network?.debounceMs ?? 2000;
  const jitterMs = CONFIG.network?.jitterMs ?? 1500;
  if (NETWORK_PROXY) {
    try {
      const { setGlobalDispatcher, ProxyAgent } = await import("undici");
      setGlobalDispatcher(new ProxyAgent(NETWORK_PROXY));
      console.log(`proxy: todo o tráfego do scan roteado via ${NETWORK_PROXY.replace(/\/\/.*@/, "//***@")}`);
    } catch (error) {
      console.error(`proxy: falha ao configurar (${error.message}) — seguindo direto`);
    }
  }
  for (const [name, fn] of sources) {
    const t0 = Date.now();
    try {
      const jobs = await fn(CONFIG);
      all.push(...jobs);
      sourcesOk.push(name);
      console.log(`✓ ${name}: ${jobs.length} postings`);
    } catch (error) {
      sourcesFailed.push(name);
      console.error(`✗ ${name}: ${error.message}`);
    }
    const rest = Math.max(0, debounceMs - (Date.now() - t0)) + Math.floor(Math.random() * jitterMs);
    await sleep(rest);
  }

  const seenCompanies = new Set();

  for (const job of all) {
    const existing = db.prepare("SELECT status FROM jobs WHERE id = ?").get(job.id);
    if (existing) continue; // already tracked — don't re-add

    if (isExcluded(job)) continue;
    const gate = scoreJob(job, CONFIG);
    const { fresh, ageDays } = { fresh: job.postedAt && new Date(job.postedAt).getTime() >= freshCutoff, ageDays: job.postedAt ? Math.floor((Date.now() - new Date(job.postedAt).getTime()) / 86_400_000) : null };

    // Region gate
    const region = regionCheck(job.locationTags, job.tags);
    if (!region.unknown && !region.allowed) {
      regionRejected++;
      continue; // hard reject: not Brazil/LATAM
    }

    // Salary gate: must be USD ≥ minSalary
    const sal = parseSalaryUsd(job.salaryText ?? `${job.salaryMin ?? ""} ${job.salaryMax ?? ""}`);
    if (sal && sal.max && sal.max < salaryFloorAnnual) {
      continue; // below minimum, reject
    }

    // Freshness gate
    if (!fresh) continue; // stale

    // Exclusion gate
    if (isExcluded(job)) continue;

    // Profile scoring
    job.score = gate.score;
    job.reasons = gate.reasons;
    job.profileScores = {};
    for (const p of PROFILES) job.profileScores[p.id] = scoreForProfile(job, p.keywords);
    job.relevant = Object.values(job.profileScores).some((s) => s > 0);

    // Status
    job.status = job.relevant ? "relevant" : "discovered";
    if (!roleHits(job, CONFIG)) job.status = "no-fit";

    db.prepare(`INSERT INTO jobs (id, source, title, company, url, posted_at, location_tags, salary_min, salary_max, salary_text, tags, score, reasons, profile_scores, relevant, applied, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      ON CONFLICT(id) DO UPDATE SET score = excluded.score, status = excluded.status, relevant = excluded.relevant
    `).run(job.id, job.source, job.title, job.company, job.url, job.postedAt, job.locationTags,
      job.salaryMin, job.salaryMax, job.salaryText, JSON.stringify(job.tags),
      job.score, JSON.stringify(job.reasons), JSON.stringify(job.profileScores),
      job.relevant ? 1 : 0, job.status);

    added++;
  }

  // UI inspect top relevant+fresh candidates
  const candidates = db.prepare(`SELECT * FROM jobs WHERE status = 'relevant' AND applied = 0 AND ui_description IS NULL AND posted_at >= ? ORDER BY score DESC LIMIT ?`).all(new Date(Date.now() - FRESH_DAYS * 86400000).toISOString().slice(0, 10), CONFIG.uiCrawlTop);
  let uiCrawled = 0;
  let playwrightBroken = false;
  for (const row of candidates) {
    if (!ui || playwrightBroken) break;
    const job = { id: row.id, url: row.url, source: row.source, company: row.company, title: row.title };
    process.stdout.write(`… UI: ${job.company} — ${job.title.slice(0, 50)} `);
    try {
      const result = await uiInspect(job, { headless: CONFIG.uiHeadless !== false });
      if (result.error) {
        if (/playwright not installed/.test(result.error)) playwrightBroken = true;
        console.log(`✗ (${result.error})`);
        continue;
      }
      db.prepare("UPDATE jobs SET ui_description = ?, ui_screenshot = ? WHERE id = ?").run(
        result.description?.slice(0, 4000) ?? null, result.screenshotPath, job.id
      );
      uiCrawled++;
      console.log("✓");
    } catch (error) {
      console.log(`✗ (${error.message})`);
      continue;
    }
  }

  // ATS eligibility verification — aggregator region claims ("Anywhere in the
  // World") are not authoritative; the ATS posting is. Resolve the real ATS
  // listing from the rendered page and re-check the region gates against it.
  try {
    const pending = db.prepare(
      `SELECT * FROM jobs WHERE relevant = 1 AND applied = 0 AND location_verified IS NULL AND source IN ('wwr','remoteok','remotive','serper','findwork') ORDER BY score DESC LIMIT 5`,
    ).all();
    for (const row of pending) {
      const inspected = await uiInspect({ url: row.url, company: row.company, id: row.id }, { screenshot: false });
      const links = inspected?.atsLinks ?? [];
      if (!links.length) {
        // transient: page may render links on retry — leave NULL for the next run
        console.error(`ATS: no application links rendered on ${row.url.slice(0, 70)}`);
        continue;
      }
      const verdict = await verifyAtsLocation(links);
      if (!verdict) {
        // unsupported ATS (e.g. lever collected by ui.js but unresolvable) — leave NULL, flagged
        console.error(`ATS: unsupported platform for ${row.id.slice(0, 50)}`);
        continue;
      }
      if (!verdict.allowed && verdict.location) {
        db.prepare("UPDATE jobs SET relevant = 0, status = 'region-mismatch', ats_location = ?, location_verified = 1 WHERE id = ?")
          .run(verdict.location, row.id);
        regionRejected += 1;
        console.error(`ats-mismatch: ${row.title} — ATS says "${verdict.location}" (${verdict.source})`);
      } else {
        db.prepare("UPDATE jobs SET ats_location = ?, location_verified = 1 WHERE id = ?").run(verdict.location, row.id);
      }
    }
  } catch (error) {
    console.error(`ATS verification skipped: ${error.message}`);
  }

  db.prepare("INSERT INTO scan_runs (ran_at, added, updated, rejected_region, ui_crawled, sources_ok, sources_failed) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    now, added, 0, regionRejected, uiCrawled, JSON.stringify(sourcesOk), JSON.stringify(sourcesFailed)
  );

  writeInventory(loadStore()); // keep the inventory in sync on every scan
  writeDigest(loadStore(), { added, updated: 0, regionRejected, uiCrawled });

  console.log(`\nAdded ${added} · region rejected ${regionRejected} · UI-inspected ${uiCrawled}`);
  console.log(`Digest: ${DATA_DIR}/digest-... · Inventory: ${DATA_DIR}/inventory.json`);
  return { added, uiCrawled };
}

async function verifyAtsLocation(links) {
  for (const link of links) {
    let m = link.match(/(?:job-)?boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i);
    if (m) {
      const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}`, { headers: { "User-Agent": "job-scout/0.1" } }).catch(() => null);
      if (!res || !res.ok) continue;
      const j = await res.json().catch(() => null);
      const loc = j?.location?.name ?? "";
      return { location: loc, allowed: regionAllowed(loc, []), source: `greenhouse/${m[1]}` };
    }
    m = link.match(/jobs\.ashbyhq\.com\/([a-z0-9_.-]+)\/([0-9a-f-]{36})/i);
    if (m) {
      const res = await fetchWithTimeout(`https://api.ashbyhq.com/posting-api/job-board/${m[1]}`, { headers: { "User-Agent": "job-scout/0.1" } }).catch(() => null);
      if (!res || !res.ok) continue;
      const j = await res.json().catch(() => null);
      const posting = (j?.jobs ?? []).find((x) => x.id === m[2]);
      const loc = posting?.location ?? "";
      return { location: loc, allowed: regionAllowed(loc, []), source: `ashby/${m[1]}` };
    }
  }
  return null;
}

function roleHits(job, cfg) {
  const hay = `${job.title} ${job.tags.join(" ")} ${job.salaryText ?? ""}`.toLowerCase();
  return cfg.roleKeywords.filter((k) => hay.includes(k));
}

const isLoop = process.argv.includes("--loop");
if (!isLoop && process.argv[1]?.endsWith("worker.js")) {
  runOnce({ ui: !process.argv.includes("--no-ui") }).catch((error) => {
    console.error(new Date().toISOString(), error);
    process.exit(1);
  });
} else if (isLoop) {
  const everyArg = process.argv.find((a) => a.startsWith("--every"));
  const parsed = everyArg?.includes("=") ? parseFloat(everyArg.split("=")[1]) : parseFloat(process.argv[process.argv.indexOf(everyArg) + 1]);
  const hours = Number.isFinite(parsed) && parsed > 0 ? parsed : 6;
  console.log(`JobScout worker: running every ${hours}h (Ctrl+C to stop)`);
  const tick = async () => {
    try { await runOnce({ ui: !process.argv.includes("--no-ui") }); }
    catch (error) { console.error(new Date().toISOString(), error); }
    setTimeout(tick, hours * 3_600_000);
  };
  tick();
}
