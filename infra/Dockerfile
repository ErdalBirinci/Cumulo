# syntax=docker/dockerfile:1.7
# Multi-stage build for Cumulo. Targets: `web` (Next.js) and `worker` (BullMQ).
# Prisma needs OpenSSL, so we use the Debian slim image instead of Alpine.

FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
RUN npm ci

FROM deps AS builder
COPY . .
RUN npx prisma generate
RUN npm run build --workspace cumulo-web

# --- web runtime -----------------------------------------------------------
FROM base AS web
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/apps/web ./apps/web
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/prisma ./prisma
EXPOSE 3000
USER node
CMD ["npm", "run", "start", "--workspace", "cumulo-web"]

# --- worker runtime --------------------------------------------------------
FROM base AS worker
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/apps/worker ./apps/worker
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/prisma ./prisma
USER node
CMD ["npm", "run", "start", "--workspace", "cumulo-worker"]
