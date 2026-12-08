# DOMAIN-MODEL — Template sync for Quanby E-Invoicing

This migration changes the codebase, not the business data. It adds **no tables, columns or migrations**. The model below names the concepts, setting keys, headers, files and lifecycle that every ticket shares. Names here are binding: if a ticket needs a key, header or file not listed, add it here in the same PR first.

## Glossary
| Term | Meaning |
|---|---|
| **Template** | `Quanby-IT-Solutions/turbo-template`, branch `dev`. |
| **Template baseline** | The template commit accounting was copied from: `453b7fa4` (12 Feb 2026). |
| **Template head** | The template commit a port is taken from. It is recorded per port item and is currently `94c9e2c`. |
| **Port item** | One template change considered for accounting. It is a row in the sync ledger. |
| **Sync ledger** | `docs/TEMPLATE-SYNC.md`, the table of port items with their status, ticket and template source. |
| **Shared database** | The production `invoicing` Postgres database that accounting shares with the other app. No ticket may write its schema. |
| **Disposable database** | A Postgres container created and owned by the e2e harness (CI service container or `docker run` on a random port), or PGlite, destroyed after the run. The harness container's database is named `invoicing` because the existing demo seeder requires that name; it is safe because the harness never reads a `DATABASE_URL` from `.env` files or the shell. It is the only place where tickets in this package seed, push or run e2e. On-prem bootstrap's own production push is outside this package and untouched. |
| **Protected database** | A database whose name is in `SEED_PROTECTED_DATABASES` (default `invoicing`). |
| **Seed guard** | The check that makes `db:push`, `db:seed`, `db:fresh` and `db:migrate` refuse a protected database or `NODE_ENV=production` (flow F2). It never wraps the production paths (`bootstrap:onprem`, `module-schema`, `apply-custom-migrations`, `start-production.mjs`, `repair:*`). |
| **Default mode** | The app running with none of the new setting keys set. A migration PR in default mode must behave exactly like its own merge base. |
| **Default-mode diff** | SYNC-2's comparison of a migration PR's merge base and head, both in default mode: responses (status, headers, body shape), startup log lines, client chunk list, route list and image builds. It is computed per PR, never frozen, so feature work doesn't make it drift. |
| **Impact class** | A, B, C, D or M, as defined in PRD "Impact classes". Each ticket states its class in the first line of its technical notes. |
| **Client address** | The single IP the backend trusts as the caller's address. It comes from `req.ip` under `TRUSTED_PROXY_CIDRS` and is never taken from the leftmost `X-Forwarded-For` (flow F1). |
| **Request ID** | A correlation ID per request, carried in `X-Request-Id`, logs, error bodies and telemetry. |
| **Redaction class** | A category of sensitive value removed before logging or export (see table below). |
| **Telemetry sink** | Sentry, PostHog or an OTLP collector. Each is off by default. |
| **Counter store** | Where rate-limit and throttle counters live: in-memory by default, Redis when `REDIS_URL` is set. |
| **Page grant** | Accounting's existing access unit: a route path in `user_page_access`, such as `/accounting/sales-invoice`. The migration adds no grants and no permission keys. |
| **Offline worker** | Accounting's service worker at `apps/web/app/offline-worker.js/route.ts`. It stays as is; E2E-3 tests it. |

## Access vocabulary
Accounting authorises by **page grants**, the route paths in `packages/contracts/src/app-routes.ts`, checked by `FreshActorGuard` and `page-access.ts`. It does **not** use `module.submodule.action` keys. No ticket in this package adds or changes a grant. Tickets use persona actors (Developer, Operator, Security reviewer, Mobile user) because the work is infrastructure.

## Entities and relationships (code-level)
```
Template head ──1..*── Port item ──0..1── Ticket (KEY)
                          │
                          └── touches 1..* Accounting file
Request ──1── Request ID ──*── Log line / Error body / Telemetry event
Request ──1── Client address ──*── Rate-limit counter (Counter store)
                                └── security_events.ip_address (existing column)
Telemetry event ──passes through── Redaction (packages/observability) ──> Telemetry sink (if enabled)
Test run ──1── Disposable database ──guarded by── Seed guard
```

## Existing tables touched (no schema change)
| Table | Ticket | Access |
|---|---|---|
| `security_events` (`id`, `user_id?`, `event_type`, `ip_address?`, `terminal_id?`, `occurred_at`, `details`) | AUTH-2 | Only in `AUTH_CLIENT_ADDRESS_MODE=trusted`: changes *which value* is written to `ip_address`. In default mode it is written exactly as today. |
| `users`, `sessions`, `accounts`, `verifications`, `user_page_access` and the demo companies, branches and series | E2E-2, E2E-4 | Seeded only by the existing `seed:invoicing` inside the harness-owned disposable database |
| `sales_invoice`, `sales_invoice_line`, `buyer_invoice_links` | E2E-5 | Written only by the existing invoice API, in a disposable database |
| All tables | DEP-3 | Read by drizzle-kit to prove zero schema diff; never written |

## Port item state machine
```
candidate ──decide──▶ port ──branch──▶ in_progress ──merge──▶ ported ──verify──▶ verified
    │                  │                                                   │
    ├──▶ adapt ────────┘ (same path; the ledger notes what changed)         └──▶ reopened ──▶ in_progress
    └──▶ skip  (terminal; rationale required; the PRD decision ID is cited)
```
- `decide` needs a rationale. `skip` must cite a PRD decision (D5–D25).
- `merge` needs the DoD from PRD.md. `verify` means the acceptance criteria were re-run on `electronic-invoicing` after merge.
- Ledger columns: `item`, `template_source` (commit or path), `status`, `ticket`, `accounting_paths`, `notes`.

## Setting keys (binding names and defaults)
Every default below keeps **today's behaviour**. The "Recommended" column is advice for operators, recorded in `docs/TEMPLATE-SYNC.md`; it is never applied by a ticket.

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

## Headers
| Header | Direction | Rule |
|---|---|---|
| `X-Request-Id` | in and out | **Only when `LOG_FORMAT=json`.** Accept an inbound value only if it matches `^[A-Za-z0-9._-]{8,128}$`; otherwise generate a UUIDv4. Echo it on every response, including auth routes. |
| `x-auth-client-address` | backend-internal | **Only when `AUTH_CLIENT_ADDRESS_MODE=trusted`.** Set by the backend from `req.ip`. Any inbound value is **dropped** first. It is Better Auth's only `ipAddressHeaders` entry. |
| `X-Forwarded-For` | web proxy → backend | **Only when `FORWARD_CLIENT_ADDRESS=true`.** The web proxy sends exactly one hop: the address it trusts (F1). |
| `x-workspace-user-id`, `x-workspace-company-id`, `x-workspace-branch-id` (existing) | client → backend | Unchanged; mobile sends them as the web does (MOB-2). |

## Redaction classes (packages/observability `redaction-manifest.json`)
`credential` (password, secret, token, apiKey, authorization, cookie, set-cookie) · `session` (session_token, buyer-link token, `x-qlegal-api-key`) · `document_url` (signed and PDF URLs, `/buyer-invoice/[token]` paths) · `tax_identity` (tin, tinBranchCode) · `contact` (email, phone, address) · `money_detail` (request and response bodies of invoice, credit and refund endpoints: logged only as a byte count). Whenever structured logs or a telemetry sink is enabled, every class is removed from logs, Sentry events, PostHog properties and OTel attributes. Default mode logs exactly as today.

## Files and packages added
`docs/TEMPLATE-SYNC.md` · `.github/workflows/{ci,codeql,auto-draft-pr,release-changelog,default-mode-diff}.yml` (`default-mode-diff.yml` is SYNC-2's; it is its own workflow so that labelling a PR doesn't re-run CI) · `.github/actions/setup/action.yml` · `.husky/pre-push` · `vitest.config.ts` · `packages/observability/` · `packages/e2e-web/` (including `baseline/`) · `packages/db/src/seed-guard.ts` · `apps/backend/src/common/redis/` · `apps/backend/src/common/filters/client-request-error.ts` · `apps/backend/src/config/{pino-logger,security-headers,otel}.config.ts` · `apps/backend/src/{instrument,telemetry}.ts` · `apps/web/{sentry.server.config,sentry.edge.config}.ts` (new) · `apps/web/{instrumentation,instrumentation-client}.ts` (existing, **edited** additively by OBS-3; current first lines kept) · `packages/auth/src/{secret-schema,origin-list,client-address,safe-database-errors,auth-logger,rate-limit-storage}.ts` · `docker/nginx/trusted-client-address.conf.example` · `scripts/tickets-to-issues.mjs` · `.ruler/` · root `AGENTS.md` · `apps/mobile/` (excluded from `pnpm-workspace.yaml` and `.dockerignore`) · `scripts/check-apk-assets.sh`.

**Never modified by this migration:** `packages/db/src/migrations/**`, `packages/db/src/schema.ts`, `packages/db/src/{bootstrap-onprem,module-schema*,apply-custom-migrations}.ts`, `apps/backend/start-production.mjs`, `docker-compose*.yml`, `docker/nginx/default.conf`, all `Dockerfile`s (except `.dockerignore` additions), `apps/web/AGENTS.md`, `apps/web/app/offline-worker.js/route.ts`, `.vscode/settings.json`, `packages/db/src/{seed-invoicing,invoicing-demo-config,drop}.ts`, the `main` branch, and every existing test file (`scripts/__tests__/**`, `packages/*/test/**`, `apps/backend/**/*.spec.ts`).

## Cross-epic ownership risks
| Shared file | Written by | Ownership rule |
|---|---|---|
| `apps/backend/src/bootstrap.ts` and `config/app.config.ts` (middleware order) | AUTH-2, AUTH-3, API-1, API-3, OBS-1, OBS-4 | **Middleware order is binding** (below). Insert at the named slot only; never move existing middleware. API-1 owns the order comment block. |
| `packages/auth/src/config.ts` | DEP-1, AUTH-1, AUTH-2, AUTH-4, AUTH-5, RED-1 | Each ticket adds a separate module under `packages/auth/src/` and changes `config.ts` only to import it, with a one-line diff per concern. |
| `apps/backend/src/config/env.config.ts`, `packages/auth/src/config.ts` env schema | many | New keys go **only** as listed above, appended in ticket order. |
| `.github/workflows/ci.yml` | SYNC-1 (owner), SYNC-2, CI-*, E2E-2 | SYNC-1 owns the file. Others add a **new job**; they don't edit existing jobs. MOB-1's `Mobile` job is in its own `.github/workflows/mobile.yml`, so its `apps/mobile/**` path filter leaves `ci.yml` untouched. |
| `docs/TEMPLATE-SYNC.md` | every ticket | Edit only your own row(s); add new rows at the bottom. |
| `pnpm-workspace.yaml` catalog, overrides and `packages` list | DEP-1, DEP-2, DEP-3, OBS-*, RED-1, CI-2, MOB-1 | Dependency tickets own versions. Feature tickets add new catalog entries only. MOB-1 adds only `!apps/mobile`. |
| `packages/e2e-web/baseline/` (SYNC-2 script and endpoint list) | SYNC-2 (owner) | Other tickets may only add endpoints to the list, in their own PR. |
| Source-reading tests in `scripts/__tests__` (for example `web-api-proxy.test.mjs`, `abort-signal-compat.test.mjs`, `backend-dev-dependencies.test.mjs`) | accounting team (owner) | Migration tickets must keep them passing **unmodified**. If a test blocks a port, change the port, not the test. |

**Binding middleware order (backend).** In default mode the chain is exactly today's: trust proxy → origin check with the four headers → body parsers → CORS → versioning → Better Auth. New middleware sits at these slots and is **registered only when its flag is on**:
① trust proxy (existing) → ② client-address stamp (AUTH-2, `trusted`) → ③ request ID and pino-http (OBS-1, `json`) → ④ helmet (API-1, `strict`; the existing four header lines stay where they are) → ⑤ origin check with the four headers (existing) → ⑥ auth body cap (AUTH-3, when a limit is set) → ⑦ body parsers (existing), then the client-error handler (API-3, `CLIENT_ERROR_JSON`) → ⑧ CORS (existing) → ⑨ versioning (existing) → ⑩ Better Auth (existing) → ⑪ Nest guards: throttler (API-4, enabled).