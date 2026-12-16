import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Database = require(path.join(root, "node_modules", "better-sqlite3"));

const DB_PATH = path.join(root, "data", "jobs.db");
export const DATA_DIR = path.join(root, "data");
export const UI_DIR = path.join(DATA_DIR, "ui");
export const CONFIG = JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8"));
// network proxy — bring-your-own endpoint (VPN/SOCKS5/HTTP). null = direct.
export const NETWORK_PROXY =
  CONFIG.network?.proxy ?? process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY ?? null;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UI_DIR, { recursive: true });

let _db = null;
export function getDb() {
  if (!_db) {
    _db = new Database(DB_PATH);
    _db.pragma("journal_mode = WAL");
    const schema = fs.readFileSync(path.join(root, "schema.sql"), "utf8");
    _db.exec(schema);
  }
  return _db;
}

export function loadStore() {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM jobs").all();
  const jobs = {};
  for (const row of rows) {
    jobs[row.id] = {
      id: row.id,
      source: row.source,
      title: row.title,
      company: row.company,
      url: row.url,
      postedAt: row.posted_at,
      locationTags: row.location_tags ?? "",
      salaryMin: row.salary_min,
      salaryMax: row.salary_max,
      salaryText: row.salary_text,
      tags: JSON.parse(row.tags ?? "[]"),
      score: row.score,
      reasons: JSON.parse(row.reasons ?? "[]"),
      profileScores: JSON.parse(row.profile_scores ?? "{}"),
      relevant: !!row.relevant,
      applied: !!row.applied,
      status: row.status ?? "discovered",
      uiCrawled: false,
      uiDescription: null,
      uiScreenshot: null,
      seenAt: row.posted_at,
    };
  }
  return { jobs, runs: [], _db };
}

export function saveJob(job) {
  const db = getDb();
  db.prepare(`INSERT INTO jobs (id, source, title, company, url, posted_at, location_tags, salary_min, salary_max, salary_text, tags, score, reasons, profile_scores, relevant, applied, status, ui_description, ui_screenshot)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, company = excluded.company, posted_at = excluded.posted_at,
      location_tags = excluded.location_tags, salary_min = excluded.salary_min, salary_max = excluded.salary_max,
      salary_text = excluded.salary_text, tags = excluded.tags, score = excluded.score, reasons = excluded.reasons,
      profile_scores = excluded.profile_scores, relevant = excluded.relevant, status = excluded.status,
      ui_description = COALESCE(excluded.ui_description, jobs.ui_description),
      ui_screenshot = COALESCE(excluded.ui_screenshot, jobs.ui_screenshot)
  `).run(
    job.id, job.source, job.title, job.company, job.url, job.postedAt, job.locationTags,
    job.salaryMin, job.salaryMax, job.salaryText, JSON.stringify(job.tags),
    job.score, JSON.stringify(job.reasons), JSON.stringify(job.profileScores),
    job.relevant ? 1 : 0, job.applied ? 1 : 0, job.status ?? "discovered",
    job.uiDescription ?? null, job.uiScreenshot ?? null,
  );
}

export function markApplied(id) {
  const db = getDb();
  db.prepare("UPDATE jobs SET applied = 1, status = 'applied' WHERE id = ?").run(id);
}

export function recordRun(stats) {
  const db = getDb();
  db.prepare("INSERT INTO scan_runs (ran_at, added, updated, rejected_region, ui_crawled, sources_ok, sources_failed) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    new Date().toISOString(), stats.added, stats.updated, stats.regionRejected, stats.uiCrawled,
    JSON.stringify(stats.sourcesOk ?? []), JSON.stringify(stats.sourcesFailed ?? []),
  );
}

export function saveStore(store) {
  for (const job of Object.values(store.jobs)) saveJob(job);
}

export function setStatus(id, status) {
  const db = getDb();
  db.prepare("UPDATE jobs SET status = ? WHERE id = ?").run(status, id);
}
