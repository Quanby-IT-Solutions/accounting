import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { ItrReportsService } from "./itr-reports.service"

@Controller()
export class ItrReportsController {
	constructor(private readonly service: ItrReportsService) {}

	@Implement(v1.itrReports.list)
	async list() {
		return implement(v1.itrReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.itrReports.get)
	async get() {
		return implement(v1.itrReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.itrReports.create)
	async create() {
		return implement(v1.itrReports.create).handler(async ({ input }) => {
			return this.service.createItr(input)
		})
	}

	@Implement(v1.itrReports.update)
	async update() {
		return implement(v1.itrReports.update).handler(async ({ input }) => {
			return this.service.updateItr(input)
		})
	}

	@Implement(v1.itrReports.delete)
	async remove() {
		return implement(v1.itrReports.delete).handler(async ({ input }) => {
			return this.service.removeItr(input.id)
		})
	}
}
