/**
 * Shared redaction policy (OBS-1, flow F7 in docs/DOMAIN-MODEL.md).
 *
 * Ported from the template's `packages/observability/src/redaction.ts` and
 * extended with accounting's classes: tax identity (TINs), buyer-link tokens,
 * PDF and signed URLs, and money-detail bodies.
 *
 * Every sink (structured logs now; Sentry, PostHog and OTel in OBS-3 to OBS-5)
 * calls these functions, so they can't drift apart. Nothing here runs in
 * default mode: the backend only uses it when `LOG_FORMAT=json`.
 */

export const REDACTED_VALUE = "[redacted]"

/**
 * Field names per class, matched case-insensitively and ignoring `-` and `_`
 * (`session_token`, `sessionToken` and `Session-Token` are one key).
 * `redaction-manifest.json` mirrors this for clients that can't import
 * TypeScript; a test keeps them equal.
 */
export const REDACTION_CLASSES = {
	credential: [
		"password",
		"newPassword",
		"currentPassword",
		"secret",
		"token",
		"apiKey",
		"authorization",
		"cookie",
		"set-cookie",
	],
	session: ["session_token", "sessionToken", "buyerToken", "buyerLinkToken", "x-qlegal-api-key"],
	document_url: ["pdfUrl", "signedUrl", "downloadUrl", "previewUrl", "buyerLinkUrl"],
	tax_identity: ["tin", "tinBranchCode", "buyerTin", "sellerTin"],
	contact: ["email", "phone", "mobile", "address"],
} as const

export type RedactionClass = keyof typeof REDACTION_CLASSES | "money_detail"

/**
 * Request paths (after `/api/v<n>`) whose bodies are money detail: invoice,
 * credit and refund payloads. They are logged only as a byte count.
 */
export const MONEY_DETAIL_PATHS = [
	"/sales-invoice-official-receipt/",
	"/invoice-credits",
	"/einvoice/manual-invoices",
	"/accounting/invoice-pdf",
] as const

function isApplicantDataPath(path: string | undefined): boolean {
	const route = path?.split("?")[0]?.replace(/^\/api\/v\d+/i, "")
	return Boolean(route && /^\/(?:registration|onboarding)(?:\/|$)/i.test(route))
}

function isAuditFilterPath(path: string | undefined) {
	const route = path?.split("?")[0]?.replace(/^\/api\/v\d+/i, "")
	return Boolean(
		route &&
		/^\/(?:accounting-audit-entries\/search|accounting-audit\/(?:export|record-output))\/?$/i.test(
			route
		)
	)
}

function normalizeKey(key: string): string {
	return key.toLowerCase().replace(/[-_]/g, "")
}

export const REDACTED_FIELD_NAMES: readonly string[] = Object.values(REDACTION_CLASSES).flat()

const deniedKeys = new Set(REDACTED_FIELD_NAMES.map(normalizeKey))

/** True when a field name belongs to any redaction class. */
export function isRedactedKey(key: string): boolean {
	return deniedKeys.has(normalizeKey(key))
}

/** Query parameters whose values are credentials or tokens. */
export const REDACTED_QUERY_PARAMS = [
	"token",
	"code",
	"secret",
	"password",
	"access_token",
	"refresh_token",
	"id_token",
	"state",
	"signature",
	"x-amz-signature",
	"x-amz-credential",
	"tin",
	"email",
] as const
const redactedParams = new Set<string>(REDACTED_QUERY_PARAMS.map(name => name.toLowerCase()))

/**
 * Path segments whose next segment is a credential: Better Auth's
 * `/reset-password/<token>`, and buyer links (`/buyer-invoice/<token>`, API
 * `/einvoice/buyer/<token>`).
 */
export const REDACTED_PATH_SEGMENTS = ["reset-password", "buyer-invoice", "buyer"] as const
const pathTokenPattern = new RegExp(`(/(?:${REDACTED_PATH_SEGMENTS.join("|")})/)[^/?#]+`, "gi")

function decodeName(name: string): string {
	try {
		return decodeURIComponent(name).trim().toLowerCase()
	} catch {
		return name.trim().toLowerCase()
	}
}

/**
 * Replaces credential query values and path tokens in a URL. Works on
 * path-relative URLs (`/a/b?c=d`) and absolute ones. Hand-parsed so untouched
 * parameters keep their exact encoding.
 */
export function sanitizeLogUrl(url: string | undefined): string | undefined {
	if (!url) return url
	const queryStart = url.indexOf("?")
	const path = (queryStart === -1 ? url : url.slice(0, queryStart)).replace(
		pathTokenPattern,
		`$1${REDACTED_VALUE}`
	)
	if (queryStart === -1) return path
	const query = url
		.slice(queryStart + 1)
		.split("&")
		.map(pair => {
			if (!pair) return pair
			const separator = pair.indexOf("=")
			const name = separator === -1 ? pair : pair.slice(0, separator)
			return redactedParams.has(decodeName(name)) ? `${name}=${REDACTED_VALUE}` : pair
		})
		.join("&")
	return `${path}?${query}`
}

/** Redacts credential entries of a parsed query object. Returns a copy. */
export function sanitizeLogQuery<T>(query: T): T {
	if (!query || typeof query !== "object" || Array.isArray(query)) return query
	return Object.fromEntries(
		Object.entries(query as Record<string, unknown>).map(([name, value]) => [
			name,
			redactedParams.has(name.trim().toLowerCase()) || isRedactedKey(name) ? REDACTED_VALUE : value,
		])
	) as T
}

/** True when a request path carries money detail (invoice, credit or refund bodies). */
export function isMoneyDetailPath(path: string | undefined): boolean {
	if (!path) return false
	const withoutVersion = path.split("?")[0]!.replace(/^\/api\/v\d+/, "")
	return MONEY_DETAIL_PATHS.some(prefix => withoutVersion.startsWith(prefix))
}

const MAX_DEPTH = 6
const TRUNCATED = "[truncated]"
const URL_KEY = /url|href|referr?er|location|pathname/i

/**
 * Deep copy with every redaction-class key replaced by `[redacted]`, and URL
 * values sanitized. Past {@link MAX_DEPTH} an object becomes `[truncated]`
 * instead of being passed through unread. Never mutates the input.
 */
export function redact<T>(value: T, depth = 0, key?: string): T {
	if (typeof value === "string")
		return (key && URL_KEY.test(key) ? sanitizeLogUrl(value) : value) as T
	if (value === null || typeof value !== "object") return value
	if (depth >= MAX_DEPTH) return TRUNCATED as T
	if (Array.isArray(value)) return value.map(item => redact(item, depth + 1)) as T
	const result: Record<string, unknown> = {}
	for (const [entryKey, inner] of Object.entries(value as Record<string, unknown>)) {
		result[entryKey] = isRedactedKey(entryKey) ? REDACTED_VALUE : redact(inner, depth + 1, entryKey)
	}
	return result as T
}

/**
 * Omit applicant data and email codes. Count bytes for money-detail bodies and
 * redact individual fields on other routes.
 */
export function logBody(path: string | undefined, body: unknown): unknown {
	if (body === undefined || body === null || isApplicantDataPath(path) || isAuditFilterPath(path))
		return undefined
	if (isMoneyDetailPath(path)) {
		const bytes =
			typeof body === "string"
				? Buffer.byteLength(body)
				: Buffer.byteLength(JSON.stringify(body) ?? "")
		return { bytes }
	}
	return redact(body)
}

/** Header map with redaction-class headers replaced. Returns a copy. */
export function redactHeaders(
	headers: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
	if (!headers) return headers
	return Object.fromEntries(
		Object.entries(headers).map(([name, value]) => [
			name,
			isRedactedKey(name) ? REDACTED_VALUE : value,
		])
	)
}

/**
 * A failed database query's message without its bound values. Drizzle puts
 * `params: <values>` on its own line; those values can be tokens or emails.
 */
export function redactSqlParams(text: string): string {
	return text.replace(/^params: .*$/gm, `params: ${REDACTED_VALUE}`)
}
