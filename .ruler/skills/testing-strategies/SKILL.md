---
name: testing-strategies
description: Testing patterns for accounting's Turborepo monorepo. Use when writing unit tests, e2e tests, creating test data factories, mocking dependencies, or configuring Jest, Vitest, node --test or Playwright. Triggers on tasks involving test files, spec files, coverage, assertions, test utilities, or test configuration.
frameworks:
  - jest
  - nestjs
  - supertest
  - vitest
  - node-test
  - playwright
languages:
  - typescript
category: testing
updated: 2026-12-07
---

# Testing Strategies (accounting)

> Accounting: rewritten for AGT-2. Packages use `node --test` on `test/*.test.mjs`; only `apps/web` uses Vitest. There are no coverage floors, no todos/examples modules, no `DB` provider token, no Redis throttler and no Flutter tests here.

## Quick Reference

| Layer | Framework | Where | Command |
|-------|-----------|-------|---------|
| Backend unit | Jest + ts-jest | `apps/backend/src/**/[topic].spec.ts` (jest key in `apps/backend/package.json`, `rootDir: src`) | `pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/<path>.spec.ts` |
| Backend e2e | Jest + supertest | `apps/backend/test/*.e2e-spec.ts` (`test/jest-e2e.json`) | `pnpm --filter @repo/e2e-web backend-e2e` (harness database only) |
| Web unit | Vitest (jsdom) | `apps/web/**/*.test.ts(x)` (`apps/web/vitest.config.ts`; root `vitest.config.ts` lists it as the only project) | `pnpm --filter @repo/web test` |
| Package tests | `node --test` | `packages/<name>/test/*.test.mjs`, run against `dist/` after `pnpm build` | `pnpm --filter @repo/<name> test` |
| Script and source tests | `node --test` | `scripts/__tests__/*.test.mjs` | `node --test scripts/__tests__/<file>.test.mjs` |
| Web e2e | Playwright (`@repo/e2e-web`) | `packages/e2e-web/tests/*.spec.ts` | `pnpm --filter @repo/e2e-web e2e` |
| Everything CI's "Unit tests" job runs | — | — | `bash scripts/ci-unit-tests.sh` |
| Template-port behaviour | default-mode diff | `packages/e2e-web/baseline/` | `bash packages/e2e-web/baseline/default-mode-diff.sh` |

## Ground rules (accounting)

1. **Existing tests are never modified** to make a change pass: `scripts/__tests__/**`, `packages/*/test/**`, `apps/backend/**/*.spec.ts` (PRD Definition of Done, `docs/DOMAIN-MODEL.md` "Never modified"). If one blocks your change, change your code. Add new test files instead.
2. **Unit tests never connect to a database.** `scripts/ci-unit-tests.sh` forces `DATABASE_URL` to an unreachable port. Mock `@repo/db/client`.
3. **Real Postgres only in a disposable database**: the e2e harness (`e2e`, `backend-e2e`), which starts its own `postgres:16-alpine` container and seeds it with `seed:invoicing`, or PGlite (`apps/backend/src/modules/v1/schema-capability.pglite.*`). Never the configured `invoicing` database, never `pnpm db:push`/`db:seed`/`db:fresh`/`db:migrate` or `pnpm --filter @repo/db push|seed|fresh|drop` against it.
4. **Quarantine**: `.github/ci-quarantine.txt` lists tests that already failed before the port. Don't add to it to hide a new failure.
5. **Source-reading tests** in `scripts/__tests__` (for example `web-api-proxy.test.mjs`) compile and run real source with no network or database. Keep them passing unmodified.

## Backend Unit Testing

Specs live next to the file being tested (`invoice-reports.service.spec.ts`, `invoice-report-policy.spec.ts`). Most construct the service directly and `jest.mock` its boundaries; use `@nestjs/testing` only when you need the DI container.

### Jest configuration (from `apps/backend/package.json`)

```json
{
	"rootDir": "src",
	"testRegex": ".*\\.spec\\.ts$",
	"transform": { "^.+\\.(t|j)s$": ["ts-jest", { "tsconfig": "tsconfig.spec.json" }] },
	"testEnvironment": "node",
	"moduleNameMapper": {
		"^@/(.*)$": "<rootDir>/$1",
		"^@repo/contracts/invoice-calculation$": "<rootDir>/../../../packages/contracts/src/invoice-calculation.ts",
		"^@repo/db/workspace-access$": "<rootDir>/../../../packages/db/src/workspace-access.ts"
	}
}
```

The real `moduleNameMapper` lists each `@repo/contracts/<sub-path>` a spec uses. A new spec importing a sub-path that isn't listed needs an entry (that is an edit to `apps/backend/package.json`, not to a test).

### Mocking the database (real pattern)

```typescript
jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Invoice report tests must not connect to a database")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
```

`invoice-reports.service.spec.ts` then gives the service a fake `db` whose `execute` captures the SQL (rendered with `new PgDialect().sqlToQuery(...)`), so the spec can assert the company and branch scope in the generated query.

### Test data factories

```typescript
function reportRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 1,
		invoiceNo: "BR-000001", // a string; leading zeros kept (P07)
		issueDate: "2026-12-02", // Asia/Manila business date (P06)
		originalAmount: "100.00", // decimal string, never a number (P05)
		outstandingAmount: "0.00",
		...overrides,
	}
}
```

- Type fixtures from `V1Outputs[...]` where possible; accept `Partial<T>` overrides.
- Money is asserted as strings (`"70.00"`), never with floating-point maths.

### Drizzle chain mocks

When a service uses the query builder rather than `execute`, mock only the chain it calls:

```typescript
function selectReturning(rows: unknown[]) {
	const where = jest.fn().mockResolvedValue(rows)
	const from = jest.fn().mockReturnValue({ where })
	return { db: { select: jest.fn().mockReturnValue({ from }) }, where }
}
```

### What to cover in an accounting backend spec

- Access: an actor without the page grant or company gets `ForbiddenException`; branch staff can't reach another branch (P02, P04).
- Scope: the query filters by the resolved actor's company/branch, not by input or headers.
- Money, dates and numbering as above; idempotent retry behaviour where the endpoint writes (P09).
- Errors: NestJS exceptions surface with the right status through `withHttpErrors`.

## Backend e2e (`apps/backend/test/*.e2e-spec.ts`)

Run them only through the harness:

```bash
pnpm --filter @repo/e2e-web backend-e2e
```

It starts the throwaway database (push and demo seed, no app servers) and runs `pnpm --filter @repo/backend test:e2e` against it. `test/setup-env.ts` refuses to run unless `E2E_HARNESS_DATABASE_URL` is set, is on loopback, and every database URL key equals it; then `test/db-ready.ts` waits for it. Running `test:e2e` directly fails on purpose. Specs mirror `bootstrap.ts` (global prefix `api`, URI versioning) and use `supertest`; see `test/health.e2e-spec.ts`.

## Web unit testing (Vitest)

- Files: `*.test.ts` / `*.test.tsx` next to the code in `apps/web` (for example `features/auth/api/auth-error.test.ts`).
- Config: `apps/web/vitest.config.ts` (jsdom, globals, `vitest.setup.ts`, `@/` and `@repo/*` aliases, `server-only` stubbed).
- Run: `pnpm --filter @repo/web test`, or one file with `pnpm --filter @repo/web exec vitest run <path>.test.ts`.
- Test hooks and helpers, not visuals. Check workspace-switch clearing (P03), distinct loading/empty/denied/failed states (P11) and disabled duplicate submits (P08).

## Package tests (`node --test`)

```bash
pnpm --filter @repo/contracts test    # = pnpm build && node --test test/*.test.mjs
```

Tests import the built `dist/` output and use `node:test` + `node:assert/strict`. They never connect to a database. Do not add Vitest to a package.

## Web e2e (Playwright)

```bash
pnpm --filter @repo/e2e-web exec playwright install chromium   # once
pnpm --filter @repo/e2e-web e2e                                 # all specs
pnpm --filter @repo/e2e-web e2e -- tests/auth.spec.ts           # one spec
```

The harness builds and starts backend (`:3000`) and web (`:3001`) against its own container and writes demo credentials only to `packages/e2e-web/.auth/demo-accounts.json` (git-ignored). Type passwords with `fillSecret()` so they never appear in step titles. See `packages/e2e-web/README.md` for the covered journeys and options (`E2E_SKIP_BUILD`, `E2E_KEEP`, `E2E_NO_WEBSERVER`).

## Test Commands

```bash
bash scripts/ci-unit-tests.sh                                          # CI's Unit tests job
pnpm test                                                              # turbo run test
pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/<path>.spec.ts
pnpm --filter @repo/backend test:watch
pnpm --filter @repo/backend test:cov
pnpm --filter @repo/web test
node --test scripts/__tests__/<file>.test.mjs
pnpm --filter @repo/e2e-web e2e
pnpm --filter @repo/e2e-web backend-e2e
```

## Test Organization Rules

1. **Backend unit** (`[topic].spec.ts`) next to the file being tested.
2. **Backend e2e** (`*.e2e-spec.ts`) in `apps/backend/test/`, harness only.
3. **Web unit** (`*.test.ts(x)`) next to the code in `apps/web`.
4. **Package tests** in `packages/<name>/test/*.test.mjs`; **script tests** in `scripts/__tests__/`.
5. **Browser journeys** in `packages/e2e-web/tests/`.
6. Factories and mock helpers at the top of the spec file; no test barrel files.

## Writing Good Tests

- **Name tests descriptively**: `"refuses branch staff reading another branch"` not `"test error"`.
- **One behaviour per `it()`/`test()`**.
- **Use factory functions** with overrides; keep money as strings.
- **Mock at boundaries**: the database client, actor policy, external APIs; not internal functions.
- **Test error and denial paths**: validation, not-found, forbidden, workspace changed.
- **Clean up**: close apps in `afterAll`; restore mocks.
- **Never** weaken or edit an existing test to get green.
