import {
	BadRequestException,
	Controller,
	Post,
	Query,
	UploadedFile,
	UseInterceptors,
} from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import type { SourceDocumentOcrType } from "./ocr.types"
import { TextractService } from "./textract.service"

const sourceDocumentTypes = new Set<SourceDocumentOcrType>([
	"invoices",
	"purchase-invoices",
	"receipts",
	"bank-statements",
	"time-sheets",
])

@Controller("ocr")
export class OcrController {
	constructor(private readonly textractService: TextractService) {}

	@Post("source-document")
	@UseInterceptors(
		FileInterceptor("file", {
			limits: { fileSize: 5 * 1024 * 1024 },
			fileFilter: (_request, file, callback) => {
				const accepted =
					["image/jpeg", "image/png", "image/tiff", "application/pdf"].includes(file.mimetype) ||
					/\.(jpe?g|png|tiff?|pdf)$/i.test(file.originalname)
				callback(null, accepted)
			},
		})
	)
	async analyzeSourceDocument(
		@UploadedFile() file: Express.Multer.File,
		@Query("type") type: string,
		@Session() session: UserSession
	) {
		if (!session?.user?.id) throw new BadRequestException("Authentication required.")
		if (!sourceDocumentTypes.has(type as SourceDocumentOcrType)) {
			throw new BadRequestException("Unsupported source document type.")
		}
		if (!file) throw new BadRequestException("Please upload a source document file.")
		return this.textractService.analyze(file, type as SourceDocumentOcrType)
	}
}
