#!/usr/bin/env node
/**
 * probe2 — wide sweep: many direct boards + 3 extra aggregates.
 * Read-only; prints profile-matched candidates with region/salary/posted.
 */
import fs from "node:fs";
import { normalizeJob, parseSalaryUsd, setRegions, regionCheck, isFresh } from "./src/plan.js";
import { fetchRemoteOK } from "./src/sources/remoteok.js";
import { fetchRemotive } from "./src/sources/remotive.js";
import { fetchWWR } from "./src/sources/wwr.js";
import { fetchGreenhouse } from "./src/sources/boards.js";
import { fetchAshby } from "./src/sources/ashby.js";
import { fetchWithTimeout } from "./src/http.js";
import * as cheerio from "cheerio";

const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
setRegions(cfg.regions.allow, cfg.regions.deny, cfg.regions.countryRestrictive);

const GH = [...cfg.sources.greenhouse, "kraken", "close", "sourcegraph", "elastic", "influxdata", "cockroachlabs", "tella"];
const AB = [...cfg.sources.ashby, "posthog", "workos", "svix", "resend", "linear"];
console.error(`boards: ${GH.length} greenhouse · ${AB.length} ashby`);

const MIN_SCORE = Number(process.argv[2] ?? 15);
const FRESH_DAYS = 40; // curated sweep: tolerate 6 weeks

function normalizeAgg({ source, title, company, url, postedAt, locationTags, salaryText, tags = [] }) {
  return normalizeJob({ source, title, company, url, postedAt, locationTags, salaryText, tags });
}

async function fetchJobicy() {
  const out = [];
  for (const industry of ["dev", "design", "support", "product", "marketing"]) {
    try {
      const res = await fetchWithTimeout(`https://jobicy.com/api/v2/remote-jobs?count=50&industry=${industry}`);
      if (!res.ok) continue;
      const j = await res.json();
      for (const job of j.jobs ?? []) {
        out.push(normalizeAgg({
          source: "jobicy", title: job.jobTitle, company: job.companyName, url: job.url,
          postedAt: job.pubDate, locationTags: job.jobGeo || job.jobLevel || "Remote",
          salaryText: job.jobSalary || null, tags: [job.jobLevel ?? "", job.jobCategory ?? ""],
        }));
      }
    } catch {}
  }
  return out;
}

async function fetchArbeitnow() {
  const out = [];
  try {
    const res = await fetchWithTimeout("https://www.arbeitnow.com/api/job-board-api");
    if (!res.ok) return out;
    const j = await res.json();
    for (const job of j.data ?? []) {
      if (!job.remote) continue;
      out.push(normalizeAgg({
        source: "arbeitnow", title: job.title, company: job.company_name, url: job.url,
        postedAt: new Date(job.created_at * 1000).toISOString(), locationTags: job.location || "Remote",
        salaryText: null, tags: job.tags ?? [],
      }));
    }
  } catch {}
  return out;
}

async function fetchHimalayas() {
  const out = [];
  try {
    const res = await fetchWithTimeout("https://himalayas.app/jobs/api?limit=80");
    if (!res.ok) return out;
    const j = await res.json();
    for (const job of j.jobs ?? []) {
      out.push(normalizeAgg({
        source: "himalayas", title: job.title, company: job.companyName ?? job.company ?? "?", url: job.applicationLink || job.jobLink,
        postedAt: job.postedDate || job.publishedAt, locationTags: (job.locationRestrictions ?? []).map((l) => l.primaryLocation ?? "").join(", ") || "Remote",
        salaryText: job.salaryString ?? null, tags: job.domains ?? [],
      }));
    }
  } catch {}
  return out;
}

async function fetchGreenhouseDirect(slug) {
  const out = [];
  try {
    const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`);
    if (!res.ok) return out;
    const j = await res.json();
    for (const job of j.jobs ?? []) {
      out.push(normalizeAgg({
        source: "greenhouse", title: job.title, company: slug, url: job.absolute_url,
        postedAt: job.updated_at ?? job.first_published, locationTags: job.location?.name ?? "",
        salaryText: null, tags: [job.departments?.[0]?.name ?? ""].filter(Boolean),
      }));
    }
  } catch {}
  return out;
}

async function fetchAshbyDirect(org) {
  const out = [];
  try {
    const res = await fetchWithTimeout(`https://api.ashbyhq.com/posting-api/job-board/${org}`);
    if (!res.ok) return out;
    const j = await res.json();
    for (const job of j.jobs ?? []) {
      out.push(normalizeAgg({
        source: "ashby", title: job.title, company: org, url: job.jobUrl || `https://jobs.ashbyhq.com/${org}/${job.id}`,
        postedAt: job.publishedAt, locationTags: job.location ?? "", salaryText: null, tags: [job.department ?? ""].filter(Boolean),
      }));
    }
  } catch {}
  return out;
}

console.error("fetching...");
const gh = await Promise.allSettled(GH.map((s) => fetchGreenhouseDirect(s)));
const ab = await Promise.allSettled(AB.map((s) => fetchAshbyDirect(s)));
const aggs = await Promise.allSettled([fetchRemoteOK(cfg), fetchRemotive(cfg), fetchWWR(cfg), fetchJobicy(), fetchArbeitnow(), fetchHimalayas()]);
let jobs = [...gh, ...ab, ...aggs].flatMap((b) => (b.status === "fulfilled" ? b.value : []));
console.error(`fetched ${jobs.length} postings`);

// dedupe by company+title+url
const seen = new Map();
for (const j of jobs) {
  const key = `${(j.company ?? "").toLowerCase().replace(/\W+/g, "")}|${(j.title ?? "").toLowerCase().replace(/\W+/g, "")}`;
  const prev = seen.get(key);
  if (!prev || (!prev.url && j.url)) seen.set(key, j);
}

const out = [];
for (const job of seen.values()) {
  const region = regionCheck(job.locationTags, job.tags);
  const remoteBare = /^\s*(100%\s*)?remote\b[\s,.\-()]*$/i.test(`${job.locationTags} ${job.tags.join(" ")}`.toLowerCase());
  const globalish = /anywhere|worldwide|global|100% remote from anywhere|fully remote/i.test(`${job.locationTags} ${job.tags.join(" ")}`.toLowerCase());
  const ok = region.allowed || region.unknown || remoteBare || globalish;
  if (!ok) continue;
  const sal = parseSalaryUsd(job.salaryText ?? `${job.salaryMin ?? ""} ${job.salaryMax ?? ""}`);
  if (sal && sal.max && sal.max < cfg.minSalary) continue;
  const hay = `${job.title} ${job.tags.join(" ")}`.toLowerCase();
  if ((cfg.excludeKeywords ?? []).some((k) => hay.includes(k))) continue;
  const roleHits = cfg.roleKeywords.filter((k) => hay.includes(k));
  const profileHits = Object.values(cfg.profileKeywords).flat().filter((k) => hay.includes(k));
  const score = Math.min(45, roleHits.length * 12) + Math.min(30, profileHits.length * 6);
  if (score < MIN_SCORE) continue;
  out.push({
    score, role: job.title, company: job.company, url: job.url,
    location: job.locationTags || "Remote", salary: job.salaryText || (sal ? `$${sal.min ?? "?"}–${sal.max}` : ""),
    posted: job.postedAt?.slice(0, 10) ?? "?", source: job.source, roleHits: roleHits.slice(0, 4),
    fresh: isFresh(job.postedAt, FRESH_DAYS),
  });
}
out.sort((a, b) => (b.fresh - a.fresh) || (b.score - a.score));
fs.writeFileSync("data/probe2-candidates.json", JSON.stringify(out, null, 1));
console.error(`kept ${out.length} (score ≥ ${MIN_SCORE}; ${out.filter(j => j.fresh).length} fresh ≤40d)`);
for (const j of out) {
  console.log(`[${String(j.score).padStart(3)}]${j.fresh ? "*" : " "} ${j.role} @ ${j.company}`);
  console.log(`      ${j.location.slice(0, 60)} · ${j.salary || "—"} · ${j.posted} · ${j.source}`);
  console.log(`      ${j.url.slice(0, 110)}`);
}
