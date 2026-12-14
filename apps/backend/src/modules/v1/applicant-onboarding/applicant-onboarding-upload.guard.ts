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

import { APPLICANT_DOCUMENT_MAX_BYTES } from "@repo/contracts/applicant-onboarding"

import { UploadBudget } from "../../upload/upload-policy"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"

type UploadRequest = Request & { session?: UserSession }

/** Authorize before Multer allocates memory and bound each instance's active uploads. */
@Injectable()
export class ApplicantOnboardingUploadGuard implements CanActivate {
	private readonly activeOwners = new Set<string>()
	private readonly budget = new UploadBudget()

	constructor(private readonly service: ApplicantOnboardingService) {}

	async canActivate(context: ExecutionContext) {
		const request = context.switchToHttp().getRequest<UploadRequest>()
		const response = context.switchToHttp().getResponse<Response>()
		const userId = request.session?.user?.id
		if (!userId) throw new UnauthorizedException("Authentication required.")
		await this.service.assertApplicantCanUpload(userId)
		const length = Number(request.headers["content-length"] ?? 0)
		if (
			!Number.isSafeInteger(length) ||
			length < 0 ||
			length > APPLICANT_DOCUMENT_MAX_BYTES + 16_384
		)
			throw new PayloadTooLargeException("The upload request is too large.")
		this.budget.consume(userId, length)
		if (this.activeOwners.size >= 4 || this.activeOwners.has(userId))
			throw new HttpException(
				"Too many uploads in progress. Try again shortly.",
				HttpStatus.TOO_MANY_REQUESTS
			)
		this.activeOwners.add(userId)
		let aborting = false
		const release = () => {
			if (aborting) return
			clearTimeout(timeout)
			this.activeOwners.delete(userId)
			response.off("close", release)
			response.off("finish", release)
		}
		const timeout = setTimeout(() => {
			aborting = true
			try {
				if (!response.headersSent) response.status(408).end("Upload timed out.")
				request.destroy()
			} finally {
				aborting = false
				release()
			}
		}, 30_000)
		timeout.unref?.()
		response.once("close", release)
		response.once("finish", release)
		return true
	}
}
