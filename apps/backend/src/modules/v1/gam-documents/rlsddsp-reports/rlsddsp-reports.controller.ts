import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RlsddspReportsService } from "./rlsddsp-reports.service"

@Controller()
export class RlsddspReportsController {
	constructor(private readonly service: RlsddspReportsService) {}

	@Implement(v1.rlsddspReports.list)
	async list() {
		return implement(v1.rlsddspReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.rlsddspReports.get)
	async get() {
		return implement(v1.rlsddspReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.rlsddspReports.create)
	async create() {
		return implement(v1.rlsddspReports.create).handler(async ({ input }) => {
			return this.service.createRlsddsp(input)
		})
	}

	@Implement(v1.rlsddspReports.update)
	async update() {
		return implement(v1.rlsddspReports.update).handler(async ({ input }) => {
			return this.service.updateRlsddsp(input)
		})
	}

	@Implement(v1.rlsddspReports.delete)
	async remove() {
		return implement(v1.rlsddspReports.delete).handler(async ({ input }) => {
			return this.service.removeRlsddsp(input.id)
		})
	}
}
