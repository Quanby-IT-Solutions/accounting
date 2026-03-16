import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RegSpiReportsService } from "./reg-spi-reports.service"

@Controller()
export class RegSpiReportsController {
	constructor(private readonly service: RegSpiReportsService) {}

	@Implement(v1.regSpiReports.list)
	async list() {
		return implement(v1.regSpiReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.regSpiReports.get)
	async get() {
		return implement(v1.regSpiReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.regSpiReports.create)
	async create() {
		return implement(v1.regSpiReports.create).handler(async ({ input }) => {
			return this.service.createRegSpi(input)
		})
	}

	@Implement(v1.regSpiReports.update)
	async update() {
		return implement(v1.regSpiReports.update).handler(async ({ input }) => {
			return this.service.updateRegSpi(input)
		})
	}

	@Implement(v1.regSpiReports.delete)
	async remove() {
		return implement(v1.regSpiReports.delete).handler(async ({ input }) => {
			return this.service.removeRegSpi(input.id)
		})
	}
}
