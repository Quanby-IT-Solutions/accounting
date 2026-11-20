import { CreateApSupplierInvoiceSchema } from "../../../../../../packages/contracts/src/modules/v1/accounts-payable-ap/accounts-payable-ap.schema"
import { AccountsPayableService } from "./accounts-payable-ap.service"

function transactionFixture(rows: Record<string, any[]> = {}) {
	const pending: any[] = []
	const committed: any[] = []
	const tx: any = {
		execute: jest.fn().mockResolvedValue([]),
		select: jest.fn(() => {
			const q: any = { from: () => q, where: () => q, limit: () => q, orderBy: () => q, for: () => q, innerJoin: () => q, then: (r: any, rej: any) => Promise.resolve([]).then(r, rej) }
			return q
		}),
		insert: jest.fn((table: any) => ({
			values: (v: any) => {
				pending.push({ table, values: v })
				const result = [{ id: 41, ...v }]
				const q: any = { returning: async () => result, onConflictDoUpdate: async () => result, then: (r: any, rej: any) => Promise.resolve(result).then(r, rej) }
				return q
			},
		})),
		update: jest.fn((table: any) => ({ set: (v: any) => ({ where: async () => pending.push({ table, values: v }) }) })),
	}
	const db = { transaction: jest.fn(async (cb: any) => { try { const r = await cb(tx); committed.push(...pending); return r } catch (e) { pending.splice(0); throw e } }) }
	return { tx, db, pending, committed }
}

function service(fixture: any) {
	const target: any = Object.create(AccountsPayableService.prototype)
	target.db = fixture.db
	target.resolveUserWorkspace = jest.fn().mockResolvedValue({ companyId: "company-a", branchId: null })
	target.getSupplier = jest.fn().mockResolvedValue({ id: 3, name: "Supplier", tin: "000-000-000-000", address: "Test address" })
	target.accountMap = jest.fn().mockResolvedValue({ expense: 50, inputTax: 13, apControl: 21, cash: 10, supplierAdvance: 12 })
	target.buyerVatRegistration = jest.fn().mockResolvedValue("vat")
	target.canonicalPosting = { postWithinTransaction: jest.fn().mockResolvedValue({ journalEntryId: 999 }) }
	target.matchPurchaseOrder = jest.fn().mockResolvedValue({ matchedPoLineIds: [], discrepancyStatus: "none", notes: null })
	target.assertUninvoicedOrder = jest.fn().mockResolvedValue(undefined)
	target.assertNoDuplicateInvoice = jest.fn().mockResolvedValue(undefined)
	target.insertLines = jest.fn().mockResolvedValue(undefined)
	target.writeAudit = jest.fn().mockResolvedValue(undefined)
	target.getInvoiceRow = jest.fn().mockResolvedValue({ id: 41, companyId: "company-a", branchId: null, invoiceNo: "SUP-NEW", invoiceDate: new Date("2025-06-15") })
	target.getInvoice = jest.fn().mockResolvedValue({ id: 41 })
	target.verifyInvoiceAttachment = jest.fn().mockResolvedValue(undefined)
	target.createVoucherWithinTransaction = jest.fn().mockResolvedValue(undefined)
	// do NOT mock postInvoiceWithinTransaction; let it run
	return target
}

test("repro 2025 date", async () => {
	const fixture = transactionFixture()
	const target = service(fixture)
	const input = CreateApSupplierInvoiceSchema.parse({
		cashDisbursement: { paymentMethod: "cash" },
		supplierId: 3,
		invoiceNo: "SUP-NEW",
		invoiceDate: "2025-06-15",
		hasReceipt: true,
		lines: [{ description: "Paper", quantity: 2, unitCost: 500, taxAmount: 120 }],
	})
	try {
		const r = await target.createInvoice(input, "actor-a")
		console.log("OK", JSON.stringify(r)?.slice(0, 200))
	} catch (e: any) {
		console.log("ERR", e?.message)
		console.log("STACK", e?.stack?.slice(0, 800))
	}
})
