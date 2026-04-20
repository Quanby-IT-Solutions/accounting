import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray, isNotNull, lt } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	arInvoiceLines,
	arInvoices,
	arPayments,
	financeChartAccounts,
	taxTypes,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ArInvoiceOutput = V1Outputs["arInvoices"]["list"][number]
type ArInvoiceStatus = ArInvoiceOutput["status"]
type ArInvoiceListInput = NonNullable<V1Inputs["arInvoices"]["list"]>
type ArInvoiceCreateInput = V1Inputs["arInvoices"]["create"]
type ArInvoiceUpdateInput = V1Inputs["arInvoices"]["update"]
type ArInvoiceSetStatusInput = V1Inputs["arInvoices"]["setStatus"]
type ArInvoiceRecordPaymentInput = V1Inputs["arInvoices"]["recordPayment"]
type ArAgingBucket = ArInvoiceOutput["agingBucket"]

type ArInvoiceRow = typeof arInvoices.$inferSelect
type ArInvoiceLineRow = typeof arInvoiceLines.$inferSelect
type ArPaymentRow = typeof arPayments.$inferSelect

type ArAgingSummary = {
	bucket: ArAgingBucket
	count: number
	totalOutstanding: string
	invoices: ArInvoiceOutput[]
}

const AGING_BUCKET_ORDER: ArAgingBucket[] = [
	"Current",
	"1-30 Days",
	"31-60 Days",
	"61-90 Days",
	"90+ Days",
]

function startOfDay(value: Date) {
	const next = new Date(value)
	next.setHours(0, 0, 0, 0)
	return next
}

function toDateInput(value?: string | null) {
	if (!value || value.trim().length === 0) return null
	return new Date(value)
}

function toDateOnly(value: Date | null | undefined) {
	return value ? value.toISOString().slice(0, 10) : null
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function toNumericString(value: string | number | null | undefined) {
	return typeof value === "string" ? value : String(value ?? "0")
}

function toMoneyString(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function computeLineTotal(quantity: string, unitPrice: string) {
	return (toNumber(quantity) * toNumber(unitPrice)).toFixed(2)
}

function computeInvoiceTotal(lineItems: Array<{ quantity: string; unitPrice: string }>) {
	return lineItems
		.reduce((sum, line) => sum + Number(computeLineTotal(line.quantity, line.unitPrice)), 0)
		.toFixed(2)
}

function computeOutstandingBalance(totalAmount: string | number, amountPaid: string | number) {
	return Math.max(toNumber(totalAmount) - toNumber(amountPaid), 0).toFixed(2)
}

function computeDaysOverdue(dueDate: Date | null | undefined, outstandingBalance: string | number) {
	if (!dueDate || toNumber(outstandingBalance) <= 0.009) return 0

	const today = startOfDay(new Date())
	const due = startOfDay(dueDate)
	const diffMs = today.getTime() - due.getTime()
	if (diffMs <= 0) return 0
	return Math.floor(diffMs / 86_400_000)
}

function getAgingBucket(daysOverdue: number): ArAgingBucket {
	if (daysOverdue <= 0) return "Current"
	if (daysOverdue <= 30) return "1-30 Days"
	if (daysOverdue <= 60) return "31-60 Days"
	if (daysOverdue <= 90) return "61-90 Days"
	return "90+ Days"
}

function computeCreditLimitWarning(creditLimit: string | number, totalAmount: string | number) {
	const limit = toNumber(creditLimit)
	const total = toNumber(totalAmount)
	if (limit <= 0 || total <= limit + 0.009) return null
	return `Invoice total exceeds the credit limit by ₱${(total - limit).toFixed(2)}.`
}

function normalizeAccountCode(value?: string | null) {
	const next = value?.trim()
	return next ? next : null
}

function deriveInvoiceStatus(
	currentStatus: ArInvoiceStatus,
	totalAmount: string | number,
	amountPaid: string | number,
	dueDate: Date | null | undefined
): ArInvoiceStatus {
	const total = toNumber(totalAmount)
	const paid = Math.min(toNumber(amountPaid), total)
	const outstanding = total - paid
	const isPastDue =
		Boolean(dueDate) && startOfDay(dueDate as Date).getTime() < startOfDay(new Date()).getTime()

	if (outstanding <= 0.009) return "Paid"
	if (currentStatus === "Draft" && paid <= 0.009) return "Draft"
	if (currentStatus === "Overdue" && outstanding > 0.009) return "Overdue"
	if (isPastDue && outstanding > 0.009) return "Overdue"
	if (paid > 0.009) return "Partially Paid"
	return "Sent"
}

@Injectable()
export class AccountsReceivableService {
	private readonly db = createDBClient()

	async list(input: ArInvoiceListInput): Promise<ArInvoiceOutput[]> {
		await this.markDueInvoicesAsOverdue()

		const conditions = [input.status ? eq(arInvoices.status, input.status) : undefined].filter(
			Boolean
		)

		const query = this.db.select().from(arInvoices)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(arInvoices.invoiceDate), desc(arInvoices.id))
				: await query.orderBy(desc(arInvoices.invoiceDate), desc(arInvoices.id))

		const invoices = await this.hydrateInvoices(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return invoices

		return invoices.filter(invoice => {
			const haystack = [
				invoice.invoiceNo,
				invoice.memberCustomerName,
				invoice.paymentTerms ?? "",
				invoice.status,
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async get(id: number): Promise<ArInvoiceOutput> {
		await this.markDueInvoicesAsOverdue()
		const row = await this.getInvoiceRow(id)
		const [invoice] = await this.hydrateInvoices([row])
		if (!invoice) throw new NotFoundException(`AR invoice #${id} not found.`)
		return invoice
	}

	async create(input: ArInvoiceCreateInput): Promise<ArInvoiceOutput> {
		await this.validateLineMetadata(input.lineItems)

		const fiscalYear = input.fiscalYear?.trim() || input.invoiceDate.slice(0, 4)
		const invoiceNo = await this.generateInvoiceNo(fiscalYear)
		const totalAmount = computeInvoiceTotal(input.lineItems)
		const now = new Date()

		const created = await this.db.transaction(async tx => {
			const [invoice] = await tx
				.insert(arInvoices)
				.values({
					invoiceNo,
					memberCustomerName: input.memberCustomerName.trim(),
					creditLimit: toMoneyString(input.creditLimit),
					invoiceDate: toDateInput(input.invoiceDate),
					dueDate: toDateInput(input.dueDate),
					paymentTerms: input.paymentTerms.trim(),
					totalAmount,
					amountPaid: "0.00",
					status: "Draft",
					fiscalYear,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!invoice) {
				throw new BadRequestException("Failed to create AR invoice.")
			}

			await tx.insert(arInvoiceLines).values(
				input.lineItems.map((line, index) => ({
					invoiceId: invoice.id,
					lineNo: index + 1,
					description: line.description.trim(),
					accountCode: normalizeAccountCode(line.accountCode),
					taxTypeId: line.taxTypeId ?? null,
					quantity: toMoneyString(line.quantity),
					unitPrice: toMoneyString(line.unitPrice),
					lineTotal: computeLineTotal(line.quantity, line.unitPrice),
					createdAt: now,
					updatedAt: now,
				}))
			)

			return invoice
		})

		return this.get(created.id)
	}

	async update(input: ArInvoiceUpdateInput): Promise<ArInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		if (existing.status === "Paid") {
			throw new BadRequestException("Paid invoices can no longer be edited.")
		}

		await this.validateLineMetadata(input.lineItems)

		const totalAmount = computeInvoiceTotal(input.lineItems)
		const fiscalYear = input.fiscalYear?.trim() || input.invoiceDate.slice(0, 4)
		const dueDate = toDateInput(input.dueDate)
		const now = new Date()
		const nextStatus = deriveInvoiceStatus(
			existing.status as ArInvoiceStatus,
			totalAmount,
			existing.amountPaid,
			dueDate
		)

		await this.db.transaction(async tx => {
			const [updated] = await tx
				.update(arInvoices)
				.set({
					memberCustomerName: input.memberCustomerName.trim(),
					creditLimit: toMoneyString(input.creditLimit),
					invoiceDate: toDateInput(input.invoiceDate),
					dueDate,
					paymentTerms: input.paymentTerms.trim(),
					totalAmount,
					status: nextStatus,
					fiscalYear,
					updatedAt: now,
				})
				.where(eq(arInvoices.id, input.id))
				.returning()

			if (!updated) {
				throw new NotFoundException(`AR invoice #${input.id} not found.`)
			}

			await tx.delete(arInvoiceLines).where(eq(arInvoiceLines.invoiceId, input.id))
			await tx.insert(arInvoiceLines).values(
				input.lineItems.map((line, index) => ({
					invoiceId: input.id,
					lineNo: index + 1,
					description: line.description.trim(),
					accountCode: normalizeAccountCode(line.accountCode),
					taxTypeId: line.taxTypeId ?? null,
					quantity: toMoneyString(line.quantity),
					unitPrice: toMoneyString(line.unitPrice),
					lineTotal: computeLineTotal(line.quantity, line.unitPrice),
					createdAt: now,
					updatedAt: now,
				}))
			)
		})

		return this.get(input.id)
	}

	async setStatus(input: ArInvoiceSetStatusInput): Promise<ArInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		const currentStatus = existing.status as ArInvoiceStatus
		const outstanding = toNumber(
			computeOutstandingBalance(existing.totalAmount, existing.amountPaid)
		)

		if (currentStatus === "Paid") {
			throw new BadRequestException("Paid invoices can no longer change status.")
		}

		switch (input.status) {
			case "Sent": {
				if (currentStatus !== "Draft") {
					throw new BadRequestException(`Cannot move invoice from ${currentStatus} to Sent.`)
				}
				break
			}
			case "Overdue": {
				if (!["Sent", "Partially Paid"].includes(currentStatus)) {
					throw new BadRequestException(`Cannot move invoice from ${currentStatus} to Overdue.`)
				}
				if (outstanding <= 0.009) {
					throw new BadRequestException(
						"Only invoices with an outstanding balance can be marked overdue."
					)
				}
				break
			}
		}

		const [updated] = await this.db
			.update(arInvoices)
			.set({
				status: input.status,
				updatedAt: new Date(),
			})
			.where(eq(arInvoices.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`AR invoice #${input.id} not found.`)
		}

		return this.get(updated.id)
	}

	async recordPayment(input: ArInvoiceRecordPaymentInput): Promise<ArInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		if (existing.status === "Draft") {
			throw new BadRequestException("Send the invoice before recording a payment.")
		}
		if (existing.status === "Paid") {
			throw new BadRequestException("This invoice is already fully paid.")
		}

		const paymentAmount = toNumber(input.amountPaid)
		if (paymentAmount <= 0.009) {
			throw new BadRequestException("Payment amount must be greater than zero.")
		}

		const currentPaid = toNumber(existing.amountPaid)
		const totalAmount = toNumber(existing.totalAmount)
		const outstanding = Math.max(totalAmount - currentPaid, 0)
		if (paymentAmount - outstanding > 0.009) {
			throw new BadRequestException("Payment amount cannot exceed the outstanding balance.")
		}

		const nextAmountPaid = (currentPaid + paymentAmount).toFixed(2)
		const nextStatus: ArInvoiceStatus =
			totalAmount - (currentPaid + paymentAmount) <= 0.009 ? "Paid" : "Partially Paid"
		const fiscalYear = existing.fiscalYear?.trim() || input.paymentDate.slice(0, 4)
		const receiptNo = input.receiptNo?.trim() || (await this.generateReceiptNo(fiscalYear))
		const now = new Date()

		await this.db.transaction(async tx => {
			await tx.insert(arPayments).values({
				paymentDate: toDateInput(input.paymentDate),
				invoiceId: existing.id,
				amountPaid: paymentAmount.toFixed(2),
				paymentMethod: input.paymentMethod,
				receiptNo,
				recordedById: input.recordedById?.trim() || null,
				createdAt: now,
				updatedAt: now,
			})

			await tx
				.update(arInvoices)
				.set({
					amountPaid: nextAmountPaid,
					status: nextStatus,
					updatedAt: now,
				})
				.where(eq(arInvoices.id, existing.id))
		})

		return this.get(existing.id)
	}

	async delete(id: number) {
		await this.getInvoiceRow(id)
		await this.db.delete(arInvoices).where(eq(arInvoices.id, id))
		return { ok: true, id }
	}

	async markDueInvoicesAsOverdue() {
		const today = startOfDay(new Date())
		const candidates = await this.db
			.select({
				id: arInvoices.id,
				totalAmount: arInvoices.totalAmount,
				amountPaid: arInvoices.amountPaid,
			})
			.from(arInvoices)
			.where(
				and(
					inArray(arInvoices.status, ["Sent", "Partially Paid"]),
					isNotNull(arInvoices.dueDate),
					lt(arInvoices.dueDate, today)
				)
			)

		const overdueIds = candidates
			.filter(
				candidate =>
					toNumber(computeOutstandingBalance(candidate.totalAmount, candidate.amountPaid)) > 0.009
			)
			.map(candidate => candidate.id)

		if (overdueIds.length === 0) return 0

		await this.db
			.update(arInvoices)
			.set({ status: "Overdue", updatedAt: new Date() })
			.where(inArray(arInvoices.id, overdueIds))

		return overdueIds.length
	}

	async getAgingReport(): Promise<ArAgingSummary[]> {
		const invoices = await this.list({})
		const openInvoices = invoices.filter(
			invoice => invoice.status !== "Draft" && toNumber(invoice.outstandingBalance) > 0.009
		)

		return AGING_BUCKET_ORDER.map(bucket => {
			const bucketInvoices = openInvoices.filter(invoice => invoice.agingBucket === bucket)
			return {
				bucket,
				count: bucketInvoices.length,
				totalOutstanding: bucketInvoices
					.reduce((sum, invoice) => sum + toNumber(invoice.outstandingBalance), 0)
					.toFixed(2),
				invoices: bucketInvoices,
			}
		})
	}

	private async hydrateInvoices(rows: ArInvoiceRow[]): Promise<ArInvoiceOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = rows.map(row => row.id)
		const [lineRows, paymentRows] = await Promise.all([
			this.db
				.select()
				.from(arInvoiceLines)
				.where(inArray(arInvoiceLines.invoiceId, invoiceIds))
				.orderBy(arInvoiceLines.invoiceId, arInvoiceLines.lineNo),
			this.db
				.select()
				.from(arPayments)
				.where(inArray(arPayments.invoiceId, invoiceIds))
				.orderBy(desc(arPayments.paymentDate), desc(arPayments.id)),
		])

		const linesByInvoiceId = new Map<number, ArInvoiceLineRow[]>()
		for (const line of lineRows) {
			const lines = linesByInvoiceId.get(line.invoiceId) ?? []
			lines.push(line)
			linesByInvoiceId.set(line.invoiceId, lines)
		}

		const paymentsByInvoiceId = new Map<number, ArPaymentRow[]>()
		for (const payment of paymentRows) {
			const payments = paymentsByInvoiceId.get(payment.invoiceId) ?? []
			payments.push(payment)
			paymentsByInvoiceId.set(payment.invoiceId, payments)
		}

		return rows.map(row => {
			const outstandingBalance = computeOutstandingBalance(row.totalAmount, row.amountPaid)
			const daysOverdue = computeDaysOverdue(row.dueDate, outstandingBalance)
			const creditLimitWarning = computeCreditLimitWarning(row.creditLimit, row.totalAmount)

			return {
				id: row.id,
				invoiceNo: row.invoiceNo,
				memberCustomerName: row.memberCustomerName,
				creditLimit: toNumericString(row.creditLimit),
				invoiceDate: toDateOnly(row.invoiceDate),
				dueDate: toDateOnly(row.dueDate),
				paymentTerms: row.paymentTerms ?? null,
				totalAmount: toNumericString(row.totalAmount),
				amountPaid: toNumericString(row.amountPaid),
				outstandingBalance,
				status: row.status as ArInvoiceStatus,
				fiscalYear: row.fiscalYear ?? null,
				creditLimitExceeded: Boolean(creditLimitWarning),
				creditLimitWarning,
				daysOverdue,
				agingBucket: getAgingBucket(daysOverdue),
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
				lineItems: (linesByInvoiceId.get(row.id) ?? []).map(line => ({
					id: line.id,
					lineNo: line.lineNo,
					description: line.description,
					accountCode: line.accountCode ?? null,
					taxTypeId: line.taxTypeId ?? null,
					quantity: toNumericString(line.quantity),
					unitPrice: toNumericString(line.unitPrice),
					lineTotal: toNumericString(line.lineTotal),
				})),
				payments: (paymentsByInvoiceId.get(row.id) ?? []).map(payment => ({
					id: payment.id,
					paymentDate: toDateOnly(payment.paymentDate),
					amountPaid: toNumericString(payment.amountPaid),
					paymentMethod:
						payment.paymentMethod as ArInvoiceOutput["payments"][number]["paymentMethod"],
					receiptNo: payment.receiptNo ?? null,
					recordedById: payment.recordedById ?? null,
					createdAt: toTimestamp(payment.createdAt),
					updatedAt: toTimestamp(payment.updatedAt),
				})),
			}
		})
	}

	private async validateLineMetadata(lineItems: ArInvoiceCreateInput["lineItems"]) {
		const accountCodes = Array.from(
			new Set(
				lineItems.flatMap(line => {
					const accountCode = normalizeAccountCode(line.accountCode)
					if (line.taxTypeId && !accountCode) {
						throw new BadRequestException(
							"Account code is required when assigning a tax type to an AR invoice line."
						)
					}

					return accountCode ? [accountCode] : []
				})
			)
		)

		if (accountCodes.length > 0) {
			const existingAccountCodes = await this.db
				.select({ accountCode: financeChartAccounts.accountCode })
				.from(financeChartAccounts)
				.where(inArray(financeChartAccounts.accountCode, accountCodes))

			const existingCodeSet = new Set(existingAccountCodes.map(row => row.accountCode))
			const missingAccountCodes = accountCodes.filter(code => !existingCodeSet.has(code))
			if (missingAccountCodes.length > 0) {
				throw new BadRequestException(
					`Unknown AR invoice line account code(s): ${missingAccountCodes.join(", ")}.`
				)
			}
		}

		const taxTypeIds = Array.from(
			new Set(lineItems.flatMap(line => (line.taxTypeId ? [line.taxTypeId] : [])))
		)

		if (taxTypeIds.length > 0) {
			const existingTaxTypes = await this.db
				.select({ id: taxTypes.id })
				.from(taxTypes)
				.where(inArray(taxTypes.id, taxTypeIds))

			const existingTaxTypeSet = new Set(existingTaxTypes.map(row => row.id))
			const missingTaxTypeIds = taxTypeIds.filter(id => !existingTaxTypeSet.has(id))
			if (missingTaxTypeIds.length > 0) {
				throw new BadRequestException(
					`Unknown AR invoice line tax type id(s): ${missingTaxTypeIds.join(", ")}.`
				)
			}
		}
	}

	private async getInvoiceRow(id: number) {
		const [invoice] = await this.db.select().from(arInvoices).where(eq(arInvoices.id, id)).limit(1)

		if (!invoice) {
			throw new NotFoundException(`AR invoice #${id} not found.`)
		}

		return invoice
	}

	private async generateInvoiceNo(fiscalYear: string) {
		const normalizedFiscalYear = fiscalYear.trim() || String(new Date().getFullYear())
		const prefix = `ARINV-${normalizedFiscalYear}-`
		const rows = await this.db
			.select({ invoiceNo: arInvoices.invoiceNo })
			.from(arInvoices)
			.where(eq(arInvoices.fiscalYear, normalizedFiscalYear))

		const max = rows.reduce((currentMax, row) => {
			if (!row.invoiceNo.startsWith(prefix)) return currentMax
			const nextValue = Number(row.invoiceNo.slice(prefix.length))
			return Number.isFinite(nextValue) && nextValue > currentMax ? nextValue : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}

	private async generateReceiptNo(fiscalYear: string) {
		const normalizedFiscalYear = fiscalYear.trim() || String(new Date().getFullYear())
		const prefix = `OR-${normalizedFiscalYear}-`
		const rows = await this.db.select({ receiptNo: arPayments.receiptNo }).from(arPayments)

		const max = rows.reduce((currentMax, row) => {
			if (!row.receiptNo?.startsWith(prefix)) return currentMax
			const nextValue = Number(row.receiptNo.slice(prefix.length))
			return Number.isFinite(nextValue) && nextValue > currentMax ? nextValue : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}
}
