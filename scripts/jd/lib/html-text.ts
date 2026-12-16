// Fetches a job posting URL (or reduces an .html file) to plain posting text.

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 jarbas_career-jd-extractor";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  bull: "•",
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

export function htmlToText(html: string): string {
  // Aggregator pages append OTHER postings (company profiles, similar jobs) to
  // the listing page — everything after these markers is not part of the JD.
  const scoped = html
    .replace(/View company Jobs posted:[\s\S]*$/i, " ")
    .replace(/id="similar-jobs"[\s\S]*$/i, " ")
    .replace(/Similar jobs? (in|near|to)[^<]{0,60}:[\s\S]*$/i, " ")
    .replace(/NOT YOUR TECH STACK\?[\s\S]*$/i, " ");

  const withoutChrome = scoped
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head|nav|header|footer|aside)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(withoutChrome);

  const lines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter((line) => line.length > 0);

  // Text-level scope: aggregator pages keep OTHER postings after these markers
  // (the raw HTML wraps them in tags, so the cut only works here).
  const endMarkers = [/^View company Jobs posted:/i, /^Similar jobs?/i, /^NOT YOUR TECH STACK/i];
  const endIdx = lines.findIndex((line) => endMarkers.some((m) => m.test(line)));
  const scopedLines = endIdx === -1 ? lines : lines.slice(0, endIdx);

  return scopedLines.join("\n");
}

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export async function fetchJobPostingText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
    redirect: "follow",
  });

  if (!response.ok) {
    throw new Error(`Fetch failed with ${response.status} ${response.statusText}: ${url}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (/application\/pdf/i.test(contentType)) {
    throw new Error(
      "The URL returns a PDF. Save the posting text to a .txt file and run `extract` on it instead.",
    );
  }

  return htmlToText(await response.text());
}
