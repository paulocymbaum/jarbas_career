import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/** Working Nomads — public API with global remote jobs. */
export async function fetchWorkingNomads(cfg) {
  const out = [];
  try {
    const res = await fetchWithTimeout("https://www.workingnomads.com/api/exposed_jobs/", { headers: { "User-Agent": "job-scout/0.1" } }, 25_000);
    if (!res.ok) return out;
    const j = await res.json();
    for (const job of j ?? []) {
      out.push(normalizeJob({
        source: "workingnomads",
        title: job.title,
        company: job.company_name,
        url: job.url,
        postedAt: job.pub_date ?? job.created_at,
        locationTags: job.location || "Remote",
        salaryText: job.salary || null,
        tags: [job.category_name ?? ""].filter(Boolean),
      }));
    }
  } catch {}
  return out;
}
