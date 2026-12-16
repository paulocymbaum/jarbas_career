#!/usr/bin/env node
/**
 * One-off deep probe: fetch every configured source PLUS extra high-signal
 * boards, apply region/salary/exclusion gates, score against the 3 profiles,
 * and dump ALL candidates scoring ≥ MIN_SCORE (default 20) — for manual
 * curation. Read-only: does not touch jobs.db / inventory / digest.
 */
import { CONFIG } from "./src/store.js";
import { normalizeJob, parseSalaryUsd, setRegions, regionCheck, isFresh } from "./src/plan.js";
import { fetchRemoteOK } from "./src/sources/remoteok.js";
import { fetchRemotive } from "./src/sources/remotive.js";
import { fetchWWR } from "./src/sources/wwr.js";
import { fetchGreenhouse, fetchLever } from "./src/sources/boards.js";
import { fetchAshby } from "./src/sources/ashby.js";
import fs from "node:fs";

const MIN_SCORE = Number(process.argv[2] ?? 20);
const EXTRA_GREENHOUSE = ["automattic", "grafana", "doist", "canonical", "sourcegraph", "elastic", "close", "kraken", "influxdata", "cockroachlabs", "hashicorp", "temporalio", "redis", "netlify", "neon", "buildkite", "posthog", "workos", "svix", "resend", "chainlink", "sardine", "humansignal", "mattermost", "gorgias", "aircall", "front", "snyk", "couchbase", "beeswax", "attio", "linear", "dub", "mintlify", "convex", "turso"];
const EXTRA_ASHBY = ["supabase", "cal", "n8n"];

const cfg = {
  ...CONFIG,
  sources: {
    ...CONFIG.sources,
    greenhouse: [...(CONFIG.sources.greenhouse ?? []), ...EXTRA_GREENHOUSE],
    ashby: [...(CONFIG.sources.ashby ?? []), ...EXTRA_ASHBY],
  },
};
setRegions(cfg.regions.allow, cfg.regions.deny, cfg.regions.countryRestrictive);

console.error("fetching sources...");
const batches = await Promise.allSettled([
  fetchRemoteOK(cfg), fetchRemotive(cfg), fetchWWR(cfg),
  fetchGreenhouse(cfg), fetchAshby(cfg), fetchLever(cfg),
]);
const jobs = batches.flatMap((b) => (b.status === "fulfilled" ? b.value : []));
console.error(`fetched ${jobs.length} postings`);

// dedupe within probe by url
const seen = new Set();
const out = [];
for (const job of jobs) {
  const key = job.url || job.id;
  if (seen.has(key) && job.url) continue;
  if (seen.has(key)) { seen.add(key); }
  else seen.add(key);
  const region = regionCheck(job.locationTags, job.tags);
  if (region.unknown) region.ok = true;
  if (!region.allowed && !region.unknown) continue;
  const sal = parseSalaryUsd(job.salaryText ?? `${job.salaryMin ?? ""} ${job.salaryMax ?? ""}`);
  if (sal && sal.max && sal.max < CONFIG.minSalary) continue;
  if (isExcluded(job)) continue;
  const hay = `${job.title} ${job.tags.join(" ")}`.toLowerCase();
  const roleHits = cfg.roleKeywords.filter((k) => hay.includes(k));
  if (!roleHits.length) continue;
  const profileScores = {};
  for (const [pid, kws] of Object.entries(cfg.profileKeywords)) {
    profileScores[pid] = kws.filter((k) => hay.includes(k)).length * 8 + roleHits.length * 6;
  }
  const score = Math.min(60, roleHits.length * 12) + Math.max(...Object.values(profileScores), 0);
  if (score < MIN_SCORE) continue;
  out.push({
    score, region: region.unknown ? "unknown" : "ok",
    salary: job.salaryText || (sal ? `$${sal.min ?? "?"}–${sal.max}` : ""),
    posted: job.postedAt?.slice(0, 10) ?? "?",
    role: job.title, company: job.company, url: job.url,
    source: job.source, roleHits: roleHits.slice(0, 5),
    profileScores,
  });
}
function isExcluded(job) {
  const hay = `${job.title} ${job.tags.join(" ")}`.toLowerCase();
  return (CONFIG.excludeKeywords ?? []).some((k) => hay.includes(k));
}
out.sort((a, b) => b.score - a.score);
fs.writeFileSync("data/probe-candidates.json", JSON.stringify(out, null, 1));
console.error(`kept ${out.length} candidates (score ≥ ${MIN_SCORE})`);
for (const j of out.slice(0, 30)) {
  console.log(`[${String(j.score).padStart(3)}] ${j.role} @ ${j.company} · ${j.salary || "—"} · ${j.posted} · ${j.source}`);
  console.log(`      ${j.url}`);
}
