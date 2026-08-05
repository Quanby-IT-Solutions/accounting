import { expect, test, type APIResponse, type Page } from "@playwright/test"

const API = "http://localhost:3000/api/v1"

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

test("sales and purchase source documents reach books, canonical GL, BIR, and audit", async ({
	page,
}) => {
	test.setTimeout(120_000)
	await login(page)

	await page.goto("/accounting/source-documents")
	await expect(page.getByRole("link", { name: "Open Sales Invoice", exact: true })).toBeVisible()
	await expect(page.getByRole("link", { name: "Open Purchase Invoice", exact: true })).toBeVisible()
	await expect(page.getByText("Purchase Order", { exact: true })).toHaveCount(0)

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

	const prefill = await body<{ supported: boolean; reportRun: { id: number } | null }>(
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

	for (const [route, title] of [
		["/accounting/general-journal", "General Journal"],
		["/accounting/general-ledger", "General Ledger"],
		["/accounting/trial-balance", "Trial Balance"],
		["/accounting/financial-statements", "Financial Statements"],
		["/accounting/bir-reports", "BIR Reports"],
		["/accounting/audit-trail", "Audit Trail"],
	] as const) {
		await page.goto(route)
		await expect(page.getByRole("heading", { name: title })).toBeVisible()
	}
})
