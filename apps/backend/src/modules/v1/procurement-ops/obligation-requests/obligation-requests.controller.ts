import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { ObligationRequestsService } from "./obligation-requests.service"

@Controller()
export class ObligationRequestsController {
	constructor(private readonly service: ObligationRequestsService) {}

	@Implement(v1.obligationRequests.list)
	async list() {
		return implement(v1.obligationRequests.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.obligationRequests.get)
	async get() {
		return implement(v1.obligationRequests.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.obligationRequests.create)
	async create() {
		return implement(v1.obligationRequests.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.obligationRequests.update)
	async update() {
		return implement(v1.obligationRequests.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.obligationRequests.setStatus)
	async setStatus() {
		return implement(v1.obligationRequests.setStatus).handler(async ({ input }) => {
			return this.service.setStatus(input)
		})
	}

	@Implement(v1.obligationRequests.delete)
	async remove() {
		return implement(v1.obligationRequests.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
