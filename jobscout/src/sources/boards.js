import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/** Public Greenhouse board API — no scraping needed, JSON is published by the company. */
export async function fetchGreenhouse(cfg) {
  const out = [];
  for (const company of cfg.sources.greenhouse ?? []) {
    try {
      const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${company}/jobs`, { headers: { "User-Agent": "job-scout/0.1" } });
      if (!res.ok) continue;
      const data = await res.json();
      for (const job of data.jobs ?? []) {
        const loc = job.location?.name ?? "";
        if (!/remote|anywhere|home based/i.test(loc) && !/remote/i.test(job.title)) continue;
        // boards API exposes no first-published date; updated_at refreshes on edits,
        // so it is kept but the freshness scoring must not treat it as a posting date.
        out.push(
          normalizeJob({
            source: "greenhouse",
            title: job.title,
            company,
            url: job.absolute_url,
            postedAt: job.first_published ?? job.updated_at ?? null,
            locationTags: loc,
            salaryText: null,
            tags: (job.metadata ?? []).map((m) => (typeof m === "string" ? m : m?.value ?? "")).slice(0, 8),
          }),
        );
      }
    } catch (error) {
      console.error(`greenhouse/${company}: ${error.message}`);
    }
  }
  return out;
}

/** Public Lever board API. */
export async function fetchLever(cfg) {
  const out = [];
  for (const company of cfg.sources.lever ?? []) {
    try {
      const res = await fetchWithTimeout(`https://api.lever.co/v0/postings/${company}?mode=json`, { headers: { "User-Agent": "job-scout/0.1" } });
      if (res.status === 404) {
        console.error(`lever/${company}: board gone (404) — company moved off Lever; remove the slug`);
        continue;
      }
      if (!res.ok) {
        console.error(`lever/${company}: HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      for (const job of data ?? []) {
        const loc = job.categories?.location ?? "";
        if (!/remote|anywhere|worldwide/i.test(loc) && !/remote/i.test(job.text)) continue;
        out.push(
          normalizeJob({
            source: "lever",
            title: job.text,
            company,
            url: job.hostedUrl,
            postedAt: job.createdAt ? new Date(job.createdAt).toISOString() : null,
            locationTags: loc,
            salaryText: null,
            tags: job.categories?.team ? [job.categories.team, job.categories.commitment ?? ""] : [],
          }),
        );
      }
    } catch (error) {
      console.error(`lever/${company}: ${error.message}`);
    }
  }
  return out;
}
