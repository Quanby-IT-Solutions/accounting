import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RspiReportsService } from "./rspi-reports.service"

@Controller()
export class RspiReportsController {
	constructor(private readonly service: RspiReportsService) {}

	@Implement(v1.rspiReports.list)
	async list() {
		return implement(v1.rspiReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.rspiReports.get)
	async get() {
		return implement(v1.rspiReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.rspiReports.create)
	async create() {
		return implement(v1.rspiReports.create).handler(async ({ input }) => {
			return this.service.createRspi(input)
		})
	}

	@Implement(v1.rspiReports.update)
	async update() {
		return implement(v1.rspiReports.update).handler(async ({ input }) => {
			return this.service.updateRspi(input)
		})
	}

	@Implement(v1.rspiReports.delete)
	async remove() {
		return implement(v1.rspiReports.delete).handler(async ({ input }) => {
			return this.service.removeRspi(input.id)
		})
	}
}
