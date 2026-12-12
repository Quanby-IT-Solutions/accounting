# PRD — Q-Invoicing mobile app (Flutter)

**Source TOR:** *Quanby mobile implementation handoff* (Q-Invoicing Mobile Guide, 5 Dec 2026, baseline `48692f39`), referred to below as "the guide" with its section, M (screen), P (policy), F (flow) and G (gap) IDs.
**Codebase:** `Quanby-IT-Solutions/accounting@electronic-invoicing` (head `1047cb56`, 9 Dec 2026). It already has the template migration and the Flutter shell in `apps/mobile`: sign-in, workspace selection, secure cookie storage, and Sentry/PostHog off by default.

## Problem
Staff and accounting-firm administrators can only issue, review and adjust e-invoices on the web. The guide asks for a native client that reuses the existing backend, contracts, calculation rules, numbering and document archive. A second accounting engine or locally issued numbers would create inconsistent BIR records (guide intro, P07, P10).

## Goal
Ship a Flutter app for Android and iOS that matches the web for everything in M01–M29 except the gated items (guide §8, M12). Every financial result comes from the server, and the app never weakens tenant, branch or read-only enforcement. It reaches the public app stores after the guide's §10 acceptance matrix passes.

## Primary users
Users are told apart by **server facts**, not role labels (guide §2):
- Ordinary business administrators.
- Accounting-firm administrators, who act for client companies.
- Staff and accountants, locked to their assigned branch.
- Read-only workspace users.
- Public buyer-link holders.

Explicit platform administrators are out of scope for mobile.

## Non-goals
- **Collections (M12 and F4):** these need a new backend payments API (G03), so they wait in a gated backlog (COL epic) until product approves.
- **Anything §8 keeps unavailable:**
  - direct BIR submission and standalone JSON export
  - credit memos that only correct withholding tax (CWT)
  - new official offline number reservations
  - electronic replacement of paper originals
  - invented commercial automation
  - automatic second approver or warehouse moves
- **Platform and client lifecycle tools,** and any retired module (procurement, payroll, GL, tax-return filing, subscriptions).
- **Not presumed by the guide:** push notifications, background sync while the app is closed, and biometric login replacing server authentication.
- **Mobile-only financial logic:** no new invoice series, no on-device VAT or total calculation, no local number allocation.
- **Archive promises:** no age-based deletion of archived documents and no promise of permanent buyer access (guide §6).

## Key constraints
- **Stack:**
  - App: Flutter (Dart 3.9), Riverpod 3, go_router, dio with a cookie jar in `flutter_secure_storage`, freezed.
  - Backend: NestJS 11 + oRPC + Better Auth 1.7.15 + Drizzle + Postgres.
  - Monorepo: pnpm + Turborepo. `apps/mobile` sits **outside** the pnpm workspace.
- **Backend changes are additive.** Web behaviour stays unchanged, and the SYNC-2 default-mode diff on backend PRs must be empty or explained. The shared database gets no destructive change.
- **Rules from the guide:** P01–P15 apply to every screen, and gates G01–G08 must close before the features that depend on them ship.

## Non-functional requirements
- **Time and money:**
  - Business dates display in Asia/Manila; the server controls the electronic issue day; device time is only provenance (P06).
  - Money stays as decimal strings and invoice numbers stay as strings with leading zeros (P05).
- **Security:**
  - Credentials and session cookies live in Keychain/Keystore; local data uses SQLCipher with its key in Keychain/Keystore.
  - Tokens, buyer links and PDF URLs never appear in logs, analytics or crash reports (P14).
  - Deep links open only configured hosts and routes.
- **Performance:** the dashboard and invoice register first page render in ≤ 2 s on a mid-range Android phone over 4G against the sandbox. PDF opens stream from the archive.
- **Offline:**
  - Only prepared draft capture works offline: a 24 h lease, 128 KiB per draft, at most 200 unsynced rows (M24).
  - Nothing financial is ever queued (P12).
- **Integrations:**
  - The Better Auth session over HTTPS.
  - Workspace headers on every protected call (P02).
  - The existing SMTP, OCR upload-ticket protocol and document archive.
  - Sentry and PostHog only when enabled per deployment.
- **Accessibility:** screen-reader labels, focus order and text scaling to 200% on every screen.

## Definition of Ready
- The ticket names its guide IDs (M, P, F, G), the endpoints from the FND-1 contract artifact, and its capability key(s) from DOMAIN-MODEL.md.
- The backend counterpart is merged or is part of the same ticket.
- Synthetic fixtures exist for any financial path.

## Definition of Done
- Code and tests are merged.
- Every acceptance criterion passes on Android **and** iOS against the sandbox.
- Capability gating is verified with a denied and a read-only account.
- No secret appears in logs (scrubber test).
- Any backend change keeps the web unchanged (SYNC-2 diff).
- The relevant §10 matrix rows are recorded in `apps/mobile/docs/acceptance.md`, the PR is reviewed, and the docs are updated.

## Decisions made
| # | Decision | Rationale |
|---|---|---|
| D1 | **Collections (business):** M12 and F4 are not in this release. The COL epic stays gated until product approves scope and the backend payments API (G03) **Update 2026-12-12:** product approved the COL-1 scope (`docs/collections-scope.md`): `payments.create` only, on charge invoices, online. COL-2 and the other payments routes stay gated. | The guide itself makes the API a prerequisite; promising the screen without it would be false parity. |
| D2 | **Distribution (business):** Android and iOS through the public stores, with in-app registration (M02). An **account deletion request** suspends the login, records a security event, notifies company administrators and keeps all BIR records; the screen explains the retention | Apple requires account deletion from apps that create accounts; BIR retention forbids erasing issuer records. |
| D3 | **Shared phones (business):** assume phones are shared. Unsynced drafts stay encrypted and bound to user + company + branch, visible only after the same user signs in again. Discard is never automatic: the app shows the count and asks for confirmation | Prevents cross-user disclosure (M03, G05) without silently losing work. |
| D4 | Session transport: keep the existing opaque Better Auth session cookie in a cookie jar stored in Keychain/Keystore. No JWT, no WebView scraping. `Origin` is the configured API host. Renewal follows the server's POST-only idle renewal. Security signs off in FND-3 | Matches guide §7 "Session transport" and the shell already built in MOB-1. |
| D5 | **Capability keys** (`module.submodule.action`) are a mobile vocabulary computed from server facts: the page grants from `GET /workspace-data/route-access` plus the session's `isReadOnlyWorkspace`, `workspaceRole`, `isFirmAdmin` and `isAdmin`. They only decide what the UI shows. The server enforces everything | Gives stories and code one vocabulary without inventing a new permission system (guide §2: never trust role labels). |
| D6 | Local store: drift on SQLCipher (`sqlcipher_flutter_libs`), key in `flutter_secure_storage`, one database per environment + user. The cache is excluded from OS backups | Guide §7 "Local security", G05. |
| D7 | Release order follows the guide's §9 stages A–F: R1 = A+B (online read path), R2 = C (setup + issuance), R3 = D (adjustments + delivery), R4 = E (offline + downtime), R5 = F (hardening + store) | The guide's own dependency order; R1 is the thinnest working product. |
| D8 | Backend gaps grow inside the feature that needs them: G01→FND-3, G02→ACC-1, G04→OFF-6 and OFF-7, G05→WSP-2, G06→SET-6 to SET-8, G07→SET-6, G08→every setup ticket (test file created in WSP-3), G03→COL-1. No backend-only ticket splits a feature | Project rule: vertical slices; shared services grow through their first consumer. |
| D9 | Calculation parity runs on server-exported golden fixtures (FND-5). The app shows server results; on-device estimates are labelled "estimate" and never submitted | Guide §6. |
| D10 | Every feature ticket's actor is its capability key. Cross-cutting app tickets (transport, shell, cache, resume) use "authenticated user"; backend-contract, test and release tickets use the persona who benefits (developer, security reviewer, QA, operator, product owner); the public buyer view uses the buyer-link holder | Project actor rule: a key belongs only where a server check exists. |
| D11 | The OTP sign-in completion is built natively, and the web gap is recorded (G02). The web login screen is not changed by this package | Mobile scope only; it doesn't change the web. |
| D12 | Store distribution identifiers: `com.quanby.einvoicing` (set in MOB-3) | Already merged. |
| D13 | Supported OS: Android 9 (API 28) and later, iOS 15 and later, recorded in FND-2 | Hardware-backed Keystore and current Keychain behaviour for SQLCipher keys; Flutter 3.35 supports both. Guide §9 stage A asks for this agreement. |
| D14 | Reset and buyer links open the app through verified app links on the **existing** web URLs (`/reset-password`, `/buyer-invoice/*`, `/accounting/sales-invoice/scan/*`). ACC-3 builds the foundation and DLV-4 extends it | No backend change, and the web page still works when the app isn't installed (guide M02, M28). |
| D15 | Automatic retry only for writes that the write register proves replay-safe through the existing `IdempotencyInterceptor` (register created in WSP-3, extended by each write ticket); everything else reconciles by refresh | Guide §7 "Financial retry": no assumed universal idempotency. |