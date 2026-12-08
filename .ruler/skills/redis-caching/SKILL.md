---
name: redis-caching
description: Optional Redis in this monorepo — the shared ioredis connection, the Better Auth rate-limit counters (RED-1) and the API throttler counters (RED-2), all failing open to in-process memory. Use when working on rate limiting, the throttler, Redis connection settings or the Redis health entry. Triggers on redis, ioredis, REDIS_URL, throttle, rate limit, counters, degradation gate.
frameworks:
  - ioredis
  - nestjs
languages:
  - typescript
category: caching
updated: 2026-12-09
---

# Redis (optional)

Ported from the template's `redis-caching` skill and rewritten for accounting (AGT-2). The operator guide is `docs/onpremise.md`, "Optional Redis for several backend replicas".

## Default = today

`REDIS_URL` unset (the default): no `RedisModule`, no client, no connection attempt. Every counter stays in the backend process exactly as before RED-1. A single backend (the Compose default) never needs Redis. No Redis service is added to the compose files (PRD D10).

## What uses it

Redis holds **counters only**. Both consumers fail **open** to in-process memory:

| Consumer | File | Used when |
|---|---|---|
| Better Auth sign-in rate limits | `packages/auth/src/rate-limit-storage.ts`, `apps/backend/src/common/redis/auth-rate-limit.storage.ts`, `config/auth-rate-limit-hook.ts` | `REDIS_URL` set |
| API throttler (API-4) | `common/redis/resilient-throttler.storage.ts` wrapping `@nest-lab/throttler-storage-redis` | `THROTTLE_ENABLED=true` and `REDIS_URL` set |
| Health entry | `common/redis/redis-health.ts`, `modules/v1/health/health.service.ts` | `REDIS_URL` set and full health body |

> Accounting: there is **no RBAC permission cache** (PRD D6, page grants only), so nothing here is fail-closed and nothing in Redis decides access. Do not add an access cache to Redis.

## Rules (risky flow F4)

- **Redis never fails or holds a request.** Every counter call goes through `DegradationGate` (`common/redis/degradation-gate.ts`): bounded at `REDIS_COUNTER_TIMEOUT_MS` (250 ms); on a timeout or error the request is counted in memory and Redis is skipped for 30 s. The loss is logged at most once a minute, the recovery once.
- The client (`common/redis/redis.provider.ts`) uses `enableOfflineQueue: false`, `maxRetriesPerRequest: 1`, a command timeout, and bounded reconnect backoff. It **must** keep its `error` listener, or ioredis exits the process.
- Health waits at most 500 ms for Redis (`REDIS_HEALTH_TIMEOUT_MS`). A Redis outage never changes the overall `status`, which follows the database only. `HEALTH_DETAILS=minimal` omits the entry.
- Keys are prefixed with `REDIS_KEY_PREFIX` (default `qeinvoicing`), for example `qeinvoicing:auth-rate-limit:<address>|<path>`, and expire with their window. Never `FLUSHDB`; the Redis may be shared.
- Inject the client with `@Inject(REDIS_CLIENT)` only inside code registered when `REDIS_URL` is set. Don't make Redis required.
- No business data, sessions, invoices, PDFs or tokens in Redis (P14).

## Environment

| Key | Default | Notes |
|---|---|---|
| `REDIS_URL` | unset | Needed only with several backend replicas, so limits are shared. |
| `REDIS_KEY_PREFIX` | `qeinvoicing` | Isolates environments sharing one Redis. |

## Verification

```bash
pnpm --filter @repo/backend exec jest src/common/redis src/modules/v1/health
pnpm --filter @repo/auth build && pnpm --filter @repo/auth test
```

Tests stub Redis; never point them at a shared Redis.

## See also

`security-hardening` (API-4 throttler, `AUTH_CLIENT_ADDRESS_MODE`), `error-handling-logging` (health endpoint).
