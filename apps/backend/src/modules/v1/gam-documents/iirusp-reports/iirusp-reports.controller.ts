import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { IiruspReportsService } from "./iirusp-reports.service"

@Controller()
export class IiruspReportsController {
	constructor(private readonly service: IiruspReportsService) {}

	@Implement(v1.iiruspReports.list)
	async list() {
		return implement(v1.iiruspReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.iiruspReports.get)
	async get() {
		return implement(v1.iiruspReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.iiruspReports.create)
	async create() {
		return implement(v1.iiruspReports.create).handler(async ({ input }) => {
			return this.service.createIirusp(input)
		})
	}

	@Implement(v1.iiruspReports.update)
	async update() {
		return implement(v1.iiruspReports.update).handler(async ({ input }) => {
			return this.service.updateIirusp(input)
		})
	}

	@Implement(v1.iiruspReports.delete)
	async remove() {
		return implement(v1.iiruspReports.delete).handler(async ({ input }) => {
			return this.service.removeIirusp(input.id)
		})
	}
}
