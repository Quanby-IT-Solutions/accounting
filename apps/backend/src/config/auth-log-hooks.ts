import { installStructuredAuthLogging } from "@repo/auth/auth-logger"

import { resolveLogFormat } from "@/config/pino-logger.config"

/**
 * AUTH-4: with LOG_FORMAT=json, install Better Auth's redacting JSON logger
 * and the safe-database-error adapter wrapper. Imported first in main.ts, so it
 * runs before app.module's first getAuth(). Default mode installs nothing,
 * and Better Auth logs exactly as before.
 */
if (resolveLogFormat(process.env.LOG_FORMAT) === "json") installStructuredAuthLogging()
