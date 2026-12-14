import "dotenv/config"
// OBS-3: Sentry before anything loads http or express; a no-op unless SENTRY_ENABLED=true.
import "@/config/sentry-hook"
// OBS-4: before anything loads http, express or pg; a no-op unless OTEL_ENABLED=true.
import "@/config/telemetry-hook"
import "reflect-metadata"
// AUTH-4: must run before anything calls getAuth(); a no-op unless LOG_FORMAT=json.
import "@/config/auth-log-hooks"
// RED-1: same rule; a no-op unless REDIS_URL is set.
import "@/config/auth-rate-limit-hook"
// ACC-8: same rule; a no-op unless GOOGLE_MOBILE_CLIENT_IDS is set.
import "@/config/auth-google-mobile-hook"

import { bootstrap } from "@/bootstrap"

void bootstrap()
