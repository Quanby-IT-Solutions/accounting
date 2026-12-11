import { Logger, VersioningType, type INestApplication } from "@nestjs/common"
import { NestFactory } from "@nestjs/core"
import { Logger as PinoLogger } from "nestjs-pino"

import { clientAddressStartupWarning } from "@repo/auth/client-address"
import { warnAboutOriginLists } from "@repo/auth/origin-list"
import { enforceAuthSecretPolicy } from "@repo/auth/secret-schema"

import { AppModule } from "@/app.module"
import { resolveThrottleSettings } from "@/common/throttle/throttle.config"
import { configureApp } from "@/config/app.config"
import { setupBetterAuth } from "@/config/auth.config"
import { env } from "@/config/env.config"
import { resolveLogFormat } from "@/config/pino-logger.config"
import { setupSwagger } from "@/config/swagger.config"

const logger = new Logger("Bootstrap")

/**
 * Configure URI-based API versioning (e.g., /api/v1/*, /api/v2/*)
 */
function setupVersioning(app: INestApplication): void {
	app.setGlobalPrefix("api")
	app.enableVersioning({ type: VersioningType.URI })
	logger.log("URI-based API versioning enabled")
}

/**
 * Binding middleware order (docs/DOMAIN-MODEL.md, owned by API-1).
 *
 * In default mode the chain is exactly today's:
 *   trust proxy → origin check with the four headers → body parsers → CORS
 *   → versioning → Better Auth.
 * New middleware sits at these slots and is registered only when its flag is on.
 * Insert at the named slot; never move existing middleware.
 *   ① trust proxy (existing, configureApp)
 *   ② client-address stamp (AUTH-2, AUTH_CLIENT_ADDRESS_MODE=trusted)
 *   ③ request ID and pino-http (OBS-1, LOG_FORMAT=json)
 *   ④ helmet (API-1, SECURITY_HEADERS_PROFILE=strict); the existing four header lines stay where they are
 *   ⑤ origin check with the four headers (existing, configureBodyParser)
 *   ⑥ auth body cap (AUTH-3, AUTH_BODY_LIMIT_BYTES set)
 *   ⑦ body parsers (existing), then the client-error handler (API-3, CLIENT_ERROR_JSON=true)
 *   ⑧ CORS (existing, configureCors)
 *   ⑨ versioning (existing, setupVersioning)
 *   ⑩ Better Auth (existing, setupBetterAuth)
 *   ⑪ Nest guards: throttler (API-4, THROTTLE_ENABLED=true)
 */

/**
 * Create and configure the NestJS application
 */
async function createApplication(): Promise<INestApplication> {
	logger.log("Creating NestJS application...")
	const jsonLogs = resolveLogFormat(env.LOG_FORMAT) === "json"
	const app = await NestFactory.create(AppModule, {
		bodyParser: false,
		...(jsonLogs ? { bufferLogs: true } : {}),
	})
	// OBS-1: existing Nest loggers write through pino only in LOG_FORMAT=json.
	if (jsonLogs) app.useLogger(app.get(PinoLogger))

	configureApp(app)
	setupVersioning(app)
	setupBetterAuth(app)
	await setupSwagger(app)

	return app
}

/**
 * Start the application listener
 */
async function startApplication(app: INestApplication): Promise<void> {
	const port = env.PORT
	await app.listen(port)

	logger.log(`Application is running on: http://localhost:${port}`)
	logger.log(`Environment: ${env.NODE_ENV}`)
}

/**
 * Bootstrap the application
 */
export async function bootstrap(): Promise<void> {
	try {
		// AUTH-1: warn (default) or exit 1 (AUTH_SECRET_ENFORCE=true) before anything listens.
		enforceAuthSecretPolicy(process.env, logger)
		// AUTH-5: diagnostic only; entries are still used exactly as written.
		warnAboutOriginLists(process.env, message => logger.warn(message))
		// AUTH-2: trusted mode without trusted proxies shares one limit between everyone.
		const clientAddressWarning = clientAddressStartupWarning(process.env)
		if (clientAddressWarning) logger.warn(clientAddressWarning)
		// API-4: THROTTLE_ENABLED without trusted client addresses stays off, with one warning.
		const throttle = resolveThrottleSettings(process.env)
		if (!throttle.enabled && throttle.warning) logger.warn(throttle.warning)
		const app = await createApplication()
		await startApplication(app)
	} catch (error) {
		logger.error("Failed to bootstrap application", error)
		process.exit(1)
	}
}
