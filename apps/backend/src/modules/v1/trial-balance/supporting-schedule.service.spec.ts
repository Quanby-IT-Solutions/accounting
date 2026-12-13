import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	apSupplierInvoices,
	apVouchers,
	looseleafSourceDocuments,
	refundTransactions,
	salesDiscounts,
	salesInvoices,
	salesPayments,
	salesReturns,
} from "@repo/db/schema"

import { SupportingScheduleService } from "./supporting-schedule.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
const date = new Date("2026-11-10T04:00:00Z")
function fixture(purchase = false) {
	const rows = new Map<unknown, unknown[]>()
	const readFilters: { table: unknown; sql: string; params: unknown[] }[] = []
	const invoice = {
		id: 5,
		companyId: "company-a",
		canonicalJournalEntryId: 1,
		journalEntryId: 1,
		reversalJournalEntryId: null,
		invoiceNo: purchase ? "SUP-5" : "SI-5",
		transactionNo: "TXN-5",
		netAmount: "100.00",
		totalAmount: "100.00",
		transactionDate: date,
		invoiceDate: date,
		customerId: 7,
		supplierId: 8,
		sourceCustomerName: null,
	}
	rows.set(salesInvoices, purchase ? [] : [{ invoice, party: "Customer Seven" }])
	rows.set(apSupplierInvoices, purchase ? [{ invoice, party: "Vendor Eight" }] : [])
	rows.set(
		salesPayments,
		purchase
			? []
			: [
					{
						row: {
							salesInvoiceId: 5,
							canonicalJournalEntryId: 2,
							amount: "40.00",
							receivedAt: date,
						},
					},
					{
						row: {
							salesInvoiceId: 5,
							canonicalJournalEntryId: 99,
							amount: "60.00",
							receivedAt: new Date("2026-12-01T04:00:00Z"),
						},
					},
				]
	)
	rows.set(salesReturns, [])
	rows.set(refundTransactions, [])
	rows.set(adjustmentDocuments, [])
	rows.set(
		apVouchers,
		purchase
			? [
					{
						row: {
							supplierInvoiceId: 5,
							paymentJournalEntryId: 2,
							reversalJournalEntryId: null,
							amount: "40.00",
							paidAt: date,
						},
					},
				]
			: []
	)
	rows.set(looseleafSourceDocuments, [{ id: 77, entryId: 1 }])
	const tx = {
		select: jest.fn(() => {
			let table: unknown
			let filter: any
			const q: any = {
				from: (value: unknown) => {
					table = value
					return q
				},
				where: (value: unknown) => {
					filter = value
					return q
				},
				leftJoin: () => q,
				innerJoin: () => q,
				then: (resolve: any) => {
					const query = new PgDialect().sqlToQuery(filter)
					readFilters.push({ table, ...query })
					return Promise.resolve(rows.get(table) ?? []).then(resolve)
				},
			}
			return q
		}),
	}
	const transaction = jest.fn(async (callback: any, _options: unknown) => callback(tx))
	jest.mocked(createDBClient).mockReturnValue({ transaction } as any)
	const account = {
		accountId: 900,
		accountCode: "CUSTOM-CONTROL",
		accountName: "Actual company control",
		classification: purchase ? "liability" : "asset",
		normalBalance: purchase ? ("credit" as const) : ("debit" as const),
	}
	const gl = (
		entryId: number,
		lineId: number,
		accountId: number,
		debitAmount: string,
		creditAmount: string
	) => ({
		...account,
		entryId,
		lineId,
		accountId,
		accountCode: accountId === 900 ? "CUSTOM-CONTROL" : "OTHER",
		entryDate: date,
		referenceNo: `JE-${entryId}`,
		description: "Posted source",
		sourceModule: null,
		sourceDocumentType: null,
		debitAmount,
		creditAmount,
	})
	const ledger = purchase
		? [gl(1, 11, 900, "0", "100"), gl(1, 12, 901, "100", "0"), gl(2, 21, 900, "40", "0")]
		: [gl(1, 11, 900, "100", "0"), gl(1, 12, 901, "0", "100"), gl(2, 21, 900, "0", "40")]
	const trial = {
		get: jest.fn().mockResolvedValue({
			id: 4,
			companyId: "company-a",
			periodStart: "2026-11-01",
			periodEnd: "2026-11-30",
			lines: [
				{
					id: 10,
					...account,
					endingDebit: purchase ? "0.00" : "60.00",
					endingCredit: purchase ? "60.00" : "0.00",
				},
			],
		}),
		ledgerRows: jest.fn().mockResolvedValue(ledger),
	}
	return {
		service: new SupportingScheduleService(trial as any),
		trial,
		transaction,
		tx,
		readFilters,
		rows,
	}
}

describe("supporting schedule source integration", () => {
	it.each([false, true])(
		"reads independent %s invoice/settlement amounts with tenant scope and real invoice view identity",
		async purchase => {
			const { service, transaction, tx, readFilters, trial } = fixture(purchase)
			const result = await service.get({ runId: 4, lineId: 10 }, "actor-a")
			expect(result.status).toBe("reconciled")
			expect(result.scheduleTotal).toBe("60.00")
			expect(result.invoices[0]?.invoice).toEqual({
				kind: purchase ? "purchase" : "sales",
				id: 5,
				invoiceNo: purchase ? "SUP-5" : "SI-5",
				bookSourceId: 77,
			})
			expect(result.entries.every(row => row.invoice?.id === 5)).toBe(true)
			expect(trial.get).toHaveBeenCalledWith(4, "actor-a")
			expect(trial.ledgerRows).toHaveBeenCalledWith(
				"company-a",
				new Date("2026-11-30T15:59:59.999Z"),
				tx
			)
			expect(transaction.mock.calls[0]?.[1]).toEqual({
				isolationLevel: "repeatable read",
				accessMode: "read only",
			})
			expect(tx.select).toHaveBeenCalledTimes(9)
			for (const filter of readFilters) expect(filter.params).toContain("company-a")
			const vouchers = readFilters.find(filter => filter.table === apVouchers)!
			expect(vouchers.sql).toContain('"ap_vouchers"."company_id"')
			expect(vouchers.sql).toContain('"purchase_invoice"."company_id"')
		}
	)
	it("includes posted return credits and linked refunds once using source amounts", async () => {
		const { service, rows, trial } = fixture()
		const ledger = await trial.ledgerRows()
		const base = ledger[0]!
		trial.ledgerRows.mockResolvedValue([
			...ledger,
			{ ...base, entryId: 3, lineId: 31, debitAmount: "0.00", creditAmount: "20.00" },
			{ ...base, entryId: 4, lineId: 41, debitAmount: "20.00", creditAmount: "0.00" },
		])
		rows.set(salesReturns, [
			{
				row: {
					salesInvoiceId: 5,
					reversalJournalEntryId: 3,
					returnAmount: "20.00",
					returnedAt: date,
					reason: "Approved credit",
					linkedRefundId: 8,
				},
			},
		])
		rows.set(refundTransactions, [
			{
				row: {
					id: 8,
					salesInvoiceId: 5,
					reversalJournalEntryId: 4,
					refundAmount: "20.00",
					refundedAt: date,
					reason: "Settle credit",
				},
			},
		])
		const result = await service.get({ runId: 4, lineId: 10 }, "actor-a")
		expect(result.status).toBe("reconciled")
		expect(result.scheduleTotal).toBe("60.00")
		expect(result.entries.every(row => row.invoice?.id === 5)).toBe(true)
	})

	it("uses signed reversal payment records once, not both the row and reversal pointers", async () => {
		const { service, rows } = fixture()
		rows.set(salesPayments, [
			{
				row: {
					salesInvoiceId: 5,
					canonicalJournalEntryId: 2,
					reversalJournalEntryId: 99,
					amount: "40.00",
					receivedAt: date,
				},
			},
		])
		const result = await service.get({ runId: 4, lineId: 10 }, "actor-a")
		expect(result.scheduleTotal).toBe("60.00")
	})

	it.each([
		["verified original", "5.00", date, 1, false, "reconciled", "0.00"],
		["amount differs", "4.00", date, 1, false, "unsupported", "0.00"],
		[
			"later on original journal",
			"5.00",
			new Date("2026-11-12T04:00:00Z"),
			1,
			false,
			"unsupported",
			"0.00",
		],
		["duplicate original records", "5.00", date, 1, true, "unsupported", "0.00"],
		["separate later journal", "5.00", date, 3, false, "unsupported", "5.00"],
	] as const)(
		"checks %s discount provenance without recomputing the recorded amounts",
		async (_label, amount, createdAt, entryId, duplicate, status, difference) => {
			const { service, rows, trial } = fixture()
			const [sale] = rows.get(salesInvoices) as [{ invoice: Record<string, unknown> }]
			Object.assign(sale.invoice, {
				recordOrigin: "system_issued",
				grossAmount: "105.00",
				discountAmount: "5.00",
				postedAt: date,
			})
			const base = await trial.ledgerRows()
			const ledger = base.map((record: (typeof base)[number]) =>
				record.entryId === 1
					? {
							...record,
							entryStatus: "Posted",
							sourceModule: "sales-invoice",
							sourceDocumentType: "sales_invoice",
							sourceRecordId: "5",
						}
					: record
			)
			if (entryId === 3) {
				ledger.push({
					...ledger[0],
					entryId: 3,
					lineId: 31,
					debitAmount: "0.00",
					creditAmount: "5.00",
					sourceModule: "discounts",
					sourceDocumentType: "sales_discount",
					sourceRecordId: "8",
				})
				const run = await trial.get()
				run.lines[0].endingDebit = "55.00"
				trial.get.mockResolvedValue(run)
			}
			trial.ledgerRows.mockResolvedValue(ledger)
			const discount = {
				id: 8,
				salesInvoiceId: 5,
				canonicalJournalEntryId: entryId,
				amount,
				createdAt,
				approvedById: "actor-a",
				reversalOfId: null,
			}
			rows.set(
				salesDiscounts,
				duplicate ? [{ row: discount }, { row: { ...discount, id: 9 } }] : [{ row: discount }]
			)

			const result = await service.get({ runId: 4, lineId: 10 }, "actor-a")
			expect(result).toMatchObject({ status, scheduleTotal: "60.00", difference })
		}
	)
})
