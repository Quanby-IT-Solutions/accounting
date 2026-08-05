import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { VoidTransactionsService } from "./void-transactions.service"

@Controller()
export class VoidTransactionsController {
	constructor(private readonly service: VoidTransactionsService) {}

	@Implement(v1.voidTransactions.list)
	async list(@Session() session: UserSession) {
		return implement(v1.voidTransactions.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.voidTransactions.get)
	async get(@Session() session: UserSession) {
		return implement(v1.voidTransactions.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.voidTransactions.request)
	async request(@Session() session: UserSession) {
		return implement(v1.voidTransactions.request).handler(async ({ input }) =>
			this.service.request({ ...input, requestedById: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.voidTransactions.update)
	async update(@Session() session: UserSession) {
		return implement(v1.voidTransactions.update).handler(async ({ input }) =>
			this.service.update(input, session.user.id)
		)
	}

	@Implement(v1.voidTransactions.approve)
	async approve(@Session() session: UserSession) {
		return implement(v1.voidTransactions.approve).handler(async ({ input }) =>
			this.service.approve({ ...input, approvedById: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.voidTransactions.reject)
	async reject(@Session() session: UserSession) {
		return implement(v1.voidTransactions.reject).handler(async ({ input }) =>
			this.service.reject({ ...input, rejectedById: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.voidTransactions.post)
	async post(@Session() session: UserSession) {
		return implement(v1.voidTransactions.post).handler(async ({ input }) =>
			this.service.post({ ...input, postedById: session.user.id }, session.user.id)
		)
	}
}
