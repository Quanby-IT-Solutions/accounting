import { createEnv } from "@t3-oss/env-core"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { openAPI, twoFactor } from "better-auth/plugins"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import nodemailer from "nodemailer"
import { z } from "zod"

import { createDBClient } from "@repo/db/client"
import { accounts, sessions, twoFactors, users, verifications } from "@repo/db/schema"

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
	const db = createDBClient()
	const resolveLogoPath = () => {
		if (process.env.LOGO_PATH) {
			return process.env.LOGO_PATH
		}

		const candidates = [
			resolve(process.cwd(), "apps/web/public/pcic.png"),
			resolve(process.cwd(), "../../apps/web/public/pcic.png"),
		]

		return candidates.find(candidate => existsSync(candidate)) ?? candidates[0]
	}

	const emailUser = process.env.EMAIL_USER || "software@quanbyit.com"
	const emailPass = process.env.EMAIL_PASS || "mwoc nbgx icmd ttds"
	const transporter = nodemailer.createTransport({
		service: "Gmail",
		host: "smtp.gmail.com",
		secure: true,
		auth: {
			user: emailUser,
			pass: emailPass,
		},
	})

	return betterAuth({
		database: drizzleAdapter(db, {
			provider: "pg",
			schema: {
				users,
				sessions,
				accounts,
				verifications,
				twoFactors,
			},
			usePlural: true,
		}),
		basePath: AUTH_BASE_PATH,
		secret: authEnv.BETTER_AUTH_SECRET,
		emailAndPassword: {
			enabled: true,
			requireEmailVerification: false,
		},
		socialProviders: {
			google: {
				prompt: "select_account",
				clientId: authEnv.GOOGLE_CLIENT_ID as string,
				clientSecret: authEnv.GOOGLE_CLIENT_SECRET as string,
			},
		},
		user: {
			additionalFields: {
				role: {
					type: "string",
					required: false,
					defaultValue: "enduser",
					input: true,
				},
				firstname: {
					type: "string",
					required: false,
				},
				lastname: {
					type: "string",
					required: false,
				},
			},
		},
		session: {
			updateAge: 24 * 60 * 60, // 24 hours
			expiresIn: 7 * 24 * 60 * 60, // 7 days
		},
		trustedOrigins: authEnv.BETTER_AUTH_TRUSTED_ORIGINS?.split(",") ?? [],
		plugins: [
			twoFactor({
				skipVerificationOnEnable: true,
				otpOptions: {
					period: 5,
					digits: 6,
					sendOTP: async ({ user, otp }, ctx) => {
						const body = (ctx?.body as Record<string, unknown> | undefined) ?? {}
						const rawPurpose = typeof body.purpose === "string" ? body.purpose : undefined
						const purpose = rawPurpose === "enable" || rawPurpose === "disable" || rawPurpose === "login" ? rawPurpose : null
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
								? "Use this code to enable 2 factor authentication to your PCIC PSMS account."
								: resolvedPurpose === "disable"
									? "Use this code to disable 2 factor authentication to your PCIC PSMS account."
									: "Use this code to continue logging in to your PCIC PSMS account."

						await transporter.sendMail({
							from: `"PCIC PSMS" <${emailUser}>`,
							to: user.email,
							subject: `PCIC PSMS - ${title}`,
							html: `
								<div style="background:#f7f8f8;padding:24px 12px;font-family:'Open Sans',Arial,sans-serif;color:#0f1419">
									<div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e1eaef;border-radius:12px;overflow:hidden">
										<div style="height:4px;background:#ff8b1f"></div>
										<div style="padding:24px;border-bottom:1px solid #e1eaef;text-align:center">
											<img src="cid:pcic-logo" alt="PCIC Logo" style="width:56px;height:56px;border-radius:10px;display:block;margin:0 auto 12px" />
											<h2 style="margin:0 0 6px;font-size:24px;line-height:1.2">${title}</h2>
											<p style="margin:0;color:#0f1419;opacity:.8;font-size:14px">PCIC PSMS Security Verification</p>
										</div>
										<div style="padding:24px">
											<p style="margin:0 0 12px">Hello <strong>${user.name ?? user.email}</strong>,</p>
											<p style="margin:0 0 12px">${description}</p>
											<div style="background:#f7f8f8;border:1px solid #e1eaef;border-radius:10px;padding:16px">
												<p style="margin:0 0 10px;font-weight:700">Verification Code</p>
												<div style="display:inline-block;padding:10px 16px;border:1px solid #d1d5db;border-radius:8px;font-size:24px;font-weight:700;letter-spacing:4px;background:#fff">
													${otp}
												</div>
												<p style="margin:12px 0 0;color:#0f1419;opacity:.75;font-size:13px">This code expires in 5 minutes.</p>
											</div>
											<p style="margin:12px 0 0;color:#0f1419;opacity:.75;font-size:13px;font-style:italic">For your safety, never share this code with anyone.</p>
										</div>
										<div style="padding:20px 24px;border-top:1px solid #e1eaef;font-size:12px;color:#0f1419;opacity:.8;text-align:center">
											PCIC PSMS • This is an automated message. Please do not reply.
										</div>
									</div>
								</div>
							`,
							attachments: [
								{
									filename: "pcic-logo.png",
									path: resolveLogoPath(),
									cid: "pcic-logo",
								},
							],
						})
					},
				},
			}),
			openAPI({
				path: "/reference",
			}),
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
export type Session = ReturnType<typeof getAuth>["$Infer"]["Session"]
