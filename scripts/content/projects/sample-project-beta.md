# Sample Project Beta

**Second sample slot — swap for a real project.**

A shorter write-up still works: the pipeline only requires the `#` title and a
paragraph. Everything else is optional structure for your own voice.

## Notes

- Project slugs come from `scripts/projects.config.mjs` (`portfolioProjects`)
- The README sync (`npm run sync:github-projects`) pulls each configured repo's
  README as a fallback; hand-written files in this folder win
- `src/lib/projects.ts` filters placeholder readmes and sorts featured first

## Stack

| Layer | Tech |
|-------|------|
| Frontend | React, TypeScript |
| Backend | Python, LLM APIs |
