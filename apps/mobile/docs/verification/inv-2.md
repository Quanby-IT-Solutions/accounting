# INV-2 verification record

Ticket: **INV-2 View invoice detail and saved PDF versions**
(`docs/mobile/TICKETS.md`). Dependency INV-1 was done first (`eb1267c2`).
Branch `mobile-app`. Recorded 2026-12-10 on the Android emulator
(`Pixel_8_Pro`, `emulator-5554`) against a fresh FND-2 sandbox, and on the
backend against the E2E harness database (never the shared database). How it
works: [`../invoice-detail.md`](../invoice-detail.md).

## Owner decisions (2026-12-10)

- **Backend: "Keep it".** `DocumentArchiveController` is marked
  `@AuditPageDenial({ module: "document-archive", entityName: "Saved document" })`
  (from DSH-1). A refused list, content or retry answers the same 403 as
  before, and `FreshActorGuard` now also writes one masked `audit_logs` row.
  Users with the grant see no change. `recordPageDenial` loads `page-access`
  lazily, so specs that import a marked controller don't pull in the contract
  package. No contract change and no schema change.
- **Existing test: "Approve the edit".** `test/invoice_register_test.dart`
  (INV-1 AC4) rendered the INV-1 placeholder `InvoiceOpenScreen`, which INV-2
  replaces with `InvoiceDetailScreen`. The test's fake server now also answers
  the detail fields and an empty version list, and it expects
  "Saved PDF versions" instead of the placeholder sentence. AC4's intent is
  unchanged: the row opens through `salesInvoices.get`, and a refusal shows
  denied.

## Scope extracted from the ticket

- **User story:** a user with `invoice.register.view` opens an invoice's saved
  PDF versions to show the exact issued document.
- **Capability key:** `invoice.register.view` (grant `/accounting/sales-invoice`).
  The server checks the archive against `/accounting/sales-invoice` or
  `/accounting/sales-invoice-official-receipt` (`@RequireAnyPage`), and a
  refusal is now audited (`docs/DOMAIN-MODEL.md`, capability table).
- **Risky flow:** RF-4 Document preparation.
- **Endpoints:** `salesInvoices.get`, `GET /accounting/documents?invoiceId`,
  `GET /accounting/documents/{id}/content`, `POST /accounting/invoice-pdf`.
- **Tables:** `sales_invoice`, `sales_invoice_line` and `transaction_documents`
  are read through the API only. Every column the tests and seed use is
  already listed in `docs/DOMAIN-MODEL.md`. `paymentStatus` and
  `totalAmountDue` are API-derived fields, not columns. No column was added.
- **Current → required:** before, `/invoices/:id` showed the INV-1 summary,
  with a placeholder saying the detail would come with INV-2, and the archive
  did not audit a refusal. Now the detail screen, version list, full-screen
  viewer, share, print and PDF cache are in place, and the refusal is audited.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                       | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Facts from `salesInvoices.get`, loaded fresh for the current workspace; documents from `GET /accounting/documents?invoiceId=…`  | PASS    | **Unit:** `AC1: facts from salesInvoices.get, versions from the archive` checks both requests (`Cache-Control: no-store`, `invoiceId` query) and the workspace. Amounts stay decimal strings, and a number for money is refused. **Device:** branch staff open `0000770001` from the register. The network log shows `GET …/invoices/{id}` 200 and `GET /api/v1/accounting/documents` 200. Facts and both versions show.                                                                                                                                                     |
| 2   | A `ready` version streams `/content` into a viewer; its bytes match the web's (hash compared)                                   | PASS    | **Unit:** `AC2: content is the server bytes, exactly`, and the viewer renders exactly those bytes and passes them unchanged to share and print. **Device:** the test fetches the version over HTTP as the web does (`/content`, SHA-256 `e4a795f1…ec1821`, the seed's hash). The app's bytes give the same SHA-256, and every page is shown with "Page n of N", Share or save, and Print. **Backend e2e:** `/content` returns the archived bytes exactly (SHA-256 equal to `pdf_sha256`).                                                                                    |
| 3   | A `pending` or `failed` version shows as a document status, apart from the invoice's financial status                           | PASS    | **Unit:** "Invoice: Posted" and, per version, "Document: PDF ready / being prepared / preparation failed". Pending and failed versions don't open, and a pending PDF reached by link shows "PDF being prepared" with Retry, never a kept copy. **Device:** `0000770004` shows "Document: PDF being prepared" and `0000770003` shows "Document: PDF preparation failed", each beside its own invoice status.                                                                                                                                                                  |
| 4   | The archive denies access: the denied state, never a local rendering                                                            | PASS    | **Unit:** a 403 or 404 on `/content` deletes the kept copy and shows "You don't have access". Nothing is rendered: the platform's render is never called. The list refused, or the invoice refused, also shows denied. **Red check:** making a refusal fall back to the kept copy fails the 403 and 404 cache tests. **Device:** an old link to the other branch's saved PDF: the server refuses `/content`, the app shows denied, and nothing is rendered.                                                                                                                  |
| 5   | A draft's preview comes from `/accounting/invoice-pdf`, labelled "DRAFT – NOT ISSUED"; a long invoice shows every page and line | PASS    | **Unit:** `AC5: the draft preview is the server render (POST {id})`. The draft has no versions, and its viewer is labelled "DRAFT – NOT ISSUED". **Device:** the 60-line INV1DEV draft: `POST /api/v1/accounting/invoice-pdf` 201, the label shows, there is more than one page, and the last page is scrolled to. **Backend e2e:** the 60-line draft preview renders more than one page with every line, `INV2E2E line 01` to `60`. The watermark "DRAFT - NOT ISSUED" (read with `pdftotext -raw`) appears on every page, and no `transaction_documents` row is saved.     |
| 6   | Without `invoice.register.view`, forcing `/content` gets 403 and is audited                                                     | PASS    | **Backend e2e:** without both grants, `/content` returns 403 with no PDF bytes. Exactly one `audit_logs` row: `action read`, `module document-archive`, in the user's company, with `{outcome: denied, status: 403, method: GET, path: /api/v1/accounting/documents/{id}/content, requiredPages}`. **Red check:** without the marker, this test fails (1 failed, 3 passed). **Device:** the administrator removes the grants, the app shows only denied, and a forced `/content` call answers 403. The grants are restored afterwards. The sandbox Postgres SELECT is below. |

### Audit row (read-only SELECT, sandbox Postgres)

After the device AC6 test on the fresh sandbox (container `qe-e2e-3f14f4dc`),
read-only:

```sql
SELECT a.action, a.module, a.company_id = u.company_id AS own_company,
       a.user_id = u.id AS actor, a.new_values->>'outcome' AS outcome,
       a.new_values->>'status' AS status, a.new_values->>'method' AS method,
       regexp_replace(a.new_values->>'path','[0-9a-f-]{36}','{doc}') AS path,
       a.new_values->'requiredPages' AS pages
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.module = 'document-archive' ORDER BY a.created_at;
```

| action | module           | own_company | actor | outcome | status | method | path                                       | pages                                                                       |
| ------ | ---------------- | ----------- | ----- | ------- | ------ | ------ | ------------------------------------------ | --------------------------------------------------------------------------- |
| read   | document-archive | t           | t     | denied  | 403    | GET    | /api/v1/accounting/documents/{doc}/content | ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"] |

Exactly one row. The other branch's PDF (AC4) is a scope refusal (404), not a
page-grant refusal, so it writes no row, as designed.

**A false start, recorded:** the first batch's sandbox backend was built at
12:34:44, during the backend red check, while the marker was removed. It was
restored at 12:34:49. That sandbox therefore wrote no audit row (0 rows). The
build was redone from the restored source, which has the marker in `dist`, and
the whole device batch was re-run on it. Every device result below is from
that corrected run.

## RF-4: order and failure branch

- **Order:** list (`pending`/`ready`), then only a `ready` version streams
  `/content`. A pending version is never opened from the list.
- **Failure branch:** a `pending` version with an error code shows as failed.
  An old link to a not-ready version reads the server's 503 code
  (`DOCUMENT_PDF_PENDING`, `…_UNAVAILABLE`, `…_INTEGRITY_FAILED`), never its
  text, and offers Retry (reload). A denied archive shows denied, deletes the
  kept copy and never renders locally. The explicit retry with write
  authority is INV-3.
- **Idempotency:** INV-2 makes no writes. The draft preview is a POST, but it
  only renders: the backend e2e confirms it saves no version. Reading is
  repeatable.

## PDF cache (WSP-2)

- **Unit:** a ready version's bytes are kept in the workspace PDF directory.
  Offline, the kept copy shows with the offline banner. A refusal deletes it,
  and a pending answer never serves it.

## Accessibility

- **Labels:** each version is one button, read as "Issued (original), saved …,
  document status PDF ready. Open to view, share or print." Pages are
  labelled "Page n of N". Share and Print have tooltips.
- **Keyboard:** Tab reaches a version on the detail screen, and Share and
  Print in the viewer (unit test).
- **Layout:** no overflow at 320 px wide with 200 % text, on the detail and in
  the viewer (unit test).
- **Guidelines:** the Android tap-target, labelled tap-target and text
  contrast guidelines pass.
- **States:** denied, failed, offline, pending and loading are the shared,
  announced P11 views, and errors are visible. INV-2 has no destructive
  action.

## Console and network (owner's standing rule)

The Flutter app has no web target, so the emulator logcat and the device
network log are the console and network check (standing rule from INV-1).

- **Console (logcat, the whole corrected batch):** 0 Flutter errors or
  warnings, 0 crashes (`FATAL EXCEPTION`, `AndroidRuntime`), 0 widget
  exceptions. The only other lines are Android system lines
  (`InputMethodManager`, autofill), not the app.
- **Network (INV-2 suite, 45 requests, method, path and status printed per
  test, with no query string or body):**
  - **Deliberate refusals:** `GET …/documents/{doc}/content` 404 (AC4, the
    other branch's PDF), and `GET …/documents/{doc}/content` 403 (AC6, forced
    without the grants).
  - **Side effect of AC6:** `GET /invoice-reports` 403. With the grants
    removed, the dashboard is refused too.
  - **Rate limit:** `POST /auth/sign-in/email` 429 once, the server's
    10-a-minute sign-in limit. The sandbox setup had just signed in its
    accounts. The test waits the server's `X-Retry-After` and signs in.
  - Everything else is 2xx: the draft preview is 201, the rest 200. No
    transport errors.
- **Backend log:** no ERROR or WARN lines in the sandbox, or in the
  backend-e2e and web-e2e runs.

## Web callers of the changed endpoint

The audit marker is on routes the web also uses: the saved-document list,
`/content` and retry. `apps/web` and the contracts are unchanged. Claude in
Chrome was not connected ("Browser extension is not connected"), so the
project's Playwright suite (real Chromium, its own harness database) is the
check, as the ticket workflow allows.

- `issue-invoice.spec.ts`: a client administrator issues an invoice, then
  lists its saved documents (`/api/v1/accounting/documents?invoiceId`) and
  reads `/content` through the web proxy. This passed, and so did the
  wrong-token buyer page.
- **Full web suite, final run on this code:** 18 passed, 4 skipped (the same
  as INV-1's baseline).
- **First web run: 17 passed, 1 failed.** The failure was
  `workspace-isolation.spec.ts:49`. After North signs out and South signs in,
  the web's offline store still held a North customer
  (`/api/v1/customers`). That is web offline-cache code (`apps/web`), which
  INV-2 does not touch, and it has nothing to do with the document archive.
  - The spec alone, re-run on the same code: 3 passed.
  - The full suite re-run: 18 passed.
  - It is intermittent and predates this ticket. Recorded here for the
    web-offline owner (P03).
- Web typecheck is clean.

## Defects found and fixed while verifying

- **Backend e2e AC5 assertion:** the watermark is drawn diagonally, and
  `pdftotext -layout` scatters its letters. The new spec now reads it with
  `-raw` and requires it on every page.
- **Device sign-in timing:** on a cold first launch, the shared
  `signInThroughScreen` treated a slow first sign-in as a rate-limit refusal.
  It waited 61 s, then failed when the form had gone. The INV-2 device test
  now waits for the server's actual answer to `/auth/sign-in/email` and
  retries only on a real 429. The shared helper is unchanged.
- **Accessibility tests added:** 320 px / 200 % for the detail and viewer, and
  Tab reaching the controls.
- **Verification tooling, not app code:** the Android 16 KB dialog (below)
  blocks a test on every fresh install. A first watcher used
  `uiautomator dump`, which turns on Android accessibility. Flutter then left
  a `SemanticsHandle` open, and one device test failed its end-of-test check.
  The watcher was replaced with a `dumpsys window` focus check, which does not
  touch accessibility, and the batch was re-run clean.

- **Seed re-runs:** `integration_test/support/register_seed.sql` (INV-1) used
  `ON CONFLICT DO NOTHING`, but `sales_invoice` has no unique key on those
  rows, so applying it twice duplicated them. `documents_seed.mjs` applies it
  again, so it now inserts with `WHERE NOT EXISTS` on `transaction_no`. This is
  test support, not an assertion: INV-1's device suite passes 3/3 on it.

## Pre-existing, not from this ticket

- **Android "16 KB page size" compatibility dialog.** On a fresh install the
  emulator shows a system dialog listing `libsentry`, `libsqlcipher`,
  `libflutter`, `libdartjni` and `libdatastore_shared_counter`. All predate
  INV-2: `printing` renders with Android's `PdfRenderer` and adds no native
  library to that list. It was dismissed with OK during the device runs. It
  belongs to a release-readiness ticket (MOB-3).
- `apps/backend` `lint` covers only `src/**`. The e2e specs, the new one and
  the existing `invoice-report-denial`, are not in its TypeScript project, so
  running ESLint on them directly gives a parse error.
- `docs/DOMAIN-MODEL.md` and `.ruler/backend-rules.md` were already
  unformatted for Prettier at HEAD. They were not reformatted (no churn).

## Final run (on this code)

| Check                                                                 | Result                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `flutter analyze` / `dart format`                                     | No issues / clean (127 files)                                                                                                                                                                                                              |
| `flutter test`                                                        | 325 passed (INV-1's 295 + 30 INV-2)                                                                                                                                                                                                        |
| Red checks                                                            | Mobile: a refusal served from the kept copy → the two AC4 cache tests (403, 404) fail. Backend: marker removed → "403, audited once" fails (1 failed, 3 passed). Both restored.                                                            |
| Backend typecheck; eslint and prettier (changed files); web typecheck | Clean                                                                                                                                                                                                                                      |
| Contracts `node --test`                                               | 163 passed (unchanged)                                                                                                                                                                                                                     |
| `bash scripts/ci-unit-tests.sh`                                       | Exit 0: node 1418 passed, 0 failed; jest 184 suites and 2913 tests passed (6 suites and 132 tests skipped)                                                                                                                                 |
| Backend e2e (harness database)                                        | `document-archive-denial` 4/4 and `invoice-report-denial` 3/3                                                                                                                                                                              |
| Device, fresh sandbox (corrected build), every suite                  | invoice_detail 4/4, invoice_register 3/3, dashboard 3/3, resume_revalidation 4/4, workspace_cache 4/4, workspace_switch 6/6, navigation_shell 4/4, second_factor 6/6, password_change 1/1, sandbox_reachability 1/1, session_transport 4/4 |
| Audit row (sandbox Postgres, read-only SELECT)                        | 1 `document-archive` denial row, as above                                                                                                                                                                                                  |
| Web (Playwright, real Chromium)                                       | 18 passed, 4 skipped                                                                                                                                                                                                                       |
| Teardown                                                              | Sandbox stopped (Ctrl-C deletes it); no `qe-*` containers left                                                                                                                                                                             |

## Not in this ticket

- Retry preparation (INV-3); buyer link and email (DLV-1, DLV-2); credit
  detail (CRD-*).
