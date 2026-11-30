import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { QlegalAccess, QlegalActor } from "@/common/qlegal/qlegal-access"
import { RequireAnyPage } from "@/common/security/require-any-page"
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
	@RequireAnyPage("/accounting/receipts")
	async updateReconciliation(@Session() session: UserSession) {
		return implement(v1.payments.updateReconciliation).handler(async ({ input }) =>
			this.service.updateReconciliation(input, session.user.id)
		)
	}

	@Implement(v1.payments.acknowledge)
	@RequireAnyPage("/accounting/receipts")
	async acknowledge(@Session() session: UserSession) {
		return implement(v1.payments.acknowledge).handler(async ({ input }) =>
			this.service.createAcknowledgement(
				{ ...input, receivedById: session.user.id },
				session.user.id
			)
		)
	}

	@Implement(v1.payments.create)
	@RequireAnyPage("/accounting/receipts")
	async create(@Session() session: UserSession) {
		return implement(v1.payments.create).handler(async ({ input }) =>
			this.service.create({ ...input, receivedById: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.payments.recordQlegalPayment)
	@QlegalAccess()
	@RequireAnyPage("/accounting/receipts")
	async recordQlegalPayment(@QlegalActor() actorId: string) {
		return implement(v1.payments.recordQlegalPayment).handler(async ({ input }) =>
			this.service.recordQlegalPayment({ ...input, receivedById: actorId }, actorId)
		)
	}

	@Implement(v1.payments.reverse)
	@RequireAnyPage("/accounting/receipts")
	async reverse(@Session() session: UserSession) {
		return implement(v1.payments.reverse).handler(async ({ input }) =>
			this.service.reverse({ ...input, reversedById: session.user.id }, session.user.id)
		)
	}
}
