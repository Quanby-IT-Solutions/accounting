# TICKETS — Port turbo-template changes into `electronic-invoicing`

Primary build guide. Every PR targets `electronic-invoicing` and follows the **zero-impact rule** (PRD): with no new settings applied, the product behaves exactly as at `4d83d028`, and SYNC-2 checks it by comparing each migration PR with its own merge base. Names come from [DOMAIN-MODEL.md](DOMAIN-MODEL.md); constraints and decisions come from [PRD.md](PRD.md). Template source references point to `Quanby-IT-Solutions/turbo-template@dev` (`94c9e2c`) unless a commit is named.

Create the issues with the template script (ported in CI-5):
`node scripts/tickets-to-issues.mjs docs/TICKETS.md --project <number> --project-owner Quanby-IT-Solutions --dry-run`

## 1. Epic map
| Epic key | Label | Source | Note |
|---|---|---|---|
| SYNC | `template-sync` | PRD Goal, zero-impact rule, D1, D16, D17 | Sync ledger, non-blocking CI, default-mode before/after diff. Walking skeleton. |
| CI | `ci-quality` | PRD D15, D19; template `.github/`, `.husky/`, `vitest.config.ts`, `scripts/tickets-to-issues.mjs` | Tests in CI, supply chain, changed-file gates, ticket→PR flow. |
| DEP | `deps` | PRD D14; template `pnpm-workspace.yaml`, `patches/` | Security bumps one at a time; Drizzle last. |
| AUTH | `auth-hardening` | PRD D11; template `packages/auth/src/*` | Opt-in: secret enforcement, trusted client address, body cap, safe logs, origin diagnostics. |
| API | `api-hardening` | PRD D12; template `apps/backend/src/config/*`, `common/filters/*` | Opt-in: strict headers, docs and health switches, JSON client errors, throttler. |
| OBS | `observability` | PRD D3, D20; template `packages/observability`, `instrument.ts`, web Sentry/PostHog | Redaction plus opt-in structured logs, Sentry, OTel, PostHog. |
| RED | `redis-optional` | PRD D4; template `apps/backend/src/common/redis/*`, `packages/auth/src/rate-limit-storage.ts` | Shared counters only when `REDIS_URL` is set. |
| E2E | `e2e` | PRD D18; template `packages/e2e-web`, `packages/db/src/seed-guard.ts` | Seed guard, Playwright, offline-worker tests (tests only). |
| AGT | `agent-rules` | PRD D5; template `.ruler/`, `AGENTS.md` | Accounting-specific AI agent rules and skills. |
| MOB | `mobile` | PRD D2; template `apps/mobile`; `docs/mobile-app-implementation-handoff.md` | Flutter shell, outside the pnpm workspace. |

## 2. Impact audit (checked twice against `electronic-invoicing@4d83d028` on 7 Dec 2026)
| Class | What changes for the running product | Tickets |
|---|---|---|
| A: outside the app | Nothing: CI, docs, agent rules, tests and dev tooling only | SYNC-2, CI-1, CI-2, CI-3, CI-5, CI-8, AGT-1, AGT-2, E2E-2, E2E-3, E2E-4, E2E-5, E2E-6 |
| B: off by default | Nothing until an operator sets the ticket's flag; the SYNC-2 diff must be empty | AUTH-1 to AUTH-5, API-1 to API-4, OBS-1 to OBS-5, RED-1, RED-2 |
| C: developer workflow | App unchanged; commands or merge rules change (announce first) | SYNC-1 (check-only `lint`/`format`), CI-4, CI-6, CI-7, E2E-1 |
| D: dependency versions | Library code changes; one PR each; empty SYNC-2 diff, e2e, image builds and a staging soak | DEP-1, DEP-2, DEP-3 |
| M: separate app | Nothing for web or backend: outside the pnpm workspace and Docker context | MOB-1 to MOB-4 |

Risks found in the audit and how the tickets now handle them:
- **On-prem setup pushes schema in production.** `bootstrap-onprem.ts` runs `drizzle-kit push --force`, so the seed guard wraps only the four root developer commands (E2E-1, D18).
- **Anton's branch conflicts.** A blind cherry-pick would drop `ensure-backend-dev-dependencies.mjs` from `dev`, so SYNC-1 re-applies his changes by hand (D17).
- **Behaviour-changing defaults.** Secret enforcement, origin normalisation, throttling, strict headers, docs and health trimming, JSON body-parser errors, structured logs and the client-address change were all on by default in the first draft; each is now a flag that defaults to today's behaviour.
- **PDF preview under a strict CSP.** A restrictive CSP on PDF responses can stop the preview from displaying, so the strict header profile exempts `application/pdf` (API-1).
- **Mobile in the workspace.** Inside the pnpm workspace it would join root `turbo` tasks, so it is excluded from the workspace and the Docker context (MOB-1).
- **Repo-wide reformat.** It would conflict with every in-flight branch, so CI-7 checks changed files only (D19).
- **Edits to shared deployment files.** Edits to `docker/nginx/default.conf` and `.env*.example` values, plus install-script allowlisting, are dropped (D10, AUTH-1, CI-3).
- **Root error page.** The template's `global-error.tsx` is a UI change, so it is deferred (D20).
- **A frozen snapshot would drift.** Feature work keeps changing behaviour, so a fixed snapshot would fail unrelated PRs. SYNC-2 now compares each migration PR with its own merge base and never runs on feature PRs.
- **Source-reading tests.** Many `scripts/__tests__` tests read source files. For example, `web-api-proxy.test.mjs` asserts the proxy never forwards `x-forwarded-for`. Ports must keep them passing unmodified (PRD DoD).
- **The demo seeder only accepts `invoicing`.** `pnpm db:seed` is the CAS import (it needs `--cas-backup`), and `seed:invoicing` refuses any database not named `invoicing`. E2E-2 therefore reuses `seed:invoicing` in a harness-owned container that can't reach the shared database, and no new seed code is written.
- **Throttling behind the web proxy.** Browser and server-rendered calls reach the backend from the web container. AUTH-2 now forwards the client address on server-side calls too, and API-4 refuses to turn on unless `trusted` mode is set; otherwise every buyer would share one limit.
- **Husky would block pushes.** The pre-push hook would stop pushes on tests that CI doesn't require yet, so CI-4 now lands after CI-6.
- **Things that only work from `main`.** GitHub runs scheduled workflows and reads Dependabot config only from the default branch (`main`). CodeQL now runs on PRs and pushes instead, and Dependabot is left out.
- **Bot setup for draft PRs.** `auto-draft-pr.yml` needs the org's GitHub App variables, and its base branch changes from `dev` to `electronic-invoicing` (CI-5).
- **Existing web instrumentation files.** `apps/web/instrumentation.ts` and `instrumentation-client.ts` already exist. OBS-3 edits them additively instead of replacing them.
- **Install-time workspace lint.** `pnpm lint:ws` (sherif) runs on every install, including Docker builds, so new packages must pass it (PRD DoD).
- **Better Auth 1.7.13 to 1.7.15.** The release notes show no schema, cookie, session or rate-limit changes. The one behaviour change (`hooks.before` cookies) doesn't apply to accounting's hook (DEP-1).

## 2b. Template change coverage (453b7fa4 → 94c9e2c)
The template changed 753 files after accounting was copied from it. Every one is assigned in the attached `TEMPLATE-SYNC.md` (the ledger seed that SYNC-1 commits), with **0 unassigned**:

| Destination | Files | Where it goes |
|---|---|---|
| Ported by a ticket | 447 | MOB-1 to MOB-4 (174), AGT-1/AGT-2 (82), OBS-1 to OBS-5 (68), E2E-1 to E2E-6 (42), API-1 to API-4 (23), CI-1 to CI-8 and SYNC-1 (25), AUTH-1 to AUTH-5 (17), RED-1/RED-2 (10), DEP-1/DEP-2 (6) |
| Shared wiring files | 25 | `bootstrap.ts`, `env.config.ts`, `app.module.ts`, web `next.config.ts`/`env.ts`, `package.json`, README and similar: only the lines each ticket needs are added, in the DOMAIN-MODEL slot order |
| Skipped, with a PRD decision | 281 | Demo, RBAC and UI pages (D6, 115), Serwist PWA and cache persistence (D7, 46), template auth screens (D21, 42), schema migrations and template seeds (D23, 21), deployment stack (D10, 20), contract refactors (D24, 10), template mailer (D8, 9; mobile account-deletion screens are left out within MOB-1), local settings, Linear and a stray backup file (D5, 5), error page (D20, 4), cleanup job (D13, 3), tooling (D25, 3), Dockerfile tweaks (D22, 2), public-ID check (D9, 1) |

**No accounting file is deleted.** The 14 files the template deleted that still exist in accounting are all skipped. The 28 deletions assigned to tickets are in `.ruler/` and `apps/mobile/`, which accounting no longer has.

The only additions that don't come from the template are the safety measures around the port: the SYNC-2 diff, the changed-files lint script (CI-7), the flags that keep defaults unchanged, and reuse of accounting's own `seed:invoicing`.

## 3. Build order
**Release 1, walking skeleton:** sync ledger, CI, guarded developer database commands, one e2e journey, the default-mode diff, one security bump, agent rules.
1. SYNC-1 Record the template baseline and land non-blocking CI
2. CI-1 Run the existing unit and contract tests in CI
3. E2E-1 Guard developer seed and schema commands against protected databases
4. E2E-2 Add the Playwright package with a sign-in journey in CI
5. SYNC-2 Compare default-mode behaviour before and after each migration PR
6. DEP-1 Bump Better Auth to 1.7.15
7. AGT-1 Restore AI agent rules tailored to accounting

**Release 2, opt-in hardening and logs:**
8. AUTH-1 Validate the auth secret at startup
9. API-1 Add an opt-in strict security-header profile
10. OBS-1 Add the shared redaction package and an opt-in structured log mode
11. AUTH-5 Warn about malformed origin-list entries at startup
12. AUTH-2 Add an opt-in trusted client address for auth rate limits and security events
13. AUTH-3 Add an opt-in auth request body cap
14. AUTH-4 Redact SQL parameters and secrets from auth error logs in structured mode
15. API-2 Add switches to hide API docs and trim public health details
16. API-3 Add an opt-in JSON body for malformed or oversized requests
17. OBS-2 Carry the request ID through the web proxy
18. API-4 Add an opt-in global API throttler
19. DEP-2 Port security overrides, patches and the Next.js 16.4.5 bump
20. CI-2 Add a web unit-test runner
21. CI-3 Harden workflow supply chain and add CodeQL
22. CI-5 Turn tickets into GitHub issues and draft pull requests
23. E2E-3 Prove the offline worker never caches auth or failed responses
24. E2E-4 Assert security headers and workspace cache isolation in the browser
25. E2E-6 Run the existing backend e2e specs in CI
26. AGT-2 Add the template's workflow skills

**Release 3, opt-in telemetry, scale-out, gates, mobile shell:**
27. OBS-3 Add Sentry error reporting, off by default
28. OBS-4 Add OpenTelemetry traces and metrics, off by default
29. OBS-5 Add PostHog analytics and feature flags, off by default
30. RED-1 Share auth rate-limit counters in Redis when configured
31. RED-2 Share throttler counters in Redis and keep health responsive
32. CI-6 Make typecheck and unit tests required checks
33. CI-4 Add a Husky pre-push check
34. CI-7 Require lint and format on changed files only
35. CI-8 Add the release changelog workflow
36. DEP-3 Upgrade drizzle-orm to beta.20 with a zero schema-diff proof
37. E2E-5 Cover the issue-invoice critical journey end to end
38. MOB-1 Restore the Flutter app shell with sign-in against the accounting API
39. MOB-2 Resolve and show the workspace on mobile
40. MOB-3 Port mobile release hardening
41. MOB-4 Add mobile Sentry and PostHog, off by default

## 4. Tickets

---
## Epic: template-sync

**Title:** [SYNC-1] Record the template baseline and land non-blocking CI

**Epic:** `template-sync` · **Also touches:** `ci-quality`

**Problem / context:**
Accounting has no CI and no record of which template changes it holds (PRD Problem, D1, D15). Anton's unmerged `chore/anton/ci-prep` and `chore/anton/ci-static-checks` branches (4 Nov) prepare typecheck, lint and format CI, but they target `staging`. A trial cherry-pick onto `electronic-invoicing` conflicts on `README.md` and `apps/backend/package.json` and would drop `ensure-backend-dev-dependencies.mjs` from `dev` (PRD D17). This slice re-applies them safely as the walking skeleton.

**User story:**
As a developer, I want every PR to `electronic-invoicing` to run typecheck, lint and format checks and to find each template change in one ledger, so that ports are traceable and nothing merges unchecked.

**Acceptance criteria:**
- *Given* a PR into `electronic-invoicing`, *when* it is opened or updated, *then* the `Typecheck`, `Lint` and `Format` jobs run and report pass or fail without blocking the merge.
- *Given* the CI workflow, *when* it runs, *then* it uses no secrets, checks out with `persist-credentials: false`, declares `permissions: contents: read` and never connects to a database.
- *Given* `docs/TEMPLATE-SYNC.md`, *when* a developer opens it, *then* it names baseline `453b7fa4` and head `94c9e2c`, lists one row per port item with status `port`, `adapt` or `skip` (each skip cites its PRD decision), and has an "Opt-in settings" table copied from DOMAIN-MODEL.md.
- *Given* the merged PR, *when* `git diff 4d83d028 -- apps packages` is run, *then* the only changes are `package.json` `scripts` entries and the two `tsconfig`/`eslint` ignore lines. No `.ts` or `.tsx` source file changed, and `apps/backend` `dev` still runs `ensure-backend-dev-dependencies.mjs` first.
- *Given* `pnpm --filter @repo/backend dev`, `pnpm build` and the backend and web Docker images, *when* run after the merge, *then* they behave as before. The README explains that `lint` and `format` now only check, and that `lint:fix` and `format:fix` apply changes.

**In scope:**
- Re-apply by hand (not a blind cherry-pick) the script, `.nvmrc`, `turbo.json` and workflow changes from Anton's four commits (`89889cc0`, `8aee5d4e`, `da537f0c`, `fbd824d9`), crediting Anton with `Co-authored-by`. Resolve every conflict in favour of `electronic-invoicing`.
- `.github/workflows/ci.yml` and `.github/actions/setup/action.yml` triggering on `pull_request` and `push` to `electronic-invoicing`, plus `workflow_dispatch`.
- `docs/TEMPLATE-SYNC.md` ledger with columns `item`, `template_source`, `status`, `ticket`, `accounting_paths`, `notes`, seeded from the attached `TEMPLATE-SYNC.md`. It covers all 753 files the template changed between `453b7fa4` and `94c9e2c`, each assigned to a ticket or a PRD skip decision. README "Template sync" section.
- Fold the template's `docs/UPGRADES.md` guidance into the ledger's "Taking the next template update" section: diff the template from the last recorded head, map every changed file, then port or skip.

**Out of scope:**
- Anton's two app-code lint edits (`company-registered-taxes.tsx`, `repair-legacy-addresses.ts`). They are behaviour-identical but are source changes; CI-7 handles them as changed-file lint.
- Unit test jobs (CI-1); making checks required (CI-6, CI-7); SHA pinning and CodeQL (CI-3).

**Technical notes:**
- Impact: class C (developer commands `lint` and `format` become check-only; `turbo build` no longer runs `^lint`). No shipped runtime change.
- Template source: `.github/workflows/ci.yml` (`changes`/`quality` jobs). Copy its `concurrency` block and `TURBO_TELEMETRY_DISABLED`.
- Tell Anton before merging so his two branches can be closed as superseded.
- Branch-take-over rule: this ticket owns `.github/workflows/ci.yml`. Later tickets add new jobs and don't edit these three (DOMAIN-MODEL ownership table).
- Port-item lifecycle: DOMAIN-MODEL "Port item state machine". Seed every row as `candidate`, then set it to `port`, `adapt` or `skip`.
- No RBAC change. Access vocabulary is untouched (DOMAIN-MODEL "Access vocabulary").

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
none

---

**Title:** [SYNC-2] Compare default-mode behaviour before and after each migration PR

**Epic:** `template-sync` · **Also touches:** `e2e`

**Problem / context:**
The zero-impact rule (PRD, D16) needs proof that, with no new settings, a migration PR changes nothing. Feature work on `electronic-invoicing` keeps legitimately changing behaviour, so a frozen snapshot would drift and fail unrelated PRs. Instead the check compares each PR with **its own merge base**, both run in default mode.

**User story:**
As a tech lead, I want each migration PR to show the default-mode difference between its merge base and its head so that any unintended change to the running product is visible before merge.

**Acceptance criteria:**
- *Given* a PR carrying any epic label from this package (copied from its issue by CI-5) or a manual `workflow_dispatch`, *when* the `Default-mode diff` job runs, *then* it builds the merge base and the head on the e2e stack (E2E-2) and records for each the status code, the response headers (volatile values masked) and the body key shape of every endpoint in the list. It then prints the differences.
- *Given* the same job, *when* it runs, *then* it also compares backend startup log lines (timestamps masked), the `.next/static` client chunk file list, the `next build` route list, `node scripts/check-client-bundle.mjs` results, and whether the `apps/backend`, `apps/web` and `apps/ocr-worker` images build.
- *Given* a migration PR whose diff is not empty, *when* reviewed, *then* the PR description explains every line of the diff; an unexplained diff blocks approval (review checklist, not a branch rule).
- *Given* a PR without a migration label, *when* opened, *then* the job doesn't run, and feature PRs are never slowed or blocked by it.
- *Given* a latency sample of 200 requests to `GET /api/v1/health` and one authenticated invoice-list call, *when* compared, *then* p95 for base and head is reported as information only.

**In scope:**
- `packages/e2e-web/baseline/` (script and endpoint list) and the `Default-mode diff` CI job.
- Endpoint list: `GET /api/v1/health`, `GET /api/v1/docs`, `GET /api/v1/spec.json`, `GET /api/v1/auth/open-api`, `POST /api/v1/auth/sign-in/email` (good and bad), `GET /api/v1/auth/get-session`, one authenticated invoice-list call, `GET /api/v1/einvoice/buyer/{token}`, the PDF preview call, `GET /dashboard`, `GET /offline-worker.js`, malformed JSON, an oversized JSON body, an unknown route, and an unauthenticated protected call.

**Out of scope:**
- Visual screenshots (the zero-impact rule forbids UI changes).
- Blocking or slowing feature PRs.

**Technical notes:**
- Impact: class A (test and CI only).
- Each class B ticket also runs the job with its flag **on** (`workflow_dispatch` input) and attaches that diff, so reviewers see exactly what the flag changes.
- `check-client-bundle.mjs` is the existing forbidden-marker scanner. Run it as is; it doesn't list chunks, so the chunk list comes from `.next/static`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
E2E-2

---

## Epic: ci-quality

**Title:** [CI-1] Run the existing unit and contract tests in CI

**Epic:** `ci-quality`

**Problem / context:**
Accounting has backend Jest specs, `packages/db` and `packages/contracts` `node --test` suites and 112 `scripts/__tests__` tests, but nothing runs them automatically (PRD DoD). The template wires tests through Turborepo `test` and `test:cov` tasks.

**User story:**
As a developer, I want the existing tests to run on every PR so that a port that breaks invoicing logic is caught before merge.

**Acceptance criteria:**
- *Given* a PR, *when* CI runs, *then* a non-blocking `Unit tests` job runs `pnpm turbo run test` (backend Jest, db, contracts, auth) and `node --test scripts/__tests__/*.test.mjs` and reports pass or fail. Nothing is required until CI-6.
- *Given* the job environment, *when* tests run, *then* `DATABASE_URL` is unset or points at PGlite or a service container, and no test opens a connection to any other host.
- *Given* `turbo.json`, *when* `test` runs, *then* it depends on `^build` and `^test`, caches `coverage/**`, and a new `test:cov` task exists (template `turbo.json`).
- *Given* a test that needs a real database and cannot use PGlite, *when* CI runs, *then* it is listed in the job as skipped with a reason in the ledger, not silently dropped.

**In scope:**
- New `Unit tests` job in `ci.yml`.
- `turbo.json` `test` and `test:cov` task changes copied from the template.
- Root `package.json` `test` and `test:cov` scripts.

**Out of scope:**
- Web unit tests (CI-2); backend e2e and Playwright (E2E-2); coverage thresholds as gates (CI-6).

**Technical notes:**
- Impact: class A (CI only).
- Template source: `turbo.json` (`test`, `test:cov`), root `package.json`.
- The backend `test:e2e` (`apps/backend/test/*.e2e-spec.ts`) stays out until E2E-1's seed guard exists.
- PGlite is already a root devDependency (`@electric-sql/pglite`). Reuse `schema-capability.pglite.*` patterns.
- Many `scripts/__tests__` tests read source files and assert their content: `web-api-proxy.test.mjs` asserts the proxy never forwards `x-forwarded-for`, `abort-signal-compat.test.mjs` reads `instrumentation-client.ts`, and `backend-dev-dependencies.test.mjs` reads the backend `dev` script. Once this job exists, every later migration ticket must keep them passing **unmodified**.
- Integration specs that need a real database (for example `historical-invoice.integration.spec.ts`, `packages/db/test/company-setup.integration.ts`) are listed in the ledger and run only in the E2E-2 stack.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-1

---

**Title:** [CI-2] Add a web unit-test runner

**Epic:** `ci-quality`

**Problem / context:**
`apps/web` has no unit-test runner; only node-script tests touch web code. The template adds a root `vitest.config.ts` and `apps/web/vitest.config.ts` with ESM-safe workspace aliases (template commits `7f84310b`, `6f32e63c`).

**User story:**
As a developer, I want to unit-test web hooks and libraries so that offline, workspace and auth client logic has fast tests.

**Acceptance criteria:**
- *Given* `pnpm --filter @repo/web test`, *when* run, *then* Vitest runs with `@repo/contracts`, `@repo/auth` and `@repo/db` aliases resolved and exits 0.
- *Given* the new runner, *when* CI runs, *then* the `Unit tests` job includes the web package.
- *Given* one starter test for `apps/web/features/auth/api/auth-error.ts` (429 and Retry-After handling), *when* it runs, *then* it passes against the current code without changing that file.
- *Given* Node 25, *when* tests run, *then* they don't fail on Node's own `localStorage` (template PR #57 fix ported).

**In scope:**
- `vitest.config.ts` (root), `apps/web/vitest.config.ts`, `apps/web/vitest.setup.ts`, web `test` script.
- One starter test.

**Out of scope:**
- Broad test backfill (owned by later feature work); Playwright (E2E-2).

**Technical notes:**
- Impact: class A (adds a dev-only test runner; `vitest` is a devDependency, so production images are unchanged).
- Template source: `vitest.config.ts`, `apps/web/vitest.config.ts`, `apps/web/vitest.setup.ts`.
- Add `vitest` to the catalog only (DOMAIN-MODEL ownership rule for `pnpm-workspace.yaml`).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
CI-1

---

**Title:** [CI-3] Harden workflow supply chain and add CodeQL

**Epic:** `ci-quality` · **Also touches:** `deps`

**Problem / context:**
The template's CI-6 batch pinned actions to SHAs, scoped permissions and cache keys, and added CodeQL (`.github/workflows/codeql.yml`). Accounting is preparing BIR certification and VAPT evidence (`docs/bir-eis-certification.md`, `scripts/rollout-vapt-fixes.sh`).

**User story:**
As a security reviewer, I want CI to run only pinned actions with least privilege and to scan code with CodeQL so that the pipeline can't be used to tamper with releases.

**Acceptance criteria:**
- *Given* any workflow in `.github/workflows/`, *when* inspected, *then* every third-party `uses:` is pinned to a full commit SHA with a version comment.
- *Given* any workflow, *when* inspected, *then* it declares top-level `permissions` with the minimum needed, and no job has `write-all`.
- *Given* a PR or a push to `electronic-invoicing`, *when* CodeQL runs, *then* it analyses `javascript-typescript` and uploads results to code scanning. There is no `schedule` trigger, because GitHub runs scheduled workflows only from the default branch (`main`), which this migration doesn't change.
- *Given* the root `package.json`, `.pnpmfile.cjs` and `pnpm-workspace.yaml`, *when* this PR merges, *then* they are unchanged. Install-script allowlisting from the template is **not** ported, because it could stop a dependency's build step inside the production images.

**In scope:**
- Pin all actions; add `codeql.yml` (PR and push triggers only).
- Ledger rows.

**Out of scope:**
- `picomatch-advisory-watch.yml` (template-specific). Dependency upgrades (DEP-2).
- Dependabot: GitHub reads `.github/dependabot.yml` only from the default branch (`main`). Adding it there is a team decision outside this package.

**Technical notes:**
- Impact: class A (workflow files only; Dependabot opens PRs, never merges them).
- Template source: commit `d0f15d62` (CI-6 supply-chain batch), `b45cac48`, `.github/workflows/codeql.yml`.
- Edits only `uses:` and `permissions:` lines in jobs owned by others. Note it in the PR per the ownership rule.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
CI-1

---

**Title:** [CI-4] Add a Husky pre-push check

**Epic:** `ci-quality`

**Problem / context:**
The template runs fast checks before push (`.husky/pre-push`). Accounting relies on manual verification commands in its README. The hook must not block anyone's push for checks CI doesn't yet require, so it lands only after CI-6 makes the same checks required and green.

**User story:**
As a developer, I want typecheck and unit tests to run before I push so that I find breakages before CI does.

**Acceptance criteria:**
- *Given* a fresh clone, *when* `pnpm install` runs, *then* Husky installs the `pre-push` hook.
- *Given* a push, *when* the hook runs, *then* it executes `turbo run typecheck test --filter='!@repo/mobile'` and blocks the push on failure.
- *Given* an emergency, *when* the developer pushes with `--no-verify`, *then* the push proceeds and CI still runs.
- *Given* the hook, *when* it runs, *then* it never reads `.env` files or connects to a database.
- *Given* `docker compose build backend web ocr-worker` (no `.git` in the build context), *when* the root install runs `prepare`, *then* it exits 0 and prints nothing that changes the image. The `prepare` script is `husky || true`, so it is a no-op when `.git` or husky is absent.

**In scope:**
- `.husky/pre-push`, `husky` devDependency and `prepare` script, README note.

**Out of scope:**
- Pre-commit lint and format hooks (deferred until CI-7 cleans the errors).

**Technical notes:**
- Impact: class C (a local git hook). The `prepare` script must not affect Docker builds (see acceptance criteria).
- Template source: `.husky/pre-push`, commits `893ab13c`, `9e9c651a`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
CI-6

---

**Title:** [CI-5] Turn tickets into GitHub issues and draft pull requests

**Epic:** `ci-quality` · **Also touches:** `agent-rules`

**Problem / context:**
The template ships `scripts/tickets-to-issues.mjs` and `auto-draft-pr.yml`, which turn a TICKETS.md like this one into labelled issues and open a draft PR when an issue branch is pushed (PRD D5).

**User story:**
As a developer, I want each ticket in this package to become a GitHub issue and each issue branch to open a draft PR so that work is tracked without copy-paste.

**Acceptance criteria:**
- *Given* `docs/TICKETS.md` (this file), *when* `node scripts/tickets-to-issues.mjs docs/TICKETS.md --project <n> --project-owner Quanby-IT-Solutions --dry-run` runs, *then* it lists 41 tickets and their epic labels.
- *Given* the same command without `--dry-run`, *when* run twice, *then* the second run creates no duplicates.
- *Given* a branch created from an issue (`<number>-<slug>`), *when* pushed, *then* `auto-draft-pr.yml` opens a draft PR into `electronic-invoicing` (the template's `--base dev` is changed) that links the issue and copies the issue's labels. Branches not matching `[0-9]+-**` are ignored; none of the 12 current remote branches match.
- *Given* a ticket whose `**Also touches:**` labels share the Epic line, *when* parsed, *then* those labels are applied (fix the template parser's next-line capture and send the fix upstream).

**In scope:**
- `scripts/tickets-to-issues.mjs`, `.github/workflows/auto-draft-pr.yml` (base branch `electronic-invoicing`), `docs/TICKETS.md`, `docs/PRD.md`, `docs/DOMAIN-MODEL.md` committed from this package.
- README "From tickets to pull requests" section.

**Out of scope:**
- Linear sync (`tickets-to-linear.mjs`, `auto-draft-pr-linear.yml`): not used (PRD D5).

**Technical notes:**
- Impact: class A (scripts, workflow and docs only).
- Template source: `scripts/tickets-to-issues.mjs`, `.github/workflows/auto-draft-pr.yml`, README sections "From tickets to pull requests (GitHub Issues)".
- `auto-draft-pr.yml` needs the org's PR bot GitHub App: repo variable `PR_BOT_APP_ID` and secret `PR_BOT_APP_PRIVATE_KEY`, set by an org admin. Without them the job fails harmlessly and no PR is opened.
- Parser bug: the regex `\*\*Also touches:\*\*[^\n]*\n?(.+)` reads the *next* line, so same-line labels are dropped. Capture the same line instead.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-1

---

**Title:** [CI-6] Make typecheck and unit tests required checks

**Epic:** `ci-quality`

**Problem / context:**
SYNC-1 and CI-1 land checks as non-blocking (PRD D15). Once they have been green on `electronic-invoicing` for a week, they should gate merges.

**User story:**
As a developer, I want typecheck and unit tests to block merges so that `electronic-invoicing` stays releasable.

**Acceptance criteria:**
- *Given* branch protection on `electronic-invoicing`, *when* configured, *then* `Typecheck` and `Unit tests` are required status checks.
- *Given* a PR with a failing typecheck, *when* merge is attempted, *then* GitHub blocks it.
- *Given* the template's coverage floor rule, *when* `test:cov` runs, *then* backend coverage thresholds are set at the current measured value, rounded down, and fail on decrease.
- *Given* the change, *when* done, *then* README "Contributing" states which checks are required.
- *Given* `pnpm --filter @repo/web typecheck` has passed on `electronic-invoicing` in CI for a week, *when* this ticket merges, *then* `apps/web/next.config.ts` drops `typescript: { ignoreBuildErrors: true }` (template commit `e68d14dd`), and the web image still builds. If typecheck isn't green, this line is left out and recorded in the ledger.

**In scope:**
- Branch protection settings (applied by a repo admin; the ticket records the exact settings).
- Coverage thresholds in `apps/backend/package.json` Jest config.
- Removing `ignoreBuildErrors` from `apps/web/next.config.ts`, only under the condition above. A web image build will then fail on a type error, which is the point: announce it to the team first.

**Out of scope:**
- Lint and format required (CI-7); e2e required (after E2E-5).
- The other half of template commit `e68d14dd`, which switches env validation in CI from `CI` to an explicit `SKIP_ENV_VALIDATION`. It is left out because it would make every CI job and any `CI=true` build supply full runtime env values; it is recorded in the ledger as `skip` pending a team decision.

**Technical notes:**
- Impact: class C (merge rules change). Agree with the team before applying.
- Template source: README "Coverage thresholds are a floor", commit `76e71bb1`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
CI-1, CI-2

---

**Title:** [CI-7] Require lint and format on changed files only

**Epic:** `ci-quality`

**Problem / context:**
Anton's CI notes say lint and format can't be required until existing errors are cleaned up (PRD D15). A repo-wide reformat would touch almost every file and conflict with every in-flight branch (PRD D19). Checking only the files a PR changes gives the same protection going forward with no churn.

**User story:**
As a developer, I want lint and format enforced on the files I change so that code quality improves without rewriting files I didn't touch.

**Acceptance criteria:**
- *Given* a PR, *when* the `Lint (changed)` and `Format (changed)` jobs run, *then* they check only files added or modified relative to the merge base with `electronic-invoicing`, and fail only on errors in those files.
- *Given* a PR that changes no lintable files, *when* CI runs, *then* both jobs pass.
- *Given* both jobs have been stable for a week, *when* branch protection is updated, *then* they become required. The full-repo `Lint` and `Format` jobs from SYNC-1 stay non-blocking and informational.
- *Given* this ticket's PR, *when* reviewed, *then* it modifies no source file; only workflow and script files change.

**In scope:**
- `scripts/changed-files.mjs` (merge-base diff, filtered by package and extension); two CI jobs; README note.
- Anton's two behaviour-identical lint edits are picked up naturally the next time those files change.

**Out of scope:**
- Any bulk reformat or bulk lint fix (PRD D19).
- New lint rules from the template's tooling (accounting's tooling has already moved past it).

**Technical notes:**
- Impact: class C (merge rules change). No repo-wide reformat (PRD D19).
- Prettier: `prettier --check <files>`. ESLint: run per package with the file list so each package's config applies.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
CI-6

---

**Title:** [CI-8] Add the release changelog workflow

**Epic:** `ci-quality`

**Problem / context:**
Accounting has a product version (`1.0.0`, README) but no generated changelog. The template adds `release-changelog.yml` and `docs/RELEASE-AND-CHANGELOG.md`.

**User story:**
As an operator, I want each tagged release to carry a changelog generated from merged PRs so that on-prem upgrades list what changed.

**Acceptance criteria:**
- *Given* a tag `v1.x.y` on `electronic-invoicing`, *when* pushed, *then* the workflow creates a GitHub release with notes grouped by PR label (epic labels from this package).
- *Given* the workflow, *when* inspected, *then* it uses `contents: write` only on the release job, with SHA-pinned actions.
- *Given* `docs/RELEASE-AND-CHANGELOG.md`, *when* read, *then* it explains how product version, API version and BIR payload profile version differ (README wording kept).

**In scope:**
- `.github/workflows/release-changelog.yml`, `docs/RELEASE-AND-CHANGELOG.md`.

**Out of scope:**
- Deployment workflows (PRD D10).

**Technical notes:**
- Impact: class A (workflow and docs only).
- Template source: commit `693c12d5`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
CI-1

---

## Epic: deps

**Title:** [DEP-1] Bump Better Auth to 1.7.15

**Epic:** `deps` · **Also touches:** `auth-hardening`

**Problem / context:**
Accounting pins `better-auth: 1.7.12`. The template moved to 1.7.15 to clear six advisories (template PR #54) and pinned the Better Auth CLI to the same version (PR #56).

**User story:**
As a security reviewer, I want the auth library on the patched release so that known advisories are closed before certification.

**Acceptance criteria:**
- *Given* `pnpm-workspace.yaml`, *when* updated, *then* `better-auth` is `1.7.15` and a catalog entry `auth: 1.7.15` pins the CLI.
- *Given* `pnpm auth:generate`, *when* run, *then* it produces **no** schema change against `packages/db/src/schema.ts` (diff is empty).
- *Given* the existing auth tests (`packages/auth/test/*.test.mjs`, `auth-security.spec.ts`, `auth-options.spec.ts`), *when* run, *then* they pass.
- *Given* a manual check in a local stack, *when* signing in with password and with two-factor and signing out, *then* the cookie names (`quanby-accounting.session_token` and its secure variant) are unchanged and existing sessions stay valid.
- *Given* the SYNC-2 default-mode diff, *when* run on this PR, *then* it is empty, and E2E-2 passes.

**In scope:**
- Catalog bump, lockfile, `@thallesp/nestjs-better-auth` compatibility check.

**Out of scope:**
- Other dependency changes (DEP-2); config changes (AUTH-*).

**Technical notes:**
- Impact: class D (library version). Ship alone, revertible, soak on staging for 2 working days before production.
- Template source: PRs #54, #56.
- Release-note review (done while writing this package): 1.7.13 to 1.7.15 list no schema, cookie, session or rate-limit changes. The one behaviour change, "headers and cookies set by a non-returning `hooks.before` are no longer dropped" (#12145), doesn't affect accounting, because its `hooks.before` in `packages/auth/src/config.ts` sets no headers or cookies. Re-check the package CHANGELOGs in the PR.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `sessions`, `accounts`, `verifications`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-1, SYNC-2

---

**Title:** [DEP-2] Port security overrides, patches and the Next.js 16.4.5 bump

**Epic:** `deps`

**Problem / context:**
The template carries about 20 `pnpm.overrides` for advisories (ws, cross-spawn, multer, body-parser, glob, dompurify and others) and local patches (`glob@13.0.7`, `glob@10.5.0`, `deepmerge@4.3.1`), and runs Next 16.4.5. Accounting has a shorter list and a `braces` patch, and runs Next 16.4.1.

**User story:**
As a security reviewer, I want `pnpm audit` to show no high or critical advisories so that the VAPT evidence pack is clean.

**Acceptance criteria:**
- *Given* `pnpm audit --prod` before and after, *when* compared, *then* the after-count of high and critical advisories is 0, or each remaining one is listed with a reason in the ledger.
- *Given* each template override, *when* applied, *then* it is added only if accounting's lockfile actually resolves a vulnerable version, and only within the same major version. Accounting entries that are already newer (for example `ws`, `uuid`) are kept.
- *Given* each override group's PR, *when* the SYNC-2 diff and E2E-2 run, *then* the diff is empty, E2E-2 passes, and the three production images build.
- *Given* `next` 16.4.5, *when* `pnpm --filter @repo/web build` runs, *then* it succeeds and the offline-worker route and PDF preview still work in a manual check.
- *Given* the accounting `braces@3.0.3` patch, *when* done, *then* it is kept unless the advisory is fixed upstream.

**In scope:**
- `pnpm-workspace.yaml` overrides and `patchedDependencies`, `patches/*.patch`, `next` catalog bump, lockfile.

**Out of scope:**
- Sentry packages (OBS-3); drizzle (DEP-3); `@types/mssql`/`mssql` removals unless accounting resolves them.

**Technical notes:**
- Impact: class D (library versions). One PR per override group, each revertible; soak on staging.
- Template source: `pnpm-workspace.yaml` overrides block, `patches/`, PRs #58, #75, #76.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
DEP-1, CI-1

---

**Title:** [DEP-3] Upgrade drizzle-orm to beta.20 with a zero schema-diff proof

**Epic:** `deps`

**Problem / context:**
Accounting pins `drizzle-orm 1.0.0-beta.9-e89174b`; the template runs `1.0.0-beta.20`. Accounting's custom migration tooling (`apply-custom-migrations.ts`, `schema-push-filters.ts`, `module-schema.ts`) runs against a **shared** database, so this upgrade is last and needs proof (PRD D14).

**User story:**
As an operator, I want the ORM upgraded only with proof that it changes nothing in the shared schema so that the other application keeps working.

**Acceptance criteria:**
- *Given* a disposable database built from the current schema, *when* `drizzle-kit generate` runs after the upgrade, *then* it produces no new migration (empty diff), and the PR attaches the command output.
- *Given* `drizzle-kit push --dry-run` (or `--verbose` with `strict`) against a disposable copy, *when* run, *then* it reports no statements.
- *Given* the full unit, contract and backend e2e suites, *when* run on a disposable database, *then* they pass.
- *Given* the PR, *when* reviewed, *then* no file under `packages/db/src/migrations/` changed.

**In scope:**
- `drizzle-orm` and `drizzle-kit` catalog bumps; API changes in query code (for example relational query v2 typing) without behaviour change.

**Out of scope:**
- Any schema or migration change (PRD constraint); running anything against the shared database.

**Technical notes:**
- Impact: class D (library version). Last of the dependency changes; soak on staging.
- Risky flow **F8 Zero-diff upgrade**: build a disposable database from `schema.ts` with the *old* version, upgrade, run generate/push dry-run, and expect zero statements. If not zero, stop and record the diff in the ledger (`reopened`).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for all tables in `packages/db/src/schema.ts` (read-only). If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
DEP-2, CI-1, E2E-1

---

## Epic: agent-rules

**Title:** [AGT-1] Restore AI agent rules tailored to accounting

**Epic:** `agent-rules`

**Problem / context:**
The template's `.ruler/` rules and `AGENTS.md` (commit `6492d4b`) generate instructions for Claude Code, Copilot, Cursor, Gemini and Qwen. Accounting deleted them in the 22 Oct cleanup, and its rules about the shared database, money and dates aren't written down anywhere an AI assistant reads (PRD D5).

**User story:**
As a developer using an AI assistant, I want the assistant to load accounting's rules automatically so that generated code follows the same constraints a reviewer checks.

**Acceptance criteria:**
- *Given* `pnpm dlx @intellectronica/ruler apply`, *when* run, *then* it generates agent files from `.ruler/`, and `AGENTS.md` is committed at the repo root.
- *Given* `.ruler/project-rules.md`, *when* read, *then* it states the accounting rules: never write the shared database schema or run seed or push against it; money as decimal strings (P05); Asia/Manila business dates (P06); server-allocated invoice numbers (P07); workspace headers (P02); page-grant access with no new permission keys; offline scope (P12).
- *Given* generated per-agent files, *when* committed, *then* `.claude/settings.local.json` and other local settings are in `.gitignore`.
- *Given* `ruler apply`, *when* run, *then* `apps/web/AGENTS.md` (written by `next dev`) and `.vscode/settings.json` are unchanged. `ruler.toml` turns off MCP propagation and lists only root-level output files.
- *Given* the template's web, backend, packages, co-locate-types and no-barrel-files rules, *when* ported, *then* any rule that contradicts accounting's current code is edited to match accounting, with the reason noted.

**In scope:**
- `.ruler/` (rules only), `AGENTS.md`, `.gitignore` entries, README "AI agent rules" section.
- The template's `.claude/agents/*` (backend-developer, code-reviewer, devops-infra, fullstack-developer, web-frontend-developer), edited to cite accounting's rules. The template's `flutter-expert` agent comes back only with MOB-1.

**Out of scope:**
- Workflow skills (AGT-2); mobile rules (MOB-1 adds `mobile-rules.md`).

**Technical notes:**
- Impact: class A (agent instruction files only).
- Template source: `.ruler/*.md`, `.ruler/ruler.toml`, `.ruler/AGENTS.md`, README "AI agent rules".
- Cite `docs/mobile-app-implementation-handoff.md` §3 (P01–P15) as the source of shared rules.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
none

---

**Title:** [AGT-2] Add the template's workflow skills

**Epic:** `agent-rules`

**Problem / context:**
The template ships agent skills (planning-and-task-breakdown, test-driven-development, verification-before-completion, systematic-debugging, code-review-and-quality, spec-driven-development, nestjs-framework, vercel-react-best-practices, tailwind-shadcn) under `.ruler/skills/`.

**User story:**
As a developer using an AI assistant, I want the same workflow skills the template team uses so that assistants plan, test and verify consistently across Quanby repos.

**Acceptance criteria:**
- *Given* `.ruler/skills/`, *when* ruler applies, *then* each skill is available to the configured agents.
- *Given* the `verification-before-completion` skill, *when* read, *then* its verification commands are replaced with accounting's README "Verification" commands.
- *Given* the skills folder, *when* inspected, *then* no skill instructs running `db:push`, `db:seed` or `db:fresh` without the E2E-1 guard.

**In scope:**
- Copy the skills; edit the commands to fit accounting.

**Out of scope:**
- The `grilling` skill and any skill tied to template demo modules.

**Technical notes:**
- Impact: class A (agent instruction files only).
- Template source: `.ruler/skills/*`, commit `4de93498`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
AGT-1

---
## Epic: auth-hardening

**Title:** [AUTH-1] Validate the auth secret at startup

**Epic:** `auth-hardening`

**Problem / context:**
`BETTER_AUTH_SECRET` is `z.string()` in both `packages/auth/src/config.ts` and `apps/backend/src/config/env.config.ts`, and `apps/backend/.env.example` ships `default-secret-for-testing-change-in-production`. The template fails closed (`packages/auth/src/secret-schema.ts`, commit `5d69f755`). Failing by default could stop running sites and dev machines, so accounting warns by default and fails only when opted in (PRD D11).

**User story:**
As an operator, I want a clear startup warning about a missing, placeholder or weak auth secret, and the option to refuse startup, so that I can find and fix forgeable-session risks on my schedule.

**Acceptance criteria:**
- *Given* `AUTH_SECRET_ENFORCE` unset and a missing, placeholder (`default-secret`, `replace-me`, `changeme`, `your-secret`, `<`, case-insensitive) or shorter-than-32-character secret, *when* the backend or web starts, *then* it **starts as today** and logs one warning naming the problem (never the value) and the fix.
- *Given* a real secret of 32+ characters, *when* starting, *then* no warning is logged, and startup output is unchanged (SYNC-2 diff empty).
- *Given* `AUTH_SECRET_ENFORCE=true` and a missing or placeholder secret, *when* starting, *then* the process exits 1 before listening, with the same message.
- *Given* `@repo/auth` and the backend, *when* validating, *then* both import the same `secret-schema.ts`, and unit tests cover every case in both modes.

**In scope:**
- `packages/auth/src/secret-schema.ts` (+ spec), used in both env schemas; `AUTH_SECRET_ENFORCE`.
- `docs/authentication.md`: "Checking and rotating the auth secret" (rotation signs everyone out; plan a window).

**Out of scope:**
- Editing any `.env*.example` value or any deployment's secret (operator tasks).

**Technical notes:**
- Impact: class B. Off by default (warning only).
- Template source: `packages/auth/src/secret-schema.ts`, README "Generating BETTER_AUTH_SECRET".
- Risky flow **F5 Secret check**: classify the secret as ok, short, placeholder or missing. In warn mode, log and continue. In enforce mode, placeholder or missing → `process.exit(1)` before `listen`, and short → warn. Why risky: the wrong severity either leaves sessions forgeable or stops production on upgrade.
- CI keeps `skipValidation` exactly as today (`CI` or lint lifecycle).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
DEP-1, SYNC-2

---

**Title:** [AUTH-5] Warn about malformed origin-list entries at startup

**Epic:** `auth-hardening` · **Also touches:** `api-hardening`

**Problem / context:**
`docs/authentication.md` documents that a wrong `CORS_ORIGINS` or `BETTER_AUTH_TRUSTED_ORIGINS` entry (trailing slash, `/api` path) causes `Request origin is not permitted`. The template parses both lists once (`packages/auth/src/origin-list.ts`). To keep behaviour identical, accounting only diagnoses and never rewrites or rejects entries.

**User story:**
As an operator, I want startup to tell me which origin entries can never match so that I can fix sign-in errors without guessing.

**Acceptance criteria:**
- *Given* an entry with a trailing slash, path, query or no scheme, *when* starting, *then* one warning per entry names it and shows the corrected origin. The entry is used **exactly as today** (not normalized, not removed).
- *Given* only well-formed entries (including the production values in `docs/authentication.md`), *when* starting, *then* nothing is logged.
- *Given* the origin check in `app.config.ts`, CORS and Better Auth `trustedOrigins`, *when* compared before and after, *then* the accepted and rejected origins are identical (unit test over a table of inputs).
- *Given* any input, *when* parsed, *then* startup never fails because of this check.

**In scope:**
- `packages/auth/src/origin-list.ts` (+ spec) as a diagnostic called at startup in backend and auth.

**Out of scope:**
- Changing how lists are split or matched.

**Technical notes:**
- Impact: class B. Diagnostic only; the accepted-origin behaviour is unchanged.
- Template source: `packages/auth/src/origin-list.ts`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
AUTH-1

---

**Title:** [AUTH-2] Add an opt-in trusted client address for auth rate limits and security events

**Epic:** `auth-hardening` · **Also touches:** `api-hardening`

**Problem / context:**
`extractRequestIp` in `packages/auth/src/config.ts` takes the **leftmost** `X-Forwarded-For`, which the caller controls. `docker/nginx/default.conf` appends to it, and the web proxy (`apps/web/app/api/v1/[...path]/route.ts`) forwards no client address. So `security_events.ip_address` can be spoofed, and the sign-in limit can be bypassed or shared. The template keys on one trusted header (commits `1b45ba9b`, `466df922`, PR #40). Accounting adds it as a mode an operator switches on.

**User story:**
As an operator, I want to switch sign-in limits and security events to the real client address so that brute-force attempts are throttled and evidence is trustworthy, without changing deployments that haven't opted in.

**Acceptance criteria:**
- *Given* `AUTH_CLIENT_ADDRESS_MODE` unset (`legacy`) and `FORWARD_CLIENT_ADDRESS` unset, *when* any request runs, *then* the recorded IP, rate-limit keys and responses are unchanged (SYNC-2 diff empty), and the existing `web-api-proxy.test.mjs` assertion that the proxy never forwards `x-forwarded-for` passes unmodified.
- *Given* `trusted` mode with a correct `TRUSTED_PROXY_CIDRS` and `FORWARD_CLIENT_ADDRESS=true`, *when* a request arrives with a forged `X-Forwarded-For: 1.2.3.4`, *then* `security_events.ip_address` holds the address nginx saw.
- *Given* `trusted` mode, *when* one client fails sign-in 11 times in 60 s, *then* the 11th gets 429, and another client in the same window is not limited.
- *Given* `trusted` mode, *when* an inbound `x-auth-client-address` header arrives, *then* it is dropped before Better Auth runs. A client-supplied `X-Forwarded-For` is never forwarded by the web proxy; it forwards only the single address set by the gateway snippet.
- *Given* `trusted` mode with `NODE_ENV=production` and an empty `TRUSTED_PROXY_CIDRS`, *when* starting, *then* one warning explains that limits will be shared.

**In scope:**
- `packages/auth/src/client-address.ts`; the mode switch in auth config (`legacy` keeps today's `extractRequestIp` and Better Auth defaults).
- A backend middleware at slot ②, registered only in `trusted` mode.
- Behind `FORWARD_CLIENT_ADDRESS`: web proxy forwarding, plus the same header on server-side backend calls (`services/orpc/orpc-server.ts` link and `services/better-auth/auth-server.ts` `getSession`), so server-rendered requests aren't all keyed to the web container.
- `docker/nginx/trusted-client-address.conf.example` (real-IP and overwrite-XFF snippet); `docs/onpremise.md` and `docs/hybrid-targets.md` "Enabling trusted client address" steps.

**Out of scope:**
- Editing `docker/nginx/default.conf` or any compose file (PRD D10); Redis counters (RED-1); the API throttler (API-4).

**Technical notes:**
- Impact: class B. Off by default (`legacy`).
- Risky flow **F1 Client address resolution** (when `trusted`):
  1. Browser → external proxy → gateway nginx using the `.example` snippet (`set_real_ip_from` the external proxy; XFF = `$remote_addr`) → Next proxy forwards XFF = the one address it trusts → backend `trust proxy` = `TRUSTED_PROXY_CIDRS` (web and gateway containers).
  2. Slot ② sets `x-auth-client-address = req.ip`; Better Auth `advanced.ipAddress.ipAddressHeaders = [that header]`.
  3. Failure branch: an untrusted hop or empty CIDRs → `req.ip` = container address, so limits are shared (warned).
  4. Why risky: each hop can silently widen or narrow who shares a limit bucket, differently per deployment target.
- Better Auth `/get-session` stays exempt (existing `customRules`).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `security_events`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
AUTH-5, API-1

---

**Title:** [AUTH-3] Add an opt-in auth request body cap

**Epic:** `auth-hardening`

**Problem / context:**
Auth routes accept JSON up to the global `express.json` limit (2 MB). Other content types reach Better Auth bounded only by nginx's 25 MB `client_max_body_size`. The template caps auth bodies (`apps/backend/src/common/auth-body-limit.ts`, PR #37).

**User story:**
As an operator, I want to cap auth request bodies when I choose so that sign-in can't be used to exhaust memory.

**Acceptance criteria:**
- *Given* `AUTH_BODY_LIMIT_BYTES` unset, *when* any auth request runs, *then* the middleware is not registered, and behaviour is unchanged (SYNC-2 diff empty).
- *Given* `AUTH_BODY_LIMIT_BYTES=102400`, *when* a POST to `/api/v1/auth/*` exceeds it (any content type), *then* the backend returns 413 without calling Better Auth.
- *Given* the limit is set, *when* normal sign-in, two-factor and password-change bodies are posted, *then* they succeed unchanged.
- *Given* the limit is set, *when* a request is rejected, *then* one log line records the status, the type `entity.too.large` and the request ID if structured logging is on, and no body content.

**In scope:**
- `apps/backend/src/common/auth-body-limit.ts` (+ spec) at slot ⑥, registered only when the key is set; limited to the versioned auth paths.

**Out of scope:**
- Changing the 2 MB API JSON limit or upload limits.

**Technical notes:**
- Impact: class B. Off by default.
- Template source: `apps/backend/src/common/auth-body-limit.ts`, `config/body-limits.spec.ts`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
API-1, OBS-1

---

**Title:** [AUTH-4] Redact SQL parameters and secrets from auth error logs in structured mode

**Epic:** `auth-hardening` · **Also touches:** `observability`

**Problem / context:**
When an auth database query fails, Better Auth and Drizzle can log the SQL with its parameters (emails, tokens, hashes). The template wraps the auth logger and sanitizes database errors (`packages/auth/src/safe-database-errors.ts`, `auth-logger.ts`, PR #66). In accounting this applies when `LOG_FORMAT=json` (OBS-1), so default logging stays as today.

**User story:**
As a security reviewer, I want failed auth queries in structured logs to show the error class and request ID only so that enabling structured logs never exports credentials or personal data.

**Acceptance criteria:**
- *Given* `LOG_FORMAT` unset, *when* auth runs or fails, *then* auth logging is exactly as today (Better Auth `logger` option untouched).
- *Given* `LOG_FORMAT=json` and a forced database failure during sign-in (test double), *when* logged, *then* the line has the error code and `requestId` and no SQL parameter values.
- *Given* `LOG_FORMAT=json` and a password-reset failure, *when* logged, *then* the log has no token or email. The API response body is unchanged from today.
- *Given* the specs, *when* run, *then* they cover the `credential`, `session` and `contact` redaction classes.

**In scope:**
- `packages/auth/src/safe-database-errors.ts`, `packages/auth/src/auth-logger.ts` (+ specs), wired in only when `LOG_FORMAT=json`.

**Out of scope:**
- Backend request logging (OBS-1); Sentry scrubbing (OBS-3); any change to response bodies.

**Technical notes:**
- Impact: class B. Active only with `LOG_FORMAT=json`.
- Template source: listed files; PR #66. Reuse `packages/observability` redaction.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
OBS-1

---

## Epic: api-hardening

**Title:** [API-1] Add an opt-in strict security-header profile

**Epic:** `api-hardening`

**Problem / context:**
`configureBodyParser` in `apps/backend/src/config/app.config.ts` sets four headers inside the origin-check middleware. The template uses `helmet` first so every response gets a full set (`config/security-headers.config.ts`, commit `995ad448`). A restrictive CSP on PDF responses can stop the PDF from displaying (Firefox's built-in viewer applies the response CSP), so the strict profile must exempt PDFs.

**User story:**
As an operator, I want to switch on a strict security-header profile when I'm ready so that VAPT header findings close without risking today's PDF preview.

**Acceptance criteria:**
- *Given* `SECURITY_HEADERS_PROFILE` unset (`current`), *when* any response is inspected, *then* its headers are unchanged (SYNC-2 diff empty), and the four existing header lines stay where they are.
- *Given* `strict`, *when* a JSON API, 4xx/5xx or Better Auth response is inspected, *then* it also has `Cross-Origin-Resource-Policy: same-site` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'`, with the existing four headers unchanged.
- *Given* `strict`, *when* a PDF response (`Content-Type: application/pdf`) is served, *then* it gets no CSP, and preview renders in Chrome, Firefox and Safari through the web app (E2E-4 assertion).
- *Given* `strict` and `ENABLE_HSTS=true`, *when* served, *then* `Strict-Transport-Security: max-age=31536000; includeSubDomains` is added. It is never added in `current`.
- *Given* `bootstrap.ts`, *when* read, *then* a comment block documents the binding middleware order (DOMAIN-MODEL).

**In scope:**
- `helmet` dependency; `apps/backend/src/config/security-headers.config.ts` (+ spec) registered at slot ④ only in `strict`; profile and HSTS keys; the order comment block.
- `apps/backend/src/config/scalar-bundle.ts` (+ spec): serve the Scalar docs UI from the local package bundle, so the docs page's strict CSP needs no CDN and docs also work on offline on-prem servers. Used only in `strict`; `current` serves docs exactly as today.
- Port `test/api-docs-csp.e2e-spec.ts`, running with `strict` on.

**Out of scope:**
- The web `next.config.ts` CSP (unchanged); nginx headers; changing the four existing header lines.

**Technical notes:**
- Impact: class B. Off by default (`current`).
- Template source: `security-headers.config.ts`, `bootstrap.ts`.
- This ticket owns the middleware-order comment block (DOMAIN-MODEL ownership table).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-2

---

**Title:** [API-2] Add switches to hide API docs and trim public health details

**Epic:** `api-hardening`

**Problem / context:**
`setupSwagger` (`/api/v1/docs`, `spec.json`) and the Better Auth `/open-api` endpoint are always on, and `GET /api/v1/health` returns `version`, `environment` and `moduleSchema` to anyone. The template gates docs (`ENABLE_API_DOCS`) and trims health disclosure (commit `c4290c65`). Accounting adds both as switches that default to today.

**User story:**
As an operator, I want to turn off API docs and trim the public health body in production when I choose so that attackers get less reconnaissance.

**Acceptance criteria:**
- *Given* `ENABLE_API_DOCS` and `HEALTH_DETAILS` unset, *when* `/api/v1/docs`, `spec.json`, `/api/v1/auth/open-api` and `/api/v1/health` are requested, *then* the responses are unchanged (SYNC-2 diff empty).
- *Given* `ENABLE_API_DOCS=false`, *when* any docs or spec route is requested, *then* the response is 404.
- *Given* `HEALTH_DETAILS=minimal`, *when* `GET /api/v1/health` is called, *then* the body has `status`, `timestamp` and `checks.database.status` only, and the HTTP status code is the same as in `full` mode.
- *Given* `HEALTH_DETAILS=minimal`, *when* the existing consumers run, *then* they pass unchanged. These are the backend healthcheck in `docker-compose.yml` (`wget --spider`, status only), plus `scripts/rollout-vapt-fixes.sh` and `scripts/restore-production-login.sh`, which read `checks.database.status`, a field kept in `minimal`.

**In scope:**
- Two env keys; gates in `bootstrap.ts`/`swagger.config.ts` and `auth.config.ts`; health service shaping.

**Out of scope:**
- Changing the health contract schema. Fields are omitted only in `minimal`, and `moduleSchema` is already optional in `health.schema.ts`. Mark `version` and `environment` optional in the same PR if the contract test needs it, without changing `full` output.

**Technical notes:**
- Impact: class B. Off by default.
- Template source: `config/env.config.ts` (`isApiDocsEnabled`), `docs-page.ts`, commit `c4290c65`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-2

---

**Title:** [API-3] Add an opt-in JSON body for malformed or oversized requests

**Epic:** `api-hardening`

**Problem / context:**
Body-parser errors are raised by raw Express middleware registered in `app.config.ts`, before Nest's `HttpExceptionFilter`. Today they likely return Express's default response (status 400 or 413, non-JSON body). SYNC-2 records the actual output. The template classifies them into the standard JSON error (`common/filters/client-request-error.ts`, PRs #32 and #34).

**User story:**
As a client developer, I want malformed and oversized requests answered in the standard JSON error shape when enabled so that every API error parses the same way.

**Acceptance criteria:**
- *Given* `CLIENT_ERROR_JSON` unset, *when* malformed JSON or an over-2 MB body is posted, *then* status, headers and body are unchanged (SYNC-2 diff empty).
- *Given* `CLIENT_ERROR_JSON=true` and malformed JSON, *when* posted, *then* the response is 400 with the standard `{ statusCode, code, message }` body, without stack traces.
- *Given* `CLIENT_ERROR_JSON=true` and a body over 2 MB, *when* posted, *then* the response is 413 with the standard body.
- *Given* either mode, *when* an unknown server error is thrown, *then* `http-exception.filter.ts` handling is unchanged.

**In scope:**
- `apps/backend/src/common/filters/client-request-error.ts` (+ spec); an Express error middleware registered after the body parsers only when enabled.

**Out of scope:**
- Changing `describeApiError` mappings.

**Technical notes:**
- Impact: class B. Off by default.
- Template source: `common/filters/client-request-error.ts`, `http-exception.filter.ts`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
OBS-1

---

**Title:** [API-4] Add an opt-in global API throttler

**Epic:** `api-hardening`

**Problem / context:**
Accounting rate-limits only Better Auth routes. The template adds `@nestjs/throttler` globally with a strict tier. Public buyer-link endpoints (`/einvoice/buyer/{token}`) are guessable surfaces, and offline sync reconnect bursts must never be throttled (PRD D12).

**User story:**
As an operator, I want to switch on per-client API throttling, with a strict tier on public buyer links, so that token guessing and floods are slowed without hurting staff work.

**Acceptance criteria:**
- *Given* `THROTTLE_ENABLED` unset, *when* the app runs, *then* the throttler guard is not registered, and no route can return a 429 that it couldn't return today (SYNC-2 diff empty).
- *Given* `THROTTLE_ENABLED=true` but `AUTH_CLIENT_ADDRESS_MODE` isn't `trusted`, *when* starting, *then* the throttler stays off and one warning explains why. Otherwise every browser request through the web proxy would share one key, and buyers would be throttled together.
- *Given* `THROTTLE_ENABLED=true`, *when* one client address sends more than `THROTTLE_LIMIT` (600) requests in 60 s to authenticated routes, *then* further requests get 429 with `Retry-After`.
- *Given* enabled, *when* one address exceeds 10 requests in 60 s to `GET /api/v1/einvoice/buyer/{token}` or `/pdf`, *then* it gets 429.
- *Given* enabled, *when* `/api/v1/einvoice/offline-serial-sync`, `/api/v1/einvoice/offline-blocks`, `/api/v1/ocr/*`, `/api/v1/upload/*` and `/api/v1/health` are called in bursts, *then* they are not throttled.
- *Given* enabled, *when* the web app receives 429, *then* the existing Retry-After handling in `auth-error.ts`/session recovery shows the wait message, with no new UI.

**In scope:**
- `ThrottlerModule` (in-memory) registered only when enabled; a guard keyed on `req.ip`; `@SkipThrottle` on exempt routes; a strict decorator on buyer endpoints; env keys.

**Out of scope:**
- Redis storage (RED-2).

**Technical notes:**
- Impact: class B. Off by default.
- Template source: `app.module.ts` throttler block, `shared/guards/throttler-proxy.guard.ts`, `shared/decorators/strict-throttle.decorator.ts`, commit `1b45ba9b`.
- Depends on AUTH-2 `trusted` mode for per-client keys; this is enforced at startup (see acceptance criteria).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
AUTH-2, API-3

---

## Epic: observability

**Title:** [OBS-1] Add the shared redaction package and an opt-in structured log mode

**Epic:** `observability`

**Problem / context:**
The backend logs through Nest's default `Logger`, with no request ID and no central redaction. Operators read this output with `docker compose logs` (`docs/onpremise.md`). The template adds `packages/observability` (redaction manifest, `redact()`), `nestjs-pino` and request IDs (PRs #67, #38). Accounting adds them behind `LOG_FORMAT=json` and adds its own classes (TINs, buyer-link tokens, PDF URLs).

**User story:**
As an operator, I want to switch to one JSON log line per request with a request ID and no sensitive values so that I can trace a failed invoice post without exposing data.

**Acceptance criteria:**
- *Given* `LOG_FORMAT` unset (`nest`), *when* the backend starts and serves requests, *then* log output and response headers are unchanged (SYNC-2 diff empty) (no `X-Request-Id`, same startup lines).
- *Given* `LOG_FORMAT=json`, *when* any API request completes (including auth routes), *then* exactly one JSON line has `requestId`, method, route template, status and duration, and the response has `X-Request-Id`.
- *Given* `json` mode and an inbound `X-Request-Id` matching `^[A-Za-z0-9._-]{8,128}$`, *when* received, *then* it is reused. Otherwise a UUIDv4 is generated.
- *Given* `json` mode, *when* a request carries a cookie, authorization header, password, buyer token or TIN, *then* each value is logged as `[redacted]`. Invoice, credit and refund bodies are logged as a byte count only.
- *Given* `json` mode, *when* existing `new Logger(...)` calls run, *then* they log through pino with no changes to those modules.

**In scope:**
- `packages/observability` (`redaction.ts`, `redaction-manifest.json`, `analytics-scrub.ts` + specs) with accounting classes.
- `apps/backend/src/config/pino-logger.config.ts`; `LoggerModule` and `pino-http` at slot ③ registered only in `json` mode; `LOG_FORMAT`, `LOG_LEVEL`.

**Out of scope:**
- Web proxy request ID (OBS-2); Sentry, OTel and PostHog (OBS-3 to OBS-5).

**Technical notes:**
- Impact: class B. Off by default (`nest`).
- Template source: `packages/observability/*`, `config/pino-logger.config.ts`, `config/request-id.spec.ts`.
- `apps/backend/Dockerfile` uses `turbo prune @repo/backend`, so the new workspace package is included automatically. The production image builds must still pass (SYNC-2).
- Risky flow **F7 Redaction before export**: every sink (logs, Sentry, PostHog, OTel) calls the same `redact()`. Keys matching a manifest class are replaced; unknown nested payloads on money endpoints are dropped, not passed through. Why risky: one missed path leaks personal data to a third party.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
API-1

---

**Title:** [OBS-2] Carry the request ID through the web proxy

**Epic:** `observability`

**Problem / context:**
The Next proxy (`apps/web/app/api/v1/[...path]/route.ts`) forwards a fixed header list without `X-Request-Id`, so support can't match a browser error to a backend log line in structured mode. Showing a reference to users is a UI change, so it is behind a flag. The template's `global-error.tsx` is deferred (PRD D20).

**User story:**
As a support engineer, I want the browser's API calls to carry the same request ID as the backend log so that I can find a failing request from the network tab, and optionally from the error toast.

**Acceptance criteria:**
- *Given* the backend in `nest` mode, *when* a browser API call is proxied, *then* the request and the responses are unchanged (SYNC-2 diff empty) (no request ID header added).
- *Given* the backend in `json` mode, *when* a call is proxied, *then* the proxy forwards an inbound `X-Request-Id` if valid and returns the backend's `X-Request-Id` to the browser.
- *Given* `NEXT_PUBLIC_SHOW_ERROR_REFERENCE` unset, *when* an API 5xx toast appears, *then* it is unchanged.
- *Given* `NEXT_PUBLIC_SHOW_ERROR_REFERENCE=true`, *when* an API 5xx toast appears, *then* it adds one line, "Reference: <first 8 characters>".

**In scope:**
- `x-request-id` added to `FORWARDED_REQUEST_HEADERS` (passed through only if present); the reference line behind the flag.

**Out of scope:**
- `global-error.tsx` and any new error page (PRD D20); Sentry capture (OBS-3).

**Technical notes:**
- Impact: class B. Off by default. Forwarding a header the backend ignores in `nest` mode changes nothing.
- Template source: `core/lib/api-error.ts`.
- Keep the proxy-loop guard and `PROXY_HOP_HEADER` intact.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
OBS-1

---

**Title:** [OBS-3] Add Sentry error reporting, off by default

**Epic:** `observability` · **Also touches:** `deps`

**Problem / context:**
The template reports backend and web errors to Sentry with request-ID tagging (`instrument.ts`, `sentry-exception.filter.ts`, web `sentry.*.config.ts`). Accounting has none. Per PRD D3 it is off unless a deployment enables it. When off, the build and bundle must be unchanged.

**User story:**
As an operator of a cloud deployment, I want server and browser errors reported to Sentry with the request ID when I enable it so that I learn about failures before users report them.

**Acceptance criteria:**
- *Given* `SENTRY_ENABLED` and `NEXT_PUBLIC_SENTRY_ENABLED` unset, *when* the apps are built and run, *then* `next.config.ts` is not wrapped with `withSentryConfig`, no file in `.next/static` contains `sentry`, and no request goes to any Sentry host. The SYNC-2 diff shows only the server-side no-op hook.
- *Given* both enabled with DSNs, *when* a 5xx occurs, *then* one event arrives tagged `request_id`, passed through `redact()` (no cookies, tokens, TINs or bodies).
- *Given* enabled, *when* a 4xx client error occurs, *then* no event is sent.
- *Given* enabled, *when* source maps upload, *then* it happens only if `SENTRY_AUTH_TOKEN` is set in CI, and maps aren't served publicly.

**In scope:**
- `@sentry/nestjs`, `@sentry/nextjs` catalog entries; `apps/backend/src/instrument.ts` (loaded only when enabled), `config/sentry-request-id.ts`, `common/filters/sentry-exception.filter.ts` (registered only when enabled).
- Web: **edit** the existing `instrumentation.ts` (keep `await import("@/services/orpc/orpc-server")` first and unchanged) and `instrumentation-client.ts` (keep `installAbortSignalCompatibility()` first; `abort-signal-compat.test.mjs` must pass unmodified). Add Sentry calls behind a dynamic import only when enabled.
- New `sentry.server.config.ts` and `sentry.edge.config.ts`; conditional `withSentryConfig`; `docs/sentry.md` with the on-prem consent rule.

**Out of scope:**
- `global-error.tsx` (PRD D20); the template's `/sentry-diagnostics` page.

**Technical notes:**
- Impact: class B. Off by default.
- Template source: listed files, `docs/sentry.md`, commit `88a9d765`.
- Risky flow F7 applies (`beforeSend` → `redact()`).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
OBS-1, OBS-2

---

**Title:** [OBS-4] Add OpenTelemetry traces and metrics, off by default

**Epic:** `observability`

**Problem / context:**
The template exports backend traces and metrics over OTLP with Postgres instrumentation (PRs #65, #72; `telemetry.ts`, `config/otel-config.ts`). Invoice posting, PDF preparation and BIR paths are unmeasured.

**User story:**
As an operator, I want request and database spans exported to our collector when I enable it so that I can see where invoice posting spends its time.

**Acceptance criteria:**
- *Given* `OTEL_ENABLED` unset, *when* the backend runs, *then* no OTel package is loaded (`main.ts` imports `telemetry.ts` only when enabled), and the SYNC-2 diff is empty.
- *Given* `OTEL_ENABLED=true` and `OTEL_EXPORTER_OTLP_ENDPOINT`, *when* a request runs, *then* an HTTP span with child `pg` spans is exported, with `service.name` = `OTEL_SERVICE_NAME`.
- *Given* enabled, *when* `pg` spans are exported, *then* `db.statement` carries no bind values.
- *Given* enabled and an unreachable collector, *when* requests run, *then* latency is unaffected (async batch export), and drops are logged at most once per minute.

**In scope:**
- `apps/backend/src/telemetry.ts`, `config/otel-config.ts` (+ spec), env keys, `docs/opentelemetry.md`.

**Out of scope:**
- Web tracing; dashboards.

**Technical notes:**
- Impact: class B. Off by default.
- Template source: listed files, `docs/opentelemetry.md`. Risky flow F7 applies to span attributes.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
OBS-1

---

**Title:** [OBS-5] Add PostHog analytics and feature flags, off by default

**Epic:** `observability`

**Problem / context:**
The template adds PostHog analytics and server-evaluated feature flags on web and backend, with a first-party `/ingest` proxy and analytics scrubbing (PR #64; `common/analytics/*`, `core/lib/posthog-*.ts`). Accounting has no feature-flag mechanism for gradual rollouts.

**User story:**
As a product owner of a cloud deployment, I want anonymised usage analytics and server-side feature flags when enabled so that we can roll out invoicing changes gradually and measure use.

**Acceptance criteria:**
- *Given* `POSTHOG_ENABLED` and `NEXT_PUBLIC_POSTHOG_ENABLED` unset, *when* the apps run, *then* no PostHog script loads, no file in `.next/static` contains `posthog`, `/ingest` returns 404, `FeatureFlagsService.isEnabled()` returns the code default, and the SYNC-2 diff is empty.
- *Given* both enabled, *when* a signed-in user views pages, *then* events carry only hashed user and company IDs, with properties passed through `analytics-scrub` (no emails, TINs, amounts or invoice numbers).
- *Given* enabled, *when* `/buyer-invoice/[token]` pages are visited, *then* no analytics fire.
- *Given* enabled and PostHog slow or down, *when* a flag is evaluated, *then* the code default returns within 500 ms.

**In scope:**
- Backend `common/analytics/*`; web `core/lib/posthog-*.ts` (dynamic import only when enabled); `app/ingest` route; env keys; `docs/posthog.md`.

**Out of scope:**
- Any specific feature flag or dashboard; any change to the offline worker (if `/ingest` needs a worker exemption, raise a separate ticket).

**Technical notes:**
- Impact: class B. Off by default.
- Template source: listed files, `docs/posthog.md`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
OBS-1

---

## Epic: redis-optional

**Title:** [RED-1] Share auth rate-limit counters in Redis when configured

**Epic:** `redis-optional` · **Also touches:** `auth-hardening`

**Problem / context:**
Better Auth's rate-limit counters are in-memory per process, so several backend replicas multiply the sign-in limit. The template stores them in Redis with a resilient fallback (`packages/auth/src/rate-limit-storage.ts`, PR #59). Per PRD D4, Redis is optional.

**User story:**
As an operator running several backend replicas, I want sign-in limits shared across replicas so that the limit means the same thing however many instances run.

**Acceptance criteria:**
- *Given* `REDIS_URL` unset, *when* the backend starts, *then* no Redis client is created, Better Auth rate limiting is configured exactly as today, and the SYNC-2 diff is empty.
- *Given* `REDIS_URL` set and two replicas, *when* one client fails sign-in 11 times across both, *then* the 11th gets 429.
- *Given* Redis hangs or is down, *when* a sign-in arrives, *then* the counter operation times out within 250 ms and falls back to in-memory for that request, and a warning is logged at most once per minute.
- *Given* keys, *when* written, *then* they are prefixed with `REDIS_KEY_PREFIX` (`qeinvoicing`) and expire with the window.

**In scope:**
- `apps/backend/src/common/redis/{redis.module,redis.provider}.ts`, `packages/auth/src/rate-limit-storage.ts` (+ specs); `rateLimit.customStorage` wiring only when `REDIS_URL` is set; env keys; docs.

**Out of scope:**
- Throttler storage (RED-2); sessions in Redis (not wanted); adding Redis services to any compose file.

**Technical notes:**
- Impact: class B. Off by default.
- Template source: listed files, PRs #59 and #68.
- Risky flow **F4 Resilient counter store**: try Redis with a timeout. On timeout or error, use in-memory and mark it degraded; retry Redis after a cool-down. Failure branch: never throw to the caller. Why risky: a hung Redis would otherwise hang every sign-in (the template's PR #68 incident).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
AUTH-2

---

**Title:** [RED-2] Share throttler counters in Redis and keep health responsive

**Epic:** `redis-optional` · **Also touches:** `api-hardening`

**Problem / context:**
API-4's throttler counts in memory. With replicas it should share counters, and a hung Redis must not hang requests or the health check (template PR #68, `resilient-throttler.storage.ts`).

**User story:**
As an operator, I want API throttling shared across replicas without Redis becoming a single point of failure so that scale-out doesn't weaken limits or availability.

**Acceptance criteria:**
- *Given* `REDIS_URL` unset, *when* running, *then* the throttler (if enabled) uses in-memory storage, the health body has no `redis` entry, and the SYNC-2 diff is empty.
- *Given* `REDIS_URL` set and `THROTTLE_ENABLED=true`, *when* two replicas serve one client, *then* the 600/min limit is enforced in total.
- *Given* `REDIS_URL` set and Redis blackholed, *when* `GET /api/v1/health` is called, *then* it answers within 1 s, the overall status stays `ok` while the database is up, and `checks.redis.status: "down"` appears only in `HEALTH_DETAILS=full`.
- *Given* Redis blackholed, *when* API requests arrive, *then* p95 latency rises by no more than 300 ms and no request fails because of Redis.

**In scope:**
- `@nest-lab/throttler-storage-redis`, `common/redis/resilient-throttler.storage.ts` (+ spec), a health Redis check with timeout (only when `REDIS_URL` is set).

**Out of scope:**
- Adding Redis to any compose file (documented as optional only).

**Technical notes:**
- Impact: class B. Off by default.
- Template source: `common/redis/resilient-throttler.storage.ts`, `app.module.ts` throttler block, PR #68. Risky flow F4 applies.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
RED-1, API-4

---
## Epic: e2e

**Title:** [E2E-1] Guard developer seed and schema commands against protected databases

**Epic:** `e2e` · **Also touches:** `deps`

**Problem / context:**
The root `db:seed` script runs `push` and then `seed`, and `db:fresh`, `db:push` and `db:migrate` exist. Pointed at the shared `invoicing` database by a developer or AI assistant, they could alter or reseed data the other application uses. The template added a seed guard (`packages/db/src/seed-guard.ts`, commit `7fab5ac8`). Production paths legitimately push schema (`bootstrap-onprem.ts` runs `drizzle-kit push --force`; `start-production.mjs` runs `module-schema-command`), so the guard must never touch them (PRD D18).

**User story:**
As a tech lead, I want the developer database commands to refuse protected or production databases so that no developer or AI assistant can change the shared database by accident.

**Acceptance criteria:**
- *Given* a database name not in `SEED_PROTECTED_DATABASES` (default `invoicing`) and `NODE_ENV` not `production`, *when* `pnpm db:push`, `db:seed`, `db:fresh` or `db:migrate` runs, *then* it behaves exactly as today.
- *Given* the target database name is protected, or `NODE_ENV=production`, *when* any of those four commands runs, *then* it exits 1 before any write, with a message naming the database and the override.
- *Given* `SEED_ALLOW_PROTECTED_DATABASE` equals the exact protected name, *when* the command runs, *then* it proceeds and logs one line with the OS user, database name and command.
- *Given* `pnpm --dir packages/db bootstrap:onprem`, `module-schema`, `apply-custom-migrations`, `repair:*`, `scripts/import-4m-client.mjs`, `scripts/setup-onprem.sh`, `scripts/upgrade-module-schema.sh` and `apps/backend/start-production.mjs`, *when* run as documented today, *then* they behave exactly as before. A test asserts that none of them import `seed-guard`.
- *Given* `packages/db/test/`, *when* run, *then* the tests cover every branch with no real database.

**In scope:**
- `packages/db/src/seed-guard.ts` (+ test).
- A thin wrapper so only the four **root** scripts `db:push`, `db:seed`, `db:fresh` and `db:migrate` call the guard first, for example `"db:push": "node scripts/guard-db.mjs && turbo -F @repo/db push"`.
- README notes; AGT-1 rule cross-reference.

**Out of scope:**
- `packages/db` scripts called directly by production paths, and `drizzle.config` (must stay untouched).
- Any authorized import or repair script; e2e seed data (E2E-2).

**Technical notes:**
- Impact: class C. Developers targeting `invoicing` with the four root commands now need the explicit override; everything else is unchanged.
- The documented operations use `pnpm --filter @repo/db ...` (`docs/cas-invoice-seed.md`, `docs/invoicing-client-branches.md`) and already carry their own `--apply --expected-database` or `assertInvoicingDemoTarget` checks, so they are unaffected. Package-level `push`, `fresh` and `drop` stay unguarded by design (zero-impact rule); this is recorded in the ledger as a known gap.
- Risky flow **F2 Seed guard**: parse the database name from `DATABASE_URL` without connecting, check `NODE_ENV`, check the protected list, then run the command or exit. Failure branch: any check fails → exit 1, nothing written. Why risky: it is the one barrier between a wrong `.env` and the other application's data, and it must not stop on-prem installs, which push schema in production by design.
- Template source: `packages/db/src/seed-guard.ts`, commit `7fab5ac8`, PR #52 (soft skip).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `sessions`, `accounts`, `verifications`, `user_page_access`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-1

---

**Title:** [E2E-2] Add the Playwright package with a sign-in journey in CI

**Epic:** `e2e` · **Also touches:** `ci-quality`

**Problem / context:**
Accounting has `@playwright/test` (for PDF rendering) but no browser e2e suite. The template's `packages/e2e-web` runs Playwright against a seeded disposable database in CI (PRs #20, #41). Accounting already maintains an additive demo seeder, `pnpm --filter @repo/db seed:invoicing --credentials-file PATH`. It creates two client companies, admins, head-office staff and branch staff, and refuses any database not named `invoicing` (`assertInvoicingDemoTarget`). Reusing it means no new seeding code.

**User story:**
As a developer, I want a browser test to sign in and reach the invoice workspace on every PR so that auth and shell regressions are caught.

**Acceptance criteria:**
- *Given* a CI run, *when* the `Web e2e` job starts, *then* it starts a throwaway Postgres container whose database is named `invoicing`. It runs `pnpm --filter @repo/db push` and `pnpm --filter @repo/db seed:invoicing --credentials-file <temp file>` against it, builds and starts the backend and web, and runs Playwright Chromium.
- *Given* the e2e harness, *when* it starts, *then* it creates and owns the database container itself (CI service container, or `docker run` on a random local port) and never reads `DATABASE_URL` from any `.env` file or the shell, so it can't reach the shared database.
- *Given* the seeded North client administrator (from the credentials file), *when* `auth.spec.ts` signs in with email and password, *then* the browser lands on `/dashboard` with the company and branch shown, and the session cookie is HttpOnly.
- *Given* wrong credentials, *when* submitted, *then* `auth-negative.spec.ts` sees the generic error and no session cookie.
- *Given* a failure, *when* the job ends, *then* the Playwright report is uploaded as an artifact, with no secrets in it.
- *Given* local use, *when* `E2E_NO_WEBSERVER=1`, *then* the suite reuses running servers, per README.

**In scope:**
- `packages/e2e-web` (config, fixtures, global setup and teardown, `auth.spec.ts`, `auth-negative.spec.ts`, `authenticated.spec.ts`).
- Harness-owned database lifecycle (start, push, demo seed, stop); credentials read from the temp file and never logged or uploaded.
- New `Web e2e` job in `ci.yml`; `turbo.json` `test:e2e` `passThroughEnv`.

**Out of scope:**
- Offline-worker tests (E2E-3); header and isolation tests (E2E-4); invoice journey (E2E-5).

**Technical notes:**
- Impact: class A (test package and CI only; `packages/e2e-web` is a dev-only workspace package that `turbo prune @repo/backend` and `@repo/web` exclude).
- Template source: `packages/e2e-web/*`, `ci.yml` `Web e2e auth` job, `docs/CRITICAL-JOURNEYS.md`. The template's `seed-e2e-users.ts` is **not** ported; accounting's `seed:invoicing` replaces it.
- `seed:invoicing` is existing code and is used unchanged. Package-level `push` is not wrapped by the E2E-1 guard, which covers only the root scripts.
- The auth secret is generated per run (`openssl rand -base64 32`), so no placeholder secret is used even after AUTH-1 lands.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `accounts`, `user_page_access`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
E2E-1, CI-1

---

**Title:** [E2E-3] Prove the offline worker never caches auth or failed responses

**Epic:** `e2e` · **Also touches:** `observability`

**Problem / context:**
The template found real service-worker bugs: token responses cached, 5xx navigations cached, RSC error payloads cached (PRs #46, #47, #48; `sw-*.spec.ts`). Accounting's own offline worker (`apps/web/app/offline-worker.js/route.ts`) is kept (PRD D7), but nothing tests it for these cases.

**User story:**
As a security reviewer, I want browser tests proving the offline worker never stores auth, buyer-link or failed responses so that a shared device can't replay another user's session or a broken page.

**Acceptance criteria:**
- *Given* a signed-in session with the worker active, *when* `/api/v1/auth/*` and `/api/v1/einvoice/buyer/*` responses pass through, *then* none appear in any Cache Storage entry.
- *Given* the backend returns 5xx for a navigation, *when* the page is reloaded after recovery, *then* the fresh page is served, not the error.
- *Given* sign-out, *when* complete, *then* the workspace-namespaced caches and drafts for that user are cleared or unreadable, per handoff P03.
- *Given* any failing case, *when* found, *then* that test is marked `test.fixme` with a link to a **new** ticket for the fix, and the ledger records it. This PR doesn't change the worker.

**In scope:**
- `packages/e2e-web/tests/offline-worker-*.spec.ts`.

**Out of scope:**
- Any change to `apps/web/app/offline-worker.js/route.ts` (a fix becomes its own ticket with product sign-off); replacing the worker with Serwist (PRD D7).

**Technical notes:**
- Impact: class A (tests only).
- Risky flow **F6 Worker caching**: request → worker strategy → cache-put allowed only for 2xx, same-origin, non-auth, non-buyer, prepared shell assets. Failure branch: any other response is network-only. Why risky: cached auth or tenant data on shared terminals crosses users.
- Template source: `packages/e2e-web/service-worker.ts`, `tests/sw-token-exclusion.spec.ts`, `sw-navigation-5xx.spec.ts`, `sw-rsc-error-cache.spec.ts`.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
E2E-2

---

**Title:** [E2E-4] Assert security headers and workspace cache isolation in the browser

**Epic:** `e2e` · **Also touches:** `api-hardening`

**Problem / context:**
API-1 changes header plumbing, and the workspace model (company and branch headers, P02 and P03) is the core tenant boundary. The template's `security-headers.authenticated.spec.ts` and `cache-isolation.authenticated.spec.ts` show the pattern.

**User story:**
As a security reviewer, I want browser tests proving headers stay set and one user's workspace data never shows for another so that tenant isolation regressions fail CI.

**Acceptance criteria:**
- *Given* an authenticated page and API call, *when* responses are inspected, *then* the API-1 header set is present and the invoice PDF preview still renders in its frame.
- *Given* the North administrator signs out and the South administrator signs in on the same browser, *when* South opens the invoice list, *then* no North invoice numbers, customers or PDFs appear, including from React Query or the worker cache.
- *Given* a staff user assigned to branch X, *when* they set `x-workspace-branch-id` to branch Y manually, *then* the API denies the request (403) and the UI shows the denied state.

**In scope:**
- Two specs using the demo seed's North and South companies and the North branch staff user (`branch-1@north.demo.quanby.example`).

**Out of scope:**
- Fixing isolation bugs that aren't found (none are assumed).

**Technical notes:**
- Impact: class A (tests only).
- Template source: `tests/security-headers.authenticated.spec.ts`, `tests/cache-isolation.authenticated.spec.ts`.
- Reuse the existing `FreshActorGuard` and `company-branch-scope.ts`; tests only.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `accounts`, `user_page_access` (read only; data comes from the existing demo seed). If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
E2E-2, API-1

---

**Title:** [E2E-5] Cover the issue-invoice critical journey end to end

**Epic:** `e2e`

**Problem / context:**
The template's `docs/CRITICAL-JOURNEYS.md` asks "if this broke in production, would it be an emergency?" For accounting, that is creating, posting and viewing an invoice PDF, plus buyer-link access.

**User story:**
As a developer, I want the issue-invoice journey covered in CI so that a port can't break the product's core flow unnoticed.

**Acceptance criteria:**
- *Given* the demo seed's North Trading Demo company with its seeded branch series, *when* the test creates a draft invoice with one line, *then* totals match the server values exactly (string compare, P05). If the demo seed leaves setup incomplete, the test completes it through the existing setup screens, never by direct database writes.
- *Given* the draft, *when* posted, *then* it receives a server-allocated number in the branch series, and its status shows issued.
- *Given* the issued invoice, *when* the PDF is opened, *then* it renders with the same number, either immediately or after the preparation status completes.
- *Given* a buyer link for that invoice, *when* opened in a fresh context, *then* only that invoice is visible, and the link returns 404 after expiry (clock-controlled).
- *Given* `docs/CRITICAL-JOURNEYS.md`, *when* updated, *then* it lists sign-in, issue invoice, PDF, buyer link and credit memo (the last marked not yet covered).

**In scope:**
- `packages/e2e-web/tests/issue-invoice.spec.ts`, `docs/CRITICAL-JOURNEYS.md`. No change to `seed-invoicing.ts`.

**Out of scope:**
- Credit-memo journey; BIR submission (gated).

**Technical notes:**
- Impact: class A (tests only).
- PDF preparation needs Playwright Chromium on the backend (README). The CI job installs it.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `sales_invoice_line`, `buyer_invoice_links`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
E2E-2

---

**Title:** [E2E-6] Run the existing backend e2e specs in CI

**Epic:** `e2e` · **Also touches:** `ci-quality`

**Problem / context:**
Accounting has backend e2e specs (`apps/backend/test/health.e2e-spec.ts`, `payments.e2e-spec.ts`, `sales-invoice-official-receipt.e2e-spec.ts`, `jest-e2e.json`), but nothing runs them. The template fixed the same gap by giving the suite a real database and a setup file (commit `49e55b86`; `apps/backend/test/setup-env.ts`, `src/testing/db-ready.ts`, `jest.setup.ts`).

**User story:**
As a developer, I want the existing backend e2e specs to run on every PR against a throwaway database so that API regressions are caught before merge.

**Acceptance criteria:**
- *Given* a PR, *when* the non-blocking `Backend e2e` job runs, *then* it reuses the E2E-2 harness database (push and demo seed), runs `pnpm --filter @repo/backend test:e2e`, and reports pass or fail per spec.
- *Given* the e2e setup, *when* it starts, *then* it waits for the database with `db-ready` and refuses to run unless the database is the harness-owned container.
- *Given* the existing spec files, *when* this ticket merges, *then* they are unchanged. A spec that fails today is listed in the ledger with its error, and its fix becomes a separate ticket.
- *Given* the template's own e2e specs (`auth-body-limit`, `request-parsing`, `session-cookie`, `api-docs-csp`, `user-throttle`), *when* considered, *then* each is ported only inside the ticket that ports its feature (AUTH-3, API-3, API-1, API-4), running with that feature's flag on.

**In scope:**
- `apps/backend/test/setup-env.ts`, `apps/backend/test/db-ready.ts` (the template keeps it in `src/testing/`; it goes under `test/` here so the Nest build is untouched) and `jest-e2e.json` `setupFiles`, all additive.
- The `Backend e2e` CI job.

**Out of scope:**
- Fixing failing specs (separate tickets); template demo specs (`feature-preview`, todos).

**Technical notes:**
- Impact: class A (tests and CI only; nothing under `apps/backend/src` changes, so the backend image is unchanged).
- Template source: commit `49e55b86`, `apps/backend/test/*`, `src/testing/db-ready.ts`.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for the demo-seeded tables (read only). If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
E2E-2, CI-1

---

## Epic: mobile

**Title:** [MOB-1] Restore the Flutter app shell with sign-in against the accounting API

**Epic:** `mobile` · **Also touches:** `ci-quality`

**Problem / context:**
The template's Flutter app was deleted from accounting on 22 Oct. The 5 Dec mobile hand-off (`docs/mobile-app-implementation-handoff.md`) asks for a mobile client reusing the backend (PRD D2). This slice restores the template app as a working shell: sign in, session, sign out.

**User story:**
As a mobile user with an accounting account, I want to sign in on the mobile app with my email and password so that the mobile team has a working base to build invoicing screens on.

**Acceptance criteria:**
- *Given* a release build, *when* `API_BASE_URL` isn't `https://`, *then* the build fails. Debug builds may use `http://10.0.2.2:3000`.
- *Given* valid credentials, *when* signed in, *then* the session cookie is stored in OS-protected storage (Keychain or Keystore) and the app shows a signed-in placeholder home. If the backend requests two-factor or a password change, a "complete this on the web" notice is shown (handoff F1; full flows are in the mobile backlog).
- *Given* sign-out, *when* tapped, *then* the backend session ends, and the stored cookie and any cached data are purged.
- *Given* a network timeout during session check, *when* it happens, *then* the app shows retry and doesn't sign the user out (P01).
- *Given* CI, *when* `apps/mobile/**` changes, *then* a `Mobile` job runs `dart format --set-exit-if-changed`, `flutter analyze` and `flutter test`.
- *Given* `pnpm install`, `pnpm build`, `pnpm dev`, `pnpm typecheck`, `pnpm test` and the three production images, *when* run on a machine without Flutter, *then* they behave exactly as before: `pnpm-lock.yaml` has no `apps/mobile` importer, the Docker build context excludes `apps/mobile`, and the PR changes no file under `apps/backend`, `apps/web` or `packages/`.

**In scope:**
- Restore `apps/mobile` from the template minus `features/todos`, onboarding art and demo screens; rename the app to Quanby E-Invoicing.
- Add `!apps/mobile` to `pnpm-workspace.yaml` and `apps/mobile` to `.dockerignore`. Drop the template's `apps/mobile/package.json` and `turbo.json`; Flutter commands run directly in the `Mobile` job.
- Auth, API and storage services; `.ruler/mobile-rules.md`; `Mobile` CI job; README section.
- The mobile app sends its API host as `Origin` (template PR #63). In production that host (`https://qcas-be.quanbyit.com`) is already in `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS` (`docs/authentication.md`). For local emulators, document adding `http://10.0.2.2:3000` to a developer's own `.env`. No backend code change.

**Out of scope:**
- Workspace selection (MOB-2); store release hardening (MOB-3); telemetry (MOB-4); every invoicing screen (mobile hand-off backlog); self-service account deletion (PRD D8).

**Technical notes:**
- Impact: class M (separate app outside the pnpm workspace and Docker context).
- Template source: `apps/mobile/**`, `.ruler/mobile-rules.md`, `ci.yml` `mobile` job, PRs #60, #62, #63, #70, #71.
- Cookie name follows `packages/auth/src/deployment.ts` (`quanby-accounting.session_token` or its secure-prefixed variant).
- Application ID for dev builds: `com.quanby.einvoicing.dev`. The store ID is confirmed before the first store upload (MOB-3).

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
SYNC-1, CI-1

---

**Title:** [MOB-2] Resolve and show the workspace on mobile

**Epic:** `mobile`

**Problem / context:**
Every protected accounting API call needs the workspace headers (`x-workspace-user-id`, `x-workspace-company-id`, `x-workspace-branch-id`) and a resolved company and branch (hand-off P02 to P04, flow F1 steps 3 to 6).

**User story:**
As a mobile user with an accounting account, I want the app to load my company and branch and show them throughout so that every request I make runs in the right workspace.

**Acceptance criteria:**
- *Given* a staff user, *when* signed in, *then* the app uses their home company and assigned branch and offers no company switch.
- *Given* a firm administrator, *when* signed in, *then* they pick the seller company, then its branch. The default is the sole active branch or the head office (P04).
- *Given* any API call, *when* sent, *then* it carries the three workspace headers from the resolved workspace, and the app never sends a header value the user typed.
- *Given* a workspace switch, *when* confirmed, *then* in-flight requests are cancelled and cached data from the previous workspace is cleared (P03).
- *Given* the API returns 403 for the workspace, *when* received, *then* the workspace's data is removed and the user is sent back to workspace selection.

**In scope:**
- Workspace service, selector screens, app-bar indicator, HTTP interceptor.

**Out of scope:**
- Page-grant-driven navigation beyond the placeholder home (mobile hand-off backlog).

**Technical notes:**
- Impact: class M (mobile app only; uses existing endpoints, no backend change).
- Reuse the backend's existing workspace and page-grant endpoints that the web app calls (`apps/web/features/client-workspaces`, `branch-workspaces`). Add no new endpoints.
- Page grants decide what the app shows later. No new permission keys (DOMAIN-MODEL "Access vocabulary").

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
MOB-1

---

**Title:** [MOB-3] Port mobile release hardening

**Epic:** `mobile`

**Problem / context:**
The template hardened mobile transport, bundled config and release builds (commits `cc8fa82d` MB-2 and `3c0c6fc2` MB-3, `a4a1e4c7` iOS privacy manifest, `scripts/check-apk-assets.sh`). Hand-off P14 requires secrets out of bundles and logs.

**User story:**
As a security reviewer, I want release builds to ship without cleartext traffic, bundled secrets or debug artifacts so that the mobile app passes store review and VAPT.

**Acceptance criteria:**
- *Given* an Android release build, *when* inspected, *then* `usesCleartextTraffic` is false, and `scripts/check-apk-assets.sh` finds no `.env` or secret files in the APK.
- *Given* an iOS build, *when* inspected, *then* ATS allows HTTPS only, and `PrivacyInfo.xcprivacy` declares the collected data types.
- *Given* release builds, *when* produced, *then* Dart code is obfuscated with split debug info kept out of the bundle.
- *Given* the store application ID, *when* set, *then* the value the product owner confirmed is recorded in the README.

**In scope:**
- Android manifest and network security config, iOS Info.plist and privacy manifest, `scripts/check-apk-assets.sh`, release build flags in CI.

**Out of scope:**
- Store listing and submission.

**Technical notes:**
- Impact: class M (mobile app only).
- Template source: listed commits and files.

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
MOB-1

---

**Title:** [MOB-4] Add mobile Sentry and PostHog, off by default

**Epic:** `mobile` · **Also touches:** `observability`

**Problem / context:**
The template's Flutter app reports crashes to Sentry and events to PostHog, with identity handling on cold start (PRs #61, #69). Per PRD D3 they are off unless configured, and hand-off P14 forbids credentials, buyer tokens and PDF URLs in crash reports or analytics.

**User story:**
As an operator of a cloud deployment, I want mobile crashes and anonymised usage reported when I enable them so that mobile issues are visible without exposing invoice data.

**Acceptance criteria:**
- *Given* no `SENTRY_DSN` or `POSTHOG_TOKEN` dart-define, *when* the app runs, *then* neither SDK initialises and no request goes to either host.
- *Given* both are set, *when* a crash occurs, *then* the Sentry event has breadcrumbs scrubbed of URLs with tokens, cookies, emails and TINs, using the same class names as `redaction-manifest.json`.
- *Given* PostHog is enabled, *when* a user signs in, *then* identify uses a hashed user ID, and sign-out calls reset.

**In scope:**
- `lib/services/analytics`, `lib/core/constants/{sentry,posthog}_constants.dart`, scrubbers, tests.

**Out of scope:**
- Feature flags on mobile.

**Technical notes:**
- Impact: class M (mobile app only; off unless dart-defines are set).
- Template source: listed files, PRs #61, #69.
- Mirror the redaction classes from `packages/observability/redaction-manifest.json` (DOMAIN-MODEL "Redaction classes").

**Definition of done:**
Code + tests merged · acceptance criteria pass · audit/permission checks verified · PR reviewed · docs updated.

**Dependencies:**
MOB-1, OBS-1
---

## Follow-up tickets found during the port

These were found while porting and are **not** template changes. Each fixes existing accounting behaviour, so it is its own ticket, outside the zero-impact rule's "default = today" scope. The ledger records where each was found.

---

**Title:** [OFF-1] Save workspace pages offline when chunk paths contain route groups

**Epic:** `e2e`

**Problem / context:**
Found by E2E-3. The offline worker (`apps/web/app/offline-worker.js/route.ts`, `cacheAssets`) finds assets with `/\/(?:_next\/static\/[^"'\\\s)]+|…)/g`. The character class stops at `)`, so a route-group chunk such as `/_next/static/chunks/app/(site)/(workspace)/layout-….js` is requested as `/_next/static/chunks/app/(site)`. That request returns 404, `cachePage` throws, and the worker answers `{ ok: false }`. No workspace page is ever saved, so a disconnected reload can't open the workspace. Seen with the production build (`next build --webpack`), which the web image uses too.

**User story:**
As a branch cashier, I want the open workspace saved on my device so that I can keep drafting invoices when the connection drops (handoff P12).

**Acceptance criteria:**
- *Given* a signed-in user on `/dashboard`, *when* preparation runs, *then* the worker answers `{ ok: true }` and `/dashboard` is in Cache Storage.
- *Given* the E2E-3 specs marked `test.fixme` (blocked by OFF-1), *when* this ticket merges, *then* they are un-fixme'd and pass, including the P03 sign-out check on saved pages.
- *Given* a disconnected reload of a saved page, *when* it loads, *then* the saved page is served.

**Technical notes:**
- Parse asset URLs so that `(` and `)` inside a path are kept, for example by matching up to a quote, backslash or whitespace only, or by reading `src` and `href` attributes. Keep the same-origin and `/_next/static/` restrictions.
- This changes product behaviour (offline preparation starts working), so the release note must say so.

**Dependencies:**
E2E-3
