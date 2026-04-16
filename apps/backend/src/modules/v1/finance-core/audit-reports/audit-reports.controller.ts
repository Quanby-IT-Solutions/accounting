import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { AuditReportsService } from "./audit-reports.service"

@Controller()
export class AuditReportsController {
	constructor(private readonly service: AuditReportsService) {}

	@Implement(v1.auditReports.list)
	async list() {
		return implement(v1.auditReports.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.auditReports.get)
	async get() {
		return implement(v1.auditReports.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.auditReports.create)
	async create() {
		return implement(v1.auditReports.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.auditReports.update)
	async update() {
		return implement(v1.auditReports.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.auditReports.setStatus)
	async setStatus() {
		return implement(v1.auditReports.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input.id, input.status, input.updatedById),
		)
	}

	@Implement(v1.auditReports.delete)
	async remove() {
		return implement(v1.auditReports.delete).handler(async ({ input }) => this.service.remove(input.id))
	}
}
