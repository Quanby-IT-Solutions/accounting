# Quanby E-Invoicing mobile

Flutter client for the accounting backend (PRD D2, `docs/mobile-app-implementation-handoff.md`). MOB-1 restored it from `turbo-template` as a shell: sign in, session check, sign out. Workspace selection (MOB-2), release hardening (MOB-3), Sentry and PostHog (MOB-4) and the invoicing screens (hand-off backlog) come later.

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

Application ID for development builds: `com.quanby.einvoicing.dev` (Android `applicationId`, iOS bundle ID). The store ID is confirmed by the product owner before the first store upload (MOB-3).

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
- Accounts with two-factor authentication, and accounts that must change their password, get a "finish this on the web" notice (hand-off F1). A forced-password-change session is ended at once. The full flows are in the mobile backlog.
- If the launch's session check times out or the server errors, the app shows Retry and keeps the stored session. Only an answer from the server signs the user out (P01).
- Sign-out ends the backend session, then purges the cookie jar and all secure storage on the device, even when the network call fails.
