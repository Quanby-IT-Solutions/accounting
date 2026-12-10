# Resume revalidation (WSP-4)

When the app comes back to the foreground it checks the session and the workspace again before any write, so nobody acts on stale permissions or on another company's data (guide §7 "Foreground/background", risky flows RF-1 Session and RF-2 Workspace switch in `docs/DOMAIN-MODEL.md`).

## What happens

`ResumeRevalidation` (`lib/core/lifecycle/resume_revalidation.dart`) is fed the app's lifecycle by `ResumeRevalidationScope`, mounted once in `App` above the router. Leaving the app records the time (`hidden` or `paused`); coming back (`resumed`) compares it with the clock.

**Away for more than 60 seconds**, in this order:

1. **Writes pause.** `ContextGenerationInterceptor.writesPaused` is set, so any write (every method but GET and HEAD, outside `/auth`) is refused on the device with `WritesPaused` and never sent. Gated actions show disabled with "Checking your session and workspace. Changes are paused until it finishes." The page stays, with the shell's progress bar (refreshing, announced as "Refreshing").
2. **`GET /auth/get-session`** (`AuthState.revalidateSession`). An empty answer runs the FND-3 revocation path (`handleRevoked`): the user's cache is purged, the cookie jar cleared, and the app goes to sign-in. No workspace call follows.
3. **`GET /branch-workspaces`** (`WorkspaceController.revalidate`). If the session is still in the same company and the branch is still offered (or "All branches" still applies), the workspace is bound again under a **new context generation**: every open view rebuilds from the server, and an answer still on its way for the old context is cancelled or dropped (RF-2). If the company or branch is gone, or the server refuses it (403), it is treated as lost access: purged (WSP-2), and the user chooses again.
4. **`GET /workspace-data/route-access`** with the session facts (FND-4), for the rebound workspace. If a destination on screen is no longer granted, the shell leaves it and says why.
5. **Writes resume.**

**Away for 60 seconds or less**: only the grants are re-read in place (step 4), as FND-4 did on every resume.

## No answer

A timeout, lost connection or server failure at any step leaves the user signed in (P01) and the app read-only. The page keeps what it loaded earlier. A notice under the workspace banner says "You’re offline. Showing what was loaded earlier, read-only. Nothing is sent until your access is checked." (or that access could not be checked, for a server failure), with **Retry**. Gated actions show "Your access could not be checked. Changes are paused until it can be." Nothing is queued or replayed: a write tried meanwhile is refused on the device. The check runs again on Retry, and on the next resume however short. Offline sync replay is OFF-3.

## Not covered

- Background delivery: nothing runs while the app is in the background (guide §7). A killed app starts with the launch session check (FND-3) instead.
- No capability key: this applies to every signed-in user.

## Tests

| What                                                                                                                                                                                                                                                                                                          | Where                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Order (session, workspace, grants) before writes; writes paused and never sent; new generation; 60 s threshold; changed grants, branch gone, other company; revoked; offline and failed read-only with Retry; sign-out ends a check; screens (refreshing, disabled reasons, offline notice); lifecycle wiring | `test/resume_revalidation_test.dart`             |
| The same on a device against the sandbox, with the real lifecycle events, network log and a second device revoking the session                                                                                                                                                                                | `integration_test/resume_revalidation_test.dart` |
