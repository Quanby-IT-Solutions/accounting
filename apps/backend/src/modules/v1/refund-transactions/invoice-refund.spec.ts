import * as nest from "@nestjs/common"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import * as metadata from "../sales-returns/invoice-credit-metadata"

function fixture() {
	const invoice = {
		id: 1,
		companyId: "company",
		branchId: null,
		terminalId: null,
		customerId: null,
		invoiceNo: "INV-001",
		receiptNo: "INV-001",
		transactionNo: "TX-1",
		netAmount: "1120.00",
		outputVatAmount: "120.00",
		amountPaid: "1120.00",
		status: "paid",
		canonicalJournalEntryId: 5,
	}
	const credit = {
		id: 2,
		salesInvoiceId: 1,
		returnNo: "SR-2",
		returnAmount: "1120.00",
		outputVatAmount: "120.00",
		reason: "Return",
		returnedAt: new Date(),
		reversalJournalEntryId: 6,
		linkedRefundId: null as number | null,
	}
	const data: Record<string, any[]> = {
		refundTransactions: [],
		salesReturns: [credit],
		salesPayments: [
			{
				id: 3,
				canonicalJournalEntryId: 7,
				amount: "1000.00",
				paymentMethod: "cash",
				ewalletProvider: JSON.stringify({ withholdingApplied: "120.00" }),
				status: "posted",
				reversalJournalEntryId: null,
			},
		],
		salesInvoices: [invoice],
		looseleafSourceDocuments: [],
		chartOfAccounts: [],
	}
	function query(table: string) {
		const q: any = {
			where: () => q,
			orderBy: () => q,
			limit: () => q,
			for: () => q,
			then: (done: any) => Promise.resolve(data[table] ?? []).then(done),
		}
		return q
	}
	const tx: any = {
		select: () => ({ from: (table: string) => query(table) }),
		insert: (table: string) => ({
			values: (value: any) => ({
				onConflictDoNothing: async () => undefined,
				returning: async () => {
					const row = { ...value, id: 10 + data[table]!.length }
					data[table]!.push(row)
					return [row]
				},
				then: (done: any) => {
					data[table]!.push(value)
					return Promise.resolve().then(done)
				},
			}),
		}),
		update: (table: string) => ({
			set: (value: any) => ({
				where: async () => {
					for (const row of data[table] ?? []) Object.assign(row, value)
				},
			}),
		}),
	}
	tx.transaction = async (fn: any) => fn(tx)
	const canonical = { postWithinTransaction: jest.fn().mockResolvedValue({ journalEntryId: 20 }) },
		archive = { captureInvoice: jest.fn() },
		document = jest.fn()
	const module = { exports: {} as Record<string, any> }
	runInNewContext(
		ts.transpileModule(readFileSync(resolve(__dirname, "refund-transactions.service.ts"), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			process,
			Date,
			Number,
			Math,
			BigInt,
			Set,
			Map,
			require(name: string) {
				if (name === "@nestjs/common") return nest
				if (name === "node:crypto") return { randomUUID: () => "random" }
				if (name === "drizzle-orm")
					return Object.fromEntries(
						["and", "desc", "eq", "inArray", "isNotNull", "isNull"].map(key => [
							key,
							(...v: unknown[]) => v,
						])
					)
				if (name === "@repo/db/client") return { createDBClient: () => tx }
				if (name === "@repo/db/schema")
					return Object.fromEntries(Object.keys(data).map(key => [key, key]))
				if (name.endsWith("invoice-credit-metadata")) return metadata
				if (name.endsWith("adjustment-document.factory"))
					return { createPostedAdjustmentDocument: document }
				return {}
			},
		}
	)
	const service = new module.exports.RefundTransactionsService(canonical, archive)
	service.requireWorkspace = jest
		.fn()
		.mockResolvedValue({ actorId: "actor", companyId: "company", branchId: null })
	service.getInvoice = jest.fn().mockResolvedValue(invoice)
	service.get = jest.fn(async (id: number) => data.refundTransactions!.find(row => row.id === id))
	service.getRefundRow = jest.fn(async (id: number) =>
		data.refundTransactions!.find(row => row.id === id)
	)
	service.validateInvoiceReferences = jest.fn()
	service.validateRefundReferences = jest.fn()
	service.writeAudit = jest.fn()
	service.assertRefundVat = jest.fn()
	service.getOwnedJournal = jest.fn()
	service.selectLinkedReturn = jest.fn(async () => {
		if (credit.linkedRefundId !== null) throw new nest.BadRequestException("Already linked")
		return credit
	})
	service.persistReturnLink = jest.fn(async (_: unknown, id: number) => {
		credit.linkedRefundId = id
	})
	service.getLinkedReturn = jest.fn(async (id: number) =>
		credit.linkedRefundId === id ? credit : null
	)
	const postingAccount = service.getPostingAccountId.bind(service)
	service.getPostingAccountId = jest.fn(async (_: unknown, __: unknown, code: string) =>
		Number(code)
	)
	return { service, invoice, credit, data, tx, canonical, document, archive, postingAccount }
}
const request = {
	salesInvoiceId: 1,
	linkedReturnRef: "SR-2",
	refundReason: "Tender returned",
	refundMethod: "cash",
	refundAmount: 1000,
	requestId: "103afdad-6e38-46e6-8886-319879a26018",
}
it("caps actual tender separately from CWT and other pending refunds", async () => {
	const f = fixture()
	await expect(
		f.service.getRefundableBalance(
			1,
			{ companyId: "company", branchId: null },
			undefined,
			false,
			f.tx,
			f.credit
		)
	).resolves.toBe(1000)
	f.credit.returnAmount = "112.00"
	await expect(
		f.service.getRefundableBalance(
			1,
			{ companyId: "company", branchId: null },
			undefined,
			false,
			f.tx,
			f.credit
		)
	).resolves.toBe(112)
	f.data.refundTransactions!.push({
		id: 9,
		reason: "Other refund",
		refundAmount: "50.00",
		refundedAt: new Date(0),
		reversalJournalEntryId: null,
	})
	// Remaining receivable after the partial credit is 1008; cash overpayment is 112, less 50 reserved.
	await expect(
		f.service.getRefundableBalance(
			1,
			{ companyId: "company", branchId: null },
			undefined,
			true,
			f.tx,
			f.credit
		)
	).resolves.toBe(62)
})
it("replays an identical durable refund request before eligibility and detects mismatched details", async () => {
	const f = fixture()
	const created = await f.service.request(request, "actor")
	expect(metadata.refundMetadata(created.reason)?.requestId).toBe(request.requestId)
	expect(metadata.refundMetadata(created.reason)?.linkedReturnRef).toBe("SR-2")
	f.invoice.amountPaid = "0.00"
	f.invoice.status = "refunded"
	await expect(f.service.request(request, "actor")).resolves.toBe(created)
	expect(f.data.refundTransactions).toHaveLength(1)
	await expect(f.service.request({ ...request, refundAmount: 999 }, "actor")).rejects.toThrow(
		"different invoice credit details"
	)
})
it("records linked refund once with no second revenue or VAT reversal and retains CWT credit", async () => {
	const f = fixture()
	const created = await f.service.request(request, "actor")
	const original = { number: f.invoice.invoiceNo, net: f.invoice.netAmount }
	await f.service.post({ id: created.id }, "actor")
	const lines = f.canonical.postWithinTransaction.mock.calls[0]![1].lines
	expect(lines).toEqual([
		{ primaryAccountId: 1100, debit: 1000, credit: 0, memo: "Settle sales return customer credit" },
		{ primaryAccountId: 1010, debit: 0, credit: 1000, memo: "Cash / bank refund settlement" },
	])
	expect(f.invoice.amountPaid).toBe("120.00")
	expect(f.invoice.status).toBe("paid")
	expect(f.invoice.invoiceNo).toBe(original.number)
	expect(f.invoice.netAmount).toBe(original.net)
	await f.service.post({ id: created.id }, "actor")
	expect(f.canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
	expect(f.document).toHaveBeenCalledTimes(1)
})
it("rejects unlinked/credit-method refunds and excludes CWT-only settlement", async () => {
	const f = fixture()
	await expect(
		f.service.request({ ...request, linkedReturnRef: undefined }, "actor")
	).rejects.toThrow("posted invoice credit memo")
	await expect(f.service.request({ ...request, refundMethod: "credit" }, "actor")).rejects.toThrow(
		"stays on account"
	)
	f.data.salesPayments![0]!.amount = "0.00"
	await expect(f.service.request(request, "actor")).rejects.toThrow("exceeds refundable balance")
})
it("preserves request binding on rejection so rejected intents cannot recreate", async () => {
	const f = fixture()
	const created = await f.service.request({ ...request, notes: "Original note" }, "actor")
	await f.service.reject({ id: created.id, reason: "Not approved" }, "actor")
	expect(created.reason.startsWith("[REJECTED]")).toBe(true)
	expect(metadata.refundMetadata(created.reason)?.humanNotes).toBe(
		"Original note\nRejection: Not approved"
	)
	expect(metadata.refundMetadata(created.reason)?.requestId).toBe(request.requestId)
	expect(metadata.refundMetadata(created.reason)?.linkedReturnRef).toBe("SR-2")
	await expect(f.service.request({ ...request, notes: "Original note" }, "actor")).resolves.toBe(
		created
	)
	expect(f.data.refundTransactions).toHaveLength(1)
})

it("does not reclassify an existing invalid standard bank account", async () => {
	const f = fixture()
	const account = { id: 1020, accountType: "income", normalBalance: "credit" }
	f.data.chartOfAccounts!.push(account)
	await expect(f.postingAccount(f.tx, "company", "1020", "bank refund")).rejects.toThrow(
		"posting blocked"
	)
	expect(account).toEqual({ id: 1020, accountType: "income", normalBalance: "credit" })
})
