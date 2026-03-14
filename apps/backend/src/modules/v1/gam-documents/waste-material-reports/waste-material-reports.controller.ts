import {
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseIntPipe,
	Patch,
	Post,
	Res,
	StreamableFile,
} from "@nestjs/common"
import type { Response } from "express"

import { WasteMaterialReportsService } from "./waste-material-reports.service"

@Controller({ path: "waste-material-reports", version: "1" })
export class WasteMaterialReportsController {
	constructor(private readonly service: WasteMaterialReportsService) {}

	// GET /waste-material-reports → list all with items
	@Get()
	list() {
		return this.service.list()
	}

	// GET /waste-material-reports/:id → single report with items
	@Get(":id")
	get(@Param("id", ParseIntPipe) id: number) {
		return this.service.get(id)
	}

	// GET /waste-material-reports/:id/items → items only
	@Get(":id/items")
	getItems(@Param("id", ParseIntPipe) id: number) {
		return this.service.getItems(id)
	}

	// GET /waste-material-reports/:id/export/pdf
	@Get(":id/export/pdf")
	async exportPdf(@Param("id", ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
		const { buffer, filename } = await this.service.exportPdf(id)
		res.setHeader("Content-Type", "application/pdf")
		res.setHeader("Content-Disposition", `attachment; filename=\"${filename}\"`)
		return new StreamableFile(buffer)
	}

	// GET /waste-material-reports/:id/export/xlsx
	@Get(":id/export/xlsx")
	async exportXlsx(@Param("id", ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
		const { buffer, filename } = await this.service.exportXlsx(id)
		res.setHeader(
			"Content-Type",
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		)
		res.setHeader("Content-Disposition", `attachment; filename=\"${filename}\"`)
		return new StreamableFile(buffer)
	}

	// POST /waste-material-reports → create report + optional items
	// Body: { wmrNo, schoolStorageName, reportDate, sourceProcess, wasteType,
	//         quantity, assessedValue, disposition, referenceDoc, status,
	//         items: [{ item, quantity, description, recordOfSales,
	//                   officialReceiptNo, saleDate, amount }] }
	@Post()
	create(@Body() payload: Record<string, unknown>) {
		return this.service.create(payload)
	}

	// PATCH /waste-material-reports/:id → update report fields + replace items
	@Patch(":id")
	update(@Param("id", ParseIntPipe) id: number, @Body() payload: Record<string, unknown>) {
		return this.service.update(id, payload)
	}

	// PATCH /waste-material-reports/:id/status → workflow status transition
	// Body: { status: "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled", note?: string }
	@Patch(":id/status")
	updateStatus(
		@Param("id", ParseIntPipe) id: number,
		@Body() body: { status: string; note?: string },
	) {
		return this.service.updateStatus(id, body.status, body.note)
	}

	// DELETE /waste-material-reports/:id
	@Delete(":id")
	remove(@Param("id", ParseIntPipe) id: number) {
		return this.service.remove(id)
	}
}