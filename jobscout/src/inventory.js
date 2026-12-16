import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, CONFIG, loadStore, saveStore } from "./store.js";

function escapeMdCell(text) {
  return String(text ?? "")
    .replace(/\|/g, "\\|")
    .replace(/[\[\]]/g, "")
    .replace(/\r?\n/g, " ");
}

const PROFILES = [
  { id: "ai-engineer", label: "AI Engineer" },
  { id: "fullstack-engineer", label: "Full-Stack Engineer" },
  { id: "product-engineer", label: "Product Engineer" },
];

/** Permanent inventory: every relevant posting ever seen, grouped by profile fit. */
export function writeInventory(store) {
  const all = Object.values(store.jobs).filter(
    (j) => (j.relevant || j.applied) && j.profileScores && Math.max(...PROFILES.map((p) => j.profileScores[p.id] ?? 0)) > 0,
  );
  // Dedupe cross-source duplicates of the same role (e.g. the same Oscilar PSE
  // listed via remoteok AND ashby): key on company+title only — the same role
  // often carries different location strings per source. Applied entries win.
  const byKey = new Map();
  for (const j of all) {
    const key = `${(j.company ?? "").toLowerCase().replace(/\W+/g, "")}|${(j.title ?? "").toLowerCase().replace(/\W+/g, "")}`;
    const prev = byKey.get(key);
    if (!prev) { byKey.set(key, j); continue; }
    const keepAppliedFirst = (b) => (b.applied ? 1 : 0);
    if (keepAppliedFirst(j) > keepAppliedFirst(prev) || (!prev.applied && !j.applied && (j.score ?? 0) > (prev.score ?? 0))) {
      byKey.set(key, { ...j, applied: j.applied || prev.applied });
    }
  }
  const relevant = [...byKey.values()].filter((j) => j.relevant && !j.applied);
  const applied = [...byKey.values()].filter((j) => j.applied);
  const jobs = [...relevant, ...applied];
  const day = new Date().toISOString().slice(0, 10);

  const section = (profileId, label) => {
    const ranked = jobs
      .filter((j) => (j.profileScores[profileId] ?? 0) > 0)
      .sort((a, b) => (b.profileScores[profileId] ?? 0) - a.profileScores[profileId] || b.score - a.score);
    if (ranked.length === 0) return [`## ${label} — no matches yet`, ""];
    return [
      `## ${label} — ${ranked.length} relevant posting(s) in inventory`,
      "",
      `| Fit | Role | Company | Salary (USD) | Posted | Age | Region | Source | Status |`,
      `|---|---|---|---|---|---|---|---|---|`,
      ...ranked.map((j) => {
        const fresh = j.postedAt ? Math.floor((Date.now() - new Date(j.postedAt).getTime()) / 86400000) : null;
        const status = j.applied
          ? "✅ applied"
          : fresh !== null && fresh > CONFIG.freshnessDays
            ? "expired"
            : "🆕 open";
        return `| ${j.profileScores[profileId]} | [${j.title.replace(/\|/g, "\\|")}](<${j.url}>) | ${escapeMdCell(j.company)} | ${escapeMdCell(j.salaryText) || "—"} | ${j.postedAt ? j.postedAt.slice(0, 10) : "?"} | ${fresh ?? "?"}d | ${escapeMdCell(j.locationTags) || "—"} | ${j.source} | ${status} |`;
      }),
      "",
    ];
  };

  const md = [
    `# Job inventory — relevant postings for the configured profiles`,
    ``,
    `_Updated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · region: Brazil / LATAM-friendly · salary USD ≥ $${CONFIG.minSalary.toLocaleString("en-US")} · freshness ≤ ${CONFIG.freshnessDays}d (older ones stay listed as "expired")_`,
    ``,
    ...section("ai-engineer", "🤖 AI Engineer"),
    ...section("fullstack-engineer", "🧩 Full-Stack Engineer"),
    ...section("product-engineer", "🚀 Product Engineer"),
    ...(applied.length
      ? [
          "## ✅ Applied",
          "",
          `| Role | Company | Salary | Posted | Source |`,
          `|---|---|---|---|---|`,
          ...applied.map(
            (j) =>
              `| [${j.title.replace(/\|/g, "\\|")}](<${j.url}>) | ${escapeMdCell(j.company)} | ${escapeMdCell(j.salaryText) || "—"} | ${j.postedAt ? j.postedAt.slice(0, 10) : "?"} | ${j.source} |`,
          ),
          "",
        ]
      : []),
  ].join("\n");

  const out = path.join(DATA_DIR, "inventory.md");
  fs.writeFileSync(out, md);
  fs.writeFileSync(path.join(DATA_DIR, "inventory.json"), JSON.stringify(jobs.map((j) => ({ ...j, profileScores: j.profileScores })), null, 1));
  return out;
}

/** Apply the `applied: true` flag from a simple JSON sidecar if present. */
export function applyManualMarks(store) {
  const marks = path.join(DATA_DIR, "applied.json");
  if (!fs.existsSync(marks)) return 0;
  let ids;
  try {
    ids = JSON.parse(fs.readFileSync(marks, "utf8"));
  } catch (error) {
    console.error(`applied.json unreadable (${error.message}) — skipping manual marks`);
    return 0;
  }
  let n = 0;
  for (const id of ids) if (store.jobs[id] && !store.jobs[id].applied) { store.jobs[id].applied = true; n++; }
  return n;
}
