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
	UploadedFiles,
	UseGuards,
	UseInterceptors,
} from "@nestjs/common"
import { FileFieldsInterceptor } from "@nestjs/platform-express"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import {
	BRANCH_DOCUMENT_MAX_BYTES,
	BranchDocumentKindSchema,
	BranchRequestInputSchema,
} from "@repo/contracts/branch-requests"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { BranchRequestUploadGuard } from "./branch-request-upload.guard"
import { BranchRequestsService, type BranchRequestFiles } from "./branch-requests.service"

const audit = { module: "setup", entityName: "Branch request" }

function sessionUserId(session: UserSession | undefined) {
	if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
	return session.user.id
}

function parseRequest(body: unknown) {
	let request: unknown
	try {
		request = JSON.parse(String((body as { request?: unknown } | undefined)?.request))
	} catch {
		throw new BadRequestException("The branch details are missing.")
	}
	const input = BranchRequestInputSchema.safeParse(request)
	if (!input.success)
		throw new BadRequestException(
			input.error.issues[0]?.message ?? "Check the branch details and try again."
		)
	return input.data
}

@Controller()
export class BranchRequestsController {
	constructor(private readonly service: BranchRequestsService) {}

	@Implement(v1.branchRequests.list)
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(audit)
	list(@Session() session: UserSession) {
		return implement(v1.branchRequests.list).handler(() =>
			withHttpErrors(() => this.service.list(sessionUserId(session)))
		)
	}

	@Implement(v1.branchRequests.cancel)
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(audit)
	cancel(@Session() session: UserSession) {
		return implement(v1.branchRequests.cancel).handler(({ input }) =>
			withHttpErrors(() => this.service.cancel(sessionUserId(session), input.id, input.version))
		)
	}

	@Implement(v1.branchRequests.listReview)
	listReview(@Session() session: UserSession) {
		return implement(v1.branchRequests.listReview).handler(({ input }) =>
			withHttpErrors(() => this.service.listReview(sessionUserId(session), input))
		)
	}

	@Implement(v1.branchRequests.decide)
	decide(@Session() session: UserSession) {
		return implement(v1.branchRequests.decide).handler(({ input }) =>
			withHttpErrors(() => this.service.decide(sessionUserId(session), input))
		)
	}
}

@Controller({ version: "1" })
export class BranchRequestDocumentsController {
	constructor(private readonly service: BranchRequestsService) {}

	@Post("branch-requests")
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(audit)
	@UseGuards(BranchRequestUploadGuard)
	@UseInterceptors(
		FileFieldsInterceptor(
			BranchDocumentKindSchema.options.map(name => ({ name, maxCount: 1 })),
			{
				limits: {
					fileSize: BRANCH_DOCUMENT_MAX_BYTES,
					files: 3,
					fields: 1,
					fieldNameSize: 32,
					fieldSize: 8_192,
					headerPairs: 16,
				},
			}
		)
	)
	submit(
		@Session() session: UserSession,
		@Body() body: unknown,
		@UploadedFiles() uploaded: Record<string, Express.Multer.File[]> | undefined
	) {
		const files: BranchRequestFiles = {}
		for (const kind of BranchDocumentKindSchema.options) files[kind] = uploaded?.[kind]?.[0]
		return this.service.submit(sessionUserId(session), parseRequest(body), files)
	}

	@Get("branch-requests/:id/documents/:documentId")
	@RequireAnyPage("/accounting/company-profile")
	@AuditPageDenial(audit)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	ownDocument(
		@Session() session: UserSession,
		@Param("id") id: string,
		@Param("documentId") documentId: string
	) {
		return this.file(session, id, documentId, false)
	}

	@Get("onboarding/branch-requests/:id/documents/:documentId")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	reviewDocument(
		@Session() session: UserSession,
		@Param("id") id: string,
		@Param("documentId") documentId: string
	) {
		return this.file(session, id, documentId, true)
	}

	private async file(session: UserSession, id: string, documentId: string, reviewer: boolean) {
		if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(documentId).success)
			throw new BadRequestException("Invalid branch document.")
		const { bytes, filename } = await this.service.download(
			sessionUserId(session),
			id,
			documentId,
			reviewer
		)
		return new StreamableFile(bytes, {
			type: "application/octet-stream",
			disposition: `attachment; filename="${filename}"`,
			length: bytes.length,
		})
	}
}
