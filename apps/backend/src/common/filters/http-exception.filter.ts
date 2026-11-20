import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from "@nestjs/common"
import { ZodSerializationException } from "nestjs-zod"
import { ZodError } from "zod"

import { describeApiError } from "@/common/security/api-error"
import { publicHttpErrorDetails } from "@/common/security/http-error-details"

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
	private readonly logger = new Logger(HttpExceptionFilter.name)

	catch(exception: unknown, host: ArgumentsHost) {
		const ctx = host.switchToHttp()
		const response = ctx.getResponse()
		const { status, code, message } = describeApiError(exception)

		// Diagnostics stay in the server log; only normalized public reasons are returned.
		if (exception instanceof ZodSerializationException) {
			const zodError = exception.getZodError()
			if (zodError instanceof ZodError) {
				this.logger.error(`ZodSerializationException: ${zodError.message}`)
			}
		} else if (!(exception instanceof HttpException) && status >= 500) {
			this.logger.error(
				`HTTP request failed (${code}): ${message}`,
				exception instanceof Error ? exception.stack : undefined
			)
		}

		// A streaming response may already have started; do not attempt a second body.
		if (response.headersSent) {
			if (!response.writableEnded) response.end()
			return
		}

		const details = publicHttpErrorDetails(exception)

		response.status(status).json({
			success: false,
			error: {
				code,
				message,
				...(details ? { details } : {}),
			},
			timestamp: new Date().toISOString(),
		})
	}
}
