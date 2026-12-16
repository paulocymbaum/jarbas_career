import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/** Public Ashby posting API — includes secondaryLocations (e.g. "Brazil - Remote"). */
export async function fetchAshby(cfg) {
  const out = [];
  for (const org of cfg.sources.ashby ?? []) {
    try {
      const res = await fetchWithTimeout(`https://api.ashbyhq.com/posting-api/job-board/${org}?includeCompensation=true`, { headers: { "User-Agent": "job-scout/0.1" } });
      if (!res.ok) continue;
      const data = await res.json();
      for (const job of data.jobs ?? []) {
        if (job.isListed === false) continue;
        const loc = job.location ?? "";
        const secondary = (job.secondaryLocations ?? []).map((s) => s.location ?? "").filter(Boolean);
        const tags = [loc, ...secondary, job.department ?? "", job.team ?? ""].filter(Boolean);
        let salaryText = null;
        const comp = job.compensationCompensationComponents ?? [];
        for (const c of comp) {
          if (c.compensationTierSummary) salaryText = c.compensationTierSummary;
        }
        out.push(
          normalizeJob({
            source: "ashby",
            title: job.title,
            company: org,
            url: job.jobUrl,
            postedAt: job.publishedAt ?? null,
            locationTags: loc,
            salaryText,
            tags,
          }),
        );
      }
    } catch (error) {
      console.error(`ashby/${org}: ${error.message}`);
    }
  }
  return out;
}
