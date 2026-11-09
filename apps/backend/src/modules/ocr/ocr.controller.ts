import {
	BadRequestException,
	Controller,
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

import type { SourceDocumentOcrType } from "./ocr.types"
import { MAX_OCR_DOCUMENT_SIZE, OCR_DOCUMENT_TYPES, OCR_MIME_TYPES } from "./ocr.validation"
import { PaddleOcrService } from "./paddleocr.service"

@Controller({ path: "ocr", version: "1" })
export class OcrController {
	constructor(private readonly paddleOcrService: PaddleOcrService) {}

	@Post("source-document")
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
		const controller = new AbortController()
		const cancel = () => {
			if (!response.writableEnded) controller.abort()
		}
		request.once("aborted", cancel)
		response.once("close", cancel)
		if (request.aborted) controller.abort()
		try {
			return await this.paddleOcrService.analyze(
				file,
				type as SourceDocumentOcrType,
				controller.signal
			)
		} finally {
			request.off("aborted", cancel)
			response.off("close", cancel)
		}
	}
}
