type DeploymentEnvironment = Readonly<Record<string, string | undefined>>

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
	const host = environment.SMTP_HOST?.trim()
	if (!host || !sender) return null
	if (!/^[a-zA-Z0-9.:[\]_-]+$/.test(host)) throw new Error("Invalid SMTP_HOST")
	const secure = environment.SMTP_SECURE || "false"
	if (secure !== "true" && secure !== "false") throw new Error("Invalid SMTP_SECURE")
	const port = Number(environment.SMTP_PORT || (secure === "true" ? "465" : "25"))
	if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SMTP_PORT")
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
