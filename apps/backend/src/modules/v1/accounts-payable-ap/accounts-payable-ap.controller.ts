import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { AccountsPayableService } from "./accounts-payable-ap.service"

@Controller()
export class AccountsPayableApController {
	constructor(private readonly service: AccountsPayableService) {}

	@Implement(v1.accountsPayable.listPurchaseOrders)
	async listPurchaseOrders() {
		return implement(v1.accountsPayable.listPurchaseOrders).handler(async ({ input }) =>
			this.service.listPurchaseOrders(input ?? {})
		)
	}

	@Implement(v1.accountsPayable.getPurchaseOrder)
	async getPurchaseOrder() {
		return implement(v1.accountsPayable.getPurchaseOrder).handler(async ({ input }) => this.service.getPurchaseOrder(input.id))
	}

	@Implement(v1.accountsPayable.createPurchaseOrder)
	async createPurchaseOrder() {
		return implement(v1.accountsPayable.createPurchaseOrder).handler(async ({ input }) => this.service.createPurchaseOrder(input))
	}

	@Implement(v1.accountsPayable.approvePurchaseOrder)
	async approvePurchaseOrder() {
		return implement(v1.accountsPayable.approvePurchaseOrder).handler(async ({ input }) => this.service.approvePurchaseOrder(input))
	}

	@Implement(v1.accountsPayable.listInvoices)
	async listInvoices() {
		return implement(v1.accountsPayable.listInvoices).handler(async ({ input }) => this.service.listInvoices(input ?? {}))
	}

	@Implement(v1.accountsPayable.getInvoice)
	async getInvoice() {
		return implement(v1.accountsPayable.getInvoice).handler(async ({ input }) => this.service.getInvoice(input.id))
	}

	@Implement(v1.accountsPayable.createInvoice)
	async createInvoice() {
		return implement(v1.accountsPayable.createInvoice).handler(async ({ input }) => this.service.createInvoice(input))
	}

	@Implement(v1.accountsPayable.approveInvoice)
	async approveInvoice() {
		return implement(v1.accountsPayable.approveInvoice).handler(async ({ input }) => this.service.approveInvoice(input))
	}

	@Implement(v1.accountsPayable.disputeInvoice)
	async disputeInvoice() {
		return implement(v1.accountsPayable.disputeInvoice).handler(async ({ input }) => this.service.disputeInvoice(input))
	}

	@Implement(v1.accountsPayable.postInvoice)
	async postInvoice() {
		return implement(v1.accountsPayable.postInvoice).handler(async ({ input }) => this.service.postInvoice(input))
	}

	@Implement(v1.accountsPayable.cancelInvoice)
	async cancelInvoice() {
		return implement(v1.accountsPayable.cancelInvoice).handler(async ({ input }) => this.service.cancelInvoice(input))
	}

	@Implement(v1.accountsPayable.listVouchers)
	async listVouchers() {
		return implement(v1.accountsPayable.listVouchers).handler(async ({ input }) => this.service.listVouchers(input ?? {}))
	}

	@Implement(v1.accountsPayable.createVoucher)
	async createVoucher() {
		return implement(v1.accountsPayable.createVoucher).handler(async ({ input }) => this.service.createVoucher(input))
	}

	@Implement(v1.accountsPayable.payVoucher)
	async payVoucher() {
		return implement(v1.accountsPayable.payVoucher).handler(async ({ input }) => this.service.payVoucher(input))
	}

	@Implement(v1.accountsPayable.reverseVoucher)
	async reverseVoucher() {
		return implement(v1.accountsPayable.reverseVoucher).handler(async ({ input }) => this.service.reverseVoucher(input))
	}
}
