# Workspace switch (WSP-1)

How the app moves between sellers and branches without any data from the
previous workspace reaching the new one (M04, P02–P04, risky flow RF-2 in
`docs/DOMAIN-MODEL.md`).

## Who can switch

| User                                                                   | Seller                                                                          | Branch                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| Firm administrator (`workspace.company.switch`: session `isFirmAdmin`) | Any seller the server lists in `GET /client-workspaces`, with its invoice count | Any listed branch, or All branches (reporting) |
| Company administrator (`workspace.branch.select`)                      | Their own company only                                                          | Any listed branch, or All branches (reporting) |
| Staff                                                                  | No switcher                                                                     | Their assigned branch only                     |

The capability keys decide whether the shell offers a choice; the options
come from the server (`selectableCompanies`, the branch list). The server
rechecks every switch: a `POST /client-workspaces/switch` from a user who may
not enter that seller is refused with 403 and recorded in `audit_logs`
(`module = client-workspaces`, `activity = Denied workspace switch`, in the
caller's home company, with the requested seller in `new_values`).

`workspace.company.switch` uses the web's rule for
`/accounting/client-workspaces`: the account-level chooser is always
reachable (`isRouteAllowedByUser`), and `route-access` never lists it.

## The banner

Every shell screen shows the seller and branch under the app bar. "All
branches" reads **All branches (reporting)** on a distinct colour. Users with
a choice get **Switch**; staff see the banner only. Screen readers hear
"Workspace: seller, branch".

## Switching (RF-2)

1. **Switch** opens a sheet listing sellers (with invoice counts) and the
   current seller's branches, read fresh from the server.
2. Picking one asks for confirmation. With unsaved forms
   (`core/navigation/unsaved_changes.dart`) it says so and offers
   **Discard and switch**; Cancel keeps the forms.
3. On confirmation the **context generation** increases
   (`ContextGenerationInterceptor`), every in-flight request is cancelled
   (`WorkspaceInterceptor.reset`), and the shell's screens close. While the
   switch runs the workspace step is `SwitchingWorkspace`: screens see no
   workspace (P03), but the router keeps the user in the shell, which shows
   its loading state. (Leaving for the selection screen and coming straight
   back put two shell pages, with one nested navigator key, on screen at
   once.)
4. For another seller, `POST /client-workspaces/switch` moves the server
   session, then `GET /branch-workspaces` resolves the branch.
5. Requests are bound to the new workspace; the shell rebuilds under the new
   generation.

Any answer that arrives for an older generation, success or failure, is
discarded as a cancelled request (`StaleContextResponse`): it never reaches a
screen. Auth calls are not workspace data and are not tagged.

If the server refuses the switch (403), the app stays in the workspace it
had, under the new generation, and says so. If the new seller has no branch
this user can open yet (its setup is not finished), the app switches the
server session back and stays where it was, saying "… has no branch you can
open yet; its setup isn't finished." It never strands the user on a
workspace error after a switch. If the switch cannot be
confirmed (timeout), the workspace is resolved again from the server's
answer, never guessed (P01).

The selection screen (`/workspace`) and the shell are swapped without a
page transition. go_router keeps one nested-navigator key per shell route,
so a shell page still animating out while the next one mounts (leave for a
branch choice, tap Continue quickly) put the key in the tree twice.
`test/app_router_pages_test.dart` reproduces that with animated pages and
checks the router uses instant ones.

## Accessibility

- Screen readers hear the banner as "Workspace: seller, branch" and the
  button as "Switch workspace, button". The shell gives its nested navigator
  its own semantics container: the route's barrier otherwise blocks the
  semantics of everything painted before it, which removed the banner from
  the accessibility tree.
- Keyboard: Tab and Shift-Tab move through the whole shell in reading order
  (app bar, banner, page, navigation bar), wrapping at the ends. Without this,
  focus stayed inside the nested navigator's route, because go_router does not
  expose `Navigator.routeTraversalEdgeBehavior`. Enter opens the switcher;
  Escape closes it.
- The banner fits a 320-point-wide phone with long names, and Switch keeps a
  48-point target.
- Switching is confirmed in a dialog; unsaved forms get **Discard and
  switch**.

## Branch resolution

`GET /branch-workspaces`, in order:

1. Staff: the assigned branch, if the server lists it. No switcher.
2. Administrators: the saved choice for this user and seller, if the server
   still lists it (or All branches, if still offered).
3. The sole active branch.
4. Otherwise the unique head office is preselected and the administrator
   confirms once; the choice is then saved. The app never defaults to All
   branches (P04).

Saved choices hold IDs only, keyed by server, user and seller (P03), in
shared preferences. They are hints: the server checks the branch header on
every request (P02). Purging cached data on a switch is WSP-2.

## All branches

All branches is reporting only (P04). Create and post actions
(`invoice.draft.write`, `invoice.post.write`) stay visible but disabled with
"All branches is for reporting. Choose a branch to create or post." In a
read-only workspace the read-only reason wins.

## Tests

The per-criterion verification record is `verification/wsp-1.md`.

- `test/workspace_switch_test.dart`: the interceptor, invoice counts,
  switching, preferences, cancellation and late answers, refusal, staff,
  banner and confirmation.
- `test/navigation_shell_test.dart`: create and post disabled in All
  branches; the live semantics tree has the banner and its switch; keyboard
  traversal reaches Switch and the tabs and comes back.
- `apps/backend/test/native-workspace-switch.e2e-spec.ts`: a refused switch
  is a 403, audited in `audit_logs`, and the session does not move.
- `integration_test/workspace_switch_test.dart` (device, sandbox): a firm
  administrator switches seller from the banner, then to All branches
  (reporting, New invoice disabled with the reason), with the live semantics
  labels checked; staff get no switcher and a forced switch is refused; and
  on the keyboard Tab reaches Switch right after the app bar, Enter opens the
  switcher, Escape closes it and returns focus to Switch, and Tab moves on to
  the tabs; a seller with no branch brings the firm administrator back, on
  screen and on the server; a business administrator (branch choice only)
  switches branch, is offered no seller, and a forced seller switch is
  refused.
- Device suites share the sign-in limit (10 a minute per address):
  `integration_test/support/sign_in_limit.dart` waits for `X-Retry-After` on
  a 429 and tries once more, for every suite, so they pass back to back.
  `password_change_test.dart` is one-shot per sandbox by design.
- The sandbox reports the backend's ERROR and WARN lines at shutdown, so a
  device session's server log is checked, not only startup.
