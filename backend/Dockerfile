FROM node:24-bookworm-slim
ENV PUPPETEER_SKIP_DOWNLOAD=true CHROME=/usr/bin/chromium BIND=0.0.0.0
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates chromium fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma prisma
COPY src src
COPY tsconfig.json .
RUN npx prisma generate && npm run build && npm prune --omit=dev
USER node
CMD ["node","dist/main.js"]
