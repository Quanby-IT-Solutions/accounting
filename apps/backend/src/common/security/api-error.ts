import { HttpException, HttpStatus } from "@nestjs/common"

export type PublicApiError = { status: number; code: string; message: string }

const unexpectedMessage =
	"An unexpected error prevented this request from completing. Please retry or contact support."
const databaseUnavailableMessage =
	"The database connection is unavailable. Please try again shortly."
const databaseSetupMessage =
	"The database is missing required application setup. Contact an administrator to check its configuration."
const databaseAccessMessage =
	"The application does not have the required database access. Contact an administrator."

const databaseErrors: Record<string, { status: number; message: string }> = {
	"23505": {
		status: 409,
		message:
			"A record with these details already exists. Use different details or open the existing record.",
	},
	"23503": {
		status: 409,
		message:
			"A related record is missing or is still in use. Review the selected records and try again.",
	},
	"23502": {
		status: 400,
		message: "A required value is missing. Complete all required fields and try again.",
	},
	"23514": {
		status: 400,
		message:
			"One or more values do not meet this record's requirements. Review the entered details and try again.",
	},
	"22P02": {
		status: 400,
		message: "One or more values have an invalid format. Check the entered details and try again.",
	},
	"22003": {
		status: 400,
		message:
			"A numeric value is outside the supported range. Check quantities and amounts and try again.",
	},
	"22007": {
		status: 400,
		message: "A date or time has an invalid format. Review the entered dates and try again.",
	},
	"22008": {
		status: 400,
		message:
			"A date or time is outside the supported range. Review the entered dates and try again.",
	},
	"42P01": { status: 503, message: databaseSetupMessage },
	"42703": { status: 503, message: databaseSetupMessage },
	"42501": { status: 503, message: databaseAccessMessage },
	"40001": {
		status: 409,
		message:
			"Another request changed this record while it was being saved. Reload it and try again.",
	},
	"40P01": {
		status: 409,
		message: "Another request temporarily blocked this change. Please try again.",
	},
	"53300": { status: 503, message: "The database is busy. Please try again shortly." },
	"57014": {
		status: 503,
		message: "The database request was cancelled or took too long. Please try again.",
	},
	"57P01": { status: 503, message: databaseUnavailableMessage },
	"57P02": { status: 503, message: databaseUnavailableMessage },
	"57P03": { status: 503, message: databaseUnavailableMessage },
}

const connectionCodes = new Set([
	"ECONNREFUSED",
	"ECONNRESET",
	"ETIMEDOUT",
	"ENOTFOUND",
	"EAI_AGAIN",
	"EPIPE",
])
const storageAccessErrors = new Set([
	"AccessDenied",
	"InvalidAccessKeyId",
	"SignatureDoesNotMatch",
	"ExpiredToken",
])

const defaultServerErrors: Record<number, { title: RegExp; message: string }> = {
	500: {
		title: /^(?:internal server error(?: exception)?|http exception)$/i,
		message: unexpectedMessage,
	},
	501: {
		title: /^not implemented(?: exception)?$/i,
		message: "This operation is not available on the server. Contact an administrator.",
	},
	502: {
		title: /^bad gateway(?: exception)?$/i,
		message: "A required service returned an invalid response. Please try again shortly.",
	},
	503: {
		title: /^service unavailable(?: exception)?$/i,
		message: "The service is temporarily unavailable. Please try again shortly.",
	},
	504: {
		title: /^gateway timeout(?: exception)?$/i,
		message: "A required service took too long to respond. Please try again shortly.",
	},
}

function read(value: unknown, key: string): unknown {
	if (typeof value !== "object" || value === null) return undefined
	try {
		return (value as Record<string, unknown>)[key]
	} catch {
		return undefined
	}
}

function textProperty(value: unknown, key: string) {
	const property = read(value, key)
	return typeof property === "string" ? property : ""
}

function errorChain(error: unknown) {
	const chain: unknown[] = []
	const pending = [error]
	const visited = new Set<unknown>()
	while (pending.length && chain.length < 16) {
		const current = pending.shift()
		if (!current || visited.has(current)) continue
		visited.add(current)
		chain.push(current)
		pending.push(read(current, "cause"))
		const nested = read(current, "errors")
		if (Array.isArray(nested)) pending.push(...nested.slice(0, 16))
	}
	return chain
}

export function isReadOnlyTransactionError(error: unknown) {
	return errorChain(error).some(current => read(current, "code") === "25006")
}

function publicError(status: number, message: string): PublicApiError {
	return { status, code: HttpStatus[status] ?? `HTTP_${status}`, message }
}

function httpMessage(error: HttpException) {
	const response = error.getResponse()
	const value = typeof response === "string" ? response : read(response, "message")
	const message = Array.isArray(value)
		? value
				.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
				.join("\n")
		: typeof value === "string"
			? value.trim()
			: ""
	return message || error.message
}

/** Describe known failures without exposing database queries, values, or stack traces. */
export function describeApiError(error: unknown): PublicApiError {
	const parserType = read(error, "type")
	const parserStatus = read(error, "status") ?? read(error, "statusCode")
	if (parserType === "entity.parse.failed" && parserStatus === 400) {
		return publicError(400, "The request body contains invalid JSON. Check the submitted data.")
	}
	if (parserType === "entity.too.large" && parserStatus === 413) {
		return publicError(413, "The submitted data is too large. Reduce its size and try again.")
	}

	let fallback: PublicApiError | undefined
	if (error instanceof HttpException) {
		const status = error.getStatus()
		const message = httpMessage(error)
		if (status === 500 && error.name === "ZodSerializationException") {
			return publicError(
				500,
				"The server could not prepare a valid response for this request. Please retry or contact support."
			)
		}
		if (Number.isInteger(status) && status >= 400 && status <= 599) {
			const generic = defaultServerErrors[status]
			if (!generic?.title.test(message)) return publicError(status, message)
			fallback = publicError(status, generic.message)
		}
	}

	const chain = errorChain(error)
	const isDatabase = chain.some(
		item =>
			["DatabaseError", "DrizzleQueryError"].includes(textProperty(item, "name")) ||
			(typeof read(item, "query") === "string" && read(item, "cause") !== undefined) ||
			/^Failed query:/i.test(textProperty(item, "message"))
	)
	for (const item of chain) {
		const code = read(item, "code")
		const name = textProperty(item, "name")
		if (code === "ENOENT" || name === "NoSuchKey" || code === "NoSuchKey") {
			return publicError(
				404,
				"The requested file could not be found. Check the file and try again."
			)
		}
		if (code === "EACCES" || code === "EPERM") {
			return publicError(
				503,
				"The server could not access the required resource. Contact an administrator."
			)
		}
		if (
			storageAccessErrors.has(name) ||
			(typeof code === "string" && storageAccessErrors.has(code))
		) {
			return publicError(
				503,
				"File storage access is unavailable. Contact an administrator to check its configuration."
			)
		}
		if (typeof code === "string") {
			const known = Object.hasOwn(databaseErrors, code) ? databaseErrors[code] : undefined
			if (known) return publicError(known.status, known.message)
			if (/^08[A-Z0-9]{3}$/.test(code)) return publicError(503, databaseUnavailableMessage)
			if (/^28[A-Z0-9]{3}$/.test(code)) return publicError(503, databaseAccessMessage)
			if (connectionCodes.has(code)) {
				return publicError(
					503,
					isDatabase
						? databaseUnavailableMessage
						: code === "ETIMEDOUT"
							? "The request to a required service timed out. Please try again shortly."
							: "A required service could not be reached. Please try again shortly."
				)
			}
		}
		if (
			/^(?:timeout exceeded when trying to connect|Connection terminated unexpectedly|Connection terminated due to connection timeout)$/i.test(
				textProperty(item, "message")
			)
		) {
			return publicError(503, databaseUnavailableMessage)
		}
	}
	return fallback ?? publicError(500, unexpectedMessage)
}
