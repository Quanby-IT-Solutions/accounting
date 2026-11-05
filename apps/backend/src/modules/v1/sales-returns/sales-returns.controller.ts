import { Controller, HttpException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { SalesReturnsService } from "./sales-returns.service"

@Controller()
@RequireAnyPage("/accounting/sales-return")
export class SalesReturnsController {
	constructor(private readonly service: SalesReturnsService) {}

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
			console.error("[sales-returns] Request failed", error)
			throw error
		}
	}

	@Implement(v1.salesReturns.list)
	async list(@Session() session: UserSession) {
		return implement(v1.salesReturns.list).handler(async ({ input }) =>
			this.run(() => this.service.list(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.salesReturns.get)
	async get(@Session() session: UserSession) {
		return implement(v1.salesReturns.get).handler(async ({ input }) =>
			this.run(() => this.service.get(input.id, session.user.id))
		)
	}

	@RequireAnyPage("/accounting/sales-return")
	@Implement(v1.salesReturns.request)
	async request(@Session() session: UserSession) {
		return implement(v1.salesReturns.request).handler(async ({ input }) =>
			this.run(() =>
				this.service.request({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@RequireAnyPage("/accounting/sales-return")
	@Implement(v1.salesReturns.update)
	async update(@Session() session: UserSession) {
		return implement(v1.salesReturns.update).handler(async ({ input }) =>
			this.run(() => this.service.update(input, session.user.id))
		)
	}

	@RequireAnyPage("/accounting/sales-return")
	@Implement(v1.salesReturns.approve)
	async approve(@Session() session: UserSession) {
		return implement(v1.salesReturns.approve).handler(async ({ input }) =>
			this.run(() =>
				this.service.approve({ ...input, approvedById: session.user.id }, session.user.id)
			)
		)
	}

	@RequireAnyPage("/accounting/sales-return")
	@Implement(v1.salesReturns.reject)
	async reject(@Session() session: UserSession) {
		return implement(v1.salesReturns.reject).handler(async ({ input }) =>
			this.run(() =>
				this.service.reject({ ...input, rejectedById: session.user.id }, session.user.id)
			)
		)
	}

	@RequireAnyPage("/accounting/sales-return")
	@Implement(v1.salesReturns.post)
	async post(@Session() session: UserSession) {
		return implement(v1.salesReturns.post).handler(async ({ input }) =>
			this.run(() => this.service.post({ ...input, postedById: session.user.id }, session.user.id))
		)
	}
}
