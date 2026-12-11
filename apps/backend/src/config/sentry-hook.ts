import { isSentryEnabled } from "./sentry-config"

/**
 * OBS-3: SENTRY_ENABLED=true loads ../instrument, which must run before
 * AppModule imports http and express. Unset (default) loads no Sentry package.
 */
if (isSentryEnabled(process.env)) require("../instrument")
