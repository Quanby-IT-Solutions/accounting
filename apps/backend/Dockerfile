# ========================================
# Base Stage
# ========================================
FROM node:22-alpine3.23 AS base
RUN apk update
RUN apk add --no-cache libc6-compat wget
RUN npm install -g pnpm@10.27.0
WORKDIR /app

# ========================================
# Prepare Stage - Prune workspace
# ========================================
FROM base AS prepare
RUN npm install -g turbo
COPY . .
# Generate pruned workspace with pruned lockfile for target workspace
RUN turbo prune @repo/backend --docker

# ========================================
# Builder Stage
# ========================================
FROM base AS builder
# First install dependencies (as they change less often)
COPY --from=prepare /app/out/json/ .
COPY --from=prepare /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=prepare /app/.pnpmfile.cjs ./.pnpmfile.cjs
RUN pnpm install --frozen-lockfile
# Build all workspace packages first, then backend (skip lint/typecheck in Docker)
COPY --from=prepare /app/out/full/ .
ENV TURBO_FORCE_BUILD=1
RUN pnpm run build

# ========================================
# Runner Stage - Minimal production image
# ========================================
FROM base AS runner
RUN apk add --no-cache chromium font-liberation postgresql17-client
ENV STORAGE_BACKUP_PG_DUMP=/usr/libexec/postgresql17/pg_dump
ENV STORAGE_BACKUP_PG_RESTORE=/usr/libexec/postgresql17/pg_restore
ENV INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium-browser
# Don't run production as root for security reasons
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nodejs
RUN mkdir -p /data/files && chown nodejs:nodejs /data/files && chmod 700 /data/files
USER nodejs

# Copy built application
COPY --from=builder --chown=nodejs:nodejs /app/apps/backend/dist ./apps/backend/dist
COPY --from=prepare --chown=nodejs:nodejs /app/out/full/apps/backend/start-production.mjs ./apps/backend/start-production.mjs
# Copy package files needed for runtime
COPY --from=prepare --chown=nodejs:nodejs /app/out/json/apps/backend/package.json ./apps/backend/package.json
# Copy production dependencies (needed for runtime)
COPY --from=builder --chown=nodejs:nodejs /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
# Copy packages with their compiled dist folders
COPY --from=builder --chown=nodejs:nodejs /app/packages ./packages
# Runtime database setup commands resolve the workspace TypeScript config.
COPY --from=builder --chown=nodejs:nodejs /app/tooling ./tooling

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/v1/health || exit 1
CMD ["node", "apps/backend/start-production.mjs"]
