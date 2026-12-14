# TICKETS — Q-Invoicing mobile app

Primary build guide. Each ticket is committed and pushed to the `mobile-app` branch (created from `electronic-invoicing`); there is no per-ticket PR. Review happens when `mobile-app` is merged into `electronic-invoicing`. Guide IDs (M screens, P policies, F flows, G gaps) refer to the *Quanby mobile implementation handoff* (5 Dec 2026). Names come from [DOMAIN-MODEL.md](../DOMAIN-MODEL.md); constraints and decisions come from [PRD.md](../PRD.md). The mobile app lives in `apps/mobile` (Flutter); backend changes are additive and must leave the web unchanged (SYNC-2 diff).

Create the issues with the ported script:
`node scripts/tickets-to-issues.mjs docs/mobile/TICKETS.md --project <number> --project-owner Quanby-IT-Solutions --dry-run`

## 1. Epic map
| Epic key | Label | Source | Note |
|---|---|---|---|
| FND | `mobile-foundation` | Guide §7, §6, §9, §11; G01 | Contract artifact, sandbox and hand-off docs, native session, capability-gated shell, calculation fixtures. |
| ACC | `mobile-access` | M01–M03; G02; PRD D2 | Sign-in with OTP, password flows, registration, deletion request, account. |
| WSP | `mobile-workspace` | M04; P01–P04; F1; G05 | Seller and branch switching, encrypted cache, readiness, resume. |
| DSH | `mobile-dashboard` | M05 | Server totals, filters, preview and CSV export. |
| INV | `mobile-invoices` | M06–M11, M29; F3; P05–P11 | Register, detail and PDFs, create/post, tax and benefits, OCR, historical evidence. |
| SET | `mobile-setup` | M16–M23; G06–G08 | The eight setup destinations and their backend contract gaps. |
| CRD | `mobile-credits` | M14, M15; F5 | Credit memo lifecycle and linked refunds. |
| DLV | `mobile-delivery` | M13, M28; F7 | Buyer links, email, QR scan, verified app links. |
| OFF | `mobile-offline` | M24–M27; F6, F7; G04 | Prepared offline drafts, sync, downtime history and paper register. |
| REL | `mobile-release` | §8, §9 stage F, §10, §11; PRD D2 | Gate proofs, accessibility, upgrade rehearsal, acceptance matrix, store submission. |
| SUP | `mobile-support` | Web parity (Support, Service Notices) | Support tickets and service notices, as the web offers them to company users. Contacts editing, publishing and withdrawing stay platform administration on the web. |
| PUB | `mobile-public` | Web public pages (`apps/web/features/landing/`) | The web's How it works, Pricing, Requirements, FAQ, Contact, Help Center and Ask Assistant, open signed out. |
| COL | `mobile-collections` | M12; F4; G03; PRD D1 | **Gated backlog.** Don't start until product approves the scope. |

## 2. Build order
**Release 1, walking skeleton (guide stages A+B):** sign in → pick workspace → dashboard → invoice register → saved PDF, online and read-only.
1. FND-1 Publish a pinned API contract artifact for mobile
2. FND-2 Stand up the mobile sandbox and hand-off documents
3. FND-3 Prove native session transport and renewal
4. ACC-1 Complete a requested email second factor at sign-in
5. ACC-2 Route required password changes before protected work
6. FND-4 Add the capability-gated navigation shell
7. WSP-1 Switch seller and branch with stale-response protection
8. WSP-2 Namespace, encrypt and purge cached workspace data
9. WSP-4 Revalidate session and workspace on resume
10. DSH-1 Show dashboard totals with filters
11. INV-1 Browse and search the invoice register
12. INV-2 View invoice detail and saved PDF versions

**Release 2, setup and issuance (stage C):**
13. FND-5 Export calculation golden fixtures for both clients
14. WSP-3 Gate work on setup readiness
15. SET-1 Edit the company identity and registration
16. SET-2 Edit permits, registered taxes and the company logo
17. SET-4 Manage tax settings
18. SET-3 Edit the invoice setup and template
19. SET-5 Manage branches and numbering series
20. SET-6 Manage terminals with a validated DTO and stable branch ID
21. SET-7 Manage customers with a validated DTO
22. SET-8 Manage products and services with a validated DTO
23. SET-9 Manage staff accounts
24. SET-10 Change staff page grants and branch assignment
25. INV-4 Pick customers and catalog items
26. INV-5 Fill an invoice header, buyer and lines with a server preview
27. INV-6 Create and post a cash invoice exactly once
28. INV-7 Issue charge invoices with terms
29. INV-8 Edit eligible drafts and recover saved-unposted invoices
30. INV-9 Review VAT, discounts and withholding
31. INV-10 Apply verified statutory benefits
32. INV-11 Add free-text lines and create items inline
33. INV-12 Capture or upload a source document for OCR
34. INV-13 Review and apply OCR results
35. INV-14 Record historical invoice evidence
36. INV-3 Retry document preparation
37. DSH-2 Preview matching invoices and export CSV
38. ACC-3 Recover a forgotten password
39. ACC-4 Register a new account
40. ACC-5 Request account deletion
41. ACC-6 Manage profile, avatar and signature
42. ACC-7 Change password and manage email two-factor

**Release 3, adjustments and delivery (stage D):**
43. CRD-1 Browse credit memos and refunds
44. CRD-2 Request a credit memo from an issued invoice line
45. CRD-3 Approve or reject a credit memo
46. CRD-4 Post a credit memo and open its PDF
47. CRD-5 Request a linked refund
48. CRD-6 Approve, reject and post a linked refund
49. DLV-1 Create and share a buyer link
50. DLV-2 Email an invoice and show delivery history
51. DLV-4 Open verified app links for buyer and scan destinations
52. DLV-3 Scan a printed invoice QR

**Release 4, offline and downtime (stage E):**
53. OFF-1 Prepare the device for offline capture
54. OFF-2 Capture an offline draft
55. OFF-3 Sync queued drafts and review outcomes
56. OFF-4 Handle unsynced drafts at sign-out and user change
57. OFF-5 View manual invoice history
58. OFF-6 View offline numbers and reconciliation with branch scope
59. OFF-7 View and export the downtime report with branch scope
60. OFF-8 Record a paper original in the downtime register

**Release 5, hardening and store (stage F):**
61. REL-1 Prove gated features stay unavailable
62. REL-2 Make every screen accessible and small-screen safe
63. REL-3 Rehearse upgrade, reinstall and device migration
64. REL-4 Run the access, session, workspace and native-safety matrix rows
65. REL-5 Run the financial and offline matrix rows and collect sign-off
66. REL-6 Submit to the App Store and Google Play

**Gated backlog (start only after product approves collection scope, PRD D1):**
67. COL-1 Record a collection on a charge invoice
68. COL-2 Show payment history and receipts

**Parity round (2026-12-14):** owner decision: mobile reaches parity with the web, only for features the web has; BIR gate 1 stays closed.
69. ACC-8 Sign in with Google
70. ACC-9 Submit an applicant onboarding application
71. ACC-10 Link the web's privacy policy and terms of use
72. INV-15 Download an issued invoice's JSON, sales data and audit history
73. CRD-7 Download a posted credit memo's JSON

**Parity round 2 (2026-12-14):** owner decision: port only what the web already implements; platform-administration actions stay on the web.
74. INV-16 Edit and post every draft the web can
75. INV-17 Choose the invoice type
76. INV-18 Split withholding across tax classes
77. INV-19 Edit a saved historical record
78. SET-11 Mark a catalog item as food
79. SET-12 Choose the VAT-exempt and zero-rated invoice layouts
80. SET-13 Edit the loose-leaf permit printed in the invoice footer
81. SET-14 Apply the VAT or Non-VAT tax preset
82. SET-15 Reactivate a deactivated user
83. SET-16 Delete a tax code during onboarding
84. DSH-4 Show the payment summary, quick periods and the ESP own-billing filter
85. CRD-8 Browse the credit memo register with search
86. CRD-9 Preview the credit memo template
87. DLV-5 Show buyer access and show the active buyer link again
88. SUP-1 Open and follow support tickets
89. SUP-2 Read and acknowledge service notices
90. SET-17 Download the company's taxpayer data export
91. OFF-9 Remove an unsynced offline draft from the phone
92. OFF-10 Copy the authenticated link to a paper record's copy

**Parity round 3 (2026-12-14):** owner decision: the app shows the web's public pages and Ask Assistant, exactly as the web has them.
93. PUB-1 Show the web's public information pages
94. PUB-2 Ask Assistant from the help content

**Parity round 4 (2026-12-14):** owner decision: build the last web features missing on mobile; stay on the merge branch.
95. INV-20 Edit drafts with a group discount
96. SET-18 Create a document series from Invoice Setup

## 3. Tickets

---

## Epic: mobile-foundation

**Title:** [FND-1] Publish a pinned API contract artifact for mobile

**Epic:** `mobile-foundation`

**Problem / context:**
The mobile team must build against a pinned contract, not browse web URLs (guide §7 "API entry point", "Contract export"; §11 checklist). The web uses both versioned backend routes and Next.js adapters, so not every browser URL is a mobile endpoint.

**User story:**
As a mobile developer, I want a versioned contract artifact with examples so that every mobile ticket builds against the API the server actually enforces.

**Acceptance criteria:**
- *Given* a merge to `electronic-invoicing`, *when* the `Mobile contract` CI job runs, *then* it publishes `packages/contracts/mobile/openapi.json` (from `/api/v1/spec.json`) and `orpc-contract.json`, tagged with the backend commit, as a build artifact.
- *Given* the artifact, *when* inspected, *then* every family in guide §7's "API family map" is present with request, response and error examples. Money is a decimal string, dates are ISO strings, UUIDs and enums are named, and nullability is shown.
- *Given* a family that exists only as a Next.js adapter, *when* listed, *then* the artifact marks it "web-only, not for mobile".
- *Given* a backend PR that changes a mobile-used operation, *when* CI runs, *then* the artifact diff is shown in the PR summary.

**In scope:**
- CI job and artifact; `apps/mobile/docs/api.md` listing the base URL per environment (dev, sandbox, staging, production).

**Out of scope:**
- Sandbox, synthetic accounts and hand-off documents (FND-2); generated Dart clients (each feature ticket writes typed models for its endpoints); collection endpoints (COL-1).

**Technical notes:**
- Reuses the API docs from API-2 (`ENABLE_API_DOCS=true` in CI only).
- No RBAC key: this is build infrastructure.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
none

---

**Title:** [FND-2] Stand up the mobile sandbox and hand-off documents

**Epic:** `mobile-foundation`

**Problem / context:**
Guide §9 stage A and §11 require, before development: a sandbox base URL, synthetic accounts per role, the supported OS, the disabled-feature list, the offline operation protocol and the approved navigation.

**User story:**
As a mobile developer, I want a disposable sandbox with one synthetic account per role and the agreed hand-off documents so that every ticket is built and tested against the same environment and rules.

**Acceptance criteria:**
- *Given* the sandbox, *when* the app runs with `--dart-define=API_BASE_URL=<sandbox>`, *then* it reaches a disposable environment seeded with `seed:invoicing`, never the shared `invoicing` database.
- *Given* the seed, *when* inspected, *then* accounts exist for a business admin, a firm admin, assigned branch staff and a read-only user, and their credentials are delivered only through the approved secret channel.
- *Given* `apps/mobile/docs/`, *when* read, *then* it contains `support-matrix.md` (Android 9 / API 28 and later, iOS 15 and later, PRD D13), `gated-features.md` (guide §8), `offline-protocol.md` (`/offline/context` and `/offline/sync`), `navigation.md` (guide §1) and `accounts.md` (account names only).
- *Given* the sandbox is rebuilt, *when* the job finishes, *then* the same synthetic accounts exist again with new credentials.

**In scope:**
- Sandbox deployment using the E2E-2 harness approach; synthetic account seeding; the five documents.

**Out of scope:**
- The contract artifact (FND-1); calculation fixtures and PDF samples (FND-5).

**Technical notes:**
- No RBAC key: this is test infrastructure.
- Synthetic data only (guide §10).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-1

---

**Title:** [FND-3] Prove native session transport and renewal

**Epic:** `mobile-foundation` · **Also touches:** `mobile-access`

**Problem / context:**
G01: native opaque-session transport, activity renewal, revocation and background/resume aren't proven for a native client (guide §7 "Session transport"). The MOB-1 shell stores the Better Auth cookie in Keychain/Keystore and sends the API host as `Origin` (PRD D4). Renewal is POST-only by design (`workspaceSessionPlugin`).

**User story:**
As an authenticated user, I want my mobile session to renew while I work and to end when the server revokes it so that I stay signed in safely without a password stored on the phone.

**Acceptance criteria:**
- *Given* a valid sign-in, *when* the app is used past the idle renewal window, *then* the session renews through the server's POST renewal path, and `GET /api/v1/auth/get-session` stays active.
- *Given* the server revokes the session (sign-out elsewhere, password change, suspension, assignment change), *when* the app's next call returns 401, *then* the app goes to sign-in, clears workspace data from view (WSP-2), and keeps unsynced drafts per PRD D3.
- *Given* a network timeout during the session check, *when* it happens, *then* the state is `temporarily_unavailable` with Retry, never `signed_out` (P01).
- *Given* the app is killed and reopened, *when* the cookie is still valid, *then* the session resumes without a password prompt. With an expired cookie, the app shows sign-in.
- *Given* `apps/mobile/docs/session-transport.md`, *when* reviewed by the security owner, *then* it records cookie storage, `Origin` handling, renewal, revocation, OTP and reset-link returns, and the security owner approves it in the PR.

**In scope:**
- Renewal call strategy in `auth_repository.dart`; 401 handling interceptor; integration tests against the sandbox.
- Backend e2e spec `apps/backend/test/native-session.e2e-spec.ts` covering cookie sign-in without a browser, renewal, revocation and the trusted origin.

**Out of scope:**
- OTP screens (ACC-1); resume revalidation UI (WSP-4).

**Technical notes:**
- Endpoints: `/api/v1/auth/sign-in/email`, `/get-session`, `/sign-out` (Better Auth).
- No bearer JWT and no WebView cookie scraping (guide §7).
- Session state machine per DOMAIN-MODEL "Session".
- No capability key: this applies to every authenticated user.
- Risky flow RF-1 Session (DOMAIN-MODEL).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-1

---

**Title:** [FND-4] Add the capability-gated navigation shell

**Epic:** `mobile-foundation` · **Also touches:** `mobile-workspace`

**Problem / context:**
The guide asks for Dashboard, Invoices, Credit Memos and More as the main navigation. More → Setup holds the eight setup destinations, and Offline Queue, Downtime Records, Reconciliation, Downtime Report and Account also sit under More (§1). Visibility must come from server facts, never role labels (§2, PRD D5).

**User story:**
As an authenticated user, I want to see only the destinations my page grants allow so that I never open a screen the server would refuse.

**Acceptance criteria:**
- *Given* a signed-in user, *when* the shell loads, *then* it fetches `GET /workspace-data/route-access` and the session and computes the capability keys exactly as the DOMAIN-MODEL table defines them.
- *Given* a destination whose `*.view` key is missing, *when* the shell renders, *then* that destination is hidden. A deep link to it shows the denied state, not the screen.
- *Given* a read-only workspace, *when* any screen renders, *then* mutation, upload and retry actions are hidden or disabled with a reason.
- *Given* grants change on the server, *when* the next refresh returns new `allowedRoutes`, *then* the shell updates and leaves any destination that is no longer allowed.
- *Given* any denied server response, *when* shown, *then* the screen uses the shared P11 states: loading, refreshing, empty, denied, failed, offline and unconfirmed.

**In scope:**
- `core/access/capabilities.dart` (the key map, owned by this ticket); go_router shell with bottom navigation and the More screen; P11 state widgets in `shared/widgets/states/`.
- Empty placeholder screens for each destination, filled in by their tickets.

**Out of scope:**
- The screens themselves (their own tickets); workspace switching (WSP-1).

**Technical notes:**
- Capability keys per DOMAIN-MODEL. Feature tickets add only listed keys.
- `route-access` is authoritative for visibility only. Every action is rechecked by the server (`FreshActorGuard`, `assertActionPageAccess`).
- Builds on the MOB-1 `app_router.dart` and `home_screen.dart`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-3

---

**Title:** [FND-5] Export calculation golden fixtures for both clients

**Epic:** `mobile-foundation` · **Also touches:** `mobile-invoices`

**Problem / context:**
Guide §6 requires shared golden cases: VAT-inclusive and exclusive, VAT-exempt and zero-rated lines, Non-VAT SSPT/exempt splits, mixed treatment, ordinary discounts, verified statutory benefits, CWT, returns and price credits, refund settlements, and zero/rounding edges. Dart can't reuse the TypeScript schemas, so both clients must run the same server-produced fixtures (PRD D9).

**User story:**
As a QA engineer, I want server-produced calculation fixtures that both the web and mobile test suites run so that a mobile screen can never show a different total from the server.

**Acceptance criteria:**
- *Given* the backend calculation service, *when* `pnpm --filter @repo/backend fixtures:calculation` runs, *then* it writes `packages/contracts/fixtures/calculation/*.json`, each case with input, expected server output (decimal strings) and the guide §6 category.
- *Given* the fixtures, *when* the mobile test suite runs, *then* the Dart decimal formatting and display code reproduces every expected display string exactly.
- *Given* a backend change that alters an expected value, *when* CI runs, *then* the fixture diff fails until a human approves the new values in the PR.
- *Given* the set, *when* counted, *then* every guide §6 category has at least one case, and rejected ambiguous legacy facts are included as error cases.

**In scope:**
- Fixture generator script; fixture files; Dart test harness `apps/mobile/test/fixtures/calculation_test.dart`.
- Saved PDF samples for each layout (guide §11) in `packages/contracts/fixtures/documents/`: VAT, Non-VAT, mixed, long multi-page, credit memo and draft, each produced by the backend renderer from synthetic data.

**Out of scope:**
- On-device authoritative calculation (forbidden; the app shows server results).

**Technical notes:**
- Uses the existing calculation and statutory-benefit contracts in `packages/contracts`.
- This ticket owns the fixture folder (DOMAIN-MODEL ownership).
- No capability key: this is test infrastructure.
- Synthetic data only (guide §10).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-1

---

## Epic: mobile-access

**Title:** [ACC-1] Complete a requested email second factor at sign-in

**Epic:** `mobile-access`

**Problem / context:**
G02 and M01: the backend has six-digit email OTP (`twoFactor` plugin, 5-minute period), but the web login only returns `twoFactorRedirect` without a completion screen. The guide makes native completion a release-blocking requirement.

**User story:**
As an authenticated user whose account has two-factor enabled, I want to enter the emailed code in the app so that I can finish signing in without the web.

**Acceptance criteria:**
- *Given* sign-in returns `twoFactorRedirect: true`, *when* the app receives it, *then* it shows the OTP screen and requests a code through `POST /api/v1/auth/two-factor/send-otp` with `purpose: "login"`.
- *Given* a correct code, *when* submitted through `/two-factor/verify-otp`, *then* the session becomes active and the user lands on the destination they were heading to (deep link or default).
- *Given* a wrong, expired or rate-limited code, *when* submitted, *then* the app shows the specific server reason and offers resend after the server's cooldown. A connectivity error is never shown as "wrong code".
- *Given* an account that doesn't require OTP, *when* signing in, *then* no OTP screen appears.
- *Given* the app is interrupted during OTP, *when* reopened, *then* no workspace is entered and no offline draft is deleted.

**In scope:**
- OTP screen, resend timer, remembered sign-in toggle, password visibility, and lock/suspension messages.
- Backend e2e proving the native OTP flow works with a cookie client.

**Out of scope:**
- Enabling or disabling 2FA from the account screen (ACC-7); changing the web login (PRD D11).

**Technical notes:**
- Endpoints: Better Auth `/sign-in/email`, `/two-factor/send-otp`, `/two-factor/verify-otp`.
- Messages come from the server error codes (lock, suspension, rate limit).
- Session per FND-3. No capability key: this runs before a workspace exists.
- Risky flow RF-1 Session (DOMAIN-MODEL).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-3

---

**Title:** [ACC-2] Route required password changes before protected work

**Epic:** `mobile-access`

**Problem / context:**
M02: accounts with `users.mustChangePassword = true` (first sign-in, admin-issued temporary passwords) must change their password before entering invoicing. Required change uses `users.resetPassword`, and new passwords follow the shared 12–128 character policy.

**User story:**
As an authenticated user with a temporary password, I want to be taken to set a new password first so that I can't reach invoicing with an unsafe credential.

**Acceptance criteria:**
- *Given* a session whose user has `mustChangePassword = true`, *when* sign-in completes, *then* the app shows only the change-password screen. Every other route, including deep links, redirects there.
- *Given* a new password, *when* typed, *then* the app shows the policy from `packages/contracts/src/password-policy.ts`: 12–128 characters, required classes, common-password rejection. Server breach/history rejections appear verbatim.
- *Given* a successful change, *when* the server confirms, *then* the app re-checks the session and continues to the workspace. If the server revoked the session, it goes to sign-in.
- *Given* an existing password that doesn't meet the new policy, *when* used to sign in, *then* sign-in still works (guide M01). Only setting a new password enforces the policy.

**In scope:**
- Change-password screen, redirect guard, policy hints.

**Out of scope:**
- Voluntary password change from the account screen (ACC-7); forgotten password (ACC-3).

**Technical notes:**
- oRPC `users.resetPassword`; session field `mustChangePassword`.
- No capability key: this gate comes before any workspace grant.
- Risky flow RF-1 Session (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-1

---

**Title:** [ACC-3] Recover a forgotten password

**Epic:** `mobile-access`

**Problem / context:**
M02: recovery uses `users.requestForgotPassword` and `users.completeForgotPassword`. Tokens are one-use and expire after 15 minutes. Native return URLs must be configured explicitly, never accepted from the link.

**User story:**
As a person who forgot their password, I want to request a reset email and finish the reset in the app so that I can get back in without the web.

**Acceptance criteria:**
- *Given* an email, *when* a reset is requested, *then* the app always shows the same neutral confirmation, whether or not the account exists.
- *Given* the reset email link (`{frontendUrl}/reset-password?email=…&token=…`, built in `users.service.ts`) opened on the phone, *when* its host is in `APP_LINK_HOSTS` and its path is `/reset-password`, *then* the app opens the reset screen. Any other host or path is ignored.
- *Given* an expired or already-used token, *when* submitted, *then* the backend rejects it and the app explains how to request a new link.
- *Given* a link whose query names another account or company, *when* opened, *then* the app never uses it as proof of authority; only the backend's token validation decides.

**In scope:**
- Request and complete screens.
- The app-link foundation (this ticket owns it): `core/navigation/app_links.dart` allowlist, `apps/web/public/.well-known/assetlinks.json` and `apple-app-site-association` covering `/reset-password`, and the `APP_LINK_HOSTS` define. No backend change: the existing web reset URL becomes the verified app link.

**Out of scope:**
- Generic Better Auth reset routes (intentionally disabled).

**Technical notes:**
- oRPC `users.requestForgotPassword`, `users.completeForgotPassword`.
- Risky flow RF-6 Link and QR authorization. DLV-4 later adds the buyer and scan routes to the same allowlist.
- No capability key: this is a pre-sign-in flow. If the app isn't installed, the same link opens the web page as today.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-3

---

**Title:** [ACC-4] Register a new account

**Epic:** `mobile-access`

**Problem / context:**
M02: registration uses the application `POST /registration`, then an explicit sign-in. An account-created-but-sign-in-failed result goes to the login screen instead of repeating registration. Registration must not grant any company or client access.

**User story:**
As a new user, I want to create an account in the app so that I can start without the web.

**Acceptance criteria:**
- *Given* name, email, password and confirmation, *when* submitted, *then* the app calls `POST /api/v1/registration` once (double taps disabled) and then signs in explicitly.
- *Given* the account is created but sign-in fails, *when* that happens, *then* the app shows the login screen with the email filled in and never repeats registration.
- *Given* registration succeeds, *when* the user lands in the app, *then* they see only what the server grants (usually setup onboarding via WSP-3). Registration itself grants no client company.
- *Given* a password that breaks the policy, *when* submitted, *then* the server's specific message is shown.

**In scope:**
- Registration screen; post-registration sign-in.

**Out of scope:**
- Account deletion (ACC-5, which must ship in the same store release, PRD D2).

**Technical notes:**
- `apps/backend/src/modules/v1/users/registration.controller.ts`.
- No capability key: this is pre-sign-in.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-2

---

**Title:** [ACC-5] Request account deletion

**Epic:** `mobile-access`

**Problem / context:**
PRD D2: the public stores require account deletion in apps that allow registration, but BIR rules require keeping issuer records. The request suspends the login and keeps the records.

**User story:**
As a user with `account.profile.manage` permission, I want to request deletion of my account from the app so that my login is closed while legally required invoice records are kept.

**Acceptance criteria:**
- *Given* the account screen, *when* the user chooses "Delete my account", *then* the app explains which records are kept and why (BIR retention), and requires typing their email and the current password.
- *Given* confirmation, *when* `POST /api/v1/account-deletion-requests` succeeds, *then* the server sets `users.isSuspended = true`, revokes all sessions, writes a `security_events` row (`event_type = account_deletion_requested`) and emails the company's administrators through the existing SMTP.
- *Given* the request succeeds, *when* the app receives it, *then* it purges local data for that user (warning first about unsynced drafts, PRD D3) and returns to sign-in.
- *Given* a user without `account.profile.manage`, or a wrong password, *when* the request is sent, *then* the server denies it with 403 and audits it, and nothing changes.
- *Given* the last active administrator of a company, *when* they request deletion, *then* the server refuses with a clear message, reusing `assertAnotherCompanyAdministrator` from `users.service.ts`.

**In scope:**
- Backend `account-deletion.controller.ts` (new file, additive) and its service and tests.
- Mobile screen and confirmation.

**Out of scope:**
- Hard deletion of users or invoices (never); reactivation (done by admins in SET-9).

**Technical notes:**
- Capability `account.profile.manage` (grant `/account`); server-side current-password check.
- Tables: `users` (`is_suspended`), `security_events`. No new table.
- Web is unchanged (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `security_events`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-4

---

**Title:** [ACC-6] Manage profile, avatar and signature

**Epic:** `mobile-access`

**Problem / context:**
M03: own profile, avatar and own signature upload/removal via `users.get/update/getEsign/setEsign` and the existing upload adapter. Ordinary profile edits must not revoke sessions. An administrator may not sign for another person.

**User story:**
As a user with `account.profile.manage` permission, I want to update my profile, avatar and signature so that my documents carry my own details.

**Acceptance criteria:**
- *Given* the account screen, *when* the user saves a profile change, *then* `users.update` succeeds, and the session stays active (no forced sign-out).
- *Given* a signature image, *when* uploaded, *then* it goes through the existing upload adapter and `users.setEsign` for the signed-in user only. The UI offers no way to pick another user.
- *Given* a temporary server failure, *when* saving, *then* the entries stay and the error differs from "session expired".
- *Given* a read-only workspace or a missing `account.profile.manage`, *when* the screen opens, *then* fields are read-only, and a forced request is denied with 403 and audited.

**In scope:**
- Profile, avatar and signature sections; image picker with a denied-permission fallback.

**Out of scope:**
- Password and 2FA (ACC-7); user administration (SET-9).

**Technical notes:**
- oRPC `users.get`, `users.update`, `users.getEsign`, `users.setEsign`; table `user_esigns`.
- Capability `account.profile.manage`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `user_esigns`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-4

---

**Title:** [ACC-7] Change password and manage email two-factor

**Epic:** `mobile-access`

**Problem / context:**
M03: password change and email OTP 2FA enable/disable from the account screen. Real security changes keep the server's revocation behaviour (other sessions end).

**User story:**
As a user with `account.profile.manage` permission, I want to change my password and turn email two-factor on or off so that I control my account's security from my phone.

**Acceptance criteria:**
- *Given* the current and a new password, *when* submitted, *then* the server applies its policy and revokes other sessions per its existing rules, and the app shows the result.
- *Given* 2FA is off, *when* the user enables it, *then* the app requests an OTP with `purpose: "enable"`, verifies it, and shows 2FA as on.
- *Given* 2FA is on, *when* the user disables it, *then* the app requires an OTP with `purpose: "disable"`.
- *Given* the account screen, *when* opened, *then* it shows the session status from `get-session` (signed in since, expiry), and a temporary server failure reads differently from an expired or revoked session (M03).
- *Given* the user lacks `account.profile.manage`, *when* a change is forced, *then* the server returns 403 and audits it.

**In scope:**
- Security section of the account screen, including session status.

**Out of scope:**
- Required first-sign-in change (ACC-2).

**Technical notes:**
- Better Auth two-factor endpoints with the `purpose` body field (`packages/auth/src/config.ts` `sendOTP`); `users.resetPassword` (application password operation).
- Capability `account.profile.manage`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `two_factors`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-1

---

**Title:** [ACC-8] Sign in with Google

**Epic:** `mobile-access`

**Problem / context:**
The web offers "Continue with Google" (Better Auth redirect flow, `/sign-in/social` then `/callback/google`); the app offers only email and password. Owner decision (2026-12-14): the app signs in with Google's native SDK, gets a Google ID token on the phone, and the backend verifies it. Only what the web has is ported: the same account rules (an account already linked to the Google identity signs in; where the web allows Google sign-up, a new applicant with a verified Google email starts onboarding; no linking by email), the same two-factor refusal, the same `successful_login` event and "Signed in with Google" session audit, off on premise and with `GOOGLE_OAUTH_ENABLED`.

**User story:**
As a user whose account signs in with Google on the web, I want to continue with Google in the app so that I don't need a separate password on my phone.

**Acceptance criteria:**
- *Given* a build without the Google client IDs (`GOOGLE_SERVER_CLIENT_ID`, and `GOOGLE_IOS_CLIENT_ID` on iOS), *when* the login screen opens, *then* no Google button is shown.
- *Given* a configured build, *when* the user taps "Continue with Google" and picks an account, *then* the app posts the ID token once to `POST /api/v1/auth/sign-in/social` (`{ provider: "google", idToken: { token } }`) through the shared Dio, the session cookie lands in the secure cookie jar, and the app continues exactly as after a password sign-in (required password change, workspace).
- *Given* the user closes Google's sheet, *when* it closes, *then* nothing is sent and no error is shown.
- *Given* no answer (timeout, no connection) or a 5xx, *when* the sign-in fails, *then* the app says to try again and never that the account is wrong; nothing stored on the device changes (P01).
- *Given* an account with two-factor, *when* it signs in with Google, *then* the server refuses (`PASSWORD_SIGN_IN_REQUIRED`) and the app says to sign in with email, password and code, as the web does.
- *Given* a Google account the web would refuse (not linked, sign-up closed, unverified email, suspended or locked), *when* it signs in, *then* the server refuses and the app shows one fixed sentence that doesn't say which rule applied.
- *Given* `GOOGLE_MOBILE_CLIENT_IDS` unset or blank, on premise, or web Google sign-in off, *when* the app sends an ID token, *then* the server refuses it (404) and nothing else changes for the web (default = today).
- *Given* a token issued to the web client or to another app, *when* it is sent, *then* the server refuses it: only a Google-signed token issued to a listed mobile client is accepted.

**In scope:**
- Backend: `packages/auth/src/google-mobile-sign-in.ts` (opt-in module, installed by `apps/backend/src/config/auth-google-mobile-hook.ts`), the one-line wiring in `config.ts`, `GOOGLE_MOBILE_CLIENT_IDS` in `env.config.ts` and `.env.example`.
- Mobile: `google_sign_in`, the button on the login screen, `AuthRepository.signInWithGoogle`, fixed messages, Android and iOS setup, `apps/mobile/docs/google-sign-in.md`.

**Out of scope:**
- Linking or unlinking Google from the account screen (the web has no linking either: `/link-social` stays disabled).
- Google sign-in on the web (unchanged), other providers, Google API scopes or access tokens.

**Technical notes:**
- Better Auth 1.7.15: the Google provider checks an ID token's audience against `clientId` (`verifyGoogleIdToken`). With the hook, the provider keeps `clientId = GOOGLE_CLIENT_ID` for the web and gets `disableIdTokenSignIn: false` and a `verifyIdToken` that checks Google's signature, issuer and expiry with the audience `GOOGLE_CLIENT_ID` or a listed mobile client, then requires `azp` (or `aud`) to be a listed mobile client.
- `config.ts` cannot gain a runtime import (tests load it with a fixed import list), so the backend installs the hook on `globalThis` like AUTH-4 and RED-1; `config.ts` reads it only when web Google sign-in is on (`googleOrigin`).
- `isGoogleSignIn(ctx)` (callback or ID-token request) replaces `isGoogleCallback(ctx)` in the user-create rule and the after-hook audit; the two-factor refusal already covers `/sign-in/social`.
- The app sends its API host as `Origin`, which must be in `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS`, as for the password sign-in.
- No new data type for the privacy manifest: the ID token carries the email, name, photo URL and Google account ID, already declared. `google_sign_in` ships its own manifest (no collection, no tracking).
- Standing decision: Google's "G" mark is the web's `public/brand/google-g.png`, copied to `apps/mobile/assets/third_party/`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-1, ACC-2, ACC-4

---

**Title:** [ACC-9] Submit an applicant onboarding application

**Epic:** `mobile-access`

**Problem / context:**
Parity round (owner decision, 2026-12-14): the web's `/onboarding` lets a signed-in applicant with no company fill in and save the business details, upload or remove the required documents, and submit with consent; an onboarding reviewer approves or asks for changes on `/accounting/onboarding-applications`, and approval gives the applicant a company. On mobile, a new account (ACC-4) or an applicant signing in had nowhere to go: every workspace call is refused with "Complete onboarding before accessing the workspace."

**User story:**
As an applicant who registered in the app, I want to complete and submit my onboarding application on my phone so that my business can be approved without the web.

**Acceptance criteria:**
- *Given* a session whose user has `onboardingRequired` (or a sign-in answer with `restrictedRedirectPath: "/onboarding"`), *when* sign-in, registration or the launch check completes, *then* the router opens `/onboarding` and every other route returns there; no workspace call is made and no `x-workspace-*` header is sent. A required password change (ACC-2) still comes first.
- *Given* a draft or a returned application, *when* it opens, *then* it shows the web's three steps (Business details, Documents, Review and submit) with the web's fields, options, categories, limits and help texts; the contact person starts from the account name.
- *Given* the details, *when* "Next: documents" is tapped, *then* the required fields, the TIN (nine digits or `123-456-789`) and the branch code (five digits or empty) are checked on the phone first, and only then saved. "Save draft" saves without checking, as on the web.
- *Given* the documents step, *when* a file or photo is added, *then* a non-empty PDF, JPG or PNG up to 5 MB is uploaded to `POST /onboarding/application/documents` with `kind` and `version`; at most 3 per category and 20 in all; Remove sends `DELETE …/documents/{id}` with `version`. Both required documents (BIR Form 2303, representative's ID) are needed to continue.
- *Given* the review step, *when* the consent box is ticked and "Submit application" tapped, *then* `POST /onboarding/application/submit` is sent with `{version, consent: true}`, and the app shows "Under review".
- *Given* any write, *when* it is sent, *then* its `operation_record` is saved first and its UUID is the `Idempotency-Key`; no write is resent automatically. A lost answer re-reads the application: a change it shows is settled, another version means reload, the same version offers Try again with the same UUID and payload. A 409 locks the form until "Reload saved application".
- *Given* a submitted application, *when* shown, *then* it is read-only with Refresh status and is read again every 30 seconds. *Given* changes requested, *then* the reviewer's note shows above the form. *Given* approved, *then* "Open your workspace" reads the session again and the router opens workspace selection.
- *Given* a dedicated onboarding reviewer, *when* signed in, *then* the app says review is done on the web and offers sign-out only.
- Errors are the app's fixed sentences, never the server's text; no document bytes or URLs are logged.

**In scope:**
- `apps/mobile/lib/features/applicant_onboarding/`; router rules (`appRedirect`), `UserModel` fields, `WorkspaceController`; four `WriteOperation` rows.

**Out of scope:**
- The admin review page (`/accounting/onboarding-applications`); downloading a saved document; Google sign-in; the "Contact support" link.

**Technical notes:**
- oRPC `applicantOnboarding.current`, `save`, `submit`, `removeDocument`; the multipart document route in `apps/backend/src/modules/v1/applicant-onboarding/applicant-onboarding.controller.ts`. No backend change.
- An applicant has no company, so the backend's `IdempotencyInterceptor` keeps no receipt: the application `version` is what stops a second write (409). All four writes are not replay-safe (standing decision).
- The consent's "privacy policy" link is wired by ACC-10.
- Docs: `apps/mobile/docs/applicant-onboarding.md`, `apps/mobile/docs/write-operations.md`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-4

---

**Title:** [ACC-10] Link the web's privacy policy and terms of use

**Epic:** `mobile-access`

**Problem / context:**
Parity round (owner decision, 2026-12-14): the web links **Privacy Policy** and **Terms of Use** in its public footer (`marketing-frame.tsx`) and from the onboarding consent; the app had neither. The stores also expect both to be reachable in the app.

**User story:**
As a person signing in, registering or applying, I want to open the privacy policy and terms of use so that I know what I agree to.

**Acceptance criteria:**
- *Given* a build with `APP_LINK_HOSTS`, *when* sign-in, registration or More → About is shown, *then* "Privacy Policy" and "Terms of Use" are offered and open `https://<first app link host>/privacy-policy` and `/terms-of-use` in the browser.
- *Given* the applicant consent (ACC-9), *when* "privacy policy" is tapped, *then* the same web page opens.
- *Given* no `APP_LINK_HOSTS`, *when* those screens are shown, *then* no link is offered (the app can't know the web address).
- *Given* no browser can open it, *when* tapped, *then* one fixed sentence says so; the address is never shown or logged (P14).

**In scope:**
- `lib/core/navigation/legal_links.dart` (`legalPageUrl`, `linkOpenerProvider`, `LegalLinksFooter`, `legalLinkRows`), `url_launcher`, `apps/mobile/docs/legal-links.md`.
- **Superseded (2026-12-14, merge of `mobile-app`):** STR-3 links the same pages from sign-in, registration and About. ACC-10's footer, More rows and host-based address were removed; every privacy and terms link now opens STR-3's configured address (`apps/mobile/docs/legal-links.md`).

**Out of scope:**
- A copy of either text inside the app; the other marketing pages.

**Technical notes:**
- The host is the one the staff QR uses (QR-1); no new define.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-4, ACC-9

---

## Epic: mobile-workspace

**Title:** [WSP-1] Switch seller and branch with stale-response protection

**Epic:** `mobile-workspace`

**Problem / context:**
M04 and P02–P04: firm administrators pick the seller first, then its branch; staff stay in their assigned branch. All branches is a reporting context that can't issue. MOB-2 added basic workspace resolution; this adds the seller directory with invoice counts, the context banner and stale-response protection.

**User story:**
As a user with `workspace.company.switch` permission, I want to switch the seller and branch safely so that no data from the previous workspace ever appears in the new one.

**Acceptance criteria:**
- *Given* a firm administrator, *when* opening the switcher, *then* `GET /client-workspaces` lists only the authorized portfolio with invoice counts, and `POST /client-workspaces/switch` changes the server session.
- *Given* any switch, *when* confirmed, *then* the context generation increases, in-flight requests are cancelled, open forms close (asking first if unsaved), and responses tagged with an older generation are discarded.
- *Given* `GET /branch-workspaces`, *when* resolving the branch, *then* the app uses the saved preference, else the sole active branch or the unique head office for administrators (P04). Staff use their assigned branch with no switcher.
- *Given* branch = All branches, *when* any screen shows the banner, *then* it reads "All branches (reporting)", and create/post actions are disabled.
- *Given* a user without `workspace.company.switch` who sends a switch anyway, *when* the server answers, *then* it is denied with 403 and audited, and the app stays in its context.

**In scope:**
- Seller directory, branch selector, persistent context banner; context-generation interceptor.

**Out of scope:**
- Cache purge (WSP-2); readiness gate (WSP-3).

**Technical notes:**
- Endpoints: `GET /client-workspaces`, `POST /client-workspaces/switch`, `GET /branch-workspaces`; headers per DOMAIN-MODEL.
- Capabilities `workspace.company.switch`, `workspace.branch.select`.
- Extends MOB-2 `workspace_provider.dart` and `workspace_interceptor.dart` (the new interceptor is registered in `api_client.dart`).
- Risky flow RF-2 Workspace switch (DOMAIN-MODEL).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-4

---

**Title:** [WSP-2] Namespace, encrypt and purge cached workspace data

**Epic:** `mobile-workspace`

**Problem / context:**
P03, G05 and M03: browser logout cleanup doesn't cover every cache key. Native must namespace caches by environment, user, company and branch, encrypt them, and prove shared-device isolation (PRD D3, D6).

**User story:**
As an authenticated user on a shared phone, I want the app to keep each workspace's cached data separate and remove it on switch or sign-out so that the next person never sees my clients, invoices or PDFs.

**Acceptance criteria:**
- *Given* any read screen, *when* it caches data, *then* it writes `cache_entry` rows in the SQLCipher database keyed by env, user, company and branch, with the key in Keychain/Keystore. The database file is excluded from OS backups.
- *Given* a workspace switch, sign-out or server access loss, *when* it happens, *then* that context's `cache_entry` rows and cached PDF files are deleted before the next screen renders.
- *Given* user A signs out and user B signs in on the same phone, *when* B opens any screen, *then* no A data is visible from the cache, the PDF cache or in-memory providers (automated test).
- *Given* an interrupted sign-out (app killed mid-way), *when* reopened, *then* the purge completes before any screen renders, and the app never claims unsynced work reached the server.

**In scope:**
- drift + SQLCipher database (owner of `cache_entry`); PDF cache directory per context; purge service.

**Out of scope:**
- Offline drafts and their sign-out handling (OFF-4).

**Technical notes:**
- Local table `cache_entry` per DOMAIN-MODEL; this ticket owns the database setup and migration 1.
- Packages: `drift`, `sqlcipher_flutter_libs`, existing `flutter_secure_storage`.
- No capability key: this applies to every authenticated user.
- Risky flow RF-2 Workspace switch (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `cache_entry`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-1

---

**Title:** [WSP-3] Gate work on setup readiness

**Epic:** `mobile-workspace` · **Also touches:** `mobile-setup`

**Problem / context:**
F1 step 5 and F2: onboarding (Company → Tax → Invoice Template) and operational readiness are separate states. Skipping a step doesn't make a seller ready to issue. Administrators go to the required step; staff get a meaningful blocked state.

**User story:**
As a user with `invoice.draft.write` permission, I want the app to tell me exactly what setup is missing before I try to issue so that I don't waste work on an invoice the server will refuse.

**Acceptance criteria:**
- *Given* `GET /setup/state` reports an incomplete required step, *when* an administrator opens Invoices, *then* the app shows the missing step with a link to its setup screen.
- *Given* the same state for staff, *when* they open Invoices, *then* they see a blocked state naming what an administrator must finish, with no setup links.
- *Given* a skipped step, *when* readiness is shown, *then* the step reads "Skipped", and issuing stays blocked if the server says the seller isn't operationally ready.
- *Given* setup state is loading or failed, *when* rendered, *then* create/post is disabled, and the message never claims an administrator denial (P11).
- *Given* a user without `invoice.draft.write`, or any user in a read-only workspace (G08), *when* calling `POST /setup/skip-step` or `finish-onboarding`, *then* the server returns 403 and audits it, and the readiness view stays read-only.

**In scope:**
- The write register `apps/mobile/docs/write-operations.md`, `apps/backend/test/mobile-idempotency.e2e-spec.ts` and the app's `Idempotency-Key` request interceptor (this ticket owns all three), starting with the setup skip and finish rows.
- `apps/backend/test/setup-read-only.e2e-spec.ts` (G08), starting with the setup skip, finish and complete mutations.
- Readiness provider and banner; onboarding step screens reuse SET-1, SET-4 and SET-3 when they land.

**Out of scope:**
- The setup forms themselves (SET tickets).

**Technical notes:**
- Endpoints: `GET /setup/state`, `GET /setup/module-records`, `POST /setup/skip-step`, `POST /setup/finish-onboarding`. The guide's "no automatic seed on read" is respected; the app never calls `initialize-records` implicitly.
- Capability `invoice.draft.write`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `company_onboarding_progress`, `setup_checklist`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-1

---

**Title:** [WSP-4] Revalidate session and workspace on resume

**Epic:** `mobile-workspace`

**Problem / context:**
Guide §7 "Foreground/background": resume session and workspace validation before replaying anything, and clear stale data on all open views after a switch or a return from background. OS background delivery is not promised.

**User story:**
As an authenticated user, I want the app to recheck my session and workspace when I come back to it so that I never act on stale permissions or another company's data.

**Acceptance criteria:**
- *Given* the app returns to the foreground after more than 60 s, *when* it resumes, *then* it calls `get-session` and `route-access` before enabling any mutation, and screens show "refreshing".
- *Given* grants or the workspace changed while in the background, *when* revalidated, *then* the context generation increases and stale views reload or close.
- *Given* the session was revoked, *when* revalidated, *then* the FND-3 revocation path runs.
- *Given* a resume while offline, *when* revalidation can't reach the server, *then* views stay read-only with the offline state, and nothing is replayed.

**In scope:**
- Lifecycle observer; revalidation service.

**Out of scope:**
- Offline sync replay (OFF-3).

**Technical notes:**
- Reuses FND-3, FND-4 and WSP-1. No capability key: this applies to every authenticated user.
- Risky flows RF-1 Session and RF-2 Workspace switch (DOMAIN-MODEL).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-2

---

## Epic: mobile-dashboard

**Title:** [DSH-1] Show dashboard totals with filters

**Epic:** `mobile-dashboard`

**Problem / context:**
M05: totals and counts with date, branch, status, delivery and search filters, using server report totals (never the visible list's sum). Drafts, void/cancelled and historical imports don't inflate sales. Periods are 1–366 days. This is the first screen to show money and business dates, so it introduces the shared decimal and Manila date display kit (P05, P06).

**User story:**
As a user with `dashboard.report.view` permission, I want to see the server's invoice totals for a period and branch so that I can check sales from my phone.

**Acceptance criteria:**
- *Given* a period and filters, *when* loaded, *then* totals and counts come from `invoiceReports.overview`, and amounts display from decimal strings without floating-point conversion.
- *Given* a period longer than 366 days or an invalid range, *when* chosen, *then* the app blocks it before calling the server.
- *Given* no authorized live report (denied or failed), *when* rendered, *then* the app shows the denied or failed state with no cached financial numbers.
- *Given* All branches, *when* selected, *then* totals cover the company, and the banner reads reporting.
- *Given* a user without `dashboard.report.view`, *when* the dashboard is opened by deep link, *then* the server denies it with 403 (audited) and the denied state shows.

**In scope:**
- Dashboard screen and filters.
- `core/format/money.dart` and `core/format/business_date.dart` (decimal strings, leading-zero numbers, Asia/Manila).

**Out of scope:**
- Matching-invoice preview and CSV export (DSH-2).

**Technical notes:**
- oRPC `invoiceReports.overview`; capability `dashboard.report.view`.
- Money/date kit tested against FND-5 fixtures when they land.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-2

---

**Title:** [DSH-2] Preview matching invoices and export CSV

**Epic:** `mobile-dashboard`

**Problem / context:**
M05: the preview is bounded at 100 rows and export at 10,000 rows; export must ask for a narrower range rather than truncate. Filters must match across totals, preview and export. Tender refunds are separate and are never subtracted twice.

**User story:**
As a user with `dashboard.report.view` permission, I want to preview and export the invoices behind the totals so that I can share the exact report with my accountant.

**Acceptance criteria:**
- *Given* filters, *when* the preview loads, *then* it shows at most 100 rows from the server with the same filters as the totals.
- *Given* an export over 10,000 rows, *when* requested, *then* the app asks for a narrower range and produces no partial file.
- *Given* an export within limits, *when* generated, *then* the CSV comes from `invoiceReports.exportCsv`, is checked to neutralise formula-leading cells (`=`, `+`, `-`, `@`), and opens the OS share sheet.
- *Given* a user without `dashboard.report.view`, *when* exporting, *then* the server denies it with 403 (audited).

**In scope:**
- Preview list; export and share.

**Out of scope:**
- Downtime report export (OFF-7).

**Technical notes:**
- oRPC `invoiceReports.exportCsv`; capability `dashboard.report.view`; P14 (no URLs in logs).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
DSH-1

---

**Title:** [DSH-4] Show the payment summary, quick periods and the ESP own-billing filter

**Epic:** `mobile-dashboard`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's invoice report panel shows a "Payment summary" (payments applied, the share of net invoiced applied, invoices with no balance due and with an open balance), quick periods (Month to date, Last month, Last 90 days) and, where the company may bill for itself, an "ESP own billing" filter. The mobile dashboard had none of them. The daily chart is DSH-3's and is not part of this ticket.

**User story:**
As a user with `dashboard.report.view` permission, I want the same payment summary, quick periods and own-billing filter as the web so that I can read the period's collections on my phone.

**Acceptance criteria:**
- *Given* a report with `analytics`, *when* it loads, *then* "Payment summary" shows the server's payments applied (decimal string), the share of net invoiced applied worked out in exact cents (or "No net invoiced amount in this selection." at a zero net), and the server's counts with no balance due and with an open balance; with no `analytics` it shows nothing.
- *Given* the dashboard, *when* a quick period is tapped, *then* its Manila dates (month to date; last month; the last 90 days, today included) are applied at once and the matching chip is marked.
- *Given* `ownBillingAvailable: true`, *when* Filters opens, *then* "ESP own billing only" is offered and sends `ownBillingOnly=true`; the CSV file is `invoice-report-own-billing-<from>-to-<to>.csv`; without it the filter is not offered.
- *Given* the server refuses own billing (403), *when* the report loads, *then* only the web's notice and "Clear ESP own-billing filter" are shown, with no numbers; clearing returns to the standard report.

**In scope:**
- Payment summary section; quick period chips; own-billing filter, refusal notice and CSV name.

**Out of scope:**
- The daily chart and its hero line (DSH-3); the web's net-outstanding fallback when `analytics` is missing (the phone computes no money the server didn't send).

**Technical notes:**
- Same `invoiceReports.overview` answer (`analytics`, `ownBillingAvailable`); no second request, never cached (DSH-1). P05, P06.
- No backend change: the overview and CSV routes are already audited (`@AuditPageDenial` on `InvoiceReportsController`).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
DSH-1, DSH-2

---

## Epic: mobile-invoices

**Title:** [INV-1] Browse and search the invoice register

**Epic:** `mobile-invoices`

**Problem / context:**
M06: search, status/date/source filters, invoice number, date, buyer, branch, saved total and balance. Sources (system-issued electronic, draft, historical import, paper) stay distinct, and a visible row isn't automatically eligible for any action.

**User story:**
As a user with `invoice.register.view` permission, I want to search my workspace's invoices so that I can find any invoice quickly on my phone.

**Acceptance criteria:**
- *Given* the register, *when* loaded, *then* rows come from `salesInvoices.list` for the current workspace context, paged, with numbers shown as strings (leading zeros kept) and totals from decimal strings.
- *Given* filters (status, date, source, search), *when* applied, *then* the server applies them, and the source shows as a label on each row.
- *Given* a draft, historical or manual row, *when* its actions are shown, *then* no issued-electronic-only action (credit, buyer link, email) appears.
- *Given* a row from another branch reached by an old link, *when* opened, *then* the server denies it, and the app shows the denied state.
- *Given* a user without `invoice.register.view`, *when* the register is requested, *then* the server returns 403 (audited).

**In scope:**
- Register screen, filters, infinite scroll, cached first page (WSP-2).

**Out of scope:**
- Detail and PDFs (INV-2); new invoice (INV-5, INV-6); QR scan (DLV-3).

**Technical notes:**
- oRPC `salesInvoices.list`; capability `invoice.register.view`.
- Legacy route names containing "Official Receipt" don't change the meaning of a primary invoice (guide M06).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-2

---

**Title:** [INV-2] View invoice detail and saved PDF versions

**Epic:** `mobile-invoices`

**Problem / context:**
M11 and P13: show saved invoice facts, credit context, document preparation status, and the original and later saved versions. PDFs open full-screen at A4 with download, share and print. Mobile must retrieve the same bytes as the web and never rebuild an issued invoice from today's profile or catalog.

**User story:**
As a user with `invoice.register.view` permission, I want to open an invoice's saved PDF versions so that I can show the exact issued document.

**Acceptance criteria:**
- *Given* an invoice, *when* its detail opens, *then* facts come from `salesInvoices.get` loaded fresh for the current workspace, and documents come from `GET /accounting/documents?invoiceId=…`.
- *Given* a `ready` version, *when* opened, *then* the app streams `GET /accounting/documents/{id}/content` into a viewer. Its bytes match the web's for the same version (hash compared in the test).
- *Given* a `pending` or `failed` version, *when* shown, *then* it displays as a document status, separate from the invoice's financial status.
- *Given* the archive denies access, *when* opened, *then* the app shows the denied state and never falls back to a local rendering.
- *Given* a draft, *when* previewed, *then* the PDF comes from `/accounting/invoice-pdf` and is labelled "DRAFT – NOT ISSUED". A long invoice shows every page with every line (FND-5 long-document sample).
- *Given* a user without `invoice.register.view`, *when* forcing `/accounting/documents/{id}/content`, *then* the server returns 403 and audits it.

**In scope:**
- Detail screen, version list, PDF viewer, OS share and print; PDF cache per WSP-2.

**Out of scope:**
- Retry preparation (INV-3); buyer link and email (DLV-1, DLV-2).

**Technical notes:**
- Endpoints: `salesInvoices.get`, `/accounting/documents`, `/accounting/documents/{id}/content`, `/accounting/invoice-pdf`.
- Capability `invoice.register.view`. Document state machine per DOMAIN-MODEL.
- No PDF URL in logs (P14).
- Risky flow RF-4 Document preparation (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `transaction_documents`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-1

---

**Title:** [INV-3] Retry document preparation

**Epic:** `mobile-invoices`

**Problem / context:**
M11 and P13: an explicit retry needs write authority, and retrying must not repeat the sale or payment. Read-only users may retrieve copies but not retry.

**User story:**
As a user with `invoice.document.retry` permission, I want to retry a failed PDF preparation so that the issued invoice gets its document without being issued again.

**Acceptance criteria:**
- *Given* a `failed` version, *when* Retry is tapped, *then* `POST /accounting/documents/{id}/retry` is called once (button disabled until the response arrives), and the status shows `pending`.
- *Given* a retry, *when* it completes, *then* the invoice's number, totals and payments are unchanged (API test compares before and after).
- *Given* a read-only user or a user without `invoice.document.retry`, *when* viewing, *then* Retry is hidden, and a forced call is denied with 403 and audited.
- *Given* the retry response is lost, *when* the user taps again, *then* the app first refreshes the version list and only retries if it is still `failed` (P08).

**In scope:**
- Retry action and refresh.

**Out of scope:**
- QR copy generation (`/qr-copy` is used by DLV-3 only if needed).

**Technical notes:**
- Endpoint `POST /accounting/documents/{id}/retry`; capability `invoice.document.retry`.
- Risky flow RF-4 Document preparation (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `transaction_documents`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-2

---

**Title:** [INV-4] Pick customers and catalog items

**Epic:** `mobile-invoices`

**Problem / context:**
M08: searchable active company-scoped customers and sellable catalog items, a protected walk-in choice, and clear selection. Changing the typed buyer name must not leave a hidden previous customer ID, and inactive or archived records never become sellable.

**User story:**
As a user with `invoice.draft.write` permission, I want to search and pick a buyer and items so that the invoice uses the correct master records.

**Acceptance criteria:**
- *Given* the customer picker, *when* searching, *then* results come from `GET /workspace-data/customers` (active only, current company), and the walk-in customer is always offered and protected from edits.
- *Given* a selected customer, *when* the buyer name text changes, *then* the selected ID clears, and the line shows "no customer selected" until re-picked.
- *Given* the item picker, *when* searching, *then* only active sellable items from `GET /workspace-data/products-services` appear, showing SKU and unit price as decimal strings.
- *Given* a company switch while a picker is open, *when* the context changes, *then* the picker closes and its results are discarded (P03).
- *Given* a user without `invoice.draft.write`, *when* the pickers are opened from a forced route, *then* the editor shows the denied state, and any write the picker leads to is refused by the server with 403 (audited).

**In scope:**
- Customer and item picker sheets with search and clear.

**Out of scope:**
- Inline creation and free text (INV-11); blocked-customer credit checks (server, surfaced in INV-7).

**Technical notes:**
- Endpoints per the SET-7 and SET-8 DTOs; capability `invoice.draft.write`.
- Tables `customers`, `products_services` (read).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `customers`, `products_services`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-7, SET-8

---

**Title:** [INV-5] Fill an invoice header, buyer and lines with a server preview

**Epic:** `mobile-invoices`

**Problem / context:**
M07 and F3: read-only issuing workspace, document title and type, cash or charge sale, buyer identity with TIN and address, line description/unit/quantity/unit price, notes and a live preview. The matching company, template and tax setup load before the editor opens, and nothing is written yet.

**User story:**
As a user with `invoice.draft.write` permission, I want to fill an invoice and see the server's preview so that I know the totals before anything is issued.

**Acceptance criteria:**
- *Given* a concrete issuing branch with setup ready (WSP-3), *when* the editor opens, *then* it loads the template with `salesInvoices.getTemplate` and shows the branch read-only (no separate branch field, M04), with no other seller's branding shown while loading.
- *Given* buyer and catalog lines, *when* entered, *then* `salesInvoices.preview` returns server totals, labelled preview, shown from decimal strings.
- *Given* invalid lines (zero or negative quantity, unsupported rate), *when* previewed, *then* the server's field errors show, and the entries stay.
- *Given* All branches or a not-ready seller, *when* Invoices → New is opened, *then* the editor is disabled with the reason.
- *Given* a user without `invoice.draft.write`, *when* forcing `salesInvoices.preview`, *then* the server returns 403 and audits it.

**In scope:**
- Editor screen: header, buyer identity with TIN and address, catalog lines, notes, live server preview; unsaved-changes guard on switch (RF-2).

**Out of scope:**
- Create and post (INV-6); charge terms (INV-7); tax and benefit review (INV-9, INV-10); free text and inline items (INV-11).

**Technical notes:**
- oRPC `salesInvoices.getTemplate`, `salesInvoices.preview`; capability `invoice.draft.write`.
- Totals checked against FND-5 fixtures.
- Risky flow RF-2 Workspace switch (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `sales_invoice_line`, `receipt_templates`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-4, FND-5, WSP-3

---

**Title:** [INV-6] Create and post a cash invoice exactly once

**Epic:** `mobile-invoices` · **Also touches:** `mobile-foundation`

**Problem / context:**
F3, P07–P09 and guide §7 "Financial retry": Create & Post returns the posted result with a server number and date. Double taps or lost responses must not create a second invoice. This is the first financial write, so it adds the persisted `operation_record` that later financial writes reuse.

**User story:**
As a user with `invoice.post.write` permission, I want to post a cash invoice once and see its official number so that the sale is issued exactly once.

**Acceptance criteria:**
- *Given* a previewed cash invoice, *when* Create & Post is tapped, *then* an `operation_record` with UUID and payload is saved **before** dispatch, the button disables, and `salesInvoices.create` returns the posted result with its official number.
- *Given* the write register (created in WSP-3), *when* this ticket adds its rows, *then* it lists `salesInvoices.create` and `post` with their key (`Idempotency-Key` header), replay behaviour and test. The e2e test proves one record per key, and 409 for the same key with a changed body.
- *Given* the oRPC invoice routes, *when* tested, *then* the register records whether the existing `IdempotencyInterceptor` applies. If it doesn't, this ticket makes it apply for requests carrying the header, and requests without it behave exactly as today (SYNC-2 diff empty).
- *Given* the response is lost, *when* the app recovers, *then* it shows "outcome unknown", keeps the entries and any record ID, refreshes the register, and retries only the same operation if it is proven replay-safe (P08).
- *Given* a user without `invoice.post.write`, *when* forcing a create, *then* the server returns 403 and audits it.

**In scope:**
- `operation_record` table (drift migration 2, owned here) used by every financial write; register rows for invoice create and post; success screen linking to INV-2.
- Invoice cases in `apps/backend/test/mobile-idempotency.e2e-spec.ts` and the narrow interceptor change if needed.

**Out of scope:**
- Charge sales (INV-7); draft edit and recovery (INV-8); collections (COL-1).

**Technical notes:**
- oRPC `salesInvoices.create`, `salesInvoices.post`; `apps/backend/src/common/interceptors/idempotency.interceptor.ts`; capability `invoice.post.write`.
- Extends the WSP-3 write register; owns the `operation_record` table (DOMAIN-MODEL ownership).
- Risky flow RF-3 Write safety (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `sales_invoice_line`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-5

---

**Title:** [INV-7] Issue charge invoices with terms

**Epic:** `mobile-invoices`

**Problem / context:**
F3 and M07: charge sales remain unpaid until a collection. They carry due date and terms where allowed, and customer credit eligibility (Cash Only, Watchlist, Blocked) is enforced by the server.

**User story:**
As a user with `invoice.post.write` permission, I want to issue a charge invoice with terms so that credit customers are billed correctly.

**Acceptance criteria:**
- *Given* a charge sale, *when* the buyer is picked, *then* the due date and terms fields appear where the template allows them.
- *Given* a Blocked or Cash Only customer, *when* posting a charge sale, *then* the server's rejection is shown, and the entries stay.
- *Given* a posted charge invoice, *when* viewed, *then* its balance equals its total, and no payment is implied.
- *Given* the same fixtures run on web and mobile, *when* compared, *then* totals and statuses match exactly.
- *Given* a user without `invoice.post.write`, *when* forcing a charge invoice create, *then* the server returns 403 and audits it.

**In scope:**
- Charge sale fields and server-error display.

**Out of scope:**
- Recording collections (COL backlog).

**Technical notes:**
- oRPC `salesInvoices.create` (charge); capability `invoice.post.write`.
- Risky flow RF-3 Write safety (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `customers`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-6

---

**Title:** [INV-8] Edit eligible drafts and recover saved-unposted invoices

**Epic:** `mobile-invoices`

**Problem / context:**
F3: if a server returns a saved but unposted draft, reopen that exact ID in Save & Post mode instead of creating a second invoice. Only eligible drafts can be edited, and their allocated identity is preserved.

**User story:**
As a user with `invoice.post.write` permission, I want to reopen a saved draft and post it so that a failed post never leads to a duplicate invoice.

**Acceptance criteria:**
- *Given* a create that returns a saved but unposted draft, *when* the result arrives, *then* the app opens that record ID in Save & Post mode.
- *Given* an eligible draft from the register, *when* edited and saved, *then* `salesInvoices.update` keeps its record ID.
- *Given* Save & Post, *when* posting fails, *then* the record ID and entries remain, and the next attempt posts the same record (`salesInvoices.post`).
- *Given* a posted invoice, *when* opened, *then* edit is unavailable, and corrections point to credit memos (P10).
- *Given* a user without `invoice.post.write`, *when* forcing `salesInvoices.update` or `post`, *then* the server returns 403 and audits it.

**In scope:**
- Draft edit mode, Save & Post, recovery path.

**Out of scope:**
- Historical drafts (INV-14); offline drafts (OFF tickets).

**Technical notes:**
- oRPC `salesInvoices.update`, `salesInvoices.post`; capability `invoice.post.write`.
- Uses `operation_record` from INV-6.
- Risky flow RF-3 Write safety (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `sales_invoice_line`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-6

---

**Title:** [INV-9] Review VAT, discounts and withholding

**Epic:** `mobile-invoices`

**Problem / context:**
M09 and §6: registration-aware tax selections, the VAT/Non-VAT split, ordinary discounts and recorded CWT. Zero VAT is not proof of exemption, and CWT reduces the collectible amount without reducing sales or output VAT.

**User story:**
As a user with `invoice.draft.write` permission, I want to review each line's tax treatment, discounts and withholding before posting so that the invoice matches the server's calculation exactly.

**Acceptance criteria:**
- *Given* a seller's registration (VAT or Non-VAT), *when* lines are edited, *then* only tax treatments allowed by `tax_configurations` and the registration are offered.
- *Given* VAT-inclusive, exclusive, exempt, zero-rated and mixed fixtures (FND-5), *when* previewed, *then* every displayed amount equals the server's expected value to the cent.
- *Given* CWT applied, *when* the preview shows totals, *then* the collectible amount drops while sales and output VAT stay unchanged.
- *Given* an amount computed on the device, *when* shown, *then* it is labelled "estimate" until the server preview returns, and only the server figure is ever submitted.
- *Given* a user without `invoice.draft.write`, *when* forcing a preview with tax changes, *then* the server returns 403 and audits it.

**In scope:**
- Tax and discount review section; CWT entry.

**Out of scope:**
- Statutory benefits (INV-10); CWT-only correction memos (gated, guide §8).

**Technical notes:**
- oRPC `salesInvoices.preview`; FND-5 fixtures; capability `invoice.draft.write`.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice_line`, `tax_configurations`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-6, FND-5

---

**Title:** [INV-10] Apply verified statutory benefits

**Epic:** `mobile-invoices`

**Problem / context:**
M09 and §6: beneficiary type/ID, item eligibility and verification fields. Statutory benefits must not be a generic discount picker or a universal 20%. An unverified eligibility decision blocks the benefit, and reverification is required after beneficiary, date or financial changes.

**User story:**
As a user with `invoice.draft.write` permission, I want to record a verified statutory benefit for eligible items so that the discount is legally supported.

**Acceptance criteria:**
- *Given* a beneficiary type, *when* chosen, *then* the app asks for the verification fields that the statutory-benefit contract requires for that programme.
- *Given* unverified eligibility, *when* previewing, *then* the benefit isn't applied, and the reason shows.
- *Given* the beneficiary, date or lines change after verification, *when* previewing again, *then* reverification is required.
- *Given* the FND-5 statutory fixtures, *when* run, *then* the mobile display matches the expected amounts to the cent.
- *Given* a user without `invoice.draft.write`, *when* forcing a benefit preview, *then* the server returns 403 and audits it.

**In scope:**
- Benefit section with per-programme fields.

**Out of scope:**
- Changing programme rules (backend, policy owners).

**Technical notes:**
- Statutory-benefit contract in `packages/contracts`; capability `invoice.draft.write`.
- Guide §6: reverify legally sensitive programme mappings before release (REL-5).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice_line`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-9

---

**Title:** [INV-11] Add free-text lines and create items inline

**Epic:** `mobile-invoices`

**Problem / context:**
M07 and M08: support a free-text line without silently creating a master record, and authorized inline item creation. A successful inline save followed by a failed catalog refresh must not create a duplicate on retry, and quick-create must preserve omitted classification facts (M22).

**User story:**
As a user with `setup.catalog.manage` permission, I want to add an item inline while invoicing so that I don't leave the invoice to update the catalog.

**Acceptance criteria:**
- *Given* a free-text line, *when* added, *then* no catalog record is created, and the line is marked free text.
- *Given* inline item creation, *when* saved through `POST /workspace-data/products-services` (quick-create mode), *then* the returned item ID is used once. A retry after a failed refresh reuses that ID.
- *Given* a user with `invoice.draft.write` but not `setup.catalog.manage`, *when* adding a line, *then* inline create is hidden, and a forced call is denied with 403 (audited).
- *Given* quick-create, *when* saved, *then* classification fields the user didn't fill stay unset and aren't defaulted.

**In scope:**
- Free-text line; inline item sheet.

**Out of scope:**
- Full catalog management (SET-8); inline customer creation (deferred; customers are created in SET-7).

**Technical notes:**
- Endpoint `POST /workspace-data/products-services` with the `{mode,id,...draft}` adapter (SET-8 DTO).
- Capabilities `setup.catalog.manage`, `invoice.draft.write`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `products_services`, `sales_invoice_line`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-6

---

**Title:** [INV-12] Capture or upload a source document for OCR

**Epic:** `mobile-invoices`

**Problem / context:**
M10: JPEG, PNG, TIFF or single-page PDF up to 5 MB, with HEIC converted to JPEG. Use the existing ticket protocol (`POST /ocr/uploads`, parts, `process`, `DELETE`) with its hash, size, expiry and cancellation rules.

**User story:**
As a user with `invoice.draft.write` permission, I want to photograph or upload a source document, such as a paper invoice, so that OCR can propose draft data.

**Acceptance criteria:**
- *Given* camera or file pick, *when* the user captures, *then* the app converts HEIC to JPEG, rejects files over 5 MB or of unsupported types before upload, and shows progress.
- *Given* an upload, *when* sent, *then* it follows `POST /api/v1/ocr/uploads` → `/uploads/{id}/parts/{index}` → `/uploads/{id}/process`, with the ticket's hash and size.
- *Given* the user cancels, *when* cancelled, *then* `DELETE /ocr/uploads/{id}` is sent, and the current draft is untouched.
- *Given* camera permission is denied, an unreadable image or an upload failure, *when* it happens, *then* file upload remains available, the error is specific, and the current draft is untouched.
- *Given* a user without `invoice.draft.write`, *when* forcing `POST /ocr/uploads`, *then* the server returns 403 and audits it.

**In scope:**
- Capture/upload screen; upload client.

**Out of scope:**
- Reviewing and applying results (INV-13).

**Technical notes:**
- `apps/backend/src/modules/ocr/ocr.controller.ts`; capability `invoice.draft.write`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-6

---

**Title:** [INV-13] Review and apply OCR results

**Epic:** `mobile-invoices`

**Problem / context:**
M10: automatic apply only into an empty editor with strong extraction (at least 85 confidence; required number, customer, total and usable line amounts; no ambiguity or handwriting warning). Everything else requires review. OCR proposes draft data; it never issues or verifies tax eligibility.

**User story:**
As a user with `invoice.draft.write` permission, I want to review OCR fields and choose what to apply so that the draft only contains data I confirmed.

**Acceptance criteria:**
- *Given* a strong result and an empty editor, *when* processed, *then* fields are applied automatically and marked "from OCR".
- *Given* any other result, *when* processed, *then* the app shows recognized fields, confidence and missing-field cues, and requires per-field confirmation.
- *Given* the editor already has data, *when* a result arrives, *then* nothing is overwritten without replacement confirmation, and unrecognized current fields are kept.
- *Given* a late result after the form closed or the workspace changed, *when* it arrives, *then* it is discarded (RF-2).
- *Given* an OCR buyer name or TIN, *when* applied, *then* it is never matched automatically to a different customer; a match needs the user's confirmation in the picker (M08).
- *Given* a user without `invoice.draft.write`, *when* forcing `/ocr/uploads/{id}/process`, *then* the server returns 403 and audits it.

**In scope:**
- OCR review sheet; apply/replace logic.

**Out of scope:**
- Buyer or tax verification (INV-9, INV-10).

**Technical notes:**
- OCR process response per FND-1 contract; capability `invoice.draft.write`; context generation from WSP-1.
- Risky flow RF-2 Workspace switch (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `sales_invoice_line`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-12

---

**Title:** [INV-14] Record historical invoice evidence

**Epic:** `mobile-invoices`

**Problem / context:**
M29: historical-record mode records evidence type, source reference, original date and number, recorded seller/tax facts and amounts, with unconfirmed labels. Save Historical Draft is separate from issuance. The existing post guard requires original evidence and confirmed historical facts, and the current editor has no confirmation controls.

**User story:**
As a user with `invoice.draft.write` permission, I want to save evidence of a historical invoice so that past sales are recorded without issuing a new electronic invoice.

**Acceptance criteria:**
- *Given* historical mode, *when* the user saves, *then* `Save Historical Draft` stores source provenance, and both confirmation flags stay false (matching today's editor).
- *Given* a historical draft, *when* the user tries to post, *then* the server's guard refuses it without confirmed evidence, and the app shows why.
- *Given* the historical record, *when* listed, *then* it shows as a historical source with no buyer-sharing action.
- *Given* save, *when* complete, *then* no payment, new official number or backdated electronic issue is created.
- *Given* a user without `invoice.draft.write`, *when* forcing a historical save, *then* the server returns 403 and audits it.

**In scope:**
- Historical mode within the editor.

**Out of scope:**
- An evidence-confirmation workflow (it doesn't exist; it would need its own reviewed feature).

**Technical notes:**
- Existing sales invoice historical fields; capability `invoice.draft.write`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`, `sales_invoice_line`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-6

---

**Title:** [INV-15] Download an issued invoice's JSON, sales data and audit history

**Epic:** `mobile-invoices`

**Problem / context:**
Owner decision (2026-12-14): mobile gets parity with the web, only for features the web has. The web's sales invoice page downloads an issued invoice as JSON (`GET /invoice-json/{id}`), its sales data as JSON (`/sales-data`) and, for an administrator, its audit history (`POST /invoice-audit/{id}`). The web also offers BIR JSON previews; BIR gate 1 stays closed, so those are not ported.

**User story:**
As a user with `invoice.register.view` permission, I want to download an issued invoice's data files from its detail so that I can keep or pass on the record without the web.

**Acceptance criteria:**
- *Given* an invoice that is posted, paid, partly paid or refunded, not historical, and posted (`postingStatus` absent or `posted`), *when* its detail opens, *then* "Download invoice data (JSON)" and "Download sales data (JSON)" are offered; a draft, historical, voided or unposted invoice offers none (the web's `canExportJson`).
- *Given* a company administrator with write authority (`invoice.audit.download`), *when* the detail opens, *then* "Download audit history (JSON)" is offered too; nobody else sees it.
- *Given* a tap, *when* the server answers JSON, *then* the exact bytes are shared under a name the app builds from the invoice number, and the file is deleted afterwards.
- *Given* 403/404, 409, no connection or a non-JSON answer, *when* the download ends, *then* a fixed message says denied, needs review, offline or failed safety check; no server text is shown and nothing is shared.
- *Given* the app, *when* any download runs, *then* no gated operation, `/invoice-json/{id}/eis-preview` path or `bir-eis` path is requested, and no visible text matches "Export JSON" (REL-1).
- *Given* a user without the grant, *when* forcing a download, *then* the server returns 403 and audits it.

**In scope:**
- The three downloads on the invoice detail; the shared share-and-delete pipeline.

**Out of scope:**
- BIR JSON preview and files (gate 1); any change to the exports.

**Technical notes:**
- `GET /invoice-json/{id}`, `GET /invoice-json/{id}/sales-data`, `POST /invoice-audit/{id}`; capabilities `invoice.register.view`, `invoice.audit.download`.
- Write register: the audit POST is an export, not a `WriteOperation`; sent without an `Idempotency-Key`, never resent (`apps/mobile/docs/write-operations.md`).
- Backend: opt-in page-denial audit on the three handlers (`module document-archive`, "Invoice data download"; `module sales-invoice`, "Invoice audit history").
- Docs: `apps/mobile/docs/invoice-data-downloads.md`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-2

---

**Title:** [INV-16] Edit and post every draft the web can

**Epic:** `mobile-invoices`

**Problem / context:**
Owner decision (2026-12-14): mobile gets parity with the web, only for features the web has. INV-8 opens only cash sales invoices with catalog lines and no adjustments; the web edits every draft of the workspace (charge sales, terms, line discounts and tax codes, free-text lines, withholding, statutory benefits), posts a complete draft from its page (`canPost`), and filters the register by "Incomplete drafts" and "Submitted".

**User story:**
As a user with `invoice.post.write` permission, I want to edit and post any draft the web can from the phone so that I don't need the web to finish one.

**Acceptance criteria:**
- *Given* a draft of the current company and branch that is not historical, paper, offline or a group discount, *when* I open Edit, *then* the create editor opens with every saved fact: sale type, due date, terms, invoice type, withholding and its split, statutory benefit, each line's tax code, discount and VAT-inclusive flag, and free-text lines.
- *Given* an edited draft, *when* I save, *then* the update body carries back every loaded fact, including those the editor doesn't show (terminal, business style, buyer email, send-on-post flag, cardholder signature, line benefit exclusion), and names the statutory benefit verification and withholding split as the web does.
- *Given* a draft with a recorded SC/PWD benefit, *when* it opens, *then* buyer, lines, tax and benefit are locked and a save keeps the recorded benefit; "Reverify / Recalculate benefits" or "Review without statutory benefits" unlocks it, restoring each line's original tax and discount, and review without needs the ordinary-inputs confirmation and sends `statutoryBenefitClearConfirmed`.
- *Given* a draft's detail, *when* the web's `canPost` holds and I have `invoice.post.write`, *then* "Post invoice" is offered with a confirmation; otherwise the detail lists the missing fields with the web's words.
- *Given* a post, *when* it is sent, *then* the `operation_record` is saved first and its UUID is the `Idempotency-Key` (`invoice.post`, not replay-safe); a lost answer shows Outcome unknown and Try again resends the same key and payload.
- *Given* the register, *when* I filter by "Incomplete drafts" or "Submitted", *then* the server is asked for drafts or posted invoices and the rows are narrowed like the web (review finds fields missing; `paymentStatus` unpaid).
- *Given* a user without the grant, *when* forcing an update or post, *then* the server returns 403 and audits it.

**In scope:**
- The editor's edit mode for every eligible draft; recorded-benefit review; Post from the detail; the two register filters.

**Out of scope:**
- Group discount drafts (no group discount form on the phone); historical drafts (INV-19); offline drafts (OFF-3).

**Technical notes:**
- `salesInvoices.get`, `update`, `post`; `draftEditBlock`, `incompleteDraftFields`, `draftPostAllowed` (ports of the web's rules). INV-8's `draftEditBlockOf` is kept unchanged for its tests.
- Write register: `invoice.update`, `invoice.post` (existing rows).
- Docs: `apps/mobile/docs/invoice-draft-parity.md`, `invoice-draft-edit.md`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-8, INV-9, INV-10, INV-11

---

**Title:** [INV-17] Choose the invoice type

**Epic:** `mobile-invoices`

**Problem / context:**
Owner decision (2026-12-14): parity with the web. The web lets a user pick Sales Invoice, Service Invoice or Commercial Invoice, limited by the company's issuing scope, and shows the original's type on a historical record.

**User story:**
As a user with `invoice.draft.write` permission, I want to choose the invoice type so that the invoice prints the right title.

**Acceptance criteria:**
- *Given* the editor, *when* I open Invoice type, *then* only the types the company's issuing scope allows are offered (`goods_only`: sales and commercial; `services_only`: service; `goods_and_services`: all) with the web's help text.
- *Given* a type, *when* I pick items, *then* a service invoice offers services and fees and the others products and fees; changing the type turns lines the new type doesn't take into free-text lines with the same description and price.
- *Given* a numbered draft or a recorded benefit, *when* the editor opens, *then* the type is shown locked with the reason.
- *Given* a historical record, *when* its evidence is an original invoice, *then* the type can be picked; for a ledger extract it shows "Unconfirmed" with the web's text.
- *Given* the preview, save and post, *when* they are sent, *then* `documentType` carries the type; the server refuses a type outside the scope.

**In scope:**
- The type row and sheet in the editor and historical form; item filtering.

**Out of scope:**
- Changing the company's issuing scope (setup).

**Technical notes:**
- Scope from `/workspace-data/products-services` (`issuingScope`), read only when the sheet or item picker opens.
- Docs: `apps/mobile/docs/invoice-draft-parity.md`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-5, INV-14

---

**Title:** [INV-18] Split withholding across tax classes

**Epic:** `mobile-invoices`

**Problem / context:**
Owner decision (2026-12-14): parity with the web. On an invoice whose lines span two or more tax classes, the web lets the user say how much of the withholding tax falls on each class (`withholdingTaxAllocation`).

**User story:**
As a user with `invoice.draft.write` permission, I want to split the withholding tax across tax classes so that the 2307 figures match the buyer's.

**Acceptance criteria:**
- *Given* a VAT seller's invoice with withholding and priced lines in two or more classes, *when* the server preview returns, *then* "Withholding by tax class" shows one field per class.
- *Given* the amounts, *when* one is outside its class's sales net of VAT and discounts, or they don't add up to the withholding, *then* the web's message is shown and the invoice can't be saved or posted.
- *Given* a valid split, *when* the preview, save or post is sent, *then* `withholdingTaxAllocation` carries two-place strings; left blank nothing is sent, and on an edited draft a blank split clears the saved one.
- *Given* the amounts, *when* they are checked, *then* the sums use exact cents, never a `double` (P05).

**In scope:**
- The split fields and their validation in the editor.

**Out of scope:**
- Any change to how the server computes withholding.

**Technical notes:**
- Port of the web's `resolveInvoiceWithholdingAllocation` (`invoice_withholding.dart`).
- Docs: `apps/mobile/docs/invoice-draft-parity.md`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-10

---

**Title:** [INV-19] Edit a saved historical record

**Epic:** `mobile-invoices`

**Problem / context:**
Owner decision (2026-12-14): parity with the web. The web opens a saved historical draft in its historical form and saves changes to the same record; INV-14 only creates one.

**User story:**
As a user with `invoice.draft.write` permission, I want to correct a saved historical record so that its evidence matches the source.

**Acceptance criteria:**
- *Given* a historical draft of the current company, *when* its detail opens, *then* "Edit historical record" opens `/invoices/historical/:id/edit` with the record read fresh.
- *Given* any other record, *when* the route is forced, *then* it says why it can't be edited and sends nothing.
- *Given* the form, *when* nothing changed, *then* Save changes is disabled; after a change it sends `salesInvoices.update` with the INV-14 body plus `id`, `terminalId` and `customerId`.
- *Given* the save, *when* it is sent, *then* the `operation_record` is saved first and its UUID is the `Idempotency-Key` (`invoice.update`, not replay-safe); a lost answer shows Outcome unknown and Try again resends the same key and payload.
- *Given* a user without the grant, *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- The edit route and form; the detail action.

**Out of scope:**
- Evidence confirmation (no web feature for it in this flow); offline capture.

**Technical notes:**
- `GET`/`PATCH /sales-invoice-official-receipt/invoices/{id}`; `historicalEditBlock`, `parseHistoricalDraft`, `historicalUpdateBody`.
- Docs: `apps/mobile/docs/historical-records.md`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-14

---

**Title:** [INV-20] Edit drafts with a group discount

**Epic:** `mobile-invoices`

**Problem / context:**
Owner decision (2026-12-14): build the last web features missing on mobile. The web's sales invoice editor has a "Shared-bill statutory discount" (RMC 38-2012) for several qualified diners sharing a food bill, and edits drafts that carry one. The phone refused those drafts (INV-16, "Group discount drafts are edited on the web") and new invoices could not take one.

**User story:**
As a user with `invoice.draft.write` and `invoice.post.write` permissions, I want to create and edit an invoice with a group discount on the phone so that a shared food bill is handled as on the web.

**Acceptance criteria:**
- *Given* a draft with a group discount, *when* I open Edit draft, *then* it opens with the web's form loaded (computation, head count, each beneficiary's category, name, ID, signature and share).
- *Given* a food line (the catalog's `isFood`), *when* the editor shows, *then* the group section offers the web's fields and words; without a food line the group is cleared, as on the web.
- *Given* a save, *when* it is sent, *then* the body carries every loaded fact and the web's group fields (`groupHeadCount`, `groupDiscountMode`, `groupBeneficiaries` with complete rows only, `exclusiveShare` only for exclusive items) and the remarks in the notes, through the existing `invoice.update` write (`operation_record` first, its UUID the `Idempotency-Key`).
- *Given* an unfinished beneficiary row, a group with one verified beneficiary, or a saved group prepared for another Manila day not yet reverified, *when* saving, *then* it is refused with the web's words; "Reverify group discount for today" sends `groupDiscountReviewedForDate` and any later change asks again.
- *Given* the totals, *when* shown, *then* they are the server's preview (statutory discount digit for digit); the phone computes no share or amount (P05).

**In scope:**
- The group section in the editor (new invoices and edited drafts); opening group drafts; the save and preview fields.

**Out of scope:**
- The web's "Amount due for the qualified shares" line (a client-side figure the preview does not return); offline capture; backend or contract changes (none needed).

**Technical notes:**
- `POST /sales-invoice-official-receipt/totals-preview`, `salesInvoices.get`, `update`, `create`; `editorDraftBlock`, `GroupDiscountDraft`, `groupDiscountPayload`, `groupDiscountRemarks` (port of the contract's), `InvoiceGroupDiscountSection`. INV-16's `draftEditBlock` is kept unchanged for its tests.
- Docs: `apps/mobile/docs/invoice-draft-parity.md`, `invoice-draft-edit.md`.

**Definition of done:**
Code + tests committed · acceptance criteria pass · docs updated.

**Dependencies:**
INV-16, SET-11

---

## Epic: mobile-setup

**Title:** [SET-1] Edit the company identity and registration

**Epic:** `mobile-setup`

**Problem / context:**
M16 (part 1): legal and trade name, TIN with five-digit registered suffix, TIN issue date, registering office/RDO, COR reference, taxpayer type/size, registration date, PSIC/business category, address, contact, VAT/Non-VAT status and issuing scope. Software/provider fields are read-only.

**User story:**
As a user with `setup.company.manage` permission, I want to edit my company's identity and registration so that invoices carry correct taxpayer facts.

**Acceptance criteria:**
- *Given* the profile, *when* opened, *then* it loads saved values without creating a company or resetting a draft, and editing stays disabled until the server load completes.
- *Given* a suffix that isn't five digits or a registration date after today, *when* saving, *then* the server's validation errors show on the fields, and the entries stay.
- *Given* a save for another company (stale context), *when* sent, *then* the server denies it, and the app discards the stale response (RF-2).
- *Given* a failed save, *when* shown, *then* the entries stay, and setup completion isn't claimed.
- *Given* a user without `setup.company.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it, and the screen renders read-only.

**In scope:**
- Identity and registration sections of the company profile; saved vs unsaved indicator.
- Add `POST /setup/save-step` (company) to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3).

**Out of scope:**
- Permits, tax relief, registered taxes and logo (SET-2); onboarding step flow (WSP-3 links here).

**Technical notes:**
- `POST /setup/save-step` (company key), `GET /setup/module-records`; capability `setup.company.manage`.
- Risky flow RF-2 Workspace switch (DOMAIN-MODEL).
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `companies`, `company_onboarding_progress`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-3

---

**Title:** [SET-2] Edit permits, registered taxes and the company logo

**Epic:** `mobile-setup`

**Problem / context:**
M16 (part 2): optional electronic permit number/issue/valid-until and PTU; tax relief and basis; up to 50 repeatable registered-tax entries (type/form/start/frequency/due); company logo PNG/JPG/WebP up to 5 MB through the prepared upload. A permit or registration is never inferred from a logo or company name.

**User story:**
As a user with `setup.company.manage` permission, I want to record permits, registered taxes and the logo so that the profile is complete and printed correctly.

**Acceptance criteria:**
- *Given* permit dates, *when* saved, *then* the permit reference is required before the dates, issue must precede valid-until, and the server rejects violations.
- *Given* registered-tax entries, *when* more than 50 or an invalid entry is saved, *then* the server rejects it with field errors.
- *Given* a logo, *when* uploaded, *then* it uses `POST /setup/prepare-company-logo-upload` and the prepared upload, and files over 5 MB or of other types are refused before upload.
- *Given* a user without `setup.company.manage`, or any user in a read-only workspace (G08), *when* forcing a save or upload, *then* the server returns 403 and audits it.

**In scope:**
- Permits, tax relief, registered-tax list and logo sections.

**Out of scope:**
- Identity and registration (SET-1).

**Technical notes:**
- `POST /setup/save-step`, `POST /setup/prepare-company-logo-upload`; capability `setup.company.manage`.
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `companies`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-3] Edit the invoice setup and template

**Epic:** `mobile-setup`

**Problem / context:**
M17: current company/branch and series overview; document title, number length, branding/logo, printed seller details and VAT/Non-VAT preview; Save Template and Discard. Number counters are informational, and saving the template never issues or resets a series.

**User story:**
As a user with `setup.invoice.manage` permission, I want to adjust the invoice template so that new invoices print the right seller details.

**Acceptance criteria:**
- *Given* the screen, *when* opened, *then* editing stays disabled until the server verifies the active seller, and the company-registration default is chosen before showing the preview.
- *Given* Save Template, *when* confirmed, *then* `salesInvoices.updateTemplate` saves it, series counters are unchanged, and issued copies keep their archived bytes.
- *Given* Discard, *when* tapped, *then* the loaded settings come back.
- *Given* loading, *when* in progress, *then* the screen never shows "administrator denied".
- *Given* a user without `setup.invoice.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- Current company/branch and saved series overview (read only), links to company, tax and branch setup, and the template editor with preview (server-rendered draft PDF via `/accounting/invoice-pdf`).

**Out of scope:**
- Series editing (SET-5).

**Technical notes:**
- oRPC `salesInvoices.getTemplate` and `updateTemplate`; table `receipt_templates`; capability `setup.invoice.manage`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `receipt_templates`, `branch_document_series`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-4] Manage tax settings

**Epic:** `mobile-setup`

**Problem / context:**
M18: code, name, treatment, supported rate, effective dates, default, discount VAT rule, notes and active/archive. Non-VAT configuration must not create output VAT, and master-data changes never reprice issued invoices.

**User story:**
As a user with `setup.tax.manage` permission, I want to maintain tax configurations so that new invoices offer the correct treatments.

**Acceptance criteria:**
- *Given* a new configuration, *when* saved, *then* the server validates treatment/rate compatibility with the seller registration, real dates, valid periods and company-scoped code/default uniqueness.
- *Given* a Non-VAT seller, *when* choosing a VAT treatment, *then* the server rejects it, and the form shows the field error.
- *Given* a change, *when* saved, *then* issued invoices keep their amounts (API test on a fixture invoice).
- *Given* a user without `setup.tax.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- List, create, edit and archive screens.

**Out of scope:**
- Arbitrary tax formula editing (not allowed, guide M18).

**Technical notes:**
- Tax endpoints per FND-1 artifact; table `tax_configurations`; capability `setup.tax.manage`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `tax_configurations`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-5] Manage branches and numbering series

**Epic:** `mobile-setup`

**Problem / context:**
M19: branch directory, name/address, three-digit series code (000 = head office), TIN branch suffix, active/head-office facts, and per-document series prefix, range, next, last-issued and permit. The internal series code and registered TIN suffix are distinct. The server rejects rewinds, collisions and exhausted ranges.

**User story:**
As a user with `setup.branch.manage` permission, I want to manage branches and their invoice series so that each branch issues within its registered range.

**Acceptance criteria:**
- *Given* the directory, *when* loaded, *then* it comes from `einvoiceFunctional.branchDirectory` and `branchSeries`, with series code and TIN suffix shown as separate fields.
- *Given* an edit that would rewind, collide or exceed a range, *when* saved, *then* the server rejects it, and the form keeps the entries.
- *Given* a branch edit, *when* saved, *then* the issued counter is unchanged.
- *Given* the All branches reporting context, *when* opened, *then* it never creates an issuing branch.
- *Given* a user without `setup.branch.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- Branch list, branch form, series form.

**Out of scope:**
- Terminals (SET-6).

**Technical notes:**
- oRPC `einvoiceFunctional.branchDirectory`, `branchSeries`, `saveBranch`, `saveBranchSeries`; tables `branches`, `branch_document_series`, `document_series`; capability `setup.branch.manage`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `branches`, `branch_document_series`, `document_series`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-6] Manage terminals with a validated DTO and stable branch ID

**Epic:** `mobile-setup`

**Problem / context:**
M20, G06 and G07: `POST /workspace-data/pos-terminals` takes an untyped body and identifies the branch by name. Native clients need a published DTO with server validation and a stable branch ID added beside the name. A phone installation is never automatically a registered terminal.

**User story:**
As a user with `setup.terminal.manage` permission, I want to register and maintain terminals linked to a branch by ID so that a renamed branch can't silently move a terminal.

**Acceptance criteria:**
- *Given* the terminal adapter, *when* called, *then* it validates a published zod DTO in `packages/contracts`. Today's web bodies (branch by name) are accepted exactly as before, and an optional `branchId` is verified against the active own-company registry and maps to `pos_terminals.branch_id`.
- *Given* both `branchId` and a name that disagree, *when* sent, *then* the server returns 400, and nothing is written.
- *Given* an active production terminal with training off, *when* saved without PTU, accreditation or software version, *then* the server rejects it, and code, MIN and serial uniqueness is enforced.
- *Given* the app is reinstalled, *when* it starts, *then* it never creates a terminal or series on its own.
- *Given* a user without `setup.terminal.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- Backend DTO, validation and additive `branchId`; mobile list, view, create, edit, archive and restore-to-Draft; assigned series shown read-only and never sent.

**Out of scope:**
- Removing the name-based field (would break the web); branch editing (SET-5).

**Technical notes:**
- `GET`/`POST /workspace-data/pos-terminals`; capability `setup.terminal.manage`. The phone's hardware ID is never used as authority.
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `pos_terminals`, `branches`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-5

---

**Title:** [SET-7] Manage customers with a validated DTO

**Epic:** `mobile-setup`

**Problem / context:**
M21 and G06: customer number, type, name, TIN, email, phone, address, credit limit, AR status (Cash Only, Good Standing, Watchlist, Blocked), notes, archive/restore and the protected walk-in record. The adapter takes an untyped body today, and billing rules partly live in the web form.

**User story:**
As a user with `setup.customer.manage` permission, I want to maintain customers so that invoices use correct buyer details and credit rules.

**Acceptance criteria:**
- *Given* `POST /workspace-data/customers`, *when* called, *then* it validates a published zod DTO. The web form's rules (unique number, required non-walk-in contact/TIN/address, nonnegative credit limit) now also fail on the server, and today's web bodies are still accepted (SYNC-2 diff empty).
- *Given* the walk-in record, *when* opened, *then* its protected fields can't be edited or archived.
- *Given* an edit, *when* saved, *then* issued invoices keep their saved buyer details (API test).
- *Given* a Blocked customer cached on the phone, *when* used for a charge sale, *then* the server refuses it.
- *Given* a user without `setup.customer.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- Backend DTO and validation; mobile customer list, form, archive/restore.

**Out of scope:**
- Inline customer creation inside the invoice editor (deferred).

**Technical notes:**
- `GET`/`POST /workspace-data/customers` (`{mode,id,...draft}` adapter kept); capability `setup.customer.manage`.
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `customers`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-8] Manage products and services with a validated DTO

**Epic:** `mobile-setup`

**Problem / context:**
M22 and G06: Product/Service tabs with legacy Fee compatibility; SKU and derived barcode, billing unit, price/cost, discountable and food/restaurant flags, statutory eligibility evidence, LPG/kerosene units, and archive/restore. Tax treatment is chosen on invoice lines, not stored on the catalog.

**User story:**
As a user with `setup.catalog.manage` permission, I want to maintain products and services so that invoice lines use accurate items.

**Acceptance criteria:**
- *Given* `POST /workspace-data/products-services`, *when* called, *then* it validates a published zod DTO (nonnegative price/cost, unique SKU, Product or Service only for new records), and today's web bodies are still accepted (SYNC-2 diff empty).
- *Given* a statutory eligibility classification, *when* saved, *then* reviewed eligibility evidence is required, and nothing is inferred from the name.
- *Given* a price change, *when* saved, *then* issued invoices are unchanged (API test).
- *Given* an archived item, *when* searching in the invoice picker, *then* it doesn't appear.
- *Given* a user without `setup.catalog.manage`, or any user in a read-only workspace (G08), *when* forcing a save, *then* the server returns 403 and audits it.

**In scope:**
- Backend DTO and validation (including the quick-create mode used by INV-11); mobile tabs, form, archive/restore.

**Out of scope:**
- Inventory movement (gated, guide §8).

**Technical notes:**
- `GET`/`POST /workspace-data/products-services`; capability `setup.catalog.manage`.
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `products_services`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-9] Manage staff accounts

**Epic:** `mobile-setup`

**Problem / context:**
M23 (part 1): staff search with role/status filters and counts; create, edit and deactivate own-company users with email/display/full name, username/position, temporary password on create and Admin/Accountant role. Delete means deactivate (`isSuspended: true`), never hard deletion.

**User story:**
As a user with `setup.user.manage` permission, I want to create, edit and deactivate my company's staff so that only current people can sign in.

**Acceptance criteria:**
- *Given* a new staff user, *when* created through `users.create`, *then* they need one active assigned branch and a temporary password, and they must change it at first sign-in (ACC-2).
- *Given* "Delete", *when* confirmed, *then* the user is deactivated (`isSuspended: true`), not deleted, and their sessions end.
- *Given* the signed-in admin edits their own role or deactivates themself, *when* saved, *then* the server rejects it.
- *Given* an edit to only a display name, *when* saved, *then* that user's sessions stay active.
- *Given* a user without `setup.user.manage`, or any user in a read-only workspace (G08), *when* forcing `users.create` or `users.update`, *then* the server returns 403 and audits it.

**In scope:**
- User list with filters and counts; create, edit and deactivate.

**Out of scope:**
- Page grants and branch reassignment (SET-10); admin password reset or hard delete (not added, guide M23).

**Technical notes:**
- oRPC `users.list/get/create/update`; capability `setup.user.manage`.
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1

---

**Title:** [SET-10] Change staff page grants and branch assignment

**Epic:** `mobile-setup`

**Problem / context:**
M23 (part 2): assigned branch and a page checklist with Dashboard mandatory. Admin branch is company-wide; staff need one active assigned branch. The server rejects admin-only grants to staff and another company's branch. Real assignment changes invalidate stale authority; untouched grants are kept.

**User story:**
As a user with `setup.user.manage` permission, I want to change a staff member's pages and branch so that each person sees only their work.

**Acceptance criteria:**
- *Given* the page checklist, *when* saved, *then* Dashboard stays mandatory, untouched grants are kept, and admin-only grants to staff are rejected by the server.
- *Given* a branch from another company, *when* assigned, *then* the server rejects it.
- *Given* a staff member's branch or grants change, *when* saved, *then* their old sessions lose that authority, and an old cached grant can't authorize a later call (API test).
- *Given* a user without `setup.user.manage`, or any user in a read-only workspace (G08), *when* forcing `users.update`, *then* the server returns 403 and audits it.

**In scope:**
- Assignment and page checklist screens.

**Out of scope:**
- Account basics (SET-9); platform roles (out of scope, guide §2).

**Technical notes:**
- oRPC `users.update`; capability `setup.user.manage`.
- Read-only proof (G08): add this screen's mutations to `apps/backend/test/setup-read-only.e2e-spec.ts` (created in WSP-3) and fix, in this PR, any guard that lets a read-only session write; the web is unchanged for other users (SYNC-2 diff).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `users`, `user_page_access`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-9

---

**Title:** [SET-11] Mark a catalog item as food

**Epic:** `mobile-setup`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's Products and Services form has a "Food / restaurant meal" checkbox (`products-services-manager.tsx`, `isFood`, "Yes"/"No"); a shared-bill statutory discount is available only when the invoice includes a food item. The app always sent `isFood: "No"` and had no control.

**User story:**
As a user who manages the catalog, I want to mark an item as food so that a shared-bill statutory discount can apply to invoices that include it.

**Acceptance criteria:**
- *Given* the item form, *when* it opens, *then* a "Food / restaurant meal" switch shows the saved flag (off for a new item), with the web's help text, for every item type.
- *Given* the switch is changed, *when* the item is saved, *then* `POST /workspace-data/products-services` carries `isFood: "Yes"` or `"No"`; an archive or restore keeps the saved flag.
- *Given* a read-only workspace or no `setup.catalog.manage`, *when* the form is shown, *then* the switch is disabled.
- *Given* the database has no food column, *when* "Yes" is saved, *then* the server's 400 is shown as the refusal.

**In scope:**
- `ItemFormScreen` (`products_services_screen.dart`).

**Out of scope:**
- The statutory classification review (web only).

**Technical notes:**
- Same write as SET-8 (`catalog.save`); no new route.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-8

---

**Title:** [SET-12] Choose the VAT-exempt and zero-rated invoice layouts

**Epic:** `mobile-setup`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's template editor offers five layouts (`receipt-template-editor.tsx` `receiptTemplateTypeOptions`): VAT, Non-VAT, VAT Exempt Sales, Zero-Rated Sale and Non-VAT Mixed Sales. The app offered three, filtered by registration.

**User story:**
As a user who manages the invoice template, I want to edit every layout the web offers so that exempt and zero-rated invoices print as set up.

**Acceptance criteria:**
- *Given* Invoice Setup, *when* the Layout list opens, *then* it lists the five web layouts in the web order, whatever the registration; the default still follows the registration (VAT or Non-VAT).
- *Given* the VAT-exempt or zero-rated layout, *when* it is loaded, saved or previewed, *then* `templateType` is `vat_exempt_invoice` or `vat_zero_rated_invoice`, and the preview's example sale carries the web's sample figures (`vatExemptSales` or `vatZeroRatedSales` 1600, no output VAT).

**In scope:**
- `InvoiceFormat`, `formatsFor`, `sampleReceipt` (`invoice_template.dart`).

**Out of scope:**
- Payment receipt titles (web payment mode).

**Technical notes:**
- The Mixed Sales label stays "Non-VAT Invoice - Mixed Sales" (an existing test taps it); the web says "… Mixed Sales Transaction".
- **Status (2026-12-14): done.** Owner decision (2026-12-14): offer all five layouts to every seller, as the web does. `formatsFor` returns the five layouts; the `invoice_setup_test` assertion "A VAT seller prints one layout" was changed with the owner's approval to expect the Layout list.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-3

---

**Title:** [SET-13] Edit the loose-leaf permit printed in the invoice footer

**Epic:** `mobile-setup`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's Invoice Template page has "Invoice footer details" (`invoice-series-setup.tsx` `InvoiceFooterSettings`): the loose-leaf permit number, date issued and valid until of the company series the on-screen document title issues under, read from `/api/setup/document-series/resolve` and saved with `PATCH /api/setup/document-series`. The app had none (a branch series' ATP number is a different field).

**User story:**
As a user who manages the invoice template, I want to record the loose-leaf permit so that it prints in the invoice footer.

**Acceptance criteria:**
- *Given* the Invoice Template grant, *when* Invoice Setup opens, *then* "Invoice footer details" loads `GET /workspace-data/resolve-document-series?documentType=` for the title on screen (sales, service or commercial).
- *Given* a company series, *when* the permit is edited and saved, *then* `PATCH /workspace-data/document-series` sends `{id, looseLeafPermitNo, looseLeafPermitIssuedAt, looseLeafPermitValidUntil}` with an `Idempotency-Key`; no number changes.
- *Given* a date without a permit number, a valid-until without a date issued, or a valid-until before the date issued, *when* saved, *then* the web's message is shown on the field and nothing is sent.
- *Given* a branch series, *when* shown, *then* the web's sentence says the branch series supplies its permit, with a link to Branch & Numbering when the account may open it; *given* no series (404/409), *then* a sentence says none is configured.
- *Given* a refusal (400/404/409), *when* saved, *then* the server's message is shown and the entries are kept; a 403 shows the fixed refusal.

**In scope:**
- `_FooterSettings` in `invoice_setup_screen.dart`; `FooterFields`, `footerReferenceError`, `resolveFooterSeries`, `saveFooterSeries` (`invoice_template.dart`).

**Out of scope:**
- Creating a series when none exists (the web's `InvoiceSeriesSetup` form); series are set up in Branch & Numbering (SET-5).

**Technical notes:**
- Write register: `series.footerSave`, not replay-safe (no replay test run).
- Audit marker (standing decision): `PATCH /workspace-data/document-series` is marked `@AuditPageDenial({ module: "receipt-template", entityName: "Invoice footer" })`.
- The save's answer has no valid-until (the column is outside the Drizzle schema); the app keeps the value it sent.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-3, SET-5

---

**Title:** [SET-14] Apply the VAT or Non-VAT tax preset

**Epic:** `mobile-setup`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's Tax Configuration page offers an optional preset (`setup-preset-panel.tsx` `applyPreset`): five VAT codes or three Non-VAT zero-tax codes by the Company Profile's Business Tax Registration, previewed with each code's saved status, applied with `POST /api/v1/setup/initialize-records` `{module: "tax"}`, then verified by re-reading the saved codes.

**User story:**
As a user who manages tax settings, I want to apply the standard preset so that the common tax codes exist without typing them.

**Acceptance criteria:**
- *Given* a VAT or Non-VAT registration, *when* Tax Settings opens with write access, *then* an "Optional preset" row names the web's title and count; *given* no registration, *then* the web's note asks to choose it in Company Profile.
- *Given* a Non-VAT seller with active or default VAT codes, *when* shown, *then* the web's warning lists them.
- *Given* the preview, *when* opened, *then* every preset code shows "Will add" or "Already saved · <status>".
- *Given* Apply, *when* the server answers, *then* the codes are re-read; every preset code present closes the preview with the web's message ("<n> new tax codes saved. Verified <m> saved codes. …"); a missing code or a failed re-read offers "Retry saved records", which never applies again.
- *Given* a refusal (400/409), *when* applied, *then* the server's words are shown; a 403 shows the fixed refusal; a lost answer keeps the key for the next tap.

**In scope:**
- `_PresetPanel`, `TaxPresetScreen` (`tax_settings_screen.dart`); `vatTaxPreset`, `nonVatTaxPreset`, `taxRegimeOf`, `missingPresetCodes`, `applyPreset` (`tax_settings.dart`).

**Out of scope:**
- The chart-of-accounts preset (not on the invoicing web).

**Technical notes:**
- Write register: `tax.preset`, not replay-safe; the server only adds missing codes (`ON CONFLICT DO NOTHING`).
- Audit marker (standing decision): `POST /setup/initialize-records` is marked `@AuditPageDenial` (module `setup`, entity "Tax configuration").

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-1, SET-4

---

**Title:** [SET-15] Reactivate a deactivated user

**Epic:** `mobile-setup`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's User Management edit dialog has an "Account active" switch (`user-management/page.tsx`, `isSuspended: !form.isActive`), disabled for your own account. The app could only deactivate.

**User story:**
As a company administrator, I want to reactivate a deactivated user so that they can sign in again.

**Acceptance criteria:**
- *Given* a deactivated user who is not me, *when* their form opens with `setup.user.manage`, *then* "Reactivate user" is offered; after a confirmation `PATCH /users/{id}` sends `{isSuspended: false}` with an `Idempotency-Key`.
- *Given* my own account, a platform administrator I can't manage, or a read-only workspace, *when* the form opens, *then* no reactivation is offered.
- *Given* a refusal (for example the assigned branch is no longer active), *when* sent, *then* the mapped refusal is shown.

**In scope:**
- `StaffUserFormScreen` (`staff_user_form_screen.dart`).

**Out of scope:**
- Changing the password on reactivation.

**Technical notes:**
- Same write as SET-9 (`user.update`); `users.update` is already audited (`@AuditPageDenial`, SET-9).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-9

---

**Title:** [SET-16] Delete a tax code during onboarding

**Epic:** `mobile-setup`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): during onboarding (a company administrator whose onboarding is not finished), the web's Tax Configuration records table offers Delete on each row (`setup-module-page.tsx` `deleteOnboardingRecord`, `DELETE /api/v1/setup/records/{step}/{id}`). Outside onboarding there is no delete, only archive.

**User story:**
As an administrator setting up the company, I want to delete a tax code I added by mistake so that it does not stay archived forever.

**Acceptance criteria:**
- *Given* an administrator, `setup.tax.manage` and `GET /setup/state` saying onboarding is not finished, *when* a tax code opens, *then* "Delete tax code" is offered; after a confirmation `DELETE /setup/records/tax/{id}` is sent with an `Idempotency-Key`.
- *Given* a code used by a product, an invoice or another setup record, *when* deleted, *then* the server's 409 words are shown and the code stays.
- *Given* onboarding finished, a readiness check loading or failed, a non-administrator or a read-only workspace, *when* the form opens, *then* no Delete is offered.

**In scope:**
- `TaxFormScreen` (`tax_settings_screen.dart`), `TaxSettingsRepository.delete`.

**Out of scope:**
- Deleting a company profile; deleting outside onboarding.

**Technical notes:**
- Write register: `tax.delete`, not replay-safe.
- The route is already marked `@AuditPageDenial` (SET-4).
- Standing decision: the app confirms the delete (the web deletes on one click).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-4, WSP-3

---

**Title:** [SET-17] Download the company's taxpayer data export

**Epic:** `mobile-setup`

**Problem / context:**
Web parity: the web's Taxpayer Data Export page lets a company administrator in the All branches workspace download the company's invoice records as JSON (`POST /taxpayer-export?mode=records`) or the full export with every archived PDF (`POST /taxpayer-export`). The web checks the attachment and compares the bytes with the server's `X-Export-Sha256` before it keeps the file.

**User story:**
As a company administrator with `setup.taxpayer.export`, I want to download the company's taxpayer data from my phone so that I can hand it over without the web.

**Acceptance criteria:**
- *Given* a company administrator with write on the invoice grant in All branches, *when* they pick "Download invoice records (JSON)" or "Download with archived PDFs", *then* the app asks once, checks the attachment as the web does (JSON file name, `application/json`, not offline data, records mode for records), compares the bytes' SHA-256 with `X-Export-Sha256`, writes the file to the workspace's export folder, shares it, deletes it and shows the SHA-256.
- *Given* the same administrator in a concrete branch, *when* the screen opens, *then* it offers "Switch to All branches" (through the workspace switch confirmation) and no download.
- *Given* a mismatched checksum, a non-export answer, a 403, 409, 503 or no connection, *when* the export ends, *then* nothing is shared and a fixed message is shown (never server text).
- *Given* a workspace switch while it runs, *when* the answer arrives, *then* it is dropped (P03).
- *Given* a user without the invoice grant or from a read-only workspace, *when* forcing the route, *then* the server returns 403 and audits it (`module taxpayer-export`, "Taxpayer data export").

**In scope:**
- More → Setup → Taxpayer Data Export screen; capability `setup.taxpayer.export`.

**Out of scope:**
- The BIR officer export (`/bir-monitoring/taxpayers/:companyId/export`, gated); exports of another company.

**Technical notes:**
- An export, not a registered write: sent without an `Idempotency-Key`, never resent automatically. File names are the app's (`taxpayer-records-<Manila date>.json`, `taxpayer-export-<date>.json`).
- Backend: `@SetMetadata(AUDIT_PAGE_DENIAL, …)` on `TaxpayerExportController.download` with `taxpayer-export-audit.spec.ts`.
- Standing decision (grant mismatch): the key follows the server (`/accounting/sales-invoice` write and administrator), not the web's page grant.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SET-9, WSP-2

---

**Title:** [SET-18] Create a document series from Invoice Setup

**Epic:** `mobile-setup`

**Problem / context:**
Web parity: when the invoice type has no numbering series, the web's Invoice Setup offers "Set up … invoice numbering" inline, with the branch series form (`BranchSeriesSetup`) and the company series form (`InvoiceSeriesSetupForm`). The app only said "Set one up before printing a permit".

**User story:**
As a company administrator, I want to set up invoice numbering from Invoice Setup on my phone, as on the web.

**Acceptance criteria:**
- *Given* no company or branch series for the type on screen, *when* Invoice Setup's footer section loads, *then* both of the web's forms are shown with its words; without template write the company form is replaced by the web's administrator note.
- *Given* a branch series, *when* "Save branch series" is tapped, *then* the web's checks run and `POST /einvoice/branch-series` is sent keyed (`branchCode`, `documentType`, `startNo`, `nextNo`, `endNo`); the list is re-read.
- *Given* a company series, *when* "Save invoice numbering" is tapped, *then* the web's checks run and `POST /workspace-data/document-series` is sent keyed with `isPrimary: true` and only the references entered; a 409 or an answer without the series is verified by a fresh read, and the footer is read again.
- *Given* a refusal, lost answer or 403, *then* a fixed message is shown (the web's `footerRefusalOf` words where it has them), never server text; a lost answer is never resent automatically.
- *Given* 360x640 at 200 % text, light and dark, *then* there is no overflow.

**In scope:**
- `lib/features/setup/presentation/widgets/invoice_series_setup.dart`, Invoice Setup footer section, `test/set18_invoice_setup_series_test.dart`.

**Out of scope:**
- Server changes; editing or deleting a series (Branch & Numbering and document series screens).

**Technical notes:**
- `WriteOperation.seriesCreate` (`series.create`), not replay-safe (no harness spec).

**Definition of done:**
Code + tests committed · acceptance criteria pass · docs updated.

**Dependencies:**
SET-5, SET-13

---

## Epic: mobile-credits

**Title:** [CRD-1] Browse credit memos and refunds

**Epic:** `mobile-credits`

**Problem / context:**
M15: pending/approved/rejected/posted history and a separate linked refund history. All write actions pause while either history refreshes (P11).

**User story:**
As a user with `credit.memo.view` permission, I want to see credit memos and refunds for my workspace so that I know what is pending and what is posted.

**Acceptance criteria:**
- *Given* the Credit Memos tab, *when* loaded, *then* memos come from `invoiceCredits.listCreditMemos`, and refunds from `invoiceCredits.listRefunds`, each with status and source invoice number.
- *Given* either history is loading or failed, *when* rendered, *then* every write action on the tab is disabled with the reason.
- *Given* a posted memo, *when* opened, *then* its PDF opens from `invoiceCredits.creditMemoPdf`. Unposted memos have no PDF.
- *Given* a user without `credit.memo.view`, *when* opening the tab, *then* the server returns 403 (audited).

**In scope:**
- Credit memo list, refund list, memo detail.

**Out of scope:**
- Any write (CRD-2 to CRD-6).

**Technical notes:**
- oRPC `invoiceCredits.listCreditMemos`, `listRefunds`, `creditMemoPdf`; tables `sales_returns`, `refund_transactions`; capability `credit.memo.view`.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_returns`, `refund_transactions`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-2

---

**Title:** [CRD-2] Request a credit memo from an issued invoice line

**Epic:** `mobile-credits`

**Problem / context:**
M14 and F5: pick an eligible issued invoice and line; show remaining quantity, value and VAT; choose quantity return or price reduction; give reason, condition and an eligible restock choice. Pending and approved credits are reserved against remaining values, VAT follows the saved allocation, and CWT-only corrections are unsupported.

**User story:**
As a user with `credit.memo.request` permission, I want to request a credit memo for a returned or repriced line so that the sale is corrected through the supported workflow.

**Acceptance criteria:**
- *Given* an issued invoice, *when* a line is chosen, *then* remaining quantity, value and VAT come fresh from the server, net of pending and approved credits.
- *Given* a price reduction, *when* requested, *then* returned quantity is zero, and no restock is offered.
- *Given* the request, *when* sent, *then* an `operation_record` stores the UUID and exact payload first, and `invoiceCredits.requestCreditMemo` uses that key.
- *Given* an over-credit, an incompatible quantity/restock, a modified replay or stale history, *when* submitted, *then* the server rejects it, and no second request exists.
- *Given* a user without `credit.memo.request`, *when* forcing a request, *then* the server returns 403 (audited).

**In scope:**
- Source picker, line form, request submission.

**Out of scope:**
- Approval and posting (CRD-3, CRD-4); CWT-only memos (gated, guide §8).

**Technical notes:**
- oRPC `invoiceCredits.requestCreditMemo`; write-safety kit from INV-6; capability `credit.memo.request`. Credit memo state machine per DOMAIN-MODEL.
- Risky flow RF-3 Write safety and RF-7 Credit and refund caps (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_returns`, `sales_invoice_line`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-1, INV-6

---

**Title:** [CRD-3] Approve or reject a credit memo

**Epic:** `mobile-credits`

**Problem / context:**
M15: authorized approve or reject with a reason. Approval and posting are separate stages, and the current behaviour doesn't require a different person.

**User story:**
As a user with `credit.memo.approve` permission, I want to approve or reject pending credit memos with a reason so that only valid corrections proceed.

**Acceptance criteria:**
- *Given* a `requested` memo, *when* approved, *then* `invoiceCredits.approveCreditMemo` moves it to `approved`, and the reason is stored.
- *Given* rejection, *when* confirmed with a reason, *then* `rejectCreditMemo` moves it to `rejected`, and its reservation is released.
- *Given* the histories are refreshing, *when* either action is tapped, *then* it is disabled.
- *Given* a user without `credit.memo.approve`, *when* forcing approval, *then* the server returns 403 (audited).

**In scope:**
- Approve and reject actions with reason entry.

**Out of scope:**
- Enforcing a second approver (gated, guide §8).

**Technical notes:**
- oRPC `invoiceCredits.approveCreditMemo`, `rejectCreditMemo`; capability `credit.memo.approve`.
- Risky flow RF-7 Credit and refund caps (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_returns`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-2

---

**Title:** [CRD-4] Post a credit memo and open its PDF

**Epic:** `mobile-credits`

**Problem / context:**
M15 and F5: posting rechecks scope and caps, keeps the original invoice's identity and financial facts, and creates a separately numbered memo PDF. A repeated post must not create another journal or document.

**User story:**
As a user with `credit.memo.post` permission, I want to post an approved memo and see its PDF so that the correction is issued exactly once.

**Acceptance criteria:**
- *Given* an `approved` memo, *when* posted, *then* `invoiceCredits.postCreditMemo` returns `posted` with its number, and the memo PDF opens.
- *Given* the post response is lost, *when* the user retries, *then* the app refreshes first. A repeated post produces no second journal or document (API test).
- *Given* the original invoice, *when* viewed after posting, *then* its saved facts are unchanged (P10).
- *Given* a user without `credit.memo.post`, *when* forcing a post, *then* the server returns 403 (audited).

**In scope:**
- Post action, result screen, PDF.

**Out of scope:**
- Refunds (CRD-5, CRD-6).

**Technical notes:**
- oRPC `invoiceCredits.postCreditMemo`, `creditMemoPdf`; tables `sales_returns`, `adjustment_documents`; capability `credit.memo.post`.
- Risky flow RF-3 Write safety, RF-4 Document preparation and RF-7 Credit and refund caps (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_returns`, `adjustment_documents`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-3

---

**Title:** [CRD-5] Request a linked refund

**Epic:** `mobile-credits`

**Problem / context:**
M15 and F5: a refund requires a posted memo, is capped by the credit and the actual recorded refundable tender, excludes CWT, and doesn't reverse revenue or VAT again. A refund record never moves money through a bank or card provider.

**User story:**
As a user with `credit.refund.manage` permission, I want to request a refund linked to a posted memo so that returned tender is recorded correctly.

**Acceptance criteria:**
- *Given* a posted memo, *when* a refund is requested, *then* the maximum shown comes from the server (credit cap and refundable tender, CWT excluded).
- *Given* a rejected or unposted memo, *when* the refund action is shown, *then* it is unavailable.
- *Given* the request, *when* sent, *then* it uses an `operation_record` (UUID and payload persisted first).
- *Given* paid and unpaid source invoices (fixtures), *when* refunded, *then* outstanding and tender totals match the server's expected values.
- *Given* a user without `credit.refund.manage`, *when* forcing a request, *then* the server returns 403 (audited).

**In scope:**
- Refund request form.

**Out of scope:**
- Approval and posting (CRD-6); moving money (never).

**Technical notes:**
- oRPC `invoiceCredits.requestRefund`; table `refund_transactions`; capability `credit.refund.manage`.
- Risky flow RF-3 Write safety and RF-7 Credit and refund caps (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `refund_transactions`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-4

---

**Title:** [CRD-6] Approve, reject and post a linked refund

**Epic:** `mobile-credits`

**Problem / context:**
M15: the refund goes through request → approve or reject → post. It must not double-reverse sales or VAT.

**User story:**
As a user with `credit.refund.manage` permission, I want to approve, reject and post refunds so that the refund record is complete and correct.

**Acceptance criteria:**
- *Given* a requested refund, *when* approved and then posted, *then* `approveRefund` and `postRefund` move it to `posted`, and sales and VAT totals are not reduced again (API test).
- *Given* rejection with a reason, *when* confirmed, *then* the status is `rejected`.
- *Given* a repeated post after a lost response, *when* retried after refresh, *then* there is no second refund record.
- *Given* a user without `credit.refund.manage`, *when* forcing an action, *then* the server returns 403 (audited).

**In scope:**
- Approve, reject and post actions for refunds.

**Out of scope:**
- Payment-provider transfers (never).

**Technical notes:**
- oRPC `invoiceCredits.approveRefund`, `rejectRefund`, `postRefund`; capability `credit.refund.manage`.
- Risky flow RF-3 Write safety and RF-7 Credit and refund caps (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `refund_transactions`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-5

---

**Title:** [CRD-7] Download a posted credit memo's JSON

**Epic:** `mobile-credits`

**Problem / context:**
Owner decision (2026-12-14): parity with the web. The web's credit panel downloads a posted memo as JSON (`GET /invoice-credits/{id}/json`) beside its PDF.

**User story:**
As a user with `credit.memo.view` permission, I want to download a posted credit memo's JSON so that I can keep or pass on the adjustment record.

**Acceptance criteria:**
- *Given* a posted memo (`postingStatus == posted`, the web's rule), *when* its detail opens, *then* "Download credit memo data (JSON)" is offered; an unposted memo offers none.
- *Given* a tap, *when* the server answers JSON, *then* the exact bytes are shared as `credit-memo-<number>.json` and the file is deleted afterwards.
- *Given* 403/404, 409 or no connection, *when* the download ends, *then* a fixed message is shown and nothing is shared.
- *Given* a user without the grant, *when* forcing a download, *then* the server returns 403 and audits it.

**In scope:**
- The download on the credit memo detail.

**Out of scope:**
- Refund documents; any change to the export.

**Technical notes:**
- `GET /invoice-credits/{id}/json`; capability `credit.memo.view`.
- Backend: opt-in page-denial audit (`module invoice-credits`, "Credit memo data download").
- Reuses INV-15's download pipeline (`apps/mobile/docs/invoice-data-downloads.md`).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-4, INV-15

---

**Title:** [CRD-8] Browse the credit memo register with search

**Epic:** `mobile-credits`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's Credit Memo page has a "Credit memo register" of every memo in the branch (or company), searchable by memo, invoice or customer, with "Open invoice". The mobile tab only listed memos per invoice.

**User story:**
As a user with `credit.memo.view` permission, I want the whole credit memo register with a search so that I can find a memo without knowing its invoice.

**Acceptance criteria:**
- *Given* a branch workspace, *when* the register opens, *then* it reads `GET /invoice-credits` with that `branchId` (fresh, never cached), keeps only that branch's memos and shows each memo's number, customer, original invoice, Manila date, kind, credit and status; in All branches it shows the company's.
- *Given* a search, *when* typed, *then* rows are filtered on the phone by memo, return or invoice number or customer, ignoring case, with no new request; no match says so.
- *Given* a row, *when* tapped, *then* its original invoice's credits open.
- *Given* 403/404 or no `credit.memo.view`, *when* opened, *then* only denied is shown (the server audits the refusal, CRD-1).

**In scope:**
- `/credit-memos/register`, reached from the Credit Memos tab.

**Out of scope:**
- Any write; server-side search.

**Technical notes:**
- `invoiceCredits.listCreditMemos` without `salesInvoiceId`; already audited (CRD-1). Money P05, dates P06.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-1

---

**Title:** [CRD-9] Preview the credit memo template

**Epic:** `mobile-credits`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's Credit Memo page offers "Preview template", the company's credit memo layout as a PDF with example data (`GET /adjustment-documents/credit-memo-template.pdf`).

**User story:**
As a user with `credit.memo.view` permission, I want to see the credit memo layout so that I know what a memo will look like before I request one.

**Acceptance criteria:**
- *Given* the Credit Memos tab, *when* "View template" is tapped, *then* the server's PDF is shown unchanged with share and print, and the screen says it is example data, not a credit memo.
- *Given* an answer that is not a PDF (content type, the offline stand-in, or bytes not starting `%PDF-`), *when* it arrives, *then* failed is shown with Retry and nothing is shared.
- *Given* a user without the grant, *when* forcing the preview, *then* the server returns 403 and audits it (`module invoice-credits`, "Credit memo template").

**In scope:**
- `/credit-memos/template`; the opt-in page-denial audit on `creditMemoTemplatePreview`.

**Out of scope:**
- Editing the template (SET-3).

**Technical notes:**
- `invoiceCredits.creditMemoTemplatePreview`; reuses INV-2's `PdfPages` and `pdfPlatformProvider`; never cached.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-1

---

## Epic: mobile-delivery

**Title:** [DLV-1] Create and share a buyer link

**Epic:** `mobile-delivery`

**Problem / context:**
M13 and F7: for an eligible issued electronic invoice, create an expiring buyer link (7 days) and share it. Link creation and email are separate operations, and the app never promises permanent access.

**User story:**
As a user with `invoice.delivery.send` permission, I want to create a buyer link and share it from my phone so that the buyer can view their invoice.

**Acceptance criteria:**
- *Given* an issued electronic invoice, *when* "Create buyer link" is tapped, *then* `einvoiceFunctional.createBuyerLink` returns the link and its expiry, both shown to the user.
- *Given* the link, *when* shared, *then* it goes through the OS share sheet and is never logged, sent to analytics or included in crash reports (scrubber test).
- *Given* a draft, historical or paper record, *when* its actions are shown, *then* buyer link creation is absent.
- *Given* a user without `invoice.delivery.send`, *when* forcing creation, *then* the server returns 403 (audited).

**In scope:**
- Buyer link action, copy and share.

**Out of scope:**
- Email (DLV-2); public buyer view (DLV-4).

**Technical notes:**
- oRPC `einvoiceFunctional.createBuyerLink`; table `buyer_invoice_links`; capability `invoice.delivery.send`; P14.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `buyer_invoice_links`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-2

---

**Title:** [DLV-2] Email an invoice and show delivery history

**Epic:** `mobile-delivery`

**Problem / context:**
M13: send through the existing SMTP and show delivery attempts. Pending, failed, unknown and SMTP accepted are distinct, and SMTP accepted is not proof of inbox delivery. A mail timeout is never shown as delivered or resent automatically.

**User story:**
As a user with `invoice.delivery.send` permission, I want to email an invoice to the buyer and see what happened so that I know whether it was sent.

**Acceptance criteria:**
- *Given* an eligible issued invoice, *when* sent, *then* `einvoiceFunctional.sendToBuyer` is called once, and the history from `buyerDeliveryHistory` shows the new attempt.
- *Given* each delivery state, *when* shown, *then* it uses distinct wording, and "SMTP accepted" never reads "delivered".
- *Given* a timeout, *when* it happens, *then* the attempt shows as unknown, and the app offers "check again", not an automatic resend.
- *Given* a user without `invoice.delivery.send`, *when* forcing a send, *then* the server returns 403 (audited).

**In scope:**
- Send action, delivery history list.

**Out of scope:**
- Push notifications (not presumed).

**Technical notes:**
- oRPC `einvoiceFunctional.sendToBuyer`, `buyerDeliveryHistory`; table `invoice_delivery_events`; capability `invoice.delivery.send`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `invoice_delivery_events`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
DLV-1

---

**Title:** [DLV-3] Scan a printed invoice QR

**Epic:** `mobile-delivery`

**Problem / context:**
M13 and M28: the printed QR opens an authenticated invoice lookup that still needs the right session, company and branch. A numeric invoice ID never grants workspace access, and scanned hosts and routes are restricted.

**User story:**
As a user with `invoice.register.view` permission, I want to scan a printed invoice's QR so that I can open its record quickly.

**Acceptance criteria:**
- *Given* a QR for `/accounting/sales-invoice/scan/{id}` on the configured host, *when* scanned, *then* the app loads the invoice through the server in the current workspace and opens INV-2 detail.
- *Given* a QR for another company's invoice or an altered ID, *when* scanned, *then* the server denies it, and the app discloses nothing about the invoice.
- *Given* a QR for an unsupported host or a buyer link, *when* scanned, *then* staff details never open; a buyer link opens the public view (DLV-4).
- *Given* camera permission is denied, *when* scanning, *then* manual invoice number search remains available.
- *Given* a user without `invoice.register.view`, *when* a valid staff QR is scanned, *then* the server returns 403 and audits it, and the app shows the denied state.

**In scope:**
- QR scanner screen; scan routing via the DLV-4 allowlist.

**Out of scope:**
- Generating QR copies (server).

**Technical notes:**
- Camera package added (e.g. `mobile_scanner`); capability `invoice.register.view`.
- Risky flow RF-6 Link and QR authorization (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_invoice`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
DLV-4

---

**Title:** [DLV-4] Open verified app links for buyer and scan destinations

**Epic:** `mobile-delivery`

**Problem / context:**
M28 and P14: configure verified app links only for approved hosts and route forms, `/buyer-invoice/[token]` and `/accounting/sales-invoice/scan/[id]`. Public buyer links show only the bound invoice until expiry. Deep links pause for sign-in and reauthorize afterwards.

**User story:**
As a public buyer-link holder, I want the link to open my invoice in the app or browser so that I can view and download it without an account.

**Acceptance criteria:**
- *Given* Android App Links (`assetlinks.json`) and iOS Universal Links (`apple-app-site-association`) for the configured web host, *when* a buyer link is tapped, *then* the app opens the public buyer view via `einvoiceFunctional.publicInvoice` and `publicInvoicePdf`, with no workspace and no staff actions.
- *Given* an expired or foreign token, *when* opened, *then* the app shows the expired state and reveals no invoice data.
- *Given* a link to any other host or route, *when* received, *then* the app ignores it, and doesn't navigate to an external URL.
- *Given* a scan-destination link while signed out, *when* opened, *then* the app asks for sign-in and then checks access again before showing anything (DLV-3).

**In scope:**
- Add `/buyer-invoice/*` and `/accounting/sales-invoice/scan/*` to the ACC-3 allowlist and `.well-known` files; public buyer view screen.

**Out of scope:**
- QR camera scanning (DLV-3).

**Technical notes:**
- Extends the ACC-3 app-link foundation (ACC-3 owns the files). Risky flow RF-6 Link and QR authorization.
- The buyer view is public: no capability key; the token is the only authority, per guide §2.
- Buyer tokens are never logged or cached across accounts.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `buyer_invoice_links`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
DLV-1, ACC-3

---

**Title:** [DLV-5] Show buyer access and show the active buyer link again

**Epic:** `mobile-delivery`

**Problem / context:**
Parity round 2 (owner decision, 2026-12-14): the web's delivery history shows when the buyer opened the invoice ("Link accessed", "QR accessed", "Email link accessed"), and "Create buyer link" first shows the invoice's active link again (`getBuyerShare`) before making a new one. The app refused such histories as malformed and always made a new link.

**User story:**
As a user with `invoice.delivery.send` permission, I want to see when the buyer opened the invoice and to get the same active link again so that I don't hand out several links.

**Acceptance criteria:**
- *Given* a history with `accessed` events, *when* it loads, *then* "Buyer access" lists them with the web's words, the format and the Manila time (10, then "Show all"); email attempts are unchanged.
- *Given* an active, revealable QR share, *when* "Create buyer link" is tapped, *then* `GET /einvoice/buyer-shares/{invoiceId}/{shareId}` is shown with its own expiry and no new link is made.
- *Given* no active share (expired, not revealable, or the server answers null), *when* tapped, *then* one new link is made as in DLV-1.
- *Given* a refused reveal, *when* tapped, *then* denied is shown, no link is made and nothing holds the token; a forced reveal without the grant is 403 and audited ("Buyer invoice share").

**In scope:**
- Access events in the delivery history; reuse before create; the audit marker on `getBuyerShare`.

**Out of scope:**
- Revealing link-channel shares (the web reuses QR shares only); revoking links.

**Technical notes:**
- `buyerDeliveryHistory` `created`/`accessed` events; `einvoiceFunctional.getBuyerShare`. P14: the link stays in memory only, never cached or logged.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
DLV-1, DLV-2

---

## Epic: mobile-offline

**Title:** [OFF-1] Prepare the device for offline capture

**Epic:** `mobile-offline`

**Problem / context:**
M24 and F6: preparation is required online for one user, company and concrete branch. The lease ends after 24 hours or at session expiry, whichever is earlier. Only explicitly prepared, supported draft work may run offline (P12).

**User story:**
As a user with `invoice.draft.write` permission, I want to prepare my phone for offline capture while online so that I can keep drafting invoices during an outage.

**Acceptance criteria:**
- *Given* a concrete branch online, *when* "Prepare for offline" is tapped, *then* `GET /offline/context` is stored as a `prepared_snapshot` with revision and lease expiry, and the screen shows the user, company, branch and expiry.
- *Given* All branches or a read-only workspace, *when* preparing, *then* it is refused with the reason.
- *Given* the lease expires or the session ends, *when* checked, *then* offline capture is disabled until prepared again online.
- *Given* a user without `invoice.draft.write`, *when* preparing, *then* the server returns 403 (audited).

**In scope:**
- Preparation screen and status; `prepared_snapshot` table (drift migration).

**Out of scope:**
- Capture (OFF-2); sync (OFF-3).

**Technical notes:**
- Endpoint `GET /offline/context`; capability `invoice.draft.write`. Offline draft state machine per DOMAIN-MODEL.
- Risky flow RF-5 Offline draft (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `prepared_snapshot`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-2, INV-6

---

**Title:** [OFF-2] Capture an offline draft

**Epic:** `mobile-offline`

**Problem / context:**
M24 and F6: capture a local draft, persist its operation UUID and `OFF-YYYYMMDD-HHmmssSSS-<operation UUID>` reference, and show "Draft, not issued". The limits are 128 KiB per payload and 200 unsynced rows, and device time is provenance only.

**User story:**
As a user with `invoice.draft.write` permission, I want to capture invoice drafts in airplane mode so that sales aren't lost during an outage.

**Acceptance criteria:**
- *Given* a valid prepared lease, *when* a draft is saved offline, *then* an `offline_draft` row with UUID, OFF reference, payload hash and capture time is written to the encrypted database before the screen confirms.
- *Given* airplane mode and an app restart, *when* reopened, *then* the draft is still there with the same OFF reference.
- *Given* 200 unsynced rows or a payload over 128 KiB, *when* saving, *then* the app refuses with the reason.
- *Given* any offline draft, *when* displayed, *then* it reads "Draft – not issued" and never shows an official number.
- *Given* a user without `invoice.draft.write`, or a lease that belongs to another user or context, *when* capture is attempted, *then* the app refuses locally, and the server rejects the operation at sync with 403 (audited).

**In scope:**
- Offline editor mode using the prepared snapshot; `offline_draft` table (drift migration).

**Out of scope:**
- Payments or collections offline (never, P12).

**Technical notes:**
- Local tables per DOMAIN-MODEL; capability `invoice.draft.write`.
- Risky flow RF-5 Offline draft (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `offline_draft`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-1

---

**Title:** [OFF-3] Sync queued drafts and review outcomes

**Epic:** `mobile-offline`

**Problem / context:**
F6 and M24: on reconnect, authenticate the original user and sync the exact original operation. The server acknowledgement maps the draft to a record or serial, then it is reviewed and posted online. Timeouts stay unconfirmed, and old unverifiable entries are never rewritten.

**User story:**
As a user with `invoice.draft.write` permission, I want my offline drafts to sync once I'm back online so that each becomes exactly one server draft I can review and post.

**Acceptance criteria:**
- *Given* connectivity and the same user, company and branch, *when* sync runs (manual or on open), *then* each draft is sent via `POST /offline/sync` with its original UUID and payload, deterministically in capture order.
- *Given* the same operation replayed after a lost acknowledgement, *when* synced, *then* at most one server record exists (API test).
- *Given* a different signed-in user or company, *when* sync is attempted, *then* drafts of other contexts are not sent.
- *Given* an accepted sync, *when* shown, *then* the draft displays its server record and serial mapping, still as a draft, and links to INV-8 for review and post.
- *Given* failed or unconfirmed outcomes, *when* shown, *then* each has its own state. Editing a failed draft creates a new operation, and the old one stays recorded.
- *Given* a user whose `invoice.draft.write` was removed while offline, *when* sync runs, *then* the server returns 403 (audited), and the drafts stay `failed` and visible for review.

**In scope:**
- Sync service (foreground only), outcome list, review links.

**Out of scope:**
- OS background sync (not promised).

**Technical notes:**
- Endpoint `POST /offline/sync`; risky flow per the offline draft state machine; capability `invoice.draft.write`.
- Risky flow RF-5 Offline draft (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `offline_draft`, `sales_invoice`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-2

---

**Title:** [OFF-4] Handle unsynced drafts at sign-out and user change

**Epic:** `mobile-offline`

**Problem / context:**
M03, M24, G05 and PRD D3: phones may be shared. Unsynced drafts stay encrypted and bound to their user, company and branch, visible only to that user after they sign in again. Discarding requires an explicit warning with the count.

**User story:**
As a user with `invoice.draft.write` permission, I want to be warned about unsynced drafts when I sign out so that I never lose work or expose it to the next person.

**Acceptance criteria:**
- *Given* unsynced drafts, *when* signing out, *then* the app shows the count and offers "Keep for me" (default) or "Discard", which needs a second confirmation.
- *Given* "Keep for me", *when* user B signs in, *then* B can't see or sync A's drafts (automated test).
- *Given* user A signs back in, *when* the app opens, *then* A's drafts reappear and can sync after preparation checks.
- *Given* an interrupted sign-out, *when* reopened, *then* the app never reports that unsynced work reached the server.
- *Given* user B, who lacks `invoice.draft.write` in A's company, *when* B forces a sync of A's draft IDs, *then* the server returns 403 (audited), and nothing is created.

**In scope:**
- Sign-out dialog; per-user draft visibility filter.

**Out of scope:**
- Exporting drafts off the phone (not supported).

**Technical notes:**
- Extends WSP-2 purge; capability `invoice.draft.write`.
- Risky flow RF-5 Offline draft (DOMAIN-MODEL).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `offline_draft`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-3

---

**Title:** [OFF-5] View manual invoice history

**Epic:** `mobile-offline`

**Problem / context:**
M25: a read-only legacy/manual paper history with a period filter, refresh/read/empty/error states and print. It links to the Downtime Report form and never adds issue or post actions.

**User story:**
As a user with `downtime.manual.view` permission, I want to review manual invoices recorded during downtime so that I can check paper records from my phone.

**Acceptance criteria:**
- *Given* a period, *when* loaded, *then* records show with their paper-register identity distinct from legacy rows.
- *Given* any record, *when* opened, *then* no issue, post, credit or buyer-link action exists.
- *Given* the source-record PDF copy, *when* opened, *then* it is labelled as a copy, not an original scan, and is available only in the All branches review context. A concrete branch scope is rejected by the server (M25).
- *Given* a user without `downtime.manual.view`, *when* opening, *then* the server returns 403 (audited).

**In scope:**
- History list, detail, print.

**Out of scope:**
- Recording paper (OFF-8).

**Technical notes:**
- Functional manual-invoice reads per FND-1; table `looseleaf_source_documents`; capability `downtime.manual.view`.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `looseleaf_source_documents`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-4

---

**Title:** [OFF-6] View offline numbers and reconciliation with branch scope

**Epic:** `mobile-offline`

**Problem / context:**
M26 and G04: retained block and issued-number facts, provisional-to-server mapping and status/review. The reconciliation and notice reads filter by company only, so this ticket adds server branch predicates before assigned-branch staff see them. New reservations stay gated.

**User story:**
As a user with `downtime.reconciliation.view` permission, I want to see how offline references mapped to server serials in my scope so that I can confirm downtime work reconciled correctly.

**Acceptance criteria:**
- *Given* assigned-branch staff, *when* calling the reconciliation or notice reads, *then* the server returns only their branch's rows (or 403 if product decides the screens are company-wide only, recorded in the PR). Administrators see the same results as today.
- *Given* the screens, *when* loaded, *then* block history and mappings show with original serials unchanged and no reserve, finalize or renumber action.
- *Given* a hidden route to reservation, *when* attempted, *then* the server keeps it gated, and the app has no such route (REL-1).
- *Given* a user without `downtime.numbers.view` or `downtime.reconciliation.view`, *when* opening, *then* the server returns 403 and audits it.

**In scope:**
- Backend branch predicates for the reconciliation and notice reads, with tests; mobile read-only lists.

**Out of scope:**
- Reservations (gated, guide §8); the downtime report (OFF-7).

**Technical notes:**
- `offline-serial.service.ts`, reconciliation service, `company-branch-scope.ts`; capabilities `downtime.numbers.view`, `downtime.reconciliation.view`.
- Web: administrators unchanged (SYNC-2 diff); any change for staff on the web is listed in the PR for product sign-off.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `offline_number_blocks`, `offline_number_usage`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-4

---

**Title:** [OFF-7] View and export the downtime report with branch scope

**Epic:** `mobile-offline`

**Problem / context:**
M27 and G04: date and device-user filters, retained paper/offline/legacy evidence and totals, and CSV/PDF export. Report and export loading is company-scoped, so this ticket adds the server branch predicate. The same filter must give consistent preview and export, without invented timestamps.

**User story:**
As a user with `downtime.report.view` permission, I want to view and export what was issued during downtime in my scope so that I can reconcile paper with electronic records.

**Acceptance criteria:**
- *Given* assigned-branch staff, *when* calling the report or export, *then* the server returns only their branch's rows; administrators see today's results.
- *Given* filters, *when* loaded, *then* totals and rows come from the server, and date-only evidence stays date-only.
- *Given* a paper record and its linked source copy, *when* totalled, *then* sales aren't counted twice, and export uses the same filters.
- *Given* a user without `downtime.report.view`, *when* opening, *then* the server returns 403 and audits it.

**In scope:**
- Backend branch predicate for the report and export reads, with tests; mobile report screen, export and share.

**Out of scope:**
- Recording paper evidence (OFF-8).

**Technical notes:**
- Report operations per FND-1; capability `downtime.report.view`.
- Web: administrators unchanged (SYNC-2 diff); staff changes listed for product sign-off.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `looseleaf_source_documents`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
FND-4

---

**Title:** [OFF-8] Record a paper original in the downtime register

**Epic:** `mobile-offline`

**Problem / context:**
M27 and F7: authorized writers record the original booklet serial and date, optional customer/device/details, and VATable/VAT/exempt/zero-rated/total amounts, keeping date precision. This creates no electronic serial, revenue/VAT journal, payment, inventory movement or buyer token. Identical retries return the kept record, and changed facts conflict.

**User story:**
As a user with `downtime.paper.record` permission, I want to record a paper invoice issued during downtime so that the report has the evidence without creating a second sale.

**Acceptance criteria:**
- *Given* the form, *when* saved, *then* the server records report-only evidence, and no sale, VAT, payment or buyer token is created (API test).
- *Given* an unknown original time, *when* saving, *then* the app never fills in "now" and keeps date-only precision.
- *Given* an identical retry, *when* sent, *then* the same record returns. Changed facts return a conflict, and an existing legacy serial blocks duplicates.
- *Given* a user without `downtime.paper.record`, *when* saving, *then* the server returns 403 (audited).

**In scope:**
- Paper register form.

**Out of scope:**
- Electronic replacement of paper originals (gated, guide §8).

**Technical notes:**
- Paper-register operation per FND-1; table `looseleaf_source_documents`; capability `downtime.paper.record`.
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `looseleaf_source_documents`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-7

---

**Title:** [OFF-9] Remove an unsynced offline draft from the phone

**Epic:** `mobile-offline`

**Problem / context:**
Web parity: the web's offline queue offers "Remove local draft" on every row not yet synced, after a confirmation, and refuses while a sync runs. The phone kept every draft until sign-out.

**User story:**
As a user with offline drafts, I want to remove one I no longer need so that it is never sent.

**Acceptance criteria:**
- *Given* a draft that is not synced and not being synced, *when* "Remove local draft" is confirmed, *then* the row is deleted from this phone's encrypted database and nothing is sent to the server.
- *Given* the confirmation, *when* Cancel is chosen, *then* the draft stays.
- *Given* a sync running, *when* the queue is shown, *then* the button is disabled; a synced draft has no button.
- *Given* another user's, company's or branch's draft, *when* removal is asked for its ID, *then* nothing is removed (P03).

**In scope:**
- The Offline Queue row action and `OfflineDraftStore.remove`.

**Out of scope:**
- Server drafts (a synced draft is reviewed on the invoice); the sign-out discard (OFF-4).

**Technical notes:**
- No write operation: a local delete only.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-3

---

**Title:** [OFF-10] Copy the authenticated link to a paper record's copy

**Epic:** `mobile-offline`

**Problem / context:**
Web parity: the web's downtime report offers "Copy authenticated link" to a paper record's source-record copy (`/api/v1/einvoice/downtime-paper-invoices/<id>/copy`); the recipient must sign in and have access to the record.

**User story:**
As a user who can see a paper record's copy, I want to copy its authenticated web link so that a colleague with access can open it.

**Acceptance criteria:**
- *Given* the source-record copy shown (All branches), *when* "Copy authenticated link" is tapped, *then* `https://<first APP_LINK_HOSTS host>/api/v1/einvoice/downtime-paper-invoices/<id>/copy` goes to the clipboard and the web's words are shown, never the link.
- *Given* no `APP_LINK_HOSTS`, *when* the copy is shown, *then* the action is hidden.
- *Given* the link, *then* it is never logged, cached or sent to analytics (P14); it grants nothing.

**In scope:**
- The action on the paper copy screen.

**Out of scope:**
- Opening the link inside the app; buyer links (DLV-1).

**Technical notes:**
- Built like the legal page links (`legal_links.dart`): the first app link host.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-5

---

## Epic: mobile-release

**Title:** [REL-1] Prove gated features stay unavailable

**Epic:** `mobile-release`

**Problem / context:**
Guide §8 and P15: BIR submission/JSON export, CWT-only memos, new offline reservations, electronic replacement of paper, commercial automation, and an assumed second approver or warehouse move must stay unavailable, even where a contract method exists.

**User story:**
As a security reviewer, I want automated proof that the app exposes none of the gated features so that a legacy method name can't become a live button.

**Acceptance criteria:**
- *Given* the app's route table, *when* scanned in a test, *then* no route or action calls a gated operation (list kept in `apps/mobile/test/gated_operations.dart`).
- *Given* a network capture of a full regression run, *when* inspected, *then* there are zero calls to BIR submission endpoints.
- *Given* each gated item, *when* documented, *then* `apps/mobile/docs/gated-features.md` lists it with its acceptance criteria for a future release.

**In scope:**
- Gate tests and documentation.

**Out of scope:**
- Building any gated feature.

**Technical notes:**
- Guide §8; P15. No capability key: this checks the whole app.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
CRD-6, OFF-8

---

**Title:** [REL-2] Make every screen accessible and small-screen safe

**Epic:** `mobile-release`

**Problem / context:**
Guide §9 stage F and §10 "Native safety": accessible labels, focus and text scaling, small-screen forms, keyboard handling, and camera/share/print fallbacks.

**User story:**
As a user who relies on a screen reader or large text, I want every screen to be usable so that I can issue and review invoices like everyone else.

**Acceptance criteria:**
- *Given* TalkBack and VoiceOver, *when* every screen is navigated, *then* every control has a label, and the focus order follows the visual order.
- *Given* text scale 200% on a 360×640 screen, *when* forms render, *then* nothing is clipped, and every action stays reachable.
- *Given* denied camera or file permissions, *when* features need them, *then* a manual alternative works.
- *Given* the official invoice PDF, *when* shown, *then* it is never redesigned as a phone receipt; only native cards adapt (guide §6).

**In scope:**
- Fixes across screens; accessibility checklist in `apps/mobile/docs/acceptance.md`.

**Out of scope:**
- New features.

**Technical notes:**
- Flutter semantics, golden tests at large text scale. No capability key: this covers every screen.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-8, CRD-6, DLV-3

---

**Title:** [REL-3] Rehearse upgrade, reinstall and device migration

**Epic:** `mobile-release`

**Problem / context:**
Guide §11: before release, perform a device migration and logout rehearsal. Offline data must survive app upgrades, and reinstalling must not create terminals or series (M20).

**User story:**
As an operator, I want proof that upgrades, reinstalls and moving to a new phone keep data safe so that a release can't lose or leak drafts.

**Acceptance criteria:**
- *Given* drafts captured on version N, *when* the app upgrades to N+1, *then* drift migrations run, and drafts and caches stay intact and encrypted.
- *Given* an uninstall and reinstall, *when* the app starts, *then* no prior user data is readable, and no terminal or series is created.
- *Given* a new phone, *when* the user signs in, *then* their server data appears, and unsynced drafts from the old phone are not expected (documented).

**In scope:**
- Upgrade test fixtures; rehearsal record in `apps/mobile/docs/acceptance.md`.

**Out of scope:**
- Cloud backup of drafts (not supported, PRD D6).

**Technical notes:**
- drift migration tests; OS backup exclusion from WSP-2. No capability key.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `cache_entry`, `offline_draft`, `operation_record`, `prepared_snapshot`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
OFF-4

---

**Title:** [REL-4] Run the access, session, workspace and native-safety matrix rows

**Epic:** `mobile-release`

**Problem / context:**
Guide §10: run the Access, Session, Workspace and Native safety rows on Android and iOS against the sandbox with synthetic accounts.

**User story:**
As a QA engineer, I want the access and safety rows run with evidence so that tenant isolation and session handling are proven before release.

**Acceptance criteria:**
- *Given* the Access rows (business admin, firm admin, staff, read-only, revoked assignment, foreign IDs, deep link without grant, stale permission refresh), *when* run, *then* each has a result and evidence link in `apps/mobile/docs/acceptance.md`.
- *Given* the Session rows (bad password, locked/suspended, 2FA, required change, reset expiry, timeout, background/resume, logout with drafts and a second user), *when* run, *then* each has a result and evidence.
- *Given* the Workspace and Native safety rows, *when* run, *then* each has a result and evidence, including log/token redaction and denied permissions.
- *Given* any failing row, *when* found, *then* a bug ticket is linked, and the row stays failed until fixed.

**In scope:**
- Execution and evidence for these four row groups.

**Out of scope:**
- Financial, document, offline, downtime and report rows, and sign-off (REL-5).

**Technical notes:**
- Synthetic data only. No capability key: QA activity.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
REL-1, REL-2, REL-3

---

**Title:** [REL-5] Run the financial and offline matrix rows and collect sign-off

**Epic:** `mobile-release`

**Problem / context:**
Guide §10 and §11: run the Invoices, Documents, Credits/refunds, Offline, Downtime/gates and Reports rows, then collect named sign-off from product, backend, security and accounting/policy owners. Collections rows are skipped while COL is gated.

**User story:**
As a product owner, I want the remaining matrix rows run and owners' sign-off recorded so that the release decision rests on proof.

**Acceptance criteria:**
- *Given* those row groups, *when* run on both platforms, *then* each row has a result and evidence in `apps/mobile/docs/acceptance.md`.
- *Given* mobile and backend versions, *when* recorded, *then* the sign-off names them, with original-document parity, duplicate/retry evidence and isolation results from REL-4.
- *Given* statutory programme mappings, *when* reviewed, *then* the policy owner reverifies them before sign-off (guide §6).
- *Given* any failing row, *when* found, *then* the release is blocked until it is fixed or explicitly waived by its owner in writing.

**In scope:**
- Execution, evidence and the sign-off record.

**Out of scope:**
- Collections rows (COL backlog).

**Technical notes:**
- Real PostgreSQL concurrency and storage recovery are evidenced separately (guide §10). No capability key.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
REL-4

---

**Title:** [REL-6] Submit to the App Store and Google Play

**Epic:** `mobile-release`

**Problem / context:**
PRD D2: public store distribution with registration requires an in-app deletion path (ACC-5), privacy disclosures matching what the app collects (Sentry and PostHog only when enabled), and review accounts.

**User story:**
As a product owner, I want the app submitted to both stores with accurate privacy information so that customers can install it.

**Acceptance criteria:**
- *Given* the store listings, *when* prepared, *then* the privacy labels match the iOS privacy manifest (MOB-3) and the enabled telemetry, and the account deletion path is described.
- *Given* review, *when* the stores test, *then* synthetic review accounts work in a sandbox-like production tenant with no real customer data.
- *Given* the release build, *when* checked, *then* `scripts/check-apk-assets.sh` passes, and no secrets or `.env` files are bundled.

**In scope:**
- Store metadata, screenshots, review notes, submission.

**Out of scope:**
- Marketing pricing or subscriptions (gated, guide §8).

**Technical notes:**
- Bundle and application ID `com.quanby.einvoicing`. No capability key.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
REL-5, ACC-5

---

## Epic: mobile-support

**Title:** [SUP-1] Open and follow support tickets

**Epic:** `mobile-support`

**Problem / context:**
Web parity: the web's Support page (`/accounting/support-tickets`, open to every company user) lists the account's tickets (a company administrator sees the company's), opens a ticket when the server says `canSubmit`, lets a company administrator acknowledge another user's ticket and resolve open ones (`canResolve`), and shows the support contacts.

**User story:**
As a company user, I want to ask for help and follow my tickets from my phone.

**Acceptance criteria:**
- *Given* the screen, *when* it opens, *then* `GET /support-tickets` is read fresh (never cached), paged with `beforeId`, and the contacts are shown read-only.
- *Given* `canSubmit`, *when* a subject (at most 160) and description (at most 4000) are sent, *then* the `operation_record` is saved first and its UUID is the `Idempotency-Key`; without `canSubmit` there is no form.
- *Given* `canResolve`, *then* Acknowledge shows only on another user's open, unacknowledged ticket, and Resolve on every open ticket, each as a registered write.
- *Given* a lost answer, *then* the outcome is unknown (never "not sent"), writes stay locked, the list is re-read and only Try again resends the same UUID and payload.
- *Given* a 400, 403 or 404, *then* a fixed message is shown, never server text.

**In scope:**
- More → Support.

**Out of scope:**
- Editing support contacts (platform administration).

**Technical notes:**
- Writes `support.open`, `support.acknowledge`, `support.resolve`: not replay-safe (no harness spec).
- No page-denial marker: the support routes have no page requirement, so the guard has no page refusal to audit.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
WSP-3

---

**Title:** [SUP-2] Read and acknowledge service notices

**Epic:** `mobile-support`

**Problem / context:**
Web parity: the web's Service Notices page lists the company's notices (outage, suspension, transition), paged, and lets a user acknowledge an active one once.

**User story:**
As a company user, I want to see service notices and acknowledge them from my phone.

**Acceptance criteria:**
- *Given* the screen, *when* it opens, *then* `GET /service-notices` is read fresh, paged, each with its kind label, "Withdrawn" when inactive, and its acknowledgment.
- *Given* an active notice not yet acknowledged, *when* Acknowledge is tapped, *then* `POST /service-notices/<id>/acknowledge` is sent as a registered write and "Acknowledgment recorded." is shown.
- *Given* a lost answer, *then* it stays unknown until the re-read shows it or Try again resends the same UUID.

**In scope:**
- More → Service Notices, with a link to Support.

**Out of scope:**
- Publishing and withdrawing notices (platform administration).

**Technical notes:**
- Write `notice.acknowledge`: not replay-safe here (the server keeps one receipt, but no harness spec proves the key).

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
SUP-1

---

## Epic: mobile-public

**Title:** [PUB-1] Show the web's public information pages

**Epic:** `mobile-public`

**Problem / context:**
Parity round 3 (owner decision, 2026-12-14): the web's public site (`apps/web/app/(site)/(public)/(marketing)/(public-pages)/`) shows How it works, Pricing, Requirements (the home page's documents checklist), FAQ, Contact, Track a ticket, About and the Help Center with its articles and search. The app showed none of them, signed out or in. Owner rule: port only what the web implements, with the web's words.

**User story:**
As a person deciding whether to apply, or a signed-in user, I want the same help pages the web shows so that I can read them in the app.

**Acceptance criteria:**
- *Given* the sign-in screen or More → About, *when* "Help and information" is tapped, *then* a hub lists Ask Assistant, How it works, Pricing, Requirements, FAQ, Help Center, Contact, Track a ticket, Articles and About.
- *Given* any session state (signed out, before the session check, no workspace, a required password change, an applicant or reviewer), *when* a `/info/...` page is opened, *then* `appRedirect` leaves it there, like the public buyer view.
- *Given* the web's content modules (`marketing-information-content.ts`, `lib/marketing-knowledge.ts`), *when* the app is built, *then* its pages show the same text, generated by `apps/mobile/tool/marketing_content.mjs`; a web change that is not regenerated fails `test/public_info_test.dart` (source hash), and the words written in the web components are checked against those files.
- *Given* the Help Center, *when* a search is run, *then* the results are the web's `searchMarketingArticles` (every term, audience filter, Partners and Businesses empty), and an unknown article is the web's "Page not found".
- *Given* Contact or Track a ticket, *when* the live form or tracking is opened, *then* `https://invoices.ph/contact` or `/track` opens outside the app through `linkOpenerProvider` (the web's hand-off off its own host); the app takes and sends no details. `support@invoices.ph` opens as `mailto:`.
- *Given* no browser, *when* a link is tapped, *then* one fixed sentence says so without the address (P14).
- *Given* 360x640 at 200 % text, light and dark, *when* any page is shown, *then* there is no overflow, every target is 48 dp and labelled (REL-2).

**In scope:**
- `lib/features/public_info/` (generated content, copy, screens, routes), the sign-in link, the More → About row, `tool/marketing_content.mjs`, `test/public_info_test.dart`, `apps/mobile/docs/public-info.md`, the accessibility sweep.

**Out of scope:**
- The web home page's hero and marketing sections other than the checklist; Privacy Policy and Terms of Use (ACC-10 opens the web's); the web's contact and track form fields (they send nothing; the app opens the live pages instead); any server call.

**Technical notes:**
- Standing decision: a link inside a sentence is also a 48 dp button under it (REL-2), and the web's upper-case kicker "BIR E-INVOICING" is sentence case (UIUX-P5).
- No REL-1 word clash: the web copy has none of the gated phrases.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
ACC-10

---

**Title:** [PUB-2] Ask Assistant from the help content

**Epic:** `mobile-public`

**Problem / context:**
Parity round 3: the web's "Ask Assistant" chat (`marketing-assistant.tsx`) answers on the page from the Help Center content with keyword rules, in Auto, English or Filipino, and hands off to the live support form. The app had no assistant.

**User story:**
As a person with a question, I want to ask the assistant so that I am pointed to the right help page or to an agent.

**Acceptance criteria:**
- *Given* a question, *when* sent, *then* the reply is the web's `answerQuestion`: a ticket question → Track a ticket, then a price question → Pricing, then the first keyword topic → its article, else → the Help Center, with the web's English and Filipino words; Auto answers in Filipino only on the web's Filipino words.
- *Given* a reply, *when* its link is tapped, *then* the app's page for it opens.
- *Given* the assistant, *when* used, *then* nothing is sent to a server, stored or logged; New chat clears the conversation, and leaving the screen ends it.
- *Given* "Talk to an agent", *when* "Connect me" is tapped, *then* the live support form opens outside the app; Cancel returns to the chat; the conversation can be shown or hidden.
- *Given* the screen, *when* shown, *then* the web's notices ("not legal, tax or financial advice" and the privacy notice link) are shown.

**In scope:**
- `lib/features/public_info/data/assistant.dart`, `presentation/assistant_screen.dart`, tests in `test/public_info_test.dart`.

**Out of scope:**
- An AI or server-side answer; the web's handoff form fields (the web sends nothing from them).

**Technical notes:**
- The keyword patterns and replies are checked against the web source, in order.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
PUB-1

---

## Epic: mobile-collections

**Title:** [COL-1] Record a collection on a charge invoice

**Epic:** `mobile-collections`

**Problem / context:**
G03, M12 and F4: payment contracts and internal settlement exist, but `PaymentsModule` mounts no controller. **Gated (PRD D1): start only after product approves standalone collection scope (tenders, withholding, partial payments, receipts), recorded in `docs/collections-scope.md`.** This slice mounts `payments.create` and builds the mobile collection screen.

**User story:**
As a user with `collection.payment.record` permission, I want to record a payment against a charge invoice so that its balance and receipt are correct.

**Acceptance criteria:**
- *Given* approved scope, *when* the API ships, *then* `payments.create` is mounted with workspace and branch guards and the `Idempotency-Key` header, and the capability `collection.payment.record` is added to DOMAIN-MODEL in this PR.
- *Given* a charge invoice, *when* collecting, *then* the outstanding amount and history are loaded fresh, and cash received, change, applied amount and withholding are separate fields.
- *Given* a replayed create with the same key, *when* sent, *then* no second payment is recorded (API test), and uncertainty is reconciled before another collection is allowed.
- *Given* offline mode, *when* collecting, *then* the action is unavailable.
- *Given* a user without `collection.payment.record`, *when* forcing `payments.create`, *then* the server returns 403 and audits it.

**In scope:**
- Scope record; `payments.create` controller and tests; mobile collection form and confirmation.

**Out of scope:**
- Payment history and receipts (COL-2); refund of withholding (not allowed).

**Technical notes:**
- `apps/backend/src/modules/v1/payments/`; capability `collection.payment.record`.
- Risky flow RF-3 Write safety (DOMAIN-MODEL).
- Write register: add this ticket's write(s) to `apps/mobile/docs/write-operations.md` (created in WSP-3) with a replay e2e test in `apps/backend/test/mobile-idempotency.e2e-spec.ts`; automatic retry only if the row is proven replay-safe (PRD D15).
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_payments`, `operation_record`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
INV-7

---

**Title:** [COL-2] Show payment history and receipts

**Epic:** `mobile-collections`

**Problem / context:**
M12: payment history and each saved receipt. Each payment's receipt keeps its own date, amount and remaining balance, and a pending receipt PDF never triggers another payment.

**User story:**
As a user with `collection.payment.record` permission, I want to see a charge invoice's payments and receipts so that I can answer a buyer's balance question.

**Acceptance criteria:**
- *Given* approved scope, *when* the API ships, *then* `payments.list` and `payments.get` are mounted with the same guards as COL-1.
- *Given* a charge invoice, *when* its history opens, *then* payments list in order with the remaining balance after each.
- *Given* a receipt, *when* opened, *then* its archived PDF opens through the document archive, and a pending PDF reads as a document status without offering to pay again.
- *Given* a user without `collection.payment.record`, *when* forcing `payments.list` or `payments.get`, *then* the server returns 403 and audits it.

**In scope:**
- `payments.list` and `payments.get` controller and tests; mobile history and receipt viewer.

**Out of scope:**
- Editing payments.

**Technical notes:**
- Archive per INV-2; capability `collection.payment.record`.
- Schema: use the table and column names exactly as listed in DOMAIN-MODEL.md for `sales_payments`. If this ticket needs a column that is not listed there, add it to DOMAIN-MODEL.md in the same pull request first.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated.

**Dependencies:**
COL-1