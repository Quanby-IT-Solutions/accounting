import {
	BadRequestException,
	Body,
	Controller,
	Get,
	Header,
	Param,
	Post,
	StreamableFile,
	UnauthorizedException,
	UploadedFile,
	UseGuards,
	UseInterceptors,
} from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import {
	APPLICANT_DOCUMENT_MAX_BYTES,
	ApplicantApplicationVersionSchema,
	ApplicantDocumentKindSchema,
	ApplicantUserIdSchema,
} from "@repo/contracts/applicant-onboarding"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { v1 } from "@/config/api-versions.config"

import { ApplicantOnboardingUploadGuard } from "./applicant-onboarding-upload.guard"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"

function sessionUserId(session: UserSession | undefined) {
	if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
	return session.user.id
}

@Controller()
export class ApplicantOnboardingController {
	constructor(private readonly service: ApplicantOnboardingService) {}

	@Implement(v1.applicantOnboarding.current)
	current(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.current).handler(() =>
			withHttpErrors(() => this.service.current(sessionUserId(session)))
		)
	}

	@Implement(v1.applicantOnboarding.save)
	save(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.save).handler(({ input }) =>
			withHttpErrors(() => this.service.save(sessionUserId(session), input.version, input.details))
		)
	}

	@Implement(v1.applicantOnboarding.submit)
	submit(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.submit).handler(({ input }) =>
			withHttpErrors(() =>
				this.service.submit(sessionUserId(session), input.version, input.consent)
			)
		)
	}

	@Implement(v1.applicantOnboarding.removeDocument)
	removeDocument(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.removeDocument).handler(({ input }) =>
			withHttpErrors(() =>
				this.service.removeDocument(sessionUserId(session), input.version, input.documentId)
			)
		)
	}

	@Implement(v1.applicantOnboarding.listReview)
	listReview(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.listReview).handler(({ input }) =>
			withHttpErrors(() => this.service.listReview(sessionUserId(session), input?.cursor))
		)
	}

	@Implement(v1.applicantOnboarding.getReview)
	getReview(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.getReview).handler(({ input }) =>
			withHttpErrors(() => this.service.getReview(sessionUserId(session), input.userId))
		)
	}

	@Implement(v1.applicantOnboarding.decide)
	decide(@Session() session: UserSession) {
		return implement(v1.applicantOnboarding.decide).handler(({ input }) =>
			withHttpErrors(() => this.service.decide(sessionUserId(session), input))
		)
	}
}

const fields = z.strictObject({
	kind: ApplicantDocumentKindSchema,
	version: z
		.string()
		.regex(/^[0-9]{1,16}$/)
		.transform(Number)
		.pipe(ApplicantApplicationVersionSchema),
})

@Controller({ path: "onboarding", version: "1" })
export class ApplicantOnboardingDocumentController {
	constructor(private readonly service: ApplicantOnboardingService) {}

	@Post("application/documents")
	@UseGuards(ApplicantOnboardingUploadGuard)
	@UseInterceptors(
		FileInterceptor("file", {
			limits: {
				fileSize: APPLICANT_DOCUMENT_MAX_BYTES,
				files: 1,
				fields: 2,
				fieldNameSize: 32,
				fieldSize: 150,
				headerPairs: 16,
			},
		})
	)
	async upload(
		@Session() session: UserSession,
		@Body() body: unknown,
		@UploadedFile() file: Express.Multer.File
	) {
		const input = fields.safeParse(body)
		if (!input.success)
			throw new BadRequestException("Check the document category and application version.")
		return this.service.upload(sessionUserId(session), input.data.version, input.data.kind, file)
	}

	@Get("applications/:userId/documents/:documentId")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async download(
		@Session() session: UserSession,
		@Param("userId") userId: string,
		@Param("documentId") documentId: string
	) {
		if (!ApplicantUserIdSchema.safeParse(userId).success || !z.uuid().safeParse(documentId).success)
			throw new BadRequestException("Invalid application document.")
		const { bytes, filename } = await this.service.download(
			sessionUserId(session),
			userId,
			documentId
		)
		return new StreamableFile(bytes, {
			type: "application/octet-stream",
			disposition: `attachment; filename="${filename}"`,
			length: bytes.length,
		})
	}
}
