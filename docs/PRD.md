# PRD — Port turbo-template changes into Quanby E-Invoicing (`electronic-invoicing`)

**Source repos:** `Quanby-IT-Solutions/accounting@electronic-invoicing` (head `4d83d028`, 5 Dec 2026) · `Quanby-IT-Solutions/turbo-template@dev` (head `94c9e2c`, 7 Dec 2026)
**Template baseline:** accounting was copied from template commit `453b7fa4` (12 Feb 2026). The repos share no git history. The template has 469 commits since the baseline; accounting has 758 of its own.

## Problem
Accounting stopped taking template updates in February. Since then the template has added CI quality gates, auth and API hardening, observability with log redaction, Playwright e2e, dependency security fixes, AI agent rules and the Flutter app. Accounting went its own way on access control, offline capture, deployment and security, and it is running in production on a database it **shares** with another application. A `git merge` cannot work because the repos share no history and accounting's divergent code would be overwritten.

## Goal
Bring the template's newer tooling and capabilities into `electronic-invoicing` **without changing how the running product behaves**. With no new settings applied, every deployment works exactly as it does today. Hardening becomes available as opt-in settings that each deployment turns on when it chooses. Every port is recorded in `docs/TEMPLATE-SYNC.md`.

## Zero-impact rule (applies to every ticket)
1. **Default = today.** With no new environment keys set, responses (status codes, bodies, headers), UI, logs, database and deploy scripts are identical to the PR's own merge base on `electronic-invoicing`. SYNC-2 shows the before/after difference on every migration PR.
2. **Database untouched.** No migration file, no schema diff, no data write. Seed and push run only against disposable databases.
3. **Existing code is kept.** Template code never replaces an accounting file. It is added beside it and wired in behind a flag. Accounting wins every conflict.
4. **Production paths untouched.** `bootstrap-onprem.ts`, `module-schema-command`, `apply-custom-migrations`, `start-production.mjs`, `repair:*`, compose files, `docker/nginx/default.conf` and the Dockerfiles behave as before, and every production image still builds.
5. **No forced churn.** No repo-wide reformat. In-flight branches (Anton's and feature branches) must still merge cleanly.
6. **Every change is reversible.** One concern per PR, revertable on its own; a flag can be switched back without a redeploy of code.

## Impact classes
| Class | Meaning | Tickets |
|---|---|---|
| **A: outside the app** | CI, docs, agent rules, tests and dev tooling. Nothing shipped changes. | SYNC-2, CI-1, CI-2, CI-3, CI-5, CI-8, AGT-1, AGT-2, E2E-2, E2E-3, E2E-4, E2E-5, E2E-6 |
| **B: off by default** | Runtime code is added but stays dormant until a deployment sets a flag. | AUTH-1, AUTH-2, AUTH-3, AUTH-4, AUTH-5, API-1, API-2, API-3, API-4, OBS-1, OBS-2, OBS-3, OBS-4, OBS-5, RED-1, RED-2 |
| **C: developer workflow** | The app is unchanged, but commands or merge rules change for developers. Announce before merging. | SYNC-1, CI-4, CI-6, CI-7, E2E-1 |
| **D: dependency versions** | Library code changes and can't be flagged. Ship one PR at a time with evidence and soak it on staging. | DEP-1, DEP-2, DEP-3 |
| **M: separate app** | Outside the pnpm workspace and Docker context, so web and backend are unaffected. | MOB-1, MOB-2, MOB-3, MOB-4 |

## Primary users
- **Developers** on the e-invoicing team, using AI assistants.
- **Operators** who choose per deployment which hardening to turn on.
- **The mobile team.**
- **Security reviewers**, for VAPT and BIR certification evidence.

## Non-goals
- Turning on any hardening by default. That is a separate operator decision per deployment.
- Replacing the page-grant access model, the idempotency interceptor, the offline worker, CSP, `TRUSTED_PROXY_CIDRS`, the mailer, or the on-prem, hybrid, HA and AWS deployment.
- Porting the template's demo modules, AWS EC2 deploy workflows, Terraform, nginx/certbot stack or `check-public-ids.sh`.
- Any database schema change, migration, push or data repair.
- UI changes: no new error page or copy (the template's `global-error.tsx` is deferred). Mobile invoicing screens.

## Key constraints
- The zero-impact rule above.
- PRs target `electronic-invoicing`, stay small and rebase often.
- Stack stays: pnpm 10 + Turborepo, Next.js 16, NestJS 11, oRPC, Better Auth, Drizzle ORM (beta), Postgres, Flutter.

## Non-functional requirements
- **Timezone:** business dates are Asia/Manila; log and telemetry timestamps are UTC.
- **Security:** when enabled, telemetry is redacted before leaving the process (passwords, tokens, cookies, buyer-link tokens, PDF URLs, TINs, emails). On-prem stays off unless the client agrees.
- **Performance:**
  - In default mode, no measurable change (SYNC-2 latency sample within ±5%).
  - In structured-log mode, under 5 ms p95 added.
  - A hung Redis never blocks a request for more than 1 s.
- **Integrations:** Sentry, PostHog, OTLP and Redis are optional and set only through environment keys. GitHub Actions handles CI, and GitHub Issues holds the tickets.

## Definition of Ready
- The ticket names its template source, its impact class and the accounting files it touches.
- Any new setting key is listed in DOMAIN-MODEL.md with a default equal to today's behaviour.

## Definition of Done
- Code and tests are merged into `electronic-invoicing` and the acceptance criteria pass.
- The SYNC-2 default-mode diff is empty, or every line is explained in the PR.
- Existing tests pass **unmodified**, including the source-reading tests in `scripts/__tests__` (for example `web-api-proxy.test.mjs`, `abort-signal-compat.test.mjs`, `backend-dev-dependencies.test.mjs`).
- `pnpm lint:ws` (sherif, which runs on every install, including Docker builds) passes, so any new workspace package uses catalog versions.
- No file under `packages/db/src/migrations/` changed and the schema diff is empty.
- The production images (`apps/backend`, `apps/web`, `apps/ocr-worker`) build.
- The `docs/TEMPLATE-SYNC.md` row is updated, including the opt-in setting and its recommended value. The PR was reviewed and the docs are updated.

## Decisions made
| # | Decision | Rationale |
|---|---|---|
| D1 | Selective port, not merge | No shared history; a merge would overwrite 758 commits of divergent work. |
| D2 | **Mobile (business):** bring back the Flutter shell outside the pnpm workspace; invoicing screens stay in the mobile backlog | The 5 Dec hand-off asks for a mobile client; keeping it outside the workspace leaves web and backend builds untouched. |
| D3 | **Telemetry (business):** Sentry, PostHog and OTel are ported off by default; on-prem stays off unless the client agrees | Invoice data falls under BIR rules and the Data Privacy Act. |
| D4 | **Redis (business):** optional, in-memory without `REDIS_URL` | Single-backend sites shouldn't need another service. |
| D5 | **Agent rules (business):** restore `.ruler/` and a root `AGENTS.md`; leave `apps/web/AGENTS.md` (written by Next.js) alone; GitHub Issues for tickets | The team builds with AI assistants. |
| D6 | Keep the page-grant access model; add no permission keys; stories use persona actors | Accounting's model already covers more than the template's RBAC. |
| D7 | Skip the template's idempotency, RBAC audit and offline-cache code; port its service-worker **tests** only | Accounting has its own; the tests check it without changing it. |
| D8 | Don't port the template mailer or account deletion | Accounting has its own SMTP; sign-up is disabled and BIR retention applies. |
| D9 | Don't port `check-public-ids.sh` | Accounting's docs cite ticket IDs on purpose. |
| D10 | Don't edit `docker/nginx/default.conf`; ship opt-in nginx snippets as `.example` files | Changing it would alter every deployment on its next rebuild. |
| D11 | The auth secret check only **warns** by default; `AUTH_SECRET_ENFORCE=true` makes it fail | `apps/backend/.env.example` ships `default-secret-for-testing-…`, so failing by default could stop running sites and dev machines. |
| D12 | Global throttler is **off** (`THROTTLE_ENABLED=false`); when on, defaults to 600/min with offline sync, OCR and upload exempt | New 429s would change behaviour; bursts from invoice screens and offline devices are normal. |
| D13 | Leave out the template's expired-row cleanup job | It deletes rows from the shared `verifications` table. |
| D14 | Drizzle upgrade last, with zero-diff proof | It touches the shared database's migration tooling. |
| D15 | Static CI lands non-blocking; required later | Follows Anton's phased plan. |
| D16 | **Zero-impact rule and SYNC-2 before/after diff** against each PR's merge base | Gives proof on every migration PR; a frozen snapshot would drift with feature work and fail unrelated PRs. |
| D17 | Re-apply Anton's CI changes by hand instead of cherry-picking; accounting wins conflicts; leave out the two app-code lint edits | A trial cherry-pick conflicts on `README.md` and `apps/backend/package.json` and would drop `ensure-backend-dev-dependencies.mjs` from `dev`. |
| D18 | The seed guard covers only `db:push`, `db:seed`, `db:fresh` and `db:migrate` against protected database names (default `invoicing`) or production | `bootstrap-onprem.ts` legitimately runs `drizzle-kit push --force` in production and must keep working. |
| D19 | Lint and format become required **on changed files only**; no repo-wide reformat | A repo-wide format would conflict with every in-flight branch. |
| D20 | Defer `global-error.tsx` and visible error references | Both are UI changes and need product sign-off. |
| D21 | Don't port the template's auth screens (forgot, reset and verify password; register; rate-limit banner) or its web session handling | Accounting has its own sign-in, recovery and session-recovery flows; porting would change the UI. |
| D22 | Don't port the template's Dockerfile build-cache and retry tweaks | They only speed builds up, and the Dockerfiles are production paths. Revisit separately if build time matters. |
| D23 | Don't port the template's schema migrations (baseline, RBAC, two `verifications` indexes), `orphaned-user-rows` cleanup, `seed.ts` or `seed-e2e-users.ts` | The shared database stays untouched; accounting's `seed:invoicing` replaces the template seeds. Propose the two indexes to the database owner separately if wanted. |
| D24 | Don't port the template's contract refactors (`dto-generator`, common health contract, todos, me, rbac, tickets) | Accounting's contracts have diverged; the template versions add nothing it uses. |
| D25 | Don't port the template's tooling tweaks (`tooling/eslint/next.mjs`, `tooling/typescript/next.json`) | They are cosmetic (`baseUrl`, `path.join`), and accounting's tooling has already moved on. |
| D26 | **Coverage rule:** every file the template changed between `453b7fa4` and `94c9e2c` (753) is assigned to a ticket or to one of D5–D25 in `docs/TEMPLATE-SYNC.md` | Proves the package takes *all* the template's changes, or records why not. |