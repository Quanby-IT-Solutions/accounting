# DLV-1 verification record

Ticket: **DLV-1 Create and share a buyer link** (`docs/mobile/TICKETS.md`,
item 49). Dependency INV-2 was already done. Branch `mobile-app`. Recorded
2026-12-11 on the Android emulator (`Pixel_8_Pro`, `emulator-5554`) against
a fresh FND-2 sandbox, and on the backend against the E2E harness database
(never the shared database). How it works: [`../buyer-link.md`](../buyer-link.md).

## Owner decisions (2026-12-11)

- **Backend audit: "Mark createBuyerLink only".** `einvoiceFunctional.createBuyerLink`
  (`POST /einvoice/buyer-link`) audits a refusal: `module sales-invoice`,
  entity "Buyer invoice link". It answers the same 403. Nothing else in
  `EinvoiceFunctionalController` changes, and there is no contract or schema
  change.
  - Applied as `SetMetadata(AUDIT_PAGE_DENIAL, …)`, which is exactly what
    `@AuditPageDenial(…)` does, as in CRD-1. Why: specs such as
    `page-access-metadata.spec.ts` load this controller with stubbed imports.
- **Idempotency: "No key, never resent".** The backend's `IdempotencyInterceptor`
  stores the whole answer in `gam_page_collections`. With a key, the bearer
  token in `buyerUrl` would be kept there in plain text, while
  `buyer_invoice_links` keeps only `token_hash` (P14).
  - The app sends this write without an `Idempotency-Key`, one request per
    tap, never resent.
  - Write register row added: not replay-safe, by design.
  - The proof lives in its own spec (`buyer-link.e2e-spec.ts`), so the
    existing `mobile-idempotency.e2e-spec.ts` is unmodified.
- **Entry point: "Detail + register menu".** The invoice detail gets "Create
  buyer link" for an eligible invoice. The INV-1 register item "Share buyer
  link" now runs the same flow. Its label is unchanged, so no existing test
  changed; its subtitle now says the link expires in 7 days.

## Scope extracted from the ticket

- **User story:** a user with `invoice.delivery.send` creates a buyer link
  and shares it from the phone, so the buyer can view the invoice.
- **Capability key:** `invoice.delivery.send` (write on
  `/accounting/sales-invoice`). It is unchanged; the `docs/DOMAIN-MODEL.md`
  row now notes the audited refusal.
- **Risky flow:** none is named. P14 (no token in logs, analytics or reports)
  and P08 (no duplicate submission) apply.
- **Endpoint:** `einvoiceFunctional.createBuyerLink`, `POST /einvoice/buyer-link`
  `{id}` → `{buyerUrl, expiresAt, invoiceNo}`.
- **Table:** `buyer_invoice_links` (`id`, `company_id`, `sales_invoice_id`,
  `token_hash`, `expires_at`, `created_at`), written only by the server.
  Every column used is listed in `docs/DOMAIN-MODEL.md`. No column was added.
- **Current → required:** before, the register's "Share buyer link" only said
  it would arrive with DLV-1, and a refused creation was not audited. Now the
  link can be created from the detail or the register, shown with its
  expiry, copied or shared, and refusals are audited.

## Verdict per acceptance criterion

| # | Criterion | Verdict | Proof |
| --- | --- | --- | --- |
| 1 | On an issued electronic invoice, "Create buyer link" calls `createBuyerLink`; the link and its expiry are shown | PASS | **Unit:** one `POST /einvoice/buyer-link` with `{id: 1}` and no `Idempotency-Key`. The sheet shows the link, "Expires Dec 18, 2026, 10:05 AM, Philippine time" and the "does not give permanent access" note. The parser refuses a non-HTTP URL, another path, credentials or a bad expiry. **Device:** branch staff open the seeded issued invoice and tap "Create buyer link": `POST /api/v1/einvoice/buyer-link` 200, once. The sheet shows the `/buyer-invoice/<token>` link and an expiry 7 days ahead, in Philippine time. **Backend e2e:** the answer is exactly `buyerUrl`, `expiresAt` (7 days ± 1 minute) and `invoiceNo`. The table keeps only the SHA-256 `token_hash`, and no idempotency receipt holds the token. |
| 2 | Shared through the OS share sheet; never logged, sent to analytics or in crash reports (scrubber test) | PASS | **Unit:** Copy and Share hand over exactly the link (`buyerLinkSharerProvider`; Share uses `share_plus` with the link as text and subject "Invoice <no>"). Scrubber test: a Sentry event (message, exception, request, extra `buyerUrl` and `buyerLinkUrl`) plus breadcrumbs (message, `buyerUrl` data, HTTP URL) and analytics properties: the token appears nowhere after scrubbing. `toString` and every failure message leave the link out. **Device:** Copy shows "Link copied". Share was not tapped, because the system chooser can't be driven by the test. Logcat over every run: 0 matches for `buyer-invoice/`. The device network log prints paths only. The sandbox has 0 `gam_page_collections` rows containing a link. |
| 3 | Draft, historical or paper record: no buyer link action | PASS | **Unit:** `canShareWithBuyer` (the server's rule) is false for draft, historical, paper, unconfirmed payment and cancelled, and true for posted, paid and partly paid electronic invoices. The detail screen shows no button for a draft, historical or paper record. The register rows (INV-1 tests, unchanged) show no actions for those rows. **Red check:** dropping the electronic-source condition fails 3 tests (11 passed, 3 failed); restored, all pass. **Device:** the seeded draft opens with no "Create buyer link"; still only one creation request. **Backend e2e:** a forced creation for a draft is refused with a 4xx and no link. |
| 4 | Without `invoice.delivery.send`, forcing creation gets 403 (audited) | PASS | **Unit:** in a read-only workspace the button is disabled with the read-only reason, and no request is sent. Without the grant it is hidden. A server 403 shows the denied message and no link. **Backend e2e:** staff without the invoice grants get 403, no link row is added, and exactly one `audit_logs` row is written (`sales-invoice`, own company, `{outcome: denied, status: 403, method: POST, requiredPages: ["/accounting/sales-invoice"]}`). **Device:** with the invoice grants removed, a forced creation through the app's client answers 403 with no link. The grants were restored afterwards. The SELECT is below. |

### Audit row (read-only SELECT, sandbox Postgres)

```sql
SELECT a.action, a.module, a.entity_name, a.company_id = u.company_id AS own_company,
       u.email = 'branch-1@north.demo.quanby.example' AS staff,
       a.new_values->>'outcome' AS outcome, a.new_values->>'status' AS status,
       a.new_values->>'method' AS method, a.new_values->>'path' AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.new_values->>'path' = '/api/v1/einvoice/buyer-link' ORDER BY a.id;
```

| action | module | entity_name | own_company | staff | outcome | status | method | path | pages |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| update | sales-invoice | Buyer invoice link | t | t | denied | 403 | POST | /api/v1/einvoice/buyer-link | ["/accounting/sales-invoice"] |

Exactly one row. `SELECT count(*) FROM gam_page_collections WHERE payload::text LIKE '%buyer-invoice/%'` returned 0.

## Failure branch and duplicates (P08)

- A tap while a creation is on its way does nothing (unit: one request).
- A lost answer shows "No link was confirmed… Each try makes a new link that
  expires in 7 days". Nothing is resent (unit: still one request).
- The backend e2e confirms that two creations make two different links; an
  earlier link stays valid until it expires.

## Device run notes

- **AC4** passed on the first run.
- **AC1–AC3** needed three test-only fixes. The app was fine each time:
  - Android 10+ doesn't let the test read the clipboard back, so the device
    test checks "Link copied" and the unit test checks the exact text.
  - The sheet is closed through its navigator, not with a tap.
  - The draft is checked first. Going from the issued invoice to the draft
    after closing the sheet stalled once in the device test. It did not
    reproduce in a widget test, which is kept: "after a link is shared,
    another invoice opens normally".
- The failed runs' assertion messages printed a sandbox link in the test
  output. That came from the test's own `expect`, never from the app (logcat
  has 0 matches), and the sandbox and its tokens are deleted.

## Accessibility

- **Labels:** the link is labelled "Buyer link", the expiry "Expires …", and
  the sheet title is a header. Buttons are real buttons with text.
- **Keyboard:** Tab reaches "Create buyer link", then "Copy link" and "Share
  link" (unit test).
- **Layout:** at 320 px wide with 200 % text, the invoice and the sheet have
  no overflow (unit test).
- **Guidelines:** the Android tap-target and labelled tap-target guidelines
  pass.
- **Errors:** visible and announced (live region). There is no destructive
  action.

## Console and network (owner's standing rule)

- **Logcat (every device run):** 0 Flutter errors or warnings, 0 crashes, 0
  buyer-link tokens.
- **Network, deliberate non-2xx only:**
  - AC4: `POST /einvoice/buyer-link` 403 (forced).
  - `GET /invoice-reports` 403, the dashboard without the invoice grants.
  - Everything else is 200.

## Web callers of the changed endpoint

The web's sales-invoice page calls `createBuyerLink`. `apps/web` and the
contracts are unchanged. Claude in Chrome had no browser connected, so the
existing Playwright spec `tests/issue-invoice.spec.ts` ran:

- "a wrong buyer token shows the invalid-link page and the API returns 404":
  passed.
- "a client administrator issues an invoice, gets its PDF and shares a buyer
  link": failed before the buyer-link step. Invoice creation (line 102) was
  refused by the web form with "TIN is required." That form is untouched by
  this ticket (pre-existing, below). The admin's allowed creation through the
  same endpoint and cookie session is covered by the backend e2e (200).

## Pre-existing failures (untouched code, noted once)

- `tests/issue-invoice.spec.ts` (web): invoice creation is blocked by "TIN is
  required." in the web form.
- `scripts/ci-unit-tests.sh`:
  - `invoice-pdf-export.test.mjs` (2 tests): unknown audit-page-denial import
    in the sales-invoice controller (INV-4, `587ff29e`).
  - `global-api-errors.test.mjs`: unknown `orpc-idempotent-response` import
    (INV-6).
  - Jest all passed: 200 suites, 3032 tests.
- Backend typecheck: TS2571 in `workspace-data/customers-dto.spec.ts` and
  `products-services-dto.spec.ts` (SET-7 and SET-8).
- `dart format`: `invoice_draft_controller.dart` and
  `test/setup_readiness_test.dart` arrive unformatted from upstream (INV-8,
  INV-9). Left as they are.

## Final run table

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` on the changed files | 0 changed |
| `flutter test` (whole suite) | 716 passed (before the widget test added for the navigation note; `lib` unchanged since) |
| `flutter test test/buyer_link_test.dart` | 15 passed |
| Red check (AC3 eligibility) | 3 failed while broken; all passed restored |
| Device `integration_test/buyer_link_test.dart` | AC4 passed (first run); AC1–AC3 passed (after the test-only fixes above) |
| Backend jest (einvoice-functional and page-access-metadata) | 153 passed (existing specs unmodified) |
| Backend prettier and eslint (controller, spec) | clean |
| Backend e2e `buyer-link.e2e-spec.ts` (harness) | 5 passed |
| Web Playwright `issue-invoice.spec.ts` | 1 passed, 1 failed (pre-existing, before the buyer-link step) |
| `scripts/ci-unit-tests.sh` | Jest all passed; 3 pre-existing node failures (above) |
| Sandbox audit SELECT | 1 row, as expected; 0 receipts with a link |

## Re-verification on 83658744 (2026-12-11, after CRD-2 to CRD-6)

The ticket was re-run under a new goal. No code changed: DLV-1 (`ad99f514`)
was already implemented. This run proves it still holds on HEAD, after the
credit tickets landed.

- **Scope re-extracted:** capability `invoice.delivery.send`, 4 ACs, P14,
  dependency INV-2 (done).
- **Current vs required:** already matches; no endpoint, screen or column
  change.
- **Decisions:** none new. No standing decision applied; the server rule, the
  audit marker and the no-key write were decided in the original run.

| Check | Result |
| --- | --- |
| `flutter analyze` | No issues |
| `dart format` (delivery files and tests) | 0 changed |
| `flutter test test/buyer_link_test.dart` | 15 passed |
| Red check (AC3: drop the electronic-source condition) | 3 failed while broken; all 15 passed restored |
| Backend e2e `buyer-link.e2e-spec.ts` (harness) | 5 passed (one run) |
| Device `integration_test/buyer_link_test.dart` (fresh sandbox) | 2 passed (one run): `POST /einvoice/buyer-link` 200 once; forced creation without the invoice grants 403 |
| Logcat | 0 Flutter errors; 0 matches for `buyer-invoice/`, `Idempotency-Key` or `session_token` |
| Network log | all 2xx except the deliberate AC4 `POST /einvoice/buyer-link` 403 and `GET /invoice-reports` 403 (dashboard without the grants) |
| Audit SELECT (sandbox, read-only) | 1 row: `sales-invoice`, "Buyer invoice link", own company, branch staff, denied, 403, POST, `["/accounting/sales-invoice"]` |
| `buyer_invoice_links` (sandbox, read-only) | 1 row for invoice 1: a 64-character token hash only, lifetime 7 days |
| Backend, contracts, web | unchanged, so not re-run |
| Cleanup | sandbox stopped, emulator off, 0 `qe-*` containers |
