import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Param,
	ParseIntPipe,
	Post,
	Query,
	Req,
	Res,
	UnauthorizedException,
	UploadedFile,
	UseInterceptors,
} from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { OCR_INVOICE_PAGE_DENIAL } from "@/common/security/ocr-document-page"
import { RequireOcrDocumentPage } from "@/common/security/require-any-page"

import { ocrRequestId } from "./ocr-request-id"
import { OcrUploadService, type OcrUploadOwner } from "./ocr-upload.service"
import type { SourceDocumentOcrType } from "./ocr.types"
import { MAX_OCR_DOCUMENT_SIZE, OCR_DOCUMENT_TYPES, OCR_MIME_TYPES } from "./ocr.validation"
import { PaddleOcrService } from "./paddleocr.service"

@Controller({ path: "ocr", version: "1" })
export class OcrController {
	constructor(
		private readonly paddleOcrService: PaddleOcrService,
		private readonly uploads: OcrUploadService
	) {}

	private async uploadOwner(session: UserSession): Promise<OcrUploadOwner> {
		if (!session?.user?.id || !session.session?.id)
			throw new UnauthorizedException("Sign in before scanning a document.")
		const actor = await requireCompanyActor(session.user.id)
		return { userId: actor.id, sessionId: session.session.id, companyId: actor.companyId }
	}

	// INV-12, INV-13: an invoice scan needs an invoice entry page; a refusal is
	// audited. Other document types are unchanged. Cancel stays open to the
	// owner, so a scan can always be released.
	@Post("uploads")
	@RequireOcrDocumentPage()
	@AuditPageDenial(OCR_INVOICE_PAGE_DENIAL)
	async createUpload(@Body() body: unknown, @Session() session: UserSession) {
		return this.uploads.create(await this.uploadOwner(session), body)
	}

	@Post("uploads/:id/parts/:index")
	@RequireOcrDocumentPage()
	@AuditPageDenial(OCR_INVOICE_PAGE_DENIAL)
	async uploadPart(
		@Param("id") id: string,
		@Param("index", ParseIntPipe) index: number,
		@Body() body: unknown,
		@Session() session: UserSession
	) {
		return this.uploads.putPart(await this.uploadOwner(session), id, index, body)
	}

	@Delete("uploads/:id")
	async cancelUpload(@Param("id") id: string, @Session() session: UserSession) {
		return this.uploads.cancel(await this.uploadOwner(session), id)
	}

	@Post("uploads/:id/process")
	@RequireOcrDocumentPage()
	@AuditPageDenial(OCR_INVOICE_PAGE_DENIAL)
	async processUpload(
		@Param("id") id: string,
		@Body() body: unknown,
		@Session() session: UserSession,
		@Req() request?: Request,
		@Res({ passthrough: true }) response?: Response
	) {
		const owner = await this.uploadOwner(session)
		return this.withCancellation(
			request,
			response,
			(signal, requestId) => this.uploads.process(owner, id, body, signal, requestId),
			id
		)
	}

	private async withCancellation<T>(
		request: Request | undefined,
		response: Response | undefined,
		work: (signal?: AbortSignal, requestId?: string) => Promise<T>,
		fallbackRequestId?: string
	) {
		if (!request || !response) return work()
		const requestId = ocrRequestId(request.headers?.["x-ocr-request-id"], fallbackRequestId)
		response.setHeader("X-OCR-Request-Id", requestId)
		const controller = new AbortController()
		const cancel = () => {
			if (!response.writableEnded) controller.abort()
		}
		request.once("aborted", cancel)
		response.once("close", cancel)
		if (request.aborted || response.destroyed) controller.abort()
		try {
			return await work(controller.signal, requestId)
		} finally {
			request.off("aborted", cancel)
			response.off("close", cancel)
		}
	}

	@Post("source-document")
	@RequireOcrDocumentPage()
	@AuditPageDenial(OCR_INVOICE_PAGE_DENIAL)
	@UseInterceptors(
		FileInterceptor("file", {
			// Busboy emits partsLimit when the count reaches the budget, including the accepted file.
			limits: { fileSize: MAX_OCR_DOCUMENT_SIZE, files: 1, fields: 0, parts: 2 },
			fileFilter: (_request, file, callback) => {
				if (!OCR_MIME_TYPES.has(file.mimetype)) {
					return callback(
						new BadRequestException("OCR supports JPEG, PNG, TIFF, and single-page PDF files."),
						false
					)
				}
				callback(null, true)
			},
		})
	)
	async analyzeSourceDocument(
		@UploadedFile() file: Express.Multer.File,
		@Query("type") type: string,
		@Session() session: UserSession,
		@Req() request?: Request,
		@Res({ passthrough: true }) response?: Response
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Sign in before scanning a document.")
		if (!OCR_DOCUMENT_TYPES.has(type as SourceDocumentOcrType)) {
			throw new BadRequestException("Unsupported source document type.")
		}
		if (!file) throw new BadRequestException("Please upload a source document file.")
		if (!request || !response)
			return this.paddleOcrService.analyze(file, type as SourceDocumentOcrType)
		return this.withCancellation(request, response, (signal, requestId) =>
			this.paddleOcrService.analyze(file, type as SourceDocumentOcrType, signal, requestId)
		)
	}
}
