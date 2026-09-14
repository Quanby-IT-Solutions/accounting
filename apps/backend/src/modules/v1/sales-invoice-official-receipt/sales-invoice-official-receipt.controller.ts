import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { QlegalAccess, QlegalActor } from "@/common/qlegal/qlegal-access"
import { v1 } from "@/config/api-versions.config"

import { QlegalServiceInvoicesService } from "./qlegal-service-invoices.service"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

@Controller()
export class SalesInvoiceOfficialReceiptController {
	constructor(
		private readonly service: SalesInvoiceOfficialReceiptService,
		private readonly qlegal: QlegalServiceInvoicesService
	) {}

	@Implement(v1.salesInvoices.list)
	async list(@Session() session: UserSession) {
		return implement(v1.salesInvoices.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.salesInvoices.get)
	@QlegalAccess()
	async get(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.get).handler(async ({ input }) =>
			this.service.get(input.id, actorId)
		)
	}

	@Implement(v1.salesInvoices.create)
	async create(@Session() session: UserSession) {
		return implement(v1.salesInvoices.create).handler(async ({ input }) =>
			this.service.create({ ...input, cashierId: session.user.id }, {}, session.user.id)
		)
	}

	@Implement(v1.salesInvoices.update)
	async update(@Session() session: UserSession) {
		return implement(v1.salesInvoices.update).handler(async ({ input }) =>
			this.service.update({ ...input, cashierId: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.salesInvoices.post)
	async post(@Session() session: UserSession) {
		return implement(v1.salesInvoices.post).handler(async ({ input }) =>
			this.service.post(input.id, session.user.id)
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
	async recordQlegalSalesInvoice(@Session() session: UserSession) {
		return implement(v1.salesInvoices.recordQlegalSalesInvoice).handler(async ({ input }) =>
			this.service.recordQlegalSalesInvoice(
				{ ...input, cashierId: session.user.id },
				session.user.id
			)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalServiceInvoice)
	@QlegalAccess()
	async recordQlegalServiceInvoice(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.recordQlegalServiceInvoice).handler(async ({ input }) =>
			this.qlegal.create(input, actorId)
		)
	}

	@Implement(v1.salesInvoices.getQlegalInvoicePdf)
	@QlegalAccess()
	async getQlegalInvoicePdf(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.getQlegalInvoicePdf).handler(async ({ input }) =>
			this.qlegal.getPdf(input.id, actorId)
		)
	}

	@Implement(v1.salesInvoices.preview)
	async preview(@Session() session: UserSession) {
		return implement(v1.salesInvoices.preview).handler(async ({ input }) =>
			this.service.preview(input.id, session.user.id)
		)
	}

	@Implement(v1.salesInvoices.recordPrint)
	async recordPrint(@Session() session: UserSession) {
		return implement(v1.salesInvoices.recordPrint).handler(async ({ input }) =>
			this.service.recordPrint(input, session.user.id)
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
