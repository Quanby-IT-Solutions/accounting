import {
	Controller,
	Get,
	Header,
	Param,
	ParseIntPipe,
	StreamableFile,
	Version,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { requireCurrentActor } from "@/common/security/actor-policy"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { assertActionPageAccess } from "@/common/security/page-access"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { AccountsPayableService } from "./accounts-payable-ap.service"

@Controller()
export class AccountsPayableApController {
	constructor(private readonly service: AccountsPayableService) {}

	@Implement(v1.accountsPayable.listPurchaseOrders)
	@RequireAnyPage(
		"/accounting/accounts-payable",
		"/accounting/purchase-orders",
		"/accounting/payments"
	)
	async listPurchaseOrders(@Session() session: UserSession) {
		return implement(v1.accountsPayable.listPurchaseOrders).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listPurchaseOrders(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.getPurchaseOrder)
	@RequireAnyPage(
		"/accounting/accounts-payable",
		"/accounting/purchase-orders",
		"/accounting/payments"
	)
	async getPurchaseOrder(@Session() session: UserSession) {
		return implement(v1.accountsPayable.getPurchaseOrder).handler(async ({ input }) =>
			withHttpErrors(() => this.service.getPurchaseOrder(input.id, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.createPurchaseOrder)
	@RequireAnyPage("/accounting/purchase-orders")
	async createPurchaseOrder(@Session() session: UserSession) {
		return implement(v1.accountsPayable.createPurchaseOrder).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.createPurchaseOrder(
					{ ...input, createdById: session.user.id },
					session.user.id
				)
			)
		)
	}

	@Implement(v1.accountsPayable.approvePurchaseOrder)
	@RequireAnyPage("/accounting/purchase-orders")
	async approvePurchaseOrder(@Session() session: UserSession) {
		return implement(v1.accountsPayable.approvePurchaseOrder).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.approvePurchaseOrder({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.accountsPayable.postingAccounts)
	@RequireAnyPage("/accounting/accounts-payable", "/accounting/purchase-orders")
	async listPostingAccounts(@Session() session: UserSession) {
		return implement(v1.accountsPayable.postingAccounts).handler(async () =>
			withHttpErrors(() => this.service.listPostingAccounts(session.user.id))
		)
	}

	@Implement(v1.accountsPayable.listInvoices)
	@RequireAnyPage("/accounting/accounts-payable", "/accounting/payments")
	async listInvoices(@Session() session: UserSession) {
		return implement(v1.accountsPayable.listInvoices).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listInvoices(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.listExpenses)
	@RequireAnyPage("/accounting/accounts-payable")
	async listExpenses(@Session() session: UserSession) {
		return implement(v1.accountsPayable.listExpenses).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listExpenses(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.getInvoice)
	@RequireAnyPage("/accounting/accounts-payable", "/accounting/payments")
	async getInvoice(@Session() session: UserSession) {
		return implement(v1.accountsPayable.getInvoice).handler(async ({ input }) =>
			withHttpErrors(() => this.service.getInvoice(input.id, session.user.id))
		)
	}

	@Get("ap/supplier-invoices/:id/payable-voucher.pdf")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/accounts-payable")
	async payableVoucherPdf(@Param("id", ParseIntPipe) id: number, @Session() session: UserSession) {
		return new StreamableFile(await this.service.payableVoucherPdf(id, session.user.id), {
			type: "application/pdf",
			disposition: `attachment; filename="accounts-payable-voucher-${id}.pdf"`,
		})
	}

	@Implement(v1.accountsPayable.createInvoice)
	@RequireAnyPage("/accounting/accounts-payable")
	async createInvoice(@Session() session: UserSession) {
		return implement(v1.accountsPayable.createInvoice).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createInvoice(input, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.approveInvoice)
	@RequireAnyPage("/accounting/accounts-payable")
	async approveInvoice(@Session() session: UserSession) {
		return implement(v1.accountsPayable.approveInvoice).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.approveInvoice({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.accountsPayable.disputeInvoice)
	@RequireAnyPage("/accounting/accounts-payable")
	async disputeInvoice(@Session() session: UserSession) {
		return implement(v1.accountsPayable.disputeInvoice).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.disputeInvoice({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.accountsPayable.postInvoice)
	@RequireAnyPage("/accounting/accounts-payable")
	async postInvoice(@Session() session: UserSession) {
		return implement(v1.accountsPayable.postInvoice).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.postInvoice({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.accountsPayable.cancelInvoice)
	@RequireAnyPage("/accounting/accounts-payable")
	async cancelInvoice(@Session() session: UserSession) {
		return implement(v1.accountsPayable.cancelInvoice).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.cancelInvoice({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.accountsPayable.listVouchers)
	@RequireAnyPage("/accounting/payments", "/accounting/accounts-payable")
	async listVouchers(@Session() session: UserSession) {
		return implement(v1.accountsPayable.listVouchers).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listVouchers(input ?? {}, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.createVoucher)
	@RequireAnyPage("/accounting/payments")
	async createVoucher(@Session() session: UserSession) {
		return implement(v1.accountsPayable.createVoucher).handler(async ({ input }) =>
			withHttpErrors(async () => {
				if (input.payImmediately) {
					await assertActionPageAccess(
						await requireCurrentActor(session.user.id),
						{ routes: ["/accounting/accounts-payable"] },
						{}
					)
				}
				return this.service.createVoucher(input, session.user.id)
			})
		)
	}

	@Implement(v1.accountsPayable.payVoucher)
	@RequireAnyPage("/accounting/payments")
	async payVoucher(@Session() session: UserSession) {
		return implement(v1.accountsPayable.payVoucher).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.payVoucher({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.accountsPayable.approveVoucher)
	@RequireAnyPage("/accounting/accounts-payable")
	async approveVoucher(@Session() session: UserSession) {
		return implement(v1.accountsPayable.approveVoucher).handler(async ({ input }) =>
			withHttpErrors(() => this.service.approveVoucher(input.id, session.user.id))
		)
	}

	@Implement(v1.accountsPayable.reverseVoucher)
	@RequireAnyPage("/accounting/payments")
	async reverseVoucher(@Session() session: UserSession) {
		return implement(v1.accountsPayable.reverseVoucher).handler(async ({ input }) =>
			withHttpErrors(() =>
				this.service.reverseVoucher({ ...input, actorById: session.user.id }, session.user.id)
			)
		)
	}
}
