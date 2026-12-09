# Mobile API

How the mobile app reaches the backend, and where to find the pinned contract it builds against (FND-1, guide §7 "API entry point" and "Contract export").

## Base URL per environment

The app takes its base URL from `--dart-define=API_BASE_URL=…` (`lib/core/constants/api_constants.dart`). Every path in the contract is appended to `<API_BASE_URL>/v1`, for example `<API_BASE_URL>/v1/sales-invoice-official-receipt/invoices`.

| Environment | `API_BASE_URL`                                                                                                                  | Notes                                                                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development | Debug default `http://10.0.2.2:3000/api` (Android emulator), `http://localhost:3000/api` (iOS simulator)                        | Local backend on `:3000`. A physical phone needs `API_BASE_URL` set to the machine's LAN address, and that origin added to the local backend `.env` (`CORS_ORIGINS`, `BETTER_AUTH_TRUSTED_ORIGINS`).                                               |
| Sandbox     | `http://10.0.2.2:3000/api` (Android emulator), `http://localhost:3000/api` (iOS simulator); a phone uses the host's LAN address | `pnpm --filter @repo/e2e-web sandbox` (FND-2): a disposable stack with its own database, seeded with `seed:invoicing`, never the shared `invoicing` database. Accounts: `accounts.md`. A phone needs `SANDBOX_EXTRA_ORIGINS=http://<LAN IP>:3000`. |
| Staging     | Not provisioned                                                                                                                 | No staging API host exists. The backend team publishes one here when it does; until then, test against the sandbox.                                                                                                                                |
| Production  | `https://qcas-be.quanbyit.com/api`                                                                                              | The API host, not the web host `https://qcas.quanbyit.com`. Release builds require `https://`.                                                                                                                                                     |

Call the **backend host**. The web host also answers `/api/v1/*` through its proxy, but its other API-like URLs are Next.js adapters that exist only in the web app (see "Web-only adapters" below).

## The contract artifact

CI publishes it on every push to `electronic-invoicing` and on every PR: the **Mobile contract** job in `.github/workflows/ci.yml`, artifact `mobile-contract-<commit>` (kept 90 days). Build against the artifact of the commit you target, not against web URLs.

| File                   | What it holds                                                                                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openapi.json`         | `/api/v1/spec.json` as served by the backend with `ENABLE_API_DOCS=true`, with `info.x-backend-commit`. It covers the routers registered for docs (`apps/backend/src/config/api-versions.config.ts`) plus Better Auth. |
| `orpc-contract.json`   | Every oRPC procedure (`@repo/contracts`), including routers not in `spec.json` (credits, reports, payments): method, path, input and output JSON Schema.                                                               |
| `mobile-families.json` | The guide §7 family map. For each operation: status, transport, request/response examples, field semantics and error examples.                                                                                         |
| `manifest.json`        | Backend commit, counts, operations that are **not mounted**.                                                                                                                                                           |

Build it locally (no database; the backend runs from an empty directory with an unreachable `DATABASE_URL`):

```bash
node scripts/mobile-contract.mjs build          # writes packages/contracts/mobile/*.json
node scripts/mobile-contract.mjs diff --base <old-dir> --head <new-dir>
```

### Reading an operation in `mobile-families.json`

- `status`: `mobile` (use it), `gated` (exists, but its feature is not approved for mobile, guide §8), `contract-only-not-mounted` (described but not served), `web-only` (a Next.js adapter).
- `mounted`: CI calls every operation without a session on the built backend. `true` means the route answered (401, or 400 for public routes); `false` means it answered like a route that does not exist.
- `transport`: `orpc` (schemas from the contract), `rest` (no contract; shapes written in `scripts/lib/mobile-contract/families.mjs` from the controller and service named in `source`), `better-auth`.
- `request` / `response`: `example` plus `semantics`, which name the field paths that are `money` (decimal strings), `moneyAsNumber`, `businessDates` (`YYYY-MM-DD`, Asia/Manila), `dateTimes` (ISO 8601 UTC), `uuids`, `enums` (with their values), `nullable` and `optional`.
- `errors`: `captured` entries are real responses from the probe; `envelope` entries show the documented body for that status; `adapter` entries show the `{ message }` body of the raw workspace-data adapters.

### Error bodies

| Source                                        | Body                                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Guards and REST controllers (Nest filter)     | `{ "success": false, "error": { "code", "message", "details"? }, "timestamp" }`                            |
| Contract handlers (oRPC)                      | `{ "defined", "code", "status", "message", "data"? }`; input validation puts the problems in `data.issues` |
| Workspace-data adapters (`/workspace-data/*`) | `{ "message" }` with the status                                                                            |
| Malformed or oversized JSON                   | `{ "statusCode", "code", "message" }`                                                                      |

Classify errors by status and code, never by message text.

### Known exceptions to the money rule (P05)

The artifact lists these under `moneyAsNumber` rather than hiding them. Send exact decimal values; the server's responses carry decimal strings.

- `invoiceCredits.requestCreditMemo` input `returnAmount`, `outputVatAmount` and `invoiceCredits.requestRefund` input `refundAmount` are JSON numbers in the contract.
- `POST /accounting/invoice-pdf` draft `receipt` amounts are JSON numbers. The draft renderer only lays out a PDF; never treat its numbers as authoritative totals.

## Web-only adapters

`mobile-families.json` lists every Next.js route handler under `apps/web/app/api` and `apps/web/app/upload` (except the transparent `/api/v1/[...path]` proxy) as **"web-only, not for mobile"**, with the backend path it forwards to. For example, the web's `/api/v1/customers` forwards to `/api/v1/workspace-data/customers`, and `/api/setup/checklist` to `/api/v1/workspace-data/checklist`. Call the forwarded backend path.

## When the contract changes

A PR that changes an operation the mobile app uses shows a **Mobile contract** table in the CI job summary: operations added, removed or changed (method or path, status, mounted, request schema, response schema). When a REST controller in `families.mjs` changes shape, update its entry in the same PR.
