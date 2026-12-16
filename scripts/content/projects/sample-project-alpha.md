# Sample Project Alpha

**Replace this write-up with your own project story.**

Open-source sample project wired into the content pipeline as a template. Delete
both sample files in `scripts/content/projects/`, drop in your real project
write-ups (one markdown file per project, named after the project slug), and run
`npm run sync:github-projects && npm run build:content` to regenerate
`src/content/project-readmes.ts`.

## What to include

- **One-line promise** — what the project does, for whom, in plain words
- **Problem → approach** — the constraint you faced and the design you chose
- **Features** — 3–6 bullets naming concrete capabilities
- **Proof** — metrics, benchmarks, adoption, or artifacts people can check
- **Stack** — a short table per layer (frontend, backend, infra)

## Stack

| Layer | Tech |
|-------|------|
| Frontend | React, Vite, TypeScript, Tailwind |
| Backend | FastAPI, PostgreSQL |
| Infra | Docker, GitHub Actions |
