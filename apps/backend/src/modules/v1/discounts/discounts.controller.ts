import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { DiscountsService } from "./discounts.service"

@Controller()
@PlatformAdministration()
export class DiscountsController {
	constructor(private readonly service: DiscountsService) {}

	@Implement(v1.discounts.list)
	async list() {
		return implement(v1.discounts.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.discounts.get)
	async get() {
		return implement(v1.discounts.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.discounts.create)
	async create() {
		return implement(v1.discounts.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.discounts.update)
	async update() {
		return implement(v1.discounts.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.discounts.approve)
	async approve() {
		return implement(v1.discounts.approve).handler(async ({ input }) => this.service.approve(input))
	}

	@Implement(v1.discounts.reject)
	async reject() {
		return implement(v1.discounts.reject).handler(async ({ input }) => this.service.reject(input))
	}

	@Implement(v1.discounts.reverse)
	async reverse() {
		return implement(v1.discounts.reverse).handler(async ({ input }) => this.service.reverse(input))
	}
}
