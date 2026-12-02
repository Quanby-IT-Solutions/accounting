# Quanby E-Invoicing

Current product release: **Quanby E-Invoicing — Version 1** (`1.0.0`). Product identity is separate from API versions and BIR payload profile versions; existing issued archive identities remain captured facts.

The `electronic-invoicing` branch runs the invoice workspace against the existing shared database.

The app opens directly to invoices. It retains invoice creation, posting, PDF preview/download, public buyer QR and links, OCR, and offline draft capture and reconciliation. Company details, branches, terminals, tax configuration, invoice templates, customers, products/services, staff access, and workspace selection support that workflow. BIR integration remains gated until the approved standalone schema and authorized sandbox access are available.

Standalone purchasing, payments, accounting books, financial reports, tax filing, payroll, inventory management, and adjustment modules are not registered in this app. Internal posting and settlement services remain where invoice issuance depends on them.

## Shared database

`packages/db` and its schema remain unchanged. Use the existing database configuration. This branch does not require database initialization, schema push, seeds, resets, or migrations as part of its setup.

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
