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

## App version and minimum version (REL-7, REL-8)

Once the installed build is known (`package_info_plus`, read at start-up), the Android and iOS apps add two headers to every request (`lib/services/api/app_version_interceptor.dart`):

| Header           | Value                                             |
| ---------------- | ------------------------------------------------- |
| `X-App-Version`  | The installed version, `x.y.z` (no build number). |
| `X-App-Platform` | `android` or `ios`.                               |

A request without `X-App-Platform` is the web app or another client; the server never checks its version.

`GET <API_BASE_URL>/v1/mobile/app-info` is public (no session) and sent with `Cache-Control: no-store`. It returns the registered software identity shown on the About screen and the oldest build the server accepts on each platform (`null` means every build is accepted):

```json
{
	"softwareName": "Quanby E-Invoicing",
	"softwareVersion": "1.0.0",
	"softwareVersionLabel": "Version 1",
	"minVersion": { "android": "1.0.1", "ios": null }
}
```

The app asks at start-up and each time it returns to the foreground (`AppUpdateGate`, `lib/core/app_info/`). When the installed version is older than its platform's minimum, the app shows only the "Update required" screen, with a button to the store. Versions compare as numbers (`1.9.0` is older than `1.10.0`). If the server can't be reached or its answer can't be read, the app carries on as it was.

The server also refuses a write (any method except `GET`, `HEAD` and `OPTIONS`) from an older build with `426`:

```json
{
	"success": false,
	"error": {
		"code": "APP_UPDATE_REQUIRED",
		"message": "This version of the app is no longer supported. Update to 1.0.1 or later.",
		"details": { "platform": "android", "minimumVersion": "1.0.1" }
	},
	"timestamp": "2026-12-13T02:00:00.000Z"
}
```

On a `426` the app reads `error.details.minimumVersion` and shows the same screen. Reads are never refused, so a screen that is already open keeps loading. A missing or unreadable `X-App-Version` from a mobile platform counts as older.

**Raising the minimum.** Publish the fixed build to Google Play and the App Store first and wait until it is available. Then set `MOBILE_MIN_VERSION_ANDROID` and/or `MOBILE_MIN_VERSION_IOS` (`x.y.z`) in the backend environment and restart the backend. Unset, or a value that is not `x.y.z`, means every build is accepted. There is no database setting.

**Store links.** The Update button opens `https://play.google.com/store/apps/details?id=com.quanby.einvoicing` on Android. On iOS it opens the address passed at build time with `--dart-define=APP_STORE_URL=https://apps.apple.com/…`; without it, an App Store search for invoices.ph.

**Known limitation.** Better Auth sign-in is mounted outside the Nest middleware, so an old build can still sign in. The start-up check blocks it right after.

## Web-only adapters

`mobile-families.json` lists every Next.js route handler under `apps/web/app/api` and `apps/web/app/upload` (except the transparent `/api/v1/[...path]` proxy) as **"web-only, not for mobile"**, with the backend path it forwards to. For example, the web's `/api/v1/customers` forwards to `/api/v1/workspace-data/customers`, and `/api/setup/checklist` to `/api/v1/workspace-data/checklist`. Call the forwarded backend path.

## When the contract changes

A PR that changes an operation the mobile app uses shows a **Mobile contract** table in the CI job summary: operations added, removed or changed (method or path, status, mounted, request schema, response schema). When a REST controller in `families.mjs` changes shape, update its entry in the same PR.
