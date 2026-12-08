// OBS-3: edge runtime Sentry (middleware), loaded by instrumentation.ts only when NEXT_PUBLIC_SENTRY_ENABLED=true.
import * as Sentry from "@sentry/nextjs"

import { webSentryOptions } from "@/core/lib/sentry-options"

const options = webSentryOptions()
if (options) Sentry.init(options)
