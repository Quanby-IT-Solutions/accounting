import { HttpException, HttpStatus } from "@nestjs/common"
import { STATUS_CODES } from "node:http"
import type { NextFunction, Request, Response } from "express"

/**
 * Opt-in JSON body for malformed or oversized requests (API-3). Adapted from
 * the template's `common/filters/client-request-error.ts`.
 *
 * `CLIENT_ERROR_JSON` unset (default): not registered. Body-parser errors keep
 * today's path and response. With `CLIENT_ERROR_JSON=true`, an Express error
 * handler right after the body parsers (slot ⑦) answers body-parser client
 * errors with the standard `{ statusCode, code, message }` body: a fixed
 * message, never the parser's message or stack. Every other error, including
 * unknown server errors, goes on to `http-exception.filter.ts` unchanged.
 */
const BODY_PARSER_CLIENT_TYPES: ReadonlySet<string> = new Set([
	"entity.too.large",
	"entity.parse.failed",
	"encoding.unsupported",
	"charset.unsupported",
	"request.size.invalid",
	"request.aborted",
	"entity.verify.failed",
	"parameters.too.many",
	"querystring.parse.rangeError",
])

const MESSAGE_BY_STATUS: Readonly<Partial<Record<number, string>>> = {
	[HttpStatus.BAD_REQUEST]: "Malformed request body",
	[HttpStatus.PAYLOAD_TOO_LARGE]: "Request body too large",
	[HttpStatus.UNSUPPORTED_MEDIA_TYPE]: "Unsupported request encoding",
}

export function isClientErrorJsonEnabled(value: string | undefined): boolean {
	return value?.trim().toLowerCase() === "true"
}

/** A body-parser client error: 4xx status plus a known parser type or `expose: true`. */
export function readClientRequestError(
	exception: unknown
): { status: number; type: string | undefined } | null {
	if (exception instanceof HttpException || typeof exception !== "object" || exception === null)
		return null
	const record = exception as Record<string, unknown>
	const raw = record.status ?? record.statusCode
	const status = typeof raw === "number" && Number.isInteger(raw) ? raw : null
	if (status === null || status < 400 || status > 499) return null
	const type = typeof record.type === "string" ? record.type : undefined
	if (record.expose !== true && !(type && BODY_PARSER_CLIENT_TYPES.has(type))) return null
	return { status, type }
}

export function clientRequestErrorBody(status: number): {
	statusCode: number
	code: string
	message: string
} {
	const enumName = HttpStatus[status as HttpStatus]
	return {
		statusCode: status,
		code: typeof enumName === "string" ? enumName : `HTTP_${status}`,
		message: MESSAGE_BY_STATUS[status] ?? STATUS_CODES[status] ?? "Client error",
	}
}

/** Slot ⑦ error middleware, registered only when CLIENT_ERROR_JSON=true. */
export function clientRequestErrorHandler(
	error: unknown,
	_req: Request,
	res: Response,
	next: NextFunction
): void {
	const clientError = readClientRequestError(error)
	if (!clientError || res.headersSent) return next(error)
	res.status(clientError.status).json(clientRequestErrorBody(clientError.status))
}
