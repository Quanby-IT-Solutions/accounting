# ========================================
# Base Stage
# ========================================
FROM node:22-alpine AS base
RUN apk update
RUN apk add --no-cache libc6-compat
RUN npm install -g pnpm@10.27.0
WORKDIR /app

# ========================================
# Prepare Stage - Prune workspace
# ========================================
FROM base AS prepare
RUN npm install -g turbo
COPY . .
# Generate pruned workspace with pruned lockfile for target workspace
RUN turbo prune @repo/web --docker

# ========================================
# Builder Stage
# ========================================
FROM base AS builder

# Build-time arguments for Next.js public environment variables
# These get inlined into the JavaScript bundle during build
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_API_VERSION
ARG WEB_BUILD_MAX_OLD_SPACE_SIZE=4096

# Set as environment variables for the build process
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_API_VERSION=$NEXT_PUBLIC_API_VERSION
# The production compiler exceeds a 1.5 GiB heap. Keep this configurable
# and confined to the build stage; it does not change the runtime heap.
ENV NODE_OPTIONS=--max-old-space-size=${WEB_BUILD_MAX_OLD_SPACE_SIZE}
ENV NEXT_DISABLE_WEBPACK_CACHE=1
ENV NEXT_TELEMETRY_DISABLED=1

# First install the dependencies (as they change less often)
COPY --from=prepare /app/out/json/ .
COPY --from=prepare /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=prepare /app/.pnpmfile.cjs ./.pnpmfile.cjs
RUN pnpm install --frozen-lockfile
# Build workspace dependencies first, then the web app
COPY --from=prepare /app/out/full/ .
COPY --from=prepare /app/scripts/check-client-bundle.mjs ./scripts/check-client-bundle.mjs
RUN pnpm --filter @repo/web... build
RUN node scripts/check-client-bundle.mjs apps/web/.next

# ========================================
# Runner Stage - Minimal production image
# ========================================
FROM base AS runner
# Don't run production as root for security reasons
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs
USER nextjs

ENV PORT=3001
ENV HOSTNAME=0.0.0.0

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/app/building-your-application/deploying#minimal-usage
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public

EXPOSE 3001
CMD node apps/web/server.js
