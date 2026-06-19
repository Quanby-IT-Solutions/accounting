import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, desc, eq, inArray, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	branches,
	chartOfAccounts,
	companies,
	customers,
	generalLedgerPostings,
	journalEntries,
	journalEntryLines,
	posTerminals,
	productsServices,
	receiptSequences,
	receiptTemplates,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	setupChecklist,
	taxConfigurations,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SalesInvoiceOutput = V1Outputs["salesInvoices"]["list"][number]
type SalesInvoiceListInput = NonNullable<V1Inputs["salesInvoices"]["list"]>
type SalesInvoiceCreateInput = V1Inputs["salesInvoices"]["create"]
type SalesInvoiceUpdateInput = V1Inputs["salesInvoices"]["update"]
type SalesPaymentInput = V1Inputs["salesInvoices"]["recordPayment"]
type ReceiptTemplateInput = V1Inputs["salesInvoices"]["updateTemplate"]
type SalesInvoiceStatus = SalesInvoiceOutput["status"]

type SalesInvoiceRow = typeof salesInvoices.$inferSelect
type SalesInvoiceLineRow = typeof salesInvoiceLines.$inferSelect
type SalesPaymentRow = typeof salesPayments.$inferSelect
type ReceiptTemplateRow = typeof receiptTemplates.$inferSelect

type ComputedLine = {
	lineNo: number
	productServiceId: number | null
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	taxConfigId: number | null
	vatAmount: string
	netAmount: string
	grossAmount: string
	cogsAmount: string
	revenueAmount: string
	outputVatAmount: string
	inventoryReduction: string
	salesAccountId: number | null
	inventoryAccountId: number | null
	cogsAccountId: number | null
	productType: "product" | "service" | "fee" | null
}

type ComputedTotals = {
	grossAmount: string
	discountAmount: string
	vatableAmount: string
	vatExemptAmount: string
	zeroRatedAmount: string
	outputVatAmount: string
	netAmount: string
	lines: ComputedLine[]
}

type AccountAggregate = {
	accountId: number
	debit: number
	credit: number
}

type ReceiptSequenceRow = {
	id: number
	terminalId: number
	documentType: string
	prefix: string
	startNo: number
	nextNo: number
	endNo: number
	isActive: boolean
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

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoneyString(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toNumericString(value: string | number | null | undefined) {
	return typeof value === "string" ? value : String(value ?? "0")
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function allowedProductTypesForScope(scope: string) {
	if (scope === "goods_only") return ["product"]
	if (scope === "services_only") return ["service", "fee"]
	return ["product", "service", "fee"]
}

function rowsFromExecuteResult<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

function primaryDocumentNo(receiptNo: string, invoiceNo: string | null) {
	return invoiceNo?.trim() || receiptNo
}

function resolveInvoiceDocumentType(
	invoiceStrategy: string,
	lines: Pick<ComputedLine, "productType">[]
) {
	if (invoiceStrategy !== "separate_goods_services") return "sales_invoice"

	const productTypes = new Set(lines.map(line => line.productType).filter(Boolean))
	const hasGoods = productTypes.has("product")
	const hasServices = productTypes.has("service") || productTypes.has("fee")
	const hasUnknown = productTypes.size === 0 || lines.some(line => line.productType === null)

	if (hasGoods && !hasServices && !hasUnknown) return "sales_invoice"
	if (hasServices && !hasGoods && !hasUnknown) return "service_invoice"
	return "mixed_invoice"
}

function documentLabelForType(documentType: string) {
	if (documentType === "service_invoice") return "Service Invoice"
	if (documentType === "mixed_invoice") return "Mixed Invoice"
	return "Sales Invoice"
}

function computeBalanceDue(total: string | number, amountPaid: string | number) {
	return Math.max(toNumber(total) - toNumber(amountPaid), 0).toFixed(2)
}

function derivePaymentStatus(amountPaid: string | number, total: string | number) {
	const paid = toNumber(amountPaid)
	const grand = toNumber(total)
	if (paid <= 0.009) return "unpaid" as const
	if (paid + 0.009 >= grand) return "paid" as const
	return "partially_paid" as const
}

function derivePostingStatus(status: SalesInvoiceStatus) {
	return status === "posted" || status === "paid" ? ("posted" as const) : ("not_posted" as const)
}

function normalizeSearch(value?: string) {
	return value?.trim().toLowerCase() ?? ""
}

const defaultReceiptTemplate = {
	brandName: "Quanby",
	brandSubtitle: "POS + Accounting",
	documentTitle: "Sales Invoice",
	accentColor: "#1da1f2",
	footerHtml:
		"<p>This invoice is system-generated and recorded in the accounting ledger. Keep this copy for audit and BIR compliance.</p>",
	showVatBreakdown: true,
	showDraftBadge: true,
} as const

function cleanReceiptHtml(value: string) {
	return value
		.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
		.replace(/\son\w+="[^"]*"/gi, "")
		.replace(/\son\w+='[^']*'/gi, "")
		.trim()
}

function normalizeReceiptTemplateInput(input: ReceiptTemplateInput) {
	return {
		brandName: input.brandName.trim().slice(0, 80) || defaultReceiptTemplate.brandName,
		brandSubtitle: input.brandSubtitle.trim().slice(0, 120),
		documentTitle: input.documentTitle.trim().slice(0, 60) || defaultReceiptTemplate.documentTitle,
		accentColor: /^#[0-9a-f]{6}$/i.test(input.accentColor)
			? input.accentColor
			: defaultReceiptTemplate.accentColor,
		footerHtml:
			cleanReceiptHtml(input.footerHtml).slice(0, 4000) || defaultReceiptTemplate.footerHtml,
		showVatBreakdown: input.showVatBreakdown,
		showDraftBadge: input.showDraftBadge,
	}
}

@Injectable()
export class SalesInvoiceOfficialReceiptService {
	private readonly db = createDBClient()

	async list(input: SalesInvoiceListInput): Promise<SalesInvoiceOutput[]> {
		const filters = [
			input.status ? eq(salesInvoices.status, input.status) : undefined,
			input.branchId ? eq(salesInvoices.branchId, input.branchId) : undefined,
			input.terminalId ? eq(salesInvoices.terminalId, input.terminalId) : undefined,
			input.customerId ? eq(salesInvoices.customerId, input.customerId) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(salesInvoices)
		const rows =
			filters.length > 0
				? await query
						.where(and(...filters))
						.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
				: await query.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))

		const invoices = await this.hydrateInvoices(rows)
		const search = normalizeSearch(input.search)
		if (!search) return invoices

		return invoices.filter(invoice =>
			[
				invoice.transactionNo,
				invoice.receiptNo,
				invoice.invoiceNo ?? "",
				invoice.status,
				String(invoice.customerId ?? ""),
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async get(id: number): Promise<SalesInvoiceOutput> {
		const row = await this.getInvoiceRow(id)
		const [invoice] = await this.hydrateInvoices([row])
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	async create(input: SalesInvoiceCreateInput): Promise<SalesInvoiceOutput> {
		await this.assertCreateUpdatePreconditions(input)
		const totals = await this.computeTotals(input.lineItems, input.companyId)
		const now = new Date()
		const draftNo = `DRAFT-${Date.now()}-${Math.floor(Math.random() * 10_000)}`

		const created = await this.db.transaction(async tx => {
			const [invoice] = await tx
				.insert(salesInvoices)
				.values({
					companyId: input.companyId,
					branchId: input.branchId,
					terminalId: input.terminalId,
					customerId: input.customerId,
					cashierId: input.cashierId?.trim() || null,
					receiptNo: draftNo,
					invoiceNo: null,
					transactionNo: `TXN-${randomUUID()}`,
					transactionDate: toDateInput(input.transactionDate) ?? now,
					status: "draft",
					grossAmount: totals.grossAmount,
					discountAmount: totals.discountAmount,
					vatableAmount: totals.vatableAmount,
					vatExemptAmount: totals.vatExemptAmount,
					zeroRatedAmount: totals.zeroRatedAmount,
					outputVatAmount: totals.outputVatAmount,
					netAmount: totals.netAmount,
					amountPaid: "0.00",
					balanceDue: totals.netAmount,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!invoice) throw new BadRequestException("Failed to create sales invoice draft.")

			await tx.insert(salesInvoiceLines).values(
				totals.lines.map(line => ({
					salesInvoiceId: invoice.id,
					lineNo: line.lineNo,
					productServiceId: line.productServiceId,
					description: line.description,
					quantity: line.quantity,
					unitPrice: line.unitPrice,
					grossAmount: line.grossAmount,
					discountAmount: line.discountAmount,
					taxConfigId: line.taxConfigId,
					outputVatAmount: line.vatAmount,
					netAmount: line.netAmount,
					createdAt: now,
					updatedAt: now,
				}))
			)

			return invoice
		})

		return this.get(created.id)
	}

	async update(input: SalesInvoiceUpdateInput): Promise<SalesInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		if (existing.status !== "draft") {
			throw new BadRequestException("Only draft invoices can be edited directly.")
		}

		await this.assertCreateUpdatePreconditions(input)
		const totals = await this.computeTotals(input.lineItems, input.companyId)
		const now = new Date()

		await this.db.transaction(async tx => {
			const [updated] = await tx
				.update(salesInvoices)
				.set({
					companyId: input.companyId,
					branchId: input.branchId,
					terminalId: input.terminalId,
					customerId: input.customerId,
					cashierId: input.cashierId?.trim() || null,
					transactionDate: toDateInput(input.transactionDate),
					grossAmount: totals.grossAmount,
					discountAmount: totals.discountAmount,
					vatableAmount: totals.vatableAmount,
					vatExemptAmount: totals.vatExemptAmount,
					zeroRatedAmount: totals.zeroRatedAmount,
					outputVatAmount: totals.outputVatAmount,
					netAmount: totals.netAmount,
					balanceDue: computeBalanceDue(totals.netAmount, existing.amountPaid),
					updatedAt: now,
				})
				.where(eq(salesInvoices.id, input.id))
				.returning()

			if (!updated) throw new NotFoundException(`Sales invoice #${input.id} not found.`)

			await tx.delete(salesInvoiceLines).where(eq(salesInvoiceLines.salesInvoiceId, input.id))
			await tx.insert(salesInvoiceLines).values(
				totals.lines.map(line => ({
					salesInvoiceId: input.id,
					lineNo: line.lineNo,
					productServiceId: line.productServiceId,
					description: line.description,
					quantity: line.quantity,
					unitPrice: line.unitPrice,
					grossAmount: line.grossAmount,
					discountAmount: line.discountAmount,
					taxConfigId: line.taxConfigId,
					outputVatAmount: line.vatAmount,
					netAmount: line.netAmount,
					createdAt: now,
					updatedAt: now,
				}))
			)
		})

		return this.get(input.id)
	}

	async post(id: number): Promise<SalesInvoiceOutput> {
		const invoice = await this.getInvoiceRow(id)
		if (invoice.status !== "draft") {
			throw new BadRequestException("Only draft invoices can be posted.")
		}

		await this.assertPostingPreconditions(invoice)

		const lineRows = await this.db
			.select()
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.salesInvoiceId, id))
			.orderBy(salesInvoiceLines.lineNo)

		if (lineRows.length === 0) {
			throw new BadRequestException("Cannot post invoice without at least one line item.")
		}

		const totals = await this.computeTotals(
			lineRows.map(line => ({
				productServiceId: line.productServiceId ?? undefined,
				description: line.description,
				quantity: toNumericString(line.quantity),
				unitPrice: toNumericString(line.unitPrice),
				discountAmount: toNumericString(line.discountAmount),
				taxConfigId: line.taxConfigId ?? undefined,
			})),
			invoice.companyId
		)

		const company = await this.getCompany(invoice.companyId)
		const documentType = resolveInvoiceDocumentType(company.invoiceStrategy, totals.lines)
		const documentLabel = documentLabelForType(documentType)
		const now = new Date()
		await this.db.transaction(async tx => {
			const [invoiceSequence] = rowsFromExecuteResult<ReceiptSequenceRow>(
				await tx.execute(sql`
					SELECT
						id,
						terminal_id AS "terminalId",
						document_type AS "documentType",
						prefix,
						start_no AS "startNo",
						next_no AS "nextNo",
						end_no AS "endNo",
						is_active AS "isActive"
					FROM receipt_sequences
					WHERE terminal_id = ${invoice.terminalId}
						AND document_type = ${documentType}
						AND is_active = true
					LIMIT 1
					FOR UPDATE
				`)
			)

			if (!invoiceSequence) {
				throw new BadRequestException(`No active ${documentLabel} series is configured.`)
			}
			if (invoiceSequence.nextNo > invoiceSequence.endNo) {
				throw new BadRequestException(`${documentLabel} series is exhausted.`)
			}
			const year = new Date(invoice.transactionDate ?? now).getFullYear()
			const invoiceNo = `${invoiceSequence.prefix}-${year}-${String(invoiceSequence.nextNo).padStart(6, "0")}`

			await tx
				.update(receiptSequences)
				.set({ nextNo: invoiceSequence.nextNo + 1, updatedAt: now })
				.where(eq(receiptSequences.id, invoiceSequence.id))

			const paymentStatus = derivePaymentStatus(invoice.amountPaid, totals.netAmount)
			const nextStatus: SalesInvoiceStatus = paymentStatus === "paid" ? "paid" : "posted"

			await tx
				.update(salesInvoices)
				.set({
					receiptNo: invoiceNo,
					invoiceNo,
					grossAmount: totals.grossAmount,
					discountAmount: totals.discountAmount,
					vatableAmount: totals.vatableAmount,
					vatExemptAmount: totals.vatExemptAmount,
					zeroRatedAmount: totals.zeroRatedAmount,
					outputVatAmount: totals.outputVatAmount,
					netAmount: totals.netAmount,
					balanceDue: computeBalanceDue(totals.netAmount, invoice.amountPaid),
					status: nextStatus,
					postedAt: now,
					updatedAt: now,
				})
				.where(eq(salesInvoices.id, invoice.id))

			const accountAggregates = await this.buildPostingAggregates(invoice.companyId, totals)
			const totalDebit = accountAggregates.reduce((sum, line) => sum + line.debit, 0)
			const totalCredit = accountAggregates.reduce((sum, line) => sum + line.credit, 0)
			if (Math.abs(totalDebit - totalCredit) > 0.01) {
				throw new BadRequestException("Posting blocked: accounting entries are unbalanced.")
			}

			const entryNo = await this.generateJournalEntryNo(invoice.companyId)
			const [entry] = await tx
				.insert(journalEntries)
				.values({
					companyId: invoice.companyId,
					entryNo,
					entryDate: invoice.transactionDate ?? now,
					sourceModule: "sales-invoice-official-receipt",
					sourceDocumentType: documentType,
					sourceDocumentId: String(invoice.id),
					description: `Posted ${documentLabel} ${invoiceNo}`,
					status: "posted",
					postedById: invoice.cashierId,
					postedAt: now,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: journalEntries.id })

			if (!entry) throw new BadRequestException("Failed to create journal entry.")

			let lineNo = 1
			for (const aggregate of accountAggregates) {
				if (aggregate.debit <= 0 && aggregate.credit <= 0) continue
				const [entryLine] = await tx
					.insert(journalEntryLines)
					.values({
						journalEntryId: entry.id,
						lineNo,
						accountId: aggregate.accountId,
						debit: aggregate.debit.toFixed(2),
						credit: aggregate.credit.toFixed(2),
						memo: `Posting from ${documentLabel} ${invoiceNo}`,
						createdAt: now,
					})
					.returning({ id: journalEntryLines.id })

				if (!entryLine) throw new BadRequestException("Failed to create journal entry line.")

				await tx.insert(generalLedgerPostings).values({
					companyId: invoice.companyId,
					journalEntryLineId: entryLine.id,
					accountId: aggregate.accountId,
					postingDate: invoice.transactionDate ?? now,
					debit: aggregate.debit.toFixed(2),
					credit: aggregate.credit.toFixed(2),
					runningBalance: (aggregate.debit - aggregate.credit).toFixed(2),
					createdAt: now,
				})
				lineNo += 1
			}
		})

		return this.get(id)
	}

	async recordPayment(input: SalesPaymentInput): Promise<SalesInvoiceOutput> {
		const invoice = await this.getInvoiceRow(input.id)
		if (!["posted", "partially_paid"].includes(invoice.status)) {
			throw new BadRequestException("Only posted invoices can receive payments.")
		}

		const amount = toNumber(input.amount)
		if (amount <= 0.009) {
			throw new BadRequestException("Payment amount must be greater than zero.")
		}

		const balanceDue = toNumber(computeBalanceDue(invoice.netAmount, invoice.amountPaid))
		if (amount - balanceDue > 0.009) {
			throw new BadRequestException("Payment amount cannot exceed balance due.")
		}

		const now = new Date()
		const nextAmountPaid = (toNumber(invoice.amountPaid) + amount).toFixed(2)
		const nextBalanceDue = computeBalanceDue(invoice.netAmount, nextAmountPaid)
		const nextStatus: SalesInvoiceStatus =
			toNumber(nextBalanceDue) <= 0.009 ? "paid" : "partially_paid"

		await this.db.transaction(async tx => {
			await tx.insert(salesPayments).values({
				salesInvoiceId: invoice.id,
				paymentMethod: input.paymentMethod,
				amount: amount.toFixed(2),
				referenceNo: input.referenceNo?.trim() || null,
				receivedById: input.receivedById?.trim() || null,
				receivedAt: now,
				createdAt: now,
			})

			await tx
				.update(salesInvoices)
				.set({
					amountPaid: nextAmountPaid,
					balanceDue: nextBalanceDue,
					status: nextStatus,
					updatedAt: now,
				})
				.where(eq(salesInvoices.id, invoice.id))
		})

		return this.get(invoice.id)
	}

	async preview(id: number) {
		const invoice = await this.get(id)
		const [company, branch, terminal, customer] = await Promise.all([
			this.getCompany(invoice.companyId),
			this.getBranch(invoice.branchId),
			this.getTerminal(invoice.terminalId),
			invoice.customerId ? this.getCustomer(invoice.customerId) : Promise.resolve(null),
		])

		const tenderedAmount = invoice.payments.reduce(
			(sum, payment) => sum + toNumber(payment.amount),
			0
		)
		const changeAmount = Math.max(tenderedAmount - toNumber(invoice.netAmount), 0)
		const primaryDocumentNoValue = invoice.primaryDocumentNo
		const activeInvoiceSequences = await this.db
			.select()
			.from(receiptSequences)
			.where(
				and(
					eq(receiptSequences.terminalId, invoice.terminalId),
					eq(receiptSequences.isActive, true),
					inArray(receiptSequences.documentType, [
						"sales_invoice",
						"service_invoice",
						"mixed_invoice",
					])
				)
			)
		const selectedSequence =
			activeInvoiceSequences.find(sequence =>
				primaryDocumentNoValue.startsWith(`${sequence.prefix}-`)
			) ?? activeInvoiceSequences[0]
		const approvedInclusiveSeries = selectedSequence
			? `${selectedSequence.prefix}-${String(selectedSequence.startNo).padStart(6, "0")} to ${selectedSequence.prefix}-${String(selectedSequence.endNo).padStart(6, "0")}`
			: "-"

		return {
			invoiceId: invoice.id,
			documentLabel: "SALES INVOICE",
			taxpayerName: company.legalName,
			tradeName: company.tradeName,
			tin: company.tin,
			registeredAddress: company.businessAddress,
			branchCode: company.branchCode,
			softwareVersion: company.softwareVersion,
			branchName: branch.name,
			branchAddress: branch.address,
			terminalCode: terminal.terminalCode,
			min: terminal.machineIdentificationNo,
			serialNo: terminal.serialNo,
			atpNo: terminal.accreditationNo,
			dateIssued: toDateOnly(terminal.createdAt),
			approvedInclusiveSeries,
			permitToUseNo: terminal.permitToUseNo,
			accreditationNo: terminal.accreditationNo,
			receiptNo: primaryDocumentNoValue,
			invoiceNo: invoice.invoiceNo,
			transactionDate: invoice.transactionDate,
			customerName: customer?.name ?? null,
			customerTin: customer?.tin ?? null,
			customerAddress: customer?.address ?? null,
			lineItems: invoice.lineItems.map(line => ({
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: line.discountAmount,
				vatAmount: line.vatAmount,
				netAmount: line.netAmount,
			})),
			summary: {
				subtotal: invoice.grossAmount,
				discountTotal: invoice.discountAmount,
				vatableSales: invoice.vatableAmount,
				vatExemptSales: invoice.vatExemptAmount,
				zeroRatedSales: invoice.zeroRatedAmount,
				outputVat: invoice.outputVatAmount,
				grandTotal: invoice.netAmount,
				tenderedAmount: tenderedAmount.toFixed(2),
				changeAmount: changeAmount.toFixed(2),
				balanceDue: invoice.balanceDue,
			},
			payments: invoice.payments.map(payment => ({
				paymentMethod: payment.paymentMethod,
				amount: payment.amount,
				referenceNo: payment.referenceNo,
			})),
			footerNote:
				"This invoice is system-generated and recorded in the accounting ledger. Keep this for audit and BIR compliance.",
		}
	}

	async getTemplate(companyId: string) {
		await this.getCompany(companyId)
		const [template] = await this.db
			.select()
			.from(receiptTemplates)
			.where(eq(receiptTemplates.companyId, companyId))
			.limit(1)

		return this.mapReceiptTemplate(template ?? null, companyId)
	}

	async updateTemplate(input: ReceiptTemplateInput) {
		await this.getCompany(input.companyId)
		const now = new Date()
		const values = normalizeReceiptTemplateInput(input)
		const [existing] = await this.db
			.select({ id: receiptTemplates.id })
			.from(receiptTemplates)
			.where(eq(receiptTemplates.companyId, input.companyId))
			.limit(1)

		if (existing) {
			const [updated] = await this.db
				.update(receiptTemplates)
				.set({ ...values, updatedAt: now })
				.where(eq(receiptTemplates.id, existing.id))
				.returning()
			return this.mapReceiptTemplate(updated ?? null, input.companyId)
		}

		const [created] = await this.db
			.insert(receiptTemplates)
			.values({
				companyId: input.companyId,
				...values,
				createdAt: now,
				updatedAt: now,
			})
			.returning()

		return this.mapReceiptTemplate(created ?? null, input.companyId)
	}

	private async assertCreateUpdatePreconditions(
		input: SalesInvoiceCreateInput | SalesInvoiceUpdateInput
	) {
		await this.getCompany(input.companyId)
		const branch = await this.getBranch(input.branchId)
		const terminal = await this.getTerminal(input.terminalId)
		const customer = await this.getCustomer(input.customerId)

		if (!branch.isActive) throw new BadRequestException("Active branch is required.")
		if (!terminal.isActive) throw new BadRequestException("Active terminal is required.")
		if (terminal.branchId !== input.branchId) {
			throw new BadRequestException("Selected terminal does not belong to the selected branch.")
		}
		if (customer.arStatus === "blocked") {
			throw new BadRequestException("Cannot create invoice for blocked customer.")
		}
	}

	private async assertPostingPreconditions(invoice: SalesInvoiceRow) {
		const [branch, terminal, customer, checklist] = await Promise.all([
			this.getBranch(invoice.branchId),
			this.getTerminal(invoice.terminalId),
			invoice.customerId ? this.getCustomer(invoice.customerId) : Promise.resolve(null),
			this.getSetupChecklist(invoice.companyId),
		])

		if (!checklist || checklist.status !== "complete") {
			throw new BadRequestException("Posting blocked: setup is incomplete.")
		}
		if (!branch.isActive) throw new BadRequestException("Posting blocked: branch is inactive.")
		if (!terminal.isActive) throw new BadRequestException("Posting blocked: terminal is inactive.")
		if (terminal.branchId !== invoice.branchId) {
			throw new BadRequestException("Posting blocked: terminal is not linked to the invoice branch.")
		}
		if (!invoice.customerId || !customer) {
			throw new BadRequestException("Posting blocked: customer is required.")
		}
		if (customer.arStatus === "blocked") {
			throw new BadRequestException("Posting blocked: customer is blocked.")
		}
	}

	private async computeTotals(
		inputLines: Array<{
			productServiceId?: number
			description?: string
			quantity: string
			unitPrice: string
			discountAmount?: string
			taxConfigId?: number
		}>,
		companyId: string
	): Promise<ComputedTotals> {
		if (inputLines.length === 0) {
			throw new BadRequestException("At least one line item is required.")
		}

		const [company] = await this.db
			.select({ issuingScope: companies.issuingScope })
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new BadRequestException("Company not found for sales invoice.")
		const allowedProductTypes = allowedProductTypesForScope(company.issuingScope)

		const productIds = Array.from(
			new Set(
				inputLines
					.map(line => line.productServiceId)
					.filter((value): value is number => typeof value === "number" && value > 0)
			)
		)

		const products = productIds.length
			? await this.db
					.select()
					.from(productsServices)
					.where(inArray(productsServices.id, productIds))
			: []
		const productById = new Map(products.map(product => [product.id, product]))

		const accountIdsFromProducts = products
			.flatMap(product => [
				product.salesAccountId,
				product.inventoryAccountId,
				product.cogsAccountId,
			])
			.filter((value): value is number => typeof value === "number" && value > 0)
		const accounts = accountIdsFromProducts.length
			? await this.db
					.select()
					.from(chartOfAccounts)
					.where(inArray(chartOfAccounts.id, Array.from(new Set(accountIdsFromProducts))))
			: []
		const activeAccountById = new Map(
			accounts
				.filter(account => account.companyId === companyId && account.isActive && account.isPostingAccount)
				.map(account => [account.id, account])
		)

		const taxIdsFromInput = inputLines
			.map(line => line.taxConfigId)
			.filter((value): value is number => typeof value === "number" && value > 0)
		const taxIdsFromProducts = products
			.map(product => product.taxConfigId)
			.filter((value): value is number => typeof value === "number" && value > 0)
		const taxIds = Array.from(new Set([...taxIdsFromInput, ...taxIdsFromProducts]))
		const taxes = taxIds.length
			? await this.db.select().from(taxConfigurations).where(inArray(taxConfigurations.id, taxIds))
			: []
		const taxById = new Map(taxes.map(tax => [tax.id, tax]))

		let grossAmount = 0
		let discountAmount = 0
		let vatableAmount = 0
		let vatExemptAmount = 0
		let zeroRatedAmount = 0
		let outputVatAmount = 0
		let netAmount = 0

		const lines: ComputedLine[] = inputLines.map((line, index) => {
			const quantity = toNumber(line.quantity)
			const unitPrice = toNumber(line.unitPrice)
			const discount = toNumber(line.discountAmount ?? "0")

			if (quantity <= 0.009) throw new BadRequestException("Line quantity must be positive.")
			if (unitPrice < 0) throw new BadRequestException("Line unit price cannot be negative.")
			if (discount < 0) throw new BadRequestException("Line discount cannot be negative.")

			const product = line.productServiceId ? productById.get(line.productServiceId) : null
			if (line.productServiceId && !product) {
				throw new BadRequestException(`Product/service ${line.productServiceId} not found.`)
			}
			if (product) {
				if (product.companyId !== companyId) {
					throw new BadRequestException(`Product/service ${product.id} does not belong to this company.`)
				}
				if (product.status !== "active") {
					throw new BadRequestException(`Product/service ${product.id} is not active.`)
				}
				if (!allowedProductTypes.includes(product.type)) {
					throw new BadRequestException(
						`Product/service ${product.id} is not allowed by the company issuing scope.`
					)
				}
				if (!product.taxConfigId || !product.salesAccountId) {
					throw new BadRequestException(
						`Product/service ${product.id} does not have complete tax/sales mappings.`
					)
				}
				if (!activeAccountById.has(product.salesAccountId)) {
					throw new BadRequestException(
						`Product/service ${product.id} sales account is inactive or unavailable.`
					)
				}
				if (product.type === "product") {
					if (!product.inventoryAccountId || !product.cogsAccountId) {
						throw new BadRequestException(
							`Product/service ${product.id} does not have complete inventory/COGS mappings.`
						)
					}
					if (
						!activeAccountById.has(product.inventoryAccountId) ||
						!activeAccountById.has(product.cogsAccountId)
					) {
						throw new BadRequestException(
							`Product/service ${product.id} inventory or COGS account is inactive or unavailable.`
						)
					}
				}
			}

			const gross = round2(quantity * unitPrice)
			if (discount - gross > 0.009) {
				throw new BadRequestException("Line discount cannot exceed gross amount.")
			}
			const taxable = round2(gross - discount)

			const taxConfigId = line.taxConfigId ?? product?.taxConfigId ?? null
			const tax = taxConfigId ? taxById.get(taxConfigId) : null
			if (taxConfigId && !tax) {
				throw new BadRequestException(`Tax configuration ${taxConfigId} not found.`)
			}
			if (product && (!tax || tax.companyId !== companyId || !tax.isActive)) {
				throw new BadRequestException(
					`Product/service ${product.id} tax configuration is inactive or unavailable.`
				)
			}

			const taxRate = tax ? toNumber(tax.rate) : 0
			let lineVat = 0
			let lineVatable = 0
			let lineVatExempt = 0
			let lineZeroRated = 0

			if (tax?.taxType === "vatable") {
				const divisor = 1 + taxRate
				lineVatable = divisor > 0 ? round2(taxable / divisor) : taxable
				lineVat = round2(taxable - lineVatable)
			} else if (tax?.taxType === "zero_rated") {
				lineZeroRated = taxable
			} else {
				lineVatExempt = taxable
			}

			grossAmount += gross
			discountAmount += discount
			vatableAmount += lineVatable
			vatExemptAmount += lineVatExempt
			zeroRatedAmount += lineZeroRated
			outputVatAmount += lineVat
			netAmount += taxable

			const lineDescription =
				line.description?.trim() || product?.description || product?.name || `Line ${index + 1}`

			const costPerUnit = product?.type === "product" ? toNumber(product.cost) : 0
			const cogsAmount = round2(costPerUnit * quantity)

			return {
				lineNo: index + 1,
				productServiceId: product?.id ?? line.productServiceId ?? null,
				description: lineDescription,
				quantity: quantity.toFixed(4),
				unitPrice: unitPrice.toFixed(2),
				discountAmount: discount.toFixed(2),
				taxConfigId: taxConfigId ?? null,
				vatAmount: lineVat.toFixed(2),
				netAmount: taxable.toFixed(2),
				grossAmount: gross.toFixed(2),
				cogsAmount: cogsAmount.toFixed(2),
				revenueAmount: round2(taxable - lineVat).toFixed(2),
				outputVatAmount: lineVat.toFixed(2),
				inventoryReduction: cogsAmount.toFixed(2),
				salesAccountId: product?.salesAccountId ?? null,
				inventoryAccountId: product?.inventoryAccountId ?? null,
				cogsAccountId: product?.cogsAccountId ?? null,
				productType: product?.type ?? null,
			}
		})

		return {
			grossAmount: round2(grossAmount).toFixed(2),
			discountAmount: round2(discountAmount).toFixed(2),
			vatableAmount: round2(vatableAmount).toFixed(2),
			vatExemptAmount: round2(vatExemptAmount).toFixed(2),
			zeroRatedAmount: round2(zeroRatedAmount).toFixed(2),
			outputVatAmount: round2(outputVatAmount).toFixed(2),
			netAmount: round2(netAmount).toFixed(2),
			lines,
		}
	}

	private async buildPostingAggregates(companyId: string, totals: ComputedTotals) {
		const [settlementAccount] = await this.db
			.select({ id: chartOfAccounts.id })
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.accountType, "asset"),
					eq(chartOfAccounts.isActive, true)
				)
			)
			.orderBy(chartOfAccounts.id)
			.limit(1)

		if (!settlementAccount) {
			throw new BadRequestException(
				"Posting blocked: no active settlement asset account configured."
			)
		}

		const aggregates = new Map<number, AccountAggregate>()
		const addDebit = (accountId: number, amount: number) => {
			const current = aggregates.get(accountId) ?? { accountId, debit: 0, credit: 0 }
			current.debit = round2(current.debit + amount)
			aggregates.set(accountId, current)
		}
		const addCredit = (accountId: number, amount: number) => {
			const current = aggregates.get(accountId) ?? { accountId, debit: 0, credit: 0 }
			current.credit = round2(current.credit + amount)
			aggregates.set(accountId, current)
		}

		addDebit(settlementAccount.id, toNumber(totals.netAmount))

		for (const line of totals.lines) {
			const revenue = toNumber(line.revenueAmount)
			const vat = toNumber(line.outputVatAmount)
			const cogs = toNumber(line.cogsAmount)
			const inventory = toNumber(line.inventoryReduction)
			if (line.salesAccountId && revenue > 0.009) addCredit(line.salesAccountId, revenue)
			if (line.taxConfigId && vat > 0.009) {
				const tax = await this.db
					.select({ outputVatAccountId: taxConfigurations.outputVatAccountId })
					.from(taxConfigurations)
					.where(eq(taxConfigurations.id, line.taxConfigId))
					.limit(1)
				const accountId = tax[0]?.outputVatAccountId
				if (!accountId) {
					throw new BadRequestException("Posting blocked: output VAT account mapping is missing.")
				}
				addCredit(accountId, vat)
			}
			if (line.cogsAccountId && cogs > 0.009) addDebit(line.cogsAccountId, cogs)
			if (line.inventoryAccountId && inventory > 0.009)
				addCredit(line.inventoryAccountId, inventory)
		}

		return Array.from(aggregates.values())
	}

	private async hydrateInvoices(rows: SalesInvoiceRow[]): Promise<SalesInvoiceOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = rows.map(row => row.id)
		const [lineRows, paymentRows] = await Promise.all([
			this.db
				.select()
				.from(salesInvoiceLines)
				.where(inArray(salesInvoiceLines.salesInvoiceId, invoiceIds))
				.orderBy(salesInvoiceLines.salesInvoiceId, salesInvoiceLines.lineNo),
			this.db
				.select()
				.from(salesPayments)
				.where(inArray(salesPayments.salesInvoiceId, invoiceIds))
				.orderBy(desc(salesPayments.receivedAt), desc(salesPayments.id)),
		])

		const lineMap = new Map<number, SalesInvoiceLineRow[]>()
		for (const line of lineRows) {
			const lines = lineMap.get(line.salesInvoiceId) ?? []
			lines.push(line)
			lineMap.set(line.salesInvoiceId, lines)
		}

		const paymentMap = new Map<number, SalesPaymentRow[]>()
		for (const payment of paymentRows) {
			const payments = paymentMap.get(payment.salesInvoiceId) ?? []
			payments.push(payment)
			paymentMap.set(payment.salesInvoiceId, payments)
		}

		return rows.map(row => {
			const payments = paymentMap.get(row.id) ?? []
			return {
				id: row.id,
				companyId: row.companyId,
				branchId: row.branchId,
				terminalId: row.terminalId,
				customerId: row.customerId,
				cashierId: row.cashierId,
				receiptNo: row.receiptNo,
				invoiceNo: row.invoiceNo,
				primaryDocumentNo: primaryDocumentNo(row.receiptNo, row.invoiceNo),
				documentLabel: "Sales Invoice",
				transactionNo: row.transactionNo,
				transactionDate: toDateOnly(row.transactionDate),
				dueDate: null,
				salesType: toNumber(row.balanceDue) > 0.009 ? "credit" : "cash",
				status: row.status,
				paymentStatus: derivePaymentStatus(row.amountPaid, row.netAmount),
				postingStatus: derivePostingStatus(row.status),
				notes: null,
				grossAmount: toNumericString(row.grossAmount),
				discountAmount: toNumericString(row.discountAmount),
				vatableAmount: toNumericString(row.vatableAmount),
				vatExemptAmount: toNumericString(row.vatExemptAmount),
				zeroRatedAmount: toNumericString(row.zeroRatedAmount),
				outputVatAmount: toNumericString(row.outputVatAmount),
				netAmount: toNumericString(row.netAmount),
				amountPaid: toNumericString(row.amountPaid),
				balanceDue: toNumericString(row.balanceDue),
				postedAt: row.postedAt ? toTimestamp(row.postedAt) : null,
				printedAt: row.printedAt ? toTimestamp(row.printedAt) : null,
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
				lineItems: (lineMap.get(row.id) ?? []).map(line => ({
					id: line.id,
					lineNo: line.lineNo,
					productServiceId: line.productServiceId,
					description: line.description,
					quantity: toNumericString(line.quantity),
					unitPrice: toNumericString(line.unitPrice),
					discountAmount: toNumericString(line.discountAmount),
					taxConfigId: line.taxConfigId,
					vatAmount: toNumericString(line.outputVatAmount),
					netAmount: toNumericString(line.netAmount),
					grossAmount: toNumericString(line.grossAmount),
				})),
				payments: payments.map(payment => ({
					id: payment.id,
					paymentMethod: payment.paymentMethod,
					amount: toNumericString(payment.amount),
					referenceNo: payment.referenceNo,
					receivedAt: toTimestamp(payment.receivedAt),
					receivedById: payment.receivedById,
				})),
			}
		})
	}

	private async getInvoiceRow(id: number) {
		const [invoice] = await this.db
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, id))
			.limit(1)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	private async getSetupChecklist(companyId: string) {
		const [record] = await this.db
			.select()
			.from(setupChecklist)
			.where(eq(setupChecklist.companyId, companyId))
			.limit(1)
		return record ?? null
	}

	private async getCompany(companyId: string) {
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new NotFoundException(`Company ${companyId} not found.`)
		return company
	}

	private mapReceiptTemplate(row: ReceiptTemplateRow | null, companyId: string) {
		const template = row ?? {
			id: null,
			companyId,
			...defaultReceiptTemplate,
			createdAt: null,
			updatedAt: null,
		}

		return {
			id: template.id,
			companyId: template.companyId,
			brandName: template.brandName,
			brandSubtitle: template.brandSubtitle,
			documentTitle: template.documentTitle,
			accentColor: template.accentColor,
			footerHtml: template.footerHtml,
			showVatBreakdown: template.showVatBreakdown,
			showDraftBadge: template.showDraftBadge,
			createdAt: template.createdAt ? toTimestamp(template.createdAt) : null,
			updatedAt: template.updatedAt ? toTimestamp(template.updatedAt) : null,
		}
	}

	private async getBranch(branchId: number) {
		const [branch] = await this.db.select().from(branches).where(eq(branches.id, branchId)).limit(1)
		if (!branch) throw new NotFoundException(`Branch ${branchId} not found.`)
		return branch
	}

	private async getTerminal(terminalId: number) {
		const [terminal] = await this.db
			.select()
			.from(posTerminals)
			.where(eq(posTerminals.id, terminalId))
			.limit(1)
		if (!terminal) throw new NotFoundException(`Terminal ${terminalId} not found.`)
		return terminal
	}

	private async getCustomer(customerId: number) {
		const [customer] = await this.db
			.select()
			.from(customers)
			.where(eq(customers.id, customerId))
			.limit(1)
		if (!customer) throw new NotFoundException(`Customer ${customerId} not found.`)
		return customer
	}

	private async generateJournalEntryNo(companyId: string) {
		const year = new Date().getFullYear()
		const prefix = `JE-${year}-`
		const rows = await this.db
			.select({ entryNo: journalEntries.entryNo })
			.from(journalEntries)
			.where(eq(journalEntries.companyId, companyId))

		const max = rows.reduce((currentMax, row) => {
			if (!row.entryNo.startsWith(prefix)) return currentMax
			const value = Number(row.entryNo.slice(prefix.length))
			return Number.isFinite(value) && value > currentMax ? value : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(6, "0")}`
	}
}
