/**
 * Portfolio project definitions synced from GitHub.
 * Run: npm run sync:github-projects
 */

/** @typedef {{ kind: 'github' | 'demo' | 'case_study' | 'other'; url: string; label?: string }} ProjectLinkConfig */

/** @typedef {{ slug: string; owner?: string; repo: string; title: string; description: string; featured: boolean; privateRepo?: boolean; stealth?: boolean; openTag?: boolean; links?: ProjectLinkConfig[]; gradient: string; tech: string[] }} PortfolioProject */

export const GITHUB_OWNER_PERSONAL = "your-username";
export const GITHUB_OWNER_YourCompany = "your-org";

export function projectGithubUrl(project) {
  const owner = project.owner ?? GITHUB_OWNER_PERSONAL;
  return `https://github.com/${owner}/${project.repo}`;
}

/** @type {PortfolioProject[]} */
export const portfolioProjects = [
  {
    slug: "sample-project-alpha",
    repo: "your-repo",
    title: "Sample Project Alpha",
    description:
      "Open-source sample project — replace with your own project story, links, and stack.",
    featured: true,
    openTag: true,
    links: [
      {
        kind: "demo",
        url: "https://your-demo.example.com/",
        label: "Open",
      },
    ],
    gradient: "from-emerald-950 via-emerald-600 to-teal-300",
    tech: ["TypeScript", "React", "Vite"],
  },
  {
    slug: "sample-project-beta",
    repo: "your-repo-two",
    title: "Sample Project Beta",
    description:
      "AI-powered sample tool — describe what it does and the outcome it delivered.",
    featured: true,
    gradient: "from-violet-950 via-violet-600 to-indigo-300",
    tech: ["Python", "FastAPI", "LLMs"],
  },
  {
    slug: "your-company-app",
    owner: GITHUB_OWNER_YourCompany,
    repo: "your-company-repo",
    title: "YourCompany App",
    description:
      "Private client/product project (NDA) — describe scope, scale, and your role without confidential details.",
    featured: true,
    privateRepo: true,
    gradient: "from-cyan-950 via-cyan-600 to-sky-300",
    tech: ["React", "TypeScript", "PostgreSQL"],
  },
  {
    slug: "stealth-startup",
    repo: "stealth-startup",
    title: "Stealth Startup",
    description:
      "Stealth startup (NDA): describe the systems you built, the scale you operated at, and the outcomes you can share publicly — without confidential details.",
    featured: true,
    privateRepo: true,
    stealth: true,
    gradient: "from-fuchsia-950 via-purple-600 to-indigo-300",
    tech: ["Docker", "Kubernetes", "Python", "React"],
  },
];

export function buildProjectsSeedSql(esc) {
  const values = portfolioProjects
    .map(
      (project, index) =>
        `  (${index + 1}, '${esc(project.title)}', '${esc(project.slug)}', '${esc(project.description)}', '${esc(project.gradient)}', ${project.featured ? 1 : 0}, ${project.privateRepo ? 1 : 0}, ${index})`,
    )
    .join(",\n");

  const linkRows = [];
  portfolioProjects.forEach((project, index) => {
    const projectId = index + 1;
    if (!project.stealth) {
      linkRows.push(
        `  (${projectId}, 'github', '${esc(projectGithubUrl(project))}', 0, NULL)`,
      );
    }

    for (const [sortOrder, link] of (project.links ?? []).entries()) {
      linkRows.push(
        `  (${projectId}, '${esc(link.kind)}', '${esc(link.url)}', ${sortOrder + 1}, ${link.label ? `'${esc(link.label)}'` : "NULL"})`,
      );
    }
  });

  const techRows = [];
  portfolioProjects.forEach((project, index) => {
    project.tech.forEach((label, sortOrder) => {
      techRows.push(`  (${index + 1}, '${esc(label)}', ${sortOrder})`);
    });
  });

  return `INSERT INTO project (id, title, slug, description, gradient, featured, private_repo, sort_order) VALUES
${values};

INSERT INTO project_link (project_id, kind, url, sort_order, label) VALUES
${linkRows.join(",\n")};

INSERT INTO project_tech (project_id, label, sort_order) VALUES
${techRows.join(",\n")};`;
}
