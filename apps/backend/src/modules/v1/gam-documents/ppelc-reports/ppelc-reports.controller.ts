import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from "@nestjs/common"

import { PpelcReportsService } from "./ppelc-reports.service"

@Controller({ path: "ppelc-reports", version: "1" })
export class PpelcReportsController {
	constructor(private readonly service: PpelcReportsService) {}

	@Get()
	list() {
		return this.service.list()
	}

	@Get(":id")
	get(@Param("id", ParseIntPipe) id: number) {
		return this.service.get(id)
	}

	@Post()
	create(@Body() payload: Record<string, unknown>) {
		return this.service.create(payload)
	}

	@Patch(":id")
	update(@Param("id", ParseIntPipe) id: number, @Body() payload: Record<string, unknown>) {
		return this.service.update(id, payload)
	}

	@Delete(":id")
	remove(@Param("id", ParseIntPipe) id: number) {
		return this.service.remove(id)
	}
}
