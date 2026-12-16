import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApproveRefundTransactionSchema,
	ListRefundTransactionsSchema,
	PostRefundTransactionSchema,
	RefundTransactionSchema,
	RejectRefundTransactionSchema,
	RequestRefundTransactionSchema,
} from "../refund-transactions/refund-transactions.schema.js"
import {
	ApproveSalesReturnSchema,
	ListSalesReturnsSchema,
	PostSalesReturnSchema,
	RejectSalesReturnSchema,
	RequestSalesReturnSchema,
	SalesReturnIdSchema,
	SalesReturnSchema,
} from "../sales-returns/sales-returns.schema.js"

const tag = ["Invoice credits"]
const requestCredit = RequestSalesReturnSchema.extend({
	requestId: z.string().uuid(),
	salesInvoiceLineId: z.number().int().positive(),
}).superRefine((value, ctx) => {
	if ((value.memoKind ?? "quantity_return") === "price_reduction") {
		if (value.quantityReturned !== 0 || value.restock)
			ctx.addIssue({
				code: "custom",
				message: "An amount reduction has zero returned quantity and cannot restock items.",
			})
	} else if (value.quantityReturned <= 0)
		ctx.addIssue({ code: "custom", message: "A quantity return needs a positive quantity." })
	if (value.linkedRefundId)
		ctx.addIssue({ code: "custom", message: "Record a refund after posting the credit memo." })
})
const printedParty = z.object({
	registeredName: z.string().nullable(),
	tin: z.string().nullable(),
	address: z.string().nullable(),
})
export const invoiceCreditsContract = {
	listCreditMemos: oc
		.route({ method: "GET", path: "/invoice-credits", tags: tag })
		.input(ListSalesReturnsSchema)
		.output(z.array(SalesReturnSchema)),
	requestCreditMemo: oc
		.route({ method: "POST", path: "/invoice-credits", tags: tag })
		.input(requestCredit)
		.output(SalesReturnSchema),
	/** Creates and posts a credit memo in one step, with no separate approval. */
	issueCreditMemo: oc
		.route({ method: "POST", path: "/invoice-credits/issue", tags: tag })
		.input(requestCredit)
		.output(SalesReturnSchema),
	/** What a credit memo for an invoice will print, before it is created. Read-only. */
	creditMemoSource: oc
		.route({ method: "GET", path: "/invoice-credits/source", tags: tag })
		.input(z.object({ salesInvoiceId: z.number().int().positive() }))
		.output(
			z.object({
				salesInvoiceId: z.number().int().positive(),
				originalDocumentNo: z.string(),
				transactionNo: z.string(),
				transactionDate: z.string(),
				seller: printedParty.extend({ tradeName: z.string().nullable() }),
				customer: printedParty.omit({ registeredName: true }).extend({
					name: z.string().nullable(),
				}),
				/** The invoice total less posted credits and refunds. */
				netAfterCredits: z.string(),
				amountPaid: z.string(),
			})
		),
	approveCreditMemo: oc
		.route({ method: "POST", path: "/invoice-credits/{id}/approve", tags: tag })
		.input(ApproveSalesReturnSchema)
		.output(SalesReturnSchema),
	rejectCreditMemo: oc
		.route({ method: "POST", path: "/invoice-credits/{id}/reject", tags: tag })
		.input(RejectSalesReturnSchema)
		.output(SalesReturnSchema),
	postCreditMemo: oc
		.route({ method: "POST", path: "/invoice-credits/{id}/post", tags: tag })
		.input(PostSalesReturnSchema)
		.output(SalesReturnSchema),
	creditMemoPdf: oc
		.route({ method: "GET", path: "/invoice-credits/{id}/pdf", tags: tag })
		.input(SalesReturnIdSchema)
		.output(
			z.object({ fileName: z.string(), mimeType: z.literal("application/pdf"), base64: z.string() })
		),
	listRefunds: oc
		.route({ method: "GET", path: "/invoice-credits/refunds", tags: tag })
		.input(ListRefundTransactionsSchema.extend({ salesInvoiceId: z.number().int().positive() }))
		.output(z.array(RefundTransactionSchema)),
	/**
	 * CRD-5: what a refund linked to a posted credit memo may be, before it is
	 * requested: the lesser of the memo's remaining credit and the recorded
	 * refundable tender (posted payments, less withholding, settled and pending
	 * refunds). The server's own cap; read-only.
	 */
	refundableBalance: oc
		.route({ method: "GET", path: "/invoice-credits/refunds/refundable", tags: tag })
		.input(
			z.object({
				salesInvoiceId: z.number().int().positive(),
				linkedReturnRef: z.string().trim().min(1),
			})
		)
		.output(
			z.object({
				salesInvoiceId: z.number().int().positive(),
				linkedReturnRef: z.string(),
				maximum: z.string(),
				creditRemaining: z.string(),
				refundableTender: z.string(),
			})
		),
	requestRefund: oc
		.route({ method: "POST", path: "/invoice-credits/refunds", tags: tag })
		.input(
			RequestRefundTransactionSchema.extend({
				requestId: z.string().uuid(),
				linkedReturnRef: z.string().trim().min(1),
				refundMethod: z.enum(["cash", "card", "ewallet", "bank_transfer", "check"]),
				outputVatAmount: z.literal(0).optional(),
			})
		)
		.output(RefundTransactionSchema),
	approveRefund: oc
		.route({ method: "POST", path: "/invoice-credits/refunds/{id}/approve", tags: tag })
		.input(ApproveRefundTransactionSchema)
		.output(RefundTransactionSchema),
	rejectRefund: oc
		.route({ method: "POST", path: "/invoice-credits/refunds/{id}/reject", tags: tag })
		.input(RejectRefundTransactionSchema)
		.output(RefundTransactionSchema),
	postRefund: oc
		.route({ method: "POST", path: "/invoice-credits/refunds/{id}/post", tags: tag })
		.input(PostRefundTransactionSchema)
		.output(RefundTransactionSchema),
} as const
