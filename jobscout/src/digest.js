import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, CONFIG, loadStore, saveStore } from "./store.js";

function escapeMdCell(text) {
  return String(text ?? "")
    .replace(/\|/g, "\\|")
    .replace(/[\[\]]/g, "")
    .replace(/\r?\n/g, " ");
}

export function writeDigest(store, runStats) {
  const jobs = Object.values(store.jobs)
    .filter((j) => j.relevant && j.score >= CONFIG.planner.minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, 40);

  const day = new Date().toISOString().slice(0, 10);
  const md = [
    `# JobScout digest — ${day}`,
    "",
    `Run: ${runStats.added} new · ${runStats.updated} updated · ${runStats.uiCrawled} UI-inspected · freshness ≤ ${CONFIG.freshnessDays} days · salary ≥ $${CONFIG.minSalary.toLocaleString("en-US")} USD`,
    "",
    "| Score | Role | Company | Salary | Posted | Region | Source |",
    "|---|---|---|---|---|---|---|",
    ...jobs.map(
      (j) =>
        `| ${j.score} | [${j.title.replace(/\|/g, "\\|")}](<${j.url}>) | ${escapeMdCell(j.company)} | ${escapeMdCell(j.salaryText) || "—"} | ${j.postedAt ? j.postedAt.slice(0, 10) : "unknown"} | ${escapeMdCell(j.locationTags) || "—"} | ${j.source} |`,
    ),
    "",
    "## Why these",
    ...jobs.slice(0, 12).map((j) => `- **${j.score}** ${escapeMdCell(j.company)}: ${j.reasons.map((r) => escapeMdCell(r)).join("; ")}`),
    "",
  ].join("\n");

  const mdPath = path.join(DATA_DIR, `digest-${day}.md`);
  fs.writeFileSync(mdPath, md);

  fs.writeFileSync(path.join(DATA_DIR, "digest-latest.md"), md);

  // Whitelisted fields only: uiDescription (third-party page text) never enters
  // the JSON artifacts that agents read.
  const whitelisted = jobs.slice(0, 20).map((j) => ({
    score: j.score,
    title: j.title,
    company: j.company,
    url: j.url,
    salaryText: j.salaryText,
    postedAt: j.postedAt,
    locationTags: j.locationTags,
    source: j.source,
    profileScores: j.profileScores,
  }));
  fs.writeFileSync(path.join(DATA_DIR, "digest-latest.json"), JSON.stringify(whitelisted, null, 2));
  return mdPath;
}
