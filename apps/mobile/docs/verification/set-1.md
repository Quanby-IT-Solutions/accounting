# SET-1 verification record

Ticket: **SET-1 Edit the company identity and registration**
(`docs/mobile/TICKETS.md`). Dependency WSP-3 was done first (`b3686fb4`).
Branch `mobile-app`. Recorded 2026-12-10 on the Android emulator against a
fresh FND-2 sandbox, and on the backend against the E2E harness database
(never the shared database). How it works:
[`../company-profile.md`](../company-profile.md).

## Scope extracted from the ticket

- **User story:** a user with `setup.company.manage` edits the company's
  identity and registration, so invoices carry correct taxpayer facts.
- **Capability key:** `setup.company.manage` (write on
  `/accounting/company-profile`). The server also requires administrator
  authority for the company save.
- **Risky flow:** RF-2 Workspace switch.
- **Endpoints:** `GET /setup/module-records?module=company-profile` and
  `POST /setup/save-step` (company).
- **Tables:** `companies` (the identity and registration columns) and
  `company_onboarding_progress` (marked by the save). Every column used was
  already listed in DOMAIN-MODEL, so none was added. No schema change.
- **Current → required:**
  - Before: Company Profile was a placeholder destination. The server
    accepted future registration dates, answered validation errors without a
    field, and did not audit a refused save.
  - Now: a real screen; future dates are refused; a refused field is named;
    refusals are audited; and the save is in the write register and the
    read-only spec.

## Owner decisions (2026-12-10)

- **Future dates: "Add server check".** The company save refuses a TIN
  Issuance Date or Business Registration Date after today's Asia/Manila date
  (400). The web now refuses a future date too, showing the message as it
  already does.
- **Field key: "Add a `field` to the 400".** Company Profile validation
  throws `BadRequestException({ message, field })` (`invalidCompanyField`).
  The message is unchanged, so the web is unchanged; the filter returns
  `error.details.field`.
- **Audit: "Mark save-step".**
  - `@AuditPageDenial({ module: "setup", entityName: "Company profile" })` on
    save-step, so the guard audits its read-only and page-grant refusals
    (WSP-3's opt-in).
  - The company step checks the service's administrator rule first, audited
    as `administrator_required`.
  - Status and message are unchanged.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                                      | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Opening the profile loads saved values without creating a company or resetting a draft; editing stays disabled until the server load completes | PASS    | **Widget:** while the load is held, no field and no Save are shown; after it, the saved values appear (legal name, TIN, choices matched), "All changes saved", Save disabled with nothing to save, and only a GET was sent. **Backend e2e:** `module-records` returns the saved company; the company count is unchanged. **Device:** the administrator opens Company Profile; `GET /setup/module-records` 200 shows the saved legal name.                                                                                                                                                                                     |
| 2   | A suffix that isn't five digits, or a registration date after today: the server's errors show on the fields, and the entries stay              | PASS    | **Backend e2e:** a TIN without its five-digit suffix, a four-digit Branch Code, and a TIN Issuance or Business Registration Date after today each get 400, with the message and `error.details.field`; nothing changes, and today's date is accepted. **Unit (backend):** 7 cases. **Widget:** the 400 message shows on Branch code, then on Business registration date, and the typed values stay. **Device:** branch code 1234 gives `save-step` 400; the message shows on the Branch code field, 1234 stays, and the corrected save is 201, "Saved". **Red check:** ignoring `details.field` fails the parse test and AC2. |
| 3   | A save for another company (stale context) is denied by the server, and the app discards the stale response (RF-2)                             | PASS    | **Backend e2e:** a save carrying another company's workspace headers is refused (403), and neither company changes. **Widget:** a save answered as `StaleContextResponse` (an earlier workspace) is discarded: no "Saved", no error, entries intact. A server 403 shows "did not accept this change" with entries kept. The form is keyed by workspace, so a switch starts a new form.                                                                                                                                                                                                                                        |
| 4   | A failed save keeps the entries and does not claim setup completion                                                                            | PASS    | **Widget:** a 503 shows "Not saved. Your entries are kept. Try again.", with no "Saved", the indicator still "Unsaved changes", and the entries kept; readiness is refreshed only after a successful save. After a refusal, correcting the field re-enables Save and the next save succeeds.                                                                                                                                                                                                                                                                                                                                  |
| 5   | Without `setup.company.manage`, or in a read-only workspace (G08), a forced save gets 403 and is audited; the screen renders read-only         | PASS    | **Backend e2e** (`setup-read-only.e2e-spec.ts`, now with save-step): the viewer workspace, a user without write authority, staff without the grant, and an accountant given a grant row are each refused with 403. Each refusal changes nothing and writes one audit row. **Widget:** a read-only workspace shows values read-only with its reason and no Save; without the grant the screen is denied and asks nothing. **Device:** branch staff see "You don't have access" and send no setup request. **Sandbox SELECT:** below.                                                                                           |

### Audit row (read-only SELECT, sandbox Postgres)

North branch staff forced `POST /setup/save-step` (company) and got **403**:

| action | module | activity                            | status | path                    | pages                           | email                              |
| ------ | ------ | ----------------------------------- | ------ | ----------------------- | ------------------------------- | ---------------------------------- |
| update | setup  | Denied company profile (page grant) | 403    | /api/v1/setup/save-step | ["/accounting/company-profile"] | branch-1@north.demo.quanby.example |

The allowed side: the administrator's corrected save on the device answered 201.

## Write register and idempotency (P08, P09)

- `setup.saveCompany` is registered as replay-safe.
- `mobile-idempotency.e2e-spec.ts`: the same key and body return the stored
  answer, and the company's `updated_at` doesn't change; a changed draft with
  the same key gets 409.
- The screen keeps one key per edit until the server answers.

## Accessibility (widget tests)

- **Labels:** every field has its label and hint.
- **Errors:** errors show on the field and in a live-region banner.
- **Keyboard:** Tab reaches Save.
- **Guidelines:** the labelled tap-target guideline passes.
- **Layout:** no overflow at 320 px with 200 % text.
- **Confirmation:** none needed; saving is not destructive.

## Console and network

- **Device:** 2/2; logcat had 0 Flutter errors or warnings, 0 crashes and 0
  widget exceptions. The only non-2xx was the deliberate `save-step` 400
  (branch code 1234).
- **Server:** no ERROR in the backend e2e runs, and 0 ERROR/WARN lines in the
  web suite.
- **Web:** Claude in Chrome was not connected, and no Playwright spec covers
  Company Profile. The full web suite passed (18 passed, 4 skipped). The web
  shows the same messages; a future date is now refused there too, as
  decided.

## Device test notes

The first device runs failed on the test itself:

- **Lazy list:** the form's lazy list unbuilds fields that are off-screen, so
  the test scrolls to the Save button, and back to the field.
- **Keyboard:** the on-screen keyboard is closed before tapping Save.
- **Shared sandbox:** earlier runs on the same sandbox had saved the TIN, so
  the test now also sets a unique trade name.
- **Renaming:** a saved trade name renames the workspace, so North is checked
  by ID.

The app behaved correctly in every run.

## Pre-existing, not from this ticket

- `apps/backend/test/db-ready.ts` and `setup-env.ts` are not
  Prettier-formatted (untouched).
- The seeded demo TIN has no five-digit suffix, so a save must complete it
  (the web refuses it the same way).

## Final run (on this code)

| Check                                                  | Result                                                                                       |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `flutter analyze` / `dart format`                      | No issues / clean                                                                            |
| `flutter test`                                         | 396 passed (383 + 13 SET-1)                                                                  |
| Red check                                              | Ignoring `details.field` → the parse test and AC2 fail; restored → pass                      |
| Device (fresh sandbox, `company_profile_test.dart`)    | 2/2 passed                                                                                   |
| Backend typecheck; eslint and prettier (changed files) | Clean                                                                                        |
| Backend jest (setup)                                   | 334 existing pass unmodified; new `company-profile-field-errors.spec.ts` 7/7                 |
| Backend e2e                                            | `company-profile-save` 9/9, `mobile-idempotency` 4/4, `setup-read-only` 6/6 (with save-step) |
| `bash scripts/ci-unit-tests.sh`                        | Exit 0 (jest 2922 passed, node 1446 passed)                                                  |
| Web (Playwright)                                       | 18 passed, 4 skipped                                                                         |
| Teardown                                               | Sandbox stopped, no `qe-*` containers, device credentials removed                            |

## Not in this ticket

- Permits, tax relief, registered taxes and logo (SET-2). They are kept as
  saved on every save from this screen.
