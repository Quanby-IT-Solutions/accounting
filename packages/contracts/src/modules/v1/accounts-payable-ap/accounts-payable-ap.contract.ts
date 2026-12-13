import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApExpenseSchema,
	ApPostingAccountsSchema,
	ApprovePurchaseOrderSchema,
	ApproveSupplierInvoiceSchema,
	ApPurchaseOrderIdSchema,
	ApPurchaseOrderSchema,
	ApSupplierInvoiceIdSchema,
	ApSupplierInvoiceSchema,
	ApVoucherIdSchema,
	ApVoucherSchema,
	CancelSupplierInvoiceSchema,
	CreateApPurchaseOrderSchema,
	CreateApSupplierInvoiceSchema,
	CreateApVoucherSchema,
	DisputeSupplierInvoiceSchema,
	ListApExpensesSchema,
	ListApPurchaseOrdersSchema,
	ListApSupplierInvoicesSchema,
	ListApVouchersSchema,
	PayApVoucherSchema,
	PostSupplierInvoiceSchema,
	ReverseApVoucherSchema,
} from "./accounts-payable-ap.schema.js"

const AP_TAG = "Accounts Payable"

export const accountsPayableContract = {
	// Purchase orders
	listPurchaseOrders: oc
		.route({
			method: "GET",
			path: "/ap/purchase-orders",
			summary: "List AP purchase orders",
			tags: [AP_TAG],
		})
		.input(ListApPurchaseOrdersSchema.optional())
		.output(z.array(ApPurchaseOrderSchema)),

	getPurchaseOrder: oc
		.route({
			method: "GET",
			path: "/ap/purchase-orders/{id}",
			summary: "Get AP purchase order",
			tags: [AP_TAG],
		})
		.input(ApPurchaseOrderIdSchema)
		.output(ApPurchaseOrderSchema),

	createPurchaseOrder: oc
		.route({
			method: "POST",
			path: "/ap/purchase-orders",
			summary: "Create a purchase order",
			tags: [AP_TAG],
		})
		.input(CreateApPurchaseOrderSchema)
		.output(ApPurchaseOrderSchema),

	approvePurchaseOrder: oc
		.route({
			method: "POST",
			path: "/ap/purchase-orders/{id}/approve",
			summary: "Approve a purchase order",
			tags: [AP_TAG],
		})
		.input(ApprovePurchaseOrderSchema)
		.output(ApPurchaseOrderSchema),

	postingAccounts: oc
		.route({
			method: "GET",
			path: "/ap/posting-accounts",
			summary: "List accounts that can post purchase VAT and payables",
			tags: [AP_TAG],
		})
		.output(ApPostingAccountsSchema),

	// Supplier invoices
	listInvoices: oc
		.route({
			method: "GET",
			path: "/ap/supplier-invoices",
			summary: "List supplier invoices",
			tags: [AP_TAG],
		})
		.input(ListApSupplierInvoicesSchema.optional())
		.output(z.array(ApSupplierInvoiceSchema)),

	listExpenses: oc
		.route({
			method: "GET",
			path: "/accounts-payable/expenses",
			summary: "List posted expense lines and reversals from supplier invoices",
			tags: [AP_TAG],
		})
		.input(ListApExpensesSchema.optional())
		.output(z.array(ApExpenseSchema)),

	getInvoice: oc
		.route({
			method: "GET",
			path: "/ap/supplier-invoices/{id}",
			summary: "Get supplier invoice",
			tags: [AP_TAG],
		})
		.input(ApSupplierInvoiceIdSchema)
		.output(ApSupplierInvoiceSchema),

	createInvoice: oc
		.route({
			method: "POST",
			path: "/ap/supplier-invoices",
			summary:
				"Create and fully pay a current purchase invoice atomically, or capture a historical draft",
			tags: [AP_TAG],
		})
		.input(CreateApSupplierInvoiceSchema)
		.output(ApSupplierInvoiceSchema),

	approveInvoice: oc
		.route({
			method: "POST",
			path: "/ap/supplier-invoices/{id}/approve",
			summary: "Approve a supplier invoice",
			tags: [AP_TAG],
		})
		.input(ApproveSupplierInvoiceSchema)
		.output(ApSupplierInvoiceSchema),

	disputeInvoice: oc
		.route({
			method: "POST",
			path: "/ap/supplier-invoices/{id}/dispute",
			summary: "Dispute a supplier invoice",
			tags: [AP_TAG],
		})
		.input(DisputeSupplierInvoiceSchema)
		.output(ApSupplierInvoiceSchema),

	postInvoice: oc
		.route({
			method: "POST",
			path: "/ap/supplier-invoices/{id}/post",
			summary: "Post AP invoice to inventory/expense, input tax, and AP control",
			tags: [AP_TAG],
		})
		.input(PostSupplierInvoiceSchema)
		.output(ApSupplierInvoiceSchema),

	cancelInvoice: oc
		.route({
			method: "POST",
			path: "/ap/supplier-invoices/{id}/cancel",
			summary: "Cancel / reverse a supplier invoice",
			tags: [AP_TAG],
		})
		.input(CancelSupplierInvoiceSchema)
		.output(ApSupplierInvoiceSchema),

	// Vouchers / payments
	listVouchers: oc
		.route({
			method: "GET",
			path: "/ap/vouchers",
			summary: "List disbursement vouchers",
			tags: [AP_TAG],
		})
		.input(ListApVouchersSchema.optional())
		.output(z.array(ApVoucherSchema)),

	createVoucher: oc
		.route({
			method: "POST",
			path: "/ap/vouchers",
			summary:
				"Create a voucher for a supplier invoice or purchase order, optionally posting its actual payment",
			tags: [AP_TAG],
		})
		.input(CreateApVoucherSchema)
		.output(ApVoucherSchema),

	approveVoucher: oc
		.route({
			method: "POST",
			path: "/ap/vouchers/{id}/approve",
			summary: "Approve a prepared disbursement voucher before posting payment",
			tags: [AP_TAG],
		})
		.input(ApVoucherIdSchema)
		.output(ApVoucherSchema),

	payVoucher: oc
		.route({
			method: "POST",
			path: "/ap/vouchers/{id}/pay",
			summary: "Post an invoice settlement or purchase-order supplier advance to cash/bank",
			tags: [AP_TAG],
		})
		.input(PayApVoucherSchema)
		.output(ApVoucherSchema),

	reverseVoucher: oc
		.route({
			method: "POST",
			path: "/ap/vouchers/{id}/reverse",
			summary: "Reverse a voucher payment",
			tags: [AP_TAG],
		})
		.input(ReverseApVoucherSchema)
		.output(ApVoucherSchema),
} as const

export type AccountsPayableContract = typeof accountsPayableContract
