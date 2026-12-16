import fs from "node:fs";
import path from "node:path";
import { getProjectRoot } from "./paths.js";
import type { JdJson } from "./types.js";

export type ApplicationField = {
  id: string;
  label: string;
  value: string;
  multiline?: boolean;
  maxLength?: number;
  source: string;
};

export type FieldsJson = {
  generatedAt: string;
  application: string;
  profile: string;
  profileTitle: string;
  jd: { role?: string; company?: string; keywords: string[] };
  fields: ApplicationField[];
};

const root = getProjectRoot();

/** Third-party posting text is untrusted: strip markdown/control characters and cap length. */
function sanitizeInterpolation(value: string, maxLen = 120): string {
  return String(value ?? "")
    .replace(/[`|<>[\]{}]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .slice(0, maxLen);
}

async function loadGeneratedContent() {
  try {
    return await import(path.join(root, "src/content/recruitment.js"));
  } catch {
    throw new Error(
      "Generated recruitment content not found — run `npm run build:content` before building fields.",
    );
  }
}

async function loadSiteContent() {
  try {
    return await import(path.join(root, "src/content/site.js"));
  } catch {
    throw new Error(
      "Generated site content not found — run `npm run build:content` before building fields.",
    );
  }
}

function jdTopKeywords(jd: JdJson, n = 8): string[] {
  return (jd.keywords ?? [])
    .slice(0, n)
    .map((k) => (typeof k === "string" ? k : (k as any).term ?? ""))
    .filter(Boolean) as string[];
}

function fillCover(template: string, jd: JdJson): string {
  const kw = sanitizeInterpolation(jdTopKeywords(jd, 2).join(" + "));
  return template
    .replace(/\[Company Name\]/g, sanitizeInterpolation(jd.company ?? "[Company Name]"))
    .replace(/\[Role title\]/g, sanitizeInterpolation(jd.role ?? "[Role title]"))
    .replace(/\[Hiring manager name\]/g, "[Hiring manager name — fill per company]")
    .replace(/\[one requirement from the posting\]/g, kw || "[one requirement from the posting]");
}

export async function buildFields(dir: string, profileSlug: string): Promise<FieldsJson> {
  const jd: JdJson = JSON.parse(fs.readFileSync(path.join(dir, "jd.json"), "utf-8")) as JdJson;
  const generated: any = await loadGeneratedContent();
  const siteModule: any = await loadSiteContent();
  const site: any = siteModule.siteContent;
  const pack = generated.recruitmentContent.packs.find((p: any) => p.slug === profileSlug);
  if (!pack) throw new Error(`Profile "${profileSlug}" not found`);

  const links = site.links ?? {};
  const name = (site.name ?? "Your Name") as string;
  const [firstName = "Your", ...lastRest] = name.split(" ");
  const lastName = lastRest.join(" ") || "Name";

  const linkedinField = (sectionId: string, fieldId: string) =>
    pack.linkedin.find((s: any) => s.id === sectionId)?.fields.find((f: any) => f.id === fieldId)?.value ?? "";

  const headline = linkedinField("linkedin-headline", "headline") || pack.title;
  const summary = linkedinField("linkedin-about", "about");
  const coverSection = pack.cover?.[0];
  const coverLetter = fillCover(coverSection?.fields?.[0]?.value ?? "", jd).replace(/\[Your name\]/g, name);

  const profileInfo = site.professionalProfiles.find((p: any) => p.slug === pack.slug);
  const skills = ((profileInfo?.skills ?? []) as string[]).slice(0, 14);
  const jdSkills = jdTopKeywords(jd, 10);
  const jdEcho = jdSkills.filter((k) => skills.some((s: string) => s.toLowerCase().includes(String(k).toLowerCase())));

  const experienceBlocks = pack.linkedin
    .filter((s: any) => s.id.startsWith("linkedin-experience-"))
    .map((s: any) => {
      const g = (id: string) => s.fields.find((f: any) => f.id === id)?.value ?? "";
      return `${g("title")} — ${g("company")} (${g("dates")})\n${g("description")}`;
    });

  const fields: ApplicationField[] = [
    { id: "first_name", label: "First name", value: firstName, source: "site" },
    { id: "last_name", label: "Last name", value: lastName, source: "site" },
    { id: "email", label: "Email", value: site.email ?? "", source: "site" },
    { id: "phone", label: "Phone", value: site.phone ?? "", source: "site" },
    { id: "location", label: "Location", value: `${site.city}, ${site.country} (UTC−3)`, source: "site" },
    { id: "website", label: "Portfolio / website", value: site.links?.website ?? "", source: "site" },
    { id: "linkedin", label: "LinkedIn", value: links.linkedin ?? "", source: "site" },
    { id: "github", label: "GitHub", value: links.github ?? "", source: "site" },
    { id: "resume", label: "Resume (upload this file)", value: path.join(root, "public", pack.resumeUrl.replace(/^\//, "")), source: "cv-pdf" },
    { id: "headline", label: "Headline", value: headline, source: "linkedin-headline" },
    { id: "summary", label: "Summary / About", value: summary, multiline: true, maxLength: 2600, source: "linkedin-about" },
    { id: "skills", label: "Skills (top, comma-separated)", value: skills.join(", "), source: "site-professional-profile" },
    { id: "skills_jd_echo", label: "JD keywords already covered", value: jdEcho.join(", "), source: "jd" },
    {
      id: "experience_most_recent",
      label: "Most recent experience (title · company · dates · summary)",
      value: experienceBlocks[0] ?? "",
      multiline: true,
      source: "linkedin-experience",
    },
    {
      id: "experience_all",
      label: "All experience entries (one block per role)",
      value: experienceBlocks.join("\n\n"),
      multiline: true,
      source: "linkedin-experience",
    },
    { id: "salary_expectation", label: "Salary expectation (USD/year)", value: "[fill per role — define your own floor; never fill automatically]", source: "manual" },
    { id: "cover_letter", label: "Cover letter (adapted to this JD)", value: coverLetter, multiline: true, source: "cover-model-1" },
  ];

  const json: FieldsJson = {
    generatedAt: new Date().toISOString(),
    application: path.basename(dir),
    profile: pack.slug,
    profileTitle: pack.title,
    jd: { role: jd.role, company: jd.company, keywords: jdTopKeywords(jd, 12) },
    fields,
  };
  fs.writeFileSync(path.join(dir, "fields.json"), JSON.stringify(json, null, 2) + "\n");

  const md = [
    `# Application fields — ${sanitizeInterpolation(jd.role ?? "[role]")} @ ${sanitizeInterpolation(jd.company ?? "[company]")}`,
    ``,
    `_Profile: **${pack.title}** · generated from the recruitment toolkit · ${fields.length} fields · agent fills one by one_`,
    ``,
    ...fields.map((f) => {
      const limit = f.maxLength ? ` *(max ${f.maxLength})*` : "";
      if (f.multiline) {
        return `## ${f.label}${limit} — \`${f.id}\`\n\n${f.value}\n`;
      }
      return `## ${f.label}${limit} — \`${f.id}\`\n\`${f.value.slice(0, 240)}${f.value.length > 240 ? "…" : ""}\`\n`;
    }),
  ].join("\n");
  fs.writeFileSync(path.join(dir, "fields.md"), md + "\n");

  return json;
}
