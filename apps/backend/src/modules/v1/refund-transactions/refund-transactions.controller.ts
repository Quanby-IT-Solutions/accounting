import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { RefundTransactionsService } from "./refund-transactions.service"

@Controller()
@PlatformAdministration()
export class RefundTransactionsController {
	constructor(private readonly service: RefundTransactionsService) {}

	@Implement(v1.refundTransactions.list)
	async list() {
		return implement(v1.refundTransactions.list).handler(async ({ input }) =>
			this.service.list(input ?? {})
		)
	}

	@Implement(v1.refundTransactions.get)
	async get() {
		return implement(v1.refundTransactions.get).handler(async ({ input }) =>
			this.service.get(input.id)
		)
	}

	@Implement(v1.refundTransactions.request)
	async request() {
		return implement(v1.refundTransactions.request).handler(async ({ input }) =>
			this.service.request(input)
		)
	}

	@Implement(v1.refundTransactions.update)
	async update() {
		return implement(v1.refundTransactions.update).handler(async ({ input }) =>
			this.service.update(input)
		)
	}

	@Implement(v1.refundTransactions.approve)
	async approve() {
		return implement(v1.refundTransactions.approve).handler(async ({ input }) =>
			this.service.approve(input)
		)
	}

	@Implement(v1.refundTransactions.reject)
	async reject() {
		return implement(v1.refundTransactions.reject).handler(async ({ input }) =>
			this.service.reject(input)
		)
	}

	@Implement(v1.refundTransactions.post)
	async post() {
		return implement(v1.refundTransactions.post).handler(async ({ input }) =>
			this.service.post(input)
		)
	}
}
