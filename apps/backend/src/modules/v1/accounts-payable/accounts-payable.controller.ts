import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { AccountsPayableService } from "./accounts-payable.service"

@Controller()
export class AccountsPayableController {
	constructor(private readonly service: AccountsPayableService) {}

	@Implement(v1.apInvoices.list)
	async list() {
		return implement(v1.apInvoices.list).handler(async ({ input }) =>
			this.service.list(input ?? {})
		)
	}

	@Implement(v1.apInvoices.get)
	async get() {
		return implement(v1.apInvoices.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.apInvoices.create)
	async create() {
		return implement(v1.apInvoices.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.apInvoices.update)
	async update() {
		return implement(v1.apInvoices.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.apInvoices.setStatus)
	async setStatus() {
		return implement(v1.apInvoices.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input)
		)
	}

	@Implement(v1.apInvoices.recordPayment)
	async recordPayment() {
		return implement(v1.apInvoices.recordPayment).handler(async ({ input }) =>
			this.service.recordPayment(input)
		)
	}

	@Implement(v1.apInvoices.delete)
	async remove() {
		return implement(v1.apInvoices.delete).handler(async ({ input }) =>
			this.service.delete(input.id)
		)
	}
}
