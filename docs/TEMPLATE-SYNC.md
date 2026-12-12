# Template sync ledger: turbo-template → Quanby E-Invoicing

Records which template changes `electronic-invoicing` has taken. Baseline (the commit accounting was copied from): `453b7fa4` (12 Feb 2026). Current template head: `94c9e2c` (7 Dec 2026). Seeded on 7 Dec 2026 from the full template diff `453b7fa4..94c9e2c`: **753 files, 0 unassigned**. Decision IDs (D5 to D26) are in `docs/PRD.md`; tickets are in `docs/TICKETS.md`.

## Status values
`candidate` → `port` / `adapt` / `skip` → `in_progress` → `ported` → `verified` (or `reopened`). Each ticket PR updates its own rows only.

## Opt-in settings
Every default keeps today's behaviour. Operators choose per deployment.

| Key | App | Default (= today) | Recommended when hardening | Ticket |
|---|---|---|---|---|
| `AUTH_SECRET_ENFORCE` | auth, backend | `false`: missing, placeholder or short secret only **warns** | `true` (fails on missing or placeholder) | AUTH-1 |
| `CORS_ORIGINS`, `BETTER_AUTH_TRUSTED_ORIGINS` (existing) | backend, auth | unchanged; malformed entries are only **warned** about | fix the warned entries | AUTH-5 |
| `AUTH_CLIENT_ADDRESS_MODE` | backend, auth | `legacy` (today's `extractRequestIp`) | `trusted` | AUTH-2 |
| `FORWARD_CLIENT_ADDRESS` | web | `false` | `true` (with `trusted`) | AUTH-2 |
| `TRUSTED_PROXY_CIDRS` (existing) | backend | unchanged | gateway and web container addresses | AUTH-2 |
| `AUTH_BODY_LIMIT_BYTES` | backend | unset (no extra cap) | `102400` | AUTH-3 |
| `LOG_FORMAT` | backend | `nest` (today's logger and output) | `json` | OBS-1, AUTH-4 |
| `LOG_LEVEL` | backend | `info` (applies only when `LOG_FORMAT=json`) | `info` | OBS-1 |
| `SECURITY_HEADERS_PROFILE` | backend | `current` (today's four headers, set where they are today) | `strict` | API-1 |
| `ENABLE_HSTS` | backend | `false` (applies only to `strict`) | `true` on HTTPS-only deployments | API-1 |
| `ENABLE_API_DOCS` | backend | `true` (today: docs always on) | `false` in production | API-2 |
| `HEALTH_DETAILS` | backend | `full` (today's body) | `minimal` in production | API-2 |
| `CLIENT_ERROR_JSON` | backend | `false` (today's body-parser error output) | `true` | API-3 |
| `THROTTLE_ENABLED` | backend | `false` | `true` | API-4 |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | backend | `60000` / `600` (used only when enabled) | same | API-4 |
| `THROTTLE_STRICT_TTL` / `THROTTLE_STRICT_LIMIT` | backend | `60000` / `10` (used only when enabled) | same | API-4 |
| `NEXT_PUBLIC_SHOW_ERROR_REFERENCE` | web | `false` | `true` after product sign-off | OBS-2 |
| `REDIS_URL` | backend, auth | unset (in-memory) | set only with several backend replicas | RED-1 |
| `REDIS_KEY_PREFIX` | backend, auth | `qeinvoicing` | same | RED-1 |
| `SENTRY_ENABLED`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_TRACES_SAMPLE_RATE` | backend | `false`, unset, `NODE_ENV`, `0` | per deployment (D3) | OBS-3 |
| `NEXT_PUBLIC_SENTRY_ENABLED`, `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | web (build time) | `false`, unset, `NODE_ENV`, `0` | per deployment (D3) | OBS-3 |
| `OTEL_ENABLED`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` | backend | `false`, unset, `qeinvoicing-backend` | per deployment | OBS-4 |
| `POSTHOG_ENABLED`, `POSTHOG_TOKEN`, `POSTHOG_HOST`, `POSTHOG_FEATURE_FLAGS_SECRET_KEY` | backend | `false`, unset, unset, unset | per deployment (D3) | OBS-5 |
| `NEXT_PUBLIC_POSTHOG_ENABLED`, `NEXT_PUBLIC_POSTHOG_TOKEN`, `NEXT_PUBLIC_POSTHOG_HOST` | web (build time) | `false`, unset, unset | per deployment (D3) | OBS-5 |
| `SEED_PROTECTED_DATABASES` | db | `invoicing` (comma list) | add any other shared or production names | E2E-1 |
| `SEED_ALLOW_PROTECTED_DATABASE` | db | unset; must equal the exact database name to override (logged) | never in routine work | E2E-1 |
| `E2E_BASE_URL`, `E2E_BACKEND_URL`, `E2E_NO_WEBSERVER` | e2e-web | `http://localhost:3001`, `http://localhost:3000`, unset. There is no database URL key: the harness owns its database, and credentials come from the demo seed's temp credentials file. | n/a | E2E-2 |
| `API_BASE_URL` (Flutter `--dart-define`) | mobile | none; release builds require `https://` | n/a | MOB-1 |
| `SENTRY_DSN`, `POSTHOG_TOKEN`, `POSTHOG_HOST` (Flutter `--dart-define`) | mobile | unset, which means off | per deployment (D3) | MOB-4 |

## Taking the next template update
1. `git fetch` the template and diff it from the head recorded above: `git diff --name-status <head>..<new-head>`.
2. Add one row per changed file below, with status `candidate`.
3. Assign each row to an existing ticket, a new ticket, or a PRD skip decision. Never merge the template history.
4. Port through tickets that follow the zero-impact rule (`docs/PRD.md`), then update the head above.
5. Before bumping a dependency the template has bumped, read its tracked-upgrade notes (template `docs/UPGRADES.md`). For example, the Drizzle beta.20 migrations-table alter is DEP-3's zero-diff proof. Coverage floors from the template's `docs/QA-SETUP-CHANGES.md` are minimums: CI-6 sets accounting's own floors at the measured value and never lowers them.
6. Keep each port to one concern per PR, so it can be reverted on its own. Record the PR's default-mode diff (SYNC-2) in its description.

## Quarantined tests
These tests already failed on `electronic-invoicing@4d83d028`, before any port. The CI `Unit tests` job (CI-1) skips them through `.github/ci-quarantine.txt`, so a red run means something new broke. Fix a test, then delete its line. CI-6 doesn't make `Unit tests` required until this list is empty or signed off.

| Test | Reason |
|---|---|
| 8 files in `scripts/__tests__` (listed in `.github/ci-quarantine.txt`) | 14 source-reading assertions no longer match the current code |
| 16 backend Jest suites (listed in `.github/ci-quarantine.txt`) | The actor lookup calls `createDBClient()` without a mock, so these suites query a real database |
| `invoice-credit-contract.test.mjs` (not quarantined) | Fails only when `scripts/__tests__` runs in parallel, so the job runs those tests serially |

**Known gap (E2E-1):** package-level `pnpm --filter @repo/db push`, `fresh` and `drop` are not guarded, so that production paths and documented operations behave exactly as before (zero-impact rule). Only the four root commands are guarded.

**Backend e2e specs that fail before this package (E2E-6).** These are unchanged and run in the non-blocking `Backend e2e` job against the harness database. Each fix is a separate ticket:

| Spec | Error |
|---|---|
| `apps/backend/test/health.e2e-spec.ts` | Test suite fails to load: `@thallesp/nestjs-better-auth` ships ESM (`dist/index.mjs`) that Jest's CommonJS transform can't `require` (needs `transformIgnorePatterns` or native require(esm)) |
| `apps/backend/test/payments.e2e-spec.ts` (2 tests) | `Nest can't resolve dependencies of the PaymentsService (?, DocumentArchiveService)`: the testing module lacks `CanonicalPostingService` |
| `apps/backend/test/sales-invoice-official-receipt.e2e-spec.ts` (3 tests) | `Nest can't resolve dependencies of the SalesInvoiceOfficialReceiptService`: the testing module lacks `CanonicalPostingService` |

**Found by E2E-3: OFF-1.** The offline worker never saves a workspace page: its asset regex cuts route-group chunk paths at `)`, so `/_next/static/chunks/app/(site` returns 404 and preparation answers `{ ok: false }`. The E2E-3 checks that need a saved page are `test.fixme` with OFF-1 (`docs/TICKETS.md`, "Follow-up tickets"). The worker is unchanged in this package.

Integration specs that need a real database (`*.integration.spec.ts`, `packages/db/test/*.integration.ts`) are already skipped by their own guards. They run only in the E2E-2 stack.

## DEP-3 deferred (Drizzle stays on beta.9)

Status: **deferred, not upgraded** (decided 8 Dec 2026 at the project owner's request; risky flow F8). Accounting stays on `drizzle-orm`/`drizzle-kit` `1.0.0-beta.9-e89174b`. The upgrade was tried against a throwaway database built with beta.9 (e2e harness, never the shared database) and then reverted. Nothing from it is committed.

Decisions:

1. **The safety test is not changed.** `drizzle-managed-tables.test.mjs` is an existing accounting-team test, and the repo rule is "change your code, not the test". The upgrade waits until the test's owner updates its lookup (below) in their own change.
2. **`drizzle-kit migrate` never runs against the shared database**, on any version. Beta.20's first migrate alters `drizzle.__drizzle_migrations`, a schema write. The guarded root `pnpm db:migrate` already refuses protected databases (E2E-1).
3. **The acceptance criterion is old-vs-new equality**, not "generate produces no migration", which neither version can meet (item 3 below).
4. **Why defer rather than upgrade:** the ORM runs production queries against the shared, live database. Identical schema SQL proves the schema side only; runtime query behaviour across eleven beta releases is unproven, and a pre-release ORM bump brings no feature accounting needs.

What held:

| Check | Result |
|---|---|
| `drizzle-kit export` of `schema.ts`, beta.9 vs beta.20 | identical, 2,680 lines of SQL |
| `drizzle-kit push --explain` against the same beta.9-built database | identical plan, 54 statements on both versions |
| Build and typecheck of db, auth, contracts, backend on beta.20 | pass |
| `scripts/ci-unit-tests.sh` | backend 181 suites and 1,369 script tests pass |

Why it stops:

1. **An existing safety test fails unmodified.** `packages/db/test/drizzle-managed-tables.test.mjs` looks up Drizzle Kit's own table-filter function by scanning `pull-utils-*.js` for a top-level `prepareEntityFilter`. Beta.20 exports it as `pull_utils_exports.prepareEntityFilter`, so all three tests fail with "Installed Drizzle Kit table-filter implementation was not found". The filter itself still works: a scratch copy of the test with only that lookup adjusted passes all three checks (mirror tables and the six legacy invoice tables stay out of push). Fixing it means changing an existing test, which needs the team's approval.
2. **The first `drizzle-kit migrate` on beta.20 alters `drizzle.__drizzle_migrations`** (adds `name` and `applied_at`, template `docs/UPGRADES.md`). On the shared database that is a schema write. `push` and the production paths (`bootstrap-onprem`, `apply-custom-migrations`) don't take that path, but the guarded root `pnpm db:migrate` does.
3. **Neither baseline is empty, even on beta.9.** `generate` asks about enum renames and `push --explain` plans 54 drops, because the migration snapshots and the database carry objects that the custom migrations own and `schema.ts` doesn't declare. So the ticket's "generate produces no new migration" can't be met on either version; the meaningful proof is old-vs-new equality, as above.

To reopen: the test's owner accepts `helper.pull_utils_exports?.prepareEntityFilter` in that lookup; then bump both packages together, repeat the checks above (export and push-plan equality against a beta.9-built throwaway database, unit tests), and add the backend e2e suite, the web e2e suite and the default-mode diff. Never run `migrate` against the shared database.

## Default-mode diff record
| Ticket(s) | Merge base → head | Result | Explanation |
|---|---|---|---|
| SYNC-1, CI-1, E2E-1, E2E-2 (with SYNC-2 tooling) | `4d83d028` → `596b1f81` + SYNC-2 | 1 line: client chunk `5507` → `6475` | Same code; only webpack's numeric module and chunk IDs and the module order differ (checked by comparing the two chunks with numbers stripped; 50 chunks on each side). Cause: adding `@playwright/test` (E2E-2) re-keyed `next`'s peer set in the lockfile, so `better-auth` resolves `next` through a different store path, and webpack derives IDs from module paths. No behaviour change. Responses, startup log, routes and bundle check are identical. |
| DEP-1 | `e3f6787c` → DEP-1 | 1 line: client chunk `6475` → `5756` | The Better Auth client chunk changed because the library changed (class D, expected). Responses are identical, including the sign-in `set-cookie` names and attributes and the `get-session` shape. The web e2e suite passes. `auth:generate` output has every column in `schema.ts` (users, sessions, accounts, verifications, two_factors), so no schema change. Soak on staging for 2 working days before production. |
| AUTH-1, API-1 | `046d7757` → API-1 | **empty** | With `SECURITY_HEADERS_PROFILE=strict` on the head: CSP `default-src 'none'; frame-ancestors 'self'` and CORP `same-site` on every backend endpoint; the docs page gets its own CSP (nonce + pinned Scalar bundle); one startup line `Strict security-header profile enabled`. The signed-in invoice list through the web proxy shows CORP only, because the proxy doesn't forward the API CSP and Next.js owns page CSP. |
| OBS-1 | `5d9a1d44` → OBS-1 | **empty** | With `LOG_FORMAT=json` on the head: `X-Request-Id` on every response; Nest's startup lines move to pino JSON. Checked in the real run's log: 220 request lines, exactly one per request ID, each with `requestId`, `method`, `route`, `status` and `durationMs`; `set-cookie` and cookies `[redacted]`; no password or session token anywhere. **Known risk:** the unreferenced root `Dockerfile` copies a fixed list of `package.json` files and doesn't include `packages/observability`, so its build is likely to fail. The production images use `turbo prune` and include it. Dockerfiles are off-limits (PRD), so this is for the team to decide. |
| AUTH-5, AUTH-2 | `072a1840` → AUTH-2 | **empty** | Default mode unchanged, including the web build; `web-api-proxy.test.mjs` passes unmodified. Trusted mode was checked on a full stack (`AUTH_CLIENT_ADDRESS_MODE=trusted`, `TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128`, `FORWARD_CLIENT_ADDRESS=true`). Through the web proxy, the forged `X-Forwarded-For: 1.2.3.4, 198.51.100.7` recorded `198.51.100.7`. A forged `x-auth-client-address: 9.9.9.9` was ignored. Client A's 11th failed sign-in got 429 while client B got 401. |
| AUTH-3 | `8e78749e` → AUTH-3 | **empty** | With `AUTH_BODY_LIMIT_BYTES=1024` on the head: one startup line `Auth request body cap: 1024 bytes`; every response is identical, including sign-in and malformed JSON. A first version handed JSON to Better Auth as a string, and the flag-on diff caught that malformed JSON changed shape; JSON now goes through `express.json` with the auth limit. The web e2e suite passed with `AUTH_BODY_LIMIT_BYTES=102400`. |
| AUTH-4 | `5e1eba0e` → AUTH-4 | **empty** | With `LOG_FORMAT=json` on the head, responses differ only by `X-Request-Id` (OBS-1). Better Auth's own log lines become JSON (`"context":"BetterAuth"`) with `requestId`, error name and code, and SQL params `[redacted]`. The web e2e suite passes in JSON mode, so sign-in works through the wrapped adapter. |
| API-2 | `489550b0` → API-2 | **empty** | With `ENABLE_API_DOCS=false` and `HEALTH_DETAILS=minimal` on the head: `/api/v1/docs`, `/api/v1/spec.json`, `/api/v1/auth/open-api` and `/api/v1/auth/reference` return 404 (also checked with curl). Health keeps status 200 and drops `uptime`, `version`, `environment` and `moduleSchema`, keeping `checks.database.status`. The contract marks those three fields optional; `full` output and the spec's field list are unchanged. This run exposed a truncation bug in `diff.mjs` (fixed in its own commit). |
| API-3 | `974b4057` → API-3 | **empty** | With `CLIENT_ERROR_JSON=true` on the head: only `malformed json` (400) and `oversized json` (413) change body shape, from today's `{ success, error, timestamp }` to `{ statusCode, code, message }`; same statuses and headers. |
| OBS-2 | `0778820d` → OBS-2 | **empty** | JSON-mode check through the web proxy: inbound `X-Request-Id: browser-trace-0001` (sign-in) and `browser-trace-0002` (invoice list) were reused and echoed to the browser; an invalid `bad id!` was replaced with a UUID. The toast reference line is behind `NEXT_PUBLIC_SHOW_ERROR_REFERENCE` (build time) and is off by default. |
| API-4 | `88bc53d2` → API-4 | **empty** | Full-stack check with `THROTTLE_ENABLED=true`, trusted addresses and limits lowered to 5 (default) and 3 (strict): the 6th authenticated call from one client got 429 with `Retry-After: 60`; another client got 200; the 4th buyer-link call got 429; 12 rapid health calls were never throttled. |
| DEP-2 (overrides) | `50ea9fd9` → DEP-2 overrides | **empty** | `pnpm audit --prod` went from 1 critical and 8 high to 0 and 0; 11 moderates remain (7 in Next 16.4.1, then minimatch, terser and glob 7.2.3). Only body-parser 2.3.0→2.4.0, cross-spawn 7.0.6→7.1.2, dompurify 3.4.17→3.5.1, engine.io 6.6.11→6.6.13, multer 2.4.0→2.5.0 and ws 8.21.3→8.23.1 changed version. Unit tests and the web e2e suite pass. Image builds not run locally (CI `DIFF_IMAGES=1`). |
| DEP-2 (Next.js) | `4da3df24` → Next 16.4.5 | 84 lines, all client chunks | Responses, startup log, routes and check-client-bundle are identical. All 42 client chunk names change (42 removed, 42 added, same count), because Next's framework code changed (class D, expected). Only `next`, `@next/env` and `@next/swc-*` move 16.4.1 → 16.4.5. `pnpm audit --prod` moderates drop from 11 to 4 (minimatch, terser, glob 7.2.3). Web build, typecheck, web unit tests and the e2e suite (including offline-worker specs) pass. PDF preview: manual check still to do (needs an issued invoice; E2E-5). |
| RED-1 | `8b78d8de` → RED-1 | **empty** | No Redis module, client or startup line without `REDIS_URL`. Live check with `REDIS_URL` on two backend replicas sharing one Redis 7: failed sign-ins alternating between replicas got 401 ten times and 429 on the 11th; the key was `qeinvoicing:auth-rate-limit:127.0.0.1\|/sign-in/email` with a 60 s TTL. With Redis frozen (`docker pause`): the first sign-in took 308 ms (250 ms timeout plus password check), the next three about 50 ms (cool-down, counted in memory), one warning was logged, and health answered 200 in 4 ms. |
| RED-2 | `95661b16` → RED-2 | 4 lines, all in the OpenAPI document | The health contract gains an optional `checks.redis` entry, so `/api/v1/spec.json` describes it (`status`, `message`, `required`, `type`). The health response itself is unchanged: without `REDIS_URL` no Redis client exists, so the entry is never sent. Live check with `THROTTLE_ENABLED=true`, trusted addresses, limits lowered to 5 (default) and 3 (strict), and two replicas sharing one Redis: an authenticated client alternating replicas got 200 five times and 429 on the sixth; buyer links 404 three times and 429 on the fourth. Throttle keys were `qeinvoicing:{<hash>:default}:hits`. With Redis frozen (`docker pause`): requests still got 200 then 429 (counted in memory), p95 latency was 9 ms against 11 ms with Redis up, one warning was logged, and health answered `ok` in 254 ms with `checks.redis.status: "down"`. |
| OBS-4 | `e4d4922f` → OBS-4 | 84 lines: every client chunk renamed | Same code. Adding `@opentelemetry/api` to the backend made pnpm link it as the optional peer of `next`, `better-auth`, `drizzle-orm` and oRPC, which re-keyed their store paths, and webpack derives module IDs from paths. Checked by building both commits' web apps with the harness env: total client JS 3,138,869 vs 3,138,241 bytes, and the identifier tokens across the whole bundle are identical (265,282 vs 265,272); the only difference is 10 numeric module IDs written in exponent form. No `@opentelemetry/api` code reaches the browser. Responses, startup log, routes and bundle check are identical. Live check with `OTEL_ENABLED=true` and a local OTLP collector: 1,475 spans with `service.name` from `OTEL_SERVICE_NAME`; the invoice-list request had an HTTP server span with 20 `pg` child spans; statements carry `$n` placeholders only; no TIN search text, buyer token, cookie or password in any span (the first run leaked the search query string, so query strings are now dropped from spans); health is not traced; JSON log lines carry `trace_id`. With the collector unreachable: list p95 18.9 ms against 14.4 ms reachable (noise, export is batched), one `[otel] export failed` warning for the run. |
| OBS-3 | `cbce5426` → OBS-3 | **empty** | No file in the default `.next/static` contains `sentry`; `next.config.ts` exports `config` unchanged unless `NEXT_PUBLIC_SENTRY_ENABLED=true`. Live check with both flags on, a Sentry-enabled web build and a local fake ingest server: three 4xx (404, 401, 404) sent nothing; the database stopped under an authenticated request gave one 503 and exactly one backend event tagged `status_code` and `request_id` (`sentry-check-0001`), URL `...invoices?[redacted]`, headers `accept`, `user-agent` and `x-request-id` only, and the failed query's `params: [redacted]` (the session token never left); a browser error on `/login?next=...token=...` arrived with the URL query redacted and the TIN in its message `[redacted]` (the first run leaked it, so TIN-shaped numbers are now redacted from exported text). The enabled build served no `.map` files (no `SENTRY_AUTH_TOKEN`). |
| OBS-5 | `2c87b7be` → OBS-5 | **empty** | No default static file contains `posthog`; `/ingest/...` returns 404 (no route; the rewrite exists only when enabled). Live check with a PostHog-enabled web build behind a local fake PostHog: signed-in browsing sent `$pageview`, `$pageleave`, `$identify`, `$groupidentify` and `$set` through `/ingest`; the person was a 32-character hash and the company group another (`activeCompanyId`, else `user.companyId`); `$current_url` kept the path with `search=[redacted]`; no email, password, TIN or buyer token in any event; the buyer-invoice page made no PostHog request at all. Headless Chromium is treated as a bot by posthog-js, so the check hid `navigator.webdriver` and `userAgentData`. Backend flags: off returned the code default in 0 ms without loading `posthog-node`; a hung host 441 ms and a down host 402 ms, both returning the code default. |

## Summary
| Destination | Files |
|---|---|
| Ported by a ticket | 447 |
| Shared wiring (lines added by the owning ticket) | 25 |
| Skipped with a PRD decision | 281 |
| **Total** | **753** |

Template deletions: the 14 deleted files that still exist in accounting are all `skip`, so **no accounting file is deleted**. The 28 deletions assigned to tickets are in `.ruler/` and `apps/mobile/`, which accounting no longer has, so porting the current template version deletes nothing.

Partial items inside wiring files: from template commit `e68d14dd`, the `ignoreBuildErrors` removal is ported conditionally (CI-6; not yet applied: CI has no week of green web typecheck on `electronic-invoicing`, and the team must be told first); the switch of env validation in CI to `SKIP_ENV_VALIDATION` is `skip`, pending a team decision.

## Ledger
| item | template_source | status | ticket | accounting_paths | notes |
|---|---|---|---|---|---|
| `.claude/agents/backend-developer.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.claude/agents/code-reviewer.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.claude/agents/devops-infra.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.claude/agents/fullstack-developer.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.claude/agents/web-frontend-developer.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.qwen/settings.json` | `453b7fa4..94c9e2c` added | port | AGT-1/AGT-2 | new |  |
| `.ruler/AGENTS.md` | `453b7fa4..94c9e2c` added | port | AGT-1/AGT-2 | new |  |
| `.ruler/agent-skill-utilization.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-1: left for AGT-2; it only maps skills; AGT-2: lists only the ported skills |
| `.ruler/backend-rules.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.ruler/packages-rules.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.ruler/project-rules.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.ruler/ruler.toml` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `.ruler/skills/aws-infrastructure/SKILL.md` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | D10: template deployment stack |
| `.ruler/skills/better-auth/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/ci-cd-pipelines/SKILL.md` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | D10: template deployment stack |
| `.ruler/skills/code-review-and-quality/LICENSE` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/code-review-and-quality/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/code-review-and-quality/SOURCE.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/code-review-and-quality/references/shared/performance-checklist.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/code-review-and-quality/references/shared/security-checklist.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/docker-deployment/SKILL.md` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | D10: template deployment stack |
| `.ruler/skills/drizzle-postgres/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/error-handling-logging/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/grilling/LICENSE` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | AGT-2 out of scope (ticket) |
| `.ruler/skills/grilling/SKILL.md` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | AGT-2 out of scope (ticket) |
| `.ruler/skills/grilling/SOURCE.md` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | AGT-2 out of scope (ticket) |
| `.ruler/skills/grilling/agents/openai.yaml` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | AGT-2 out of scope (ticket) |
| `.ruler/skills/mobile-store-release/SKILL.md` | `453b7fa4..94c9e2c` added | port | AGT-1/AGT-2 | new | AGT-2: deferred until MOB-1..4, RED-1/2 and OBS-3..5 landed; now ported, rewritten for accounting (no RBAC cache, no account deletion, accounting's flag names) |
| `.ruler/skills/nestjs-framework/REFERENCE.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/SKILL.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/VALIDATION.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/examples/README.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/examples/better-auth-session-guard.example.ts` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/examples/contract-first-crud.example.ts` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/examples/jwt-authentication.example.ts` | `453b7fa4..94c9e2c` deleted | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/examples/user-management-crud.example.ts` | `453b7fa4..94c9e2c` deleted | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/TEST-RESULTS.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/contract.template.ts` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/controller.template.ts` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/dto.template.ts` | `453b7fa4..94c9e2c` deleted | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/entity.template.ts` | `453b7fa4..94c9e2c` deleted | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/module.template.ts` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/repository.template.ts` | `453b7fa4..94c9e2c` deleted | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/service.spec.template.ts` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/service.template.ts` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/table.template.ts` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nestjs-framework/templates/test-templates.js` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nextjs-app-router/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/nginx-proxy/SKILL.md` | `453b7fa4..94c9e2c` added | skip | AGT-1/AGT-2 | new | D10: template deployment stack |
| `.ruler/skills/observability-sentry/SKILL.md` | `453b7fa4..94c9e2c` added | port | AGT-1/AGT-2 | new | AGT-2: deferred until MOB-1..4, RED-1/2 and OBS-3..5 landed; now ported, rewritten for accounting (no RBAC cache, no account deletion, accounting's flag names) |
| `.ruler/skills/orpc-contracts/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/planning-and-task-breakdown/LICENSE` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/planning-and-task-breakdown/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/planning-and-task-breakdown/SOURCE.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/planning-and-task-breakdown/references/shared/definition-of-done.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/redis-caching/SKILL.md` | `453b7fa4..94c9e2c` added | port | AGT-1/AGT-2 | new | AGT-2: deferred until MOB-1..4, RED-1/2 and OBS-3..5 landed; now ported, rewritten for accounting (no RBAC cache, no account deletion, accounting's flag names) |
| `.ruler/skills/security-hardening/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/spec-driven-development/LICENSE` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/spec-driven-development/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/spec-driven-development/SOURCE.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/LICENSE` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/SOURCE.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/condition-based-waiting-example.ts` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/condition-based-waiting.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/defense-in-depth.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/find-polluter.sh` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/systematic-debugging/root-cause-tracing.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/tailwind-shadcn/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/tanstack-query-orpc/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/test-driven-development/LICENSE` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/test-driven-development/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/test-driven-development/SOURCE.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/test-driven-development/writing-good-tests.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/testing-strategies/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/ticket-to-pr-flow/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/turborepo-monorepo/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/vercel-react-best-practices/SKILL.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/verification-before-completion/LICENSE` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/verification-before-completion/SKILL.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/skills/verification-before-completion/SOURCE.md` | `453b7fa4..94c9e2c` added | in_progress | AGT-1/AGT-2 | new | AGT-2: ported and edited to match accounting (commands, guarded db commands, page grants, oRPC; 'Accounting:' notes) |
| `.ruler/web-rules.md` | `453b7fa4..94c9e2c` modified | in_progress | AGT-1/AGT-2 | new | AGT-1: ported and edited to match accounting (each change carries an 'Accounting:' note) |
| `apps/backend/src/config/scalar-bundle.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | API-1 | new | API-1: bundle pin checks folded into security-headers.config.spec.ts |
| `apps/backend/src/config/scalar-bundle.ts` | `453b7fa4..94c9e2c` added | in_progress | API-1 | new | API-1: pinned CDN bundle with SRI, as in the template; the local-bundle option was rejected (adds 427 packages to the production install for an off-by-default feature) |
| `apps/backend/src/config/security-headers.config.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | API-1 | new | API-1: adapted: adds only CSP and CORP (and HSTS with ENABLE_HSTS) on top of today's four headers; PDFs get no CSP; registered only in strict |
| `apps/backend/src/config/security-headers.config.ts` | `453b7fa4..94c9e2c` added | in_progress | API-1 | new | API-1: adapted: adds only CSP and CORP (and HSTS with ENABLE_HSTS) on top of today's four headers; PDFs get no CSP; registered only in strict |
| `apps/backend/test/api-docs-csp.e2e-spec.ts` | `453b7fa4..94c9e2c` added | port | API-1 | new | API-1: covered by security-headers.config.spec.ts and the SYNC-2 strict run; browser check of the docs page and PDF preview is E2E-4 |
| `apps/backend/src/config/api-docs.config.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: flags read inline in swagger.config.ts, auth.config.ts, config.ts and health.service.ts, because existing tests load or mock those files with fixed imports; no separate module needed |
| `apps/backend/src/config/docs-page.spec.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: covered by apps/backend/src/modules/v1/health/health-details.spec.ts and the SYNC-2 flag-on run |
| `apps/backend/src/config/docs-page.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: flags read inline in swagger.config.ts, auth.config.ts, config.ts and health.service.ts, because existing tests load or mock those files with fixed imports; no separate module needed |
| `apps/backend/src/config/swagger.config.ts` | `453b7fa4..94c9e2c` modified | in_progress | API-2 | same path (exists) | API-2: ENABLE_API_DOCS=false skips docs and spec routes (404) |
| `apps/backend/src/modules/v1/health/health.service.ts` | `453b7fa4..94c9e2c` modified | in_progress | API-2 | same path (exists) | API-2: HEALTH_DETAILS=minimal keeps status, timestamp and checks.database.status |
| `apps/backend/src/utils/health-check.spec.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: covered by apps/backend/src/modules/v1/health/health-details.spec.ts and the SYNC-2 flag-on run |
| `apps/backend/src/utils/health-check.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: flags read inline in swagger.config.ts, auth.config.ts, config.ts and health.service.ts, because existing tests load or mock those files with fixed imports; no separate module needed |
| `apps/backend/src/utils/openapi.spec.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: covered by apps/backend/src/modules/v1/health/health-details.spec.ts and the SYNC-2 flag-on run |
| `apps/backend/src/utils/openapi.ts` | `453b7fa4..94c9e2c` modified | adapt | API-2 | same path (exists) | API-2: flags read inline in swagger.config.ts, auth.config.ts, config.ts and health.service.ts, because existing tests load or mock those files with fixed imports; no separate module needed |
| `packages/auth/src/api-docs.spec.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: covered by apps/backend/src/modules/v1/health/health-details.spec.ts and the SYNC-2 flag-on run |
| `packages/auth/src/api-docs.ts` | `453b7fa4..94c9e2c` added | adapt | API-2 | new | API-2: flags read inline in swagger.config.ts, auth.config.ts, config.ts and health.service.ts, because existing tests load or mock those files with fixed imports; no separate module needed |
| `apps/backend/src/common/filters/client-request-error.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | API-3 | new | API-3: slot 7 Express error handler, registered only with CLIENT_ERROR_JSON=true |
| `apps/backend/src/common/filters/client-request-error.ts` | `453b7fa4..94c9e2c` added | in_progress | API-3 | new | API-3: slot 7 Express error handler, registered only with CLIENT_ERROR_JSON=true |
| `apps/backend/src/common/filters/http-exception.filter.spec.ts` | `453b7fa4..94c9e2c` added | adapt | API-3 | same path (exists) | API-3: the existing http-exception.filter.ts is unchanged (ticket: describeApiError mappings out of scope) |
| `apps/backend/src/common/filters/http-exception.filter.ts` | `453b7fa4..94c9e2c` modified | adapt | API-3 | same path (exists) | API-3: the existing http-exception.filter.ts is unchanged (ticket: describeApiError mappings out of scope) |
| `apps/backend/src/shared/decorators/strict-throttle.decorator.ts` | `453b7fa4..94c9e2c` added | adapt | API-4 | new | API-4: replaced by skipIf path rules in common/throttle/throttle.config.ts and Nest's ThrottlerGuard keyed on req.ip (trusted mode) |
| `apps/backend/src/shared/guards/throttler-proxy.guard.spec.ts` | `453b7fa4..94c9e2c` added | adapt | API-4 | new | API-4: replaced by skipIf path rules in common/throttle/throttle.config.ts and Nest's ThrottlerGuard keyed on req.ip (trusted mode) |
| `apps/backend/src/shared/guards/throttler-proxy.guard.ts` | `453b7fa4..94c9e2c` added | adapt | API-4 | new | API-4: replaced by skipIf path rules in common/throttle/throttle.config.ts and Nest's ThrottlerGuard keyed on req.ip (trusted mode) |
| `packages/auth/src/secret-schema.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-1 | new | AUTH-1: as packages/auth/test/secret-schema.test.mjs (node --test) |
| `packages/auth/src/secret-schema.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-1 | new | AUTH-1: adapted: warns by default and fails only with AUTH_SECRET_ENFORCE=true (D11); env schemas keep z.string(); checked in backend bootstrap |
| `apps/backend/src/config/auth-client-address.runner.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-2 | new | AUTH-2: covered by packages/auth/test/client-address.test.mjs plus a full-stack check (forged XFF ignored, 11th failure 429 per client) |
| `apps/backend/src/config/auth-client-address.spec.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-2 | new | AUTH-2: covered by packages/auth/test/client-address.test.mjs plus a full-stack check (forged XFF ignored, 11th failure 429 per client) |
| `apps/backend/src/config/auth-path-boundary.spec.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-2 | new | AUTH-2: covered by packages/auth/test/client-address.test.mjs plus a full-stack check (forged XFF ignored, 11th failure 429 per client) |
| `apps/web/core/lib/forwarded-for.test.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-2 | new | AUTH-2: forwarding helper is getClientAddressHeaders() in core/lib/cookie-utils.ts (already mocked by every web test); rightmost XFF entry only |
| `apps/web/core/lib/server-utils.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-2 | new | AUTH-2: forwarding helper is getClientAddressHeaders() in core/lib/cookie-utils.ts (already mocked by every web test); rightmost XFF entry only |
| `packages/auth/src/client-address.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-2 | new | AUTH-2: adapted: legacy (default) keeps extractRequestIp; trusted stamps x-auth-client-address at slot 2; mode switch in deployment.ts because tests load config.ts with a fixed import list |
| `apps/backend/src/common/auth-body-limit.spec.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-3 | new | AUTH-3: as apps/backend/src/common/auth-body-limit.spec.ts |
| `apps/backend/src/common/auth-body-limit.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-3 | new | AUTH-3: adapted: slot 6 middleware; JSON through express.json with the auth limit, other types bounded-read; 413 uses today's envelope |
| `apps/backend/src/config/body-limits.spec.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-3 | new | AUTH-3: as apps/backend/src/common/auth-body-limit.spec.ts |
| `packages/auth/src/auth-logger.spec.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-4 | new | AUTH-4: as packages/auth/test/auth-logger.test.mjs |
| `packages/auth/src/auth-logger.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-4 | new | AUTH-4: installed only with LOG_FORMAT=json through a globalThis hook that config.ts reads without importing (existing tests load it with a fixed import list) |
| `packages/auth/src/safe-database-errors.spec.ts` | `453b7fa4..94c9e2c` added | adapt | AUTH-4 | new | AUTH-4: as packages/auth/test/auth-logger.test.mjs |
| `packages/auth/src/safe-database-errors.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-4 | new | AUTH-4: installed only with LOG_FORMAT=json through a globalThis hook that config.ts reads without importing (existing tests load it with a fixed import list) |
| `packages/auth/src/origin-list.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-5 | new | AUTH-5: as packages/auth/test/origin-list.test.mjs, including a before/after acceptance table |
| `packages/auth/src/origin-list.ts` | `453b7fa4..94c9e2c` added | in_progress | AUTH-5 | new | AUTH-5: adapted: diagnostic only (warns, never rewrites or rejects); called from backend bootstrap |
| `packages/auth/README.md` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | new | test wiring / docs; CI-1: test commands documented in root README 'Unit tests' instead of template package READMEs |
| `packages/auth/package.json` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | same path (exists) | test wiring / docs; CI-1: test script added; packages keep node --test (template moved to vitest) |
| `packages/auth/turbo.json` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | same path (exists) | test wiring / docs; CI-1: not adopted; root turbo.json test task (outputs coverage/** and dist/**) covers the package, because tests rebuild dist |
| `packages/auth/vitest.config.ts` | `453b7fa4..94c9e2c` added | in_progress | CI-1 | new | test wiring / docs; CI-1: not adopted; accounting's package tests are node --test .mjs suites, and converting them is out of CI-1 scope |
| `packages/db/.env.example` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | same path (exists) | test wiring / docs; CI-1: template seed-account docs don't apply (D23); seed-guard keys documented by E2E-1 |
| `packages/db/README.md` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | new | test wiring / docs; CI-1: test commands documented in root README 'Unit tests' instead of template package READMEs |
| `packages/db/package.json` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | same path (exists) | test wiring / docs; CI-1: package already had a node --test script; check-only lint/format came with SYNC-1 |
| `packages/db/turbo.json` | `453b7fa4..94c9e2c` modified | in_progress | CI-1 | same path (exists) | test wiring / docs; CI-1: not adopted; root turbo.json test task (outputs coverage/** and dist/**) covers the package, because tests rebuild dist |
| `packages/db/vitest.config.ts` | `453b7fa4..94c9e2c` added | in_progress | CI-1 | new | test wiring / docs; CI-1: not adopted; accounting's package tests are node --test .mjs suites, and converting them is out of CI-1 scope |
| `TESTING.md` | `453b7fa4..94c9e2c` added | port | CI-1/CI-2 | new |  |
| `turbo.json` | `453b7fa4..94c9e2c` modified | in_progress | CI-1/CI-2 | same path (exists) | CI-1: test (^build, ^test) and test:cov tasks |
| `vitest.config.ts` | `453b7fa4..94c9e2c` added | in_progress | CI-1/CI-2 | new | CI-2: web Vitest (jsdom, ESM-safe aliases incl. subpaths, Node 25 webstorage fix); packages keep node --test |
| `apps/web/test-tailwind.tsx` | `453b7fa4..94c9e2c` added | port | CI-2 | new |  |
| `apps/web/test/server-only-stub.ts` | `453b7fa4..94c9e2c` added | in_progress | CI-2 | new | CI-2: ported |
| `apps/web/vitest.config.ts` | `453b7fa4..94c9e2c` added | in_progress | CI-2 | new | CI-2: ported |
| `apps/web/vitest.setup.ts` | `453b7fa4..94c9e2c` added | in_progress | CI-2 | new | CI-2: ported |
| `.husky/pre-push` | `453b7fa4..94c9e2c` added | in_progress | CI-4 | .husky/pre-push | CI-4: adapted; runs `pnpm typecheck` and `scripts/ci-unit-tests.sh` (CI's commands, quarantine-aware) instead of `turbo test --filter='!@repo/mobile'` (mobile is not a workspace package; plain turbo test runs the quarantined failing specs); prepare is `husky || true` |
| `.github/workflows/auto-draft-pr.yml` | `453b7fa4..94c9e2c` added | in_progress | CI-5 | new | CI-5: same-line Also touches labels fixed; draft PRs target electronic-invoicing, copy issue labels, branch name only via env |
| `scripts/tickets-to-issues.mjs` | `453b7fa4..94c9e2c` added | in_progress | CI-5 | new | CI-5: same-line Also touches labels fixed; draft PRs target electronic-invoicing, copy issue labels, branch name only via env |
| `.github/workflows/release-changelog.yml` | `453b7fa4..94c9e2c` added | in_progress | CI-8 | new | CI-8: on a v1.x.y tag on electronic-invoicing; GitHub release only, nothing committed back; notes from scripts/release-notes.mjs (+ test) |
| `docs/RELEASE-AND-CHANGELOG.md` | `453b7fa4..94c9e2c` added | in_progress | CI-8 | new | CI-8: rewritten: product vs API vs BIR payload profile versions |
| `packages/auth/src/auth-cli.config.ts` | `453b7fa4..94c9e2c` added | in_progress | DEP-1 | new | DEP-1: CLI entry for pnpm auth:generate; script uses an unreachable DATABASE_URL so it can't connect |
| `patches/deepmerge@4.3.1.patch` | `453b7fa4..94c9e2c` added | adapt | DEP-1/DEP-2 | new | DEP-2: not applied: they fix moderate advisories, and the only remaining glob finding is glob@7.2.3, which they don't target. High and critical are 0 without them |
| `patches/glob@10.5.0.patch` | `453b7fa4..94c9e2c` added | adapt | DEP-1/DEP-2 | new | DEP-2: not applied: they fix moderate advisories, and the only remaining glob finding is glob@7.2.3, which they don't target. High and critical are 0 without them |
| `patches/glob@13.0.7.patch` | `453b7fa4..94c9e2c` added | adapt | DEP-1/DEP-2 | new | DEP-2: not applied: they fix moderate advisories, and the only remaining glob finding is glob@7.2.3, which they don't target. High and critical are 0 without them |
| `pnpm-lock.yaml` | `453b7fa4..94c9e2c` modified | in_progress | DEP-1/DEP-2 | same path (exists) | DEP-1: better-auth 1.7.15, auth CLI 1.7.15, cross-env (the rest is DEP-2) |
| `pnpm-workspace.yaml` | `453b7fa4..94c9e2c` modified | in_progress | DEP-1/DEP-2 | same path (exists) | DEP-1: better-auth 1.7.15, auth CLI 1.7.15, cross-env (the rest is DEP-2) |
| `packages/db/src/seed-guard.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-1 | new | E2E-1: as packages/db/test/seed-guard.test.mjs (node --test) |
| `packages/db/src/seed-guard.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-1 | new | E2E-1: adapted: name-based (SEED_PROTECTED_DATABASES) instead of the template's local-host check; root wrapper scripts/guard-db.mjs |
| `packages/e2e-web/backend-throttle.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: deferred to API-4; closed after API-4: not needed. It probes the template's RBAC `/me/permissions` route, which accounting doesn't have, and the harness runs with `THROTTLE_ENABLED` unset, so the throttler is off and no limit can be hit |
| `packages/e2e-web/constants.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/e2e-env.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: replaced: passwords come from seed:invoicing's credentials file, not E2E_*_PASSWORD keys |
| `packages/e2e-web/fixtures.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/global-setup.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/global-teardown.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: not needed: template limiter idle-gap bookkeeping; one sign-in per run here |
| `packages/e2e-web/global.setup.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/package.json` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/playwright.config.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/seed-hint.test.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: replaced: passwords come from seed:invoicing's credentials file, not E2E_*_PASSWORD keys |
| `packages/e2e-web/service-worker.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: moved to E2E-3 (offline-worker helpers); E2E-3: helpers written inline in the offline-worker specs |
| `packages/e2e-web/session-read-recovery.test.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: not ported: tests the template's web session recovery (D21); accounting keeps its own |
| `packages/e2e-web/session-read-recovery.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-2 | new | E2E-2: not ported: tests the template's web session recovery (D21); accounting keeps its own |
| `packages/e2e-web/tests/api-docs.spec.ts` | `453b7fa4..94c9e2c` added | port | E2E-2 | new | E2E-2: moved to API-2 (docs switch) |
| `packages/e2e-web/tests/auth-negative.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/tests/auth.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/tests/authenticated.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-2 | new | E2E-2: ported, trimmed to accounting (demo credentials file, single-origin stack) |
| `packages/e2e-web/tests/cache-isolation.authenticated.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-3/E2E-4 | new | E2E-4: adapted as tests/workspace-isolation.spec.ts (North/South customers across sign-out, including browser storage; branch-header tampering gets 403) |
| `packages/e2e-web/tests/security-headers.authenticated.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-3/E2E-4 | new | E2E-4: adapted: accounting's header set in both profiles (CI runs strict too); the PDF-in-frame check moves to E2E-5 |
| `packages/e2e-web/tests/sw-navigation-5xx.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-3/E2E-4 | new | E2E-3: adapted to accounting's offline worker as tests/offline-worker.authenticated.spec.ts and tests/offline-worker-signout.spec.ts |
| `packages/e2e-web/tests/sw-rsc-error-cache.spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-3/E2E-4 | new | E2E-3: not ported: tests the template's Serwist worker (D7); accounting's worker has no RSC error cache or update-reload flow |
| `packages/e2e-web/tests/sw-token-exclusion.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-3/E2E-4 | new | E2E-3: adapted to accounting's offline worker as tests/offline-worker.authenticated.spec.ts and tests/offline-worker-signout.spec.ts |
| `packages/e2e-web/tests/sw-update-reload.authenticated.spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-3/E2E-4 | new | E2E-3: not ported: tests the template's Serwist worker (D7); accounting's worker has no RSC error cache or update-reload flow |
| `docs/CRITICAL-JOURNEYS.md` | `453b7fa4..94c9e2c` added | in_progress | E2E-5 | new | E2E-5: adapted for accounting's journeys (sign-in, issue invoice, PDF, buyer link; credit memo not covered); spec tests/issue-invoice.spec.ts passes locally (full web e2e suite: 14 passed, 4 skipped); the harness gives the backend a real (non-symlinked) local storage path, since LocalStorage refuses symlinks and macOS temp is under /var; the expired-link check is fixme (7-day TTL constant) |
| `apps/backend/jest.setup.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/src/testing/db-ready.spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/src/testing/db-ready.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-6 | new | E2E-6: moved to apps/backend/test/db-ready.ts (Nest build untouched); select-1 wait only |
| `apps/backend/src/testing/e2e-admin-password.spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/app.e2e-spec.ts` | `453b7fa4..94c9e2c` modified | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/auth-body-limit.e2e-spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/e2e-admin-password.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/feature-preview.e2e-spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/health.e2e-spec.ts` | `453b7fa4..94c9e2c` modified | skip | E2E-6 | same path (exists) | E2E-6: accounting keeps its own health.e2e-spec.ts unchanged |
| `apps/backend/test/jest-e2e.json` | `453b7fa4..94c9e2c` modified | in_progress | E2E-6 | same path (exists) | E2E-6: added setupFilesAfterEnv line only |
| `apps/backend/test/request-parsing.e2e-spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/session-cookie.e2e-spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/session-read-count.e2e-spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/setup-env.ts` | `453b7fa4..94c9e2c` added | in_progress | E2E-6 | new | E2E-6: harness-only guard (all database URL keys must be the harness container) plus db-ready wait |
| `apps/backend/test/telemetry-modes.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/backend/test/user-throttle.e2e-spec.ts` | `453b7fa4..94c9e2c` added | adapt | E2E-6 | new | E2E-6: not ported: template's own specs, helpers or seeded users (D23); feature specs are covered inside AUTH-3, API-1, API-3 and API-4 by unit specs and SYNC-2 flag-on runs |
| `apps/mobile/.env.example` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/.gitignore` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/.metadata` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/README.md` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/android/app/build.gradle.kts` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/android/app/src/debug/AndroidManifest.xml` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/android/app/src/main/AndroidManifest.xml` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/android/app/src/main/kotlin/com/quanbyit/turbotemplate/MainActivity.kt` | `453b7fa4..94c9e2c` renamed | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored as android/app/src/main/kotlin/com/quanby/einvoicing/dev/MainActivity.kt (development application ID) |
| `apps/mobile/android/key.properties.example` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/devtools_options.yaml` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/.gitignore` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Flutter/AppFrameworkInfo.plist` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Flutter/Debug.xcconfig` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Flutter/Release.xcconfig` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Podfile` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Podfile.lock` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcodeproj/project.pbxproj` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcodeproj/project.xcworkspace/contents.xcworkspacedata` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcodeproj/project.xcworkspace/xcshareddata/IDEWorkspaceChecks.plist` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcodeproj/project.xcworkspace/xcshareddata/WorkspaceSettings.xcsettings` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcodeproj/xcshareddata/xcschemes/Runner.xcscheme` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcworkspace/contents.xcworkspacedata` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcworkspace/xcshareddata/IDEWorkspaceChecks.plist` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcworkspace/xcshareddata/WorkspaceSettings.xcsettings` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner.xcworkspace/xcshareddata/swiftpm/Package.resolved` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/AppDelegate.swift` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-20x20@1x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-20x20@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-20x20@3x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-29x29@1x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-29x29@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-29x29@3x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-40x40@1x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-40x40@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-40x40@3x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-60x60@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-60x60@3x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-76x76@1x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-76x76@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-83.5x83.5@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/Contents.json` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@2x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@3x.png` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/README.md` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Base.lproj/LaunchScreen.storyboard` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Base.lproj/Main.storyboard` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/Info.plist` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/PrivacyInfo.xcprivacy` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored as is; reviewed in MOB-3 |
| `apps/mobile/ios/Runner/Runner-Bridging-Header.h` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/Runner/SceneDelegate.swift` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/ios/RunnerTests/RunnerTests.swift` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/app.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/constants/api_constants.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/constants/posthog_constants.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/lib/core/constants/posthog_constants.dart | MOB-4: adapted; keys POSTHOG_TOKEN and POSTHOG_HOST (DOMAIN-MODEL), both required, https host, no default host |
| `apps/mobile/lib/core/constants/redacted_fields.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/lib/core/constants/redacted_fields.dart | MOB-4: adapted; mirrors accounting manifest classes plus query params and path segments |
| `apps/mobile/lib/core/constants/sentry_constants.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/lib/core/constants/sentry_constants.dart | MOB-4: adapted; on when SENTRY_DSN is set, no SENTRY_ENABLED or SENTRY_ENVIRONMENT define |
| `apps/mobile/lib/core/extensions/context_extensions.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/core/navigation/app_router.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/navigation/app_router.g.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/navigation/nav_bar_config.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/core/navigation/navigation_provider.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/core/navigation/navigation_provider.g.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/core/navigation/persistent_nav_bar.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/core/theme/app_colors.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/core/theme/app_styles.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/theme/app_theme.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/core/theme/flex_theme_config.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/theme/theme_provider.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/theme/theme_provider.g.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/utils/validators.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/core/widgets/startup_screen.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/core/widgets/tour_item.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/auth/data/auth_repository.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/auth_repository.g.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/models/session_model.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/models/session_model.freezed.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/models/session_model.g.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/models/user_model.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/models/user_model.freezed.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/data/models/user_model.g.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/presentation/providers/auth_provider.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/presentation/providers/auth_provider.g.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/presentation/screens/login_screen.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/presentation/screens/register_screen.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: no sign-up or self-service account deletion (PRD D8) |
| `apps/mobile/lib/features/auth/presentation/utils/auth_error_message.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/presentation/utils/auth_validation.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/auth/presentation/widgets/auth_form_field.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/auth/presentation/widgets/social_login_buttons.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/dashboard/presentation/screens/dashboard_screen.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/home/presentation/providers/tour_provider.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/home/presentation/providers/tour_provider.g.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/home/presentation/screens/home_screen.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/features/home/presentation/widgets/dashboard_tab.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/home/presentation/widgets/notification_settings_tile.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/home/presentation/widgets/preview_features_tile.dart` | `453b7fa4..94c9e2c` added | skip | MOB-4 | — | MOB-4: skip; mobile feature flags out of scope (ticket) |
| `apps/mobile/lib/features/home/presentation/widgets/settings_tab.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/notifications/presentation/providers/notification_provider.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/notifications/presentation/screens/notification_settings_screen.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/onboarding/presentation/providers/onboarding_provider.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/onboarding/presentation/providers/onboarding_provider.g.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/onboarding/presentation/screens/onboarding_screen.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/profile/presentation/screens/profile_screen.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/profile/presentation/widgets/delete_account_tile.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: no sign-up or self-service account deletion (PRD D8) |
| `apps/mobile/lib/features/settings/presentation/screens/appearance_screen.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/settings/presentation/screens/settings_screen.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/todos/data/models/todo_model.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/data/models/todo_model.freezed.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/data/models/todo_model.g.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/data/todos_repository.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/data/todos_repository.g.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/presentation/providers/todos_provider.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/presentation/providers/todos_provider.g.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/presentation/screens/todos_screen.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/features/todos/presentation/widgets/create_todo_dialog.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/todos/presentation/widgets/edit_todo_dialog.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/features/todos/presentation/widgets/todo_card.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/main.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/analytics/analytics_identity_marker.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/lib/services/analytics/analytics_service.dart | MOB-4: merged into analytics_service.dart; stores the hashed ID |
| `apps/mobile/lib/services/analytics/analytics_screens.dart` | `453b7fa4..94c9e2c` added | skip | MOB-4 | — | MOB-4: skip; tab naming for the template bottom bar, which accounting has no |
| `apps/mobile/lib/services/analytics/analytics_service.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/lib/services/analytics/analytics_service.dart | MOB-4: adapted; hashed distinct ID, no replay, surveys or flags; scrubbed with the shared analytics rules |
| `apps/mobile/lib/services/analytics/feature_flags.dart` | `453b7fa4..94c9e2c` added | skip | MOB-4 | — | MOB-4: skip; mobile feature flags out of scope (ticket) |
| `apps/mobile/lib/services/api/api_client.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/api/api_client.g.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/api/api_interceptors.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/services/notifications/notification_service.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/services/snackbar/snackbar_service.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/services/storage/onboarding_storage_service.dart` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/services/storage/onboarding_storage_service.g.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/services/storage/secure_storage_service.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/storage/secure_storage_service.g.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/storage/theme_storage_service.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/storage/theme_storage_service.g.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/services/storage/tour_storage_service.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/services/toast/toast_service.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/shared/dialogs/confirm_dialog.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/shared/widgets/app_button.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/shared/widgets/app_card.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/shared/widgets/app_text_field.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/shared/widgets/custom_switch.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/shared/widgets/empty_state.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/shared/widgets/error_display.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/shared/widgets/loading_indicator.dart` | `453b7fa4..94c9e2c` deleted | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: deleted in the template; accounting has no copy, nothing to do |
| `apps/mobile/lib/shared/widgets/section_header.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/shared/widgets/settings_group.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/lib/shared/widgets/task_tile.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/lib/shared/widgets/theme_mode_toggle.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/package.json` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: the app is outside the pnpm workspace; Flutter runs directly in the Mobile job |
| `apps/mobile/pubspec.lock` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/pubspec.yaml` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/scripts/flutter-test.mjs` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: the app is outside the pnpm workspace; Flutter runs directly in the Mobile job |
| `apps/mobile/test/analytics_identity_lifecycle_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/test/analytics_identity_test.dart | MOB-4: rewritten for accounting AuthState |
| `apps/mobile/test/analytics_identity_marker_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/test/analytics_identity_test.dart | MOB-4: merged |
| `apps/mobile/test/analytics_screens_test.dart` | `453b7fa4..94c9e2c` added | skip | MOB-4 | — | MOB-4: skip with analytics_screens.dart |
| `apps/mobile/test/analytics_scrub_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/test/redaction_test.dart | MOB-4: replaced by parity tests against the TypeScript scrubbers |
| `apps/mobile/test/api_config_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/test/app_redirect_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/test/auth_hardening_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/test/auth_log_redaction_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/test/cookie_jar_purge_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/test/delete_account_test.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: no sign-up or self-service account deletion (PRD D8) |
| `apps/mobile/test/feature_flags_test.dart` | `453b7fa4..94c9e2c` added | skip | MOB-4 | — | MOB-4: skip with feature_flags.dart |
| `apps/mobile/test/notification_permission_ask_once_test.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/test/notification_permission_startup_test.dart` | `453b7fa4..94c9e2c` added | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: template demo screens, tour, notifications and profile; the shell has a signed-in placeholder |
| `apps/mobile/test/posthog_constants_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/test/analytics_identity_test.dart | MOB-4: merged (off-by-default checks) |
| `apps/mobile/test/privacy_manifest_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-3 | apps/mobile/test/privacy_manifest_test.dart | MOB-3: adapted; Sentry data unlinked (no user), no Name type (no sign-up); adds ATS, cleartext and release-build checks |
| `apps/mobile/test/sentry_identity_lifecycle_test.dart` | `453b7fa4..94c9e2c` added | skip | MOB-4 | — | MOB-4: skip; accounting sends no Sentry user (scrubErrorReport drops it) |
| `apps/mobile/test/sentry_redaction_parity_test.dart` | `453b7fa4..94c9e2c` added | in_progress | MOB-4 | apps/mobile/test/redaction_test.dart | MOB-4: adapted; checks manifest JSON and redaction.ts |
| `apps/mobile/test/widget_test.dart` | `453b7fa4..94c9e2c` modified | in_progress | MOB-1 | new | store account deletion: SKIP D8; MOB-1: restored, adapted to accounting |
| `apps/mobile/turbo.json` | `453b7fa4..94c9e2c` modified | skip | MOB-1 | new | store account deletion: SKIP D8; MOB-1: not ported: the app is outside the pnpm workspace; Flutter runs directly in the Mobile job |
| `scripts/check-apk-assets.sh` | `453b7fa4..94c9e2c` added | in_progress | MOB-3 | scripts/check-apk-assets.sh | MOB-3: also rejects key.properties, Dart symbols and obfuscation maps; run by the Mobile workflow's android-release job on an obfuscated release APK |
| `.env.example` | `453b7fa4..94c9e2c` added | adapt | MULTI | same path (exists) | lines added by the owning ticket |
| `.gitignore` | `453b7fa4..94c9e2c` modified | adapt | MULTI | same path (exists) | lines added by the owning ticket |
| `README.md` | `453b7fa4..94c9e2c` modified | adapt | MULTI | same path (exists) | lines added by the owning ticket |
| `package.json` | `453b7fa4..94c9e2c` modified | adapt | MULTI | same path (exists) | lines added by the owning ticket |
| `apps/backend/src/app.module.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/bootstrap.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/common/orpc/orpc.module.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/config/app.config.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/config/auth.config.spec.ts` | `453b7fa4..94c9e2c` added | adapt | MULTI (AUTH/API/OBS) | new | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/config/auth.config.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/config/env.config.spec.ts` | `453b7fa4..94c9e2c` added | adapt | MULTI (AUTH/API/OBS) | new | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/config/env.config.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/main.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/backend/src/modules/v1/v1.module.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (AUTH/API/OBS) | same path (exists) | wiring edited by the ticket that needs it; slot rules in DOMAIN-MODEL |
| `apps/web/.env.example` | `453b7fa4..94c9e2c` modified | adapt | MULTI (CI-6/OBS-3/OBS-5/CI-2) | same path (exists) | lines added by the owning ticket |
| `apps/web/README.md` | `453b7fa4..94c9e2c` modified | adapt | MULTI (CI-6/OBS-3/OBS-5/CI-2) | new | lines added by the owning ticket |
| `apps/web/env.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (CI-6/OBS-3/OBS-5/CI-2) | same path (exists) | lines added by the owning ticket |
| `apps/web/next.config.ts` | `453b7fa4..94c9e2c` modified | adapt | MULTI (CI-6/OBS-3/OBS-5/CI-2) | same path (exists) | lines added by the owning ticket |
| `apps/web/package.json` | `453b7fa4..94c9e2c` modified | adapt | MULTI (CI-6/OBS-3/OBS-5/CI-2) | same path (exists) | lines added by the owning ticket |
| `apps/web/tsconfig.json` | `453b7fa4..94c9e2c` modified | adapt | MULTI (CI-6/OBS-3/OBS-5/CI-2) | same path (exists) | lines added by the owning ticket |
| `apps/backend/.env.example` | `453b7fa4..94c9e2c` modified | adapt | MULTI (DEP/OBS/API) | same path (exists) | dependency and docs lines added by the owning ticket |
| `apps/backend/README.md` | `453b7fa4..94c9e2c` modified | adapt | MULTI (DEP/OBS/API) | new | dependency and docs lines added by the owning ticket |
| `apps/backend/eslint.config.mjs` | `453b7fa4..94c9e2c` modified | adapt | MULTI (DEP/OBS/API) | same path (exists) | dependency and docs lines added by the owning ticket |
| `apps/backend/package.json` | `453b7fa4..94c9e2c` modified | adapt | MULTI (DEP/OBS/API) | same path (exists) | dependency and docs lines added by the owning ticket |
| `apps/backend/tsconfig.build.json` | `453b7fa4..94c9e2c` modified | adapt | MULTI (DEP/OBS/API) | same path (exists) | dependency and docs lines added by the owning ticket |
| `apps/backend/src/app.module.logger-route.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: request-ID and header rules folded into pino-logger.config.ts and its spec |
| `apps/backend/src/config/pino-logger.config.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: registered only with LOG_FORMAT=json (slot 3 pino-http plus LoggerModule) |
| `apps/backend/src/config/pino-logger.config.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: registered only with LOG_FORMAT=json (slot 3 pino-http plus LoggerModule) |
| `apps/backend/src/config/request-id.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: request-ID and header rules folded into pino-logger.config.ts and its spec |
| `apps/backend/src/utils/log-redaction.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: request-ID and header rules folded into pino-logger.config.ts and its spec |
| `apps/backend/src/utils/request-id.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: request-ID and header rules folded into pino-logger.config.ts and its spec |
| `apps/backend/src/utils/unlogged-request-headers.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: request-ID and header rules folded into pino-logger.config.ts and its spec |
| `packages/observability/eslint.config.mjs` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted] |
| `packages/observability/package.json` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted] |
| `packages/observability/src/analytics-scrub.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: package tests are node --test (test/redaction.test.mjs), like accounting's other packages |
| `packages/observability/src/analytics-scrub.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted]; OBS-5: also drops amounts, tax and document numbers; strings lose TIN-shaped numbers and emails |
| `packages/observability/src/index.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted] |
| `packages/observability/src/redaction-manifest.json` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted] |
| `packages/observability/src/redaction.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: package tests are node --test (test/redaction.test.mjs), like accounting's other packages |
| `packages/observability/src/redaction.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted] |
| `packages/observability/tsconfig.json` | `453b7fa4..94c9e2c` added | in_progress | OBS-1 | new | OBS-1: ported with accounting classes (tax identity, buyer tokens, document URLs, contact, money detail); replacement [redacted] |
| `packages/observability/turbo.json` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: root turbo.json covers the package |
| `packages/observability/vitest.config.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-1 | new | OBS-1: package tests are node --test (test/redaction.test.mjs), like accounting's other packages |
| `apps/backend/src/common/filters/sentry-exception.filter.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-3 | new | OBS-3: subclass of HttpExceptionFilter in its APP_FILTER slot only when SENTRY_ENABLED; reports 5xx once, renders identically |
| `apps/backend/src/common/filters/sentry-exception.filter.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-3 | new | OBS-3: subclass of HttpExceptionFilter in its APP_FILTER slot only when SENTRY_ENABLED; reports 5xx once, renders identically |
| `apps/backend/src/config/sentry-request-id.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-3 | new | OBS-3: request_id set per event in the filter (from req.id), not on the isolation scope |
| `apps/backend/src/config/sentry-request-id.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-3 | new | OBS-3: request_id set per event in the filter (from req.id), not on the isolation scope |
| `apps/backend/src/instrument.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-3 | new | OBS-3: errors only, loaded by config/sentry-hook.ts only when enabled; scrubbing via @repo/observability scrubErrorReport (spec: config/sentry-config.spec.ts) |
| `apps/backend/src/instrument.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-3 | new | OBS-3: errors only, loaded by config/sentry-hook.ts only when enabled; scrubbing via @repo/observability scrubErrorReport (spec: config/sentry-config.spec.ts) |
| `apps/web/core/lib/sentry-config.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-3 | new | OBS-3: core/lib/sentry-options.ts plus @repo/observability error-report-scrub (test/error-report-scrub.test.mjs) |
| `apps/web/core/lib/sentry-config.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-3 | new | OBS-3: core/lib/sentry-options.ts plus @repo/observability error-report-scrub (test/error-report-scrub.test.mjs) |
| `apps/web/instrumentation-client.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-3 | same path (exists) | OBS-3: left unchanged; next.config.ts adds sentry.client.config.ts to the client entry only when enabled, so the default bundle is identical and abort-signal-compat.test.mjs passes unmodified |
| `apps/web/instrumentation.ts` | `453b7fa4..94c9e2c` modified | in_progress | OBS-3 | same path (exists) | OBS-3: runtime configs loaded only when NEXT_PUBLIC_SENTRY_ENABLED; onRequestError is a no-op otherwise |
| `apps/web/sentry.edge.config.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-3 | new | OBS-3: runtime configs loaded only when NEXT_PUBLIC_SENTRY_ENABLED; onRequestError is a no-op otherwise |
| `apps/web/sentry.server.config.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-3 | new | OBS-3: runtime configs loaded only when NEXT_PUBLIC_SENTRY_ENABLED; onRequestError is a no-op otherwise |
| `docs/opentelemetry.md` | `453b7fa4..94c9e2c` added | in_progress | OBS-3/4/5 | new | OBS-4: rewritten for accounting (no Sentry section yet) |
| `docs/posthog.md` | `453b7fa4..94c9e2c` added | in_progress | OBS-3/4/5 | new | OBS-5: rewritten for accounting |
| `docs/sentry.md` | `453b7fa4..94c9e2c` added | in_progress | OBS-3/4/5 | new | OBS-3: rewritten for accounting with the on-prem consent rule (D3) |
| `apps/backend/src/config/otel-config.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: loaded only with OTEL_ENABLED=true via config/telemetry-hook.ts; no Sentry coupling (OBS-3 decides) |
| `apps/backend/src/config/otel-config.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: loaded only with OTEL_ENABLED=true via config/telemetry-hook.ts; no Sentry coupling (OBS-3 decides) |
| `apps/backend/src/telemetry.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: loaded only with OTEL_ENABLED=true via config/telemetry-hook.ts; no Sentry coupling (OBS-3 decides) |
| `apps/backend/src/telemetry/instrumentations.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-4 | new | OBS-4: folded into telemetry/setup.ts |
| `apps/backend/src/telemetry/instrumentations.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-4 | new | OBS-4: folded into telemetry/setup.ts |
| `apps/backend/src/telemetry/pino-trace-ids.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-4 | new | OBS-4: folded into telemetry/setup.ts |
| `apps/backend/src/telemetry/scrubbing-span-exporter.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: also drops query strings (search text can be a TIN) and SQL bind-value attributes |
| `apps/backend/src/telemetry/scrubbing-span-exporter.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: also drops query strings (search text can be a TIN) and SQL bind-value attributes |
| `apps/backend/src/telemetry/setup.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: loaded only with OTEL_ENABLED=true via config/telemetry-hook.ts; no Sentry coupling (OBS-3 decides) |
| `apps/backend/src/telemetry/setup.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: loaded only with OTEL_ENABLED=true via config/telemetry-hook.ts; no Sentry coupling (OBS-3 decides) |
| `apps/backend/src/telemetry/telemetry.lifecycle.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-4 | new | OBS-4: loaded only with OTEL_ENABLED=true via config/telemetry-hook.ts; no Sentry coupling (OBS-3 decides) |
| `apps/backend/src/common/analytics/analytics.module.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: no global module (it would add a startup line); posthog-client.ts creates the client on first use only when enabled; AnalyticsLifecycle flushes on shutdown (spec: posthog-config.spec.ts) |
| `apps/backend/src/common/analytics/feature-flags.service.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-5 | new | OBS-5: lazy posthog-node client, FeatureFlagsService returns the code default when off, slow (400 ms cap) or down |
| `apps/backend/src/common/analytics/feature-flags.service.ts` | `453b7fa4..94c9e2c` added | in_progress | OBS-5 | new | OBS-5: lazy posthog-node client, FeatureFlagsService returns the code default when off, slow (400 ms cap) or down |
| `apps/backend/src/common/analytics/posthog.provider.spec.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: no global module (it would add a startup line); posthog-client.ts creates the client on first use only when enabled; AnalyticsLifecycle flushes on shutdown (spec: posthog-config.spec.ts) |
| `apps/backend/src/common/analytics/posthog.provider.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: no global module (it would add a startup line); posthog-client.ts creates the client on first use only when enabled; AnalyticsLifecycle flushes on shutdown (spec: posthog-config.spec.ts) |
| `apps/backend/src/shared/decorators/feature-flag.decorator.ts` | `453b7fa4..94c9e2c` added | port | OBS-5 | new |  |
| `apps/backend/src/shared/guards/feature-flag.guard.spec.ts` | `453b7fa4..94c9e2c` added | port | OBS-5 | new |  |
| `apps/backend/src/shared/guards/feature-flag.guard.ts` | `453b7fa4..94c9e2c` added | port | OBS-5 | new |  |
| `apps/web/app/ingest/[...path]/route.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: replaced by a next.config rewrite added only when enabled, so the default build has no /ingest route (404) and an unchanged route list |
| `apps/web/app/ingest/[...path]/route.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: replaced by a next.config rewrite added only when enabled, so the default build has no /ingest route (404) and an unchanged route list |
| `apps/web/core/hooks/use-feature-flag.lazy.test.ts` | `453b7fa4..94c9e2c` added | port | OBS-5 | new |  |
| `apps/web/core/hooks/use-feature-flag.test.ts` | `453b7fa4..94c9e2c` added | port | OBS-5 | new |  |
| `apps/web/core/hooks/use-feature-flag.ts` | `453b7fa4..94c9e2c` added | port | OBS-5 | new |  |
| `apps/web/core/lib/posthog-client.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: folded into apps/web/posthog.client.ts, added to the client entry by next.config.ts only when enabled; /ingest is a next.config rewrite only when enabled (no route, so the default route list is unchanged) |
| `apps/web/core/lib/posthog-client.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: folded into apps/web/posthog.client.ts, added to the client entry by next.config.ts only when enabled; /ingest is a next.config rewrite only when enabled (no route, so the default route list is unchanged) |
| `apps/web/core/lib/posthog-config.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: folded into apps/web/posthog.client.ts, added to the client entry by next.config.ts only when enabled; /ingest is a next.config rewrite only when enabled (no route, so the default route list is unchanged) |
| `apps/web/core/lib/posthog-config.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: folded into apps/web/posthog.client.ts, added to the client entry by next.config.ts only when enabled; /ingest is a next.config rewrite only when enabled (no route, so the default route list is unchanged) |
| `apps/web/core/lib/posthog-proxy.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: folded into apps/web/posthog.client.ts, added to the client entry by next.config.ts only when enabled; /ingest is a next.config rewrite only when enabled (no route, so the default route list is unchanged) |
| `apps/web/core/lib/posthog-proxy.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: folded into apps/web/posthog.client.ts, added to the client entry by next.config.ts only when enabled; /ingest is a next.config rewrite only when enabled (no route, so the default route list is unchanged) |
| `apps/web/services/analytics/analytics-identity-stamp.test.tsx` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: identity from Better Auth get-session inside posthog.client.ts, hashed (user, company); no change to auth screens (D21) |
| `apps/web/services/analytics/analytics-identity-stamp.tsx` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: identity from Better Auth get-session inside posthog.client.ts, hashed (user, company); no change to auth screens (D21) |
| `apps/web/services/analytics/posthog-identity.lazy.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: identity from Better Auth get-session inside posthog.client.ts, hashed (user, company); no change to auth screens (D21) |
| `apps/web/services/analytics/posthog-identity.test.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: identity from Better Auth get-session inside posthog.client.ts, hashed (user, company); no change to auth screens (D21) |
| `apps/web/services/analytics/posthog-identity.ts` | `453b7fa4..94c9e2c` added | adapt | OBS-5 | new | OBS-5: identity from Better Auth get-session inside posthog.client.ts, hashed (user, company); no change to auth screens (D21) |
| `apps/backend/src/common/redis/auth-rate-limit.storage.spec.ts` | `453b7fa4..94c9e2c` added | adapt | RED-1 | new | RED-1: covered by degradation-gate.spec.ts, auth-rate-limit.storage.spec.ts, packages/auth/test/rate-limit-storage.test.mjs and a live two-replica run |
| `apps/backend/src/common/redis/auth-rate-limit.storage.ts` | `453b7fa4..94c9e2c` added | in_progress | RED-1 | new | RED-1: registered only with REDIS_URL; F4 gate (250 ms timeout, 30 s cool-down, in-memory fallback) |
| `apps/backend/src/common/redis/redis.module.spec.ts` | `453b7fa4..94c9e2c` added | adapt | RED-1 | new | RED-1: covered by degradation-gate.spec.ts, auth-rate-limit.storage.spec.ts, packages/auth/test/rate-limit-storage.test.mjs and a live two-replica run |
| `apps/backend/src/common/redis/redis.module.ts` | `453b7fa4..94c9e2c` added | in_progress | RED-1 | new | RED-1: registered only with REDIS_URL; F4 gate (250 ms timeout, 30 s cool-down, in-memory fallback) |
| `apps/backend/src/common/redis/redis.provider.spec.ts` | `453b7fa4..94c9e2c` added | adapt | RED-1 | new | RED-1: covered by degradation-gate.spec.ts, auth-rate-limit.storage.spec.ts, packages/auth/test/rate-limit-storage.test.mjs and a live two-replica run |
| `apps/backend/src/common/redis/redis.provider.ts` | `453b7fa4..94c9e2c` added | in_progress | RED-1 | new | RED-1: registered only with REDIS_URL; F4 gate (250 ms timeout, 30 s cool-down, in-memory fallback) |
| `packages/auth/src/rate-limit-storage.spec.ts` | `453b7fa4..94c9e2c` added | adapt | RED-1 | new | RED-1: covered by degradation-gate.spec.ts, auth-rate-limit.storage.spec.ts, packages/auth/test/rate-limit-storage.test.mjs and a live two-replica run |
| `packages/auth/src/rate-limit-storage.ts` | `453b7fa4..94c9e2c` added | in_progress | RED-1 | new | RED-1: registered only with REDIS_URL; F4 gate (250 ms timeout, 30 s cool-down, in-memory fallback) |
| `apps/backend/src/common/redis/resilient-throttler.storage.spec.ts` | `453b7fa4..94c9e2c` added | in_progress | RED-2 | new | RED-2: wraps @nest-lab/throttler-storage-redis with the F4 gate; falls back to Nest's in-memory store, not fail-open |
| `apps/backend/src/common/redis/resilient-throttler.storage.ts` | `453b7fa4..94c9e2c` added | in_progress | RED-2 | new | RED-2: wraps @nest-lab/throttler-storage-redis with the F4 gate; falls back to Nest's in-memory store, not fail-open |
| `docs/QA-SETUP-CHANGES.md` | `453b7fa4..94c9e2c` added | in_progress | SYNC-1 | new | template-upgrade guidance folded into docs/TEMPLATE-SYNC.md; SYNC-1: folded into 'Taking the next template update' |
| `docs/UPGRADES.md` | `453b7fa4..94c9e2c` added | in_progress | SYNC-1 | new | template-upgrade guidance folded into docs/TEMPLATE-SYNC.md; SYNC-1: folded into 'Taking the next template update' |
| `.github/workflows/ci.yml` | `453b7fa4..94c9e2c` modified | in_progress | SYNC-1/CI-1/CI-3 | new | SYNC-1: Typecheck/Lint/Format jobs (Anton's jobs; template concurrency); CI-1: Unit tests job; E2E-2: Web e2e job; CI-3: all third-party actions SHA-pinned; top-level permissions in every workflow |
| `.github/workflows/codeql.yml` | `453b7fa4..94c9e2c` added | in_progress | SYNC-1/CI-1/CI-3 | new | CI-3: PR and push triggers only (no schedule: GitHub runs schedules only from main); SHA-pinned |
| `.github/workflows/deploy-production.yml` | `453b7fa4..94c9e2c` modified | skip | D10 | n/a | template deployment / template-specific watch |
| `.github/workflows/deploy-staging.yml` | `453b7fa4..94c9e2c` modified | skip | D10 | n/a | template deployment / template-specific watch |
| `.github/workflows/infrastructure.yml` | `453b7fa4..94c9e2c` deleted | skip | D10 | n/a | template deployment / template-specific watch |
| `.github/workflows/picomatch-advisory-watch.yml` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment / template-specific watch |
| `Dockerfile` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/ecs/task-definition-backend-staging.json` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/ecs/task-definition-backend.json` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/ecs/task-definition-web-staging.json` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/ecs/task-definition-web.json` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/monitoring/cloudwatch-alarms.json` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/monitoring/create-alarms.sh` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `aws/setup-guide.md` | `453b7fa4..94c9e2c` deleted | skip | D10 | same path (exists) | template deployment stack |
| `docker-compose.production.yml` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `docker-compose.staging.yml` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `docker-compose.yml` | `453b7fa4..94c9e2c` modified | skip | D10 | same path (exists) | template deployment stack |
| `nginx/certbot/.gitkeep` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `nginx/certs/.gitkeep` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `nginx/nginx.conf` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `nginx/nginx.dev.conf` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `scripts/smoke-tls.sh` | `453b7fa4..94c9e2c` added | skip | D10 | n/a | template deployment stack |
| `apps/backend/src/common/maintenance/expiry-cleanup.service.ts` | `453b7fa4..94c9e2c` added | skip | D13 | n/a | expired-row cleanup on shared tables |
| `apps/backend/src/common/maintenance/expiry-cleanup.spec.ts` | `453b7fa4..94c9e2c` added | skip | D13 | n/a | expired-row cleanup on shared tables |
| `apps/backend/src/common/maintenance/maintenance.module.ts` | `453b7fa4..94c9e2c` added | skip | D13 | n/a | expired-row cleanup on shared tables |
| `apps/web/app/(site)/error.test.tsx` | `453b7fa4..94c9e2c` added | skip | D20 | n/a | UI change deferred (request-id forwarding is in OBS-2) |
| `apps/web/app/(site)/error.tsx` | `453b7fa4..94c9e2c` added | skip | D20 | same path (exists) | UI change deferred (request-id forwarding is in OBS-2) |
| `apps/web/app/global-error.tsx` | `453b7fa4..94c9e2c` added | skip | D20 | n/a | UI change deferred (request-id forwarding is in OBS-2) |
| `apps/web/core/lib/api-error.ts` | `453b7fa4..94c9e2c` added | skip | D20 | same path (exists) | UI change deferred (request-id forwarding is in OBS-2) |
| `apps/web/app/(auth)/auth-pages-analytics.test.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/forgot-password/page.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/layout.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/login/page.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/register/page.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/reset-password/page.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/session/page.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/app/(auth)/verify-email/page.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/core/hooks/use-rate-limit-countdown.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/core/hooks/use-rate-limit-toast.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/core/lib/rate-limit-utils.test.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/core/lib/rate-limit-utils.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/api/better-fetch-rate-limit-mock.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/api/session.hooks.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/api/session.hooks.ts` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/components/password-input.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/components/rate-limit-banner.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/components/server-session.tsx` | `453b7fa4..94c9e2c` deleted | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/forgot-password/api/forgot-password.hooks.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/forgot-password/api/forgot-password.hooks.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/forgot-password/api/forgot-password.schema.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/forgot-password/components/forgot-password-form.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/login/api/login.hooks.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/login/api/login.hooks.ts` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/login/components/login-form.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/login/components/login-form.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/register/api/register.hooks.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/register/api/register.hooks.ts` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/register/components/check-your-email-view.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/register/components/register-form.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/reset-password/api/reset-password.hooks.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/reset-password/api/reset-password.hooks.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/reset-password/api/reset-password.schema.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/reset-password/components/reset-password-form.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/verify-email/api/verify-email.hooks.test.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/verify-email/api/verify-email.hooks.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/verify-email/components/resend-verification-form.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/features/auth/verify-email/components/verify-email-view.tsx` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/services/better-auth/auth-server.test.ts` | `453b7fa4..94c9e2c` added | skip | D21 | n/a | template auth screens / session handling; accounting has its own |
| `apps/web/services/better-auth/auth-server.ts` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/services/better-auth/context/auth-provider.tsx` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/web/services/better-auth/lib/utils.ts` | `453b7fa4..94c9e2c` modified | skip | D21 | same path (exists) | template auth screens / session handling; accounting has its own |
| `apps/backend/Dockerfile` | `453b7fa4..94c9e2c` modified | skip | D22 | same path (exists) | build-cache tweak; Dockerfiles are production paths |
| `apps/web/Dockerfile` | `453b7fa4..94c9e2c` modified | skip | D22 | same path (exists) | build-cache tweak |
| `packages/db/drizzle.config.ts` | `453b7fa4..94c9e2c` modified | skip | D23 | same path (exists) | template schema |
| `packages/db/src/migrations/20260608075354_baseline/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260608075354_baseline/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260608075420_rbac/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260608075420_rbac/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260701101735_broken_maria_hill/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260701101735_broken_maria_hill/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260812004554_curly_peter_quill/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260812004554_curly_peter_quill/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260812014716_wooden_may_parker/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260812014716_wooden_may_parker/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260812043833_hy2_verifications_expiry_idx/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20260812043833_hy2_verifications_expiry_idx/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20261125031718_delete_account_verifications_value_idx/migration.sql` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/migrations/20261125031718_delete_account_verifications_value_idx/snapshot.json` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template schema migrations (shared DB untouched) |
| `packages/db/src/orphaned-user-rows.spec.ts` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template data cleanup / template seed (accounting uses seed:invoicing) |
| `packages/db/src/orphaned-user-rows.ts` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template data cleanup / template seed (accounting uses seed:invoicing) |
| `packages/db/src/schema.ts` | `453b7fa4..94c9e2c` modified | skip | D23 | same path (exists) | template schema |
| `packages/db/src/seed-e2e-users.spec.ts` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template data cleanup / template seed (accounting uses seed:invoicing) |
| `packages/db/src/seed-e2e-users.ts` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template data cleanup / template seed (accounting uses seed:invoicing) |
| `packages/db/src/seed.ts` | `453b7fa4..94c9e2c` added | skip | D23 | n/a | template data cleanup / template seed (accounting uses seed:invoicing) |
| `packages/contracts/package.json` | `453b7fa4..94c9e2c` modified | skip | D24 | same path (exists) | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/common/common.contract.ts` | `453b7fa4..94c9e2c` added | skip | D24 | n/a | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/common/health.contract.ts` | `453b7fa4..94c9e2c` added | skip | D24 | n/a | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/contracts.ts` | `453b7fa4..94c9e2c` modified | skip | D24 | same path (exists) | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/modules/v1/health/health.schema.ts` | `453b7fa4..94c9e2c` modified | skip | D24 | same path (exists) | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/modules/v1/v1.contract.ts` | `453b7fa4..94c9e2c` modified | skip | D24 | same path (exists) | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/utils/dto-generator.ts` | `453b7fa4..94c9e2c` added | skip | D24 | n/a | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/utils/transform.ts` | `453b7fa4..94c9e2c` added | skip | D24 | n/a | template contract refactors (accounting contracts diverged) |
| `packages/contracts/src/utils/types.ts` | `453b7fa4..94c9e2c` added | skip | D24 | n/a | template contract refactors (accounting contracts diverged) |
| `packages/contracts/vitest.config.ts` | `453b7fa4..94c9e2c` added | skip | D24 | n/a | template contract refactors (accounting contracts diverged) |
| `tooling/eslint/next.mjs` | `453b7fa4..94c9e2c` modified | skip | D25 | same path (exists) | accounting tooling already diverged; template change is cosmetic (baseUrl/path.join) |
| `tooling/eslint/package.json` | `453b7fa4..94c9e2c` modified | skip | D25 | same path (exists) | accounting tooling already diverged; template change is cosmetic (baseUrl/path.join) |
| `tooling/typescript/next.json` | `453b7fa4..94c9e2c` modified | skip | D25 | same path (exists) | accounting tooling already diverged; template change is cosmetic (baseUrl/path.join) |
| `.claude/settings.local.json` | `453b7fa4..94c9e2c` modified | skip | D5 | n/a | local editor settings stay untracked/unchanged |
| `.github/workflows/auto-draft-pr-linear.yml` | `453b7fa4..94c9e2c` added | skip | D5 | n/a | Linear not used |
| `.qwen/settings.json.orig` | `453b7fa4..94c9e2c` added | skip | D5 | n/a | stray editor backup file in the template |
| `.vscode/settings.json` | `453b7fa4..94c9e2c` modified | skip | D5 | same path (exists) | local editor settings stay untracked/unchanged |
| `scripts/tickets-to-linear.mjs` | `453b7fa4..94c9e2c` added | skip | D5 | n/a |  |
| `apps/backend/src/common/rbac/privilege-guards.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/common/rbac/rbac-cache.service.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/common/rbac/rbac-cache.service.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/common/rbac/rbac.module.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/common/rbac/rbac.service.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/common/rbac/rbac.service.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/modules/v1/diagnostics/diagnostics.controller.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/diagnostics/diagnostics.module.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/examples.module.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/feature-preview/feature-preview.controller.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/feature-preview/feature-preview.module.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/todos/todos-ownership.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/todos/todos.controller.spec.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/todos/todos.controller.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/todos/todos.module.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/examples/todos/todos.service.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/me/me.controller.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/me/me.controller.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/me/me.module.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/rbac/directory-permission.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/rbac/rbac-admin.service.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/rbac/rbac.controller.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/rbac/rbac.module.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/tickets/tickets.controller.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/tickets/tickets.controller.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/tickets/tickets.module.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/tickets/tickets.service.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/modules/v1/tickets/tickets.service.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC / Sentry diagnostics modules |
| `apps/backend/src/shared/decorators/require-permissions.decorator.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/shared/guards/rbac.guard.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/shared/guards/rbac.guard.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/shared/guards/resolve-request-session.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/shared/guards/session-auth.guard.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/backend/src/shared/guards/session-auth.guard.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template RBAC / session guard; accounting has FreshActorGuard + page grants |
| `apps/web/app/(home)/examples/todos/page.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(home)/layout.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(home)/page.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/(protected)/account/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/(protected)/dashboard/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/(protected)/layout.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/(protected)/submit-ticket/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/(protected)/todos/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/(protected)/user-management/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/dashboard/page.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/layout.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/(site)/privacy/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/layout.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/app/sentry-diagnostics/page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template Sentry diagnostics demo page |
| `apps/web/core/components/feature-preview-badge.test.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/feature-preview-badge.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/page-header.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/sidebar/app-sidebar.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/sidebar/nav-main.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/sidebar/nav-projects.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/sidebar/nav-secondary.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/sidebar/nav-user.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/theme-toggle.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/ui/sidebar.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/components/ui/switch.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/hooks/use-mobile.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/lib/app-config.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/lib/cookie-utils.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/lib/date-transform.ts` | `453b7fa4..94c9e2c` deleted | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/lib/utils.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/core/lib/utils.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/components/app-sidebar.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/components/coming-soon-page.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/components/dashboard-overview.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/components/site-header.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/lib/access.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/lib/access.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/lib/nav-items.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/dashboard/server/get-access.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/legal/privacy-policy.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/sentry-diagnostics/components/sentry-diagnostics-panel.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template Sentry diagnostics demo page |
| `apps/web/features/tickets/api/tickets.hooks.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/tickets/repo-hygiene.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/todos/api/todos.hooks.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/todos/components/add-todo-form.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/todos/components/todo-item.tsx` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/todos/components/todos-list.tsx` | `453b7fa4..94c9e2c` deleted | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/todos/components/todos-view.test.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/todos/components/todos-view.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/api/rbac.hooks.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/components/audit-log-panel.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/components/permission-checklist.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/components/role-form-dialog.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/components/roles-panel.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/components/user-management-view.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/features/user-management/components/users-panel.tsx` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/public/favicon.ico` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/services/orpc/client.ts` | `453b7fa4..94c9e2c` deleted | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/services/orpc/contract-types.ts` | `453b7fa4..94c9e2c` deleted | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `apps/web/services/orpc/orpc-server.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template demo pages, dashboard, sidebar, legal, theme (UI) |
| `packages/auth/src/auth-plugins.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template auth config/cookie policy; accounting has its own (deployment.ts, cookie-isolation tests) |
| `packages/auth/src/config.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template auth config/cookie policy; accounting has its own (deployment.ts, cookie-isolation tests) |
| `packages/auth/src/cookie-domain-schema.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template auth config/cookie policy; accounting has its own (deployment.ts, cookie-isolation tests) |
| `packages/auth/src/cookie-domain-schema.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template auth config/cookie policy; accounting has its own (deployment.ts, cookie-isolation tests) |
| `packages/auth/src/index.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | same path (exists) | template auth config/cookie policy; accounting has its own (deployment.ts, cookie-isolation tests) |
| `packages/contracts/src/modules/v1/examples/feature-preview/feature-preview.contract.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/examples/todos/todos.schema.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/examples/todos/todos.schema.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/examples/v1.example.ts` | `453b7fa4..94c9e2c` modified | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/me/me.contract.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/me/me.schema.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/me/me.schema.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/rbac/rbac.catalog.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/rbac/rbac.contract.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/rbac/rbac.schema.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/tickets/tickets.contract.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/tickets/tickets.schema.test.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/contracts/src/modules/v1/tickets/tickets.schema.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo / RBAC contracts |
| `packages/e2e-web/tests/home.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo journeys |
| `packages/e2e-web/tests/navigation.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo journeys |
| `packages/e2e-web/tests/submit-ticket.spec.ts` | `453b7fa4..94c9e2c` added | skip | D6 | n/a | template demo journeys |
| `apps/backend/src/common/audit/audit.module.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | accounting has its own audit + idempotency |
| `apps/backend/src/common/audit/audit.service.spec.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | accounting has its own audit + idempotency |
| `apps/backend/src/common/audit/audit.service.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | accounting has its own audit + idempotency |
| `apps/backend/src/shared/interceptors/idempotency-key.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | accounting has its own audit + idempotency |
| `apps/backend/src/shared/interceptors/idempotency.interceptor.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | accounting has its own audit + idempotency |
| `apps/backend/src/shared/interceptors/idempotency.spec.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | accounting has its own audit + idempotency |
| `apps/web/app/manifest.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/app/serwist/[path]/route.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/app/sw.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/app/~offline/page.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/components/install-button.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/components/network-status-indicator.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/components/offline-view.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/components/serwist-provider.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/online-manager-bridge.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/rsc-cache.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/rsc-cache.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/sw-exclusions.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/sw-exclusions.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/sw-reload.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/sw-reload.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/sw-rsc-routes.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/sw-update.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/use-install-prompt.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/use-online-status.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/features/pwa/lib/use-online-status.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/public/icons/apple-touch-icon.png` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/public/icons/favicon.ico` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/public/icons/icon-192.png` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/public/icons/icon-512-maskable.png` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/public/icons/icon-512.png` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/public/icons/pwa-source.svg` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/scripts/generate-pwa-icons.mjs` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/cache-identity.test.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/cache-identity.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/cache-persistence.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/cache-persistence.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/paused-mutation-identity.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/paused-mutation-identity.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/persisted-cache-restore.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/persisted-cache-restore.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/provider.tsx` | `453b7fa4..94c9e2c` modified | skip | D7 | same path (exists) | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/query-client.test.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/query-client.ts` | `453b7fa4..94c9e2c` modified | skip | D7 | same path (exists) | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/use-query-loading.test.tsx` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `apps/web/services/tanstack-query/use-query-loading.ts` | `453b7fa4..94c9e2c` added | skip | D7 | n/a | Serwist PWA / cache persistence; accounting has its own offline worker |
| `packages/auth/src/mailer/bool-schema.spec.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/bool-schema.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/reset-error-path.spec.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/send-mail.spec.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/send-mail.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/templates/reset-password-email.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/templates/verification-email.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/transport-factory.spec.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `packages/auth/src/mailer/transport-factory.ts` | `453b7fa4..94c9e2c` added | skip | D8 | n/a | template mailer |
| `scripts/check-public-ids.sh` | `453b7fa4..94c9e2c` added | skip | D9 | n/a |  |
