import {
	HttpException,
	HttpStatus,
	Injectable,
	PayloadTooLargeException,
	UnauthorizedException,
	type CanActivate,
	type ExecutionContext,
} from "@nestjs/common"
import type { UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"

import { BRANCH_DOCUMENT_MAX_BYTES } from "@repo/contracts/branch-requests"

import { UploadBudget } from "../../upload/upload-policy"
import { BranchRequestsService } from "./branch-requests.service"

export const BRANCH_REQUEST_MAX_BYTES = 3 * BRANCH_DOCUMENT_MAX_BYTES + 32_768

/** Authorizes before Multer allocates memory and bounds each instance's active uploads. */
@Injectable()
export class BranchRequestUploadGuard implements CanActivate {
	private readonly active = new Set<string>()
	private readonly budget = new UploadBudget()

	constructor(private readonly service: BranchRequestsService) {}

	async canActivate(context: ExecutionContext) {
		const request = context.switchToHttp().getRequest<Request & { session?: UserSession }>()
		const response = context.switchToHttp().getResponse<Response>()
		const userId = request.session?.user?.id
		if (!userId) throw new UnauthorizedException("Authentication required.")
		await this.service.requireRequester(userId, true)
		const length = Number(request.headers["content-length"] ?? 0)
		if (!Number.isSafeInteger(length) || length < 0 || length > BRANCH_REQUEST_MAX_BYTES)
			throw new PayloadTooLargeException("Each document can be up to 5 MB.")
		this.budget.consume(userId, length)
		if (this.active.size >= 4 || this.active.has(userId))
			throw new HttpException(
				"Another upload is in progress. Try again shortly.",
				HttpStatus.TOO_MANY_REQUESTS
			)
		this.active.add(userId)
		const timeout = setTimeout(() => {
			if (!response.headersSent) response.status(408).end("Upload timed out.")
			request.destroy()
		}, 60_000)
		timeout.unref?.()
		const release = () => {
			clearTimeout(timeout)
			this.active.delete(userId)
		}
		response.once("close", release)
		response.once("finish", release)
		return true
	}
}
