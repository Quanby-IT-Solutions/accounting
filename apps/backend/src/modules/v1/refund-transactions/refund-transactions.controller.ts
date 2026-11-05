import { Controller, HttpException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { RefundTransactionsService } from "./refund-transactions.service"

@Controller()
export class RefundTransactionsController {
	constructor(private readonly service: RefundTransactionsService) {}

	private async run<T>(operation: () => Promise<T>): Promise<T> {
		try {
			return await operation()
		} catch (error) {
			if (error instanceof HttpException && error.getStatus() < 500) {
				const status = error.getStatus()
				throw new ORPCError(
					status === 401
						? "UNAUTHORIZED"
						: status === 404
							? "NOT_FOUND"
							: status === 403
								? "FORBIDDEN"
								: status === 409
									? "CONFLICT"
									: "BAD_REQUEST",
					{ message: error.message, cause: error }
				)
			}
			console.error("[refund-transactions] Request failed", error)
			throw error
		}
	}

	@Implement(v1.refundTransactions.list)
	async list(@Session() session: UserSession) {
		return implement(v1.refundTransactions.list).handler(async ({ input }) =>
			this.run(() => this.service.list(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.refundTransactions.get)
	async get(@Session() session: UserSession) {
		return implement(v1.refundTransactions.get).handler(async ({ input }) =>
			this.run(() => this.service.get(input.id, session.user.id))
		)
	}

	@RequireAnyPage("/accounting/refund-transactions")
	@Implement(v1.refundTransactions.request)
	async request(@Session() session: UserSession) {
		return implement(v1.refundTransactions.request).handler(async ({ input }) =>
			this.run(() =>
				this.service.request({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@RequireAnyPage("/accounting/refund-transactions")
	@Implement(v1.refundTransactions.update)
	async update(@Session() session: UserSession) {
		return implement(v1.refundTransactions.update).handler(async ({ input }) =>
			this.run(() => this.service.update(input, session.user.id))
		)
	}

	@RequireAnyPage("/accounting/refund-transactions")
	@Implement(v1.refundTransactions.approve)
	async approve(@Session() session: UserSession) {
		return implement(v1.refundTransactions.approve).handler(async ({ input }) =>
			this.run(() =>
				this.service.approve({ ...input, approvedById: session.user.id }, session.user.id)
			)
		)
	}

	@RequireAnyPage("/accounting/refund-transactions")
	@Implement(v1.refundTransactions.reject)
	async reject(@Session() session: UserSession) {
		return implement(v1.refundTransactions.reject).handler(async ({ input }) =>
			this.run(() =>
				this.service.reject({ ...input, rejectedById: session.user.id }, session.user.id)
			)
		)
	}

	@RequireAnyPage("/accounting/refund-transactions")
	@Implement(v1.refundTransactions.post)
	async post(@Session() session: UserSession) {
		return implement(v1.refundTransactions.post).handler(async ({ input }) =>
			this.run(() => this.service.post({ ...input, postedById: session.user.id }, session.user.id))
		)
	}
}
