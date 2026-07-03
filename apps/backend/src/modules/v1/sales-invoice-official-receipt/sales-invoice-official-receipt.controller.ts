import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

@Controller()
export class SalesInvoiceOfficialReceiptController {
	constructor(private readonly service: SalesInvoiceOfficialReceiptService) {}

	@Implement(v1.salesInvoices.list)
	async list() {
		return implement(v1.salesInvoices.list).handler(async ({ input }) =>
			this.service.list(input ?? {})
		)
	}

	@Implement(v1.salesInvoices.get)
	async get() {
		return implement(v1.salesInvoices.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.salesInvoices.create)
	async create() {
		return implement(v1.salesInvoices.create).handler(async ({ input }) =>
			this.service.create(input)
		)
	}

	@Implement(v1.salesInvoices.update)
	async update() {
		return implement(v1.salesInvoices.update).handler(async ({ input }) =>
			this.service.update(input)
		)
	}

	@Implement(v1.salesInvoices.post)
	async post() {
		return implement(v1.salesInvoices.post).handler(async ({ input }) =>
			this.service.post(input.id)
		)
	}

	@Implement(v1.salesInvoices.recordPayment)
	async recordPayment() {
		return implement(v1.salesInvoices.recordPayment).handler(async ({ input }) =>
			this.service.recordPayment(input)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalPlatformFee)
	async recordQlegalPlatformFee() {
		return implement(v1.salesInvoices.recordQlegalPlatformFee).handler(async ({ input }) =>
			this.service.recordQlegalPlatformFee(input)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalSalesInvoice)
	async recordQlegalSalesInvoice() {
		return implement(v1.salesInvoices.recordQlegalSalesInvoice).handler(async ({ input }) =>
			this.service.recordQlegalSalesInvoice(input)
		)
	}

	@Implement(v1.salesInvoices.preview)
	async preview() {
		return implement(v1.salesInvoices.preview).handler(async ({ input }) =>
			this.service.preview(input.id)
		)
	}

	@Implement(v1.salesInvoices.getTemplate)
	async getTemplate() {
		return implement(v1.salesInvoices.getTemplate).handler(async ({ input }) =>
			this.service.getTemplate(input.companyId, input.templateType)
		)
	}

	@Implement(v1.salesInvoices.updateTemplate)
	async updateTemplate() {
		return implement(v1.salesInvoices.updateTemplate).handler(async ({ input }) =>
			this.service.updateTemplate(input)
		)
	}
}
