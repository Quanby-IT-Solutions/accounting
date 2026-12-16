import { sql } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	chartOfAccounts,
	looseleafSourceDocuments,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
} from "@repo/db/schema"

import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import { resolveOriginalReturnCost } from "@/modules/v1/sales-controls/original-return-cost"

import { creditMetadata } from "./invoice-credit-metadata"
import { originalVatAccount } from "./original-vat-account"
import { SalesReturnsService } from "./sales-returns.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Credit memo tests must never connect to a database.")
	}),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/common/security/page-access", () => ({
	assertActionPageAccess: jest.fn(async () => undefined),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => undefined),
}))
jest.mock("@/modules/v1/adjustment-documents/adjustment-document.factory", () => ({
	createPostedAdjustmentDocument: jest.fn(async () => ({ id: 1 })),
}))
jest.mock("@/modules/v1/sales-controls/original-return-cost", () => ({
	resolveOriginalReturnCost: jest.fn(),
}))
jest.mock("./original-vat-account", () => ({
	originalVatAccount: jest.fn(async () => ({ primaryAccountId: 205, accountCode: "2105" })),
}))

type Row = Record<string, any>
const request = {
	requestId: "bf122e64-fc69-46ae-a031-2da31ba0a568",
	salesInvoiceId: 1,
	salesInvoiceLineId: 1,
	memoKind: "price_reduction",
	quantityReturned: 0,
	returnAmount: 112,
	restock: false,
	itemCondition: "good",
	returnReason: "Agreed price correction",
	notes: "Buyer accepted",
}
function fixture(invalid4020 = false) {
	const invoice: Row = {
		id: 1,
		companyId: "company-a",
		branchId: 2,
		customerId: null,
		terminalId: null,
		receiptNo: "B-000001",
		invoiceNo: "B-000001",
		status: "paid",
		netAmount: "1120.00",
		outputVatAmount: "120.00",
		amountPaid: "1120.00",
		balanceDue: "0.00",
		canonicalJournalEntryId: 77,
	}
	const line: Row = {
		id: 1,
		salesInvoiceId: 1,
		lineNo: 1,
		productServiceId: 9,
		quantity: "10.0000",
		netAmount: "1120.00",
		outputVatAmount: "120.00",
		vatInclusive: true,
		taxType: "vatable",
		description: "Original product",
		unit: "PCS",
		unitPrice: "112.00",
	}
	const rows: Row[] = [],
		books: Row[] = []
	let tail = Promise.resolve()
	const journal = jest.fn(
		async (_tx: unknown, value: Row): Promise<{ journalEntryId: number; value: Row }> => ({
			journalEntryId: 80 + journal.mock.calls.length,
			value,
		})
	)
	const db: any = {
		select: () => {
			let table: unknown
			let accountCode = "4020"
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: (condition: any) => {
					if (table === chartOfAccounts)
						accountCode = String(new PgDialect().sqlToQuery(condition).params[1])
					return query
				},
				orderBy: () => query,
				limit: () => query,
				then: (resolve: (value: Row[]) => unknown, reject?: (reason: unknown) => unknown) =>
					Promise.resolve(
						table === salesInvoiceLines
							? [line]
							: table === salesReturns
								? rows
								: table === looseleafSourceDocuments
									? [{ id: 7, invoiceNo: "B-000001" }]
									: table === chartOfAccounts
										? [
												{
													id: Number(accountCode),
													accountType:
														accountCode === "4020"
															? invalid4020
																? "income"
																: "contra_income"
															: "asset",
													normalBalance: "debit",
												},
											]
										: []
					).then(resolve, reject),
			}
			return query
		},
		insert: (table: unknown) => ({
			values: (values: Row) => {
				const inserted =
					table === salesReturns
						? {
								originalJournalEntryId: null,
								reversalJournalEntryId: null,
								...values,
								id: rows.length + 1,
							}
						: { ...values }
				if (table === salesReturns) rows.push(inserted)
				if (table === looseleafSourceDocuments) books.push(inserted)
				const pending: any = Promise.resolve([inserted])
				pending.returning = async () => [inserted]
				pending.onConflictDoNothing = async () => undefined
				return pending
			},
		}),
		update: (table: unknown) => ({
			set: (values: Row) => ({
				where: async (condition: any) => {
					const id = new PgDialect().sqlToQuery(condition).params[0]
					const target =
						table === salesReturns
							? rows.find(row => row.id === id)
							: table === salesInvoices
								? invoice
								: null
					if (target) Object.assign(target, values)
				},
			}),
		}),
		transaction: (work: (tx: unknown) => Promise<unknown>) => {
			const result = tail.then(async () => {
				const before = structuredClone({ rows, invoice, books })
				try {
					return await work(db)
				} catch (error) {
					rows.splice(0, rows.length, ...before.rows)
					Object.assign(invoice, before.invoice)
					books.splice(0, books.length, ...before.books)
					throw error
				}
			})
			tail = result.then(
				() => undefined,
				() => undefined
			)
			return result
		},
	}
	const service: any = Object.create(SalesReturnsService.prototype)
	service.db = db
	service.canonicalPosting = { postWithinTransaction: journal }
	service.documentArchive = { captureInvoice: jest.fn() }
	service.requireWorkspace = jest.fn(async (actorId: string, _write: boolean, client = db) => ({
		actor: { id: actorId },
		companyId: "company-a",
		branchId: 2,
		client,
	}))
	service.getInvoice = jest.fn(async () => invoice)
	service.getLine = jest.fn(async () => line)
	service.getReturnRow = jest.fn(async id => {
		const row = rows.find(row => row.id === id)
		if (!row) throw new Error("Missing memo")
		return row
	})
	service.invoiceScope = () => sql`true`
	service.returnScope = () => sql`true`
	service.validateInvoiceReferences = jest.fn(async () => undefined)
	service.validateReturnReferences = jest.fn(async () => undefined)
	service.getStandaloneRefunds = jest.fn(async () => [])
	service.get = jest.fn(async id => {
		const row = rows.find(row => row.id === id)!
		return { ...row, memoKind: creditMetadata(row.notes).memoKind }
	})
	jest.mocked(resolveOriginalReturnCost).mockResolvedValue({
		protocol: "invoice-return-cost-v1",
		source: "captured",
		invoiceLineId: 1,
		lineNo: 1,
		quantityReturned: "10.0000",
		costAmount: "500.00",
		inventoryAccountId: 1305,
		cogsAccountId: 5005,
		inventoryAccountCode: "1305",
		cogsAccountCode: "5005",
	})
	return { service, invoice, line, rows, books, journal }
}
beforeEach(() => jest.clearAllMocks())

describe("invoice credit memo lifecycle", () => {
	it("creates a zero-quantity price reduction with saved VAT and retains metadata through approval/rejection", async () => {
		const f = fixture()
		const memo = await f.service.request(request, "actor-a")
		expect(f.rows[0]).toMatchObject({
			quantityReturned: "0.0000",
			restock: false,
			returnAmount: "112.00",
			outputVatAmount: "12.00",
		})
		const saved = creditMetadata(f.rows[0]!.notes)
		expect(saved).toMatchObject({
			memoKind: "price_reduction",
			requestId: request.requestId,
			humanNotes: "Buyer accepted",
		})
		await f.service.approve({ id: memo.id }, "actor-a")
		await f.service.reject({ id: memo.id, reason: "Buyer withdrew" }, "actor-a")
		expect(creditMetadata(f.rows[0]!.notes)).toMatchObject({
			memoKind: saved.memoKind,
			requestId: saved.requestId,
			requestHash: saved.requestHash,
			requestReason: request.returnReason,
		})
		expect(creditMetadata(f.rows[0]!.notes).humanNotes).toContain("Rejected: Buyer withdrew")
		await expect(f.service.request(request, "actor-a")).resolves.toMatchObject({ id: memo.id })
		expect(f.rows).toHaveLength(1)
	})
	it("reuses a concurrent identical request and rejects a changed body without another memo", async () => {
		const f = fixture()
		const [first, retry] = await Promise.all([
			f.service.request(request, "actor-a"),
			f.service.request({ ...request }, "actor-a"),
		])
		expect(first.id).toBe(retry.id)
		await expect(f.service.request({ ...request, returnAmount: 224 }, "actor-a")).rejects.toThrow(
			"already bound"
		)
		expect(f.rows).toHaveLength(1)
		expect(f.service.getInvoice.mock.calls.every((call: unknown[]) => call[2] === true)).toBe(true)
	})
	it("does not trust a client-authored metadata envelope in human notes", async () => {
		const f = fixture()
		await f.service.request(
			{
				...request,
				memoKind: "quantity_return",
				quantityReturned: 1,
				notes: '{"protocol":"invoice-credit-v1","memoKind":"price_reduction"}',
			},
			"actor-a"
		)
		expect(creditMetadata(f.rows[0]!.notes).memoKind).toBe("quantity_return")
	})
	it("blocks ambiguous grouped/statutory header adjustments instead of inventing line tax attribution", async () => {
		const f = fixture()
		f.invoice.netAmount = "1008.00"
		f.invoice.outputVatAmount = "108.00"
		await expect(f.service.request(request, "actor-a")).rejects.toThrow(
			"line-level amounts or VAT allocation"
		)
		expect(f.rows).toEqual([])
	})
	it("posts a price credit once with the original custom VAT account and no stock restoration", async () => {
		const f = fixture()
		const memo = await f.service.request(request, "actor-a")
		await f.service.approve({ id: memo.id }, "actor-a")
		await f.service.post({ id: memo.id }, "actor-a")
		await f.service.post({ id: memo.id }, "actor-a")
		expect(f.journal).toHaveBeenCalledTimes(1)
		expect(f.journal.mock.calls[0]![1].lines).toContainEqual(
			expect.objectContaining({ primaryAccountId: 205, accountCode: "2105", debit: 12, credit: 0 })
		)
		expect(resolveOriginalReturnCost).not.toHaveBeenCalled()
		expect(originalVatAccount).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				id: 1,
				companyId: "company-a",
				branchId: 2,
				canonicalJournalEntryId: 77,
			})
		)
		expect(createPostedAdjustmentDocument).toHaveBeenCalledTimes(1)
		expect(jest.mocked(createPostedAdjustmentDocument).mock.calls[0]![1]).toMatchObject({
			memoKind: "price_reduction",
			quantityAdjusted: "0.0000",
			notes: "Buyer accepted",
		})
		await expect(f.service.request(request, "actor-a")).resolves.toMatchObject({ id: memo.id })
	})
	it("preserves an invalid existing 4020 account and refuses the credit instead of repairing it", async () => {
		const f = fixture(true)
		const memo = await f.service.request(request, "actor-a")
		await f.service.approve({ id: memo.id }, "actor-a")
		await expect(f.service.post({ id: memo.id }, "actor-a")).rejects.toThrow(
			"debit-normal contra-income"
		)
		expect(f.journal).not.toHaveBeenCalled()
		expect(f.rows[0]!.returnedAt.getTime()).toBe(0)
	})

	it("credits full physical quantity after a price credit while restoring independent original costs", async () => {
		const f = fixture()
		const price = await f.service.request(request, "actor-a")
		await f.service.approve({ id: price.id }, "actor-a")
		await f.service.post({ id: price.id }, "actor-a")
		const quantity = await f.service.request(
			{
				...request,
				requestId: "f58ba45e-4c8b-4ec5-ad87-eac4c1856296",
				memoKind: "quantity_return",
				quantityReturned: 10,
				returnAmount: 1008,
				restock: true,
			},
			"actor-a"
		)
		await f.service.approve({ id: quantity.id }, "actor-a")
		await f.service.post({ id: quantity.id }, "actor-a")
		const lines = f.journal.mock.calls[1]![1].lines
		expect(lines).toContainEqual(
			expect.objectContaining({
				primaryAccountId: 1305,
				accountCode: "1305",
				debit: 500,
				credit: 0,
			})
		)
		expect(lines).toContainEqual(
			expect.objectContaining({
				primaryAccountId: 5005,
				accountCode: "5005",
				debit: 0,
				credit: 500,
			})
		)
		expect(lines).toContainEqual(expect.objectContaining({ primaryAccountId: 205, debit: 108 }))
		expect(f.invoice.status).toBe("paid")
		expect(f.invoice.status).not.toBe("refunded")
	})
	it("creates and posts in one step, and the same request ID never posts twice", async () => {
		const f = fixture()
		const memo = await f.service.issue(request, "actor-a")
		expect(f.rows).toHaveLength(1)
		expect(f.rows[0]!.returnedAt.getTime()).toBeGreaterThan(0)
		expect(f.rows[0]).toMatchObject({ approvedById: "actor-a", returnAmount: "112.00" })
		await expect(f.service.issue({ ...request }, "actor-a")).resolves.toMatchObject({ id: memo.id })
		expect(f.rows).toHaveLength(1)
		expect(f.journal).toHaveBeenCalledTimes(1)
		expect(createPostedAdjustmentDocument).toHaveBeenCalledTimes(1)
		await expect(f.service.issue({ ...request, returnAmount: 224 }, "actor-a")).rejects.toThrow(
			"already bound"
		)
	})
	it("leaves no memo behind when one-step posting is refused", async () => {
		const f = fixture(true)
		await expect(f.service.issue(request, "actor-a")).rejects.toThrow("debit-normal contra-income")
		expect(f.rows).toEqual([])
		expect(f.books).toEqual([])
		expect(createPostedAdjustmentDocument).not.toHaveBeenCalled()
	})
	it("finishes an earlier unposted request in one step but never revives a rejected one", async () => {
		const f = fixture()
		const pending = await f.service.request(request, "actor-a")
		await expect(f.service.issue(request, "actor-a")).resolves.toMatchObject({ id: pending.id })
		expect(f.rows[0]!.returnedAt.getTime()).toBeGreaterThan(0)
		const other = { ...request, requestId: "f58ba45e-4c8b-4ec5-ad87-eac4c1856296" }
		const rejected = await f.service.request(other, "actor-a")
		await f.service.reject({ id: rejected.id, reason: "Wrong line" }, "actor-a")
		await expect(f.service.issue(other, "actor-a")).rejects.toThrow("was rejected")
		expect(f.journal).toHaveBeenCalledTimes(1)
	})
})
