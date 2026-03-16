import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RpciReportsService } from "./rpci-reports.service"

@Controller()
export class RpciReportsController {
	constructor(private readonly service: RpciReportsService) {}

	@Implement(v1.rpciReports.list)
	async list() {
		return implement(v1.rpciReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.rpciReports.get)
	async get() {
		return implement(v1.rpciReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.rpciReports.create)
	async create() {
		return implement(v1.rpciReports.create).handler(async ({ input }) => {
			return this.service.createRpci(input)
		})
	}

	@Implement(v1.rpciReports.update)
	async update() {
		return implement(v1.rpciReports.update).handler(async ({ input }) => {
			return this.service.updateRpci(input)
		})
	}

	@Implement(v1.rpciReports.delete)
	async remove() {
		return implement(v1.rpciReports.delete).handler(async ({ input }) => {
			return this.service.removeRpci(input.id)
		})
	}
}
