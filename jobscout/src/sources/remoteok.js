import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

const BASE = "https://remoteok.com/api";

function safeDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function fetchRemoteOK(cfg) {
  const res = await fetchWithTimeout(BASE, { headers: { "User-Agent": "job-scout/0.1" } });
  if (!res.ok) throw new Error(`remoteok ${res.status}`);
  const data = await res.json();
  const out = [];
  for (const item of data) {
    if (!item || !item.position || !item.url) continue;
    try {
      const postedAt = safeDate(item.date);
      const salaryText = item.salary_min && item.salary_max ? `$${item.salary_min}–$${item.salary_max}` : null;
      out.push(
        normalizeJob({
          source: "remoteok",
          title: item.position,
          company: item.company,
          url: item.url.startsWith("http") ? item.url : `https://remoteok.com${item.url}`,
          postedAt,
          locationTags: item.location ?? "",
          salaryMin: item.salary_min || null,
          salaryMax: item.salary_max || null,
          salaryText,
          tags: [...(item.tags ?? []), item.location ?? ""],
        }),
      );
    } catch (error) {
      console.error(`remoteok item skipped: ${error.message}`);
    }
  }
  return out.slice(0, cfg.maxItemsPerSource);
}
