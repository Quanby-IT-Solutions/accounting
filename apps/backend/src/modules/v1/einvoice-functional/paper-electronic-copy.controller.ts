import { Controller, Get, Header, Param, ParseIntPipe, StreamableFile } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"

import {
	PAPER_COPY_REPORT_PAGES,
	PaperElectronicCopyService,
} from "./paper-electronic-copy.service"

@Controller({ path: "einvoice/downtime-paper-invoices", version: "1" })
@RequireAnyPage(...PAPER_COPY_REPORT_PAGES)
export class PaperElectronicCopyController {
	constructor(private readonly copies: PaperElectronicCopyService) {}

	@Get(":id/copy")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async copy(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const file = await this.copies.getCopy(id, session?.user?.id)
		return new StreamableFile(file.bytes, {
			type: "application/pdf",
			disposition: `inline; filename="${file.filename}"`,
			length: file.bytes.length,
		})
	}
}
