# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS builder
WORKDIR /app

# Build-Toolchain nur im Builder-Stage (falls better-sqlite3 auf ARM64/neuen Node-Builds nativ kompiliert)
RUN apt-get update \
	&& apt-get install -y --no-install-recommends python3 make g++ \
	&& rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runner
WORKDIR /app

LABEL org.opencontainers.image.title="DAV Crowd Grader" \
	org.opencontainers.image.description="Datensparsame WebApp für DAV-Sektionen zur gemeinschaftlichen UIAA-Routenbewertung" \
	org.opencontainers.image.source="https://github.com/ultraluminar/dav-crowd-grader" \
	org.opencontainers.image.licenses="MIT"

# sqlite3 CLI für konsistente Online-Backups (VACUUM INTO) & Healthcheck via Node
RUN apt-get update \
	&& apt-get install -y --no-install-recommends sqlite3 \
	&& rm -rf /var/lib/apt/lists/* \
	&& mkdir -p /data \
	&& chown -R node:node /data

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV BODY_SIZE_LIMIT=10M
ENV DATABASE_PATH=/data/crowd-grader.sqlite

COPY --from=builder --chown=node:node /app/build ./build
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/scripts ./scripts

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
	CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "build/index.js"]
