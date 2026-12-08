# PostHog analytics and feature flags (optional)

The web app can send anonymised usage analytics to PostHog, and the backend can read server-side feature flags for gradual rollouts (OBS-5). Both are **off by default**: with the flags unset no PostHog code loads, `/ingest` returns 404, and `FeatureFlagsService.isEnabled()` returns the code default.

On-premise installations keep analytics off unless the client agrees (PRD D3).

## Turn it on

Backend (runtime):

| Key | Default | Meaning |
|---|---|---|
| `POSTHOG_ENABLED` | unset (off) | `true` turns feature flags (and server analytics) on. |
| `POSTHOG_TOKEN` | unset | Project token. Without it, startup warns once and PostHog stays off. |
| `POSTHOG_HOST` | `https://us.i.posthog.com` | PostHog API host (EU cloud or self-hosted). |
| `POSTHOG_FEATURE_FLAGS_SECRET_KEY` | unset | Optional. Lets flags be evaluated locally instead of one request per check. |

Web (**build time**):

| Key | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_POSTHOG_ENABLED` | unset (off) | `true` with a token adds the browser SDK and the `/ingest` proxy. |
| `NEXT_PUBLIC_POSTHOG_TOKEN` | unset | Project token. |
| `NEXT_PUBLIC_POSTHOG_HOST` | `https://us.i.posthog.com` | Where `/ingest` forwards. |

## What the browser sends

- Pageviews and page leaves only. Click autocapture, session recording, surveys and remote scripts are off, because on-screen text can be a TIN or an amount.
- Events go to `/ingest` on the app's own origin, which Next.js forwards to PostHog.
- Identity is a one-way hash: `sha256("qeinvoicing:user:<id>")` for the person and `sha256("qeinvoicing:company:<id>")` for the company group (the active company for a platform administrator, otherwise the user's company). The backend's `hashAnalyticsId()` computes the same values. Before sign-in, visitors are anonymous. The hash needs a secure context (https or localhost); on plain-http installations visitors stay anonymous.
- Every property passes `scrubEventProperties()` from `@repo/observability`: credential, session, document URL, tax identity and contact fields are replaced; amounts, totals, tax and invoice or receipt numbers are replaced; URLs lose tokens and credential parameters; any string loses TIN-shaped numbers and email addresses.
- **Public buyer-invoice pages send nothing.** The SDK doesn't start there.

## Feature flags on the backend

Add `FeatureFlagsService` (`apps/backend/src/common/analytics/feature-flags.service.ts`) to the providers of the module that needs a flag, then:

```ts
const useNewList = await this.flags.isEnabled("new-invoice-list", actor.id, false)
```

The last argument is the code default. It is returned when PostHog is off, has no answer for the flag, errors, or takes longer than 400 ms, so a flag never slows a request by more than that and an outage falls back to the code's behaviour. The user ID is hashed before it is sent and never logged.

## Turn it off

Backend: unset `POSTHOG_ENABLED` and restart. Web: rebuild without `NEXT_PUBLIC_POSTHOG_ENABLED`.
