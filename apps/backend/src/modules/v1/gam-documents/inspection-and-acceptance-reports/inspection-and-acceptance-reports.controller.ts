import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from "@nestjs/common"

import { InspectionAndAcceptanceReportsService } from "./inspection-and-acceptance-reports.service"

@Controller({ path: "inspection-and-acceptance-reports", version: "1" })
export class InspectionAndAcceptanceReportsController {
	constructor(private readonly service: InspectionAndAcceptanceReportsService) {}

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
