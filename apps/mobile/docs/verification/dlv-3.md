# DLV-3 verification record

- **Ticket:** DLV-3 Scan a printed invoice QR (`docs/mobile/TICKETS.md`, item
  52).
- **Dependency:** DLV-4 (`93b8f4fa`), done.
- **Branch:** `mobile-app`.
- **Recorded:** 2026-12-11.
  - Device: Android emulator (`Pixel_8_Pro`, `emulator-5554`) against a
    fresh FND-2 sandbox, built with `APP_LINK_HOSTS=invoices.example.test`.
  - Backend: the E2E harness database (never the shared database).
- **How it works:** [`../invoice-qr-scan.md`](../invoice-qr-scan.md).

## Decisions

All are standing decisions (`.ruler/mobile-rules.md` "Ticket defaults"). The
owner was asked nothing.

- **Additive read endpoint:** `salesInvoices.scanLookup` (`GET
  /sales-invoice-official-receipt/invoices/{id}/scan`).
  - Why: AC5 needs the server to refuse (403) and audit a scan without
    `invoice.register.view`. `salesInvoices.get` has no page-grant check
    and the web uses it as a shared read, so adding one there would change
    web behaviour.
  - The new route requires `/accounting/sales-invoice`, keeps `get`'s
    company and branch scope, and answers only `{id}`.
  - The web is unchanged and doesn't call it.
- **Audit marker:** `@AuditPageDenial({ module: "sales-invoice", entityName:
  "Sales invoice scan" })` on the new handler.
- **Grant:** `invoice.register.view` is unchanged (grant
  `/accounting/sales-invoice`, the server's rule). The DOMAIN-MODEL row now
  names the scan lookup.
- **UI:**
  - "Scan invoice QR" on the invoice register (the ticket's screen).
  - The scanner at `/invoices/scan`.
  - Results use StateView, with Retry to scan again.
  - The invoice number search is always on the screen.
- **No write:** a scan writes nothing, so there's no write-register row.
- **Package:** `mobile_scanner` 7.5.0, the package the ticket names. Only its
  entry was added to `pubspec.lock`; the local Flutter SDK is older than the
  lock's, so the local re-resolve's downgrades of `image_picker_ios` and
  `file_selector_macos` were not committed.
- **Existing tests:** none changed. `invoice_register_test` › AC5 caught a
  defect in this ticket's register change (below), which was fixed in the
  code.

## Scope extracted from the ticket

- **User story:** a user with `invoice.register.view` scans a printed
  invoice's QR to open its record quickly.
- **Risky flow:** RF-6 Link and QR authorization.
- **Out of scope:** generating QR copies (server).
- **Endpoints:**
  - `salesInvoices.scanLookup` (new).
  - `salesInvoices.get` (INV-2 detail).
  - `einvoiceFunctional.publicInvoice` / `pdf` (a buyer QR, DLV-4).
- **Tables:** `sales_invoice` (`id`, `company_id`, `branch_id`, through the
  service's scope). No column added.
- **Current → required:**
  - Before: no scanner; a scan link opened only from outside the app
    (DLV-4).
  - Now: an in-app scanner; the server checks each staff QR before any
    detail opens; buyer QRs open the public view; other QRs are ignored;
    there's a number-search fallback; refusals are audited.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | A QR for `/accounting/sales-invoice/scan/{id}` on the configured host loads the invoice through the server in the current workspace and opens INV-2 detail | PASS | **Unit:** a staff QR on the approved host names its invoice. **Widget:** the scan sends `GET …/invoices/7/scan` (`no-store`) and only then opens the detail for 7. **Backend e2e:** an invoice in the staff's company and branch answers exactly `{id}`. **Device (run 2):** branch staff tap "Scan invoice QR" on the register and scan invoice 1's QR. `GET …/invoices/1/scan` 200, then `GET …/invoices/1`, and "Invoice SI-B001-000000000001" opens. |
| 2 | Another company's invoice or an altered ID: the server denies, and the app discloses nothing | PASS | **Widget:** 404 and 400 show only "This invoice can’t be opened in your current company and branch." with no detail, and an answer naming a different ID is not trusted either. **Backend e2e:** another company's invoice and an altered ID are refused (4xx) with nothing about the invoice in the answer, also with workspace headers naming the other company (P02). **Device (run 2):** another company's invoice (2) and an altered ID (100001) each got 404 and showed only that message; no detail request was made. |
| 3 | An unsupported host or a buyer link never opens staff details; a buyer link opens the public view | PASS | **Unit:** other hosts, `http`, altered paths, other routes, relative paths and plain text are unsupported; a buyer link is a buyer link. **Widget:** another host shows "not an invoice from this app" with no request; Retry scans again; a buyer link opens the public view with no staff lookup. **Device (run 2):** an `evil.example.com` scan QR showed the unsupported message with no request. A real buyer link (made in memory) opened the public view: invoice, expiry, no tabs. |
| 4 | With camera permission denied, manual invoice number search stays available | PASS | **Widget:** with the camera refused, the screen says so; the "Invoice number" search opens the register filtered by that number, with no lookup. **Device (run 2):** the camera refused, then the search for `SI-B001-000000000001` showed that invoice in the register. |
| 5 | Without `invoice.register.view`, a valid staff QR: the server returns 403, audits it, and the app shows denied | PASS | **Widget:** a 403 shows "Your account can’t open invoices in this workspace." and no detail; the lookup is sent even without the key. **Red check:** skipping the server lookup (opening the detail from the QR's ID) fails AC1, AC2, AC5, the 5xx test and a11y (5 failed); restored, all pass. **Backend e2e:** without the grant, 403 with exactly one audit row (`Sales invoice scan`, own company, GET, `requiredPages ["/accounting/sales-invoice"]`). **Device (run 4):** with the invoice grants removed, the scan got 403, denied showed, and there was no invoice number. The SELECT is below. |

### Read-only SELECT (sandbox Postgres)

```sql
SELECT a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.new_values->>'path' LIKE '%/scan' AND a.new_values->>'outcome' = 'denied' ORDER BY a.id;
```

| module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sales-invoice | Sales invoice scan | t | t | denied | 403 | GET | /api/v1/sales-invoice-official-receipt/invoices/1/scan | ["/accounting/sales-invoice"] |
| sales-invoice | Sales invoice scan | t | t | denied | 403 | GET | /api/v1/sales-invoice-official-receipt/invoices/1/scan | ["/accounting/sales-invoice"] |

There is one row per forced scan: run 2's AC5 and run 4's AC5.

## Device run notes

The emulator camera can't be pointed at a printed QR from a test, so the
device test replaces only the camera view (`qrCameraProvider`) with one that
hands over the decoded text. The lookup, routing, public view, register
search and audit are real. Live decoding is `mobile_scanner`'s own (not
exercised here).

| Run | Tests | Result | Cause | Fix |
| --- | --- | --- | --- | --- |
| 1 | both | AC1 passed, then the AC2 loop failed; AC5 got its 403 but failed the clean-network check | **Test:** reopening the scanner with `go` to the same location did nothing; INV-1's deliberate register 403 was not in the allowed list | Test only: Retry when on a result; allow the register's 403 |
| 2 | both | AC1-AC4 passed; AC5 failed | **Test:** the helper tapped the dashboard's Retry (no grants) instead of opening the scanner | Test only: Retry only when a scan result shows |
| 3 | AC5 | failed at start | **Environment:** `Software caused connection abort` on the test's first admin request, just after install (the sandbox answered `/health` 200 and the emulator reached the host) | none; re-run |
| 4 | AC5 | passed | | |
| Final | both, whole file | passed | Fresh sandbox and seed, run once after the fixes above, so the acceptance evidence is one full run | |

## Defect found in this ticket's code

The register's search box was first created as a `late final` reading the
provider. On the denied path the screen never built it, so `dispose()` read
`ref` after unmounting. `invoice_register_test` › AC5 failed. The box is now
created eagerly and filled in `initState`; the register test and the scan
test then passed (32).

## Accessibility (widget tests)

- **Labels:** the camera view is labelled "Camera view. Point it at the QR
  code on a printed invoice."; the title is a header; "Invoice number" is a
  labelled field; the search button has a tooltip.
- **Keyboard:** Tab reaches the invoice number field.
- **Layout:** no overflow at 320 px with 200 % text, for the camera, a denied
  result and the camera refused.
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** results are full-screen messages with Retry; the camera
  message is a live region.

## Console and network (owner's standing rule)

- **Logcat (runs 2 and 4):** 0 Flutter errors; 0 matches for a buyer token,
  `Idempotency-Key` or `session_token`.
- **Network:** every request was 2xx except the deliberate ones:
  - AC2 `…/2/scan` and `…/100001/scan` 404.
  - AC5 `…/1/scan` 403.
  - `GET /sales-invoice-official-receipt/invoices` 403 (INV-1's register
    still asks, so the server audits).
  - `GET /invoice-reports` 403 (the dashboard without the grants).

## Web

`apps/web` is unchanged. The new route is additive, and `get` is untouched.
No web check was needed.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (changed files) | clean |
| `flutter test` (whole suite) | all passed except `invoice_register_test` › AC5, a defect in this ticket (fixed); then `invoice_register_test` and `invoice_scan_test` 32 passed |
| After merging `origin/mobile-app` (PR #38) before the push | `flutter analyze` no issues; `flutter test` 1095 passed, 0 failed |
| `flutter test test/invoice_scan_test.dart` | 10 passed |
| Red check (skip the server lookup) | 5 failed while broken; all passed restored |
| Device `integration_test/invoice_scan_test.dart`, **final full run** (fresh sandbox, fresh seed, the whole file once, after the test fixes) | **2 of 2 passed** (AC1-AC5): `…/1/scan` 200 then the detail; `…/2/scan` and `…/100001/scan` 404; the buyer QR opened the public view; number search found the invoice; AC5 `…/1/scan` 403. Logcat 0 Flutter errors, 0 secrets; only deliberate non-2xx |
| Device, earlier runs 1-4 | AC1-AC4 passed (run 2), AC5 passed (run 4); notes above |
| Backend e2e `invoice-scan.e2e-spec.ts` (harness) | 3 passed (one run) |
| Backend and contracts ESLint, Prettier, typecheck | clean (pre-existing typecheck issues only) |
| Contracts `node --test` | 182 passed |
| `scripts/ci-unit-tests.sh` | Jest all passed (216 suites, 3220 tests); pre-existing node failures below |
| Sandbox SELECT | final run's fresh sandbox: exactly 1 audit row (`Sales invoice scan`, own company, branch staff, denied, 403, GET `…/1/scan`); earlier sandbox: 2 rows, one per forced scan |

## Pre-existing failures (untouched code, noted once)

- **`scripts/ci-unit-tests.sh` (node tests):** `auth-registration`,
  `global-api-errors`, `invoice-pdf-export` (2), `password-reset-http`.
- **Backend typecheck:** TS2571 in `customers-dto.spec.ts` and
  `products-services-dto.spec.ts`.

## Store declarations

- The Play Data Safety answers (`.ruler/skills/mobile-store-release/SKILL.md`)
  now list camera use on the device and Google ML Kit's anonymous diagnostics
  (Android, DLV-3).
- The iOS privacy manifest is unchanged: Apple Vision decodes on the device,
  and camera access was already declared for INV-12.
- Live decoding of a printed QR by a real camera is `mobile_scanner`'s, and
  is not exercised by an automated test (the emulator camera can't be
  pointed at a QR); a manual check on a phone is the remaining step.
