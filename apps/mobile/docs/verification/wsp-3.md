# WSP-3 verification record

Ticket: **WSP-3 Gate work on setup readiness** (`docs/mobile/TICKETS.md`).
Dependency WSP-1 was done first. Branch `mobile-app`. Recorded 2026-12-10 on
the Android emulator (`Pixel_8_Pro`) against a fresh FND-2 sandbox, and on
the backend against the E2E harness database (never the shared database). How
it works: [`../setup-readiness.md`](../setup-readiness.md) and
[`../write-operations.md`](../write-operations.md).

## Scope extracted from the ticket

- **User story:** a user with `invoice.draft.write` learns exactly what setup
  is missing before trying to issue.
- **Capability key:** `invoice.draft.write`, for create and post. Skip and
  finish keep the server's rule: the `/accounting/company-profile` grant,
  administrator authority, and not read-only.
- **Risky flow:** none named. The writes follow P08/P09 through the write
  register.
- **Endpoints:**
  - `GET /setup/state`;
  - `POST /setup/skip-step`, `POST /setup/finish-onboarding` (and
    `POST /setup/complete` in the read-only proof).
  - `GET /setup/module-records` is left to the SET screens. The app never
    calls `initialize-records`.
- **Tables:** `company_onboarding_progress` (`company_id`, `skipped_steps`,
  `finished_at`, `updated_by_id`, `updated_at`) and the readiness sources
  behind `setup_checklist`. Every column used was already listed in
  DOMAIN-MODEL, so none was added. No schema change.
- **Current → required:**
  - Before: Invoices offered create and post whatever the seller's setup,
    and the skip/finish refusals were not audited.
  - Now: Invoices shows readiness. Create and post wait for the server's
    readiness, and every refusal is audited. The write register, the
    `Idempotency-Key` interceptor, the replay spec and the read-only spec
    exist, all owned by WSP-3.

## Owner decisions (2026-12-10)

- **Audit: "Audit all four, opt-in".**
  - skip-step, finish-onboarding and complete are marked
    `@AuditPageDenial({ module: "setup", entityName: "Setup progress" })`.
  - `FreshActorGuard` now also audits a **marked** endpoint's read-only
    refusals, with a `reason` (`read_only_workspace`,
    `read_only_company_access`).
  - The page-grant row is unchanged.
  - Skip and finish check the service's administrator rule in the
    controller first (same message), so that refusal is audited too
    (`administrator_required`).
  - Status and message are unchanged everywhere, and unmarked endpoints are
    unchanged.
  - `complete` has no administrator rule in the service, so the controller
    adds none to it.
- **Who may skip: "Keep the server rule".** Company Profile grant,
  administrator, and not read-only. The app shows Skip and Finish only to
  such users (`setup.company.manage` and administrator authority);
  `invoice.draft.write` gates create and post.
- **Existing tests: "Add the answer to the fakes".**
  - `test/invoice_register_test.dart`: its fake server now answers
    `/setup/state` with a ready seller.
  - `test/resume_revalidation_test.dart`: its container now overrides
    `setupReadinessProvider` with a ready seller.
  - No assertion was edited.

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                                              | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `GET /setup/state` reports an incomplete step: an administrator on Invoices sees the missing step with a link to its setup screen                      | PASS    | **Widget:** "Finish invoice setup", each step as "Company Profile: Saved" or "Tax Settings: Needs setup", **Open Tax Settings** goes to `/more/tax-settings`, and the server's missing requirements are listed with links. **Device:** the business administrator of a not-ready seller sees "Open Invoice Template" and "Branch and numbering (document series)"; `GET /setup/state` 200.                                                                                                                                                                                                                                                                                                                                          |
| 2   | The same state for staff: a blocked state naming what an administrator must finish, with no setup links                                                | PASS    | **Widget:** "Invoicing is not set up yet", "An administrator must finish: Tax settings, Branch and numbering (document series).", no Open, Skip or Finish, no TextButton at all, and New invoice disabled. **Device:** North branch staff see "An administrator must finish: Branch and numbering (document series).", with no links and New invoice disabled.                                                                                                                                                                                                                                                                                                                                                                      |
| 3   | A skipped step reads "Skipped"; issuing stays blocked if the server says the seller isn't ready                                                        | PASS    | **Widget:** "Tax Settings: Skipped", New invoice disabled with "Invoice setup is not finished…". **Device:** the administrator skips Invoice Template after confirming. `POST /setup/skip-step` 201, keyed, and the step reads Skipped; the server still says not ready, so New invoice stays disabled. **Red check:** reading a skipped step as "Needs setup" fails the parse, AC3, skip and Tab tests.                                                                                                                                                                                                                                                                                                                            |
| 4   | While setup state loads or has failed, create/post are disabled and nothing claims an administrator denial (P11)                                       | PASS    | **Unit:** `actionAvailability` maps checking, failed and not ready to disabled for create and post only; no reason contains "denied", "administrator" or "permission". **Widget:** loading shows "Checking invoice setup" with New invoice disabled; a 503 shows "Invoice setup could not be checked" with Retry, and no denial words; Retry to a ready seller enables New invoice.                                                                                                                                                                                                                                                                                                                                                 |
| 5   | Without `invoice.draft.write`, or in a read-only workspace (G08), `skip-step`/`finish-onboarding` answer 403 and are audited; the view stays read-only | PASS    | **Backend e2e** (`setup-read-only.e2e-spec.ts`, harness): skip, finish and complete each answer 403 with no change to `company_onboarding_progress` and one audit row each, for: a viewer workspace (`read_only_workspace`), a user without write authority (`read_only_company_access`), and staff without the Company Profile grant (page grant). An accountant given a grant row is also refused, since Company Profile isn't grantable to accountants. The administrator's skip and finish succeed. **Unit:** the administrator rule refuses and audits `administrator_required`. **Sandbox (read-only SELECT):** below. **Widget:** a read-only workspace sees the read-only view, with no actions or links and no write sent. |

### Audit row (read-only SELECT, sandbox Postgres)

North branch staff forced `POST /setup/skip-step` and got **403**. The query
and its result:

```sql
SELECT a.action, a.module, a.activity, a.new_values->>'status' AS status,
       a.new_values->>'path' AS path, a.new_values->'requiredPages' AS pages,
       a.new_values->>'reason' AS reason, u.email
FROM audit_logs a JOIN users u ON u.id = a.user_id
WHERE a.module = 'setup' ORDER BY a.id;
```

| action | module | activity                           | status | path                    | pages                           | reason | email                              |
| ------ | ------ | ---------------------------------- | ------ | ----------------------- | ------------------------------- | ------ | ---------------------------------- |
| update | setup  | Denied setup progress (page grant) | 403    | /api/v1/setup/skip-step | ["/accounting/company-profile"] |        | branch-1@north.demo.quanby.example |

The allowed side: the business administrator's skip on the device answered 201.

## Writes: idempotency (P08, P09, PRD D15)

- **Replay e2e** (`mobile-idempotency.e2e-spec.ts`):
  - `setup.skipStep`: the same key replays the stored answer without writing
    again (`updated_at` unchanged, one receipt), and a changed body with the
    same key gets 409.
  - `setup.finishOnboarding`: the same key replays the stored answer, and
    `finished_at` is set once, even under a new key.
  - Both rows are registered as replay-safe.
- **Unit:**
  - Keys are random UUID v4.
  - The header goes only on writes that carry a valid key.
  - A lost answer is resent once with the same key; a 403 is not resent.
  - The panel keeps the key across a retry until the server answers.

## Accessibility (widget tests)

- **Labels:** each step is one node ("Tax Settings: Needs setup").
- **Confirmation:** Skip asks first; Cancel sends nothing.
- **Errors:** a refused change shows a visible error in a live region.
- **Keyboard:** Tab reaches the step link and Skip.
- **Layout:** no overflow at 320 px with 200 % text.
- **Guidelines:** the tap-target and labelled tap-target guidelines pass.

## Console and network

- **Device:** 2/2 tests; logcat had 0 Flutter errors or warnings, 0 crashes
  and 0 widget exceptions. Network: every request 2xx (`GET /setup/state` 200
  ×3, `POST /setup/skip-step` 201 ×1), with no deliberate refusals in these
  flows.
- **Server:** no ERROR in the backend e2e runs, and 0 ERROR/WARN lines in the
  web suite run.
- **Web:** Claude in Chrome was not connected. No Playwright spec targets
  skip or finish; the full web suite passed (18 passed, 4 skipped, as
  before). For users with the grants, the web's onboarding requests behave as
  before; only refusals now also write an audit row.

## Device setup (sandbox only)

- **First attempt:** the sandbox's managed client has no branch, so WSP-1
  correctly shows "no workspace you can open", and the readiness view was
  unreachable there.
- **Fix:** `integration_test/support/setup_not_ready.sql`, run only in the
  sandbox's harness container, makes the synthetic North seller not ready:
  completion marks cleared, document series off, invoice template removed.
  The test then ran with North's administrator and branch staff.
- **Read-only:** the read-only user exists only in the branchless client, so
  its view is proven by the widget test, and its refusal by the backend e2e
  spec.

## Pre-existing, not from this ticket

- `fresh-branch-actor.guard.spec.ts` and `legacy-controller-boundaries.spec.ts`
  fail; both are in `.github/ci-quarantine.txt`. The causes are a mock
  without `isClientWorkspace`, and legacy controllers.
- The sandbox's managed client has no branch, so it can't be opened on mobile
  (WSP-1 behaviour).

## Final run (on this code)

| Check                                                  | Result                                                                                        |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `flutter analyze` / `dart format`                      | No issues / clean                                                                             |
| `flutter test`                                         | 383 passed (364 + 19 WSP-3); the two existing fakes answer `/setup/state`                     |
| Red check                                              | A skipped step read as Needs setup → the parse, AC3, skip and Tab tests fail; restored → pass |
| Device (fresh sandbox, `setup_readiness_test.dart`)    | 2/2 passed                                                                                    |
| Backend typecheck; eslint and prettier (changed files) | Clean                                                                                         |
| Backend jest (security, setup)                         | All pass except the 2 quarantined suites above; new `setup-progress-audit.spec.ts` 2/2        |
| Backend e2e                                            | `setup-read-only` 6/6, `mobile-idempotency` 3/3                                               |
| `bash scripts/ci-unit-tests.sh`                        | Exit 0 (jest 2915 passed, node 1446 passed)                                                   |
| Web (Playwright)                                       | 18 passed, 4 skipped                                                                          |
| Teardown                                               | Sandbox stopped, no `qe-*` containers, device credentials removed                             |

## Not in this ticket

- The setup forms themselves (SET-1, SET-3, SET-4); the Open links go to
  their destinations.
- Later write tickets add their rows to the write register, the replay spec
  and the read-only spec.
