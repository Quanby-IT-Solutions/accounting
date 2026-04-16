import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { FundReleasesService } from "./fund-releases.service"

@Controller()
export class FundReleasesController {
	constructor(private readonly service: FundReleasesService) {}

	@Implement(v1.fundReleases.list)
	async list() {
		return implement(v1.fundReleases.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.fundReleases.get)
	async get() {
		return implement(v1.fundReleases.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.fundReleases.create)
	async create() {
		return implement(v1.fundReleases.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.fundReleases.update)
	async update() {
		return implement(v1.fundReleases.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.fundReleases.setStatus)
	async setStatus() {
		return implement(v1.fundReleases.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input.id, input.status, input.updatedById),
		)
	}

	@Implement(v1.fundReleases.delete)
	async remove() {
		return implement(v1.fundReleases.delete).handler(async ({ input }) => this.service.remove(input.id))
	}
}
