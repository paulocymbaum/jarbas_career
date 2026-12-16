import * as cheerio from "cheerio";
import { normalizeJob } from "../plan.js";
import { fetchWithTimeout } from "../http.js";

/** The feed's dedicated <region> element is the authoritative region signal
 *  ("Anywhere in the World", "USA Only", "Europe Only"...). The description's
 *  first <p> is Headquarters/URL metadata, not location. */
function parsePostedAt(text) {
  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) return d.toISOString();
  const rel = /(\d+)\s*(d|h|w)\b/i.exec(text ?? "");
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const ms = unit === "h" ? 3_600_000 : unit === "d" ? 86_400_000 : 604_800_000;
    return new Date(Date.now() - n * ms).toISOString();
  }
  return null;
}

export async function fetchWWR(cfg) {
  const out = [];
  for (const category of cfg.sources.wwr ?? []) {
    let res;
    try {
      res = await fetchWithTimeout(`https://weworkremotely.com/categories/${category}.rss`, { headers: { "User-Agent": "job-scout/0.1" } });
    } catch (error) {
      console.error(`wwr/${category}: ${error.message}`);
      continue;
    }
    if (!res.ok) continue;
    const $ = cheerio.load(await res.text(), { xmlMode: true });
    $("item").each((_, el) => {
      const $el = $(el);
      const title = $el.find("title").text().trim();
      const link = $el.find("link").text().trim();
      const region = $el.find("region").text().trim();
      const desc = $el.find("description").text();
      const $d = cheerio.load(desc);
      const meta = $d("p").first().text();
      const regionFallback = /Location:\s*([^·\n<]+)/i.exec(meta)?.[1]?.trim() ?? "";
      const salary = /(\$\d[\d,.]*\s*[kK]?\s*[–-]\s*\$\d[\d,.]*\s*[kK]?)/.exec($d.text())?.[1] ?? null;
      const company = title.split(":")[0].trim();
      out.push(
        normalizeJob({
          source: "wwr",
          title: title.split(":").slice(1).join(":").trim() || title,
          company,
          url: link,
          postedAt: parsePostedAt($el.find("pubDate").text()),
          locationTags: region || regionFallback,
          salaryText: salary,
          // category is the feed section ("remote-programming-jobs") — its substring
          // "remote" defeated the region gate before; keep tags factual.
          tags: [company],
        }),
      );
    });
  }
  return out;
}
