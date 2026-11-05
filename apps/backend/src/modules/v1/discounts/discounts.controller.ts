import { Controller, HttpException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { DiscountsService } from "./discounts.service"

@Controller()
export class DiscountsController {
	constructor(private readonly service: DiscountsService) {}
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
			throw error
		}
	}

	@Implement(v1.discounts.list)
	@RequireAnyPage("/accounting/discounts")
	async list(@Session() session: UserSession) {
		return implement(v1.discounts.list).handler(async ({ input }) =>
			this.run(() => this.service.list(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.discounts.get)
	@RequireAnyPage("/accounting/discounts")
	async get(@Session() session: UserSession) {
		return implement(v1.discounts.get).handler(async ({ input }) =>
			this.run(() => this.service.get(input.id, session.user.id))
		)
	}

	@Implement(v1.discounts.create)
	@RequireAnyPage("/accounting/discounts")
	async create(@Session() session: UserSession) {
		return implement(v1.discounts.create).handler(async ({ input }) =>
			this.run(() =>
				this.service.create({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.discounts.update)
	@RequireAnyPage("/accounting/discounts")
	async update(@Session() session: UserSession) {
		return implement(v1.discounts.update).handler(async ({ input }) =>
			this.run(() => this.service.update(input, session.user.id))
		)
	}

	@Implement(v1.discounts.approve)
	@RequireAnyPage("/accounting/discounts")
	async approve(@Session() session: UserSession) {
		return implement(v1.discounts.approve).handler(async ({ input }) =>
			this.run(() =>
				this.service.approve({ ...input, approvedById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.discounts.reject)
	@RequireAnyPage("/accounting/discounts")
	async reject(@Session() session: UserSession) {
		return implement(v1.discounts.reject).handler(async ({ input }) =>
			this.run(() =>
				this.service.reject({ ...input, rejectedById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.discounts.reverse)
	@RequireAnyPage("/accounting/discounts")
	async reverse(@Session() session: UserSession) {
		return implement(v1.discounts.reverse).handler(async ({ input }) =>
			this.run(() =>
				this.service.reverse({ ...input, reversedById: session.user.id }, session.user.id)
			)
		)
	}
}
