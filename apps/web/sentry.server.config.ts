// OBS-3: Node runtime Sentry, loaded by instrumentation.ts only when NEXT_PUBLIC_SENTRY_ENABLED=true.
import * as Sentry from "@sentry/nextjs"

import { webSentryOptions } from "@/core/lib/sentry-options"

const options = webSentryOptions()
if (options) Sentry.init(options)
