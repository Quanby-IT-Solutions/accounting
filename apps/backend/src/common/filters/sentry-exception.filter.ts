import { ArgumentsHost, Catch } from "@nestjs/common"
import * as Sentry from "@sentry/nestjs"

import { describeApiError } from "@/common/security/api-error"

import { HttpExceptionFilter } from "./http-exception.filter"

/**
 * OBS-3: takes HttpExceptionFilter's APP_FILTER slot only with
 * SENTRY_ENABLED=true. It reports server errors (5xx) to Sentry, tagged with
 * the request ID when LOG_FORMAT=json assigned one, then renders exactly as
 * HttpExceptionFilter does. 4xx client errors are never reported.
 */
@Catch()
export class SentryExceptionFilter extends HttpExceptionFilter {
	catch(exception: unknown, host: ArgumentsHost) {
		const { status } = describeApiError(exception)
		if (status >= 500) {
			const request = host
				.switchToHttp()
				.getRequest<{ id?: unknown; method?: string } | undefined>()
			const requestId =
				typeof request?.id === "string" || typeof request?.id === "number"
					? String(request.id)
					: undefined
			Sentry.captureException(exception, {
				tags: { status_code: String(status), ...(requestId ? { request_id: requestId } : {}) },
			})
		}
		super.catch(exception, host)
	}
}
