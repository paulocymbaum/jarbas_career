import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/**
 * Hacker News "Who is Hiring?" — monthly thread with ~300 job posts, many
 * remote-worldwide paid in USD, and apply links pointing directly at company
 * ATSs (greenhouse/ashby/lever) — the pipeline's strongest channel.
 * Public Algolia API; no auth.
 */
const HN_API = "https://hn.algolia.com/api/v1";
const strip = (t) => (t || "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/g, "/").replace(/&#x27;/g, "'")
  .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

export async function fetchHN(cfg) {
  const lc = cfg.sources?.hn ?? {};
  const month = lc.month; // e.g. "December 2026" — default: latest thread
  const out = [];

  // 1) find the latest Who is hiring story
  const q = month ? `who is hiring (${month})` : "who is hiring";
  const searchRes = await fetchWithTimeout(`${HN_API}/search_by_date?query=${encodeURIComponent(`"${q.split(" ").slice(0, 3).join(" ")}"`)}&tags=story&hitsPerPage=5`, { headers: { "User-Agent": "job-scout/0.1" } }, 20_000);
  if (!searchRes.ok) return out;
  const hits = (await searchRes.json()).hits ?? [];
  const story = hits.find((h) => /who is hiring/i.test(h.title ?? "") && (h.num_comments ?? 0) > 50);
  if (!story) return out;

  // 2) item tree → top-level job comments
  const itemRes = await fetchWithTimeout(`${HN_API}/items/${story.objectID}`, { headers: { "User-Agent": "job-scout/0.1" } }, 25_000);
  if (!itemRes.ok) return out;
  const tree = await itemRes.json();
  const comments = (tree.children ?? []).filter((c) => c.text);

  for (const c of comments) {
    const text = strip(c.text);
    if (text.length < 60) continue;
    // company = first chunk; apply/ATS link = last external URL in the post
    const urls = [...c.text.matchAll(/https?:\/\/[^\s<)"']+/g)].map((m) => m[0].replace(/&amp;/g, "&"));
    const apply = urls.filter((u) => !/news\.ycombinator\.com|hn\.algolia/.test(u)).pop() ?? null;
    const company =
      /([\w&.\- +'()`]+(?:Inc|LLC|Corp|Labs|Technologies|Systems|Software|AI|HQ)?\.?)\s*[|–-]/.exec(text)?.[1]?.trim() ||
      text.split(/[|–—\n.]/)[0].slice(0, 40).trim();
    out.push(normalizeJob({
      source: "hn",
      title: `${company} — HN Who is Hiring`,
      company: company || "HN post",
      url: apply || `https://news.ycombinator.com/item?id=${c.id}`,
      postedAt: c.created_at ?? story.created_at,
      locationTags: /remote/i.test(text) ? "Remote" : "",
      salaryText: /\$[\d,]+[kK]?\s*[–-]\s*\$[\d,]+[kK]?/.exec(text)?.[0] ?? null,
      tags: [text.slice(0, 400)], // full text for role/region matching
    }));
  }
  return out;
}
