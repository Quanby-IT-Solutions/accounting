# Sentry error reporting (optional)

The backend and the web app can report errors to Sentry (OBS-3). It is **off by default**: with the flags unset, no Sentry package is loaded, the web build is not wrapped, and no file served to the browser contains Sentry code.

## On-premise installations need the client's agreement

Invoice data falls under BIR rules and the Data Privacy Act (PRD D3). Error reports leave the client's network, so **on-premise installations keep Sentry off unless the client agrees in writing.** Cloud deployments decide per environment.

## Turn it on

Backend (runtime, `apps/backend/.env`):

| Key | Default | Meaning |
|---|---|---|
| `SENTRY_ENABLED` | unset (off) | `true` turns reporting on. |
| `SENTRY_DSN` | unset | The project DSN. Without a valid DSN, startup prints one warning and Sentry stays off. |
| `SENTRY_ENVIRONMENT` | `NODE_ENV` | For example `staging` for a production build running in staging. |
| `SENTRY_TRACES_SAMPLE_RATE` | `0` (errors only) | 0 to 1. |
| `SENTRY_RELEASE` | unset | Optional release name, for example the image tag. |

Web (**build time**: set them when building the image, because Next.js bakes them into the bundle):

| Key | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_SENTRY_ENABLED` | unset (off) | `true` wraps the build with Sentry and adds the browser SDK. |
| `NEXT_PUBLIC_SENTRY_DSN` | unset | The web project's DSN. |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | `NODE_ENV` | |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | `0` (errors only) | |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | unset | CI only, to upload source maps. Without a token no source maps are built or uploaded. With one, maps are uploaded and then deleted, so they are never served. Uploading needs `@sentry/cli`'s binary: run `pnpm approve-builds` for `@sentry/cli` on the CI runner. |

## What is reported

- **Backend:** every server error (5xx) once, from the Nest exception filter, tagged `status_code` and, with `LOG_FORMAT=json`, `request_id` (the same ID as the log line and the `X-Request-Id` header). Client errors (4xx) are never reported. The response body is unchanged.
- **Web server:** errors from server rendering and route handlers (`onRequestError`).
- **Browser:** uncaught errors and unhandled promise rejections. Session Replay is never enabled.

Errors are sent straight to the DSN's host; there is no `/monitoring` tunnel route, so the offline worker is unchanged.

## What is never reported (risky flow F7)

Every event and breadcrumb passes `scrubErrorReport()` from `@repo/observability` before it leaves:

- No cookies, request body, query string, user, IP address or headers other than `accept`, `content-type`, `user-agent` and `x-request-id`.
- URLs lose buyer-link and reset-link tokens and their whole query string (`?[redacted]`).
- Error messages lose SQL bind values (`params: [redacted]`), URLs and TIN-shaped numbers.
- Extra data, contexts and tags pass `redact()`. Console breadcrumbs are dropped.

## With OpenTelemetry on as well

When `OTEL_ENABLED=true` too, OpenTelemetry owns tracing (`docs/opentelemetry.md`) and Sentry skips its own OpenTelemetry setup. Sentry still reports errors.

## Turn it off

Backend: unset `SENTRY_ENABLED` and restart. Web: rebuild without `NEXT_PUBLIC_SENTRY_ENABLED`.
