---
description: Flutter mobile app conventions for apps/mobile
globs: ["apps/mobile/**/*.dart"]
alwaysApply: false
---

# Flutter Mobile Rules (`apps/mobile/`)

Ported from the template in MOB-1 and trimmed to accounting. The P-rules in `project-rules.md` bind the mobile app too (handoff `docs/mobile-app-implementation-handoff.md` §3).

## Place in the repo

- `apps/mobile` is **not** a pnpm package: no `package.json`, excluded by `!apps/mobile` in `pnpm-workspace.yaml` and by `.dockerignore`. Never add it to turbo tasks, the lockfile or a Dockerfile.
- Run Flutter directly in `apps/mobile`: `flutter pub get`, `dart format lib test`, `flutter analyze`, `flutter test`. CI runs them in `.github/workflows/mobile.yml` (`Mobile` job) when `apps/mobile/**` changes.
- A mobile ticket uses the existing API by default. It may make an **additive** backend or contract change only when the ticket needs one (see "Ticket defaults" below); it never changes `apps/web` behaviour or an existing response shape.

## Directory organization

```
apps/mobile/lib/
├── main.dart              # Entry point: storage, API client, ProviderScope
├── app.dart               # MaterialApp.router
├── core/
│   ├── constants/         # api_constants.dart (--dart-define config)
│   ├── navigation/        # app_router.dart (go_router + redirect rules)
│   ├── theme/             # flex_color_scheme themes
│   └── widgets/           # startup_screen.dart
├── features/
│   └── [feature]/
│       ├── data/          # repositories, models (freezed + json_serializable)
│       └── presentation/  # screens/, widgets/, providers/ (Riverpod), utils/
├── services/
│   ├── api/               # api_client.dart (Dio + cookie jar), workspace_interceptor.dart
│   └── storage/           # secure storage, secure cookie storage, theme
└── shared/widgets/        # reusable UI
```

Files and folders are `snake_case.dart`. Generated files (`*.g.dart`, `*.freezed.dart`) are committed; regenerate with `dart run build_runner build --delete-conflicting-outputs` after changing an annotated class or provider signature.

## State and navigation

- Riverpod with code generation (`@riverpod`, `@Riverpod(keepAlive: true)`). Override `dioProvider`, `cookieJarProvider`, `secureStorageProvider` and `sharedPreferencesProvider` in `main.dart` only.
- `appRedirect` in `app_router.dart` is a pure function with tests in `test/app_redirect_test.dart`. Keep the routing rules there.

## Configuration

- Configuration comes only from `--dart-define` (`ApiConstants`). Never bundle a `.env` or any secret as an asset, and never put a secret in a define: compiled-in values can be read from the binary.
- Release builds require an `https://` `API_BASE_URL`; debug falls back to the emulator alias.

## Auth and session (P01, P14)

- Better Auth endpoints are under `/api/v1/auth` on the accounting backend. The session cookie (`quanby-accounting.session_token`) lives in the `PersistCookieJar` over `SecureCookieStorage` (Keychain or Keystore). Never write it, or the session token, to files, shared preferences or logs.
- The app sends its API host as `Origin`. No backend code change for mobile; local developers add the emulator origin to their own `.env`.
- A timeout, connection failure or 5xx during the session check is `SessionCheckFailed`: show retry, never sign out (P01). Only 401/403 or an empty session answer means signed out.
- Email two-factor is native (ACC-1): keep the `two_factor` challenge cookie, show the code screen, map failures by server code (`SecondFactorFailure`), never call a lost connection a wrong code. A required password change is native (ACC-2): keep the session, route every screen to the change screen, load no workspace until it is done, and re-check the session afterwards.
- Sign-out ends the backend session and purges the cookie jar and secure storage in `finally`.
- Show fixed, mapped error strings (`auth_error_message.dart`). Never show `error.toString()`, a server message or a URL. One exception (ACC-2): a 400 from `users.resetPassword` shows the server's policy, breach or history words, filtered by `PasswordChangeFailure` (no URL, at most 300 characters). Log only in `kDebugMode`, and never a response body.

## Crash reporting and analytics (MOB-4, P14)

- Sentry and PostHog are off unless `SENTRY_DSN`, or `POSTHOG_TOKEN` with an `https://` `POSTHOG_HOST`, are passed with `--dart-define`. Keep every SDK call behind `SentryConstants.isEnabled` or `PosthogConstants.isEnabled`; don't add `sentry_dio` or HTTP breadcrumbs.
- Everything leaving the device goes through `lib/services/observability/` (`scrubSentryEvent`, `scrubBreadcrumb`, `scrubAnalyticsProperties`), the Dart port of `packages/observability`. Change a redaction list in the TypeScript package first, then mirror it in `redacted_fields.dart`; `test/redaction_test.dart` enforces it.
- Analytics identity is `hashAnalyticsId('user', id)` only, set through `AnalyticsIdentity` from `AuthState`. Sentry carries no user. Never send an email, name, TIN, amount, invoice number, token or URL with a token as a property.

## Release builds (MOB-3)

- Release builds use `--obfuscate --split-debug-info=<dir>`; the symbols stay out of the APK and out of git. `scripts/check-apk-assets.sh` and the `android-release` CI job enforce it.
- Never add `usesCleartextTraffic="true"` outside `android/app/src/debug/`, or an ATS exception to `ios/Runner/Info.plist`.
- A new SDK, data type or SDK option that collects more changes `ios/Runner/PrivacyInfo.xcprivacy` and `test/privacy_manifest_test.dart` in the same change.

## Accounting rules on mobile

- Workspace (MOB-2): `WorkspaceController` (`features/workspace/presentation/providers/workspace_provider.dart`) resolves the company and branch from `/client-workspaces` and `/branch-workspaces`; the router keeps a signed-in user on `/workspace` until it is ready. `WorkspaceInterceptor` adds `x-workspace-user-id`, `x-workspace-company-id` and `x-workspace-branch-id` from the resolved workspace only and strips any a caller set; never set them by hand. The headers never grant access (P02). "All branches" cannot issue (P04).
- A screen that loads workspace data watches `currentWorkspaceProvider`, so a switch or a workspace 403 rebuilds it from nothing (P03). Use the shared cancel token (the default); don't pass a long-lived one of your own. Classify a workspace rejection with `isWorkspaceRejection` (`workspace_rules.dart`), not new message matching.
- Access: page grants only (`packages/contracts/src/app-routes.ts`). No permission keys, and never unlock UI from a role name (PRD D6).
- Money is a decimal string end to end; never parse it into `double` for a total, VAT or credit (P05). Business dates are Asia/Manila (P06). The server allocates invoice numbers (P07).
- Invoice register (INV-1): `salesInvoices.list` in register mode (`limit`, `offset`, `from`, `to`, `source`, `search`) only; the server pages and filters. Show each row's `source` as a label, and offer credit, buyer link or email only on an issued `electronic` row (`registerRowActions`). The first page may be cached through `WorkspaceCacheStore`; a refused register never shows it.
- Invoice detail (INV-2): facts from `salesInvoices.get`, versions from `/accounting/documents?invoiceId`, bytes from `/accounting/documents/{id}/content` shown unchanged; a draft's preview only from `/accounting/invoice-pdf`. Document status (ready, being prepared, failed) is shown apart from the invoice status. A refused (403/404) document shows denied, deletes the kept copy and is never rendered locally; the kept copy (WSP-2 PDF directory) is shown only offline. PDF platform calls go through `pdfPlatformProvider`.
- Credit memos (CRD-1): `credit.memo.view` is either invoice grant (the server's rule; the `/accounting/credit-memo` grant alone opens nothing). The tab lists issued electronic invoices (register, `source=electronic`); an invoice shows `invoiceCredits.listCreditMemos` and `listRefunds` for its ID, fresh and never cached. Every credit write takes `actionAvailability(..., history: creditHistoryReadiness(memos, refunds))`, so it stays disabled with the reason while either history loads or failed (P11, RF-7). Only a posted memo with its document opens `invoiceCredits.creditMemoPdf`; a refusal shows denied.
- Credit memo request (CRD-2): `credit.memo.request` is write on either invoice grant (the server's rule). The form (`/credit-memos/invoices/:id/request`) reads the invoice (`salesInvoices.get`) and both histories fresh; a line's remaining quantity, value and VAT are its saved facts net of every non-rejected memo on that line, in exact integer cents and ten-thousandths (`remainingFor`, the server's `creditAllocation`), never a `double`. The server allocates VAT; the app sends none. The `operation_record` (UUID and the exact payload) is saved first, and that UUID is both `requestId` and `Idempotency-Key` (`WriteOperation.creditMemoRequest`, replay-safe); a refusal re-reads both histories, an unknown outcome locks the form until Try again resends the same request.
- Credit memo approval (CRD-3): `credit.memo.approve` is write on either invoice grant (the server's rule). A pending memo's detail offers Approve and Reject, each with a required reason in a dialog (reject says it releases the reservation); both take `actionAvailability(..., history: creditHistoryReadiness(memos, refunds))`. The approval reason is sent as `notes` (kept in the server's audit entry), the rejection reason as `reason` (stored on the memo). Each is a registered write (`credit.approve`, `credit.reject`, replay-safe) with one key per intent, kept while its outcome is unknown; Try again sends the same decision.
- Credit memo posting (CRD-4): `credit.memo.post` is write on either invoice grant (the server's rule). An approved memo's detail offers "Post credit memo" after a confirmation; the `operation_record` (UUID and `{id}`) is saved first and its UUID is the `Idempotency-Key` (`WriteOperation.creditMemoPost`, not replay-safe). A lost answer is never resent: the histories are re-read first, a memo shown posted settles it, otherwise Try again re-reads and then resends the same UUID and payload. On success the memo PDF opens (`creditMemoPdf`). The original invoice is never written (P10).
- Linked refund request (CRD-5): `credit.refund.manage` is write on either invoice grant (the server's rule). Only a posted memo with no active refund can take one (`canRefund`); the form (`/credit-memos/invoices/:id/refund?memo=`) shows the server's cap from `invoiceCredits.refundableBalance` (maximum, memo credit remaining, refundable tender, CWT excluded) and the invoice outstanding, never a figure computed on the phone. The `operation_record` (UUID and exact payload) is saved first; its UUID is `requestId` and `Idempotency-Key` (`WriteOperation.creditRefundRequest`, replay-safe). A refund is a record: the app never moves money.
- Linked refund decisions (CRD-6): `credit.refund.manage` covers approve, reject and post. A refund's detail (`/credit-memos/invoices/:id/refunds/:refundId`) offers Approve for a pending refund, Reject for a pending or approved one, and Post for an approved one (`canApproveRefund`, `canRejectRefund`, `canPostRefund`, the server's rules); each takes `actionAvailability(..., history: creditHistoryReadiness(memos, refunds))`. Approve and reject need a reason in a dialog (`notes` / `reason`) and are replay-safe (`credit.refundApprove`, `credit.refundReject`, one key per intent). Post is confirmed first, saved as an `operation_record` (UUID and `{id}`, the UUID as key, `credit.refundPost`, not replay-safe): a lost answer re-reads the refund history first, and Try again resends the same UUID and payload. Posting never reduces sales or VAT again (P10).
- Buyer link (DLV-1): only for `canShareWithBuyer` (the server's rule: posted, paid or partly paid, electronic, not historical, paper or unconfirmed), with `invoice.delivery.send`. `POST /einvoice/buyer-link` is sent without an `Idempotency-Key` (a receipt would store the token) and never resent; one request per tap. The link lives only in `buyerLinkCreationProvider` (never cached, logged or in an error); copy and share go through `buyerLinkSharerProvider`.
- Buyer email (DLV-2): for `canShareWithBuyer`, with `invoice.delivery.send`. "Email to buyer" is confirmed, then sent once as `POST /einvoice/send` with the `operation_record` UUID as `Idempotency-Key` (`WriteOperation.invoiceEmail`, not replay-safe). A lost answer is unknown and never resent automatically: "Check again" re-reads `buyerDeliveryHistory` (fresh, never cached), and a newer attempt there settles it; only after that finds nothing is "Send again" (same UUID and payload) offered. The history groups events by attempt and shows Pending, SMTP accepted (wire `sent`, "not proof it reached the inbox"), Failed (with the reason category) or Unknown; nothing reads "delivered". It sits below the saved PDFs.
- Buyer and scan app links (DLV-4): `app_links.dart` also accepts `https://<APP_LINK_HOSTS>/buyer-invoice/<token>` (token 20-128 URL-safe characters; opened at the same path, query and fragment dropped) and `/accounting/sales-invoice/scan/<invoice id>` (opened at the same path; its route redirects to `/invoices/<id>` only after the global redirect signs in and resolves the workspace, and the detail asks the server). The buyer view (`PublicBuyerInvoiceScreen`) is open in any session state, outside the shell, and reads `publicInvoice` and `/pdf` through `publicBuyerDioProvider` (no cookie jar, workspace or session interceptors); 400/404/410 show only the expired state. A buyer token is never a sign-in destination, cached, logged or put in a network log. The web serves the `.well-known` files only when `APP_LINK_ANDROID_*` / `APP_LINK_IOS_APP_IDS` are set.
- Invoice QR scan (DLV-3): "Scan invoice QR" on the register opens `/invoices/scan` (`InvoiceScanScreen`, camera through `qrCameraProvider` / `mobile_scanner`, QR only). A scanned text is classified by the app-link allowlist only (`classifyScannedCode`): a staff QR (`/accounting/sales-invoice/scan/{id}` on an `APP_LINK_HOSTS` host) is first checked with `salesInvoices.scanLookup` (fresh; 403 shows denied, 400/404 "can’t be opened", never the invoice) and only then opens `/invoices/{id}`; a buyer link opens the public view; anything else is ignored. The invoice ID grants nothing. Without the camera, the invoice number search stays on the screen and opens the register searched.
- Calculation fixtures (FND-5): `test/fixtures/calculation_test.dart` runs the server-produced guide §6 cases in `packages/contracts/fixtures/calculation/`; `formatMoney` must reproduce every `display` string. Add a case in `packages/e2e-web/scripts/calculation-cases.mjs` and regenerate (`pnpm --filter @repo/backend fixtures:calculation`); never hand-edit the JSON.
- Setup readiness (WSP-3): create and post wait for `GET /setup/state` through `actionAvailability(..., readiness:)`; loading or failed is never a denial (P11). Every write goes in the write register (`docs/write-operations.md`, `WriteOperation`) with an `Idempotency-Key` (`sendWrite`); resend automatically only a row proven replay-safe in `apps/backend/test/mobile-idempotency.e2e-spec.ts`, and add its mutation to the read-only spec (G08).
- Company Profile (SET-1): load with `module-records` (never creates a company), save the whole loaded record with the edits (`CompanyProfile.draft`; a key left out is saved blank), show a 400 on the field named by `error.details.field`, never by message text.
- Display money with `core/format/money.dart` (`formatMoney`, digit for digit from the decimal string) and business dates with `core/format/business_date.dart` (`BusinessDate.todayInManila`, `reportPeriodError`). Report totals come from the server; a refused or failed report shows its state, never earlier numbers (DSH-1).
- Offline: only prepared draft invoices may ever work offline; no automatic offline mutation queue (P12).
- Offline preparation (OFF-1): More → Offline Queue → "Prepare for offline" (`/more/offline-queue/prepare`) calls `GET /offline/prepare` (fresh, never cached) and stores the answer as the context's `prepared_snapshot` (drift migration 3, in the user's encrypted `LocalDatabase`) only when it names exactly the current user, company and concrete branch; each preparation is the next `revision`. `offlineCaptureReadyProvider` is the only gate for OFF-2: signed in, `invoice.draft.write`, a concrete branch and a live lease for this context. An expired lease is deleted on check; sign-out removes it with the database; a lease check that can't open the database means no lease. "All branches" and read-only are refused with the reason; without the key the server still decides (403, audited).
- Offline draft capture (OFF-2): More → Offline Queue (`OfflineQueueScreen`) lists this context's `offline_draft` rows, each "Draft – not issued", never an official number; "New offline draft" (`/more/offline-queue/new`) captures with no network, only while `offlineCaptureReadyProvider` holds. The editor offers the customers saved while online (`offlineCustomersRefreshProvider`, when the Offline Queue opens with a live lease; walk-in first; cache resource `offline.customers`, expiring with the lease) and free-text lines (description, quantity, unit price as decimal strings). Saving writes the row (`newOperationUuid`, `formatOfflineReference` — the port of `formatOfflineInvoiceReference` —, `canonicalJson` payload and its SHA-256, `captured_at_device` in UTC epoch ms, status `captured`) before confirming. Refused with the reason: 200 unsynced drafts, a canonical payload over 128 KiB, no saved customers, an invalid line, or no capture gate. Payments and collections are never captured offline (P12).
- Offline sync (OFF-3): foreground only — on opening the Offline Queue and with "Sync now" (`offlineSyncProvider`). It sends only the signed-in user's drafts of the current company and branch (`OfflineDraftStore.toSync`: captured, pending or unconfirmed, in capture order), each its original operation (`offlineSyncBody`: UUID, `createdAt`, OFF reference, stored payload) as `WriteOperation.offlineSync` (replay-safe, the UUID as key). 200 → `synced` with `server_record_id` and `server_serial` (the server's `recordId` and `referenceNo`; still a draft, with "Review draft" opening `/invoices/{id}`, INV-2 — owner decision, since INV-8 can't edit offline drafts with free-text lines); 403 → `failed` ("can't create invoices…"); other 4xx → `failed`; timeouts and malformed answers → `unconfirmed` (sent again next sync); no connection or a workspace rejection (`isWorkspaceRejection`, reading the nested `error.message`) → left waiting and the run stops. A failed draft is never resent on its own; "Edit as new draft" opens a new capture prefilled from it (a new operation), and the old one stays. The Offline Queue is reachable in any workspace, so drafts stay visible after the grant is removed.
- Unsynced drafts at sign-out (OFF-4, PRD D3): every "Sign out" button goes through `signOutWithDraftCheck` (`sign_out_with_drafts.dart`). With unsynced drafts (`WorkspaceCacheStore.unsyncedDrafts`: status not `synced` or `discarded`) it shows the count and offers "Keep for me" (default, autofocused) or "Discard…", which needs a second confirmation; Cancel keeps the session. Keep runs the recorded `user-keep-drafts` purge (`WorkspacePurge.purgeUserKeepingDrafts`): cache rows, `operation_record`, `prepared_snapshot` and PDFs go; the user's database, its key and the drafts stay (a `syncing` row becomes `unconfirmed`); with no unsynced draft it is the full purge. `AuthState.signOut()` keeps by default (`discardDrafts: true` only after the confirmations), and a revoked session keeps too. Sign-out clears credentials with `SecureStorageService.clearSessionData`, which keeps `local_db_key.*` and the pending purge record; never `clearAll` on sign-out. Another user never sees A's drafts: each user has their own database, and sync needs the session user to be the workspace user.
- Cache (WSP-2): read screens cache only through `WorkspaceCacheStore` with `CacheContext.of(currentWorkspace)`: an encrypted `cache_entry` row or the context's PDF directory. Never `shared_preferences`, plain files or a provider that outlives the workspace. The purge on switch, sign-out and access loss covers only data stored that way (`apps/mobile/docs/workspace-cache.md`).
- Resume (WSP-4): `ResumeRevalidation` (`core/lifecycle/resume_revalidation.dart`) is the only resume handler; don't add another `AppLifecycleListener` for data. A gated action takes its availability from `actionAvailability(access, key, revalidation: ...)`, so it stays disabled while access is being, or could not be, rechecked. Writes go through the shared Dio, where `ContextGenerationInterceptor.writesPaused` refuses them meanwhile; never queue or replay one (P12).
- No self-service account deletion (PRD D8) and no sign-up screen: accounts are created by administrators.

## Ticket defaults (owner standing decisions, 2026-12-11)

Apply these without asking, and record each as "standing decision" in the ticket's verification record. They come from the owner's answers on CRD-2 to CRD-5, which always took the recommended option.

- **Grant mismatch:** when `docs/DOMAIN-MODEL.md` and the server disagree on which page grant opens a capability, align `capabilities.dart` to the server's rule and update the DOMAIN-MODEL row.
- **Audit marker:** add the opt-in page-denial audit to each backend handler the ticket's screens call (`@AuditPageDenial`, or `SetMetadata(AUDIT_PAGE_DENIAL, …)` where a spec stubs the controller's imports), and list it in `backend-rules.md`.
- **Additive read endpoint:** when the ticket needs a server figure that no route exposes, add a read-only route (contract first, existing calculation extracted unchanged, same page grant, audited). The web does not have to use it.
- **Write safety:** save the `operation_record` first; its UUID is `requestId` (when the body takes one) and `Idempotency-Key`. Mark the write replay-safe only when a new harness e2e spec proves the same key and body give one record and a changed body gives 409; otherwise not replay-safe (re-read, then resend the same UUID manually).
- **Backend proof:** a new `apps/backend/test/<ticket-topic>.e2e-spec.ts` on the harness. Existing specs stay unmodified.
- **Drift migrations:** a ticket that adds a local table bumps `LocalDatabase.schemaVersion`; updating the existing version pins (`operation_record_migration_test.dart` `schemaVersion` and `user_version`, `workspace_cache_test.dart` `schemaVersion`) to the new number is approved (owner, 2026-12-11, OFF-2); mark each line with the ticket ID and add a migration test for the new table.
- **Existing tests:** appending the new key or route to an existing allowlist or list test (for example `test/setup_readiness_test.dart`) and updating an assertion that only encoded a "coming in <ticket>" placeholder the ticket replaces are approved; mark the line with the ticket ID.
- **UI placement:** put the action on the record's detail screen and on the screen the ticket or guide names; destructive or financial steps get a confirmation dialog with a required reason when the server stores one.

Still ask the owner for: removing or weakening an existing assertion, a non-additive contract or schema change, any change to web behaviour, going against the ticket, PRD or DOMAIN-MODEL beyond a grant mismatch, and a sign-in only they can give.

## Testing

- Tests live in `test/` (`flutter_test`). Use `FlutterSecureStorage.setMockInitialValues` for storage and a stub `HttpClientAdapter` for Dio; never call a real backend.
- Every routing or auth rule above has a test; keep it that way when you change one.
