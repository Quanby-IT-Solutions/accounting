import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { QlegalAccess, QlegalActor } from "@/common/qlegal/qlegal-access"
import { v1 } from "@/config/api-versions.config"

import { PaymentsService } from "./payments.service"

@Controller()
export class PaymentsController {
	constructor(private readonly service: PaymentsService) {}

	@Implement(v1.payments.list)
	async list(@Session() session: UserSession) {
		return implement(v1.payments.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.payments.get)
	async get(@Session() session: UserSession) {
		return implement(v1.payments.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.payments.updateReconciliation)
	async updateReconciliation(@Session() session: UserSession) {
		return implement(v1.payments.updateReconciliation).handler(async ({ input }) =>
			this.service.updateReconciliation(input, session.user.id)
		)
	}

	@Implement(v1.payments.create)
	async create(@Session() session: UserSession) {
		return implement(v1.payments.create).handler(async ({ input }) =>
			this.service.create({ ...input, receivedById: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.payments.recordQlegalPayment)
	@QlegalAccess()
	async recordQlegalPayment(@QlegalActor() actorId: string) {
		return implement(v1.payments.recordQlegalPayment).handler(async ({ input }) =>
			this.service.recordQlegalPayment({ ...input, receivedById: actorId }, actorId)
		)
	}

	@Implement(v1.payments.reverse)
	async reverse(@Session() session: UserSession) {
		return implement(v1.payments.reverse).handler(async ({ input }) =>
			this.service.reverse({ ...input, reversedById: session.user.id }, session.user.id)
		)
	}
}
