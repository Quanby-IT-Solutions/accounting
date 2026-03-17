import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { PpelcReportsService } from "./ppelc-reports.service"

@Controller()
export class PpelcReportsController {
	constructor(private readonly service: PpelcReportsService) {}

	@Implement(v1.ppelcReports.list)
	async list() {
		return implement(v1.ppelcReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.ppelcReports.get)
	async get() {
		return implement(v1.ppelcReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.ppelcReports.create)
	async create() {
		return implement(v1.ppelcReports.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.ppelcReports.update)
	async update() {
		return implement(v1.ppelcReports.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.ppelcReports.delete)
	async remove() {
		return implement(v1.ppelcReports.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
