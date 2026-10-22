import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { SalesReturnsService } from "./sales-returns.service"

@Controller()
@PlatformAdministration()
export class SalesReturnsController {
	constructor(private readonly service: SalesReturnsService) {}

	@Implement(v1.salesReturns.list)
	async list() {
		return implement(v1.salesReturns.list).handler(async ({ input }) =>
			this.service.list(input ?? {})
		)
	}

	@Implement(v1.salesReturns.get)
	async get() {
		return implement(v1.salesReturns.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.salesReturns.request)
	async request() {
		return implement(v1.salesReturns.request).handler(async ({ input }) =>
			this.service.request(input)
		)
	}

	@Implement(v1.salesReturns.update)
	async update() {
		return implement(v1.salesReturns.update).handler(async ({ input }) =>
			this.service.update(input)
		)
	}

	@Implement(v1.salesReturns.approve)
	async approve() {
		return implement(v1.salesReturns.approve).handler(async ({ input }) =>
			this.service.approve(input)
		)
	}

	@Implement(v1.salesReturns.reject)
	async reject() {
		return implement(v1.salesReturns.reject).handler(async ({ input }) =>
			this.service.reject(input)
		)
	}

	@Implement(v1.salesReturns.post)
	async post() {
		return implement(v1.salesReturns.post).handler(async ({ input }) => this.service.post(input))
	}
}
