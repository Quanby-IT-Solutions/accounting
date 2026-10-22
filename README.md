# QAccounting

QAccounting by Quanby Solutions Inc. Accounting, source documents, payments, journals, financial reports and BIR compliance in a TypeScript monorepo.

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

For a new development database, `pnpm db:push` applies the schema and custom migrations. Review database changes before applying them to a deployed environment. `pnpm db:seed` and `pnpm db:fresh` reset existing data; use them only on disposable development databases. `pnpm db:seed:empty` adds empty onboarding accounts without resetting existing records.

For an existing database affected by the Better Auth 1.7.12 two-factor schema change, run `pnpm db:repair:auth` to inspect the required columns. After reviewing the result, `pnpm db:repair:auth --apply` adds only missing verification and lockout columns using the reviewed, transactional SQL in `packages/db/security/20261022-auth-two-factor.prepare.sql`. This command preserves existing accounts and business records and does not run seed, the full schema push, or unrelated migrations. It uses the configured certificate-verified database connection; private certificate authorities can be configured with `DB_SSL_CA_FILE`.

A local backend using a legacy self-signed PostgreSQL server may explicitly enable `DB_SSL_MODE=require` and `DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT=true` with `NODE_ENV=development`. This compatibility option retains encryption while skipping server identity verification. It is disabled by default and rejected outside development; keep it out of production environment files. Set the same approved local options in the backend and database package environment files when running the targeted repair.

Invoice scanning requires the private OCR worker. Follow [OCR setup and configuration](apps/ocr-worker/README.md) to install Python dependencies, provision model files and configure the matching backend URL and token.

## Verification

```sh
pnpm typecheck
pnpm --filter @repo/backend test -- --runInBand
pnpm --filter @repo/web test:e2e
node --test scripts/__tests__/*.test.mjs
```

Browser and backend integration tests require their configured application services and a dedicated test database. OCR tests and model provisioning are documented in the worker guide.

## Deployment

Docker Compose runs the web application, backend and private OCR worker. Set a private `PADDLEOCR_TOKEN` of at least 32 characters in the deployment environment, matching the backend and worker. Configure the application environment files before building.

```sh
pnpm docker:build:production
```

The script builds images sequentially, provisions OCR models into a persistent volume and starts the services. The worker has no published host port. AWS deployment configuration is in `aws/`.

Generated exports, screenshots, temporary files and local assistant configuration are excluded from version control. Application logos, fonts and BIR PDF templates are runtime assets and remain in the repository.
