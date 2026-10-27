import { Controller, HttpException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { QlegalAccess, QlegalActor } from "@/common/qlegal/qlegal-access"
import { v1 } from "@/config/api-versions.config"

import { QlegalServiceInvoicesService } from "./qlegal-service-invoices.service"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

async function templateResponse<T>(operation: Promise<T>): Promise<T> {
	try {
		return await operation
	} catch (error) {
		if (error instanceof HttpException) {
			const status = error.getStatus()
			if (status === 400 || status === 404) {
				throw new ORPCError(status === 400 ? "BAD_REQUEST" : "NOT_FOUND", {
					message: error.message,
				})
			}
		}
		throw error
	}
}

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
			templateResponse(
				this.service.create({ ...input, cashierId: session.user.id }, {}, session.user.id)
			)
		)
	}

	@Implement(v1.salesInvoices.update)
	async update(@Session() session: UserSession) {
		return implement(v1.salesInvoices.update).handler(async ({ input }) =>
			templateResponse(
				this.service.update({ ...input, cashierId: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.salesInvoices.post)
	async post(@Session() session: UserSession) {
		return implement(v1.salesInvoices.post).handler(async ({ input }) =>
			templateResponse(this.service.post(input.id, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.recordPayment)
	async recordPayment() {
		return implement(v1.salesInvoices.recordPayment).handler(async ({ input }) =>
			this.service.recordPayment(input)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalPlatformFee)
	@QlegalAccess()
	async recordQlegalPlatformFee(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.recordQlegalPlatformFee).handler(async ({ input }) =>
			this.service.recordQlegalPlatformFee(input, actorId)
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
			templateResponse(this.service.recordPrint(input, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.getTemplate)
	async getTemplate(@Session() session: UserSession) {
		return implement(v1.salesInvoices.getTemplate).handler(async ({ input }) =>
			templateResponse(
				this.service.getTemplate(input.companyId, input.templateType, session.user.id)
			)
		)
	}

	@Implement(v1.salesInvoices.updateTemplate)
	async updateTemplate(@Session() session: UserSession) {
		return implement(v1.salesInvoices.updateTemplate).handler(async ({ input }) =>
			templateResponse(this.service.updateTemplate(input, session.user.id))
		)
	}
}
