type DeploymentEnvironment = Readonly<Record<string, string | undefined>>

export const ACCOUNTING_AUTH_COOKIE_PREFIX = "quanby-accounting"

function isOnPremise(environment: DeploymentEnvironment): boolean {
	const mode = environment.DEPLOYMENT_MODE || "cloud"
	if (mode !== "cloud" && mode !== "onpremise") throw new Error("Invalid DEPLOYMENT_MODE")
	return mode === "onpremise"
}

/** Only the explicit on-premise mode may use HTTP session cookies. */
export function getAuthDeploymentSettings(environment: DeploymentEnvironment) {
	if (!isOnPremise(environment)) return { onPremise: false as const }
	let origin: URL
	try {
		origin = new URL(environment.FRONTEND_URL || "")
	} catch {
		throw new Error("On-premise authentication requires a valid FRONTEND_URL origin")
	}
	if (
		!["http:", "https:"].includes(origin.protocol) ||
		origin.username ||
		origin.password ||
		origin.pathname !== "/" ||
		origin.search ||
		origin.hash
	) {
		throw new Error("On-premise FRONTEND_URL must be an HTTP or HTTPS origin")
	}
	return {
		onPremise: true as const,
		frontendOrigin: origin.origin,
		useSecureCookies: origin.protocol === "https:",
	}
}

/** Keep every Better Auth cookie separate from other apps on the same host. */
/**
 * AUTH-2: which address Better Auth uses for sign-in rate limits and
 * security events. `legacy` (default) keeps today's behaviour: the leftmost
 * `X-Forwarded-For`, then `X-Real-IP`, then `CF-Connecting-IP`, and Better
 * Auth's default address headers. `trusted` uses only
 * `x-auth-client-address`, which the backend stamps from `req.ip` (resolved
 * under `TRUSTED_PROXY_CIDRS`) after dropping any inbound value.
 */
export const AUTH_CLIENT_ADDRESS_HEADER = "x-auth-client-address"
export type AuthClientAddressMode = "legacy" | "trusted"

export function getAuthClientAddressMode(environment: {
	AUTH_CLIENT_ADDRESS_MODE?: string
}): AuthClientAddressMode {
	return environment.AUTH_CLIENT_ADDRESS_MODE?.trim().toLowerCase() === "trusted"
		? "trusted"
		: "legacy"
}

export function getAuthCookieSettings(environment: DeploymentEnvironment) {
	const deployment = getAuthDeploymentSettings(environment)
	return {
		cookiePrefix: ACCOUNTING_AUTH_COOKIE_PREFIX,
		...(deployment.onPremise ? { useSecureCookies: deployment.useSecureCookies } : {}),
	}
}

interface MailDeliveryConfiguration {
	sender: string
	transport: {
		service?: string
		host: string
		port?: number
		secure: boolean
		auth?: { user: string; pass: string }
		connectionTimeout?: number
		greetingTimeout?: number
		socketTimeout?: number
	}
}

/** No transporter is created in on-premise mode until an SMTP host is explicit. */
export function getMailDeliveryConfiguration(
	environment: DeploymentEnvironment
): MailDeliveryConfiguration | null {
	const onPremise = isOnPremise(environment)
	const sender = environment.EMAIL_USER?.trim()
	const password = environment.EMAIL_PASS
	if (!onPremise) {
		if (!sender || !password) return null
		return {
			sender,
			transport: {
				service: "Gmail",
				host: "smtp.gmail.com",
				secure: true,
				auth: { user: sender, pass: password },
			},
		}
	}
	// Root-profile aliases override SMTP_* only as a group when a host is explicit.
	// Empty Compose aliases must preserve an existing backend SMTP configuration.
	const smtpPrefix = environment.HYBRID_SMTP_HOST?.trim() ? "HYBRID_SMTP" : "SMTP"
	const host = environment[`${smtpPrefix}_HOST`]?.trim()
	if (!host || !sender) return null
	if (!/^[a-zA-Z0-9.:[\]_-]+$/.test(host)) throw new Error(`Invalid ${smtpPrefix}_HOST`)
	const secure = environment[`${smtpPrefix}_SECURE`] || "false"
	if (secure !== "true" && secure !== "false") throw new Error(`Invalid ${smtpPrefix}_SECURE`)
	const port = Number(environment[`${smtpPrefix}_PORT`] || (secure === "true" ? "465" : "25"))
	if (!Number.isInteger(port) || port < 1 || port > 65535)
		throw new Error(`Invalid ${smtpPrefix}_PORT`)
	return {
		sender,
		transport: {
			host,
			port,
			secure: secure === "true",
			...(password ? { auth: { user: sender, pass: password } } : {}),
			connectionTimeout: 5_000,
			greetingTimeout: 5_000,
			socketTimeout: 10_000,
		},
	}
}

export const MAIL_UNAVAILABLE_MESSAGE =
	"Mail delivery is unavailable. Configure email credentials or an on-premise SMTP server."
