import { HttpException, HttpStatus } from "@nestjs/common"

/** The same error applies to every address, including addresses with no account. */
export class PasswordResetRateLimitException extends HttpException {
	constructor(readonly retryAfterSeconds: number) {
		super("Too many password reset requests. Please try again later.", HttpStatus.TOO_MANY_REQUESTS)
	}
}
