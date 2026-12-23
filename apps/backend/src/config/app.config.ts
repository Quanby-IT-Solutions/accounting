import { Logger, type INestApplication } from "@nestjs/common"
import * as express from "express"
import pinoHttp from "pino-http"

import { authRequestContext } from "@repo/auth/auth-logger"
import { createClientAddressStamp, getAuthClientAddressMode } from "@repo/auth/client-address"

import { createAuthBodyLimit, resolveAuthBodyLimit } from "@/common/auth-body-limit"
import {
	clientRequestErrorHandler,
	isClientErrorJsonEnabled,
} from "@/common/filters/client-request-error"
import { trustedProxyCidrs } from "@/common/security/trusted-proxies"
import { env } from "@/config/env.config"
import {
	buildPinoHttpOptions,
	resolveLogFormat,
	resolveLogLevel,
} from "@/config/pino-logger.config"
import {
	createStrictSecurityHeadersMiddleware,
	isHstsEnabled,
	resolveSecurityHeadersProfile,
} from "@/config/security-headers.config"

const logger = new Logger("AppConfig")

/**
 * Configure body parser middleware for non-auth routes
 * Note: bodyParser is disabled in bootstrap.ts to allow Better Auth to handle its own body parsing.
 * We need to manually add JSON parsing for all other routes.
 */
function configureBodyParser(app: INestApplication): void {
	const httpAdapter = app.getHttpAdapter()
	httpAdapter.use(
		(request: express.Request, response: express.Response, next: express.NextFunction) => {
			response.setHeader("X-Content-Type-Options", "nosniff")
			response.setHeader("X-Frame-Options", "SAMEORIGIN")
			response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
			response.setHeader("Cache-Control", "private, no-store")
			const origin = request.headers.origin
			if (
				!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
				origin &&
				!env.CORS_ORIGINS.split(",")
					.map(value => value.trim())
					.includes(origin)
			) {
				response.status(403).json({ message: "Request origin is not permitted" })
				return
			}
			next()
		}
	)
	// Slot ⑥ (AUTH-3): registered only when AUTH_BODY_LIMIT_BYTES is set.
	const authBodyLimit = resolveAuthBodyLimit(env.AUTH_BODY_LIMIT_BYTES)
	if (authBodyLimit !== undefined) {
		httpAdapter.use(createAuthBodyLimit(authBodyLimit, entry => logger.warn(JSON.stringify(entry))))
		logger.log(`Auth request body cap: ${authBodyLimit} bytes`)
	}
	httpAdapter.use(
		express.json({
			limit: "2mb",
			// Signed webhooks (Resend) are checked against the exact bytes received.
			verify: (request, _response, buffer) => {
				if (request.headers["svix-signature"])
					(request as typeof request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer)
			},
		})
	)
	httpAdapter.use(express.urlencoded({ extended: false, limit: "64kb", parameterLimit: 100 }))
	// Slot ⑦ (API-3): registered only with CLIENT_ERROR_JSON=true.
	if (isClientErrorJsonEnabled(env.CLIENT_ERROR_JSON))
		httpAdapter.getInstance().use(clientRequestErrorHandler)
	logger.log("Body parser middleware configured")
}

/**
 * Configure CORS for the application
 */
function configureCors(app: INestApplication): void {
	const origins = env.CORS_ORIGINS.split(",").map(origin => origin.trim())
	app.enableCors({ origin: origins, credentials: true })
	logger.log(`CORS enabled for origins: ${origins.join(", ")}`)
}

/**
 * Enable graceful shutdown handlers for SIGTERM and SIGINT signals
 */
function enableGracefulShutdown(app: INestApplication): void {
	const shutdown = async (signal: string): Promise<void> => {
		logger.log(`Received ${signal}, starting graceful shutdown...`)
		try {
			await app.close()
			logger.log("Application closed successfully")
			process.exit(0)
		} catch (error) {
			logger.error("Error during graceful shutdown", error)
			process.exit(1)
		}
	}

	process.on("SIGTERM", () => void shutdown("SIGTERM"))
	process.on("SIGINT", () => void shutdown("SIGINT"))
	logger.log("Graceful shutdown handlers registered")
}

/**
 * Configure all application-level settings
 * Note: Global pipes/interceptors/filters are registered via APP_* providers in app.module.ts
 */
export function configureApp(app: INestApplication): void {
	// An unconfigured/direct connection ignores caller-controlled forwarded headers.
	app.getHttpAdapter().getInstance().set("trust proxy", trustedProxyCidrs(env.TRUSTED_PROXY_CIDRS))
	// Slot ② (AUTH-2): registered only with AUTH_CLIENT_ADDRESS_MODE=trusted.
	if (getAuthClientAddressMode(env) === "trusted") {
		app.getHttpAdapter().use(createClientAddressStamp())
		logger.log("Trusted client address enabled")
	}
	// Slot ③ (OBS-1): registered only with LOG_FORMAT=json; default adds nothing.
	if (resolveLogFormat(env.LOG_FORMAT) === "json") {
		app
			.getHttpAdapter()
			.use(pinoHttp(buildPinoHttpOptions({ level: resolveLogLevel(env.LOG_LEVEL) })))
		// AUTH-4: Better Auth log lines carry this request's ID.
		app
			.getHttpAdapter()
			.use((req: { id?: unknown }, _res: unknown, next: () => void) =>
				authRequestContext.run({ requestId: req.id != null ? String(req.id) : undefined }, next)
			)
	}
	// Slot ④ (API-1): registered only for the strict profile; default adds nothing.
	if (resolveSecurityHeadersProfile(env.SECURITY_HEADERS_PROFILE) === "strict") {
		app
			.getHttpAdapter()
			.use(createStrictSecurityHeadersMiddleware({ hsts: isHstsEnabled(env.ENABLE_HSTS) }))
		logger.log("Strict security-header profile enabled")
	}
	configureBodyParser(app)
	configureCors(app)
	enableGracefulShutdown(app)
}
