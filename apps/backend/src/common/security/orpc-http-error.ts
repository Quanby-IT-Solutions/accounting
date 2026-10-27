import { HttpException } from "@nestjs/common"
import { ORPCError } from "@orpc/server"

/** Preserve deliberate API rejections inside oRPC, which otherwise treats Nest errors as 500s. */
export async function withHttpErrors<T>(operation: () => Promise<T>): Promise<T> {
	try {
		return await operation()
	} catch (error) {
		if (error instanceof HttpException) {
			const code = {
				400: "BAD_REQUEST",
				401: "UNAUTHORIZED",
				403: "FORBIDDEN",
				404: "NOT_FOUND",
				409: "CONFLICT",
				429: "TOO_MANY_REQUESTS",
				503: "SERVICE_UNAVAILABLE",
			}[error.getStatus()]
			if (code) throw new ORPCError(code, { status: error.getStatus(), message: error.message })
		}
		throw error
	}
}
