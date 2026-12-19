import { createEnv } from "@t3-oss/env-core"
import { z } from "zod"

import { ApplicantUserIdSchema } from "@repo/contracts/applicant-onboarding"

/**
 * Type-safe environment variable validation for Backend API
 *
 * Validates at module load time (fail-fast). Access all env vars through this object.
 */
export const env = createEnv({
	server: {
		// Server
		NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
		DEPLOYMENT_MODE: z.enum(["cloud", "onpremise"]).default("cloud"),
		BACKGROUND_JOBS_ENABLED: z.enum(["true", "false"]).default("true"),
		QCAS_MODULE_SCHEMA_STATUS: z.enum(["ready", "upgrade_required", "unknown"]).default("unknown"),
		FILE_STORAGE_MODE: z.enum(["cloud", "local", "mirror"]).optional(),
		LOCAL_STORAGE_PATH: z.string().optional(),
		LOCAL_STORAGE_URL: z.string().url().optional(),
		LOCAL_STORAGE_TOKEN: z.string().min(32).optional(),
		STORAGE_MIRROR_DATABASE_URL: z.string().optional(),
		PORT: z.coerce.number().int().positive().default(3000),
		CORS_ORIGINS: z.string(),
		TRUSTED_PROXY_CIDRS: z.string().optional(),

		// Private, locally hosted OCR worker. No cloud OCR credentials are used.
		PADDLEOCR_URL: z.string().url().default("http://127.0.0.1:8001"),
		PADDLEOCR_TIMEOUT_MS: z.coerce.number().int().min(1000).max(100_000).default(90_000),
		PADDLEOCR_TOKEN: z.preprocess(
			value => (typeof value === "string" && !value.trim() ? undefined : value),
			z.string().trim().min(32).optional()
		),

		// Database
		DATABASE_URL: z.string(),

		// Authentication
		BETTER_AUTH_SECRET: z.string(),
		BETTER_AUTH_TRUSTED_ORIGINS: z.string(),
		BUYER_SHARE_SIGNING_SECRET: z
			.string()
			.trim()
			.regex(/^[A-Za-z0-9_-]{43}$/)
			.optional(),

		// QLegal direct API access (optional; all three are required to accept a key)
		QLEGAL_API_KEY_SHA256: z
			.string()
			.regex(/^[a-f0-9]{64}$/)
			.optional(),
		QLEGAL_COMPANY_ID: z.string().uuid().optional(),
		QLEGAL_USER_ID: z.string().uuid().optional(),

		// OAuth (optional)
		GOOGLE_CLIENT_ID: z.string().optional(),
		GOOGLE_CLIENT_SECRET: z.string().optional(),
		GOOGLE_OAUTH_ENABLED: z.enum(["true", "false"]).optional(),

		// AUTH-1: unset = warn only (today); "true" = refuse a missing or placeholder secret
		AUTH_SECRET_ENFORCE: z.string().optional(),

		// API-1: unset/"current" = today's four headers only; "strict" adds CSP, CORP (and HSTS with ENABLE_HSTS=true)
		SECURITY_HEADERS_PROFILE: z.string().optional(),
		ENABLE_HSTS: z.string().optional(),

		// OBS-1: unset/"nest" = today's Nest logger; "json" = one redacted JSON line per request + X-Request-Id
		LOG_FORMAT: z.string().optional(),
		LOG_LEVEL: z.string().optional(),

		// AUTH-2: unset/"legacy" = today's address extraction; "trusted" = stamp x-auth-client-address from req.ip
		AUTH_CLIENT_ADDRESS_MODE: z.string().optional(),

		// AUTH-3: unset = no extra cap (today); a byte count caps /api/v*/auth/* bodies with 413
		AUTH_BODY_LIMIT_BYTES: z.string().optional(),

		// API-2: unset = docs on and full health body (today); ENABLE_API_DOCS=false → 404; HEALTH_DETAILS=minimal
		ENABLE_API_DOCS: z.string().optional(),
		HEALTH_DETAILS: z.string().optional(),

		// API-3: unset = today's body-parser error output; "true" = { statusCode, code, message } for 400/413
		CLIENT_ERROR_JSON: z.string().optional(),

		// API-4: unset = no global throttler (today); "true" needs AUTH_CLIENT_ADDRESS_MODE=trusted
		THROTTLE_ENABLED: z.string().optional(),
		THROTTLE_TTL: z.string().optional(),
		THROTTLE_LIMIT: z.string().optional(),
		THROTTLE_STRICT_TTL: z.string().optional(),
		THROTTLE_STRICT_LIMIT: z.string().optional(),

		// RED-1/RED-2: unset = no Redis client, in-memory counters (today); set to share counters across replicas
		REDIS_URL: z.string().optional(),
		REDIS_KEY_PREFIX: z.string().optional(),

		// OBS-4: unset = no OpenTelemetry package loaded (today); "true" + endpoint exports traces and metrics over OTLP
		OTEL_ENABLED: z.string().optional(),
		OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
		OTEL_SERVICE_NAME: z.string().optional(),

		// OBS-3: unset = no Sentry package loaded (today); "true" + DSN reports 5xx errors, redacted
		SENTRY_ENABLED: z.string().optional(),
		SENTRY_DSN: z.string().optional(),
		SENTRY_ENVIRONMENT: z.string().optional(),
		SENTRY_TRACES_SAMPLE_RATE: z.string().optional(),
		SENTRY_RELEASE: z.string().optional(),

		// OBS-5: unset = no PostHog package loaded; feature flags return their code default (today)
		POSTHOG_ENABLED: z.string().optional(),
		POSTHOG_TOKEN: z.string().optional(),
		POSTHOG_HOST: z.string().optional(),
		POSTHOG_FEATURE_FLAGS_SECRET_KEY: z.string().optional(),

		// REL-8: unset = every mobile build may write (today); "x.y.z" = older builds get 426 on writes. An invalid value counts as unset.
		MOBILE_MIN_VERSION_ANDROID: z.string().optional(),
		MOBILE_MIN_VERSION_IOS: z.string().optional(),
		// Applicant review: unset retains platform review, an explicit empty list grants nobody.
		ONBOARDING_ADMIN_USER_IDS: z.string().optional(),
		// Applicant document storage time limit in ms (5000 to 300000); unset keeps 20 seconds.
		APPLICANT_DOCUMENT_STORAGE_TIMEOUT_MS: z.string().optional(),
		// Unset = nobody views records across companies. Also requires ONBOARDING_ADMIN_USER_IDS.
		SYSTEM_ADMIN_USER_IDS: z.string().optional(),
		// New branches and branch registration changes need review. Only "false" turns it off.
		BRANCH_APPROVAL_REQUIRED: z.enum(["true", "false"]).optional(),
		ONBOARDING_GOOGLE_REVIEWER_IDENTITY: z
			.string()
			.trim()
			.refine(value => {
				const [userId, email, extra] = value.split(":")
				return (
					extra === undefined &&
					ApplicantUserIdSchema.safeParse(userId).success &&
					z.email().safeParse(email).success
				)
			}, "Expected an existing user ID and verified email in user-id:email format")
			.optional(),

		// Transactional email (optional)
		RESEND_API_KEY: z.string().optional(),
		RESEND_FROM_EMAIL: z.string().optional(),
		// Unset = no Resend webhook (POST /api/v1/webhooks/resend answers 404, as today).
		RESEND_WEBHOOK_SECRET: z.string().optional(),

		// ACC-8: unset/blank = no Google ID-token sign-in (today); comma list of the mobile app's
		// Android and iOS OAuth client IDs. Used only while web Google sign-in is on.
		GOOGLE_MOBILE_CLIENT_IDS: z
			.string()
			.refine(
				value =>
					value
						.split(",")
						.map(id => id.trim())
						.filter(Boolean)
						.every(id => /^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(id)),
				"Expected comma-separated Google OAuth client IDs (…apps.googleusercontent.com)"
			)
			.optional(),

		// RON-340: unset = offline number reservation stays gated (the same 409 as today);
		// "true" lets a phone reserve 20 official numbers for its concrete branch.
		OFFLINE_NUMBER_RESERVATION_ENABLED: z.string().optional(),

		// RON-355: hours a synced offline draft's phone creation time may differ from the
		// server's receive time before it is ignored (the draft then counts as created when
		// received). Unset = 24 (owner decision 2026-12-15); a blank or invalid value counts as unset.
		OFFLINE_CREATED_AT_MAX_SKEW_HOURS: z.string().optional(),

		// Where links in emails open. Unset = FRONTEND_URL.
		EMAIL_LINK_URL: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]).optional(),
	},
	runtimeEnv: process.env,
	skipValidation: !!process.env.CI || process.env.npm_lifecycle_event === "lint",
})

export type Env = typeof env
