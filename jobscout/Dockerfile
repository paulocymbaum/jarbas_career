FROM node:22-slim

# Chromium dependencies for the UI-inspection module (Playwright)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
    libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 \
    libcairo2 libatspi2.0-0 ca-certificates fonts-liberation \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install chromium

COPY src ./src
COPY config.json ./

# Run as the unprivileged node user (uid 1000) — bind-mounted ./data must be
# writable by uid 1000 on the host.
USER node

ENV NODE_ENV=production TZ=America/Sao_Paulo
CMD ["node", "src/worker.js", "--loop", "--every=6h"]
