# DLV-4 verification record

- **Ticket:** DLV-4 Open verified app links for buyer and scan destinations
  (`docs/mobile/TICKETS.md`, item 51).
- **Dependencies:**
  - DLV-1 (`ad99f514`): done.
  - ACC-3 (the app-link allowlist): done, but without the `.well-known`
    files; this ticket adds them.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox, built with `APP_LINK_HOSTS=invoices.example.test`.
- **How it works:** [`../buyer-app-links.md`](../buyer-app-links.md).

## Decisions

- **Asked (owner, 2026-12-11): "Env-gated web route".**
  - The ticket needs `/.well-known/assetlinks.json` and
    `/.well-known/apple-app-site-association`, a web change, which the goal
    reserves for the owner.
  - The owner chose two Next.js route handlers that serve the files only
    when new keys are set (`APP_LINK_ANDROID_PACKAGE`,
    `APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS`, `APP_LINK_IOS_APP_IDS`).
    Unset (default), both answer 404, as before.
  - DOMAIN-MODEL said the files were static under `public/`; it now says
    env-gated routes, following the owner's decision. The keys are in
    DOMAIN-MODEL "Setting keys" and `apps/web/.env.example`.
- **Standing:**
  - No capability key: the buyer view is public and the token is the only
    authority (ticket and guide §2).
  - No backend or contract change: `publicInvoice` and `publicInvoicePdf`
    already exist and are anonymous.
  - The scan destination opens as the existing invoice detail, which asks
    the server (INV-2).
- **Existing tests:** none changed.
  - `password_change_test` requires `/invoices/42` never to be remembered,
    so the scan link keeps its own path (`/accounting/sales-invoice/scan/<id>`),
    which is the one remembered through sign-in.
- **Tooling:** `apps/web/tsconfig.json` includes `app/.well-known/**/*.ts`,
  because TypeScript and ESLint skip dot-folders otherwise.

## Scope extracted from the ticket

- **User story:** a public buyer-link holder opens the invoice in the app or
  browser without an account.
- **Risky flow:** RF-6 Link and QR authorization.
- **Out of scope:** QR camera scanning (DLV-3).
- **Endpoints:**
  - `einvoiceFunctional.publicInvoice` (`GET /einvoice/buyer/{token}`).
  - `publicInvoicePdf` (`/pdf`).
  - The scan destination's detail uses `salesInvoices.get`.
- **Tables:** `buyer_invoice_links` (read by the server through the token's
  hash). No column added.
- **Current → required:**
  - Before: only `/reset-password` links opened, and no association files
    were served.
  - Now: buyer and scan links, the public buyer view, sign-in then a
    recheck for scan links, and env-gated association files.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | With App Links / Universal Links files for the configured host, a buyer link opens the public view via `publicInvoice` and `publicInvoicePdf`, with no workspace and no staff actions | PASS | **Web:** with the keys set, the built server answers `/.well-known/assetlinks.json` (package and fingerprints) and `/.well-known/apple-app-site-association` (app IDs; only `/reset-password`, `/buyer-invoice/*`, `/accounting/sales-invoice/scan/*`) with 200 JSON; unset, both answer 404. `well-known.test.ts`: 4 passed. **App:** the manifest's `autoVerify` filter adds the buyer and scan prefixes for each `APP_LINK_HOSTS` host. **Widget:** the buyer link opens at the same path in any session state. The view shows the invoice number, the expiry ("Philippine time … only this invoice") and the PDF pages, with Share and Print. The only requests are the two public GETs, carrying no cookie or `x-workspace-*` header. There are no tabs and no buyer link or email action. **Device (run 5):** a real buyer link (made in memory, never printed) opened through `https://invoices.example.test/buyer-invoice/<token>` showed "Invoice SI-B001-000000000001", its expiry and page 1. `GET /einvoice/buyer/TOKEN` 200 and `/pdf` 200, sent with no cookie or workspace header. |
| 2 | An expired or foreign token shows the expired state and reveals no invoice data | PASS | **Widget:** a 404 shows only "This invoice link has expired or is not valid…", with no invoice number, no share and no PDF request. A token expiring between the two reads shows the same. A malformed token is never sent. A 5xx is failed with Retry, not expired. **Red check:** not treating 404 as expired fails 3 tests; restored, all pass. **Device (run 5):** a foreign 43-character token got 404 and showed only the expired state, with no invoice number and no second PDF request. |
| 3 | A link to any other host or route is ignored, with no navigation to an external URL | PASS | **Unit:** other hosts, `http`, another port, a user part, short or nested tokens, malformed or zero scan IDs, other routes and no configured host give no location. The query and fragment never carry onward. The reset link still opens as before. **Device (run 5):** `https://evil.example.com/buyer-invoice/<token>` and `https://invoices.example.test/dashboard` left the app on the same screen, with no request sent. |
| 4 | A scan link while signed out asks for sign-in, then checks access again before showing anything | PASS | **Unit:** signed out, the scan path goes to `/login?from=<scan path>`. Through workspace selection it is remembered, and then lands on `/invoices/<id>`. It becomes the detail only when signed in with a workspace. **Device (run 6):** with the app signed out, the scan link showed the sign-in screen and asked nothing about the invoice. After sign-in: client and branch workspaces, then `GET /invoices` and `GET /invoices/1` 200, after the sign-in, then "Invoice SI-B001-000000000001". |

There's no audited 403: the buyer view is public, and the scan destination's
access is the existing invoice detail's (INV-2).

## Device run notes

| Run | Tests | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1 | both | AC1-AC3 failed on a test assertion; AC4 hung | **Test:** the masked log path `<token>` was percent-encoded; AC4 waited with `pumpAndSettle` | Test: a plain `TOKEN` marker; `until` instead of `pumpAndSettle` |
| 2 | both | AC1-AC3 passed; AC4 failed | **Test:** the previous test's session survived the relaunch | Test: sign out through the app first |
| 3 | AC4 | failed | **App defect, found by the debug run and a screenshot:** a signed-out scan link opened the invoice detail without asking for sign-in. go_router does not run the top-level redirect again on the location returned for an external link, so the sign-in rules never saw it (the scan route's own redirect then sent it to the detail) | App: the router applies `appRedirect` to the link's in-app location in the same call. The scan to detail step moved into `appRedirect` (step 7, after every sign-in and workspace rule) |
| 4 | AC4 | failed (stuck on the scan page, signed out) | Same go_router behaviour, before the fix above was complete | (fix above) |
| 5 | both | AC1-AC3 passed; AC4 failed after sign-in (stuck on the scan page) | **App defect:** after sign-in the redirect returned the remembered scan path, which go_router again did not redirect to the detail | App: `appRedirect` lands a signed-in user on the invoice detail directly when the destination is a scan path. Unit tests cover it |
| 6 | AC4 | passed | | |

The same go_router behaviour also explains the long-standing
`password_recovery_test` › "a disallowed launch link falls back to the usual
start" failure, which earlier records listed as pre-existing. With the fix it
passes; the full suite is now green.

## Accessibility (widget tests)

- **Labels:** the PDF pages are read as "Page 1 of 2"; Share and Print have
  tooltips; Close is a labelled button.
- **Keyboard:** Tab reaches "Share or save".
- **Layout:** no overflow at 320 px with 200 % text, for the invoice and for
  the expired state.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** the expired state is a full-screen message; a failure offers
  Retry.

## Console and network (owner's standing rule)

- **Logcat (runs 5 and 6):** 0 Flutter errors; 0 matches for a buyer token
  (`buyer-invoice/…` or `einvoice/buyer/…` followed by a token),
  `Idempotency-Key` or `session_token`.
- **Network:** the device log masks the token (`/einvoice/buyer/TOKEN`).
  Every request was 2xx except the deliberate AC2 `GET /einvoice/buyer/TOKEN`
  404 (foreign token).

## Web

- `apps/web` gains two route handlers, `features/app-links/lib/well-known.ts`,
  three optional server env keys, and a `tsconfig` include.
- No existing page or endpoint changed, and the defaults serve 404 as
  before.
- The existing Playwright spec `tests/credit-memo-list.spec.ts`: 2 passed (its
  build lists `ƒ /.well-known/apple-app-site-association` and
  `ƒ /.well-known/assetlinks.json`).
- **Built server (`next start`):**
  - keys unset: both 404;
  - keys set: both 200 `application/json` with the expected bodies.
- **Web checks:** ESLint, Prettier and `tsc` clean; vitest 9 passed.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean (an accidental reformat of four untouched files was reverted) |
| `flutter test` (whole suite) | 1067 passed, 0 failed |
| `flutter test test/buyer_app_links_test.dart` | 14 passed |
| Red check (AC2: 404 not treated as expired) | 3 failed while broken; all passed restored |
| Device `integration_test/buyer_app_links_test.dart` | AC1-AC3 passed (run 5); AC4 passed (run 6); notes above |
| Web vitest (`well-known.test.ts` plus existing) | 9 passed |
| Web ESLint, Prettier, typecheck | clean |
| Web built server, `.well-known` routes | 404 unset; 200 JSON set |
| Web Playwright `credit-memo-list.spec.ts` | 2 passed |
| Backend, contracts | unchanged, so not run |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
- **Resolved here:** the `password_recovery_test` failure listed in earlier
  records (see the device run notes).
