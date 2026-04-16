import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { ExpenditureReportsService } from "./expenditure-reports.service"

@Controller()
export class ExpenditureReportsController {
	constructor(private readonly service: ExpenditureReportsService) {}

	@Implement(v1.expenditureReports.list)
	async list() {
		return implement(v1.expenditureReports.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.expenditureReports.get)
	async get() {
		return implement(v1.expenditureReports.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.expenditureReports.create)
	async create() {
		return implement(v1.expenditureReports.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.expenditureReports.update)
	async update() {
		return implement(v1.expenditureReports.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.expenditureReports.setStatus)
	async setStatus() {
		return implement(v1.expenditureReports.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input.id, input.status, input.updatedById),
		)
	}

	@Implement(v1.expenditureReports.delete)
	async remove() {
		return implement(v1.expenditureReports.delete).handler(async ({ input }) => this.service.remove(input.id))
	}
}
