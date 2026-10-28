# Quanby Computerized Accounting System

Quanby Computerized Accounting System by Quanby Solutions Inc. Accounting, source documents, payments, journals, financial reports and BIR compliance in a TypeScript monorepo.

## Applications

| Path                 | Purpose                                                  |
| -------------------- | -------------------------------------------------------- |
| `apps/web`           | Next.js application, port 3001                           |
| `apps/backend`       | NestJS API, port 3000                                    |
| `apps/ocr-worker`    | Private PaddleOCR invoice recognition service, port 8001 |
| `packages/auth`      | Better Auth configuration                                |
| `packages/contracts` | Shared API contracts and validation schemas              |
| `packages/db`        | PostgreSQL schema, migrations and seed commands          |
| `tooling`            | Shared TypeScript, ESLint and Prettier configuration     |

## Development

Use Node.js 22.20 or later, pnpm 10.27 and PostgreSQL. Create local environment files from the examples and supply the correct database connection, authentication secret, application URLs and allowed origins.

```sh
pnpm install --frozen-lockfile
cp apps/backend/.env.example apps/backend/.env
cp apps/web/.env.example apps/web/.env
cp packages/db/.env.example packages/db/.env
pnpm build
pnpm dev
```

Local invoice PDF previews and downloads also require Playwright's Chromium browser:

```sh
pnpm --filter @repo/backend exec playwright install chromium
```

The production images already install Chromium and configure its executable path. Existing databases need `packages/db/src/migrations/20261028100000_invoice_number_digits.sql` applied before running the invoice-numbering features. This migration adds the company digit setting and expands serial counters while preserving issued invoice numbers; building the application alone does not apply it. Rebuild the database package after schema changes with `pnpm --filter @repo/db build`.

Invoice footer authorizations also require `packages/db/src/migrations/20261028120000_invoice_footer_authorizations.sql`. It adds separate, optional loose-leaf permit and ATP issue-date fields to document series. Configure their numbers and dates in Invoice Template; existing POS PTU values are retained separately and are never copied into these footer fields.

For a new development database, `pnpm db:push` applies the schema and custom migrations. Review database changes before applying them to a deployed environment. `pnpm db:seed` and `pnpm db:fresh` reset existing data; use them only on disposable development databases. `pnpm db:seed:empty` adds empty onboarding accounts without resetting existing records.

For an existing database affected by the Better Auth 1.7.12 two-factor schema change, run `pnpm db:repair:auth` to inspect the required columns. After reviewing the result, `pnpm db:repair:auth --apply` adds only missing verification and lockout columns using the reviewed, transactional SQL in `packages/db/security/20261022-auth-two-factor.prepare.sql`. This command preserves existing accounts and business records and does not run seed, the full schema push, or unrelated migrations. It uses the configured database TLS settings; certificate verification is enabled by default and private certificate authorities can be configured with `DB_SSL_CA_FILE`.

For an existing database missing Company Profile COR fields, run `pnpm db:repair:company-profile` to inspect the seven required columns. `pnpm db:repair:company-profile --apply` runs only the two additive COR migrations in one transaction, preserves existing company records, and verifies the resulting column types. This command does not run schema push, seeds, or unrelated cleanup. It uses the database package's environment file by default; set `DOTENV_CONFIG_PATH` to the absolute path of the backend environment file to target that same database. Apply this repair before starting a backend version that reads the COR fields; application build/start and `db:migrate` alone do not run these custom migrations.

A local backend using a legacy self-signed PostgreSQL server may explicitly enable `DB_SSL_MODE=require` and `DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT=true` with `NODE_ENV=development`. This compatibility option retains encryption while skipping server identity verification. It is disabled by default and rejected outside development; keep it out of production environment files. Set the same approved local options in the backend and database package environment files when running the targeted repair.

Invoice scanning requires the private OCR worker. Follow [OCR setup and configuration](apps/ocr-worker/README.md) to install Python dependencies, provision model files and configure the matching backend URL and token.

## Verification

```sh
pnpm typecheck
pnpm --filter @repo/backend test -- --runInBand
node --test scripts/__tests__/*.test.mjs
```

Backend integration tests require their configured application services and a dedicated test database. OCR tests and model provisioning are documented in the worker guide.

Authenticated workspace pages share a company-scoped realtime connection. Successful changes refresh active queries, manual data snapshots and navigation without reloading the document or discarding open edits. Supplemental GAM records, payroll and time sheets use shared server storage. See [realtime deployment](aws/realtime-deployment.md) for the socket proxy, multiple backend replicas and reconnect verification.

## Deployment

Docker Compose runs the web application, backend and private OCR worker. Set a private `PADDLEOCR_TOKEN` of at least 32 characters in the deployment environment, matching the backend and worker. Configure the application environment files before building.

```sh
pnpm docker:build:production
```

The script builds images sequentially, provisions OCR models into a persistent volume and starts the services. The worker has no published host port. AWS deployment configuration is in `aws/`.

The web service proxies `/api/v1` at request time. Set its server-only `API_BASE_URL` to the backend service, such as `http://backend:3000/api` in Compose (already configured in `docker-compose.yml`), and `API_VERSION=v1`. This value is read when the container starts, so an image built with public URLs does not freeze the proxy destination. Keep the public frontend URL and API URL separate from this internal upstream.

On the EC2 reverse proxy, the HTTPS virtual host for `qaccounting.quanbyit.com` must reach the web service on port `3001`, whose same-origin `/api/v1` proxy reaches the backend on port `3000`. Any separately configured backend hostname must reach port `3000` and must not serve Next.js HTML. A cookie-free request to `/api/v1/auth/ok` should return JSON `{ "ok": true }`. A `400 Request Header Or Cookie Too Large` response without cookies can indicate a proxy loop; increasing header limits does not repair the upstream mapping.

For an existing Compose deployment, rebuild and replace only the web service after updating the source:

```sh
docker compose build web
docker compose up -d --no-deps web
docker compose exec -T web printenv API_BASE_URL API_VERSION
docker compose exec -T web node -e 'fetch("http://backend:3000/api/v1/auth/ok").then(async r => console.log(r.status, await r.text())).catch(e => { console.error(e.code ?? e.name); process.exitCode = 1 })'
```

Backend startup and database connectivity must both succeed before login can work. `/api/v1/auth/ok` does not check the database; inspect `checks.database.status` in `/api/v1/health` as well. Keep `NODE_ENV=production` and omit `DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT` from production. Database certificate verification is enabled by default. Include `https://qaccounting.quanbyit.com` in both `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS`. Rebuilding the web service does not change the backend's TLS or origin configuration. No database push or seed is part of this rollout.

When the health response reports `database: down` but only shows Drizzle's `Failed query` wrapper, run `sh scripts/check-production-db.sh` from the deployed project directory. This executes only `SELECT 1` in a separate backend-container process and prints safe configuration flags and underlying error codes. It does not print credentials, reset data, or change the application process.

For an existing self-signed database rejected with `DEPTH_ZERO_SELF_SIGNED_CERT`, the explicitly approved compatibility setting is `DB_SSL_MODE=no-verify` in `apps/backend/.env`. This keeps PostgreSQL traffic encrypted but skips database server identity verification. It applies only to PostgreSQL and does not change HTTPS verification for other services. To apply this setting and roll out only the backend from the updated production checkout, run:

```sh
sh scripts/restore-production-login.sh
```

The script builds the backend before changing configuration, privately backs up its environment file, applies the setting, recreates only the backend, runs the read-only database check, and waits up to 45 seconds for the running backend to report a healthy database. It does not run schema changes, seed, or reset commands. The expected diagnostic is `status: up`, `encrypted: true`, and `certificateVerification: disabled`. To resume certificate verification after configuring a trusted database certificate, set `DB_SSL_MODE=verify-full` and recreate the backend.

Generated exports, screenshots, temporary files and local assistant configuration are excluded from version control. Application logos, fonts and BIR PDF templates are runtime assets and remain in the repository.

The October 2026 VAPT fixes and their deployment procedure are documented in [VAPT remediation](docs/security/vapt-remediation-2026-10.md). For an existing Compose deployment, `sh scripts/rollout-vapt-fixes.sh` rebuilds and replaces only the web and backend services without schema changes, seeds, resets or volume removal. New passwords require backend HTTPS access to the Pwned Passwords screening service; existing logins are unaffected.
