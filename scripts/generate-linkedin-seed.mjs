import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const esc = (s) => String(s).replace(/'/g, "''");

const profile = `INSERT INTO site_profile (
  id, name, title, pitch, about_paragraphs, email, city, country,
  github_url, linkedin_url, footer_note
) VALUES (
  1,
  'Your Name',
  'Senior Software Engineer',
  'I craft AI-powered products that turn complex ideas into scalable, user-friendly experiences.',
  '["Your story will appear here. Summarize your role, seniority, and the kind of products you ship.","Replace this paragraph with your specialization: languages, frameworks, and the systems you build day to day.","Close with proof — measurable outcomes and what you are open to. Every paragraph here is sample data: edit scripts/generate-linkedin-seed.mjs, then regenerate the seed."]',
  'you@example.com',
  'Your City',
  'Brazil',
  'https://github.com/your-username',
  'https://www.linkedin.com/in/your-username/',
  'Built with React, shadcn/ui, and anime.js.'
);`;

const profProfiles = `INSERT INTO professional_profile (id, title, slug, summary, accent, resume_url, sort_order) VALUES
  (1, 'Senior Software Engineer', 'ai-engineer', 'LLM integrations, RAG pipelines, AI agents, and production-ready AI workflows.', 'from-violet-700 via-purple-500 to-fuchsia-400', '/resumes/ai-engineer.pdf', 0),
  (2, 'Senior Frontend Engineer', 'senior-frontend-engineer', 'Scalable React/TypeScript frontends with AI-augmented engineering practices.', 'from-blue-600 via-blue-500 to-cyan-400', '/resumes/senior-frontend-engineer.pdf', 1),
  (3, 'Product Engineer', 'product-engineer', 'Founder-mode engineer — ship fast, measure impact, and align product with business outcomes.', 'from-emerald-700 via-teal-500 to-lime-400', '/resumes/product-engineer.pdf', 2);

INSERT INTO professional_profile_chip (profile_id, label, kind, sort_order) VALUES
  (1, 'Python', 'stack', 0), (1, 'LangChain', 'stack', 1), (1, 'GroqCloud', 'stack', 2), (1, 'Supabase', 'stack', 3),
  (1, 'RAG', 'skill', 0), (1, 'LLMOps', 'skill', 1), (1, 'Prompt Engineering', 'skill', 2), (1, 'AI Agents', 'skill', 3), (1, 'LangSmith', 'skill', 4),
  (2, 'TypeScript', 'stack', 0), (2, 'React', 'stack', 1), (2, 'Flutter', 'stack', 2), (2, 'PostgreSQL', 'stack', 3),
  (2, 'Cursor', 'skill', 0), (2, 'CI/CD', 'skill', 1), (2, 'Testing', 'skill', 2), (2, 'System Design', 'skill', 3), (2, 'API Integration', 'skill', 4),
  (3, 'FlutterFlow', 'stack', 0), (3, 'Next.js', 'stack', 1), (3, 'TypeScript', 'stack', 2), (3, 'Analytics', 'stack', 3),
  (3, 'Product Strategy', 'skill', 0), (3, 'EdTech', 'skill', 1), (3, 'SaaS', 'skill', 2), (3, 'CRM & Metrics', 'skill', 3), (3, 'Go-to-Market', 'skill', 4);`;

const experiences = [
  {
    id: 1,
    role: "Senior Software Engineer",
    company: "YourCompany",
    start: "2024-01",
    end: null,
    loc: "Your City, BR",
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
    loc: "Your City, BR",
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
    loc: "Your City, BR",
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
    loc: "Your City, BR",
    summary:
      "Sample early-career role — replace with how your story started.",
    highlights: [
      "Supported the team with testing, documentation, and small feature work",
      "Learned the codebase, the review culture, and the delivery cadence",
    ],
    tech: ["JavaScript", "Git", "Testing"],
  },
];


let expSql = "INSERT INTO experience (id, role, company, start_date, end_date, location, summary, sort_order) VALUES\n";
expSql +=
  experiences
    .map(
      (e, i) =>
        `  (${e.id}, '${esc(e.role)}', '${esc(e.company)}', '${e.start}', ${e.end ? `'${e.end}'` : "NULL"}, '${esc(e.loc)}', '${esc(e.summary)}', ${i})`,
    )
    .join(",\n") + ";\n\n";

let hlSql = "INSERT INTO experience_highlight (experience_id, body, sort_order) VALUES\n";
const hlRows = [];
for (const e of experiences) {
  e.highlights.forEach((h, i) => hlRows.push(`  (${e.id}, '${esc(h)}', ${i})`));
}
hlSql += hlRows.join(",\n") + ";\n\n";

let techSql = "INSERT INTO experience_tech (experience_id, label, sort_order) VALUES\n";
const techRows = [];
for (const e of experiences) {
  e.tech.forEach((t, i) => techRows.push(`  (${e.id}, '${esc(t)}', ${i})`));
}
techSql += techRows.join(",\n") + ";\n\n";

const education = [
  {
    id: 1,
    inst: "Your University",
    degree: "Bachelor of Science",
    start: "2015-01",
    end: "2019-12",
    loc: "Your City, BR",
    summary: "Replace with your degree and what you focused on.",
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


let eduSql = "INSERT INTO education (id, institution, degree, start_date, end_date, location, summary, sort_order) VALUES\n";
eduSql +=
  education
    .map(
      (e, i) =>
        `  (${e.id}, '${esc(e.inst)}', '${esc(e.degree)}', '${e.start}', '${e.end}', '${esc(e.loc)}', '${esc(e.summary)}', ${i})`,
    )
    .join(",\n") + ";\n\n";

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


let certSql =
  "INSERT INTO certification (id, name, issuer, issued_date, expiry_date, verify_url, sort_order) VALUES\n";
certSql +=
  certs
    .map(
      (c, i) =>
        `  (${i + 1}, '${esc(c.name)}', '${esc(c.issuer)}', '${c.issued}', ${c.expiry ? `'${c.expiry}'` : "NULL"}, ${c.url ? `'${c.url}'` : "NULL"}, ${i})`,
    )
    .join(",\n") + ";\n\n";

const projects = `INSERT INTO project (id, title, slug, description, gradient, featured, sort_order) VALUES
  (1, 'Sample Project Alpha', 'sample-project-alpha', 'Open-source sample project — replace with your own project story, links, and stack.', 'from-emerald-900 via-emerald-600 to-teal-300', 1, 0),
  (2, 'Sample Project Beta', 'sample-project-beta', 'AI-powered sample tool — describe what it does and the outcome it delivered.', 'from-violet-900 via-purple-600 to-fuchsia-400', 1, 1),
  (3, 'YourCompany App', 'your-company-app', 'Private client/product project (NDA) — describe scope, scale, and your role without confidential details.', 'from-cyan-900 via-cyan-600 to-sky-300', 0, 2);

INSERT INTO project_link (project_id, kind, url, sort_order) VALUES
  (1, 'github', 'https://github.com/your-username/your-repo', 0),
  (2, 'github', 'https://github.com/your-username/your-repo-two', 0),
  (3, 'github', 'https://github.com/your-org/your-company-repo', 0);

INSERT INTO project_tech (project_id, label, sort_order) VALUES
  (1, 'TypeScript', 0), (1, 'React', 1), (1, 'Vite', 2),
  (2, 'Python', 0), (2, 'FastAPI', 1), (2, 'LLMs', 2),
  (3, 'React', 0), (3, 'TypeScript', 1);`;

const linkedinDump = fs.readFileSync(
  path.join(root, "db", "linkedin-profile.txt"),
  "utf8",
);
const skillsLine = linkedinDump.split("## Skills\n\n")[1]?.split("\n\n## Languages")[0] ?? "";
const skillItems = skillsLine.split("•").map((s) => s.trim()).filter(Boolean);

const titleCase = (s) =>
  s
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

const catRules = [
  [
    "AI & Machine Learning",
    /^(ai |artificial|langchain|llm|rag|nlp|genai|prompt|fine-tuning|inference|multimodal|chatbot|embedding|machine learning|responsible ai|retrieval|language model|contextual|generative ai|leveraging ai|integrating ai|scalable ai|robust ai|ai-|google ai|routing$|crew|langflow|word embedding)/i,
  ],
  ["Programming Languages", /^(typescript|javascript|python|dart|c\+\+|bash|sql$|oop)/i],
  [
    "Frontend & Mobile",
    /^(react|flutter|flutterflow|front-end|frontend|web development|webapp|user interface|user experience|user-centered|user research|mobile)/i,
  ],
  [
    "Backend, Data & Databases",
    /^(back-end|backend|postgresql|supabase|nosql|database|data |etl|api |apis|edge |datatables|csv|dashboard|charts)/i,
  ],
  [
    "DevOps, CI/CD & Tools",
    /^(git|github|ci\/cd|devops|vercel|postman|devtools|test automation|deployment|pipeline|jira|gnu make|cursor$|copilot|debugging)/i,
  ],
  [
    "Product, Business & Strategy",
    /^(product |business |market |sales |pricing|saas|startup|start-up|entrepreneur|co-founder|founding|fundraising|crm|inbound|brand |stakeholder|product-led|competitive|customer |churn|retention|metrics|kpi|projections|financial|payment|b2b|people tech|hr erp|accounts|key accounts|strategy |marketing$|project management)/i,
  ],
  [
    "Education & Pedagogy",
    /^(education|edtech|teaching|teacher|tutor|lesson|learning |student|pedagog|esl|english |gamification|physics|educational|college tutoring|private tutoring|skill training|franchise|adaptive learning|personalization|skill development)/i,
  ],
  [
    "Engineering & Robotics",
    /^(electronic|mechanical|robot|automation control|pid|vex|sensor|calibration|illumination|network switches|civil engineering|prototype|technical sales|engineering documentation|laboratory|applied mathematics|measurement|electronics|waterfall project)/i,
  ],
  [
    "Quality, Testing & Process",
    /^(quality |test |assurance|regression|agile|scrum|lean |software delivery|software reliability|software troubleshooting|best practices|standards|process improvement|requirements|feasibility|software development$|app development|end-to-end|validation$|integration test)/i,
  ],
  [
    "Leadership & Soft Skills",
    /^(leadership|teamwork|collaboration|communication|meeting facilitation|people management|cross-functional|recruitment|onboarding|offboarding|interviewing|storytelling|creativity|problem solving|decision-making|results-|international experience|management experience|management skills|leading team|team productivity|facilitator|coordination meeting)/i,
  ],
];

const skip = new Set([
  "across",
  "acting",
  "clean",
  "click",
  "com",
  "core",
  "dos",
  "environment",
  "flow",
  "forte",
  "gap",
  "grade",
  "guiding",
  "implementation",
  "inform",
  "launch",
  "led",
  "leading",
  "leads",
  "leveling",
  "meio",
  "models",
  "processing",
  "production",
  "progress",
  "publish",
  "reports",
  "service",
  "sheets",
  "stack",
  "support",
  "tests",
  "to design/project",
  "track",
  "designing",
  "designs",
  "developer",
  "development",
  "processes",
  "framework",
  "frameworks",
  "code",
  "coding",
  "engineer",
  "engineering",
  "managing",
  "planning",
  "optimization",
  "optimizing",
  "overseeing",
  "reinforcement",
  "reliability",
  "reporting",
  "research",
  "strategy",
  "technology",
  "testing",
  "validation",
  "visualization",
  "workflow",
  "documentation",
  "documenting",
  "design",
  "delivery",
  "deployment",
  "facilitating",
  "integration",
  "migration",
  "modeling",
  "metrics",
  "analysis",
  "analytical",
  "automation",
  "customization",
  "encouraging",
  "explaining",
  "facilitator",
  "feedback",
  "internal process",
  "pain points",
  "process",
  "productivity",
  "support students",
  "tailoring",
  "management",
  "coordination",
  "discovery",
  "logistics",
  "operations management",
  "platform management",
  "systems management",
  "specification",
  "prototyping",
  "prototype delivery",
  "prototypes",
  "content creation",
  "construction",
  "banking",
  "hospitality",
  "human resources",
  "acquire gim suite",
]);

const normalize = (s) => {
  const n = s.trim().toLowerCase();
  const aliases = {
    "artificial intelligence (ai)": "Artificial Intelligence",
    "ai (artificial intelligence)": "Artificial Intelligence",
    "retrieval-augmented generation (rag)": "Retrieval-Augmented Generation (RAG)",
    "retrieval-augmented generation": "Retrieval-Augmented Generation (RAG)",
    "large language models (llm)": "Large Language Models (LLM)",
    "large language models": "Large Language Models (LLM)",
    "large language model operations (llmops)": "LLMOps",
    "natural language processing (nlp)": "NLP",
    "continuous integration and continuous delivery (ci/cd)": "CI/CD",
    "ci/cd pipeline": "CI/CD Pipelines",
    "customer relationship management (crm)": "CRM",
    "application programming interfaces (api)": "APIs",
    "object-oriented programming (oop)": "OOP",
    "user experience (ux)": "User Experience (UX)",
    "extract, transform, load (etl)": "ETL",
    "internet of things (iot)": "IoT",
    "no-code/low-code development": "No-Code / Low-Code",
    "no-code/low-code": "No-Code / Low-Code",
    "dart, flutter": "Dart & Flutter",
    "supabase / postgresql": "Supabase / PostgreSQL",
    "react.js": "React.js",
    reactjs: "React",
    "ai-agent": "AI Agents",
    "ai agent": "AI Agents",
    genai: "GenAI",
    llm: "LLM",
    rag: "RAG",
    copilot: "GitHub Copilot",
    "problem-solving": "Problem Solving",
    "problem solving": "Problem Solving",
    typescript: "TypeScript",
    javascript: "JavaScript",
    langchain: "LangChain",
    postgresql: "PostgreSQL",
    nosql: "NoSQL",
    devops: "DevOps",
    edtech: "EdTech",
    "ci/cd": "CI/CD",
  };
  if (aliases[n]) return aliases[n];
  return titleCase(n).replace(/\bAi\b/g, "AI").replace(/\bCi\/Cd\b/g, "CI/CD");
};

const grouped = Object.fromEntries([
  ...catRules.map(([name]) => [name, []]),
  ["Spoken Languages", []],
  ["Other Technical & Professional", []],
]);
const seen = new Set();

for (const rawSkill of skillItems) {
  const item = normalize(rawSkill);
  if (!item || skip.has(item.toLowerCase()) || seen.has(item.toLowerCase())) continue;
  seen.add(item.toLowerCase());
  let placed = false;
  for (const [cat, re] of catRules) {
    if (re.test(item)) {
      grouped[cat].push(item);
      placed = true;
      break;
    }
  }
  if (!placed) grouped["Other Technical & Professional"].push(item);
}

["Português (Native)", "Inglês (Native / Bilingual)", "Espanhol (Limited Working Proficiency)"].forEach(
  (s) => grouped["Spoken Languages"].push(s),
);

let skillsSql = "INSERT INTO skill_category (id, name, sort_order) VALUES\n";
const catNames = Object.keys(grouped);
skillsSql += catNames.map((n, i) => `  (${i + 1}, '${esc(n)}', ${i})`).join(",\n") + ";\n\n";
skillsSql += "INSERT INTO skill_item (category_id, label, sort_order) VALUES\n";
const skillRows = [];
catNames.forEach((cat, ci) => {
  [...new Set(grouped[cat])].sort().forEach((label, si) => {
    skillRows.push(`  (${ci + 1}, '${esc(label)}', ${si})`);
  });
});
skillsSql += skillRows.join(",\n") + ";\n";

const out = `-- Seed data from LinkedIn profile (your-username)
-- Regenerate: node scripts/generate-linkedin-seed.mjs

${profile}

${profProfiles}

${expSql}${hlSql}${techSql}${eduSql}${certSql}${projects}

${skillsSql}`;

const outputPath = path.join(root, "db", "seed.sql");
fs.writeFileSync(outputPath, out, "utf8");
console.info(`Wrote ${outputPath}`);
console.info(`Experience: ${experiences.length}, Certifications: ${certs.length}, Skills: ${skillRows.length}`);
