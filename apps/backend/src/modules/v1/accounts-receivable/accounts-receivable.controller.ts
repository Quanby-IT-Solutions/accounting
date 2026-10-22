import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { AccountsReceivableService } from "./accounts-receivable.service"

@PlatformAdministration()
@Controller()
export class AccountsReceivableController {
	constructor(private readonly service: AccountsReceivableService) {}

	@Implement(v1.arInvoices.list)
	async list() {
		return implement(v1.arInvoices.list).handler(async ({ input }) =>
			this.service.list(input ?? {})
		)
	}

	@Implement(v1.arInvoices.get)
	async get() {
		return implement(v1.arInvoices.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.arInvoices.create)
	async create() {
		return implement(v1.arInvoices.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.arInvoices.update)
	async update() {
		return implement(v1.arInvoices.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.arInvoices.setStatus)
	async setStatus() {
		return implement(v1.arInvoices.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input)
		)
	}

	@Implement(v1.arInvoices.recordPayment)
	async recordPayment() {
		return implement(v1.arInvoices.recordPayment).handler(async ({ input }) =>
			this.service.recordPayment(input)
		)
	}

	@Implement(v1.arInvoices.delete)
	async remove() {
		return implement(v1.arInvoices.delete).handler(async ({ input }) =>
			this.service.delete(input.id)
		)
	}

	@Implement(v1.arInvoices.listCreditMemos)
	async listCreditMemos() {
		return implement(v1.arInvoices.listCreditMemos).handler(async ({ input }) =>
			this.service.listCreditMemos(input ?? {})
		)
	}

	@Implement(v1.arInvoices.createCreditMemo)
	async createCreditMemo() {
		return implement(v1.arInvoices.createCreditMemo).handler(async ({ input }) =>
			this.service.createCreditMemo(input)
		)
	}

	@Implement(v1.arInvoices.agingSummary)
	async agingSummary() {
		return implement(v1.arInvoices.agingSummary).handler(async () => this.service.getAgingReport())
	}
}
