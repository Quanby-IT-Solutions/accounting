import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	apInvoiceLines,
	apInvoices,
	apPayments,
	financeChartAccounts,
	suppliers,
	supplyPurchaseOrderLines,
	supplyPurchaseOrders,
	taxTypes,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ApInvoiceOutput = V1Outputs["apInvoices"]["list"][number]
type ApInvoiceStatus = ApInvoiceOutput["status"]
type ApInvoiceListInput = NonNullable<V1Inputs["apInvoices"]["list"]>
type ApInvoiceCreateInput = V1Inputs["apInvoices"]["create"]
type ApInvoiceUpdateInput = V1Inputs["apInvoices"]["update"]
type ApInvoiceSetStatusInput = V1Inputs["apInvoices"]["setStatus"]
type ApInvoiceRecordPaymentInput = V1Inputs["apInvoices"]["recordPayment"]

type ApInvoiceRow = typeof apInvoices.$inferSelect
type ApInvoiceLineRow = typeof apInvoiceLines.$inferSelect
type ApPaymentRow = typeof apPayments.$inferSelect
type SupplyPurchaseOrderRow = typeof supplyPurchaseOrders.$inferSelect
type SupplyPurchaseOrderLineRow = typeof supplyPurchaseOrderLines.$inferSelect

type ComparableLine = {
	description: string
	quantity: number
	unitPrice: number
	lineTotal: number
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

function normalizeDescription(value: string) {
	return value.trim().toLowerCase().replace(/\s+/g, " ")
}

function normalizeAccountCode(value?: string | null) {
	const next = value?.trim()
	return next ? next : null
}

function buildComparableLines(
	lines: Array<{
		description: string
		quantity: string | number | null
		unitPrice: string | number | null
		lineTotal: string | number | null
	}>
) {
	return lines
		.map(line => ({
			description: normalizeDescription(line.description),
			quantity: toNumber(line.quantity),
			unitPrice: toNumber(line.unitPrice),
			lineTotal: toNumber(line.lineTotal),
		}))
		.sort((left, right) => left.description.localeCompare(right.description))
}

@Injectable()
export class AccountsPayableService {
	private readonly db = createDBClient()

	async list(input: ApInvoiceListInput): Promise<ApInvoiceOutput[]> {
		const conditions = [
			input.status ? eq(apInvoices.status, input.status) : undefined,
			input.supplierId ? eq(apInvoices.supplierId, input.supplierId) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(apInvoices)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(apInvoices.invoiceDate), desc(apInvoices.id))
				: await query.orderBy(desc(apInvoices.invoiceDate), desc(apInvoices.id))

		const invoices = await this.hydrateInvoices(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return invoices

		return invoices.filter(invoice => {
			const haystack = [
				invoice.invoiceNo,
				invoice.supplierName,
				invoice.poReference ?? "",
				invoice.status,
				invoice.discrepancyNotes ?? "",
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async get(id: number): Promise<ApInvoiceOutput> {
		const row = await this.getInvoiceRow(id)
		const [invoice] = await this.hydrateInvoices([row])
		if (!invoice) throw new NotFoundException(`AP invoice #${id} not found.`)
		return invoice
	}

	async create(input: ApInvoiceCreateInput): Promise<ApInvoiceOutput> {
		await this.getSupplierRow(input.supplierId)
		await this.ensurePurchaseOrderReference(input.poReference, input.supplierId)
		await this.validateLineMetadata(input.lineItems)

		const fiscalYear = input.fiscalYear?.trim() || input.invoiceDate.slice(0, 4)
		const invoiceNo = await this.generateInvoiceNo(fiscalYear)
		const totalAmount = computeInvoiceTotal(input.lineItems)
		const now = new Date()

		const created = await this.db.transaction(async tx => {
			const [invoice] = await tx
				.insert(apInvoices)
				.values({
					invoiceNo,
					supplierId: input.supplierId,
					poReference: input.poReference.trim(),
					invoiceDate: toDateInput(input.invoiceDate),
					dueDate: toDateInput(input.dueDate),
					totalAmount,
					status: "Pending",
					fiscalYear,
					discrepancyNotes: null,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!invoice) {
				throw new BadRequestException("Failed to create AP invoice.")
			}

			await tx.insert(apInvoiceLines).values(
				input.lineItems.map((line, index) => ({
					invoiceId: invoice.id,
					lineNo: index + 1,
					description: line.description.trim(),
					accountCode: normalizeAccountCode(line.accountCode),
					taxTypeId: line.taxTypeId ?? null,
					quantity: toNumber(line.quantity).toFixed(2),
					unitPrice: toNumber(line.unitPrice).toFixed(2),
					lineTotal: computeLineTotal(line.quantity, line.unitPrice),
					remarks: line.remarks?.trim() || null,
					createdAt: now,
					updatedAt: now,
				}))
			)

			return invoice
		})

		return this.get(created.id)
	}

	async update(input: ApInvoiceUpdateInput): Promise<ApInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		if (existing.status === "Paid") {
			throw new BadRequestException("Paid invoices can no longer be edited.")
		}

		await this.getSupplierRow(input.supplierId)
		await this.ensurePurchaseOrderReference(input.poReference, input.supplierId)
		await this.validateLineMetadata(input.lineItems)

		const totalAmount = computeInvoiceTotal(input.lineItems)
		const fiscalYear = input.fiscalYear?.trim() || input.invoiceDate.slice(0, 4)
		const now = new Date()

		await this.db.transaction(async tx => {
			const [updated] = await tx
				.update(apInvoices)
				.set({
					supplierId: input.supplierId,
					poReference: input.poReference.trim(),
					invoiceDate: toDateInput(input.invoiceDate),
					dueDate: toDateInput(input.dueDate),
					totalAmount,
					fiscalYear,
					updatedAt: now,
				})
				.where(eq(apInvoices.id, input.id))
				.returning()

			if (!updated) {
				throw new NotFoundException(`AP invoice #${input.id} not found.`)
			}

			await tx.delete(apInvoiceLines).where(eq(apInvoiceLines.invoiceId, input.id))
			await tx.insert(apInvoiceLines).values(
				input.lineItems.map((line, index) => ({
					invoiceId: input.id,
					lineNo: index + 1,
					description: line.description.trim(),
					accountCode: normalizeAccountCode(line.accountCode),
					taxTypeId: line.taxTypeId ?? null,
					quantity: toNumber(line.quantity).toFixed(2),
					unitPrice: toNumber(line.unitPrice).toFixed(2),
					lineTotal: computeLineTotal(line.quantity, line.unitPrice),
					remarks: line.remarks?.trim() || null,
					createdAt: now,
					updatedAt: now,
				}))
			)
		})

		return this.get(input.id)
	}

	async setStatus(input: ApInvoiceSetStatusInput): Promise<ApInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		const currentStatus = existing.status as ApInvoiceStatus

		if (input.status === "Paid") {
			throw new BadRequestException("Use recordPayment to mark an invoice as paid.")
		}

		if (input.status === currentStatus && input.status !== "Disputed") {
			return this.get(existing.id)
		}

		if (currentStatus === "Paid") {
			throw new BadRequestException("Paid invoices can no longer change status.")
		}

		switch (input.status) {
			case "Matched": {
				this.ensureTransition(currentStatus, ["Pending", "Disputed"], input.status)
				await this.ensurePurchaseOrderMatch(existing)
				break
			}
			case "For Payment": {
				this.ensureTransition(currentStatus, ["Matched"], input.status)
				break
			}
			case "Disputed": {
				if (!input.discrepancyNotes?.trim()) {
					throw new BadRequestException(
						"Discrepancy notes are required when marking an invoice disputed."
					)
				}
				break
			}
			case "Pending": {
				this.ensureTransition(currentStatus, ["Disputed"], input.status)
				break
			}
		}

		const [updated] = await this.db
			.update(apInvoices)
			.set({
				status: input.status,
				discrepancyNotes:
					input.status === "Disputed"
						? input.discrepancyNotes?.trim() || null
						: input.status === "Matched"
							? null
							: existing.discrepancyNotes,
				updatedAt: new Date(),
			})
			.where(eq(apInvoices.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`AP invoice #${input.id} not found.`)
		}

		return this.get(updated.id)
	}

	async recordPayment(input: ApInvoiceRecordPaymentInput): Promise<ApInvoiceOutput> {
		const existing = await this.getInvoiceRow(input.id)
		if (existing.status !== "For Payment") {
			throw new BadRequestException("Only invoices marked For Payment can be recorded as paid.")
		}

		const now = new Date()
		await this.db.transaction(async tx => {
			await tx.insert(apPayments).values({
				paymentDate: toDateInput(input.paymentDate),
				invoiceId: existing.id,
				amountPaid: toNumericString(existing.totalAmount),
				paymentMethod: input.paymentMethod,
				bankReference: input.bankReference?.trim() || null,
				recordedById: input.recordedById?.trim() || null,
				createdAt: now,
				updatedAt: now,
			})

			await tx
				.update(apInvoices)
				.set({ status: "Paid", updatedAt: now })
				.where(eq(apInvoices.id, existing.id))
		})

		return this.get(existing.id)
	}

	async delete(id: number) {
		await this.getInvoiceRow(id)
		await this.db.delete(apInvoices).where(eq(apInvoices.id, id))
		return { ok: true, id }
	}

	private async hydrateInvoices(rows: ApInvoiceRow[]): Promise<ApInvoiceOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = rows.map(row => row.id)
		const supplierIds = Array.from(
			new Set(rows.flatMap(row => (row.supplierId ? [row.supplierId] : [])))
		)

		const [lineRows, paymentRows, supplierRows] = await Promise.all([
			this.db
				.select()
				.from(apInvoiceLines)
				.where(inArray(apInvoiceLines.invoiceId, invoiceIds))
				.orderBy(apInvoiceLines.invoiceId, apInvoiceLines.lineNo),
			this.db
				.select()
				.from(apPayments)
				.where(inArray(apPayments.invoiceId, invoiceIds))
				.orderBy(desc(apPayments.paymentDate), desc(apPayments.id)),
			supplierIds.length > 0
				? this.db.select().from(suppliers).where(inArray(suppliers.id, supplierIds))
				: Promise.resolve([]),
		])

		const linesByInvoiceId = new Map<number, ApInvoiceLineRow[]>()
		for (const line of lineRows) {
			const lines = linesByInvoiceId.get(line.invoiceId) ?? []
			lines.push(line)
			linesByInvoiceId.set(line.invoiceId, lines)
		}

		const paymentsByInvoiceId = new Map<number, ApPaymentRow[]>()
		for (const payment of paymentRows) {
			const payments = paymentsByInvoiceId.get(payment.invoiceId) ?? []
			payments.push(payment)
			paymentsByInvoiceId.set(payment.invoiceId, payments)
		}

		const supplierById = new Map(supplierRows.map(row => [row.id, row.name] as const))

		return rows.map(row => ({
			id: row.id,
			invoiceNo: row.invoiceNo,
			supplierId: row.supplierId ?? null,
			supplierName: row.supplierId ? (supplierById.get(row.supplierId) ?? "") : "",
			poReference: row.poReference ?? null,
			invoiceDate: toDateOnly(row.invoiceDate),
			dueDate: toDateOnly(row.dueDate),
			totalAmount: toNumericString(row.totalAmount),
			status: row.status as ApInvoiceOutput["status"],
			fiscalYear: row.fiscalYear ?? null,
			discrepancyNotes: row.discrepancyNotes ?? null,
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
				remarks: line.remarks ?? null,
			})),
			payments: (paymentsByInvoiceId.get(row.id) ?? []).map(payment => ({
				id: payment.id,
				paymentDate: toDateOnly(payment.paymentDate),
				amountPaid: toNumericString(payment.amountPaid),
				paymentMethod:
					payment.paymentMethod as ApInvoiceOutput["payments"][number]["paymentMethod"],
				bankReference: payment.bankReference ?? null,
				recordedById: payment.recordedById ?? null,
				createdAt: toTimestamp(payment.createdAt),
				updatedAt: toTimestamp(payment.updatedAt),
			})),
		}))
	}

	private async ensurePurchaseOrderReference(poReference: string, supplierId: number) {
		const poNo = poReference.trim()
		if (!poNo) {
			throw new BadRequestException("Purchase order reference is required.")
		}

		const [purchaseOrder] = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, poNo))
			.limit(1)

		if (!purchaseOrder) {
			throw new NotFoundException(`Supply purchase order ${poNo} not found.`)
		}

		if (purchaseOrder.supplierId && purchaseOrder.supplierId !== supplierId) {
			throw new BadRequestException(
				`Invoice supplier does not match purchase order ${purchaseOrder.poNo}.`
			)
		}

		return purchaseOrder
	}

	private async validateLineMetadata(lineItems: ApInvoiceCreateInput["lineItems"]) {
		const accountCodes = Array.from(
			new Set(
				lineItems.flatMap(line => {
					const accountCode = normalizeAccountCode(line.accountCode)
					if (line.taxTypeId && !accountCode) {
						throw new BadRequestException(
							"Account code is required when assigning a tax type to an AP invoice line."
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
					`Unknown AP invoice line account code(s): ${missingAccountCodes.join(", ")}.`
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
					`Unknown AP invoice line tax type id(s): ${missingTaxTypeIds.join(", ")}.`
				)
			}
		}
	}

	private async ensurePurchaseOrderMatch(invoice: ApInvoiceRow) {
		if (!invoice.poReference?.trim()) {
			throw new BadRequestException("Link a purchase order before matching this invoice.")
		}

		const [purchaseOrder] = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, invoice.poReference.trim()))
			.limit(1)

		if (!purchaseOrder) {
			throw new NotFoundException(`Supply purchase order ${invoice.poReference} not found.`)
		}

		const [invoiceLineRows, purchaseOrderLineRows] = await Promise.all([
			this.db
				.select()
				.from(apInvoiceLines)
				.where(eq(apInvoiceLines.invoiceId, invoice.id))
				.orderBy(apInvoiceLines.lineNo),
			this.db
				.select()
				.from(supplyPurchaseOrderLines)
				.where(eq(supplyPurchaseOrderLines.poId, purchaseOrder.id))
				.orderBy(supplyPurchaseOrderLines.lineNo),
		])

		const discrepancies = this.compareInvoiceAgainstPurchaseOrder(
			invoiceLineRows,
			purchaseOrderLineRows,
			toNumericString(invoice.totalAmount),
			toNumericString(purchaseOrder.totalAmount)
		)

		if (
			invoice.supplierId &&
			purchaseOrder.supplierId &&
			invoice.supplierId !== purchaseOrder.supplierId
		) {
			discrepancies.unshift("Supplier mismatch between invoice and purchase order.")
		}

		if (discrepancies.length > 0) {
			throw new BadRequestException(
				`Invoice ${invoice.invoiceNo} does not match ${purchaseOrder.poNo}: ${discrepancies.join(" ")}`
			)
		}
	}

	private compareInvoiceAgainstPurchaseOrder(
		invoiceLineRows: ApInvoiceLineRow[],
		purchaseOrderLineRows: SupplyPurchaseOrderLineRow[],
		invoiceTotal: string,
		purchaseOrderTotal: string
	) {
		const invoiceLines = buildComparableLines(
			invoiceLineRows.map(line => ({
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				lineTotal: line.lineTotal,
			}))
		)
		const purchaseOrderLines = buildComparableLines(
			purchaseOrderLineRows.map(line => ({
				description: line.itemDescription,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				lineTotal: line.lineTotal,
			}))
		)

		const discrepancies: string[] = []
		if (invoiceLines.length !== purchaseOrderLines.length) {
			discrepancies.push(
				`Expected ${purchaseOrderLines.length} line item(s) but found ${invoiceLines.length}.`
			)
		}

		const comparableLength = Math.min(invoiceLines.length, purchaseOrderLines.length)
		for (let index = 0; index < comparableLength; index += 1) {
			const invoiceLine = invoiceLines[index]
			const purchaseOrderLine = purchaseOrderLines[index]
			if (!invoiceLine || !purchaseOrderLine) continue

			if (invoiceLine.description !== purchaseOrderLine.description) {
				discrepancies.push(`Line ${index + 1} description differs from the linked purchase order.`)
			}
			if (Math.abs(invoiceLine.quantity - purchaseOrderLine.quantity) > 0.0001) {
				discrepancies.push(`Line ${index + 1} quantity differs from the linked purchase order.`)
			}
			if (Math.abs(invoiceLine.unitPrice - purchaseOrderLine.unitPrice) > 0.009) {
				discrepancies.push(`Line ${index + 1} unit price differs from the linked purchase order.`)
			}
			if (Math.abs(invoiceLine.lineTotal - purchaseOrderLine.lineTotal) > 0.009) {
				discrepancies.push(`Line ${index + 1} total differs from the linked purchase order.`)
			}
		}

		if (Math.abs(toNumber(invoiceTotal) - toNumber(purchaseOrderTotal)) > 0.009) {
			discrepancies.push("Invoice total does not equal the linked purchase order total.")
		}

		return discrepancies
	}

	private async getSupplierRow(id: number) {
		const [supplier] = await this.db
			.select({ id: suppliers.id })
			.from(suppliers)
			.where(eq(suppliers.id, id))
			.limit(1)

		if (!supplier) {
			throw new NotFoundException(`Supplier #${id} not found.`)
		}

		return supplier
	}

	private async getInvoiceRow(id: number) {
		const [invoice] = await this.db.select().from(apInvoices).where(eq(apInvoices.id, id)).limit(1)

		if (!invoice) {
			throw new NotFoundException(`AP invoice #${id} not found.`)
		}

		return invoice
	}

	private async generateInvoiceNo(fiscalYear: string) {
		const normalizedFiscalYear = fiscalYear.trim() || String(new Date().getFullYear())
		const prefix = `APINV-${normalizedFiscalYear}-`
		const rows = await this.db
			.select({ invoiceNo: apInvoices.invoiceNo })
			.from(apInvoices)
			.where(eq(apInvoices.fiscalYear, normalizedFiscalYear))

		const max = rows.reduce((currentMax, row) => {
			if (!row.invoiceNo.startsWith(prefix)) return currentMax
			const nextValue = Number(row.invoiceNo.slice(prefix.length))
			return Number.isFinite(nextValue) && nextValue > currentMax ? nextValue : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}

	private ensureTransition(
		currentStatus: ApInvoiceOutput["status"],
		allowedStatuses: ApInvoiceOutput["status"][],
		nextStatus: ApInvoiceOutput["status"]
	) {
		if (!allowedStatuses.includes(currentStatus)) {
			throw new BadRequestException(`Cannot move invoice from ${currentStatus} to ${nextStatus}.`)
		}
	}
}
