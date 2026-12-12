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

The Suppliers Directory requires `packages/db/src/migrations/20261105090000_supplier_company_ownership.sql`. It adds company ownership and an index, preserves existing assignments, and links unassigned suppliers only when purchasing or journal records establish a single company (or an exact demo seed identity establishes the demo company). Suppliers with unknown or conflicting ownership remain unassigned. Apply this migration before running the updated backend, then rebuild `@repo/db`; application startup alone does not apply it.

For a new development database, `pnpm db:push` applies the schema and custom migrations. Review database changes before applying them to a deployed environment. `pnpm db:seed` and `pnpm db:fresh` reset existing data; use them only on disposable development databases. `pnpm db:seed:empty` adds empty onboarding accounts without resetting existing records.

For the separate LRA CAS demonstration database, see the [sample accounts and walkthrough](docs/lra-cas-demo.md).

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

System-issued sales and service invoices post automatically when created. Cash sales also record their collection; charge sales remain unpaid until collected. Creation, numbering, journals, books and cash collection share one transaction, so a failed posting does not leave a new draft or consume its invoice number. Existing drafts can use Post or Save & Post. Posting recovers unambiguous legacy zero-tax links from saved amounts and supplies required standard accounts within the same transaction. Historical capture and internal offline synchronization retain their draft workflows; company access, valid tax facts, balanced journals and closed accounting periods remain enforced.

## Deployment

Cloud remains the default. For a local server that runs without internet after
installation, see [on-premise setup](docs/onpremise.md). That mode uses its own
local PostgreSQL database and private file volume; it does not synchronize data
with the cloud installation.

For local and S3 file copies with durable retries, see [hybrid storage](docs/hybrid-storage.md).
The [AWS and laptop hybrid setup](docs/hybrid-targets.md) uses each machine's existing root `.env`; no separate hybrid env file is required.
The existing remote database is retained; [database replication and witness preparation](docs/database-ha.md)
requires operator setup and does not enable automatic database write failover by itself.

Docker Compose defaults to the production frontend at `https://qaccounting.quanbyit.com`. Staging uses `https://qcas.quanbyit.com` through its own `APP_URL` setting; `https://qcas-be.quanbyit.com` is its optional separate API hostname. The gateway keeps both original host ports: frontend `127.0.0.1:3001` and API `127.0.0.1:3000` by default. Both ports reach the same gateway, which retains the web's API adapters. The web and backend containers and the OCR worker remain inside the Docker network. Browser requests, including login, use the current frontend's `/api/v1` path so authentication cookies belong to that environment's hostname.

For a new deployment, create the root Compose environment file:

```sh
cp .env.example .env
```

Set the production origin in the root `.env`, without a path or trailing slash:

```dotenv
APP_URL=https://qaccounting.quanbyit.com
```

For staging, set `APP_URL=https://qcas.quanbyit.com` in that deployment's root `.env`. Leave `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS` unset to derive them from `APP_URL`. If staging also serves its separate API hostname, explicitly set both lists to `https://qcas.quanbyit.com,https://qcas-be.quanbyit.com`. Existing explicit lists must match the environment; changing `APP_URL` does not replace them.

Replace the `PADDLEOCR_TOKEN` placeholder with a private random token of at least 32 characters. Preserve an existing root `.env` and update these settings in it instead of overwriting it. Configure the database, authentication secret and other required settings in `apps/backend/.env` and `apps/web/.env` before building.

Configure the external HTTPS reverse proxy for the environment's frontend hostname (`qaccounting.quanbyit.com` in production or `qcas.quanbyit.com` in staging) to use gateway port `3001`. Staging's optional `qcas-be.quanbyit.com` hostname can use gateway port `3000`. Retain `/api` in forwarded request paths, including `/api/v1/*`. The frontend must continue to serve its `/api/*` and `/socket.io/*` paths through the gateway. Keep the TLS headers. Set `GATEWAY_PORT` to the frontend upstream port your proxy already uses; in an existing root `.env`, replace the earlier `GATEWAY_PORT=8080` with `GATEWAY_PORT=3001` when the proxy uses 3001. Environment variables cannot create a missing DNS record, HTTPS virtual host, or certificate.

Then build and start the stack:

```sh
pnpm docker:build:production
```

The script builds images sequentially, provisions OCR models into a persistent volume and starts the services. Compose uses `APP_URL` for the web's public build arguments and the backend's `FRONTEND_URL`. `CORS_ORIGINS` defaults to `APP_URL`; `BETTER_AUTH_TRUSTED_ORIGINS` defaults to `CORS_ORIGINS`, then `APP_URL`. The explicit Compose `environment` values take precedence over `apps/backend/.env`, so update the root `.env` to change these deployed origin lists. The internal API address stays `http://backend:3000/api` with `API_VERSION=v1`.

When an environment's `APP_URL` changes, update its root `.env`, rebuild its web image for that public URL, then recreate only the affected services. Production stays on `qaccounting.quanbyit.com`; staging stays on `qcas.quanbyit.com`:

```sh
docker compose build web
docker compose up -d --no-deps web backend gateway
```

If the web image already contains the correct public URL and only the allowed origin lists changed, apply those settings by recreating the backend:

```sh
docker compose up -d --no-deps --force-recreate backend
```

`docker compose restart backend` does not reload changed environment values. The origin correction requires no database changes or OCR rebuild. See [authentication deployment](docs/authentication.md#changing-public-hostnames) for the separate-host configuration and cookie behavior.

The web compiler defaults to a 4,096 MiB Node.js heap and disables Webpack's
build cache to reduce memory pressure. These settings apply only while building
the image. The host needs additional memory for native allocations and running
services. Use the sequential build script above instead of building all services
in parallel on a shared host. Override `WEB_BUILD_MAX_OLD_SPACE_SIZE` in the root
`.env` for the build host; an existing value of `1536` still overrides the new
default and can cause `JavaScript heap out of memory`. To override it for one
rollout without editing the existing environment file:

```sh
WEB_BUILD_MAX_OLD_SPACE_SIZE=4096 pnpm docker:build:production
```

When starting directly with `docker compose up -d`, the OCR worker also prepares missing models automatically before serving. A valid persistent cache skips provisioning. The backend, web and gateway start independently of OCR readiness; scanning reports unavailable while models download or initialize, and login and other accounting features can start normally.

For an existing worker image reporting `Local model ... is missing`, provision its cache once from the deployed project directory, preserving the same Compose project/volume:

```sh
docker compose stop ocr-worker
docker compose run --rm --no-deps ocr-worker python -m worker --download-models
docker compose up -d
```

The download requires outbound network access. Keep the model volume across restarts; removing it requires provisioning again. If provisioning fails, inspect `docker compose logs --tail=80 ocr-worker` before retrying.

The gateway sends `/socket.io` and `/socket.io/*` to the backend and other paths to the web application. The web's existing API routes forward requests to the backend at runtime and preserve its setup, accounting, OCR and workspace aliases. Keep these adapters in the request path when configuring an external proxy.

If TLS terminates at an external load balancer, set `GATEWAY_BIND=0.0.0.0` and match `GATEWAY_PORT` to its existing frontend target port (default `3001`). Restrict access to that port to the load balancer with your firewall/security group. The TLS proxy must set `Host` and `X-Forwarded-Proto: https`; the gateway preserves the forwarded scheme. Every application path must reach this gateway target, including `/api/*` and `/socket.io/*`.

After a production rollout, verify the public entry point without supplying cookies (use `qcas.quanbyit.com` for staging):

```sh
curl -I https://qaccounting.quanbyit.com/
curl -fsS https://qaccounting.quanbyit.com/api/v1/auth/ok
curl -fsS https://qaccounting.quanbyit.com/api/v1/health
curl -fsS 'https://qaccounting.quanbyit.com/socket.io/?EIO=4&transport=polling'
```

The auth check should return JSON `{ "ok": true }`; the Socket.IO check should return an Engine.IO opening packet rather than HTML. Sign in through the browser and verify a setup page and a WebSocket connection. For internal upstream diagnostics:

```sh
docker compose exec -T web printenv API_BASE_URL API_VERSION
docker compose exec -T web node -e 'fetch("http://backend:3000/api/v1/auth/ok").then(async r => console.log(r.status, await r.text())).catch(e => { console.error(e.code ?? e.name); process.exitCode = 1 })'
```

If production pages and Socket.IO work but `/api/v1/*` returns an nginx HTML `502`, check for an obsolete host-nginx API upstream: connection refused at `127.0.0.1:3000` while `http://127.0.0.1:3001/api/v1/auth/ok` returns `200`. For that confirmed routing mismatch, run from the deployed repository:

```sh
sudo python3 scripts/repair-production-api-routing.py
sudo python3 scripts/repair-production-api-routing.py --apply
```

Without `--apply`, the script inspects and reports the proposed change. Applying creates a private backup, changes only the production API route to the confirmed gateway on port `3001`, validates with `nginx -t`, and reloads nginx. Staging and the existing `qaccounting-hybrid` containers remain unchanged. This host-nginx repair does not require sourcing environment files, rebuilding images, or recreating Docker services; keep the hybrid project's existing three-file configuration.

Backend startup and database connectivity must both succeed before login can work. `/api/v1/auth/ok` does not check the database; inspect `checks.database.status` in `/api/v1/health` as well. A cookie-free `400 Request Header Or Cookie Too Large` response can indicate a proxy loop; correct the upstream mapping. Keep `NODE_ENV=production` and omit `DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT` from production. Database certificate verification is enabled by default. No database push or seed is part of this rollout.

When the health response reports `database: down` but only shows Drizzle's `Failed query` wrapper, run `sh scripts/check-production-db.sh` from the deployed project directory. This executes only `SELECT 1` in a separate backend-container process and prints safe configuration flags and underlying error codes. It does not print credentials, reset data, or change the application process.

For an existing self-signed database rejected with `DEPTH_ZERO_SELF_SIGNED_CERT`, the explicitly approved compatibility setting is `DB_SSL_MODE=no-verify` in `apps/backend/.env`. This keeps PostgreSQL traffic encrypted but skips database server identity verification. It applies only to PostgreSQL and does not change HTTPS verification for other services. To apply this setting and roll out only the backend from the updated production checkout, run:

```sh
sh scripts/restore-production-login.sh
```

The script builds the backend before changing configuration, privately backs up its environment file, applies the setting, recreates only the backend, runs the read-only database check, and waits up to 45 seconds for the running backend to report a healthy database. It does not run schema changes, seed, or reset commands. The expected diagnostic is `status: up`, `encrypted: true`, and `certificateVerification: disabled`. To resume certificate verification after configuring a trusted database certificate, set `DB_SSL_MODE=verify-full` and recreate the backend.

Generated exports, screenshots, temporary files and local assistant configuration are excluded from version control. Application logos, fonts and BIR PDF templates are runtime assets and remain in the repository.

The retired demo address has been removed from seed data and the sample invoice. For databases already containing it, rebuild and replace the backend from the updated source, then run the targeted cleanup from the deployed project directory:

```sh
sh scripts/remove-legacy-addresses.sh
sh scripts/remove-legacy-addresses.sh --apply
```

The first command reports matching counts. `--apply` backs up and clears only the known demo address in company, provider, branch and receipt-template settings and unfiled draft BIR forms, in one transaction. It preserves other addresses, issued documents, finalized forms, stored PDFs and audit history. Enter the correct registered address in Company Profile before issuing new documents. This cleanup does not run seeds or reset any business records.

The October 2026 VAPT fixes and their deployment procedure are documented in [VAPT remediation](docs/security/vapt-remediation-2026-10.md). For an existing Compose deployment, `sh scripts/rollout-vapt-fixes.sh` rebuilds and replaces only the web and backend services without schema changes, seeds, resets or volume removal. In cloud mode, new passwords require backend HTTPS access to the Pwned Passwords screening service; existing logins are unaffected. On-premise mode enforces the local password policy without an external lookup.
