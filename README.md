# invoices.ph

The customer-facing app is **invoices.ph — Version 1** (`1.0.0`), powered by Quanby Solutions Inc. **Quanby E-Invoicing — Version 1** remains the registered software identity on tax documents. The rebrand does not change API versions, BIR payload profiles, or identities captured on issued documents.

Cut a release by pushing a `v1.<minor>.<patch>` tag on `electronic-invoicing`. See [Releases and release notes](docs/RELEASE-AND-CHANGELOG.md).

The `electronic-invoicing` branch runs the invoice workspace against the existing shared database.

The public home page lets new applicants create an account and existing users sign in. Applicants verify their email before signing in, then save and track their application at `/onboarding`. Designated onboarding Admins sign in to **Onboarding Applications** to review submissions, request corrections, or approve workspace access. Approval creates a standalone company for the Business Owner, who completes setup and uses its invoicing workspace. Applicant email verification uses the configured mail service and document uploads use private file storage. [Onboarding Admin configuration](docs/DOMAIN-MODEL.md#applicant-onboarding)

The invoice workspace retains invoice creation, posting, PDF preview/download, public buyer QR and links, OCR, and offline draft capture and reconciliation. Invoice-linked credit memos, recorded tender refunds, filtered reports and authenticated non-posting paper-source copies are embedded in that workflow. Company details, branches, terminals, tax configuration, invoice templates, customers, products/services, staff access, and workspace selection support it. BIR integration remains gated until the approved standalone schema and authorized sandbox access are available.

Standalone purchasing, payments, accounting books, general financial reports, tax filing, payroll, inventory management, and legacy adjustment modules are not registered in this app. Internal posting, settlement and invoice-linked adjustment services remain where invoicing depends on them. Recorded refunds do not initiate an external bank payment.

Unused legacy CAS application files and contracts have also been physically removed. See the [source cleanup record](docs/invoicing-source-cleanup.md) for the removal scope, retained dependencies and verification.

The sidebar contains **Dashboard**, **Invoice**, and **Credit Memo**. Credit Memo (`/accounting/credit-memo`) selects an authorized issued invoice and reuses its existing linked credit/refund workflow. Supporting setup and downtime pages remain available through header search and existing direct links; their permissions and records are preserved.

The **Dashboard** menu opens the dedicated `/dashboard` page for invoice totals, status counts, period/branch/email filters and CSV export. Sales Invoice keeps the invoice register and its actions; the report container is no longer embedded there. Dashboard figures use the existing invoice access and company/branch scope.

See the current [system flow, architecture and ERD](docs/system-flow-architecture-erd.md) for client accounts, branch workspaces, invoice processing and the core data relationships.

See the [implementation tickets](docs/e-invoicing-tickets.md), [Version 1 demonstration evidence](docs/e-invoicing-demo-evidence.md) and [demonstration checklist](docs/e-invoicing-demo-checklist.md). The evidence pack distinguishes source and synthetic checks from an actual deployment, approved BIR integration, IP filing and operational recovery proof. The November 29 CAS demonstration artifacts are historical.

The [commercial decision packet](docs/e-invoicing-commercial-decisions.md) records the unconfirmed pricing, buyer/subscriber access and offboarding terms. It activates no subscription billing, commercial termination, notification or deletion policy.

## Shared database

The application retains the shared schema and legacy CAS structures while using the configured `invoicing` database. Client/branch support and additive original-data imports have been applied through explicitly authorized operations; routine startup does not initialize, reset or reseed the database. See the [client/branch model](docs/invoicing-client-branches.md) and [invoice/account import guide](docs/cas-invoice-seed.md) for those separate operations.

Historical module grants are ignored by this app and remain stored in the shared database. Editing invoice page permissions updates only this app's active grants.

## Development

Use the Node.js and pnpm versions specified in `package.json`. Keep the existing local environment files and database connection.

```sh
pnpm --filter @repo/contracts build
pnpm dev
```

The web app uses port 3001; the NestJS backend uses port 3000. The private OCR worker uses port 8001. See [OCR setup](apps/ocr-worker/README.md) for its configuration.

Invoice PDF previews and downloads require Playwright's Chromium browser. Production images already include it; for local development:

```sh
pnpm --filter @repo/backend exec playwright install chromium
```

## Guarded database commands

The root `pnpm db:push`, `db:seed`, `db:fresh` and `db:migrate` first run `scripts/guard-db.mjs` (E2E-1). It reads every database URL the command could use (the shell, then `packages/db/.env`) without connecting. It exits 1 before any write if the database name is in `SEED_PROTECTED_DATABASES` (default `invoicing`) or `NODE_ENV=production`. For a deliberate run against one protected database, set `SEED_ALLOW_PROTECTED_DATABASE` to its exact name; the override is logged with your OS user. Production paths (`bootstrap:onprem`, `module-schema`, `apply-custom-migrations`, `repair:*`, `start-production.mjs`) and package-level `pnpm --filter @repo/db push|fresh|drop` are not guarded by design.

## Web e2e

`pnpm --filter @repo/e2e-web e2e` runs the Playwright suite against a stack the harness builds itself, with its own throwaway Postgres container (Docker required). It never touches your configured database. See [`packages/e2e-web/README.md`](packages/e2e-web/README.md).

## Mobile app

`apps/mobile` is the Flutter client (MOB-1: sign-in, session check, sign-out against this backend). It sits outside the pnpm workspace and the Docker build context, so `pnpm` commands and the production images ignore it and machines without Flutter are unaffected. Build, origin and session details are in [`apps/mobile/README.md`](apps/mobile/README.md); the `Mobile` workflow checks it when `apps/mobile/**` changes.

## Default-mode diff

Every template-port PR must leave the running product unchanged when no new setting is applied (`docs/PRD.md`, zero-impact rule). `bash packages/e2e-web/baseline/default-mode-diff.sh` builds the PR's merge base and its head on the harness-owned e2e stack and compares them: responses (status, masked headers, body shape) for the endpoints in `packages/e2e-web/baseline/endpoints.mjs`, backend startup log, client chunk list, route list and `check-client-bundle.mjs`. `DIFF_IMAGES=1` also builds the production images. Add `--env KEY=VALUE` to see what a flag changes when it is on. CI runs it on PRs with an epic label (`.github/workflows/default-mode-diff.yml`). A non-empty diff isn't a failure, but every line must be explained in the PR.

## CI supply chain

Every third-party action in `.github/workflows/` is pinned to a full commit SHA, with the version in a comment. Every workflow declares least-privilege top-level `permissions`. CodeQL (`codeql.yml`) analyses JavaScript and TypeScript on pull requests and pushes to `electronic-invoicing` (CI-3). To bump an action, resolve its tag with `git ls-remote https://github.com/<owner>/<action> 'refs/tags/<tag>^{}'` and update the SHA and comment together.

## Lint and format

`pnpm lint` and `pnpm format` only check; they never rewrite files. Use `pnpm lint:fix` and `pnpm format:fix` to apply fixes. The Node version for CI and `nvm` is in `.nvmrc`. CI (`.github/workflows/ci.yml`) runs Typecheck, Lint and Format on every pull request into `electronic-invoicing`. These checks don't block merges yet (see `docs/TICKETS.md` CI-6 and CI-7).

`Lint (changed)` and `Format (changed)` (CI-7) check only the files your branch added or modified since its merge base with `electronic-invoicing`, using each package's own ESLint and Prettier config and script scope. Run the same check locally before pushing:

```bash
node scripts/changed-files.mjs lint     # or: format
node scripts/changed-files.mjs format --list   # list the files without checking
```

They are meant to become required once they have been stable for a week (branch protection, admin). The full-repo Lint and Format jobs stay informational, so existing files are never forced through a bulk reformat (PRD D19).

## Contributing

Pull requests target `electronic-invoicing`. Every CI job runs on every pull request; today none blocks a merge (PRD D15).

**Required checks (CI-6, applied by a repository admin).** Once `Typecheck` and `Unit tests` have passed on `electronic-invoicing` for a week, an admin sets branch protection on `electronic-invoicing`:

- Require a pull request before merging.
- Require status checks to pass before merging, with the branch up to date: `Typecheck` and `Unit tests`.
- Later, once each has been stable for a week: `Lint (changed)` and `Format (changed)` (CI-7). The full-repo `Lint` and `Format` jobs, the e2e jobs and `Mobile` stay informational.

Until an admin applies these settings, the checks are advisory, so run them before pushing (see Verification).

**Pre-push hook (CI-4).** `pnpm install` installs a Husky `pre-push` hook (`.husky/pre-push`) that runs `pnpm typecheck` and `bash scripts/ci-unit-tests.sh`, the same commands as CI's `Typecheck` and `Unit tests` jobs, and blocks the push if either fails. It reads no `.env` file and contacts no database. In an emergency, `git push --no-verify` skips it; CI still runs. The `prepare` script is `husky || true`, so it does nothing in Docker builds or anywhere without `.git`. To turn the hook off in your clone: `git config --unset core.hooksPath`.

**Coverage thresholds are a floor.** `pnpm --filter @repo/backend test:cov` fails if backend coverage drops below the floor in `apps/backend/package.json` (`jest.coverageThreshold`: statements 58, branches 61, functions 53, lines 59). The floor was measured on this branch with the CI test selection and rounded down. Raise it when you add tests and keep the existing thresholds as the minimum. Coverage uses the same quarantine list as CI.

**Web type errors in builds.** `apps/web/next.config.ts` still sets `typescript: { ignoreBuildErrors: true }`. CI-6 removes it only after `pnpm --filter @repo/web typecheck` has passed in CI for a week, and the team is told first, because a web image build will then fail on any type error.

## Unit tests

`pnpm test` runs package tests through Turborepo. `pnpm test:cov` adds coverage. Backend Jest uses the existing `.github/ci-quarantine.txt` selection and an unreachable test database URL in both local and CI runs. `pnpm --filter @repo/backend test --runInBand --runTestsByPath src/<path>.spec.ts` runs a focused backend test. `bash scripts/ci-unit-tests.sh` also runs `scripts/__tests__`, matching the CI unit-test job.

## AI agent rules

Agent instructions are managed with [Ruler](https://github.com/intellectronica/ruler) (AGT-1).

- Rules live in `.ruler/`. `.ruler/AGENTS.md` is the primary file; the other `.ruler/*.md` files hold accounting's rules (shared database, money, dates, page-grant access, offline scope) and per-area conventions. `.ruler/ruler.toml` lists the target agents.
- After you change a rule, run `pnpm dlx @intellectronica/ruler apply`. It regenerates the root `AGENTS.md`, which is committed so tools that don't run Ruler still read it. Never edit the root `AGENTS.md` by hand.
- The other generated per-agent files (`CLAUDE.md`, `.clinerules`, `.aider.conf.yml`, `.gemini/`, `.qwen/`, ...) and `.claude/settings.local.json` are git-ignored. The Claude Code agents in `.claude/agents/` are committed.
- `apps/web/AGENTS.md` is Next.js's own file, written by `next dev`. Ruler never writes it; leave it alone.
- Workflow and stack skills (planning, TDD, verification, debugging, code review, NestJS, Next.js and others, AGT-2) live in `.ruler/skills/`, adapted to accounting's commands and rules. `pnpm dlx @intellectronica/ruler apply` copies them into each agent's native skills folder (`.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.gemini/skills/`, `.windsurf/skills/`, `.github/skills/`); those copies are git-ignored, so edit only `.ruler/skills/`. `.ruler/agent-skill-utilization.md` lists them.

## Structured logs

`LOG_FORMAT=json` (backend, off by default) switches the backend to one JSON line per request, with `requestId`, `method`, `route`, `status` and `durationMs`, and adds `X-Request-Id` to every response. An inbound `X-Request-Id` matching `^[A-Za-z0-9._-]{8,128}$` is reused. Passwords, tokens, cookies, buyer-link tokens, document URLs, TINs and contact details are logged as `[redacted]` (`packages/observability`); invoice, credit and refund bodies are logged only as a byte count. `LOG_LEVEL` sets the level (default `info`). Without `LOG_FORMAT`, logs are exactly as before.

## From tickets to pull requests

Each ticket in `docs/TICKETS.md` becomes a labelled GitHub issue:

```sh
node scripts/tickets-to-issues.mjs docs/TICKETS.md --project <number> --project-owner Quanby-IT-Solutions --dry-run
```

Drop `--dry-run` to create the issues; a second run creates no duplicates. Create a branch from the issue (`<number>-<slug>`) and push it: `.github/workflows/auto-draft-pr.yml` opens a draft PR into `electronic-invoicing` that closes the issue and copies its labels. That needs the org's PR bot GitHub App (repo variable `PR_BOT_APP_ID`, secret `PR_BOT_APP_PRIVATE_KEY`); without them the job fails harmlessly. Migration PRs carrying an epic label also run the default-mode diff.

## Template sync

This repository was copied from `turbo-template` at `453b7fa4` and shares no git history with it. Template changes are ported selectively, never merged. [`docs/TEMPLATE-SYNC.md`](docs/TEMPLATE-SYNC.md) records every template file since that baseline, its status and its ticket. It also lists the opt-in settings and explains how to take the next template update. The rules every port follows are in [`docs/PRD.md`](docs/PRD.md), the binding names are in [`docs/DOMAIN-MODEL.md`](docs/DOMAIN-MODEL.md), and the work items are in [`docs/TICKETS.md`](docs/TICKETS.md).

## Verification

These checks compile code or use mocked data; they do not modify the shared database:

```sh
pnpm --filter @repo/contracts typecheck
pnpm --filter @repo/backend typecheck
pnpm --filter @repo/web exec next typegen
pnpm --filter @repo/web typecheck
node --test scripts/__tests__/electronic-invoicing-scope.test.mjs scripts/__tests__/user-route-access.test.mjs scripts/__tests__/setup-onboarding.test.mjs scripts/__tests__/offline-invoice-shell.test.mjs
pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/modules/v1/setup/setup-invoice-scope.spec.ts src/modules/v1/users/users-invoice-scope.spec.ts
```

The database schema and shared contracts retain historical structures for compatibility with the other application. Unregistered backend services and contract definitions do not expose standalone modules in this branch.
