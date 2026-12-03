# syntax=docker/dockerfile:1

# ---------- Build stage: install everything, build the web app and the server ----------
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies first so this layer is cached until a package.json changes.
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci

COPY . .
RUN npm run build

# ---------- Runtime stage: only the server's production dependencies ----------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev --workspace @fairvoyage/server --include-workspace-root=false \
    && npm cache clean --force

COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY samples ./samples

# /data holds optional JSON snapshots (DATA_DIR). It must belong to the "node" user,
# so that a named volume mounted here starts out writable.
RUN mkdir -p /data && chown node:node /data

ENV PORT=8080
EXPOSE 8080
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-8080}/api/health" > /dev/null || exit 1

CMD ["node", "apps/server/dist/index.js"]
