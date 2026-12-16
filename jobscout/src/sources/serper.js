import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/**
 * Serper.dev — Google search API. Queries with site: filters surface Greenhouse
 * postings from ANY company (board discovery at Google-index scale), then each
 * hit is verified against the boards-api (location) by the worker.
 * Config: sources.serper = { key, queries: [...] }
 */
const ENDPOINT = "https://google.serper.dev/search";

export async function fetchSerper(cfg) {
  const sc = cfg.sources?.serper ?? {};
  const key = sc.key;
  if (!key) return [];
  const out = [];
  const seen = new Set();

  for (const q of sc.queries ?? []) {
    try {
      const res = await fetchWithTimeout(ENDPOINT, {
        method: "POST",
        headers: { "X-API-KEY": key, "Content-Type": "application/json" },
        body: JSON.stringify({ q, gl: "br", hl: "en", num: 20 }),
      }, 25_000);
      if (!res.ok) { console.error(`serper/${q}: HTTP ${res.status}`); continue; }
      const j = await res.json();
      for (const r of j.organic ?? []) {
        const link = r.link ?? "";
        const gh = link.match(/job-boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i) || link.match(/boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i);
        const ashby = link.match(/jobs\.ashbyhq\.com\/([a-z0-9_.-]+)\/([0-9a-f-]{36})/i);
        if (!gh && !ashby) continue;
        const title = (r.title ?? "").replace(/\s*-\s*(?:Greenhouse|Ashby|Ashby: Hire[^|]*)?$/i, "").trim();
        const board = gh ? gh[1] : (ashby ? ashby[1] : "");
        const id = gh ? gh[2] : ashby[2];
        const url = gh ? `https://job-boards.greenhouse.io/${board}/jobs/${id}` : link.split("?")[0];
        const dedupeKey = `${board}/${id}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        // resolve postedAt now — the freshness gate drops null-postedAt postings
        let postedAt = null;
        try {
          const gh = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`, { headers: { "User-Agent": "job-scout/0.1" } }, 20_000);
          if (gh.ok) {
            const jd = await gh.json();
            postedAt = jd.first_published ?? jd.updated_at ?? null;
          }
        } catch {}
        out.push(normalizeJob({
          source: "serper",
          title: title.replace(new RegExp(`\\s*[-–|]\\s*${board.replace(/[-_]/g, ".?")}\\s*$`, "i"), "").trim() || title,
          company: board,
          url,
          postedAt,
          locationTags: "Remote", // verified against boards-api by the worker
          salaryText: null,
          tags: [],
        }));
      }
      await new Promise((r) => setTimeout(r, 2500));
    } catch (error) {
      console.error(`serper err (${q}):`, error.message);
    }
  }
  return out;
}
