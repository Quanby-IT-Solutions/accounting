---
name: mobile-store-release
description: App Store and Google Play release requirements for apps/mobile — the iOS privacy manifest, Play Data Safety answers, release signing, obfuscation and the APK asset check. Use when preparing a mobile release, editing PrivacyInfo.xcprivacy, adding an SDK or SDK option that collects data, answering store privacy questions, or diagnosing a store rejection. Triggers on PrivacyInfo.xcprivacy, ITMS-91053, Data Safety, ATT, store listing, release signing, applicationId, bundle ID.
frameworks:
  - flutter
  - sentry
  - posthog
languages:
  - dart
category: release
updated: 2026-12-09
---

# Mobile store release (`apps/mobile`)

Ported from the template's `mobile-store-release` skill and rewritten for accounting (AGT-2). The binding rules are in `mobile-rules.md`; the commands are in `apps/mobile/README.md` "Release builds (MOB-3)".

## Where things are

| Concern | Where | Status |
|---|---|---|
| Store application ID | Android `applicationId`, iOS bundle ID (Release, Profile): `com.quanby.einvoicing`; debug `com.quanby.einvoicing.dev` | Set (MOB-3). Confirm before the first upload: it can never change afterwards. |
| iOS privacy manifest | `ios/Runner/PrivacyInfo.xcprivacy` | Done |
| Manifest guard | `test/privacy_manifest_test.dart` | Done |
| Release hardening guard | `test/auth_hardening_test.dart`, `scripts/check-apk-assets.sh`, CI `android-release` job | Done (Android). iOS: tests only. |
| Play Data Safety | Play Console (no repo file) | Answer from the table below |
| Account deletion | **Not built, by decision** (PRD D8) | Accounts are created by administrators; no sign-up screen. See below. |
| Privacy policy URL | Not in this repo | Needed before the first submission |
| Release pipeline | None (no fastlane, no deploy workflow) | Releases are manual |

## What the app collects

Derived from the code, not chosen. Read these before changing a declaration:

- `lib/main.dart`: Sentry only when `SENTRY_DSN` is defined; `sendDefaultPii = false`, `attachScreenshot = false`, `attachViewHierarchy = false`, `tracesSampleRate = 0.0`; events pass `scrubSentryEvent`; **no user** is set.
- `lib/services/analytics/analytics_service.dart`: PostHog only with `POSTHOG_TOKEN` and an `https://` `POSTHOG_HOST`; no session replay, surveys or flags; identity is `hashAnalyticsId('user', id)`; properties pass `scrubAnalyticsProperties`.
- `lib/features/auth/`: email and password go to the accounting backend only.
- `lib/features/delivery/presentation/invoice_scan_screen.dart` (DLV-3): `mobile_scanner` decodes invoice QR codes on the device (Apple Vision on iOS, the bundled Google ML Kit barcode model on Android). Camera frames never leave the phone; ML Kit may send anonymous API usage and diagnostic metrics to Google. Camera access is already declared for INV-12 (`CAMERA`, `NSCameraUsageDescription`).

| Data type (manifest) | Linked | Why |
|---|---|---|
| Email address | yes | Sign-in |
| User ID (hashed analytics ID) | yes | PostHog identity |
| Product interaction, other usage data | yes | PostHog |
| Crash data, performance data, other diagnostic data | **no** | Sentry carries no user |

`NSPrivacyTracking` is `false` and `NSPrivacyTrackingDomains` is empty; no ATT prompt. Required-reason APIs declared: UserDefaults, FileTimestamp, SystemBootTime (Sentry's pod also declares them; the app declares them too so a switch to static linkage stays covered).

Both SDKs are opt-in at build time, but one manifest ships for every build, so declare the enabled case. Under-declaring earns `ITMS-91053`.

## When the manifest must change (same change, with the test)

| Change | Manifest edit |
|---|---|
| Set a Sentry user | Crash, performance and diagnostic rows become linked |
| `tracesSampleRate` above 0 | Keep `PerformanceData` declared |
| Session replay or screenshots | New screen-content data types and a privacy-policy update. Forbidden today (P14). |
| `sendDefaultPii = true` | Forbidden (P14) |
| Any ad or attribution SDK, IDFA or IDFV | `NSPrivacyTracking` true, tracking domains, ATT. Not allowed without product sign-off. |
| New SDK reading a required-reason API | Add the category with a code from Apple's list |

`test/privacy_manifest_test.dart` fails if a linked flag drifts, a reason code is off Apple's list, or a Sentry/PostHog option is turned on without the manifest following.

## Play Data Safety answers

- Collected: email address, user IDs, app interactions, crash logs, diagnostics.
- Camera: used on the device only (OCR photos go to the company's own server, INV-12; QR frames stay on the device, DLV-3). Not collected as photos or videos by the developer.
- Google ML Kit (Android, DLV-3 QR scanning): may send anonymous usage and diagnostics to Google; include it under "Diagnostics" and "App interactions", shared with a service provider, not linked to the user.
- Collected, not shared (Sentry and PostHog are processors).
- Encrypted in transit: yes (cleartext denied outside debug).
- Account deletion: accounts are created and removed by the client's administrators, not self-service (PRD D8). Before a public listing, product must confirm this satisfies Apple Guideline 5.1.1(v) and Play's deletion policy; the app has no sign-up, which is the basis for that answer.

## Release build checklist

```bash
cd apps/mobile
flutter analyze && flutter test
plutil -lint ios/Runner/PrivacyInfo.xcprivacy
flutter build apk --release --obfuscate --split-debug-info=build/debug-info \
  --dart-define=API_BASE_URL=https://<host>/api \
  [--dart-define=SENTRY_DSN=... --dart-define=POSTHOG_TOKEN=... --dart-define=POSTHOG_HOST=https://...]
bash ../../scripts/check-apk-assets.sh build/app/outputs/flutter-apk/app-release.apk
```

- Release signing needs `android/key.properties` or `ANDROID_KEYSTORE_*`; never commit either. Keep `build/debug-info` privately with the release; never upload it with the app or commit it.
- `API_BASE_URL` must be `https://`. Never put a secret in a `--dart-define`.
- Without the Sentry and PostHog defines the build ships with telemetry off. That is allowed, but on-premise clients must agree before it is on (PRD D3).
- `SentryConstants` release (`mobile@<version>+<build>`) mirrors `pubspec.yaml`; check it on each version bump.

## Common rejections

| Code | Cause here | Fix |
|---|---|---|
| `ITMS-91053` | A new pod reads a required-reason API | Add the category and an approved code |
| `ITMS-91054` | Reason code not valid for that category | Use Apple's per-category codes only |
| 5.1.1 | Privacy policy missing or unreachable | Publish it and add the URL to both listings |
| 5.1.1(v) | Reviewer expects in-app deletion | See "Account deletion" above |
| 5.1.2 / Data Safety mismatch | Store answers differ from the manifest | Re-answer from the table above |
| 2.1 | Reviewer cannot sign in | Supply a demo account (created by an administrator, on a non-production company) in review notes |

Not ported from the template: account deletion and its tests (PRD D8), the template privacy-policy page (D20, D21), notification permission notes (no notifications in accounting).
