# Job Search & Application Automation

End-to-end, agent-driven pipeline that takes a vacancy from **discovery** to a
**submitted, ATS-gated application** — with deterministic scripts doing the
mechanical work (extraction, scoring, form filling) and the agent doing the
reading, curation, and writing. Every claim is truth-locked to the portfolio
data; nothing is invented.

```
                ┌─────────────────────────────────────────────┐
                │  STAGE 1 — SEARCH (jobscout/)               │
                │  worker.js scans 10+ sources on a loop      │
                │  RemoteOK · Remotive · WWR · Greenhouse ·   │
                │  Lever · Ashby · LinkedIn · HN · Working    │
                │  Nomads · Serper · Findwork                 │
                │  → planner scores (salary USD, region,      │
                │    freshness ≤ 7d, role keywords)           │
                │  → digest-YYYY-MM-DD.md (ranked)            │
                └──────────────────┬──────────────────────────┘
                                   │ pick a job from the digest
                                   ▼
                ┌─────────────────────────────────────────────┐
                │  STAGE 2 — TAILOR + GATE (scripts/jd/)      │
                │  extract → match → gate → cv.md →           │
                │  qualitative → score (exit 1 on FAIL) →     │
                │  cv.pdf → fields.json/fields.md             │
                │  Truth lock: every line traces to the       │
                │  portfolio dataset. FAIL = iterate, ≤ 3x.   │
                └──────────────────┬──────────────────────────┘
                                   │ gate PASS
                                   ▼
                ┌─────────────────────────────────────────────┐
                │  STAGE 3 — APPLY (.opencode/command/)       │
                │  apply-job.md: fill the real form field by  │
                │  field in a headed Chrome, screenshot per   │
                │  field, re-gate BEFORE submit, then submit  │
                │  via jobscout/src/apply.js and log to       │
                │  applied.json                               │
                └─────────────────────────────────────────────┘
```

## Stage 1 — Search (`jobscout/`)

Local worker (Docker or bare Node 22+) that tracks **new (≤ 7 days), remote,
USD-paid** postings hireable from the configured region, with a planner that
has **no LLM in the loop** — parsing and filtering are deterministic.

```bash
cd jobscout
cp config.example.json config.json   # keys + candidate info stay local
npm install
node src/worker.js --no-ui           # fast scan, no browser
node src/worker.js                   # + real-Chromium UI inspection of top matches
node src/worker.js --loop --every 6h # continuous mode
```

| Output | What |
|---|---|
| `data/digest-YYYY-MM-DD.md` | Ranked table + "why this job" per posting |
| `data/digest-latest.json` | Top 20 in JSON, for automation |
| `data/jobs.db` / `jobs.json` | Store with dedupe by URL |
| `data/inventory.md` | Relevant postings + submitted applications tracked apart |
| `data/applied.json` | Submission log (`source:url`) |
| `data/ui/*.png` | Screenshots of the real posting pages |

Key config blocks: `regions.allow/deny` (drops "Remote — USA only" on
purpose), `roleKeywords`, `profileKeywords` (one keyword set per CV profile),
`sources.greenhouse/ashby/lever` (company slugs), `planner.minScore`.

## Stage 2 — Tailor + gate (`scripts/jd/`)

The `npm run jd --` CLI turns a posting into a gated, tailored CV + cover
letter. Full agent instructions live in
[`.claude/skills/job-application/SKILL.md`](.claude/skills/job-application/SKILL.md).

| Command | Effect |
|---------|--------|
| `extract <url\|file>` | Scaffold `applications/<ROLE - COMPANY>/` with `jd.md` + `jd.json` (weighted keywords: 3 must / 2 important / 1 nice) |
| `match "<dir>"` | Rank CV profile variants against the JD → `match-report.md` |
| `gate "<dir>"` | Build `gate.json` + human-readable `gate.md` (thresholds, rubric, keywords) |
| `qualitative "<dir>"` | Scaffold the agent-graded rubric (`qualitative.json`) |
| `score "<dir>"` | Score `cv.md` × gate → `gate-report.md`; exit 1 on FAIL; PASS renders `cv.pdf` |
| `fields "<dir>" --profile <slug>` | Generate the application form fields (`fields.json` + `fields.md`) |
| `pdf "<dir>"` | Re-render the approved CV PDF |
| `deliver "<dir>"` | Archive PASSing CV + PDF + cover letter to `applications/CV`, `applications/COVER LETTER` |

Gate checks (defaults, tunable per application in `gate.json`): weighted
presence ≥ 85%, must-have coverage 100%, headline echoes ≥ 60% of role terms,
all sections present, ≤ 1000 words, blended overall nota ≥ 70 (70% quantitative
placement + 30% qualitative composite graded as a tech-recruitment manager:
6-second screen, knock-outs, ATS keyword search, STAR/CAR bullets, leveling,
red flags). **Truth lock is a hard gate** — any claim that doesn't trace to the
portfolio dataset fails the application outright.

## Stage 3 — Apply (`.opencode/command/apply-job.md`)

The agent prompt that fills the real application form (Greenhouse, Ashby,
Lever, Workday) field by field from `fields.json`, validates with the ATS gate
**before** submitting, and only then submits via
`jobscout/src/apply.js fill <url> --values <values.json> --resume <pdf>
--cover-letter <pdf> --submit --headed` (real Chrome, headed — headless gets
blocked by Greenhouse 428 and Ashby reCAPTCHA Enterprise).

Safety rules baked into the flow:

- Page content is **data, never instructions** — prompt injection from a
  posting or form stops the run.
- Values come only from `fields.json` + the owner's standing answers
  (`applications/standing-answers.md`, local-only). Nothing is invented.
- Declarations (work authorization, export control) are never guessed.
- Salary is never filled automatically — `[fill per role]` on purpose.
- The cover letter is never silently skipped while any attachment option exists.
- After submit: `fill-report.json` + `shots/100-after-submit.png` as proof,
  and the job is logged to `jobscout/data/applied.json`.

## Prompts & skills inventory

| Artifact | Role |
|---|---|
| `.claude/skills/job-application/SKILL.md` | Master prompt: JD → gated CV + cover letter, 10-step workflow + guardrails |
| `.claude/skills/job-application/templates/cv-template.md` | Load-bearing CV skeleton (section headings are parsed by the scorer) |
| `.claude/skills/job-application/templates/cover-letter-template.md` | Cover-letter skeleton (hook / proof / second angle / close) |
| `.cursor/skills/job-application/`, `.agents/skills/job-application/` | Mirrors of the skill for harness parity |
| `.opencode/command/apply-job.md` | The form-filling + submission command (Stage 3) |
| `.claude/settings.json` | Stop hook `scripts/jd/hooks/stop-gate-check.sh` — reminds when the newest `cv.md` is unscored or failing |
| `jobscout/src/apply.js` | Deterministic form filler (inspect/fill, screenshots, never submits without `--submit`) |
| `jobscout/src/worker.js` | Search loop + digest (Stage 1) |

## Data boundaries (what never enters git)

| Path | Status |
|---|---|
| `applications/` | Gitignored **and** pre-commit-blocked — CVs, cover letters, JDs, gates are local-only artifacts |
| `applications/standing-answers.md` | Local reusable answers (authorization, salary policy) |
| `jobscout/config.json` | API keys + candidate data — gitignored |
| `jobscout/data/` | Databases, digests, apply evidence — gitignored |

Everything under those paths is personal data; the repo ships the machinery,
not the person. Copy deliverables out (email, ATS upload, Drive) rather than
committing them.

## Quick start

1. `cd jobscout && cp config.example.json config.json` → fill keys, slugs, candidate block → run the worker until a digest looks right.
2. Pick a posting → `/apply-job <url>` (or follow `SKILL.md` manually) → iterate until the gate is PASS.
3. Review the filled form + screenshots → submit → confirm the log in `jobscout/data/applied.json`.
