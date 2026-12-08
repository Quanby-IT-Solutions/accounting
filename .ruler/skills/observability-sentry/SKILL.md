---
name: observability-sentry
description: Opt-in error reporting, tracing and analytics in this monorepo — Sentry (OBS-3), OpenTelemetry (OBS-4), PostHog (OBS-5) on backend and web, the Flutter client (MOB-4), and the shared @repo/observability scrubbers. Use when wiring or debugging Sentry, OpenTelemetry or PostHog, editing a scrubber or redaction list, or working out why events are or aren't sent. Triggers on Sentry, DSN, instrument.ts, beforeSend, scrubbing, OTEL, PostHog, feature flags, tracesSampleRate.
frameworks:
  - sentry
  - opentelemetry
  - posthog
  - nestjs
  - nextjs
languages:
  - typescript
  - dart
category: observability
updated: 2026-12-09
---

# Observability: Sentry, OpenTelemetry, PostHog

Ported from the template's `observability-sentry` skill and rewritten for accounting (AGT-2). The operator guides are `docs/sentry.md`, `docs/opentelemetry.md` and `docs/posthog.md`. Read the one you are touching first.

## The rule that binds everything: off by default (PRD zero-impact rule 1)

Every SDK is **off unless its flag is `true` and its credential is present and valid**. With the flags unset, no SDK package loads, the web build is not wrapped, and no file served to the browser contains Sentry or PostHog code.

- Flag on, credential missing or malformed: **warn once, stay off**. Never throw; a mistyped observability setting must not stop the app.
- Credential present, flag off: silent no-op.
- On-premise installations keep all three off unless the client agrees in writing (PRD D3: BIR rules, Data Privacy Act).

## Scrubbing (P14, risky flow F7)

Everything that leaves the process goes through `@repo/observability`:

| Data | Scrubber |
|---|---|
| Sentry events and breadcrumbs (backend, web) | `scrubErrorReport()`, `scrubErrorReportBreadcrumb()` (`src/error-report-scrub.ts`) |
| PostHog properties (web) | `scrubEventProperties()` (`src/analytics-scrub.ts`) |
| Log lines, span attributes | `redact()`, `sanitizeLogUrl()`, the redacted field and query lists |
| Mobile (Dart port) | `apps/mobile/lib/services/observability/` + `redacted_fields.dart` |

- Change a list in the TypeScript package first, then mirror it in `redacted_fields.dart`; `apps/mobile/test/redaction_test.dart` enforces the parity.
- Never send cookies, request bodies, query strings, IP addresses, users, buyer-link or reset tokens, PDF URLs, TINs, amounts, invoice numbers or email addresses. `sendDefaultPii` stays `false`; Session Replay, screenshots and click autocapture stay off.
- Identity is a one-way hash only: `sha256("qeinvoicing:user:<id>")` / `qeinvoicing:company:<id>` (backend `hashAnalyticsId()`, web, mobile `hashAnalyticsId('user', id)`). Sentry carries no user.

## Backend (`apps/backend`)

- `src/instrument.ts` is imported at the top of `main.ts`, before AppModule, so Sentry patches http and express first. It reads `SENTRY_*` straight from `process.env` through `config/sentry-config.ts` (`readSentryConfig`, `isParseableDsn`, `parseSampleRate`), deliberately before `env.config.ts` validation.
- `common/filters/sentry-exception.filter.ts` reports each 5xx once, tagged `status_code` and (with `LOG_FORMAT=json`) `request_id`. 4xx are never reported. The response body is unchanged. Do not reorder the global filters (`backend-rules.md`).
- OpenTelemetry (`src/telemetry.ts`, `telemetry/setup.ts`, `config/otel-config.ts`) is off unless `OTEL_ENABLED=true`. Spans pass `telemetry/scrubbing-span-exporter.ts`. With both on, OpenTelemetry owns tracing and Sentry skips its own setup.
- PostHog: `common/analytics/` (`posthog-config.ts`, `posthog-client.ts`, `feature-flags.service.ts`). `FeatureFlagsService.isEnabled(flag, actorId, codeDefault)` returns the code default when PostHog is off, errors or takes over 400 ms. Flags never grant access (PRD D6).

## Web (`apps/web`)

- `instrumentation.ts`, `sentry.{client,server,edge}.config.ts` load only when `NEXT_PUBLIC_SENTRY_ENABLED=true` **at build time**. Shared options: `core/lib/sentry-options.ts` (`webSentryOptions()`).
- There is **no `/monitoring` tunnel route**, so the offline worker (`app/offline-worker.js/route.ts`, never modified) is untouched.
- `posthog.client.ts` and the `/ingest` rewrite exist only when `NEXT_PUBLIC_POSTHOG_ENABLED=true` with a token; otherwise `/ingest` is 404. Public buyer-invoice pages never start the SDK.
- `NEXT_PUBLIC_*` reads are literal `process.env` reads so Next.js inlines them; they carry an `eslint-disable-next-line no-restricted-properties -- <reason>` comment.

## Mobile (`apps/mobile`, MOB-4)

- `SentryConstants.isEnabled` is true only when `--dart-define=SENTRY_DSN` is set; `PosthogConstants.isEnabled` needs `POSTHOG_TOKEN` and an `https://` `POSTHOG_HOST`. Keep every SDK call behind them.
- `SentryFlutter.init` runs only when enabled, with `scrubSentryEvent` / `scrubBreadcrumb`. No `sentry_dio`, no HTTP breadcrumbs.
- A new SDK option that collects more changes `ios/Runner/PrivacyInfo.xcprivacy` in the same change (see `mobile-store-release`).

## Environment keys

| Key | Where | Default |
|---|---|---|
| `SENTRY_ENABLED`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_RELEASE` | backend runtime | off; environment = `NODE_ENV`; rate `0` |
| `NEXT_PUBLIC_SENTRY_ENABLED`, `_DSN`, `_ENVIRONMENT`, `_TRACES_SAMPLE_RATE` | web build | off |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | web build, CI only | unset: no source maps built or uploaded |
| `OTEL_ENABLED` and the `OTEL_*` keys in `docs/opentelemetry.md` | backend runtime | off |
| `POSTHOG_ENABLED`, `POSTHOG_TOKEN`, `POSTHOG_HOST`, `POSTHOG_FEATURE_FLAGS_SECRET_KEY` | backend runtime | off |
| `NEXT_PUBLIC_POSTHOG_ENABLED`, `_TOKEN`, `_HOST` | web build | off |
| `SENTRY_DSN`, `POSTHOG_TOKEN`, `POSTHOG_HOST` | mobile `--dart-define` | unset: off |

A new key goes in `env.config.ts` / `env.ts`, `.env.example` and `docs/DOMAIN-MODEL.md`, defaulting to off.

## Verification

```bash
pnpm --filter @repo/observability build && pnpm --filter @repo/observability test
pnpm --filter @repo/backend exec jest src/config/sentry-config.spec.ts src/common/filters src/telemetry src/common/analytics
cd apps/mobile && flutter test test/redaction_test.dart test/sentry_scrub_test.dart test/analytics_identity_test.dart
```

Not ported from the template: the development-only diagnostics routes, the `/monitoring` tunnel, Docker and compose wiring (PRD D10, D22) and `WEB_SENTRY_DSN`/`BACKEND_SENTRY_DSN` deploy variables.
