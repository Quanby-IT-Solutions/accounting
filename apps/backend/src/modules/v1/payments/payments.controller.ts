import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { PaymentsService } from "./payments.service"

@Controller()
export class PaymentsController {
	constructor(private readonly service: PaymentsService) {}

	@Implement(v1.payments.list)
	async list() {
		return implement(v1.payments.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.payments.get)
	async get() {
		return implement(v1.payments.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.payments.create)
	async create() {
		return implement(v1.payments.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.payments.recordQlegalPayment)
	async recordQlegalPayment() {
		return implement(v1.payments.recordQlegalPayment).handler(async ({ input }) =>
			this.service.recordQlegalPayment(input)
		)
	}

	@Implement(v1.payments.reverse)
	async reverse() {
		return implement(v1.payments.reverse).handler(async ({ input }) => this.service.reverse(input))
	}
}
