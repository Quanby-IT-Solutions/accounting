import { salesInvoiceLines } from "@repo/db/schema"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

describe("invoice read payment status after credits", () => {
	it.each([
		["60.00", "0.00", "paid", "paid", "return credit settles the remaining sixty"],
		["80.00", "0.00", "paid", "paid", "remaining collections exceed the credited amount"],
		[
			"50.00",
			"10.00",
			"partially_paid",
			"partially_paid",
			"reversal reopens only the remaining ten",
		],
		["0.00", "60.00", "posted", "unpaid", "credit leaves an unpaid remainder"],
		["0.00", "0.00", "refunded", "unpaid", "fully credited invoice has no collection"],
		["100.00", "0.00", "paid", "paid", "ordinary fully paid invoice"],
		["40.00", "60.00", "partially_paid", "partially_paid", "ordinary partial collection"],
		["0.00", "100.00", "posted", "unpaid", "ordinary unpaid invoice"],
	])(
		"reads paid=%s and balance=%s as %s (%s; %s)",
		async (amountPaid, balanceDue, status, paymentStatus) => {
			const invoice = {
				id: 5,
				companyId: "company-a",
				branchId: null,
				terminalId: null,
				customerId: null,
				canonicalJournalEntryId: null,
				sellerVatRegistrationType: "non_vat",
				documentType: "sales_invoice",
				receiptNo: "INV-5",
				invoiceNo: "INV-5",
				transactionNo: "TX-5",
				transactionDate: new Date("2026-11-05T00:00:00Z"),
				status,
				amountPaid,
				balanceDue,
				netAmount: "100.00",
				grossAmount: "100.00",
				outputVatAmount: "0.00",
			}
			const line = {
				id: 1,
				salesInvoiceId: 5,
				lineNo: 1,
				description: "Original service",
				quantity: "1.00",
				unitPrice: "100.00",
				grossAmount: "100.00",
				netAmount: "100.00",
				outputVatAmount: "0.00",
				taxType: "non_vat",
			}
			const before = structuredClone({ invoice, line })
			const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
			service.db = {
				execute: jest.fn(async () => ({ rows: [] })),
				select: () => {
					let table: unknown
					const query: any = {
						from: (value: unknown) => {
							table = value
							return query
						},
						where: () => query,
						orderBy: () => Promise.resolve(table === salesInvoiceLines ? [line] : []),
					}
					return query
				},
			}
			const [result] = await service.hydrateInvoices([invoice])
			expect(result).toMatchObject({
				status,
				paymentStatus,
				amountPaid,
				balanceDue,
				netAmount: "100.00",
				grossAmount: "100.00",
				outputVatAmount: "0.00",
				sellerVatRegistrationType: "non_vat",
				lineItems: [
					expect.objectContaining({
						netAmount: "100.00",
						description: "Original service",
						taxType: "non_vat",
					}),
				],
			})
			expect({ invoice, line }).toEqual(before)
		}
	)
})
