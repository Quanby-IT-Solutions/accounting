import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { SplcReportsService } from "./splc-reports.service"

@Controller()
export class SplcReportsController {
	constructor(private readonly service: SplcReportsService) {}

	@Implement(v1.splcReports.list)
	async list() {
		return implement(v1.splcReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.splcReports.get)
	async get() {
		return implement(v1.splcReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.splcReports.create)
	async create() {
		return implement(v1.splcReports.create).handler(async ({ input }) => {
			return this.service.createSplc(input)
		})
	}

	@Implement(v1.splcReports.update)
	async update() {
		return implement(v1.splcReports.update).handler(async ({ input }) => {
			return this.service.updateSplc(input)
		})
	}

	@Implement(v1.splcReports.delete)
	async remove() {
		return implement(v1.splcReports.delete).handler(async ({ input }) => {
			return this.service.removeSplc(input.id)
		})
	}
}
