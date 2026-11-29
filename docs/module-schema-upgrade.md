# Restore modules after an application upgrade

The sales invoice, product settings, receivables, refund, sales return and EIS pages read the current database schema. Deploying new application images without their migrations can leave the invoice APIs returning `503 SERVICE_UNAVAILABLE` and the product catalogue returning `500`. The browser cannot repair missing database columns by retrying.

The module schema command checks every current application table and column, enum labels, and the invoice and adjustment evidence guards. Its default operation reads PostgreSQL catalogues only. It never reads invoice contents, seeds company data, calls schema push, or prints the connection URL.

## Manual deployment

Run these commands in the server checkout after pulling the application changes. Use the same Compose project, files and environment as the running installation.

```sh
docker compose build backend web
sh scripts/upgrade-module-schema.sh --apply
docker compose up -d --no-build backend web gateway
sh scripts/upgrade-module-schema.sh --inspect
```

The upgrade command must print `"status":"ready"`. It installs only these reviewed migrations when setup is missing:

- `20260828120000_add_adjustment_documents.sql`
- `20261128120000_invoice_beneficiary_identity.sql`
- `20261128123000_invoice_statutory_discount_breakdown.sql`
- `20261128130000_statutory_benefit_classifications.sql`
- `20261128140000_invoice_offline_reference.sql`
- `20261128150000_bir_eis_submissions.sql`

The existing six SQL files remain the migration source. Each migration has a transaction, a bounded lock wait and statement timeout; a session advisory lock prevents concurrent upgrades. Existing financial records are not backfilled or rewritten. The EIS connector stays disabled until explicitly configured.

For hybrid deployments, pass the existing Compose options after `--`, for example:

```sh
sh scripts/upgrade-module-schema.sh --apply -- \
  --project-name qaccounting-hybrid --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml
```

Build the backend with those same Compose options before this command, and use them for the subsequent `up`. The hybrid setup script checks module readiness before replacing the app and does not apply these migrations implicitly. The standard `pnpm docker:build:production` script explicitly runs the reviewed upgrade before its final `up`.

An uninitialized or older incompatible database stops with a catalogue report; the command does not attempt a generic schema rebuild. Resolve any remaining `missingColumns`, `incompatibleColumns`, enum or evidence-guard items before continuing. No server upgrade was performed while preparing this change.

## Verification

After deployment, sign in and verify invoice records and product settings load, then check the receivables, refund, sales return and EIS status pages. The read-only deployed API smoke suite includes the actual browser catalogue aliases and invoice list, detail, PDF preview and template endpoints:

```sh
PLAYWRIGHT_BASE_URL=https://qcas.quanbyit.com \
  pnpm --filter @repo/web test:e2e deployed-api-smoke
```

The suite signs in using the existing demonstration account and performs GET requests. It does not create, post, refund or transmit financial records. A read-only pass does not establish all financial posting or external filing workflows.
