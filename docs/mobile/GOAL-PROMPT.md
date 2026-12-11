# Mobile ticket goal prompt

Paste this after `/goal`. Change only the first line.

```text
Make ONE ticket PASS from docs/mobile/TICKETS.md: the next one in the build order that has no verification record (or: <ID>).
Implement, validate once, document, push. Work only on this ticket. Do not stop to ask unless an item under ASK ONLY applies.

CONTEXT: Mobile app (Flutter, apps/mobile). Follow CLAUDE.md/.ruler, including "Ticket defaults" in mobile-rules.md. Never write the shared `invoicing` DB schema or run push/seed/migrate on it; use only the sandbox and E2E harness DBs. Commit and push to `mobile-app` only.

STEPS
1. Extract the story, key, Given/When/Thens, scope, risky flow and dependencies. If a dependency has no PASS verification record, report BLOCKED.
2. Note current vs required behaviour, endpoints, screens and tables. A missing column goes in DOMAIN-MODEL first.
3. Decide with the standing defaults (mobile-rules.md "Ticket defaults"), without asking, and record each one in the verification record as "standing decision":
   - grant mismatch: align to the server and update DOMAIN-MODEL;
   - audit-mark each handler used;
   - an additive read endpoint if a server figure is missing;
   - operation_record first; replay-safe only if a new harness e2e proves it;
   - appending to allowlist tests and replacing placeholder assertions is approved;
   - the action goes on the record detail and on the screen the ticket names.
4. Reuse capabilities.dart, FreshActorGuard, @RequireAnyPage, the page-denial audit, WorkspaceController, ContextGenerationInterceptor, WorkspaceCacheStore, ResumeRevalidation, actionAvailability, StateView, money.dart, business_date.dart and DestinationActions.
5. Validate ONCE, no repeat runs:
   - Mobile: flutter analyze, dart format (changed files), flutter test, with one test per AC plus one red check.
   - Device: only if apps/mobile/lib changed. Run this ticket's own integration test once on the emulator against a fresh sandbox, with logcat and the network log.
   - Backend/contracts, only if changed: typecheck, eslint and prettier, contracts node --test, the new e2e spec, and ci-unit-tests.sh once at the end.
   - Web: only if a web-used endpoint changed. Run the existing Playwright spec after stopping the sandbox.
   - Audited 403: one read-only SELECT.
   - Accessibility widget tests.
6. A failure in touched code is a defect: fix it. A failure in untouched code: note it once as pre-existing.
7. Write apps/mobile/docs/<feature>.md and verification/<id>.md. Update DOMAIN-MODEL/.ruler, then run ruler apply. Commit, push, stop the sandbox and remove the qe-* containers.

ASK ONLY FOR: removing or weakening an existing assertion; a non-additive contract or schema change; a change to web behaviour; going against the ticket/PRD/DOMAIN-MODEL beyond a grant mismatch; a sign-in only I can give; an FND ticket's plan before committing. If truly blocked, document why and the next action.

OUTPUT (short): status PASS/PARTIAL/BLOCKED/FAIL; files changed; tests (unit, device if run, backend if changed, red check); allow/deny for the key; standing decisions applied; pushed commit; gaps and next action.
```
