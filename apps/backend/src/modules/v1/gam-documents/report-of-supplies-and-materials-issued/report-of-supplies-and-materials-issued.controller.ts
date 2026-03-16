import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from "@nestjs/common"

import { ReportOfSuppliesAndMaterialsIssuedService } from "./report-of-supplies-and-materials-issued.service"

@Controller({ path: "report-of-supplies-and-materials-issued", version: "1" })
export class ReportOfSuppliesAndMaterialsIssuedController {
	constructor(private readonly service: ReportOfSuppliesAndMaterialsIssuedService) {}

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

	@Get(":id/lines")
	listLines(@Param("id", ParseIntPipe) id: number) {
		return this.service.listLines(id)
	}

	@Post(":id/lines")
	createLine(@Param("id", ParseIntPipe) id: number, @Body() payload: Record<string, unknown>) {
		return this.service.createLine(id, payload)
	}

	@Get("lines/:lineId")
	getLine(@Param("lineId", ParseIntPipe) lineId: number) {
		return this.service.getLine(lineId)
	}

	@Patch("lines/:lineId")
	updateLine(@Param("lineId", ParseIntPipe) lineId: number, @Body() payload: Record<string, unknown>) {
		return this.service.updateLine(lineId, payload)
	}

	@Delete("lines/:lineId")
	removeLine(@Param("lineId", ParseIntPipe) lineId: number) {
		return this.service.removeLine(lineId)
	}

	@Get(":id/recapitulation-supply-rows")
	listRecapitulationSupplyRows(@Param("id", ParseIntPipe) id: number) {
		return this.service.listRecapitulationSupplyRows(id)
	}

	@Post(":id/recapitulation-supply-rows")
	createRecapitulationSupplyRow(@Param("id", ParseIntPipe) id: number, @Body() payload: Record<string, unknown>) {
		return this.service.createRecapitulationSupplyRow(id, payload)
	}

	@Get("recapitulation-supply-rows/:rowId")
	getRecapitulationSupplyRow(@Param("rowId", ParseIntPipe) rowId: number) {
		return this.service.getRecapitulationSupplyRow(rowId)
	}

	@Patch("recapitulation-supply-rows/:rowId")
	updateRecapitulationSupplyRow(@Param("rowId", ParseIntPipe) rowId: number, @Body() payload: Record<string, unknown>) {
		return this.service.updateRecapitulationSupplyRow(rowId, payload)
	}

	@Delete("recapitulation-supply-rows/:rowId")
	removeRecapitulationSupplyRow(@Param("rowId", ParseIntPipe) rowId: number) {
		return this.service.removeRecapitulationSupplyRow(rowId)
	}

	@Get(":id/recapitulation-accounting-rows")
	listRecapitulationAccountingRows(@Param("id", ParseIntPipe) id: number) {
		return this.service.listRecapitulationAccountingRows(id)
	}

	@Post(":id/recapitulation-accounting-rows")
	createRecapitulationAccountingRow(@Param("id", ParseIntPipe) id: number, @Body() payload: Record<string, unknown>) {
		return this.service.createRecapitulationAccountingRow(id, payload)
	}

	@Get("recapitulation-accounting-rows/:rowId")
	getRecapitulationAccountingRow(@Param("rowId", ParseIntPipe) rowId: number) {
		return this.service.getRecapitulationAccountingRow(rowId)
	}

	@Patch("recapitulation-accounting-rows/:rowId")
	updateRecapitulationAccountingRow(@Param("rowId", ParseIntPipe) rowId: number, @Body() payload: Record<string, unknown>) {
		return this.service.updateRecapitulationAccountingRow(rowId, payload)
	}

	@Delete("recapitulation-accounting-rows/:rowId")
	removeRecapitulationAccountingRow(@Param("rowId", ParseIntPipe) rowId: number) {
		return this.service.removeRecapitulationAccountingRow(rowId)
	}
}
