import { spawn } from "node:child_process";
import { normalizeJob } from "../plan.js";

/**
 * LinkedIn guest jobs search — PUBLIC listings, no login, no Easy Apply
 * automation. Discovery only: f_TPR=r604800 restricts to postings from the
 * last 7 days (the scout's freshness window).
 *
 * Requests run in a real system Chrome over CDP: Node fetch gets 429'd by
 * LinkedIn, the real browser fingerprint passes. Paced politely (the guest
 * budget is ~1 request per 10s+; the 6h scan cadence gives plenty of room).
 */

const CHROME_BIN = "/usr/bin/google-chrome";
const CHROME_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
import { NETWORK_PROXY } from "../store.js";
const proxyArgs = NETWORK_PROXY ? [`--proxy-server=${NETWORK_PROXY}`] : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseCards(html) {
  const out = [];
  const strip = (t) => (t || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const blocks = html.split(/<a[^>]*class="[^"]*base-card[^"]*"/).slice(1);
  for (const b of blocks) {
    const block = b.split("</a>")[0] ?? b;
    const title = /<h3[^>]*>\s*([\s\S]*?)\s*<\/h3>/.exec(block)?.[1];
    const company = /base-search-card__subtitle[^>]*>\s*(?:<a[^>]*>)?\s*([\s\S]*?)\s*<\/h4>/.exec(block)?.[1];
    const location = /job-search-card__location[^>]*>\s*([\s\S]*?)\s*</.exec(block)?.[1];
    const postedAt = /datetime="([^"]+)"/.exec(block)?.[1] ?? null;
    const href = /href="(https:[^"]*\/jobs\/view\/[^"]+)"/.exec(block)?.[1];
    if (!title || !href) continue;
    out.push({
      title: strip(title),
      company: company ? strip(company) : "",
      location: location ? strip(location) : "",
      postedAt: postedAt ? new Date(postedAt).toISOString() : null,
      url: href.split("?")[0],
      easyApply: null, // guest cards do not expose Easy Apply reliably
    });
  }
  return out;
}

async function launchCdpPage() {
  const { chromium } = await import("playwright");
  const proc = spawn(CHROME_BIN, [
    "--remote-debugging-port=0", "--user-data-dir=/tmp/jobscout-chrome-profile",
    "--no-sandbox", "--no-first-run", "--disable-blink-features=AutomationControlled",
    `--user-agent=${CHROME_UA}`, ...proxyArgs, "--headless=new",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("chrome devtools not found")), 20000);
    const onData = (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    };
    proc.stderr.on("data", onData);
    proc.stdout.on("data", onData);
    proc.on("exit", () => { clearTimeout(timer); reject(new Error("chrome exited early")); });
  });
  const browser = await chromium.connectOverCDP(wsUrl);
  const page = await browser.contexts()[0].newPage();
  return { browser, page, done: () => { browser.close().catch(() => {}); proc.kill("SIGTERM"); } };
}

export async function fetchLinkedIn(cfg) {
  const lc = cfg.sources?.linkedin ?? {};
  const keywords = lc.keywords ?? ["react", "python", "ai engineer", "full stack"];
  const location = lc.location ?? "Brazil";
  const maxPages = lc.maxPages ?? 1;
  // guest budget: rotate a couple of keywords per run — the full list is
  // covered across consecutive 6h scans
  const perRun = lc.keywordsPerRun ?? 2;
  const offset = Math.floor(Date.now() / 3600_000) % keywords.length;
  const runKeywords = keywords.slice(offset, offset + perRun).concat(keywords.slice(0, Math.max(0, offset + perRun - keywords.length)));

  const { browser, page, done } = await launchCdpPage();
  const seen = new Set();
  const out = [];
  try {
    const passes = lc.easyApply === true ? [0, 1] : [0]; // pass 0 = all · pass 1 = Easy Apply only
    for (const pass of passes) {
      const keyword = runKeywords[pass % runKeywords.length];
      for (const start of Array.from({ length: maxPages }, (_, i) => i * 25)) {
        const easyApply = lc.easyApply === true && pass === 1;
        const params = new URLSearchParams({
          keywords: keyword, location, f_TPR: "r604800", start: String(start),
        });
        if (easyApply) params.set("f_AL", "true");
        const res = await page
          .goto(`https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params}`, { timeout: 45_000 })
          .catch(() => null);
        const status = res ? res.status() : 0;
        if (status === 429) {
          console.error(`linkedin: throttled (429) at "${keyword}" start=${start} — stopping this run`);
          return out;
        }
        if (status !== 200) continue;
        const cards = await page.evaluate((easyApplyPass) => {
          const out = [];
          for (const t of document.querySelectorAll("h3.base-search-card__title")) {
            const card = t.closest("li") || t.closest("a") || t.closest("div.base-card") || t.parentElement;
            const a = card?.querySelector("a[href*='/jobs/view/']") ?? (card?.tagName === "A" ? card : null);
            out.push({
              title: t.innerText.trim(),
              company: card?.querySelector("h4")?.innerText?.trim() ?? "",
              location: card?.querySelector(".job-search-card__location")?.innerText?.trim() ?? "",
              postedAt: card?.querySelector("time")?.getAttribute("datetime") ?? null,
              url: a?.href ?? "",
              easyApplyPass,
            });
          }
          return out;
        }, pass === 1);
        for (const card of cards) {
          if (!card.title || !card.url) continue;
          const id = `linkedin:${card.url}`;
          if (seen.has(id)) continue;
          seen.add(id);
          out.push(normalizeJob({
            source: "linkedin",
            title: card.title,
            company: card.company,
            url: card.url,
            postedAt: card.postedAt,
            locationTags: card.location,
            salaryText: null,
            tags: card.easyApplyPass ? ["easy-apply"] : [],
          }));
        }
        await sleep(12000 + Math.floor(Math.random() * 3000));
      }
    }
  } finally {
    done();
  }
  return out;
}
