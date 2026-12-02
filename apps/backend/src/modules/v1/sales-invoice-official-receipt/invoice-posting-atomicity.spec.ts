import { PgDialect } from "drizzle-orm/pg-core"

import { auditLogs, documentSeries, salesInvoiceLines, salesInvoices } from "@repo/db/schema"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

function fixture() {
	const state = {
		nextNo: 1,
		lines: [] as any[],
		invoice: {
			id: 5,
			companyId: "company-a",
			invoiceNo: "SI-5",
			transactionNo: "TXN-5",
			transactionDate: new Date(),
			documentType: "sales_invoice",
			status: "draft",
			salesType: "cash",
			amountPaid: "0.00",
			netAmount: "100.00",
			canonicalJournalEntryId: null,
		} as any,
		books: [] as any[],
		audits: [] as any[],
		journals: [] as any[],
		collections: [] as any[],
		documents: [] as any[],
		eisSubmissions: [] as any[],
	}
	const line = {
		productServiceId: 1,
		unit: "PCS",
		description: "Test item",
		quantity: "1",
		unitPrice: "100.00",
		discountAmount: "0.00",
		taxConfigId: 2,
		vatInclusive: false,
	}
	const locks: unknown[] = []
	const tx = {
		execute: jest.fn(),
		select: () => {
			let table: unknown
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: () => query,
				limit: () => query,
				for: async () => {
					locks.push(table)
					return [state.invoice]
				},
				orderBy: async () => (table === salesInvoiceLines ? [line] : []),
			}
			return query
		},
		update: (table: unknown) => ({
			set: (value: any) => ({
				where: async () => {
					if (table === salesInvoices) Object.assign(state.invoice, value)
				},
			}),
		}),
		insert: (table: unknown) => ({
			values: async (value: any) => {
				if (table === auditLogs) {
					state.audits.push(value)
					return
				}
				state.books.push(value)
			},
		}),
	}
	let insideTransaction = false
	const transaction = jest.fn(async (operation: (client: typeof tx) => Promise<unknown>) => {
		const before = structuredClone(state)
		insideTransaction = true
		try {
			return await operation(tx)
		} catch (error) {
			Object.assign(state, before)
			throw error
		} finally {
			insideTransaction = false
		}
	})
	const canonical = {
		postWithinTransaction: jest.fn(async (client: unknown, value: any) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.journals.push(value)
			return { journalEntryId: 77 }
		}),
	}
	const payments = {
		createWithinTransaction: jest.fn(async (client: unknown, value: any) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.collections.push(value)
			const cash = Number(value.amountApplied ?? 0)
			const withholding = Number(value.withholdingApplied ?? 0)
			const settled = (Math.round((cash + withholding) * 100) / 100).toFixed(2)
			Object.assign(state.invoice, { status: "paid", amountPaid: settled, balanceDue: "0.00" })
			return { id: 10 }
		}),
	}
	const archive = {
		captureInvoice: jest.fn(async (client: unknown, id: number, event: string) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.documents.push({ id, event, invoice: structuredClone(state.invoice) })
		}),
	}
	const eis = {
		capture: jest.fn(async (client: unknown, invoiceId: number, lines: unknown[]) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.eisSubmissions.push({
				invoiceId,
				transactionDate: state.invoice.transactionDate,
				lines: structuredClone(lines),
			})
			return "synthetic-eis-submission"
		}),
	}
	const service = new SalesInvoiceOfficialReceiptService(
		canonical as never,
		payments as never,
		archive as never,
		eis
	)
	Object.defineProperty(service, "db", { value: { transaction } })
	jest.spyOn(service as any, "getInvoiceRow").mockImplementation(async () => state.invoice)
	jest.spyOn(service as any, "assertCompany").mockResolvedValue(undefined)
	jest.spyOn(service, "assertInvoiceScope").mockResolvedValue(undefined)
	jest.spyOn(service as any, "assertPostingPreconditions").mockResolvedValue(undefined)
	jest.spyOn(service as any, "getPostingAccountId").mockResolvedValue(1010)
	jest.spyOn(service as any, "computeTotals").mockResolvedValue({
		grossAmount: "100.00",
		lines: [
			{
				...line,
				quantity: "1.0000",
				lineNo: 1,
				taxType: "non_vat",
				cogsAmount: "0.00",
				inventoryReduction: "0.00",
			},
		],
		sellerVatRegistrationType: "non_vat",
		netAmount: "100.00",
		discountAmount: "0.00",
		vatableAmount: "0.00",
		zeroRatedAmount: "0.00",
		vatExemptAmount: "100.00",
		outputVatAmount: "0.00",
	})
	jest.spyOn(service as any, "buildPostingAggregates").mockResolvedValue([
		{ accountId: 1100, debit: "100.00", credit: "0.00" },
		{ accountId: 4000, debit: "0.00", credit: "100.00" },
	])
	jest.spyOn(service, "get").mockImplementation(async () => ({ ...state.invoice }) as never)
	return { service, payments, canonical, archive, eis, transaction, state, tx, locks }
}

function creationFixture() {
	const target = fixture()
	const { service, state, tx } = target
	state.invoice = null
	tx.execute.mockImplementation(async () => ({
		rows: [{ id: 1, nextNo: state.nextNo, endNo: 100, invoiceNumberDigits: 6 }],
	}))
	tx.select = () => {
		let table: unknown
		const query: any = {
			from: (value: unknown) => {
				table = value
				return query
			},
			where: () => query,
			limit: () => query,
			for: async () => (state.invoice ? [state.invoice] : []),
			orderBy: async () => (table === salesInvoiceLines ? state.lines : []),
		}
		return query
	}
	tx.update = (table: unknown) => ({
		set: (value: any) => ({
			where: async () => {
				if (table === salesInvoices) Object.assign(state.invoice, value)
				if (table === documentSeries) state.nextNo = value.nextNo
				if (table === salesInvoiceLines) Object.assign(state.lines[0], value)
			},
		}),
	})
	tx.insert = ((table: unknown) => ({
		values: (value: any) => {
			if (table === salesInvoices) {
				state.invoice = { id: 5, canonicalJournalEntryId: null, ...value }
				return { returning: async () => [state.invoice] }
			}
			if (table === salesInvoiceLines) state.lines.push(...value)
			else if (table === auditLogs) state.audits.push(value)
			else state.books.push(value)
			return Promise.resolve()
		},
	})) as typeof tx.insert
	jest.spyOn(service as any, "assertCreateUpdatePreconditions").mockResolvedValue(undefined)
	jest
		.spyOn(service as any, "getCustomer")
		.mockResolvedValue({ id: 1, companyId: "company-a", name: "Customer" })
	const postWithinTransaction = jest.spyOn(service as any, "postWithinTransaction")
	const input = {
		companyId: "company-a",
		customerId: 1,
		documentType: "sales_invoice",
		salesType: "cash",
		transactionDate: "2026-11-25",
		lineItems: [
			{
				productServiceId: 1,
				unit: "PCS",
				description: "Test item",
				quantity: "1",
				unitPrice: "100.00",
				taxConfigId: 2,
				vatInclusive: false,
			},
		],
	} as any
	return { ...target, input, postWithinTransaction }
}

describe("creating and posting an invoice atomically", () => {
	it.each([
		["credit", "posted", 0],
		["cash", "paid", 1],
	])(
		"creates and posts a %s invoice through the actual posting method in one transaction",
		async (salesType, status, paymentCount) => {
			const {
				service,
				state,
				tx,
				input,
				transaction,
				canonical,
				payments,
				archive,
				postWithinTransaction,
			} = creationFixture()
			const result = await service.create({ ...input, salesType }, {}, "actor")
			expect(result).toMatchObject({ id: 5, invoiceNo: "000001", status })
			expect(transaction).toHaveBeenCalledTimes(1)
			expect(postWithinTransaction).toHaveBeenCalledWith(tx, 5, "actor")
			expect(canonical.postWithinTransaction).toHaveBeenCalledWith(tx, expect.anything())
			expect(payments.createWithinTransaction).toHaveBeenCalledTimes(Number(paymentCount))
			expect(state.nextNo).toBe(2)
			expect(state.lines).toHaveLength(1)
			expect(state.books).toHaveLength(1)
			expect(state.journals).toHaveLength(1)
			expect(state.collections).toHaveLength(Number(paymentCount))
			expect(archive.captureInvoice).toHaveBeenNthCalledWith(1, tx, 5, "draft_created", "actor")
			expect(archive.captureInvoice).toHaveBeenNthCalledWith(
				2,
				tx,
				5,
				"invoice_posted",
				"actor",
				expect.arrayContaining([expect.objectContaining({ lineNo: 1, costAmount: "0.00" })])
			)
		}
	)

	it("resolves cash before the first canonical posting takes shared account locks", async () => {
		const { service, input, canonical, tx } = creationFixture()
		await service.create(input, {}, "actor")
		const accountLookup = (service as any).getPostingAccountId as jest.Mock
		expect(accountLookup).toHaveBeenCalledWith(tx, "company-a", "1010", "cash settlement")
		expect(accountLookup.mock.invocationCallOrder[0]).toBeLessThan(
			canonical.postWithinTransaction.mock.invocationCallOrder[0]!
		)
	})

	it.each(["journal", "payment"])(
		"rolls back the new invoice, serial, and books when %s posting fails, then retries cleanly",
		async failure => {
			const { service, state, input, canonical, payments, transaction } = creationFixture()
			const before = structuredClone(state)
			const failingCollaborator =
				failure === "journal" ? canonical.postWithinTransaction : payments.createWithinTransaction
			failingCollaborator.mockRejectedValueOnce(new Error(`${failure} unavailable`))
			await expect(service.create(input, {}, "actor")).rejects.toThrow(`${failure} unavailable`)
			expect(state).toEqual(before)
			expect(service.get).not.toHaveBeenCalled()
			await expect(service.create(input, {}, "actor")).resolves.toMatchObject({
				id: 5,
				invoiceNo: "000001",
				status: "paid",
			})
			expect(transaction).toHaveBeenCalledTimes(2)
			expect(state.nextNo).toBe(2)
			expect(state.lines).toHaveLength(1)
			expect(state.books).toHaveLength(1)
			expect(state.journals).toHaveLength(1)
			expect(state.collections).toHaveLength(1)
		}
	)
})

describe("posting a saved BNPC discount", () => {
	it("keeps the capped 5% discount instead of recomputing the bill at full price", async () => {
		const { service, state } = fixture()
		Object.assign(state.invoice, {
			sellerVatRegistrationType: "vat",
			grossAmount: "3000.00",
			discountAmount: "125.00",
			vatableAmount: "2566.96",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "308.04",
			netAmount: "2875.00",
			scPwdDiscount: "125.00",
			statutoryBenefitVerification: { identityVerified: true },
			statutoryDiscountBreakdown: [
				{ policyCode: "bnpc_general_5", lineNo: 1, discountAmount: "125.00" },
			],
		})
		const computeTotals = jest.spyOn(service as any, "computeTotals")
		jest.spyOn(service as any, "computeRecordedInvoiceTotals").mockResolvedValue({
			sellerVatRegistrationType: "vat",
			grossAmount: "3000.00",
			discountAmount: "125.00",
			vatableAmount: "2566.96",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "308.04",
			netAmount: "2875.00",
			statutoryDiscountAmount: "125.00",
			statutoryDiscountBreakdown: state.invoice.statutoryDiscountBreakdown,
			lines: [
				{
					lineNo: 1,
					taxConfigId: 2,
					taxType: "vatable",
					vatInclusive: true,
					grossAmount: "3000.00",
					discountAmount: "125.00",
					outputVatAmount: "308.04",
					netAmount: "2875.00",
				},
			],
		})
		await service.post(5, "actor")
		expect(computeTotals).not.toHaveBeenCalled()
		expect(state.invoice).toMatchObject({ netAmount: "2875.00", discountAmount: "125.00" })
		expect(state.documents.at(-1)).toMatchObject({
			event: "invoice_posted",
			invoice: { netAmount: "2875.00", discountAmount: "125.00" },
		})
	})
})

describe("invoice posting with durable EIS capture", () => {
	it("captures a manually posted invoice inside the financial transaction before cash collection", async () => {
		const { service, eis, state, tx, payments } = fixture()
		await service.post(5, "actor")
		expect(eis.capture).toHaveBeenCalledWith(tx, 5, expect.any(Array))
		expect(eis.capture.mock.invocationCallOrder[0]).toBeLessThan(
			payments.createWithinTransaction.mock.invocationCallOrder[0]!
		)
		expect(state.eisSubmissions).toHaveLength(1)
	})
	it("captures automatically posted sales once and does not enqueue again on repeated posting", async () => {
		const { service, eis, input, state } = creationFixture()
		await service.create(input, {}, "actor")
		await service.post(5, "actor")
		expect(eis.capture).toHaveBeenCalledTimes(1)
		expect(state.eisSubmissions).toHaveLength(1)
	})
	it("rolls back the invoice, serial and accounting work if EIS capture cannot be saved", async () => {
		const { service, eis, input, state, payments } = creationFixture()
		const before = structuredClone(state)
		eis.capture.mockRejectedValueOnce(new Error("EIS outbox unavailable"))
		await expect(service.create(input, {}, "actor")).rejects.toThrow("EIS outbox unavailable")
		expect(state).toEqual(before)
		expect(payments.createWithinTransaction).not.toHaveBeenCalled()
		await service.create(input, {}, "actor")
		expect(state.eisSubmissions).toHaveLength(1)
	})
	it("rolls back EIS capture if the later cash transaction fails", async () => {
		const { service, state, payments } = fixture()
		payments.createWithinTransaction.mockRejectedValueOnce(new Error("Payment failed"))
		await expect(service.post(5, "actor")).rejects.toThrow("Payment failed")
		expect(state.eisSubmissions).toHaveLength(0)
		expect(state.invoice.status).toBe("draft")
	})
	it("keeps offline draft synchronization out of the EIS queue", async () => {
		const { service, eis, input, state } = creationFixture()
		await service.create(input, { draftOnly: true }, "actor")
		expect(state.invoice.status).toBe("draft")
		expect(eis.capture).not.toHaveBeenCalled()
	})
})

describe("invoice to journal posting transaction", () => {
	it("rolls back issued status and accounting writes when durable invoice capture fails", async () => {
		const { service, archive, state, payments } = fixture()
		archive.captureInvoice.mockRejectedValueOnce(new Error("archive schema unavailable"))
		await expect(service.post(5, "actor")).rejects.toThrow("archive schema unavailable")
		expect(state.invoice.status).toBe("draft")
		expect(state.invoice.canonicalJournalEntryId).toBeNull()
		expect(state.books).toHaveLength(0)
		expect(state.journals).toHaveLength(0)
		expect(state.documents).toHaveLength(0)
		expect(payments.createWithinTransaction).not.toHaveBeenCalled()
	})
	it("allocates a twelve-digit number for a legacy draft with an unassigned invoice number", async () => {
		const { service, state, tx } = fixture()
		state.invoice.invoiceNo = ""
		tx.execute.mockResolvedValue({
			rows: [{ id: 1, nextNo: "123456789012", endNo: "123456789099", invoiceNumberDigits: 12 }],
		})
		expect(await service.post(5)).toMatchObject({ invoiceNo: "123456789012" })
		expect(
			tx.execute.mock.calls.filter(([statement]) =>
				new PgDialect().sqlToQuery(statement).sql.includes("FROM document_series")
			)
		).toHaveLength(1)
	})

	it("preserves a draft's assigned number without allocating or reformatting it", async () => {
		const { service, state, tx } = fixture()
		state.invoice.invoiceNo = "000005"
		expect(await service.post(5)).toMatchObject({ invoiceNo: "000005" })
		expect(
			tx.execute.mock.calls.some(([statement]) =>
				new PgDialect().sqlToQuery(statement).sql.includes("FROM document_series")
			)
		).toBe(false)
	})

	it("uses the selected branch allocator for a blank-number legacy draft", async () => {
		const { service, state, tx } = fixture()
		state.invoice.invoiceNo = ""
		state.invoice.branchId = 12
		const branch = jest.spyOn(service as any, "issueBranchSeriesNumber").mockResolvedValue({
			invoiceNo: "BR-000007",
			seriesCode: "012",
			seriesNumber: 7,
		})
		await expect(service.post(5)).resolves.toMatchObject({ invoiceNo: "BR-000007" })
		expect(branch).toHaveBeenCalledWith(
			tx,
			{ companyId: "company-a", branchId: 12 },
			"sales_invoice",
			expect.any(Date),
			12
		)
		expect(
			tx.execute.mock.calls.some(([statement]) =>
				new PgDialect().sqlToQuery(statement).sql.includes("FROM document_series")
			)
		).toBe(false)
	})

	it("locks a blank-number draft's series before resolving posting accounts", async () => {
		const { service, state, tx, canonical } = fixture()
		state.invoice.invoiceNo = ""
		tx.execute.mockResolvedValue({
			rows: [{ id: 1, nextNo: 1, endNo: 100, invoiceNumberDigits: 6 }],
		})
		await service.post(5, "actor")
		const accountLookup = (service as any).getPostingAccountId as jest.Mock
		const aggregateLookup = (service as any).buildPostingAggregates as jest.Mock
		expect(tx.execute.mock.invocationCallOrder[0]).toBeLessThan(
			accountLookup.mock.invocationCallOrder[0]!
		)
		expect(tx.execute.mock.invocationCallOrder[0]).toBeLessThan(
			aggregateLookup.mock.invocationCallOrder[0]!
		)
		expect(accountLookup.mock.invocationCallOrder[0]).toBeLessThan(
			canonical.postWithinTransaction.mock.invocationCallOrder[0]!
		)
	})

	it("captures computed original per-line posting cost and custom account identities before catalog changes", async () => {
		const { service, tx, archive } = fixture()
		const totals = await (service as any).computeTotals([], "company-a")
		jest.mocked((service as any).computeTotals).mockResolvedValue({
			...totals,
			lines: [
				{
					...totals.lines[0],
					quantity: "2.0000",
					cogsAmount: "25.00",
					inventoryReduction: "25.00",
					inventoryAccountId: 13,
					cogsAccountId: 50,
				},
			],
		})
		const select = tx.select
		;(tx as any).select = (selection: any) =>
			selection?.accountCode
				? {
						from: () => ({
							where: async () => [
								{ id: 13, accountCode: "1305" },
								{ id: 50, accountCode: "5005" },
							],
						}),
					}
				: select()
		await service.post(5, "actor")
		expect(archive.captureInvoice).toHaveBeenCalledWith(tx, 5, "invoice_posted", "actor", [
			{
				lineNo: 1,
				quantity: "2.0000",
				costAmount: "25.00",
				inventoryAccountId: 13,
				cogsAccountId: 50,
				inventoryAccountCode: "1305",
				cogsAccountCode: "5005",
			},
		])
	})

	it("commits a cash invoice, sales book, and cash collection together", async () => {
		const { service, state, payments, archive, transaction, locks, tx } = fixture()
		const result = await service.post(5, "actor")
		expect(result.status).toBe("paid")
		expect(archive.captureInvoice).toHaveBeenCalledWith(
			tx,
			5,
			"invoice_posted",
			"actor",
			expect.arrayContaining([expect.objectContaining({ lineNo: 1, costAmount: "0.00" })])
		)
		expect(state.audits).toEqual([
			expect.objectContaining({
				action: "post",
				module: "sales-invoice",
				entityName: "sales_invoice",
			}),
		])
		expect(state.documents).toEqual([
			expect.objectContaining({
				event: "invoice_posted",
				invoice: expect.objectContaining({
					status: "posted",
					amountPaid: "0.00",
					balanceDue: "100.00",
				}),
			}),
		])
		expect(state.books).toHaveLength(1)
		expect(state.journals).toHaveLength(1)
		expect(state.collections).toHaveLength(1)
		expect(locks).toEqual([salesInvoices])
		expect(transaction).toHaveBeenCalledTimes(1)
		expect(payments.createWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				salesInvoiceId: 5,
				amountApplied: "100.00",
				referenceNo: "AUTO-CASH-5",
			}),
			"actor",
			{ idempotentReference: true }
		)
	})

	it("rolls back invoice and book posting when the cash collection cannot be journaled, allowing retry", async () => {
		const { service, payments, state } = fixture()
		payments.createWithinTransaction.mockRejectedValueOnce(new Error("cash account unavailable"))
		await expect(service.post(5, "actor")).rejects.toThrow("cash account unavailable")
		expect(state.invoice.status).toBe("draft")
		expect(state.invoice.canonicalJournalEntryId).toBeNull()
		expect(state.books).toHaveLength(0)
		expect(state.journals).toHaveLength(0)
		await service.post(5, "actor")
		expect(state.invoice.status).toBe("paid")
		expect(state.books).toHaveLength(1)
		expect(state.journals).toHaveLength(1)
	})

	it("does not post or collect twice after a successful cash invoice retry", async () => {
		const { service, payments, canonical, archive, state } = fixture()
		await service.post(5, "actor")
		await service.post(5, "actor")
		expect(archive.captureInvoice).toHaveBeenCalledTimes(1)
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
		expect(payments.createWithinTransaction).toHaveBeenCalledTimes(1)
		expect(state.books).toHaveLength(1)
	})

	it("collects a cash sale with withholding as cash plus creditable withholding and clears the balance", async () => {
		const { service, state, payments, tx } = fixture()
		state.invoice.withholdingTax = "2.00"
		const result = await service.post(5, "actor")
		expect(payments.createWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				tenderType: "cash",
				amountTendered: "98.00",
				amountApplied: "98.00",
				withholdingApplied: "2.00",
				referenceNo: "AUTO-CASH-5",
			}),
			"actor",
			{ idempotentReference: true }
		)
		const journal = state.journals[0]
		const debit = journal.lines.reduce(
			(sum: number, line: { debit: string }) => sum + Number(line.debit),
			0
		)
		const credit = journal.lines.reduce(
			(sum: number, line: { credit: string }) => sum + Number(line.credit),
			0
		)
		expect(debit).toBe(credit)
		expect(result).toMatchObject({ status: "paid", amountPaid: "100.00", balanceDue: "0.00" })
	})

	it("posts a credit invoice to sales and receivables without inventing a collection", async () => {
		const { service, state, payments } = fixture()
		state.invoice.salesType = "credit"
		await service.post(5, "actor")
		expect(state.invoice.status).toBe("posted")
		expect(state.books).toHaveLength(1)
		expect(state.collections).toHaveLength(0)
		expect(payments.createWithinTransaction).not.toHaveBeenCalled()
	})
})

describe("server-controlled Philippine invoice issuance", () => {
	beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-01T15:59:59.900Z") }))
	afterEach(() => jest.useRealTimers())

	it("reads the official day after a held numbering lock crosses Manila midnight", async () => {
		const { service, state, input, tx } = creationFixture()
		const waiting = Promise.withResolvers<void>()
		const released = Promise.withResolvers<void>()
		tx.execute.mockImplementation(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			if (query.sql.includes("FROM document_series") && query.sql.includes("FOR UPDATE")) {
				waiting.resolve()
				await released.promise
			}
			return { rows: [{ id: 1, nextNo: state.nextNo, endNo: 100, invoiceNumberDigits: 6 }] }
		})
		const prepare = jest.spyOn(service as any, "prepareStatutoryBenefitContext")
		const group = jest.spyOn(service as any, "applyGroupAllocation")
		const request = { ...input, transactionDate: "1900-01-01" }
		const pending = service.create(request, {}, "actor")
		await waiting.promise
		expect(prepare).not.toHaveBeenCalled()
		jest.setSystemTime(new Date("2026-12-01T16:00:00.125Z"))
		released.resolve()
		await pending
		const businessDate = new Date("2026-12-02T00:00:00Z")
		expect(request.transactionDate).toBe("1900-01-01")
		expect(prepare.mock.calls[0]![0]).toMatchObject({ transactionDate: "2026-12-02" })
		expect(group.mock.calls[0]![1]).toMatchObject({ transactionDate: "2026-12-02" })
		expect(state.invoice.transactionDate).toEqual(businessDate)
		expect(state.invoice.createdAt).toEqual(new Date("2026-12-01T16:00:00.125Z"))
		expect(state.invoice.postedAt).toEqual(new Date("2026-12-01T16:00:00.125Z"))
		expect(state.journals[0].entryDate).toEqual(businessDate)
		expect(state.books[0].documentDate).toEqual(businessDate)
		expect(state.documents.at(-1).invoice.transactionDate).toEqual(businessDate)
		expect(state.eisSubmissions[0].transactionDate).toEqual(businessDate)
	})

	it("dates an ordinary older draft on issue and preserves that date on an idempotent retry", async () => {
		const { service, state } = fixture()
		state.invoice.transactionDate = new Date("2026-11-28T00:00:00Z")
		await service.post(5, "actor")
		expect(state.invoice.transactionDate).toEqual(new Date("2026-12-01T00:00:00Z"))
		jest.setSystemTime(new Date("2026-12-05T16:00:00Z"))
		await service.post(5, "actor")
		expect(state.invoice.transactionDate).toEqual(new Date("2026-12-01T00:00:00Z"))
		expect(state.journals).toHaveLength(1)
	})

	it.each(["statutory", "group"])(
		"rolls back posting an older draft with stale %s evidence",
		async kind => {
			const { service, state, tx } = fixture()
			state.invoice.transactionDate = new Date("2026-11-28T00:00:00Z")
			if (kind === "statutory") {
				state.invoice.statutoryBenefitVerification = { identityVerified: true }
				jest
					.spyOn(service as any, "computeRecordedInvoiceTotals")
					.mockResolvedValue(await (service as any).computeTotals())
			} else {
				jest
					.spyOn(service as any, "reapplyStoredGroupAllocation")
					.mockImplementation(async (_tx, _id, _company, totals) => totals)
				tx.execute.mockResolvedValue({
					rows: [{ allocation: { allocations: [{ idNo: "SAVED" }] } }],
				})
			}
			const before = structuredClone(state)
			await expect(service.post(5, "actor")).rejects.toThrow("Reverify")
			expect(state).toEqual(before)
		}
	)

	it("preserves the original paper invoice day without financial recovery until policy approval", async () => {
		const { service, state, tx } = fixture()
		const original = new Date("2026-11-28T00:00:00Z")
		state.invoice.transactionDate = original
		tx.execute.mockResolvedValue({ rows: [{ manualSerial: "PAPER-28" }] })
		await expect(service.post(5, "actor")).rejects.toThrow("Manual paper invoice recovery is gated")
		expect(state.invoice.transactionDate).toEqual(original)
		expect(state.journals).toHaveLength(0)
		expect(state.books).toHaveLength(0)
		expect(state.documents).toHaveLength(0)
		expect(state.collections).toHaveLength(0)
		expect(state.invoice.postedAt).toBeUndefined()
	})
})
