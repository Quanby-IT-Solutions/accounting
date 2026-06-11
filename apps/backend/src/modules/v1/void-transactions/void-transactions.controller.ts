import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { VoidTransactionsService } from "./void-transactions.service"

@Controller()
export class VoidTransactionsController {
	constructor(private readonly service: VoidTransactionsService) {}

	@Implement(v1.voidTransactions.list)
	async list() {
		return implement(v1.voidTransactions.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.voidTransactions.get)
	async get() {
		return implement(v1.voidTransactions.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.voidTransactions.request)
	async request() {
		return implement(v1.voidTransactions.request).handler(async ({ input }) => this.service.request(input))
	}

	@Implement(v1.voidTransactions.update)
	async update() {
		return implement(v1.voidTransactions.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.voidTransactions.approve)
	async approve() {
		return implement(v1.voidTransactions.approve).handler(async ({ input }) => this.service.approve(input))
	}

	@Implement(v1.voidTransactions.reject)
	async reject() {
		return implement(v1.voidTransactions.reject).handler(async ({ input }) => this.service.reject(input))
	}

	@Implement(v1.voidTransactions.post)
	async post() {
		return implement(v1.voidTransactions.post).handler(async ({ input }) => this.service.post(input))
	}
}
