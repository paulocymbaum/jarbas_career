import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/** Findwork.dev — remote-only job board with a free API (Authorization: Token). */
export async function fetchFindwork(cfg) {
  const fc = cfg.sources?.findwork ?? {};
  const key = fc.key;
  if (!key) return [];
  const out = [];
  const seen = new Set();

  for (const search of fc.searches ?? ["react", "python"]) {
    try {
      const res = await fetchWithTimeout(
        `https://findwork.dev/api/jobs/?search=${encodeURIComponent(search)}`,
        { headers: { Authorization: `Token ${key}`, Accept: "application/json", "User-Agent": "job-scout/0.1" } },
        25_000,
      );
      if (!res.ok) { console.error(`findwork/${search}: HTTP ${res.status}`); continue; }
      const j = await res.json();
      for (const job of j.results ?? []) {
        const key2 = job.url ?? `${job.role}|${job.company_name}`;
        if (seen.has(key2)) continue;
        seen.add(key2);
        const loc = job.location || "Remote";
        out.push(normalizeJob({
          source: "findwork",
          title: job.role || job.title || "",
          company: job.company_name ?? "",
          url: job.url ?? "",
          postedAt: job.date_posted ?? null,
          locationTags: loc,
          salaryText: job.salary_min && job.salary_max ? `$${job.salary_min}–$${job.salary_max}` : null,
          tags: [job.employment_type ?? "", job.category ?? ""].filter(Boolean),
        }));
      }
      await new Promise((r) => setTimeout(r, 1500));
    } catch (error) {
      console.error(`findwork err (${search}):`, error.message);
    }
  }
  return out;
}
