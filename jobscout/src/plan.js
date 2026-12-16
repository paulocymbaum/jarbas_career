/** Shared helpers: text normalisation, salary parsing, freshness, scoring. */

export function normalizeJob({ source, title, company, url, postedAt, locationTags, salaryMin, salaryMax, salaryText, tags }) {
  let safeUrl = "";
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") safeUrl = u.toString();
  } catch {}
  return {
    id: `${source}:${safeUrl}`,
    source,
    title: (title ?? "").trim().slice(0, 200),
    company: (company ?? "").trim().slice(0, 120),
    url: safeUrl,
    postedAt: postedAt ?? null,
    locationTags: (locationTags ?? "").trim().slice(0, 200),
    salaryMin: salaryMin || null,
    salaryMax: salaryMax || null,
    salaryText: salaryText ?? null,
    tags: (tags ?? []).map((t) => String(t).toLowerCase().slice(0, 40)).slice(0, 25),
    score: 0,
    reasons: [],
    profileScores: {},
    relevant: false,
    applied: false,
    expiredAt: null,
    uiCrawled: false,
    uiDescription: null,
    uiScreenshot: null,
    seenAt: null,
  };
}

const SALARY_RE = /(?:\$|usd\s)\s?(\d[\d,]*)(\.\d+)?\s?(k)?\s?(?:[-–—to]{1,3}\s?(?:\$|usd\s)?\s?(\d[\d,]*)(\.\d+)?\s?(k)?)?\b/i;
const PERIOD_RE = /month|\/ ?mo\b|monthly|\/ ?hour|\/ ?hr\b|hourly|\/ ?h\b/;

export function parseSalaryUsd(text) {
  if (!text) return null;
  const t = String(text).replace(/,/g, "").toLowerCase();
  const m = SALARY_RE.exec(t);
  if (!m) return null;
  const period = PERIOD_RE.test(t) ? (/month|\/mo\b|monthly/.test(t) ? "month" : "hour") : "year";
  const num = (raw, k) => {
  // non-USD currency markers → no USD gate (avoid R$/CA$/A$/€ being parsed as USD)
  if (/R\$|CA\$|A\$|€|£/.test(text)) return null;

    if (!raw) return null;
    let v = parseFloat(raw);
    if (k) v *= 1000;
    if (period === "month") v *= 12;
    if (period === "hour") v *= 2080;
    return Math.round(v);
  };
  let min = num(m[1], m[3]);
  let max = num(m[4], m[6]);
  if (min != null && max != null && max < min) [min, max] = [max, min];
  if (min == null && max == null) return null;
  const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const label = period === "year" ? " /yr" : ` (${period} normalized)`;
  const text2 = min != null && max != null ? fmt(min) + "–" + fmt(max) : min != null ? fmt(min) : fmt(max);
  return { min, max, text: text2 + label };
}

const REGION_ALLOW = new Set();
const REGION_DENY = new Set();
const COUNTRY_RESTRICTIVE = new Set();

export function setRegions(allow, deny, countryRestrictive) {
  REGION_ALLOW.clear();
  REGION_DENY.clear();
  COUNTRY_RESTRICTIVE.clear();
  for (const r of allow ?? []) REGION_ALLOW.add(r.toLowerCase());
  for (const r of deny ?? []) REGION_DENY.add(r.toLowerCase());
  for (const r of countryRestrictive ?? []) COUNTRY_RESTRICTIVE.add(r.toLowerCase());
}

export function regionCheck(locationTags, tags) {
  const hay = `${locationTags} ${tags.join(" ")}`.toLowerCase();
  for (const d of REGION_DENY) if (hay.includes(d)) return { allowed: false, unknown: false };
  // Country restrictive: phrases match as substrings, but short ambiguous
  // tokens ("us", "uk", "usa") need word boundaries — otherwise "rust",
  // "customer success", "business" etc. are falsely treated as US-restricted.
  for (const c of COUNTRY_RESTRICTIVE) {
    if (/^(us|usa|uk)$/.test(c)) {
      if (new RegExp(`\\b${c}\\b`).test(hay)) return { allowed: false, unknown: false };
    } else if (hay.includes(c)) {
      return { allowed: false, unknown: false };
    }
  }
  for (const r of REGION_ALLOW) if (hay.includes(r)) return { allowed: true, unknown: false };
  if (hay.trim() === "") return { allowed: true, unknown: true };
  // Bare "remote" in the LOCATION (no country qualifier) passes — "Remote, Poland"
  // does not: a country next to "remote" means the role is remote WITHIN that
  // country. Evaluated on locationTags alone — source tags (free text) must not
  // defeat the pass. Country/allow checks above still run on the full haystack.
  const bareRe = /^\s*(100%\s*)?remote\b[\s,.\-()]*$|^\s*distributed\b[\s,.\-()]*$|^\s*work[\s-]*from[\s-]*home\b[\s,.\-()]*$/i;
  if (bareRe.test(String(locationTags ?? "").trim())) return { allowed: true, unknown: false };
  if (regionCheck.__warned !== true) {
    // one-time signal: location empty AND no allow/deny hit with non-empty tags
    regionCheck.__warned = true;
  }
  return { allowed: false, unknown: false };
}

export function regionAllowed(locationTags, tags) {
  return regionCheck(locationTags, tags).allowed;
}

export function isFresh(postedAt, freshnessDays) {
  if (!postedAt) return { fresh: false, ageDays: null };
  const t = new Date(postedAt).getTime();
  if (Number.isNaN(t)) return { fresh: false, ageDays: null };
  const ageDays = Math.floor((Date.now() - t) / 86_400_000);
  return { fresh: ageDays <= freshnessDays, ageDays };
}

export function scoreJob(job, cfg) {
  const reasons = [];
  let score = 0;
  const hay = `${job.title} ${job.tags.join(" ")} ${job.salaryText ?? ""}`.toLowerCase();

  const roleHits = cfg.roleKeywords.filter((k) => hay.includes(k));
  if (roleHits.length) {
    score += Math.min(40, roleHits.length * 12);
    reasons.push(`role keywords: ${roleHits.slice(0, 4).join(", ")}`);
  } else {
    reasons.push("no role keyword match");
  }

  const sal = parseSalaryUsd(job.salaryText ?? `${job.salaryMin ?? ""} ${job.salaryMax ?? ""}`);
  if (sal && (sal.min >= cfg.minSalary || sal.max >= cfg.minSalary)) {
    score += 25;
    reasons.push(`USD salary ${sal.text}`);
  } else if (job.salaryText && /compensat|negotiat|competitive/i.test(job.salaryText)) {
    score += 8;
    reasons.push("salary mentioned, undisclosed");
  } else {
    reasons.push("no USD salary found");
  }

  const region = regionCheck(job.locationTags, job.tags);
  if (region.unknown) {
    score += 8;
    reasons.push("region unknown (kept, flag it)");
  } else if (region.allowed) {
    score += 20;
    reasons.push("region: Brazil/LATAM-friendly");
  } else {
    score -= 60;
    reasons.push("region restricted");
  }

  const { fresh, ageDays } = isFresh(job.postedAt, cfg.freshnessDays);
  if (fresh) {
    score += 15;
    reasons.push(`posted ${ageDays}d ago`);
  } else {
    score -= 80;
    reasons.push(ageDays === null ? "posting date unknown" : `stale: ${ageDays}d old`);
  }

  if (!roleHits.length) score = Math.min(score, 20);
  return { score: Math.max(0, Math.min(100, score)), reasons };
}
