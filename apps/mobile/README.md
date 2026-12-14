# Quanby E-Invoicing mobile

Flutter client for the accounting backend (PRD D2, `docs/mobile-app-implementation-handoff.md`). MOB-1 restored it from `turbo-template` as a shell: sign in, session check, sign out. MOB-2 added workspace selection, MOB-3 release hardening and MOB-4 opt-in Sentry and PostHog. The invoicing screens (hand-off backlog) come later.

It sits **outside** the pnpm workspace (`!apps/mobile` in `pnpm-workspace.yaml`) and the Docker build context (`.dockerignore`). `pnpm install`, `pnpm build`, `pnpm test` and the production images never see it, and machines without Flutter are unaffected. Run Flutter commands directly in this folder.

## Commands

```bash
cd apps/mobile
flutter pub get
dart format --set-exit-if-changed lib test
flutter analyze
flutter test
```

CI runs the same three checks in the `Mobile` job when `apps/mobile/**` changes.

## Build configuration

Configuration comes only from `--dart-define`. No `.env` is bundled (`.env.example` records the keys).

```bash
# Local development: debug builds fall back to the emulator alias
# (Android http://10.0.2.2:3000/api, iOS simulator http://localhost:3000/api)
flutter run

# Explicit backend
flutter run --dart-define=API_BASE_URL=http://192.168.1.20:3000/api

# Release: API_BASE_URL is required and must be https://
flutter build apk --release --dart-define=API_BASE_URL=https://qcas-be.quanbyit.com/api
```

A release build without `API_BASE_URL`, or with a non-`https://` one, refuses to start.

The privacy policy and terms of service (STR-3) are linked from sign-in, registration and About. Their addresses come from `--dart-define=PRIVACY_POLICY_URL` and `--dart-define=TERMS_URL`; without them the app uses `https://quanbyit.com/privacy-policy` and `https://quanbyit.com/terms-of-service`. A release build with a non-`https://` value refuses to start.

**Store application ID: `com.quanby.einvoicing`** (Android `applicationId`, iOS bundle ID for Release and Profile). Debug builds use `com.quanby.einvoicing.dev`, so a development build installs beside the store app. Chosen on 8 December 2026 at the project owner's request (MOB-3); nothing has been uploaded yet, so confirm it before the first store upload. After that upload it can never change.

## Backend origin

Better Auth checks the `Origin` header on sign-in and sign-out. Native HTTP clients send none, so the app sends its API host as `Origin`. In production that host (`https://qcas-be.quanbyit.com`) is already in the backend's `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS` (`docs/authentication.md`).

For a local emulator, add the emulator's address to **your own** backend `.env` (never to a shared or committed file):

```bash
CORS_ORIGINS=http://localhost:3001,http://10.0.2.2:3000
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3001,http://10.0.2.2:3000
```

No backend code changes for mobile.

## Sign-in and session

- The session cookie (`quanby-accounting.session_token`, or its `__Secure-` variant over HTTPS; `packages/auth/src/deployment.ts`) lives in the cookie jar, which is stored in the Keychain (iOS) or Keystore-backed secure storage (Android), never in plain files (`lib/services/storage/secure_cookie_storage.dart`).
- Accounts with two-factor enter an emailed code on the phone (ACC-1), and accounts that must change their password do it before anything else (ACC-2). From Account → Security, a user with `account.profile.manage` changes their password, turns email two-factor on or off and sees the session's start and expiry ([`docs/account-security.md`](docs/account-security.md), ACC-7).
- A new user can create an account from the sign-in screen (ACC-4, [`docs/registration.md`](docs/registration.md)); it grants no company or client access.
- If the launch's session check times out or the server errors, the app shows Retry and keeps the stored session. Only an answer from the server signs the user out (P01).
- Sign-out ends the backend session, then purges the cookie jar and all secure storage on the device, even when the network call fails.

## Forgotten password and app links

"Forgot password?" on sign-in sends the reset email, and the emailed
`https://<web host>/reset-password?email=…&token=…` link opens the reset screen
(ACC-3, [`docs/password-recovery.md`](docs/password-recovery.md)). Set
`--dart-define=APP_LINK_HOSTS=<web host>`; without it no link is accepted.

## Workspace

After sign-in the app resolves the company and branch before any protected screen opens (MOB-2, hand-off F1 steps 3 to 6). It uses the endpoints the web app already uses; no backend change.

- `GET /api/v1/client-workspaces` lists the companies. Staff, and anyone the server does not offer the company selector, stay in their home company with no switch. A firm administrator picks the seller company; the app calls `POST /api/v1/client-workspaces/switch`, which moves the server session, and checks the answer names that company.
- `GET /api/v1/branch-workspaces` lists the branches. Staff get their assigned branch. An administrator with one branch opens it; with several, the head office is preselected and they confirm. "All branches" is offered to administrators as a reporting context; it cannot issue (P04).
- `WorkspaceInterceptor` (`lib/services/api/workspace_interceptor.dart`) adds `x-workspace-user-id`, `x-workspace-company-id` and `x-workspace-branch-id` from the resolved workspace to every protected call, and removes any such header a caller set. Auth calls carry none; the workspace endpoints carry no branch, as on the web. The headers bind a request to its workspace; the backend still decides access from the session (P02).
- The app bar shows the company and branch. Users with a choice tap it to switch: in-flight requests are cancelled and screens that watch the workspace are rebuilt from nothing (P03).
- A 403 that rejects the workspace (the backend's fixed workspace and branch messages) drops it and sends the user back to selection with a notice. Other 403s, such as a missing page grant, keep it. A timeout while loading shows Retry (P01).

Screens that load workspace data must watch `currentWorkspaceProvider` (or `workspaceControllerProvider`), so a switch or rejection clears them.

## Crash reporting and analytics (off by default)

Sentry and PostHog are compiled in but start only when their `--dart-define` keys are set (MOB-4, PRD D3). Without them neither SDK initialises and no request goes to either host.

```bash
flutter build apk --release \
  --dart-define=API_BASE_URL=https://qcas-be.quanbyit.com/api \
  --dart-define=SENTRY_DSN=https://<key>@<org>.ingest.sentry.io/<project> \
  --dart-define=POSTHOG_TOKEN=phc_<project token> \
  --dart-define=POSTHOG_HOST=https://us.i.posthog.com
```

- **Sentry** turns on with `SENTRY_DSN`. Errors only: no tracing, screenshots, view hierarchy, PII or HTTP breadcrumbs. Every event and breadcrumb goes through `scrubSentryEvent` / `scrubBreadcrumb` (`lib/services/observability/sentry_scrub.dart`), the Dart port of `packages/observability`'s `scrubErrorReport`. It drops the user, cookies, body, query string and all but four headers, strips tokens from URLs, and removes TINs, emails and SQL bind values from messages.
- **PostHog** needs both `POSTHOG_TOKEN` and an `https://` `POSTHOG_HOST`; there is no default host. Sign-in identifies with the SHA-256 hash the backend and web use (`qeinvoicing:user:<id>`), never the raw ID, email or name; sign-out resets. No session replay, surveys or feature flags. Event properties go through `scrubAnalyticsProperties`, the port of `scrubEventProperties`. The native SDKs' own start-up is off (`com.posthog.posthog.AUTO_INIT` in AndroidManifest.xml and Info.plist).
- The redaction lists in `lib/core/constants/redacted_fields.dart` mirror `packages/observability/src/redaction-manifest.json` and `redaction.ts`; `test/redaction_test.dart` fails if they drift, and checks the Dart functions give the TypeScript answers.

## Release builds (MOB-3)

Store releases (fastlane, the Play and TestFlight workflows, secrets, checklists and troubleshooting) are in [`DEPLOYMENT.md`](DEPLOYMENT.md). The commands below build a release locally.

```bash
flutter build apk --release \
  --obfuscate --split-debug-info=build/debug-info \
  --dart-define=API_BASE_URL=https://qcas-be.quanbyit.com/api
bash ../../scripts/check-apk-assets.sh build/app/outputs/flutter-apk/app-release.apk
```

- `--obfuscate --split-debug-info` keeps Dart symbols out of the APK. Keep `build/debug-info` (git-ignored) with the release, privately: it is needed to read crash stack traces. Never upload it with the app.
- Release signing needs `android/key.properties` or the `ANDROID_KEYSTORE_*` variables; without them the build fails rather than producing a debug-signed release.
- `scripts/check-apk-assets.sh` fails if the APK contains an `.env`, key material, `key.properties`, Dart symbols or an obfuscation map.
- Android denies cleartext traffic in release and profile builds (only the debug manifest allows it). iOS has no App Transport Security exception, so it allows HTTPS only. A local iOS simulator build against `http://localhost` may need a debug-only ATS exception; none is committed.
- `ios/Runner/PrivacyInfo.xcprivacy` declares what the app collects: the sign-in email, the user's own details, profile photo and signature from the Account screen (linked), the hashed PostHog user ID and usage events (linked), and Sentry crash and diagnostic data (not linked, since events carry no user). `test/privacy_manifest_test.dart` keeps it in step with the SDK options. Keep it matching the App Store privacy answers.
- CI (`android-release` job in `.github/workflows/mobile.yml`) builds an obfuscated release APK with a throwaway key, runs the asset check, and checks the manifest denies cleartext and is not debuggable. It also builds the release app bundle and checks every 64-bit native library is 16 KB aligned (`tool/check_16kb_alignment.py`, STR-5). iOS pull requests are covered by tests only; tagged iOS releases build on macOS (`ios-release.yml`, STR-9).
