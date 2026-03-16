import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { PropertyTransferReportsService } from "./property-transfer-reports.service"

@Controller()
export class PropertyTransferReportsController {
	constructor(private readonly service: PropertyTransferReportsService) {}

	@Implement(v1.propertyTransferReports.list)
	async list() {
		return implement(v1.propertyTransferReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.propertyTransferReports.get)
	async get() {
		return implement(v1.propertyTransferReports.get).handler(async ({ input }) => {
			return this.service.get(Number(input.id))
		})
	}

	@Implement(v1.propertyTransferReports.create)
	async create() {
		return implement(v1.propertyTransferReports.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.propertyTransferReports.update)
	async update() {
		return implement(v1.propertyTransferReports.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.propertyTransferReports.delete)
	async remove() {
		return implement(v1.propertyTransferReports.delete).handler(async ({ input }) => {
			return this.service.remove(Number(input.id))
		})
	}
}
