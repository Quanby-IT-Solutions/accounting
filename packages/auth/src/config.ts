import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { createEnv } from "@t3-oss/env-core"
import { betterAuth, type BetterAuthOptions } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { expireCookie } from "better-auth/cookies"
import { openAPI, twoFactor } from "better-auth/plugins"
import { and, eq, isNull } from "drizzle-orm"
import nodemailer from "nodemailer"
import { z } from "zod"

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@repo/contracts/password-policy"
import { BRAND_IDENTITY, BRAND_NAME, PRODUCT_NAME } from "@repo/contracts/product-identity"
import { createDBClient } from "@repo/db/client"
import {
	accounts,
	auditLogs,
	securityEvents,
	sessions,
	twoFactors,
	users,
	verifications,
} from "@repo/db/schema"
import type { WorkspaceAccess } from "@repo/db/workspace-access"

import {
	AUTH_CLIENT_ADDRESS_HEADER,
	getAuthClientAddressMode,
	getAuthCookieSettings,
	getAuthDeploymentSettings,
	getMailDeliveryConfiguration,
	MAIL_UNAVAILABLE_MESSAGE,
} from "./deployment.js"
import type { GoogleMobileSignInHook } from "./google-mobile-sign-in.js"
import { APPLICANT_ONBOARDING_PATH, workspaceSessionPlugin } from "./workspace-session.js"

const LOCKOUT_THRESHOLD = 3
// Remembered sessions expire after 30 days without successful browser renewal.
// Live account checks and explicit revocation still apply to every request.
const SESSION_INACTIVITY_TIMEOUT_SECONDS = 30 * 24 * 60 * 60
const SESSION_REFRESH_SECONDS = 5 * 60
type HeaderLike = { get(name: string): string | null } | undefined

function buildGenericInvalidCredentialsError() {
	return new APIError("UNAUTHORIZED", {
		code: "INVALID_EMAIL_OR_PASSWORD",
		message: "Invalid username and/or password",
	})
}

function extractEmailFromBody(body: unknown) {
	if (!body || typeof body !== "object") return null

	const email = (body as Record<string, unknown>).email
	if (typeof email !== "string") return null

	const normalized = email.trim().toLowerCase()
	return normalized.length > 0 ? normalized : null
}

function extractRequestIp(headers?: HeaderLike) {
	if (!headers) return null
	// AUTH-2 trusted mode: only the address the backend stamped from req.ip.
	if (getAuthClientAddressMode(process.env) === "trusted")
		return headers.get(AUTH_CLIENT_ADDRESS_HEADER)?.trim() || null

	const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim()
	const realIp = headers.get("x-real-ip")?.trim()
	const cfIp = headers.get("cf-connecting-ip")?.trim()
	return forwarded || realIp || cfIp || null
}

function extractTerminalId(headers?: HeaderLike) {
	if (!headers) return null
	return headers.get("x-terminal-id")?.trim() || headers.get("user-agent")?.trim() || null
}

/**
 * Type-safe environment variable validation for Auth package
 *
 * Validates auth-related environment variables at module load time.
 * This ensures all required auth configuration is present before initialization.
 */
export const authEnv = createEnv({
	server: {
		// Authentication
		BETTER_AUTH_SECRET: z.string(),
		BETTER_AUTH_TRUSTED_ORIGINS: z.string(),

		// OAuth Providers (Google)
		GOOGLE_CLIENT_ID: z.string().optional(),
		GOOGLE_CLIENT_SECRET: z.string().optional(),
		GOOGLE_OAUTH_ENABLED: z.string().optional(),

		// AUTH-1: unset = warn only (today); "true" = refuse a missing or placeholder secret.
		// Checked by the backend at startup with ./secret-schema.ts (not imported here).
		AUTH_SECRET_ENFORCE: z.string().optional(),

		// AUTH-2: unset/"legacy" = today's address extraction; "trusted" = x-auth-client-address from the backend
		AUTH_CLIENT_ADDRESS_MODE: z.string().optional(),

		RESEND_API_KEY: z.string().optional(),
		RESEND_FROM_EMAIL: z.string().optional(),
	},
	runtimeEnv: process.env,
	skipValidation: !!process.env.CI || process.env.npm_lifecycle_event === "lint",
})

/**
 * Internal basePath used by Better Auth.
 * All versioned API requests (/api/v1/auth/*, /api/v2/auth/*, etc.) are
 * normalized to this path before being handled by Better Auth.
 */
export const AUTH_BASE_PATH = "/auth"

function getGoogleOAuthOrigin() {
	if (
		authEnv.GOOGLE_OAUTH_ENABLED !== "true" ||
		!authEnv.GOOGLE_CLIENT_ID?.trim() ||
		!authEnv.GOOGLE_CLIENT_SECRET?.trim()
	)
		return undefined

	const url = URL.parse(process.env.FRONTEND_URL ?? "")
	if (!url || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
		return undefined
	const isLocal =
		process.env.NODE_ENV !== "production" &&
		url.protocol === "http:" &&
		["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
	return url.protocol === "https:" || isLocal ? url.origin : undefined
}

function isGoogleCallback(ctx: { path?: string; params?: Record<string, unknown> } | null) {
	return ctx?.path === "/callback/:id" && ctx.params?.id === "google"
}

/**
 * Creates a Better Auth instance configured with Drizzle adapter.
 *
 * The auth instance uses database connection from @repo/db and is
 * configured to work across multiple apps (backend, web, mobile via API).
 *
 * Uses a neutral basePath ("/auth") - the backend normalizes versioned
 * paths (/api/v1/auth/*, /api/v2/auth/*) to this basePath before handling.
 *
 * @returns Better Auth instance
 */
export function createAuth(): ReturnType<typeof betterAuth> {
	const deployment = getAuthDeploymentSettings(process.env)
	const googleOrigin = deployment.onPremise ? undefined : getGoogleOAuthOrigin()
	const db = createDBClient()
	// ACC-8: set only when the backend has GOOGLE_MOBILE_CLIENT_IDS, and used only with web Google on. Unset = today.
	const googleMobile = googleOrigin
		? ((globalThis as Record<symbol, unknown>)[Symbol.for("quanby.auth.google-mobile-sign-in")] as
				GoogleMobileSignInHook | undefined)
		: undefined
	const isGoogleSignIn = (ctx: Parameters<typeof isGoogleCallback>[0]) =>
		isGoogleCallback(ctx) || googleMobile?.isSignIn(ctx) === true

	const recordSessionAudit = async (
		ctx: { headers?: HeaderLike },
		action: "login" | "logout",
		activity: string,
		knownUser?: {
			id: string
			name: string
			role: string
			companyId?: string | null
			branchId?: number | null
		}
	) => {
		try {
			const sessionUserId = (ctx as { context?: { session?: { user?: { id?: string } } } }).context
				?.session?.user?.id
			const user =
				knownUser ??
				(sessionUserId
					? ((await db.select().from(users).where(eq(users.id, sessionUserId)).limit(1))[0] ?? null)
					: null)
			if (!user) return
			const terminalHeader = ctx.headers?.get("x-terminal-id")?.trim()
			const terminalId =
				terminalHeader && /^\d+$/.test(terminalHeader) ? Number(terminalHeader) : null
			await db.insert(auditLogs).values({
				companyId: user.companyId ?? null,
				branchId: user.branchId ?? null,
				userId: user.id,
				userName: user.name,
				action,
				module: "authentication",
				entityName: "session",
				entityId: user.id,
				activity: `${activity} ${user.name}`,
				newValues: { actorRole: user.role },
				ipAddress: extractRequestIp(ctx.headers),
				userAgent: ctx.headers?.get("user-agent") ?? null,
				terminalId,
				createdAt: new Date(),
			})
		} catch {
			// A failed evidence write must not block sign-in or sign-out.
		}
	}

	const logSecurityEvent = async (
		eventType: string,
		userId: string | null,
		ipAddress: string | null,
		terminalId: string | null,
		details: Record<string, unknown> = {}
	) => {
		await db.insert(securityEvents).values({
			userId,
			eventType,
			ipAddress,
			terminalId,
			occurredAt: new Date(),
			details: JSON.parse(JSON.stringify(details)) as Record<string, unknown>,
		})
	}

	const findUserByEmail = async (email: string) => {
		const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
		return user ?? null
	}

	const buildUserEventDetails = (user: {
		id: string
		name: string
		email: string
		role: string
	}) => ({
		userId: user.id,
		userName: user.name,
		email: user.email,
		role: user.role,
	})

	const resolveLogoPath = () => {
		if (process.env.LOGO_PATH) {
			return existsSync(process.env.LOGO_PATH) ? process.env.LOGO_PATH : null
		}

		const candidates = [
			resolve(process.cwd(), "dist/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "src/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "apps/backend/dist/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "apps/backend/src/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "apps/web/public/brand/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "public/brand/invoices-ph-horizontal-email.png"),
		]

		// ACC-1: null when no logo exists. Attaching a missing file made nodemailer
		// fail the whole message, so a backend started outside apps/backend sent
		// no second-factor codes at all ("Failed to send two-factor OTP").
		return candidates.find(candidate => existsSync(candidate)) ?? null
	}

	const mail = getMailDeliveryConfiguration(process.env)
	const transporter =
		mail?.resend ?? (mail?.transport ? nodemailer.createTransport(mail.transport) : null)

	// AUTH-4: set only with LOG_FORMAT=json by the backend (auth-logger.ts). Read from
	// globalThis because tests load this file with a fixed import list. Unset = today.
	const structuredLogging = (globalThis as Record<symbol, unknown>)[
		Symbol.for("quanby.auth.structured-logging-hooks")
	] as
		| {
				logger: NonNullable<BetterAuthOptions["logger"]>
				wrapAdapter: <T extends object>(adapter: T) => T
		  }
		| undefined
	// RED-1: set only when the backend has REDIS_URL (rate-limit-storage.ts). Unset = today's memory store.
	const rateLimitStorage = (globalThis as Record<symbol, unknown>)[
		Symbol.for("quanby.auth.rate-limit-storage")
	] as NonNullable<NonNullable<BetterAuthOptions["rateLimit"]>["customStorage"]> | undefined
	const adapter = drizzleAdapter(db, {
		provider: "pg",
		schema: {
			users,
			sessions,
			accounts,
			verifications,
			twoFactors,
		},
		usePlural: true,
		transaction: Boolean(googleOrigin),
	})

	return betterAuth<BetterAuthOptions>({
		appName: PRODUCT_NAME,
		database: structuredLogging
			? (options: Parameters<typeof adapter>[0]) => structuredLogging.wrapAdapter(adapter(options))
			: adapter,
		...(structuredLogging ? { logger: structuredLogging.logger } : {}),
		basePath: AUTH_BASE_PATH,
		advanced: {
			...getAuthCookieSettings(process.env),
			// AUTH-2: only in trusted mode; legacy keeps Better Auth's default address headers.
			...(getAuthClientAddressMode(process.env) === "trusted"
				? { ipAddress: { ipAddressHeaders: [AUTH_CLIENT_ADDRESS_HEADER] } }
				: {}),
		},
		baseURL: deployment.onPremise ? deployment.frontendOrigin : googleOrigin,
		// Password registration and credential changes use the authorized application service.
		disabledPaths: [
			"/sign-up/email",
			"/send-verification-email",
			"/verify-email",
			"/change-password",
			"/set-password",
			"/request-password-reset",
			"/reset-password",
			"/update-user",
			"/delete-user",
			"/change-email",
			"/link-social",
			"/unlink-account",
		],
		account: {
			// With Google configured, a verified Google email signs in to the existing account with that
			// address. user.validateUserInfo makes an unverified local account safe to link first.
			accountLinking: googleOrigin
				? { enabled: true, requireLocalEmailVerified: false }
				: { enabled: false },
			...(googleOrigin ? { updateAccountOnSignIn: false } : {}),
		},
		rateLimit: {
			enabled: true,
			...(rateLimitStorage ? { customStorage: rateLimitStorage } : {}),
			window: 60,
			max: 60,
			customRules: {
				"/sign-in/email": { window: 60, max: 10 },
				// Concurrent server renders and browser renewal inspect this same endpoint.
				// Session verification is not a credential attempt and must not share its quota.
				"/get-session": false,
			},
		},
		databaseHooks: {
			user: {
				create: {
					before: async (user, ctx) => {
						if (!googleOrigin || !isGoogleSignIn(ctx) || user.emailVerified !== true) return false
						return {
							data: {
								...user,
								role: "accountant",
								isAdmin: false,
								companyId: null,
								restrictedRedirectPath: APPLICANT_ONBOARDING_PATH,
							},
						}
					},
				},
			},
			account: {
				create: {
					before: async data => {
						if (!googleOrigin || data.providerId !== "google") return { data }
						// Keep the provider identity without storing Google tokens we do not use.
						return {
							data: {
								...data,
								accessToken: null,
								refreshToken: null,
								idToken: null,
							},
						}
					},
				},
			},
			session: {
				create: {
					before: async (data, ctx) => {
						const [actor] = await db
							.select({
								isSuspended: users.isSuspended,
								lockedAt: users.lockedAt,
								twoFactorEnabled: users.twoFactorEnabled,
							})
							.from(users)
							.where(eq(users.id, data.userId))
							.limit(1)
						if (!actor || actor.isSuspended || actor.lockedAt)
							throw buildGenericInvalidCredentialsError()
						// Better Auth's two-factor challenge applies to password sign-in.
						if (
							actor.twoFactorEnabled &&
							(isGoogleCallback(ctx) || ctx?.path === "/sign-in/social")
						)
							throw new APIError("FORBIDDEN", {
								code: "PASSWORD_SIGN_IN_REQUIRED",
								message: "Sign in with your password to complete two-factor authentication.",
							})
						return { data }
					},
				},
			},
		},
		secret: authEnv.BETTER_AUTH_SECRET,
		emailAndPassword: {
			enabled: true,
			disableSignUp: true,
			minPasswordLength: MIN_PASSWORD_LENGTH,
			maxPasswordLength: MAX_PASSWORD_LENGTH,
			requireEmailVerification: false,
		},
		socialProviders:
			deployment.onPremise || authEnv.GOOGLE_OAUTH_ENABLED === "false"
				? {}
				: {
						google: {
							prompt: "select_account",
							disableSignUp: !googleOrigin,
							disableImplicitSignUp: !googleOrigin,
							clientId: authEnv.GOOGLE_CLIENT_ID as string,
							clientSecret: authEnv.GOOGLE_CLIENT_SECRET as string,
							...(googleOrigin
								? {
										...(googleMobile?.providerOptions(authEnv.GOOGLE_CLIENT_ID as string) ?? {
											disableIdTokenSignIn: true,
										}),
										includeGrantedScopes: false,
										redirectURI: `${googleOrigin}/api/v1/auth/callback/google`,
									}
								: {}),
						},
					},
		user: {
			...(googleOrigin
				? {
						validateUserInfo: async ({ user, source }) => {
							if (source.action !== "link-account") return
							// Loaded on demand: tests load this file with a fixed import list.
							const { prepareGoogleAccountLink } = await import("./google-account-linking.js")
							if (user.emailVerified !== true || !user.id) return { error: "account_not_linked" }
							const refusal = await prepareGoogleAccountLink(db, String(user.id))
							if (refusal) return { error: refusal }
						},
					}
				: {}),
			additionalFields: {
				isAdmin: { type: "boolean", required: false, defaultValue: false, input: false },
				companyId: { type: "string", required: false, input: false },
				restrictedRedirectPath: { type: "string", required: false, input: false },
				role: {
					type: "string",
					required: false,
					input: false,
				},
				firstname: {
					type: "string",
					required: false,
				},
				lastname: {
					type: "string",
					required: false,
				},
				isSuspended: {
					type: "boolean",
					required: false,
					defaultValue: false,
					input: false,
				},
				failedLoginCount: {
					type: "number",
					required: false,
					defaultValue: 0,
					input: false,
				},
				lockedAt: {
					type: "date",
					required: false,
					input: false,
				},
				lastLoginAt: {
					type: "date",
					required: false,
					input: false,
				},
				dormantFlaggedAt: {
					type: "date",
					required: false,
					input: false,
				},
				passwordExpiresAt: {
					type: "date",
					required: false,
					input: false,
				},
				mustChangePassword: {
					type: "boolean",
					required: false,
					defaultValue: false,
					input: false,
				},
			},
		},
		session: {
			additionalFields: { activeCompanyId: { type: "string", required: false, input: false } },
			cookieCache: { enabled: false },
			// Server guards cannot return cookies. Only browser POST refreshes may renew
			// expiry so database and browser sessions always move forward together.
			deferSessionRefresh: true,
			updateAge: SESSION_REFRESH_SECONDS,
			expiresIn: SESSION_INACTIVITY_TIMEOUT_SECONDS,
		},
		hooks: {
			before: createAuthMiddleware(async ctx => {
				if (ctx.path === "/sign-out") {
					await recordSessionAudit(ctx, "logout", "Signed out")
					return
				}
				if (ctx.path !== "/sign-in/email") return

				const email = extractEmailFromBody(ctx.body)
				if (!email) return

				const user = await findUserByEmail(email)
				if (!user) return

				const ipAddress = extractRequestIp(ctx.headers)
				const terminalId = extractTerminalId(ctx.headers)

				if (user.isSuspended || user.lockedAt) {
					await logSecurityEvent("failed_login", user.id, ipAddress, terminalId, {
						...buildUserEventDetails(user),
						reason: user.lockedAt ? "locked" : "suspended",
					})
					throw buildGenericInvalidCredentialsError()
				}
			}),
			after: createAuthMiddleware(async ctx => {
				if (isGoogleSignIn(ctx)) {
					const signedIn = ctx.context.newSession?.user
					if (!signedIn) return
					expireCookie(ctx, ctx.context.authCookies.dontRememberToken)

					const now = new Date()
					const [user] = await db
						.update(users)
						.set({ lastLoginAt: now, dormantFlaggedAt: null, updatedAt: now })
						.where(
							and(eq(users.id, signedIn.id), eq(users.isSuspended, false), isNull(users.lockedAt))
						)
						.returning()
					if (!user) return
					await logSecurityEvent(
						"successful_login",
						user.id,
						extractRequestIp(ctx.headers),
						extractTerminalId(ctx.headers),
						buildUserEventDetails(user)
					)
					await recordSessionAudit(ctx, "login", "Signed in with Google", user)
					return
				}
				if (ctx.path !== "/sign-in/email") return

				const email = extractEmailFromBody(ctx.body)
				if (!email) return

				const ipAddress = extractRequestIp(ctx.headers)
				const terminalId = extractTerminalId(ctx.headers)
				const user = await findUserByEmail(email)
				const returned = ctx.context.returned

				if (returned instanceof APIError) {
					// Origin, session and service failures do not mean the password was wrong.
					if (returned.body?.code !== "INVALID_EMAIL_OR_PASSWORD") return
					if (user && !user.lockedAt && !user.isSuspended) {
						const nextFailedLoginCount = (user.failedLoginCount ?? 0) + 1
						const shouldLock = nextFailedLoginCount >= LOCKOUT_THRESHOLD
						const lockedAt = shouldLock ? new Date() : (user.lockedAt ?? null)

						await db
							.update(users)
							.set({
								failedLoginCount: nextFailedLoginCount,
								lockedAt,
								updatedAt: new Date(),
							})
							.where(eq(users.id, user.id))

						await logSecurityEvent("failed_login", user.id, ipAddress, terminalId, {
							...buildUserEventDetails(user),
							failedLoginCount: nextFailedLoginCount,
						})

						if (shouldLock && !user.lockedAt) {
							await logSecurityEvent("account_locked", user.id, ipAddress, terminalId, {
								...buildUserEventDetails(user),
								failedLoginCount: nextFailedLoginCount,
							})
						}
					} else {
						await logSecurityEvent("failed_login", user?.id ?? null, ipAddress, terminalId, {
							...(user ? buildUserEventDetails(user) : {}),
							email,
							reason: user ? "locked-or-suspended" : "user-not-found",
						})
					}

					ctx.context.returned = buildGenericInvalidCredentialsError()
					return
				}

				if (!user) return

				// Better Auth leaves an old non-remembered preference cookie in place
				// on remembered login. Clear only this application's cookie after a
				// real new session exists, or it would silently suppress POST renewal.
				if (ctx.body?.rememberMe !== false && ctx.context.newSession)
					expireCookie(ctx, ctx.context.authCookies.dontRememberToken)
				const now = new Date()
				await db
					.update(users)
					.set({
						failedLoginCount: 0,
						lockedAt: null,
						lastLoginAt: now,
						dormantFlaggedAt: null,
						updatedAt: now,
					})
					.where(eq(users.id, user.id))

				await logSecurityEvent("successful_login", user.id, ipAddress, terminalId, {
					...buildUserEventDetails(user),
				})
				await recordSessionAudit(ctx, "login", "Signed in", user)
			}),
		},
		trustedOrigins:
			authEnv.BETTER_AUTH_TRUSTED_ORIGINS?.split(",")
				.map(origin => origin.trim())
				.filter(Boolean) ?? [],
		plugins: [
			workspaceSessionPlugin(db),
			twoFactor({
				issuer: PRODUCT_NAME,
				skipVerificationOnEnable: true,
				otpOptions: {
					period: 5,
					digits: 6,
					sendOTP: async ({ user, otp }, ctx) => {
						const body = (ctx?.body as Record<string, unknown> | undefined) ?? {}
						const rawPurpose = typeof body.purpose === "string" ? body.purpose : undefined
						const purpose =
							rawPurpose === "enable" || rawPurpose === "disable" || rawPurpose === "login"
								? rawPurpose
								: null
						const isAccountSecurityAction = Boolean(body.trustDevice)

						const resolvedPurpose = purpose ?? (isAccountSecurityAction ? "enable" : "login")
						const title =
							resolvedPurpose === "enable"
								? "Enable Two-Factor Authentication"
								: resolvedPurpose === "disable"
									? "Disable Two-Factor Authentication"
									: "Login Verification Code"
						const description =
							resolvedPurpose === "enable"
								? `Use this code to enable 2 factor authentication to your ${BRAND_NAME} account.`
								: resolvedPurpose === "disable"
									? `Use this code to disable 2 factor authentication to your ${BRAND_NAME} account.`
									: `Use this code to continue logging in to your ${BRAND_NAME} account.`

						if (!mail || !transporter) throw new Error(MAIL_UNAVAILABLE_MESSAGE)
						const logoPath = resolveLogoPath()
						await transporter.sendMail({
							from: mail.resend ? mail.sender : `"${BRAND_NAME}" <${mail.sender}>`,
							to: user.email,
							subject: `${BRAND_NAME} - ${title}`,
							html: `
								<div style="background:#EAFBF1;padding:24px 12px;font-family:Inter,Arial,sans-serif;color:#0A1F19">
									<div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #D4E8DD;border-radius:12px;overflow:hidden">
										<div style="height:4px;background:#0FAA68"></div>
										<div style="padding:24px;border-bottom:1px solid #D4E8DD;text-align:center">
											<img src="cid:invoices-ph-logo" alt="${BRAND_NAME}" width="160" height="49" style="width:160px;height:auto;display:block;margin:0 auto 22px" />
											<h2 style="margin:0 0 6px;font-size:24px;line-height:1.2;color:#0B3C2F;font-family:Parkinsans,Inter,Arial,sans-serif">${title}</h2>
											<p style="margin:0;color:#0A1F19;opacity:.8;font-size:14px">${BRAND_NAME} Security Verification</p>
										</div>
										<div style="padding:24px">
											<p style="margin:0 0 12px">Hello <strong>${user.name ?? user.email}</strong>,</p>
											<p style="margin:0 0 12px">${description}</p>
											<div style="background:#EAFBF1;border:1px solid #D4E8DD;border-radius:10px;padding:16px">
												<p style="margin:0 0 10px;font-weight:700">Verification Code</p>
												<div style="display:inline-block;padding:10px 16px;border:1px solid #D4E8DD;border-radius:8px;font-size:24px;font-weight:700;letter-spacing:4px;background:#fff">
													${otp}
												</div>
												<p style="margin:12px 0 0;color:#0A1F19;opacity:.75;font-size:13px">This code expires in 5 minutes.</p>
											</div>
											<p style="margin:12px 0 0;color:#0A1F19;opacity:.75;font-size:13px;font-style:italic">For your safety, never share this code with anyone.</p>
										</div>
										<div style="padding:20px 24px;border-top:1px solid #D4E8DD;font-size:12px;color:#0A1F19;opacity:.8;text-align:center">
											${BRAND_IDENTITY} • This is an automated message. Please do not reply.
										</div>
									</div>
								</div>
							`,
							// The logo is decoration: without it the code is still sent.
							attachments: logoPath
								? [
										{
											filename: "invoices-ph-logo.png",
											path: logoPath,
											cid: "invoices-ph-logo",
										},
									]
								: [],
						})
					},
				},
			}),
			// API-2: read inline (tests load this file with a fixed import list). Unset = today.
			...(process.env.ENABLE_API_DOCS?.trim().toLowerCase() === "false"
				? []
				: [
						openAPI({
							path: "/reference",
						}),
					]),
		],
	})
}

/**
 * Default Better Auth instance.
 * This is the shared instance used across all apps.
 *
 * Lazy initialization to ensure environment variables are loaded before creating the instance.
 */
let _auth: ReturnType<typeof betterAuth> | null = null

/**
 * Clear the cached auth instance. Call this when configuration changes.
 */
export function clearAuthCache(): void {
	_auth = null
}

export function getAuth(): ReturnType<typeof betterAuth> {
	if (!_auth) {
		_auth = createAuth()
	}
	return _auth!
}

/**
 * Inferred Session type from Better Auth.
 * Export this so web app can use the correct types matching backend config.
 */
type BaseSession = ReturnType<typeof getAuth>["$Infer"]["Session"]
export type Session = Omit<BaseSession, "user" | "session"> & {
	user: BaseSession["user"] &
		WorkspaceAccess & {
			onboardingRequired: boolean
			isOnboardingAdmin: boolean
			canReviewOnboarding: boolean
			/** Present only for dedicated reviewer accounts. */
			canViewSystemData?: boolean
			isPlatformAdmin: boolean
			workspaceAccessUnavailable: boolean
		}
	session: BaseSession["session"] & { activeCompanyId?: string | null }
}
