import { parseSalaryUsd, normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

export async function fetchRemotive(cfg) {
  const res = await fetchWithTimeout("https://remotive.com/api/remote-jobs?limit=100", { headers: { "User-Agent": "job-scout/0.1" } });
  if (!res.ok) throw new Error(`remotive ${res.status}`);
  const data = await res.json();
  const out = [];
  for (const job of data.jobs ?? []) {
    const sal = parseSalaryUsd(job.salary ?? "");
    out.push(
      normalizeJob({
        source: "remotive",
        title: job.title,
        company: job.company_name,
        url: job.url,
        postedAt: job.publication_date ?? null,
        locationTags: job.candidate_required_location ?? "",
        salaryMin: sal?.min ?? null,
        salaryMax: sal?.max ?? null,
        salaryText: sal?.text ?? job.salary ?? null,
        tags: [job.category ?? "", job.job_type ?? ""],
      }),
    );
  }
  return out.slice(0, cfg.maxItemsPerSource);
}
