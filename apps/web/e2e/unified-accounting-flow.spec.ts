import { mkdirSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test, type APIResponse, type Page } from "@playwright/test"

const API = "http://localhost:3000/api/v1"
const EVIDENCE_DIR = resolve(process.cwd(), "../../artifacts/accounting-flow-qa")

async function captureEvidence(page: Page, name: string) {
	mkdirSync(EVIDENCE_DIR, { recursive: true })
	await page.screenshot({
		path: resolve(EVIDENCE_DIR, `${name}.png`),
		fullPage: false,
		animations: "disabled",
	})
}

function unwrap<T>(body: unknown): T {
	if (body && typeof body === "object" && "data" in body) {
		return (body as { data: T }).data
	}
	return body as T
}

async function body<T>(response: APIResponse) {
	if (!response.ok()) {
		throw new Error(`${response.status()} ${response.statusText()}: ${await response.text()}`)
	}
	return unwrap<T>(await response.json())
}

async function login(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: "Open demo accounts" }).click()
	await page
		.getByRole("dialog", { name: "Choose a demo workspace" })
		.getByRole("button", { name: /Complete demo/i })
		.click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 20_000 })
}

type PostingResult = {
	id: number
	batchNo: string | null
	canonicalJournalEntryId: number | null
	bookRecordIds: number[]
}

type JournalEntry = {
	id: number
	periodId: number | null
	status: string
	source: {
		sourceModule: string | null
		sourceDocumentType: string | null
		sourceDocumentId: string | null
	}
	lines: Array<{ debitAmount: string; creditAmount: string }>
}

test("accounting flow exposes compliance controls and their exact module routes", async ({
	page,
}) => {
	await login(page)
	await page.goto("/accounting/source-documents")
	await page.getByRole("button", { name: "Flow", exact: true }).click()

	const flow = page.getByRole("dialog")
	await expect(flow.getByRole("heading", { name: "Accounting Flow", exact: true })).toBeVisible()

	for (const section of [
		"Setup",
		"Source Documents",
		"Transaction Posting",
		"Official Books",
		"BIR Compliance & Sales Controls",
		"Ledger, Reports & Filing",
	]) {
		await expect(flow.getByRole("heading", { name: section, exact: true })).toBeVisible()
	}

	for (const [label, href] of [
		["Discounts", "/accounting/discounts"],
		["Void Transactions", "/accounting/void-transactions"],
		["Sales Return", "/accounting/sales-return"],
		["Refund Transactions", "/accounting/refund-transactions"],
		["X Reading", "/accounting/x-reading"],
		["Z Reading", "/accounting/z-reading"],
	] as const) {
		const moduleLink = flow.locator(`a[href="${href}"]`)
		await expect(moduleLink).toHaveCount(1)
		await expect(moduleLink.getByText(label, { exact: true })).toBeVisible()
	}
})

test("sales-control create modals share the compliance workspace UI", async ({ page }) => {
	test.setTimeout(90_000)
	await login(page)

	for (const [route, trigger, title] of [
		["discounts", "Add Discounts", "Create Discount"],
		["void-transactions", "Add Void Transactions", "Request Void Transaction"],
		["refund-transactions", "Add Refund Transactions", "Request Refund Transaction"],
		["sales-return", "Add Sales Return", "Request Sales Return"],
		["x-reading", "Add X Reading", "Generate X Reading"],
		["z-reading", "Add Z Reading", "Close Sales Period"],
	] as const) {
		await page.goto(`/accounting/${route}`)
		await page.getByRole("button", { name: trigger, exact: true }).click()

		const shell = page.getByTestId("compliance-dialog-shell")
		await expect(shell).toBeVisible()
		await expect(shell.getByRole("heading", { name: title, exact: true })).toBeVisible()
		await expect(shell.getByTestId("compliance-workflow-rail")).toBeVisible()
		await expect(shell.locator("label").first()).toBeVisible()
		await captureEvidence(page, `${route}-create-modal`)

		await page.keyboard.press("Escape")
		await expect(shell).toBeHidden()
	}
})

test("sales controls post to canonical GL, official books, X/Z readings, BIR, and audit", async ({
	page,
}) => {
	test.setTimeout(180_000)
	await login(page)

	const run = Date.now()
	const day = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date())
	const allReadings = await body<
		Array<{ terminalId: number; status: string; businessDate: string }>
	>(await page.request.get(`${API}/z-readings`))
	const existingReadings = allReadings.filter(
		reading =>
			new Intl.DateTimeFormat("en-CA", {
				timeZone: "Asia/Manila",
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
			}).format(new Date(reading.businessDate)) === day
	)
	const usedTerminals = new Set(existingReadings.map(reading => reading.terminalId))
	const terminalId = [1, 2].find(id => !usedTerminals.has(id)) ?? 1
	const canCloseFreshDay = !usedTerminals.has(terminalId)
	const createSale = async (suffix: string) => {
		const draft = await body<PostingResult>(
			await page.request.post(`${API}/sales-invoice-official-receipt/invoices`, {
				data: {
					companyId: "quanby-company-demo",
					branchId: 1,
					terminalId,
					customerId: 1,
					transactionDate: day,
					salesType: "credit",
					lineItems: [
						{
							unit: "unit",
							description: `Sales control ${suffix} ${run}`,
							quantity: "1",
							unitPrice: "1120.00",
							discountAmount: "0.00",
						},
					],
				},
			})
		)
		return body<PostingResult>(
			await page.request.post(`${API}/sales-invoice-official-receipt/invoices/${draft.id}/post`, {
				data: { id: draft.id },
			})
		)
	}

	const discountSale = await createSale("discount")
	let discount = await body<{ id: number; status: string }>(
		await page.request.post(`${API}/discounts`, {
			data: {
				salesInvoiceId: discountSale.id,
				discountType: "senior_citizen",
				amount: "112.00",
				beneficiaryName: "QA Senior",
				beneficiaryIdNo: `SC-${run}`,
			},
		})
	)
	if (discount.status === "pending_approval") {
		discount = await body<{ id: number; status: string }>(
			await page.request.post(`${API}/discounts/${discount.id}/approve`, {
				data: { id: discount.id, approvalReference: `DISC-APR-${run}` },
			})
		)
	}
	expect(discount.status).toBe("applied")

	const refundSale = await createSale("refund")
	const unpaidRefundResponse = await page.request.post(`${API}/refund-transactions`, {
		data: {
			salesInvoiceId: refundSale.id,
			refundReason: `Unpaid refund must fail ${run}`,
			refundMethod: "cash",
			refundAmount: 112,
			outputVatAmount: 12,
		},
	})
	if (unpaidRefundResponse.ok()) {
		const accidental = await body<{ id: number }>(unpaidRefundResponse)
		await page.request.post(`${API}/refund-transactions/${accidental.id}/reject`, {
			data: { id: accidental.id, reason: "QA cleanup for unpaid-refund guard" },
		})
	}
	expect(unpaidRefundResponse.ok(), "an unpaid invoice cannot issue a cash refund").toBe(false)
	await body<PostingResult>(
		await page.request.post(`${API}/payments`, {
			data: {
				salesInvoiceId: refundSale.id,
				tenderType: "cash",
				amountTendered: "500.00",
				amountApplied: "500.00",
				referenceNo: `REFUND-FUND-${run}`,
			},
		})
	)
	let refund = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/refund-transactions`, {
			data: {
				salesInvoiceId: refundSale.id,
				refundReason: `QA refund ${run}`,
				refundMethod: "cash",
				refundAmount: 112,
				outputVatAmount: 12,
			},
		})
	)
	if (refund.approvalStatus === "pending") {
		refund = await body<{ id: number; approvalStatus: string }>(
			await page.request.post(`${API}/refund-transactions/${refund.id}/approve`, {
				data: { id: refund.id },
			})
		)
	}
	refund = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/refund-transactions/${refund.id}/post`, {
			data: { id: refund.id },
		})
	)
	expect(refund.approvalStatus).toBe("posted")

	const returnSale = await createSale("return")
	let salesReturn = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/sales-returns`, {
			data: {
				salesInvoiceId: returnSale.id,
				returnReason: `QA return ${run}`,
				quantityReturned: 1,
				itemCondition: "good",
				restock: true,
				returnAmount: 112,
				outputVatAmount: 12,
			},
		})
	)
	salesReturn = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/sales-returns/${salesReturn.id}/approve`, {
			data: { id: salesReturn.id },
		})
	)
	salesReturn = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/sales-returns/${salesReturn.id}/post`, {
			data: { id: salesReturn.id },
		})
	)
	expect(salesReturn.approvalStatus).toBe("posted")

	const voidSale = await createSale("void")
	let voidRecord = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/void-transactions`, {
			data: { salesInvoiceId: voidSale.id, voidReason: `QA void ${run}` },
		})
	)
	voidRecord = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/void-transactions/${voidRecord.id}/approve`, {
			data: { id: voidRecord.id },
		})
	)
	voidRecord = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/void-transactions/${voidRecord.id}/post`, {
			data: { id: voidRecord.id },
		})
	)
	expect(voidRecord.approvalStatus).toBe("posted")

	const journals = await body<JournalEntry[]>(
		await page.request.get(`${API}/general-ledger/journal-entries`)
	)
	for (const [module, sourceId] of [
		["discounts", discount.id],
		["refund-transactions", refund.id],
		["sales-returns", salesReturn.id],
		["void-transactions", voidRecord.id],
	] as const) {
		const journal = journals.find(
			entry =>
				entry.source.sourceModule === module && entry.source.sourceDocumentId === String(sourceId)
		)
		expect(journal, `${module} must post to the canonical General Journal`).toBeTruthy()
		const debit = journal!.lines.reduce((sum, line) => sum + Number(line.debitAmount), 0)
		const credit = journal!.lines.reduce((sum, line) => sum + Number(line.creditAmount), 0)
		expect(debit).toBeCloseTo(credit, 2)
	}

	const books = await body<{
		records: Array<{
			sourceModule: string | null
			sourceRecordId: string | null
			journalKind: string
		}>
	}>(await page.request.get(`${API}/looseleaf-books/source-documents`))
	for (const [module, sourceId, journalKind] of [
		["discounts", discount.id, "sales_book"],
		["refund-transactions", refund.id, "cash_receipts"],
		["sales-returns", salesReturn.id, "sales_book"],
		["void-transactions", voidRecord.id, "sales_book"],
	] as const) {
		expect(
			books.records.some(
				record =>
					record.sourceModule === module &&
					record.sourceRecordId === String(sourceId) &&
					record.journalKind === journalKind
			)
		).toBe(true)
	}

	const xReading = await body<{
		discounts: string
		voids: string
		refunds: string
		returns: string
		tenderBreakdown: Array<{ method: string; amount: string }>
	}>(
		await page.request.post(`${API}/x-readings`, {
			data: {
				terminalId,
				businessDate: day,
				periodStart: `${day}T00:00:00+08:00`,
				periodEnd: `${day}T23:59:59.999+08:00`,
				varianceNotes: `QA X reading ${run}`,
			},
		})
	)
	expect(Number(xReading.discounts)).toBeGreaterThanOrEqual(112)
	expect(Number(xReading.voids)).toBeGreaterThanOrEqual(1120)
	expect(Number(xReading.refunds)).toBeGreaterThanOrEqual(112)
	expect(Number(xReading.returns)).toBeGreaterThanOrEqual(112)
	const dayStart = new Date(`${day}T00:00:00+08:00`).getTime()
	const dayEnd = new Date(`${day}T23:59:59.999+08:00`).getTime()
	const paymentRows = await body<
		Array<{
			terminalId: number
			tenderType: string
			amountApplied: string
			status: string
			createdAt: string
		}>
	>(await page.request.get(`${API}/payments`))
	const refundRows = await body<
		Array<{
			terminalId: number
			refundMethod: string
			refundAmount: string
			approvalStatus: string
			refundedAt: string
		}>
	>(await page.request.get(`${API}/refund-transactions`))
	const cashReceived = paymentRows.reduce((sum, row) => {
		const at = new Date(row.createdAt).getTime()
		return row.terminalId === terminalId &&
			row.tenderType === "cash" &&
			row.status === "posted" &&
			at >= dayStart &&
			at <= dayEnd
			? sum + Number(row.amountApplied)
			: sum
	}, 0)
	const cashRefunded = refundRows.reduce((sum, row) => {
		const at = new Date(row.refundedAt).getTime()
		return row.terminalId === terminalId &&
			row.refundMethod === "cash" &&
			row.approvalStatus === "posted" &&
			at >= dayStart &&
			at <= dayEnd
			? sum + Number(row.refundAmount)
			: sum
	}, 0)
	expect(
		Number(xReading.tenderBreakdown.find(row => row.method === "cash")?.amount ?? 0)
	).toBeCloseTo(cashReceived - cashRefunded, 2)

	const zReading = canCloseFreshDay
		? await body<{ id: number; status: string }>(
				await page.request.post(`${API}/z-readings`, {
					data: { terminalId, businessDate: day, varianceNotes: `QA Z reading ${run}` },
				})
			)
		: existingReadings.find(reading => reading.terminalId === terminalId)!
	expect(zReading.status).toBe("closed")

	const bir = await body<{ summary: Record<string, unknown>; lines: unknown[] }>(
		await page.request.post(`${API}/bir-reports`, {
			data: { reportType: "2550Q", periodStart: "2026-07-01", periodEnd: "2026-09-30" },
		})
	)
	expect(Number(bir.summary.sourceCount)).toBeGreaterThanOrEqual(8)
	expect(bir.lines.length).toBeGreaterThanOrEqual(8)

	for (const module of [
		"discounts",
		"refund-transactions",
		"sales-returns",
		"void-transactions",
		"x-readings",
		"z-readings",
	]) {
		const audit = await body<Array<{ module: string }>>(
			await page.request.get(`${API}/accounting-audit?module=${module}&limit=100`)
		)
		expect(audit.some(event => event.module === module)).toBe(true)
	}
})

test("sales and purchase source documents reach books, canonical GL, BIR, and audit", async ({
	page,
}) => {
	test.setTimeout(120_000)
	await login(page)

	await page.goto("/accounting/source-documents")
	await expect(page.getByRole("link", { name: "Open Sales Invoice", exact: true })).toBeVisible()
	await expect(page.getByRole("link", { name: "Open Purchase Invoice", exact: true })).toBeVisible()
	await expect(page.getByText("Purchase Order", { exact: true })).toHaveCount(0)
	await captureEvidence(page, "flow-01-source-documents")

	const run = Date.now()
	const salesDraft = await body<PostingResult>(
		await page.request.post(`${API}/sales-invoice-official-receipt/invoices`, {
			data: {
				companyId: "quanby-company-demo",
				branchId: 1,
				terminalId: 1,
				customerId: 1,
				transactionDate: "2026-08-05",
				salesType: "credit",
				terms: "30 days",
				lineItems: [
					{
						unit: "service",
						description: `Unified flow sale ${run}`,
						quantity: "1",
						unitPrice: "1200.00",
						discountAmount: "0.00",
					},
				],
			},
		})
	)
	expect(salesDraft.canonicalJournalEntryId).toBeNull()

	const sale = await body<PostingResult>(
		await page.request.post(
			`${API}/sales-invoice-official-receipt/invoices/${salesDraft.id}/post`,
			{ data: { id: salesDraft.id } }
		)
	)
	expect(sale.batchNo).toMatch(/^JB-/)
	expect(sale.canonicalJournalEntryId).toBeGreaterThan(0)
	expect(sale.bookRecordIds).toHaveLength(1)
	const duplicateSalePost = await page.request.post(
		`${API}/sales-invoice-official-receipt/invoices/${salesDraft.id}/post`,
		{ data: { id: salesDraft.id } }
	)
	expect(duplicateSalePost.ok()).toBe(false)

	const excessivePayment = await page.request.post(`${API}/payments`, {
		data: {
			salesInvoiceId: sale.id,
			tenderType: "bank_transfer",
			amountTendered: "999999999.00",
			amountApplied: "999999999.00",
			referenceNo: `OVERPAY-${run}`,
		},
	})
	expect(excessivePayment.ok()).toBe(false)

	const payment = await body<PostingResult>(
		await page.request.post(`${API}/payments`, {
			data: {
				salesInvoiceId: sale.id,
				tenderType: "bank_transfer",
				amountTendered: "400.00",
				amountApplied: "400.00",
				referenceNo: `COL-${run}`,
			},
		})
	)
	expect(payment.batchNo).toMatch(/^JB-/)
	expect(payment.canonicalJournalEntryId).toBeGreaterThan(0)
	expect(payment.bookRecordIds).toHaveLength(1)

	const purchaseDraft = await body<PostingResult>(
		await page.request.post(`${API}/ap/supplier-invoices`, {
			data: {
				supplierId: 1,
				invoiceNo: `PUR-${run}`,
				invoiceDate: "2026-08-05",
				lines: [
					{
						description: `Unified flow purchase ${run}`,
						quantity: 1,
						unitCost: 1000,
						taxAmount: 120,
					},
				],
			},
		})
	)
	expect(purchaseDraft.canonicalJournalEntryId).toBeNull()

	await body(
		await page.request.post(`${API}/ap/supplier-invoices/${purchaseDraft.id}/approve`, {
			data: { id: purchaseDraft.id },
		})
	)
	const purchase = await body<PostingResult>(
		await page.request.post(`${API}/ap/supplier-invoices/${purchaseDraft.id}/post`, {
			data: { id: purchaseDraft.id },
		})
	)
	expect(purchase.batchNo).toMatch(/^JB-/)
	expect(purchase.canonicalJournalEntryId).toBeGreaterThan(0)
	expect(purchase.bookRecordIds).toHaveLength(1)

	for (const invalidAmount of [-1, 999999999]) {
		const invalidVoucher = await page.request.post(`${API}/ap/vouchers`, {
			data: {
				supplierInvoiceId: purchase.id,
				amount: invalidAmount,
				paymentMethod: "bank_transfer",
				paymentReference: `INVALID-DV-${invalidAmount}-${run}`,
				payImmediately: true,
			},
		})
		expect(invalidVoucher.ok()).toBe(false)
	}

	const voucher = await body<PostingResult>(
		await page.request.post(`${API}/ap/vouchers`, {
			data: {
				supplierInvoiceId: purchase.id,
				amount: 300,
				paymentMethod: "bank_transfer",
				paymentReference: `DV-${run}`,
				payImmediately: true,
			},
		})
	)
	expect(voucher.batchNo).toMatch(/^JB-/)
	expect(voucher.canonicalJournalEntryId).toBeGreaterThan(0)
	expect(voucher.bookRecordIds).toHaveLength(1)

	const journals = await body<JournalEntry[]>(
		await page.request.get(`${API}/general-ledger/journal-entries`)
	)
	for (const expected of [sale, payment, purchase, voucher]) {
		const journal = journals.find(row => row.id === expected.canonicalJournalEntryId)
		expect(
			journal,
			`canonical journal ${expected.canonicalJournalEntryId} should exist`
		).toBeTruthy()
		expect(journal!.status).toBe("Posted")
		const debit = journal!.lines.reduce((sum, line) => sum + Number(line.debitAmount), 0)
		const credit = journal!.lines.reduce((sum, line) => sum + Number(line.creditAmount), 0)
		expect(debit).toBeCloseTo(credit, 2)
	}

	const saleJournal = journals.find(row => row.id === sale.canonicalJournalEntryId)
	expect(saleJournal?.periodId).toBeGreaterThan(0)
	const periodId = saleJournal!.periodId!
	const trialBalance = await body<{
		id: number
		isBalanced: boolean
		totalDebit: string
		totalCredit: string
		sourceEntryCount: number
	}>(
		await page.request.post(`${API}/trial-balance/runs`, {
			data: { periodId, mode: "draft" },
		})
	)
	expect(trialBalance.isBalanced).toBe(true)
	expect(Number(trialBalance.totalDebit)).toBeCloseTo(Number(trialBalance.totalCredit), 2)
	expect(trialBalance.sourceEntryCount).toBeGreaterThanOrEqual(4)

	for (const statementType of [
		"income_statement",
		"balance_sheet",
		"cash_flow",
		"retained_earnings",
	] as const) {
		const statement = await body<{
			statementType: string
			isTrialBalanceBalanced: boolean
			trialBalanceRunId: number | null
			lines: unknown[]
		}>(
			await page.request.post(`${API}/financial-statements/runs`, {
				data: { statementType, periodId },
			})
		)
		expect(statement.statementType).toBe(statementType)
		expect(statement.isTrialBalanceBalanced).toBe(true)
		expect(statement.trialBalanceRunId).toBe(trialBalance.id)
		expect(statement.lines.length).toBeGreaterThan(0)
	}

	const periods = await body<
		Array<{ id: number; fiscalYear: string; periodNo: number; status: string }>
	>(await page.request.get(`${API}/general-ledger/periods?fiscalYear=2026`))
	const closedPeriod = periods.find(period => period.status === "Closed")
	expect(closedPeriod, "the seed must retain a closed period for posting rejection QA").toBeTruthy()
	const engineSourceId = `CLOSED-PERIOD-${run}`
	const engineBatch = await body<{ id: number; status: string }>(
		await page.request.post(`${API}/accounting-engine/batches`, {
			data: {
				sourceModule: "manual",
				sourceDocumentType: "closed_period_qa",
				sourceRecordId: engineSourceId,
				entryDate: `${closedPeriod!.fiscalYear}-${String(closedPeriod!.periodNo).padStart(2, "0")}-15`,
				sourceStatus: "approved",
				description: "Closed period and retry acceptance test",
				lines: [
					{ accountCode: "1010", debit: "100.00", credit: "0.00" },
					{ accountCode: "4010", debit: "0.00", credit: "100.00" },
				],
			},
		})
	)
	expect(engineBatch.status).toBe("queued")
	const closedPost = await page.request.post(
		`${API}/accounting-engine/batches/${engineBatch.id}/post`,
		{
			data: {
				id: engineBatch.id,
				period: `${closedPeriod!.fiscalYear}-${String(closedPeriod!.periodNo).padStart(2, "0")}`,
			},
		}
	)
	expect(closedPost.ok()).toBe(false)
	const failedBatch = await body<{ status: string; exceptionType: string | null }>(
		await page.request.get(`${API}/accounting-engine/batches/${engineBatch.id}`)
	)
	expect(failedBatch.status).toBe("exception")
	expect(failedBatch.exceptionType).toBe("closed_period")

	const retriedBatch = await body<{ status: string; retryCount: number }>(
		await page.request.post(`${API}/accounting-engine/batches/${engineBatch.id}/retry`, {
			data: { id: engineBatch.id, reason: "Post in the current open period" },
		})
	)
	expect(retriedBatch.status).toBe("queued")
	expect(retriedBatch.retryCount).toBeGreaterThanOrEqual(1)
	const retriedPost = await body<{ status: string; journalEntryId: number | null }>(
		await page.request.post(`${API}/accounting-engine/batches/${engineBatch.id}/post`, {
			data: { id: engineBatch.id, period: "2026-08" },
		})
	)
	expect(retriedPost.status).toBe("posted")
	expect(retriedPost.journalEntryId).toBeGreaterThan(0)
	const duplicateBatch = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "manual",
			sourceDocumentType: "closed_period_qa",
			sourceRecordId: engineSourceId,
			description: "Duplicate source acceptance test",
			lines: [
				{ accountCode: "1010", debit: "100.00", credit: "0.00" },
				{ accountCode: "4010", debit: "0.00", credit: "100.00" },
			],
		},
	})
	expect(duplicateBatch.ok()).toBe(false)

	const books = await body<{ records: Array<{ id: number; journalKind: string }> }>(
		await page.request.get(`${API}/looseleaf-books/source-documents`)
	)
	for (const id of [
		...sale.bookRecordIds,
		...payment.bookRecordIds,
		...purchase.bookRecordIds,
		...voucher.bookRecordIds,
	]) {
		expect(books.records.some(record => record.id === id)).toBe(true)
	}
	expect(books.records.some(record => record.journalKind === "sales_book")).toBe(true)
	expect(books.records.some(record => record.journalKind === "cash_receipts")).toBe(true)
	expect(books.records.some(record => record.journalKind === "purchases_book")).toBe(true)
	expect(books.records.some(record => record.journalKind === "cash_disbursements")).toBe(true)

	const report = await body<{ id: number; lines: unknown[]; summary: Record<string, unknown> }>(
		await page.request.post(`${API}/bir-reports`, {
			data: { reportType: "2550Q", periodStart: "2026-07-01", periodEnd: "2026-09-30" },
		})
	)
	expect(report.lines.length).toBeGreaterThanOrEqual(4)
	expect(Number(report.summary.sourceCount)).toBeGreaterThanOrEqual(4)
	const reviewedReport = await body<{ status: string }>(
		await page.request.post(`${API}/bir-reports/${report.id}/review`, {
			data: { id: report.id },
		})
	)
	expect(reviewedReport.status).toBe("reviewed")
	const finalizedReport = await body<{ status: string }>(
		await page.request.post(`${API}/bir-reports/${report.id}/finalize`, {
			data: { id: report.id },
		})
	)
	expect(finalizedReport.status).toBe("finalized")
	const reportExport = await body<{ fileName: string; mimeType: string; content: string }>(
		await page.request.post(`${API}/bir-reports/${report.id}/export`, {
			data: { id: report.id, format: "csv" },
		})
	)
	expect(reportExport.fileName).toMatch(/\.csv$/)
	expect(reportExport.mimeType).toContain("text/csv")
	expect(reportExport.content).toContain("Immutable Snapshot")
	const submittedReport = await body<{ status: string }>(
		await page.request.post(`${API}/bir-reports/${report.id}/status`, {
			data: { id: report.id, status: "submitted" },
		})
	)
	expect(submittedReport.status).toBe("submitted")

	const prefill = await body<{
		supported: boolean
		reportRun: { id: number } | null
		formData: Record<string, unknown>
	}>(
		await page.request.post(`${API}/bir-forms/prefill`, {
			data: {
				formType: "2550Q",
				periodStart: "2026-07-01",
				periodEnd: "2026-09-30",
				reportRunId: report.id,
			},
		})
	)
	expect(prefill.supported).toBe(true)
	expect(prefill.reportRun?.id).toBe(report.id)

	const persistedForm = await body<{ id: number; status: string }>(
		await page.request.post(`${API}/bir-forms`, {
			data: {
				reportRunId: report.id,
				formType: "2550Q",
				formVersion: "April 2024 ENCS",
				formNumber: `BIR-2550Q-FLOW-${run}`,
				filingYear: 2026,
				periodStart: "2026-07-01",
				periodEnd: "2026-09-30",
				status: "generated",
				formData: prefill.formData,
				templatePath: "/bir-forms/2550Q-April-2024-ENCS-Final.pdf",
			},
		})
	)
	expect(persistedForm.status).toBe("generated")
	const prematureFormSubmission = await page.request.post(
		`${API}/bir-forms/${persistedForm.id}/status`,
		{ data: { id: persistedForm.id, status: "submitted" } }
	)
	expect(
		prematureFormSubmission.ok(),
		"a BIR form must be reviewed and finalized before filing"
	).toBe(false)
	const reviewedForm = await body<{ status: string }>(
		await page.request.post(`${API}/bir-forms/${persistedForm.id}/status`, {
			data: { id: persistedForm.id, status: "reviewed" },
		})
	)
	expect(reviewedForm.status).toBe("reviewed")
	const finalizedForm = await body<{ status: string }>(
		await page.request.post(`${API}/bir-forms/${persistedForm.id}/status`, {
			data: { id: persistedForm.id, status: "finalized" },
		})
	)
	expect(finalizedForm.status).toBe("finalized")
	const formExport = await body<{ fileName: string; mimeType: string; content: string }>(
		await page.request.post(`${API}/bir-forms/${persistedForm.id}/export`, {
			data: { id: persistedForm.id, format: "json" },
		})
	)
	expect(formExport.fileName).toMatch(/\.json$/)
	expect(formExport.mimeType).toContain("application/json")
	expect(formExport.content).toContain(`BIR-2550Q-FLOW-${run}`)
	const submittedForm = await body<{ status: string; filedAt: string | null }>(
		await page.request.post(`${API}/bir-forms/${persistedForm.id}/status`, {
			data: { id: persistedForm.id, status: "submitted" },
		})
	)
	expect(submittedForm.status).toBe("submitted")
	expect(submittedForm.filedAt).not.toBeNull()

	const liabilityReport = await body<{ id: number; status: string }>(
		await page.request.post(`${API}/bir-reports`, {
			data: {
				reportType: "0605",
				periodStart: "2026-07-01",
				periodEnd: "2026-09-30",
				liabilityAmount: `${(run % 9000) + 100}.00`,
				liabilityReference: `LIABILITY-${run}`,
			},
		})
	)
	const premature0605 = await body<{ supported: boolean }>(
		await page.request.post(`${API}/bir-forms/prefill`, {
			data: {
				formType: "0605",
				periodStart: "2026-07-01",
				periodEnd: "2026-09-30",
				reportRunId: liabilityReport.id,
			},
		})
	)
	expect(premature0605.supported).toBe(false)
	await body(
		await page.request.post(`${API}/bir-reports/${liabilityReport.id}/review`, {
			data: { id: liabilityReport.id },
		})
	)
	await body(
		await page.request.post(`${API}/bir-reports/${liabilityReport.id}/finalize`, {
			data: { id: liabilityReport.id },
		})
	)
	const finalized0605 = await body<{ supported: boolean; formData: Record<string, unknown> }>(
		await page.request.post(`${API}/bir-forms/prefill`, {
			data: {
				formType: "0605",
				periodStart: "2026-07-01",
				periodEnd: "2026-09-30",
				reportRunId: liabilityReport.id,
			},
		})
	)
	expect(finalized0605.supported).toBe(true)
	expect(Number(finalized0605.formData.basicTax)).toBeGreaterThan(0)

	const audit = await body<Array<{ module: string; entityId: string | null }>>(
		await page.request.get(`${API}/accounting-audit`)
	)
	expect(
		audit.some(event => event.module === "sales-invoice" && event.entityId === String(sale.id))
	).toBe(true)
	expect(
		audit.some(event => event.module === "payments" && event.entityId === String(payment.id))
	).toBe(true)
	expect(
		audit.some(
			event => event.module === "accounts-payable" && event.entityId === String(purchase.id)
		)
	).toBe(true)
	expect(
		audit.some(event => event.module === "bir_forms" && event.entityId === String(persistedForm.id))
	).toBe(true)
	expect(
		audit.some(event => event.module === "bir_reports" && event.entityId === String(report.id))
	).toBe(true)

	const refund = await body<PostingResult & { status: string }>(
		await page.request.post(`${API}/payments/${payment.id}/reverse`, {
			data: { id: payment.id, reason: "Unified flow customer-payment reversal" },
		})
	)
	expect(refund.status).toBe("refund")
	expect(refund.canonicalJournalEntryId).toBeGreaterThan(0)
	expect(refund.bookRecordIds).toHaveLength(1)

	const reversedVoucher = await body<{ status: string }>(
		await page.request.post(`${API}/ap/vouchers/${voucher.id}/reverse`, {
			data: { id: voucher.id, reason: "Unified flow supplier-payment reversal" },
		})
	)
	expect(reversedVoucher.status).toBe("reversed")

	const voidRequest = await body<{ id: number; approvalStatus: string }>(
		await page.request.post(`${API}/void-transactions`, {
			data: {
				salesInvoiceId: sale.id,
				voidReason: "Unified flow canonical sales reversal",
			},
		})
	)
	expect(voidRequest.approvalStatus).toBe("pending")
	const approvedVoid = await body<{ approvalStatus: string }>(
		await page.request.post(`${API}/void-transactions/${voidRequest.id}/approve`, {
			data: { id: voidRequest.id },
		})
	)
	expect(approvedVoid.approvalStatus).toBe("approved")
	const postedVoid = await body<{
		approvalStatus: string
		reversalJournalEntryId: number | null
	}>(
		await page.request.post(`${API}/void-transactions/${voidRequest.id}/post`, {
			data: { id: voidRequest.id },
		})
	)
	expect(postedVoid.approvalStatus).toBe("posted")
	expect(postedVoid.reversalJournalEntryId).toBeGreaterThan(0)

	const reversedPurchase = await body<{ approvalStatus: string; postingStatus: string }>(
		await page.request.post(`${API}/ap/supplier-invoices/${purchase.id}/cancel`, {
			data: { id: purchase.id, reason: "Unified flow canonical purchase reversal" },
		})
	)
	expect(reversedPurchase.approvalStatus).toBe("cancelled")
	expect(reversedPurchase.postingStatus).toBe("reversed")

	const journalsAfterReversal = await body<JournalEntry[]>(
		await page.request.get(`${API}/general-ledger/journal-entries`)
	)
	for (const expected of [
		{ sourceModule: "payments", sourceDocumentType: "sales_payment_refund", id: refund.id },
		{
			sourceModule: "accounts-payable",
			sourceDocumentType: "ap_voucher_reversal",
			id: voucher.id,
		},
		{
			sourceModule: "void-transactions",
			sourceDocumentType: "sales_invoice_void",
			id: voidRequest.id,
		},
		{
			sourceModule: "accounts-payable",
			sourceDocumentType: "ap_supplier_invoice_reversal",
			id: purchase.id,
		},
	]) {
		const reversal = journalsAfterReversal.find(
			entry =>
				entry.source.sourceModule === expected.sourceModule &&
				entry.source.sourceDocumentType === expected.sourceDocumentType &&
				entry.source.sourceDocumentId === String(expected.id)
		)
		expect(reversal, `${expected.sourceDocumentType} must create a canonical reversal`).toBeTruthy()
		const debit = reversal!.lines.reduce((sum, line) => sum + Number(line.debitAmount), 0)
		const credit = reversal!.lines.reduce((sum, line) => sum + Number(line.creditAmount), 0)
		expect(debit).toBeCloseTo(credit, 2)
	}

	for (const [route, title, evidence] of [
		["/accounting/general-journal", "General Journal", "flow-02-general-journal"],
		["/accounting/general-ledger", "General Ledger", "flow-03-general-ledger"],
		["/accounting/trial-balance", "Trial Balance", "flow-04-trial-balance"],
		["/accounting/financial-statements", "Financial Statements", "flow-05-financial-statements"],
		["/accounting/bir-reports", "BIR Reports", "flow-06-bir-reports"],
		["/accounting/audit-trail", "Audit Trail", "flow-07-audit-trail"],
	] as const) {
		await page.goto(route)
		await expect(page.getByRole("heading", { name: title })).toBeVisible()
		await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined)
		await page.waitForTimeout(800)
		await captureEvidence(page, evidence)
	}
})

test("every module in the approved accounting flowchart is reachable from setup through audit", async ({
	page,
}) => {
	test.setTimeout(240_000)
	await login(page)

	const modules: Array<{
		name: string
		route: string
		heading: string | RegExp
		marker?: string
	}> = [
		{ name: "01-company-setup", route: "/accounting/company-profile", heading: "Company Profile" },
		{
			name: "02-source-documents",
			route: "/accounting/source-documents",
			heading: "Source Documents",
		},
		{
			name: "03-sales-invoice",
			route: "/accounting/sales-invoice",
			heading: /^(Sales )?Invoice$/,
		},
		{
			name: "04-sales-book",
			route: "/accounting/sales-book-journal",
			heading: "Sales Book Journal",
		},
		{ name: "05-payments", route: "/accounting/payments", heading: "Payments" },
		{
			name: "06-cash-receipts",
			route: "/accounting/cash-receipts-journal",
			heading: "Cash Receipts Journal",
		},
		{
			name: "07-purchase-invoice",
			route: "/accounting/accounts-payable?tab=invoices",
			heading: "Accounts Payable",
			marker: "Add Purchase Invoice",
		},
		{
			name: "08-purchases-book",
			route: "/accounting/purchases-book-journal",
			heading: "Purchases Book Journal",
		},
		{
			name: "09-disbursement-vouchers",
			route: "/accounting/accounts-payable?tab=vouchers",
			heading: "Accounts Payable",
			marker: "Add Voucher",
		},
		{
			name: "10-cash-disbursements",
			route: "/accounting/cash-disbursements-journal",
			heading: "Cash Disbursements Journal",
		},
		{ name: "11-discounts", route: "/accounting/discounts", heading: "Discounts" },
		{
			name: "12-void-transactions",
			route: "/accounting/void-transactions",
			heading: "Void Transactions",
		},
		{ name: "13-sales-return", route: "/accounting/sales-return", heading: "Sales Return" },
		{
			name: "14-refund-transactions",
			route: "/accounting/refund-transactions",
			heading: "Refund Transactions",
		},
		{ name: "15-x-reading", route: "/accounting/x-reading", heading: "End-of-Shift / X Reading" },
		{ name: "16-z-reading", route: "/accounting/z-reading", heading: "End-of-Day / Z Reading" },
		{
			name: "17-general-journal",
			route: "/accounting/general-journal",
			heading: "General Journal",
		},
		{ name: "18-general-ledger", route: "/accounting/general-ledger", heading: "General Ledger" },
		{ name: "19-trial-balance", route: "/accounting/trial-balance", heading: "Trial Balance" },
		{
			name: "20-financial-statements",
			route: "/accounting/financial-statements",
			heading: "Financial Statements",
		},
		{ name: "21-bir-reports", route: "/accounting/bir-reports", heading: "BIR Reports" },
		{ name: "22-bir-forms", route: "/accounting/bir-forms", heading: "BIR Forms" },
		{
			name: "23-bir-2550q-pdf",
			route: "/accounting/bir-forms/2550q",
			heading: /BIR Form No\. 2550Q/,
			marker: "Create BIR Form 2550Q",
		},
		{ name: "24-audit-trail", route: "/accounting/audit-trail", heading: "Audit Trail" },
	]

	for (const module of modules) {
		await page.goto(module.route)
		await expect(page.getByRole("heading", { level: 1, name: module.heading })).toBeVisible()
		await expect(page.getByText(/Application error|Internal Server Error/i)).toHaveCount(0)
		if (module.marker) {
			await expect(page.getByRole("button", { name: module.marker, exact: true })).toBeVisible()
		}
		await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined)
		await page.waitForTimeout(300)
		await captureEvidence(page, `flowchart-${module.name}`)
	}
})
