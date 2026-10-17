import { Controller, HttpException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { VoidTransactionsService } from "./void-transactions.service"

@Controller()
export class VoidTransactionsController {
	constructor(private readonly service: VoidTransactionsService) {}

	private async run<T>(operation: () => Promise<T>): Promise<T> {
		try {
			return await operation()
		} catch (error) {
			if (error instanceof HttpException && error.getStatus() < 500) {
				const status = error.getStatus()
				throw new ORPCError(
					status === 404
						? "NOT_FOUND"
						: status === 403
							? "FORBIDDEN"
							: status === 409
								? "CONFLICT"
								: "BAD_REQUEST",
					{ message: error.message, cause: error }
				)
			}
			console.error("[void-transactions] Request failed", error)
			throw error
		}
	}

	@Implement(v1.voidTransactions.list)
	async list(@Session() session: UserSession) {
		return implement(v1.voidTransactions.list).handler(async ({ input }) =>
			this.run(() => this.service.list(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.voidTransactions.get)
	async get(@Session() session: UserSession) {
		return implement(v1.voidTransactions.get).handler(async ({ input }) =>
			this.run(() => this.service.get(input.id, session.user.id))
		)
	}

	@Implement(v1.voidTransactions.request)
	async request(@Session() session: UserSession) {
		return implement(v1.voidTransactions.request).handler(async ({ input }) =>
			this.run(() =>
				this.service.request({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.voidTransactions.update)
	async update(@Session() session: UserSession) {
		return implement(v1.voidTransactions.update).handler(async ({ input }) =>
			this.run(() => this.service.update(input, session.user.id))
		)
	}

	@Implement(v1.voidTransactions.approve)
	async approve(@Session() session: UserSession) {
		return implement(v1.voidTransactions.approve).handler(async ({ input }) =>
			this.run(() =>
				this.service.approve({ ...input, approvedById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.voidTransactions.reject)
	async reject(@Session() session: UserSession) {
		return implement(v1.voidTransactions.reject).handler(async ({ input }) =>
			this.run(() =>
				this.service.reject({ ...input, rejectedById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.voidTransactions.post)
	async post(@Session() session: UserSession) {
		return implement(v1.voidTransactions.post).handler(async ({ input }) =>
			this.run(() => this.service.post({ ...input, postedById: session.user.id }, session.user.id))
		)
	}
}
