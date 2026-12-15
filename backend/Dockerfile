# syntax=docker/dockerfile:1
#
# Backend COSO II — Dockerfile multi-stage.
#
# Targets:
#   dev     (default / último stage)  → docker-compose.yml. tsx watch + entrypoint.sh
#                                        (wait DB → prisma generate → migrate deploy → seed opcional).
#   migrate                            → one-off `prisma migrate deploy` (docker-compose.prod.yml).
#   prod                               → runtime slim: `node dist/index.js`, sin fuentes TS ni devDeps,
#                                        USER node.
#
#   docker build --target prod -t coso2-backend:prod backend/
#
# pnpm fijado (= "packageManager" de package.json). 10.34.x: lockfile v9 sin reescribirlo y lee allowBuilds
# en pnpm-workspace.yaml). Cambiar ambos a la vez.
ARG NODE_IMAGE=node:22-alpine
ARG PNPM_VERSION=10.34.9

# ── base: node + pnpm (corepack) + pg_dump ──────────────────────────────────
FROM ${NODE_IMAGE} AS base
ARG PNPM_VERSION
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# postgresql-client provee pg_dump (requerido por backup job). gzip viene en alpine.
RUN apk add --no-cache postgresql17-client \
    && corepack enable \
    && corepack prepare pnpm@${PNPM_VERSION} --activate

# ── deps: todas las dependencias (incl. dev) ────────────────────────────────
FROM base AS deps
# pnpm-workspace.yaml/.npmrc traen la allowlist de build scripts (bcrypt, esbuild, prisma)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile --ignore-scripts \
    && pnpm rebuild bcrypt esbuild

# ── build: prisma generate + tsc → dist/ ────────────────────────────────────
FROM deps AS build
COPY . .
# prisma.config.ts exige DATABASE_URL aunque `generate` no conecta: URL ficticia solo para build.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm exec prisma generate \
    && pnpm build \
    && test -f dist/index.js

# ── migrate: one-off `prisma migrate deploy` (usa prisma CLI de devDeps) ────
FROM build AS migrate
ENV NODE_ENV=production
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# ── prod-deps: solo dependencias de producción ──────────────────────────────
FROM deps AS prod-deps
RUN pnpm prune --prod --ignore-scripts

# ── prod: runtime slim ──────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS prod
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000
RUN apk add --no-cache postgresql17-client \
    # Directorios escribibles por el usuario no-root:
    #  /app/backups (backup job, cwd/backups) · /app/uploads + /uploads (UPLOADS_DIR resuelve a /uploads
    #  desde dist/config) · /app/reports-archive (report-archive.ts)
    && mkdir -p /app/backups /app/uploads /uploads /app/reports-archive \
    && chown -R node:node /app/backups /app/uploads /uploads /app/reports-archive
COPY --chown=node:node package.json ./
COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/dist ./dist
COPY --chown=node:node --from=build /app/assets ./assets
# Migraciones/schema solo como referencia (las aplica el target `migrate`).
COPY --chown=node:node --from=build /app/prisma/schema.prisma /app/prisma/schema.prisma
COPY --chown=node:node --from=build /app/prisma/migrations /app/prisma/migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost:3000/api/v1/health || exit 1
CMD ["node", "dist/index.js"]

# ── dev: hot reload (docker-compose.yml) — DEBE quedar último (target por defecto) ──
FROM deps AS dev
COPY . .
RUN sed -i 's/\r$//' entrypoint.sh && chmod +x entrypoint.sh \
    && mkdir -p /app/backups
EXPOSE 3000
CMD ["sh", "entrypoint.sh"]
