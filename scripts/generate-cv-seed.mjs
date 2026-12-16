/**
 * Generate db/seed.sql from Your Name's official CV (PDF export).
 * Source: Your Name_Your_Your-CV.pdf (issued 27/07/2026)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

import { buildCvSeedSql } from "./resumes/profile-scopes.mjs";
import { getResumePublicPath } from "./lib/resume-filename.mjs";

const esc = (s) => String(s).replace(/'/g, "''");

const profile = `INSERT INTO site_profile (
  id, name, title, pitch, about_paragraphs, photo_url, email, city, country,
  github_url, linkedin_url, footer_note
) VALUES (
  1,
  'Your Name',
  'Senior Software Engineer',
  'Senior Software Engineer building scalable products with LLMs, RAG, and AI-augmented engineering.',
  '["Your story will appear here. Summarize your role, seniority, and the kind of products you ship.","Replace this paragraph with your specialization: languages, frameworks, and the systems you build day to day.","Add a third paragraph with proof — measurable outcomes, systems owned, teams supported — written in your own voice.","Close with what you are open to and where you are based. Every paragraph here is sample data: edit scripts/generate-cv-seed.mjs, then regenerate the seed."]',
  '/images/your-slug.webp',
  'you@example.com',
  'Your City',
  'Brazil',
  'https://github.com/your-username',
  'https://www.linkedin.com/in/your-username/',
  'Built with React, shadcn/ui, and anime.js.'
);`;

const professionalProfiles = [
  {
    id: 1,
    title: "Senior Software Engineer",
    slug: "ai-engineer",
    summary: "LLM integrations, RAG, agentic AI, and production-ready AI workflows.",
    description:
      "Design and ship production AI systems — from RAG pipelines and LLM routing to evaluation harnesses and backend systems. Experienced integrating LangChain, GroqCloud, and LangSmith in products, with a focus on structured outputs, latency optimization, and reliable fallbacks.",
    accent: "from-violet-700 via-purple-500 to-fuchsia-400",
    resumeUrl: getResumePublicPath("ai-engineer"),
    stack: ["Python", "LangChain", "RAG", "Supabase"],
    skills: [
      "LLMOps",
      "Prompt Engineering",
      "AI Agents",
      "GroqCloud",
      "LangSmith",
      "GenAI",
      "Fine-Tuning Models",
      "Agentic RAG",
      "NLP",
      "Responsible AI",
    ],
  },
  {
    id: 2,
    title: "Fullstack Engineer",
    slug: "fullstack-engineer",
    summary: "End-to-end delivery across React, TypeScript, Flutter, and PostgreSQL.",
    description:
      "Build full-stack features from API integration to polished UIs — React and TypeScript on the web, Flutter/Dart on mobile. Focus on test automation, design systems, and CI/CD pipelines that help teams ship with confidence.",
    accent: "from-blue-600 via-blue-500 to-cyan-400",
    resumeUrl: getResumePublicPath("fullstack-engineer"),
    stack: ["TypeScript", "React", "Flutter", "PostgreSQL"],
    skills: [
      "Cursor",
      "CI/CD",
      "Test Automation",
      "Design System",
      "API Integration",
      "JavaScript",
      "Full-Stack Development",
      "DevOps",
      "Supabase",
      "REST/GraphQL APIs",
      "Unit & Integration Testing",
      "Web Development",
    ],
  },
  {
    id: 3,
    title: "Product Engineer",
    slug: "product-engineer",
    summary: "Founder-mode product engineer — product strategy, SaaS, and user experience design.",
    description:
      "Bridge product and engineering as a founder — defining roadmaps, measuring business metrics, and shipping user-facing features fast. Sample story: owned go-to-market, CRM analytics, and low-code delivery, turning user workflows into scalable SaaS experiences.",
    accent: "from-emerald-700 via-teal-500 to-lime-400",
    resumeUrl: getResumePublicPath("product-engineer"),
    stack: ["FlutterFlow", "Next.js", "TypeScript", "Analytics"],
    skills: [
      "Product Strategy",
      "EdTech",
      "SaaS",
      "CRM",
      "Go-to-Market",
      "Product Discovery",
      "Product Management",
      "User Research",
      "Gamification",
      "Business Metrics",
      "Learning Experience Design",
    ],
  },
];

function buildProfProfilesSql() {
  let sql =
    "INSERT INTO professional_profile (id, title, slug, summary, description, accent, resume_url, sort_order) VALUES\n";
  sql +=
    professionalProfiles
      .map(
        (p, i) =>
          `  (${p.id}, '${esc(p.title)}', '${esc(p.slug)}', '${esc(p.summary)}', '${esc(p.description)}', '${esc(p.accent)}', '${esc(p.resumeUrl)}', ${i})`,
      )
      .join(",\n") + ";\n\n";

  sql += "INSERT INTO professional_profile_chip (profile_id, label, kind, sort_order) VALUES\n";
  const chips = [];
  for (const profile of professionalProfiles) {
    profile.stack.forEach((label, i) =>
      chips.push(`  (${profile.id}, '${esc(label)}', 'stack', ${i})`),
    );
    profile.skills.forEach((label, i) =>
      chips.push(`  (${profile.id}, '${esc(label)}', 'skill', ${i})`),
    );
  }
  sql += chips.join(",\n") + ";\n\n";
  return sql;
}

const experiences = [
  {
    id: 1,
    role: "Senior Software Engineer",
    company: "YourCompany",
    start: "2024-01",
    end: null,
    loc: "Your City, Country",
    summary:
      "Sample role — AI-augmented product engineering: agent harnesses, test automation, and delivery dashboards. Replace with your real experience.",
    highlights: [
      "Shipped production features end to end — design, implementation, tests, and rollout",
      "Built and maintained the team's coding-agent harness, including eval gates and CI integration",
      "Cut recurring manual work with automation tooling and internal dashboards",
      "Documented playbooks that onboarded new engineers in days, not weeks",
    ],
    tech: ["TypeScript", "React", "Python", "CI/CD", "LLMs"],
  },
  {
    id: 2,
    role: "Full-Stack Engineer",
    company: "YourClient",
    start: "2022-06",
    end: "2023-12",
    loc: "Your City, Country",
    summary:
      "Sample consulting engagement — full-stack delivery on a client platform (web and mobile) with a focus on reliability and tests.",
    highlights: [
      "Delivered features across web, mobile, and API layers of the client platform",
      "Wrote API integration tests and validated contracts before every release",
      "Prototyped backend endpoints and data models on PostgreSQL",
    ],
    tech: ["React", "Flutter", "Dart", "Supabase", "PostgreSQL"],
  },
  {
    id: 3,
    role: "Co-founder & Lead Developer",
    company: "Your Startup",
    start: "2020-01",
    end: "2022-05",
    loc: "Your City, Country",
    summary:
      "Sample founder story — built and shipped a small SaaS product end to end, from MVP to handoff.",
    highlights: [
      "Built the MVP solo — frontend, backend, and deployment pipeline",
      "Integrated LLM providers with structured outputs, validation, and fallbacks",
      "Owned pricing, onboarding, and support while iterating on weekly metrics",
    ],
    tech: ["TypeScript", "Python", "PostgreSQL", "GitHub Actions", "Vercel"],
  },
  {
    id: 4,
    role: "Software Engineer Intern",
    company: "Your First Employer",
    start: "2019-06",
    end: "2019-12",
    loc: "Your City, Country",
    summary:
      "Sample early-career role — replace with how your story started.",
    highlights: [
      "Supported the team with testing, documentation, and small feature work",
      "Learned the codebase, the review culture, and the delivery cadence",
    ],
    tech: ["JavaScript", "Git", "Testing"],
  },
];


const education = [
  {
    id: 1,
    inst: "Your University",
    degree: "Bachelor of Science",
    field: "Your Field of Study",
    start: "2015-01",
    end: "2019-12",
    loc: "Your City, Country",
    summary: "Replace with your degree, field, and what you focused on.",
  },
  {
    id: 2,
    inst: "Online Course Platform",
    degree: "Specialization — Your Track",
    start: "2023-01",
    end: "2023-06",
    loc: "Online",
    summary: "Replace with courses and specializations that back your stack.",
  },
];


const certs = [
  {
    name: "Your Certification",
    issuer: "Certifying Body",
    issued: "2024-06",
    url: null,
  },
  {
    name: "Another Certification — Level 2",
    issuer: "Certifying Body",
    issued: "2023-10",
    expiry: "2026-10",
    url: null,
  },
];


const skillCategories = {
  "Technical Skills": [
    "Test Automation",
    "System Administration & Automation",
    "AI Agent",
    "LLM Agents",
    "Agentic AI Tools",
    "Agentic RAG",
    "AI Context Engineer",
    "AI Software Development",
    "AI Tooling",
    "AI Toolkit with Cursor",
    "AI-Assisted Development (Cursor / Codex / MCP)",
    "AI/LLM Engineering",
    "AI/LLM Integration",
    "Analytics",
    "API Development",
    "API Integration",
    "APIs",
    "REST/GraphQL APIs",
    "Flutter Applications",
    "Application Programming Interfaces (API)",
    "LLM Architecture (Generative AI)",
    "MCP Architecture",
    "Artificial Intelligence (AI)",
    "Atomic Design",
    "Automation",
    "Bash",
    "Architecture Best Practices",
    "UX/UI Best Practices",
    "Business Analysis",
    "C++",
    "Chatbot Development",
    "ChatGPT",
    "CI/CD",
    "Continuous Integration and Continuous Delivery (CI/CD)",
    "Cursor AI",
    "Data Analysis",
    "Data Engineering",
    "Data Extraction",
    "Data Management",
    "Database Vectorization",
    "Databases",
    "Debugging Code",
    "Mobile App Development with FlutterFlow",
    "Flutter Development",
    "Design System",
    "DevOps",
    "ETL",
    "Automation Tools (Jenkins, GitLab, Ansible, Terraform, GitHub, Harness)",
    "Fine-Tuning Models",
    "Firebase",
    "Flutter",
    "FlutterFlow",
    "Full-Stack Development",
    "Generative AI",
    "Generative AI Tools",
    "Git / GitHub / GitLab",
    "Harness Engineering",
    "Integrated AI",
    "REST API Integration",
    "Internet of Things (IoT)",
    "JavaScript",
    "Jira",
    "LangChain",
    "LLMOps",
    "Large Language Model Operations (LLMOps)",
    "Large Language Models (LLM)",
    "Advanced State Management",
    "Manus",
    "Market Research",
    "Transformer Models",
    "Natural Language Processing",
    "No-Code / Low-Code Development",
    "NoSQL",
    "NotebookLM",
    "Object-Oriented Programming (OOP)",
    "Performance",
    "PostgreSQL",
    "Programming",
    "Project Management",
    "Prompt Engineering",
    "Python",
    "QA Automation",
    "React",
    "Requirements Analysis",
    "Responsible AI",
    "Retrieval-Augmented Generation (RAG)",
    "Skill Development",
    "Software Development",
    "Software Troubleshooting",
    "SOLID Design Principles",
    "Statistics",
    "Supabase",
    "Testing",
    "Unit & Integration Testing",
    "Text Generation",
    "TypeScript",
    "User Interface Prototyping",
    "Web Applications",
    "Web Development",
    "Word Embeddings",
  ],
  "Soft Skills": [
    "Attention to Detail",
    "Autonomy",
    "Team Collaboration",
    "Communication",
    "Clear Communication",
    "Clear Communication with Product & Design Teams",
    "Cross-Functional Team Leadership",
    "Customer Success",
    "Customer Support",
    "Leadership",
    "Learning Management",
    "Mentoring",
    "Developer Mentoring",
    "Ownership",
    "Systems Thinking",
    "Mature Posture",
    "Proactivity",
    "Problem Solving",
    "Resilience",
    "Sense of Priority",
    "Stakeholder Relations",
    "Teamwork",
    "Business Vision",
    "Product Vision",
  ],
  Languages: [
    "Português — Native",
    "Inglês — Fluent",
    "Espanhol — Intermediate",
  ],
  Methodologies: [
    "Agile & Waterfall Methodologies",
    "Project Planning & Development",
    "Back-End Operations",
    "Brand Development",
    "Business Insights",
    "Business Logic",
    "Business Management",
    "Business Metrics",
    "Churn Management",
    "Clean Code",
    "Code Review",
    "Competitive Analysis",
    "CRM",
    "Design System",
    "Design Thinking",
    "Educational Technology",
    "Gamification",
    "Inbound Marketing",
    "Kanban",
    "Key Performance Indicators",
    "Lean UX",
    "Learning Experience Design",
    "Onboarding",
    "Product Discovery",
    "Product Launch",
    "Product Leadership",
    "Product Lifecycle Management",
    "Product Management",
    "Product Marketing",
    "Product Requirements",
    "Product Road Mapping",
    "Product Strategy",
    "Product-Led Growth",
    "Research Skills",
    "Responsible AI",
    "Retrieval-Augmented Generation (RAG)",
    "Scrum",
    "Scrum / Kanban",
    "Stakeholder Management",
    "User Experience (UX)",
    "User Research",
  ],
  "Business Domains": [
    "Learning Management System (LMS)",
    "Language Learning",
    "Automation",
    "Business Development",
    "Learning Path Development",
    "Learning Experience Design",
    "EdTech",
    "ERP",
    "People Management",
    "HRTech",
    "Marketing",
    "Product Development",
    "SaaS",
    "SaaS / PaaS",
  ],
};

function buildExperienceTechSql() {
  const techRows = [];
  for (const e of experiences) {
    e.tech.forEach((t, i) => techRows.push(`  (${e.id}, '${esc(t)}', ${i})`));
  }
  return `INSERT INTO experience_tech (experience_id, label, sort_order) VALUES\n${techRows.join(",\n")};\n`;
}

function buildExperienceSql() {
  let sql = "INSERT INTO experience (id, role, company, start_date, end_date, location, summary, sort_order) VALUES\n";
  sql +=
    experiences
      .map(
        (e, i) =>
          `  (${e.id}, '${esc(e.role)}', '${esc(e.company)}', '${e.start}', ${e.end ? `'${e.end}'` : "NULL"}, '${esc(e.loc)}', '${esc(e.summary)}', ${i})`,
      )
      .join(",\n") + ";\n\n";

  sql += "INSERT INTO experience_highlight (experience_id, body, sort_order) VALUES\n";
  const hlRows = [];
  for (const e of experiences) {
    e.highlights.forEach((h, i) => hlRows.push(`  (${e.id}, '${esc(h)}', ${i})`));
  }
  sql += hlRows.join(",\n") + ";\n\n";

  sql += buildExperienceTechSql() + "\n";
  return sql;
}

function buildEducationSql() {
  let sql =
    "INSERT INTO education (id, institution, degree, field, start_date, end_date, location, summary, sort_order) VALUES\n";
  sql +=
    education
      .map(
        (e, i) =>
          `  (${e.id}, '${esc(e.inst)}', '${esc(e.degree)}', '${esc(e.field)}', '${e.start}', '${e.end}', '${esc(e.loc)}', '${esc(e.summary)}', ${i})`,
      )
      .join(",\n") + ";\n\n";
  return sql;
}

function buildCertSql() {
  let sql =
    "INSERT INTO certification (id, name, issuer, issued_date, expiry_date, verify_url, sort_order) VALUES\n";
  sql +=
    certs
      .map(
        (c, i) =>
          `  (${i + 1}, '${esc(c.name)}', '${esc(c.issuer)}', '${c.issued}', ${c.expiry ? `'${c.expiry}'` : "NULL"}, ${c.url ? `'${c.url}'` : "NULL"}, ${i})`,
      )
      .join(",\n") + ";\n\n";
  return sql;
}

function buildSkillsSql() {
  const catNames = Object.keys(skillCategories);
  let sql = "INSERT INTO skill_category (id, name, sort_order) VALUES\n";
  sql += catNames.map((n, i) => `  (${i + 1}, '${esc(n)}', ${i})`).join(",\n") + ";\n\n";
  sql += "INSERT INTO skill_item (category_id, label, sort_order) VALUES\n";
  const rows = [];
  catNames.forEach((cat, ci) => {
    skillCategories[cat].forEach((label, si) => {
      rows.push(`  (${ci + 1}, '${esc(label)}', ${si})`);
    });
  });
  sql += rows.join(",\n") + ";\n";
  return sql;
}

function replaceInsertBlock(seed, tableName, sql) {
  const re = new RegExp(`INSERT INTO ${tableName}[\\s\\S]*?;\\n`);
  if (!re.test(seed)) {
    throw new Error(`INSERT INTO ${tableName} not found in seed.sql`);
  }
  return seed.replace(re, sql.trimEnd() + "\n");
}

function replaceCvSection(seed, cvSql) {
  const startToken = "INSERT INTO professional_profile_cv ";
  const start = seed.indexOf(startToken);
  if (start < 0) {
    throw new Error("professional_profile_cv insert not found in seed.sql");
  }
  const articleToken = "INSERT INTO article ";
  const article = seed.indexOf(articleToken);
  if (article < 0) {
    throw new Error("article insert not found in seed.sql");
  }
  return seed.slice(0, start) + cvSql.trim() + "\n\n" + seed.slice(article);
}

const skillCount = Object.values(skillCategories).reduce((n, items) => n + items.length, 0);
const outputPath = path.join(root, "db", "seed.sql");
let seed = fs.readFileSync(outputPath, "utf8");
seed = replaceInsertBlock(seed, "experience_tech", buildExperienceTechSql());
seed = replaceCvSection(seed, buildCvSeedSql(esc));
fs.writeFileSync(outputPath, seed, "utf8");
console.info(`Updated CV variants and experience_tech in ${outputPath}`);
console.info(
  `Experience: ${experiences.length}, Education: ${education.length}, Certifications: ${certs.length}, Skills: ${skillCount}`,
);
