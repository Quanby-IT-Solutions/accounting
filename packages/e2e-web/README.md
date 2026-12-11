# @repo/e2e-web

Browser end-to-end tests (Playwright, Chromium). Ported from the template's `packages/e2e-web` (E2E-2) and trimmed to accounting.

## Run everything (recommended)

```sh
pnpm --filter @repo/e2e-web exec playwright install chromium   # once
pnpm --filter @repo/e2e-web e2e
```

`scripts/run-e2e.mjs` owns its database for the whole run:

1. It starts a throwaway `postgres:16-alpine` container (database `invoicing`, random password, random loopback port). Docker must be running.
2. It runs the existing `pnpm --filter @repo/db push` and `seed:invoicing --credentials-file .auth/demo-accounts.json` against that container. The demo passwords go only to that `0600` file.
3. It builds and starts the backend (port 3000) and the web app (port 3001) single-origin, so the web app proxies `/api` the way production does.
4. It runs Playwright, then stops both servers and removes the container, including after a failure or Ctrl-C.

It never reads a database URL from `.env` files or the shell: every URL key is replaced with the container's URL. The backend runs from an empty temp directory, so it loads no `.env`. The auth secret is generated per run.

Options: `E2E_SKIP_BUILD=1` reuses the existing builds. `E2E_KEEP=1` leaves the stack running after the tests. Pass Playwright arguments after `--`, for example `pnpm --filter @repo/e2e-web e2e -- tests/auth.spec.ts`. Ports 3000 and 3001 must be free; to use others, set `E2E_BASE_URL` and `E2E_BACKEND_URL`.

## Run against servers you started

Set `E2E_NO_WEBSERVER=1` and run `pnpm --filter @repo/e2e-web test:e2e`. The specs read `.auth/demo-accounts.json`, so seed a **disposable** `invoicing` database with `seed:invoicing --credentials-file packages/e2e-web/.auth/demo-accounts.json` first. Never point this at the shared database. The root `db:*` commands refuse it (E2E-1).

## What's covered

| Spec | Journey |
|---|---|
| `global.setup.ts` | The North client administrator signs in once; the session is stored for the authenticated project |
| `tests/auth.spec.ts` | Sign-in lands on `/dashboard` with the branch workspace and account shown; the session cookie is HttpOnly; a signed-out visitor is sent to `/login` |
| `tests/auth-negative.spec.ts` | Wrong credentials show the generic error and set no session cookie |
| `tests/authenticated.spec.ts` | A stored session opens the dashboard without signing in again |
| `tests/offline-worker.authenticated.spec.ts` | E2E-3: auth and buyer-link responses never reach Cache Storage; a 5xx navigation isn't cached and the fresh page returns after recovery; saving the dashboard offline is `fixme` (OFF-1) |
| `tests/security-headers.authenticated.spec.ts` | E2E-4: header set through the web app and direct, for the active profile; CI also runs it with `SECURITY_HEADERS_PROFILE=strict` |
| `tests/workspace-isolation.spec.ts` | E2E-4: after North signs out and South signs in, no North customer appears in the page, API, IndexedDB or Cache Storage; branch staff editing `x-workspace-branch-id` get 403 and the UI shows a denied state |
| `tests/offline-worker-signout.spec.ts` | E2E-3: sign-out clears the user's offline workspace context; the saved-pages half of P03 is `fixme` (OFF-1) |
| `tests/issue-invoice.spec.ts` | E2E-5: North admin creates and posts a one-line invoice in North Branch; the number is in the `SI-B001-` series and the form's totals equal the server's strings; the saved PDF is prepared and opens; a buyer link opens in a fresh context without a session; a wrong token gets 404. Expired link is `fixme` (fixed 7-day TTL). Journeys list: `docs/CRITICAL-JOURNEYS.md` |

## Secrets in reports

CI uploads `playwright-report/` when the job fails. It holds no passwords: passwords are typed through `fillSecret()` (no value in step titles) and traces are off. `.auth/` is git-ignored and never uploaded.

## Backend e2e (E2E-6)

`pnpm --filter @repo/e2e-web backend-e2e` starts the same throwaway database (push and demo seed, no app servers) and runs `pnpm --filter @repo/backend test:e2e` against it. `apps/backend/test/setup-env.ts` refuses to run unless every database URL the specs could read is that container's, then waits for it with `test/db-ready.ts`. Running `test:e2e` directly fails on purpose. Specs that already failed before this package are listed in `docs/TEMPLATE-SYNC.md`.
