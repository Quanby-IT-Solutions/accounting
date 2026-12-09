# WSP-1 verification record

Ticket: **WSP-1 Switch seller and branch with stale-response protection**
(`docs/mobile/TICKETS.md`). Dependency FND-4 was done first. Branch
`mobile-app`, commits `1b76a0f8`, `39641439`, `cc7ec43e`, `50f56bc9`.
Recorded 2026-12-09 on the Android emulator (`Pixel_8_Pro`, API 34) against
the FND-2 sandbox (harness Postgres, never the shared database).

## Verdict per acceptance criterion

| #   | Criterion                                                                                                                                                                                   | Verdict | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A firm administrator opening the switcher gets only the authorized portfolio with invoice counts from `GET /client-workspaces`; `POST /client-workspaces/switch` changes the server session | PASS    | Unit: `the switcher lists only the authorized sellers with invoice counts…`, `reads invoice counts, and rejects a malformed one`, `a seller switch moves the server session…`. Device: `AC1-AC2: a firm administrator switches seller from the banner…` (counts shown per seller; `get-session` reports the new company afterwards). Postgres: `Switched active workspace for this session` rows for the firm administrator                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2   | On a confirmed switch the context generation increases, in-flight requests are cancelled, open forms close (asking first if unsaved), and older-generation responses are discarded          | PASS    | Unit: `an answer that arrives after the context moved on is discarded`, `a late failure for an old context is discarded too`, `a switch cancels what is in flight and discards late answers`, `during a switch screens see no workspace, but the user stays where they are`, `a switch asks first and keeps unsaved forms on cancel`, `confirming discards unsaved forms`. Red check: with stale detection disabled, the three discard tests fail. Device (real stack), `RF-2 on the real stack…`: a request held before sending is cancelled by the switch; a real server answer held until after the switch is discarded by the generation check (`StaleContextResponse`); with an unsaved form registered the dialog warns and offers **Discard and switch**, the form is discarded and the page is rebuilt for the new context |
| 3   | Branch from `GET /branch-workspaces`: saved preference, else the sole active branch or the unique head office for administrators (P04); staff use their assigned branch with no switcher    | PASS    | Unit: `the saved branch is used on the way back, without asking`, `a saved "All branches" choice is kept…`, head office preselected on first switch, `staff stay in their assigned branch: no switch is offered or sent`, plus the MOB-2 controller tests unchanged. Device: staff get no Switch; a business administrator switches branch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 4   | With All branches the banner reads "All branches (reporting)" and create and post are disabled                                                                                              | PASS    | Widget: `"All branches" reads "All branches (reporting)"`, `"All branches" disables create and post and says why (P04)`. Device: after switching to All branches the banner reads it (visible text and live semantics label) and New invoice is disabled with "All branches is for reporting. Choose a branch to create or post."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 5   | A user without `workspace.company.switch` who sends a switch anyway is denied with 403 and audited, and the app stays in its context                                                        | PASS    | Backend e2e `native-workspace-switch.e2e-spec.ts` (real backend, harness Postgres): 403, one `Denied workspace switch` row in the caller's home company, session unchanged, no ERROR or WARN log line. Device: branch staff and a business administrator each send it: 403, `get-session` unchanged, app workspace unchanged. Postgres rows below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Permission branch in Postgres

`audit_logs`, module `client-workspaces`, read from the sandbox's harness
database straight after the final complete device run (all rows):

```
 6 | firm-admin@sandbox… | Switched active workspace for this session | home=f |
 9 | read-only@sandbox…  | Switched active workspace for this session | home=f |
16 | firm-admin@sandbox… | Switched active workspace for this session | home=f |
17 | firm-admin@sandbox… | Switched active workspace for this session | home=f |
19 | branch-1@north…     | Denied workspace switch                    | home=t | 403
22 | firm-admin@sandbox… | Switched active workspace for this session | home=f |
23 | firm-admin@sandbox… | Switched active workspace for this session | home=t |
25 | admin@north…        | Denied workspace switch                    | home=t | 403
28 | firm-admin@sandbox… | Switched active workspace for this session | home=f |
29 | firm-admin@sandbox… | Switched active workspace for this session | home=f |
33 | read-only@sandbox…  | Switched active workspace for this session | home=f |
```

- **Allowed:** seller switches by holders of `workspace.company.switch`
  (the firm administrator) are written (rows 6 and 9 are the sandbox's own
  setup). Rows 22→23 are the branchless-seller round trip: into the client,
  then automatically back home.
- **Denied:** branch staff (`branch-1@north`, row 19) and a business
  administrator (`admin@north`, row 25), neither holding
  `workspace.company.switch`, are refused with 403 and audited in their
  home company.
- **Branch changes write nothing on the server.** A branch is the
  `x-workspace-branch-id` header the server checks on every request (P02),
  not a session change, so a permitted branch switch (business
  administrator, device test) leaves no audit row by design.

## Risky flow RF-2

Confirm → generation +1 → cancel in flight → close forms → (purge is WSP-2)
→ load the new context. Failure branches: a late answer for an old
generation is discarded; a refusal (403) or a seller with no branch returns
to the previous context; a lost answer re-resolves from the server, never
guessed. Each has a unit test above; the refusal and the branchless round
trip also run on the device.

## Accessibility (device and widget)

- **Screen reader:** checked in the live semantics tree with
  `find.semantics.byLabel` (what TalkBack reads), not widget finders. It
  reads "Workspace: seller, branch" and "Switch workspace", and "All
  branches (reporting)" after the switch. This found and fixed the banner
  missing from the tree.
- **Keyboard and focus:**
  - Order: the app bar's theme button, then Switch.
  - Enter opens the switcher; Escape closes it and returns focus to Switch.
  - Tab moves on to the tabs.
  - This found and fixed focus trapped in the nested route.
- **Layout:** no overflow at 320 points with long names; Switch keeps a
  48-point target.
- **Confirmation:** switching is confirmed in a dialog; with unsaved changes
  it offers **Discard and switch**, and Cancel keeps the forms.

## Browser console and network

WSP-1 changed the backend the web app shares (the refused-switch audit and
the workspace-context middleware's route pattern), so the web app was also
checked in a real browser. `packages/e2e-web/tests/workspace-switch.spec.ts`
runs in Playwright's Chromium against a harness stack built from this code.
It fails on any console error or warning, page error, failed request, or
4xx/5xx the test does not expect.

- **North administrator:** dashboard, sales invoice and credit memo load
  with a clean console and network.
- **Branch staff:** a forced seller switch, sent with the browser's own
  session, gets a 403 that doesn't echo the target company. The web session
  stays in North, and the following pages load with a clean console and
  network.
- **Whole Playwright suite** (`pnpm --filter @repo/e2e-web e2e`): 16
  passed. The 4 skips are the suite's existing `skip`/`fixme` items.

**Web defect found by this check, fixed.** When one user signed out and
another signed in in the same tab, the signed-out user's page stayed alive
behind `/login`, because sign-out used a soft navigation. Its mounted
dashboard queries and workspace fetch guards fired again as soon as the
next user's session existed, carrying the previous user's
`x-workspace-*` headers: `invoice-reports?branchId=<their branch>` and
`einvoice/branches`, both 403 (P03).

- Confirmed by logging the failing requests' `x-workspace-user-id`: it was
  the signed-out user's, sent while the page was still `/login`.
- It also happened with the original middleware line, so WSP-1 didn't cause
  it.
- **Fix** (`apps/web/features/auth/api/session.hooks.ts`): sign-out cancels
  and clears its queries, then leaves with a full page load, as sign-in
  already does.
- Trade-off: the "Signed out successfully" toast no longer stays on screen,
  because the page reloads.
- The spec checks that no request after sign-out carries the previous
  user's workspace.

| Sign-out       | Refusal-test runs failing (10 runs each, same tab, `--repeat-each=10`) |
| -------------- | ---------------------------------------------------------------------- |
| Before the fix | 8 (`branchId=4`, `einvoice/branches`, previous user's headers)         |
| After the fix  | 0                                                                      |

The whole Playwright suite then passed twice in a row: 16 passed each time,
plus the 4 existing skips.

## Audit spine

This repository has no shared `writeAudit()`. The only one is a private
method in `payments.service.ts` that wraps `recordWorkspaceAudit`. The audit
spine is `recordWorkspaceAudit` (`apps/backend/src/common/audit/`) over
`recordAuditEvent` (`@repo/db/audit-log`), and that's what the denial audit
(`workspace-switch-denials.ts`) calls.

## Repeats and failure branches against Postgres

`native-workspace-switch.e2e-spec.ts` (6 passed) also checks:

- **Idempotency:** a permitted switch into the user's own company, sent
  twice, succeeds both times, and the session stays put (`active_company_id`
  null).
- **Repeated refusal:** sent twice, it is refused twice and audited twice
  (exactly two more `Denied workspace switch` rows), and the session never
  moves.

## Console and network on the device

The mobile app has no browser; its equivalents were checked in the final
complete device run:

- **Network:** every device test installs a network recorder at the front
  of the app's real client (`NetworkLog`, `workspace_switch_test.dart`)
  and ends with `expectCleanNetwork`, which fails on any 5xx, 401,
  unexpected 4xx or transport error. The only allowed exceptions:
  - the deliberate refused switch (403) in the two refusal tests;
  - cancellations made by the switch in the RF-2 test;
  - sign-in 429s, which the shared helper waits out.
- **App console:** device logcat for the whole run shows no Flutter errors
  or warnings, no crashes or ANRs, and no widget exceptions in any suite.
- **Backend:** the sandbox reports the backend's ERROR and WARN lines at
  shutdown; it reported none, start-up included. The native e2e specs fail
  on any ERROR or WARN line.

## Final run (after the last change)

One fresh sandbox, every device suite, one pass, no change in between:

| Suite                          | Result                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| workspace_switch (WSP-1)       | 6/6: AC1-AC2, AC3+AC5, keyboard, branchless seller, business administrator, RF-2 on the real stack |
| navigation_shell (FND-4)       | 4/4                                                                                                |
| second_factor (ACC-1)          | 6/6                                                                                                |
| password_change (ACC-2)        | 1/1                                                                                                |
| sandbox_reachability (FND-2)   | 1/1                                                                                                |
| session_transport (FND-3)      | 4/4                                                                                                |
| App log over the whole run     | 0 Flutter E/W, 0 crashes, 0 widget exceptions                                                      |
| Backend log over the whole run | 0 ERROR/WARN                                                                                       |

Also after the last change:

| Check                           | Result                               |
| ------------------------------- | ------------------------------------ |
| `flutter test`                  | 211 passed, format and analyze clean |
| `bash scripts/ci-unit-tests.sh` | exit 0                               |

Earlier on this code (unchanged since):

| Check                        | Result              |
| ---------------------------- | ------------------- |
| Native backend e2e           | 4 suites, 22 passed |
| Client-workspaces Jest specs | 98 passed           |

Two earlier back-to-back rounds of every suite also passed (password change
runs once per sandbox by design).

## Independent review

A separate reviewer agent read the diff (`0d5f406a..HEAD`) against the
ticket without this record and ran the unit suites (46/46 Flutter, 98/98
client-workspaces Jest).

| Criterion | Reviewer's verdict                               |
| --------- | ------------------------------------------------ |
| 1         | MET                                              |
| 2         | PARTIAL at review time (gaps below, since fixed) |
| 3         | MET                                              |
| 4         | MET                                              |
| 5         | MET                                              |

**Fixed after the review:**

- **Stale writes (P08):** a write whose answer arrives after a switch was
  reported as cancelled ("not sent"). A non-GET that may have reached the
  server is now `StaleContextResponse(unconfirmed: true)`, mapped to the P11
  _unconfirmed_ state; reads stay cancellations. Unit tests cover both.
- **Stale 401:** the generation check now runs after the session
  interceptor, so a 401 arriving after a switch still reports the revoked
  session. A red/green unit test shows 0 reports before and 1 after.
- **Choosing a branch:** it now cancels in-flight requests, like any switch.
- **Shared-device warning lost (P03, P12):** the "offline data could not be
  cleared" warning was lost to the sign-out reload. It is now carried in
  `sessionStorage` to the sign-in page and shown once; a browser test covers
  it.
- **Order-dependent e2e test:** it now counts its own rows.

**Open for the owner.** These are policy decisions; I can't approve them
myself:

- **B1:** pre-existing tests were changed.
  - The FND-4 capability test now encodes the web's always-reachable rule
    for `/accounting/client-workspaces` (DOMAIN-MODEL row updated).
  - The device suites of FND-2, FND-3, ACC-1 and ACC-2 now share the
    sign-in limit helper.
- **M1:** scope. The mobile rules say a mobile ticket changes nothing under
  `apps/backend`, `apps/web` or `packages/`. WSP-1's denial audit requires
  backend code. The middleware route pattern and the web sign-out fix are
  separate concerns found during validation and could be split out.
- **Unused unsaved-changes registry:** no form uses `UnsavedChanges` yet (no
  form screens exist before INV-5). The prompt is proven with a registered
  stand-in form, on the device and in widget tests.

## Commands

```bash
pnpm --filter @repo/e2e-web sandbox            # harness stack; Ctrl-C reports backend ERROR/WARN
flutter test integration_test/workspace_switch_test.dart -d emulator-5554 \
  --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
  --dart-define=SANDBOX_CREDENTIALS=/data/local/tmp/sandbox-accounts.json
pnpm --filter @repo/e2e-web backend-e2e -- native-workspace-switch
pnpm --filter @repo/e2e-web e2e -- tests/workspace-switch.spec.ts   # browser: console + network
flutter test test/workspace_switch_test.dart test/navigation_shell_test.dart test/app_router_pages_test.dart
```
