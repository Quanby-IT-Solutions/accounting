import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Res } from "@nestjs/common"
import type { Response } from "express"

import { SpcReportsService } from "./spc-reports.service"

@Controller({ path: "spc-reports", version: "1" })
export class SpcReportsController {
	constructor(private readonly service: SpcReportsService) {}

	// GET /spc-reports
	@Get()
	list() {
		return this.service.list()
	}

	// GET /spc-reports/:id
	@Get(":id")
	get(@Param("id", ParseIntPipe) id: number) {
		return this.service.get(id)
	}

	// GET /spc-reports/:id/entries
	@Get(":id/entries")
	getEntries(@Param("id", ParseIntPipe) id: number) {
		return this.service.getEntries(id)
	}

	// GET /spc-reports/:id/export/pdf
	@Get(":id/export/pdf")
	exportPdf(@Param("id", ParseIntPipe) id: number, @Res() res: Response) {
		return this.service.exportPdf(id, res)
	}

	// GET /spc-reports/:id/export/excel
	@Get(":id/export/excel")
	exportExcel(@Param("id", ParseIntPipe) id: number, @Res() res: Response) {
		return this.service.exportExcel(id, res)
	}

	// POST /spc-reports
	@Post()
	create(@Body() payload: Record<string, unknown>) {
		return this.service.create(payload)
	}

	// PATCH /spc-reports/:id
	@Patch(":id")
	update(@Param("id", ParseIntPipe) id: number, @Body() payload: Record<string, unknown>) {
		return this.service.update(id, payload)
	}

	// PATCH /spc-reports/:id/status
	@Patch(":id/status")
	updateStatus(
		@Param("id", ParseIntPipe) id: number,
		@Body() body: { status: string; note?: string },
	) {
		return this.service.updateStatus(id, body.status, body.note)
	}

	// DELETE /spc-reports/:id
	@Delete(":id")
	remove(@Param("id", ParseIntPipe) id: number) {
		return this.service.remove(id)
	}
}