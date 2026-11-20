import { HttpException, Logger } from "@nestjs/common"
import { ORPCError } from "@orpc/server"

import { describeApiError } from "./api-error"
import { publicHttpErrorDetails } from "./http-error-details"

const logger = new Logger("ApiError")

/** Use the same public error policy for every oRPC module and the REST API. */
export function toPublicORPCError(error: unknown): ORPCError<string, unknown> {
	if (error instanceof ORPCError) {
		// Some older controllers already convert Nest exceptions. Recover their
		// validation arrays without changing deliberate oRPC codes or error data.
		if (error.cause instanceof HttpException && error.message === error.cause.message) {
			const { message } = describeApiError(error.cause)
			if (message !== error.message) {
				return new ORPCError(error.code, {
					status: error.status,
					message,
					data: error.data,
					defined: error.defined,
					cause: error.cause,
				})
			}
		}
		return error
	}

	const { code, status, message } = describeApiError(error)
	if (status >= 500) {
		logger.error(message, error instanceof Error ? error.stack : undefined)
	}
	const details = publicHttpErrorDetails(error)
	return new ORPCError(code, {
		status,
		message,
		...(details ? { data: { details } } : {}),
		cause: error,
	})
}

/** Preserve useful messages before oRPC replaces unrecognized errors with a generic 500. */
export async function withHttpErrors<T>(operation: () => Promise<T>): Promise<T> {
	try {
		return await operation()
	} catch (error) {
		throw toPublicORPCError(error)
	}
}
