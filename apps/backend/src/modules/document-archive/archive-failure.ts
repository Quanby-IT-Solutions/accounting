import {
	invoicePdfFailureCode,
	InvoicePdfTimeoutError,
} from "../v1/sales-invoice-official-receipt/invoice-pdf-job"

/** Where a saved PDF stopped: made, saved to the database, stored as a file, marked ready. */
export type ArchiveStep = "render" | "save" | "upload" | "complete"
/** Only fixed words: never a provider message, address, storage key or record detail (P14). */
export type ArchiveFailure = { step: ArchiveStep; reason: string }

export type DocumentReadFailure =
	| "STORAGE_NOT_FOUND"
	| "STORAGE_ACCESS_DENIED"
	| "STORAGE_TIMEOUT"
	| "STORAGE_UNAVAILABLE"
	| "CONTENT_INTEGRITY_FAILED"

/** Provider messages, URLs and paths must never become API responses or logs. */
export function documentReadFailure(error: unknown): DocumentReadFailure {
	const seen = new Set<object>()
	let current = error
	for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
		if (seen.has(current)) break
		seen.add(current)
		const failure = current as {
			name?: unknown
			code?: unknown
			status?: unknown
			statusCode?: unknown
			$metadata?: { httpStatusCode?: unknown }
			cause?: unknown
		}
		const identifiers = [failure.name, failure.code]
		const status = failure.$metadata?.httpStatusCode ?? failure.statusCode ?? failure.status
		if (
			identifiers.some(
				value => typeof value === "string" && ["NoSuchKey", "NotFound", "ENOENT"].includes(value)
			) ||
			status === 404
		)
			return "STORAGE_NOT_FOUND"
		if (
			identifiers.some(
				value =>
					typeof value === "string" &&
					[
						"AccessDenied",
						"EACCES",
						"EPERM",
						"InvalidAccessKeyId",
						"SignatureDoesNotMatch",
						"ExpiredToken",
					].includes(value)
			) ||
			status === 401 ||
			status === 403
		)
			return "STORAGE_ACCESS_DENIED"
		if (
			identifiers.some(
				value =>
					typeof value === "string" && ["AbortError", "TimeoutError", "ETIMEDOUT"].includes(value)
			) ||
			status === 504
		)
			return "STORAGE_TIMEOUT"
		current = failure.cause
	}
	return "STORAGE_UNAVAILABLE"
}

const DATABASE_ERROR_CODES = new Set([
	"42P01",
	"42703",
	"42501",
	"28P01",
	"28000",
	"3D000",
	"53300",
	"57P01",
	"57P02",
	"57P03",
	"08000",
	"08001",
	"08003",
	"08004",
	"08006",
	"08007",
	"08P01",
	"ECONNREFUSED",
	"ECONNRESET",
	"ENOTFOUND",
	"ETIMEDOUT",
	"EAI_AGAIN",
	"DEPTH_ZERO_SELF_SIGNED_CERT",
	"SELF_SIGNED_CERT_IN_CHAIN",
	"UNABLE_TO_VERIFY_LEAF_SIGNATURE",
	"CERT_HAS_EXPIRED",
	"ERR_TLS_CERT_ALTNAME_INVALID",
])

export function archiveFailureCode(error: unknown): string {
	// Drizzle wraps driver errors in cause. Never log messages, SQL, stack traces,
	// or arbitrary provider-supplied codes, which may contain connection details.
	let current = error
	const seen = new Set<object>()
	for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
		if (seen.has(current)) break
		seen.add(current)
		const { code, cause } = current as { code?: unknown; cause?: unknown }
		if (typeof code === "string" && DATABASE_ERROR_CODES.has(code)) return code
		current = cause
	}
	return "UNKNOWN"
}

export function archiveFailureAction(code: string): string {
	if (code === "42P01" || code === "42703") return "check the document archive schema migration"
	if (code === "42501") return "check document archive database privileges"
	if (code === "28P01" || code === "28000") return "check database authentication"
	if (code.includes("CERT") || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE")
		return "check the configured database TLS certificate"
	return "check database connectivity and availability"
}

/** Errors this pipeline raises with a fixed word as the whole message. */
const PIPELINE_REASONS = new Set([
	"DOCUMENT_JOB_TIMEOUT",
	"DOCUMENT_PDF_INVALID",
	"DOCUMENT_PDF_INTEGRITY",
	"DOCUMENT_STORAGE_UNREADABLE",
])

export function archiveJobFailure(step: ArchiveStep, error: unknown): ArchiveFailure {
	const message = error instanceof Error ? error.message : ""
	if (PIPELINE_REASONS.has(message)) return { step, reason: message }
	if (step === "upload") return { step, reason: documentReadFailure(error) }
	if (step !== "render") return { step, reason: `DATABASE_${archiveFailureCode(error)}` }
	if (
		error instanceof InvoicePdfTimeoutError ||
		(error instanceof Error && error.name === "TimeoutError")
	)
		return { step, reason: "PDF_RENDER_TIMEOUT" }
	return { step, reason: invoicePdfFailureCode(error) ?? "PDF_RENDER_FAILED" }
}

export function archiveJobAction({ reason }: ArchiveFailure): string {
	if (reason === "PDF_BROWSER_UNAVAILABLE")
		return "install Chromium on this server, or set INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH"
	if (reason === "PDF_LOGO_UNREADABLE")
		return "check that this server can read the company logo from file storage"
	if (reason === "PDF_LOGO_BLOCKED")
		return "check the company logo address and INVOICE_PDF_ASSET_ORIGINS"
	if (reason.endsWith("_TIMEOUT")) return "check this server's load and its file storage connection"
	if (reason.startsWith("STORAGE_") || reason === "DOCUMENT_STORAGE_UNREADABLE")
		return "check this server's file storage settings"
	if (reason.startsWith("DATABASE_")) return archiveFailureAction(reason.slice("DATABASE_".length))
	return "check the saved document and this server's PDF renderer"
}
