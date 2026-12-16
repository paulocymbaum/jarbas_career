# JobScout

Worker local em Docker que rastreia vagas remotas **novas (≤ 7 dias)**, remota a partir do Brasil, pagas em **USD** — com pipeline completo: coleta (API/RSS) → planejamento (scoring e filtros) → inspeção de UI com Chromium real → digest diário.

## Por que assim

- **APIs e RSS públicos primeiro** (RemoteOK, Remotive, We Work Remotely, Greenhouse/Lever boards): estável, sem bloqueio de bot.
- **UI real (Playwright/Chromium)** só para as vagas que passam do filtro: abre a página, fecha banners de cookies, extrai a descrição completa e salva um screenshot em `data/ui/`.
- **Planner sem LLM**: parse de salário em USD, filtro de região (worldwide/LATAM/Brazil), freshness ≤ 7 dias, keywords de role — com hard cap para vagas sem fit.

## Como rodar

```bash
# scan único, sem navegador (rápido)
node src/worker.js --no-ui

# scan único com inspeção de UI das top matches
node src/worker.js

# loop contínuo (a cada 6h) — modo worker
node src/worker.js --loop --every 6h
```

## Docker

```bash
docker build -t jobscout:0.1 .
# worker contínuo
DOCKER_HOST=unix:///var/run/docker.sock docker compose up -d
# one-off
DOCKER_HOST=unix:///var/run/docker.sock docker run --rm -v "$(pwd)/data:/app/data" jobscout:0.1 node src/worker.js
```

> No Docker Desktop, o socket costuma ser `unix:///home/<user>/.docker/desktop/docker.sock`;
> no daemon nativo, `unix:///var/run/docker.sock`.

## Saídas (em `data/`)

| Arquivo | O quê |
|---|---|
| `digest-latest.md` / `digest-YYYY-MM-DD.md` | Tabela rankeada por score + "por que esta vaga" |
| `digest-latest.json` | Top 20 em JSON (para automação) |
| `jobs.json` | Store completo com dedupe por URL |
| `ui/*.png` | Screenshot da página real da vaga |

## Configuração (`config.json`)

```bash
cp config.example.json config.json   # depois edite keys (serper/findwork), candidatos e slugs
```

`config.json` é gitignored — contém API keys e dados do candidato e nunca vai para o repo.

- `freshnessDays` (7), `minSalary` (40000 USD/ano), `maxItemsPerSource`
- `regions.allow`: worldwide, latam, americas, brazil, europe, gmt-3… (drop **remote/USA** de propósito: "Remote-Friendly, United States" não é hireável de SP)
- `roleKeywords`: ai engineer, llm, rag, agents, product engineer, full-stack…
- `sources.greenhouse` / `lever`: slugs de empresas (adicionar as que te interessam)
- `planner.minScore` (45) e `planner.uiCrawlMinScore` (45): quem entra no digest e quem ganha browser session

## Próximos passos possíveis

1. Digest por e-mail/Telegram (webhook no fim do `runOnce`).
2. Apply assistido: preencher formulário Greenhouse via Playwright (precisa de revisão humana antes de enviar).
3. Score com LLM opcional (se `OPENAI_API_KEY` existir no env, o planner reordena pela descrição extraída na UI).
