/**
 * OBS-3: browser Sentry. next.config.ts adds this file to the client entry
 * only when NEXT_PUBLIC_SENTRY_ENABLED=true at build time, after Next.js's own
 * instrumentation-client.ts, so the default bundle contains no Sentry code and
 * installAbortSignalCompatibility() still runs first.
 *
 * Session Replay is never enabled: it records the DOM, including the values
 * the redaction rules keep out of reports.
 */
import * as Sentry from "@sentry/nextjs"

import { webSentryOptions } from "@/core/lib/sentry-options"

const options = webSentryOptions()
if (options) Sentry.init(options)
