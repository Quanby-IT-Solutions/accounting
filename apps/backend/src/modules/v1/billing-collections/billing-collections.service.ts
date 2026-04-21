import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray, isNotNull, lt } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { billingCollections, billingRecordLines, billingRecords } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type BillingRecordOutput = V1Outputs["billingRecords"]["list"][number]
type BillingCollectionOutput = V1Outputs["billingCollections"]["list"][number]
type BillingRecordStatus = BillingRecordOutput["status"]
type BillingRecordListInput = NonNullable<V1Inputs["billingRecords"]["list"]>
type BillingRecordCreateInput = V1Inputs["billingRecords"]["create"]
type BillingRecordUpdateInput = V1Inputs["billingRecords"]["update"]
type BillingRecordSetStatusInput = V1Inputs["billingRecords"]["setStatus"]
type BillingCollectionListInput = NonNullable<V1Inputs["billingCollections"]["list"]>
type BillingCollectionCreateInput = V1Inputs["billingCollections"]["create"]

type BillingRecordRow = typeof billingRecords.$inferSelect
type BillingRecordLineRow = typeof billingRecordLines.$inferSelect
type BillingCollectionRow = typeof billingCollections.$inferSelect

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

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoneyString(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function normalizeFundCode(value: string) {
	const normalized = value.trim().toUpperCase()
	if (!normalized) {
		throw new BadRequestException("Fund code is required.")
	}
	return normalized.replace(/\s+/g, " ")
}

function normalizeReferenceSegment(value: string) {
	return value
		.trim()
		.toUpperCase()
		.replace(/[^A-Z0-9]+/g, "-")
		.replace(/-{2,}/g, "-")
		.replace(/^-|-$/g, "")
}

function computeRecordTotal(lineItems: Array<{ amount: string }>) {
	return lineItems.reduce((sum, line) => sum + toNumber(line.amount), 0).toFixed(2)
}

function computeOutstandingBalance(totalAmount: string | number, amountCollected: string | number) {
	return Math.max(toNumber(totalAmount) - toNumber(amountCollected), 0).toFixed(2)
}

function computeDaysOverdue(dueDate: Date | null | undefined, outstandingBalance: string | number) {
	if (!dueDate || toNumber(outstandingBalance) <= 0.009) return 0

	const today = startOfDay(new Date())
	const due = startOfDay(dueDate)
	const diffMs = today.getTime() - due.getTime()
	if (diffMs <= 0) return 0
	return Math.floor(diffMs / 86_400_000)
}

function deriveBillingStatus(
	currentStatus: BillingRecordStatus,
	totalAmount: string | number,
	amountCollected: string | number,
	dueDate: Date | null | undefined
): BillingRecordStatus {
	const total = toNumber(totalAmount)
	const collected = Math.min(toNumber(amountCollected), total)
	const outstanding = total - collected
	const isPastDue =
		Boolean(dueDate) && startOfDay(dueDate as Date).getTime() < startOfDay(new Date()).getTime()

	if (outstanding <= 0.009) return "Paid"
	if (currentStatus === "Draft" && collected <= 0.009) return "Draft"
	if ((currentStatus === "Overdue" || isPastDue) && outstanding > 0.009) return "Overdue"
	if (collected > 0.009) return "Partially Paid"
	return "Sent"
}

@Injectable()
export class BillingCollectionsService {
	private readonly db = createDBClient()

	async listRecords(input: BillingRecordListInput): Promise<BillingRecordOutput[]> {
		await this.markDueRecordsAsOverdue()

		const conditions = [input.status ? eq(billingRecords.status, input.status) : undefined].filter(
			Boolean
		)

		const query = this.db.select().from(billingRecords)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(billingRecords.dueDate), desc(billingRecords.id))
				: await query.orderBy(desc(billingRecords.dueDate), desc(billingRecords.id))

		const records = await this.hydrateRecords(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return records

		return records.filter(record => {
			const haystack = [
				record.billNo,
				record.payeeName,
				record.fundCode,
				record.paymentReferenceNo ?? "",
				record.status,
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async getRecord(id: number): Promise<BillingRecordOutput> {
		await this.markDueRecordsAsOverdue()
		const row = await this.getRecordRow(id)
		const [record] = await this.hydrateRecords([row])
		if (!record) throw new NotFoundException(`Billing record #${id} not found.`)
		return record
	}

	async createRecord(input: BillingRecordCreateInput): Promise<BillingRecordOutput> {
		this.validateLineItems(input.lineItems)

		const fundCode = normalizeFundCode(input.fundCode)
		const fiscalYear = input.fiscalYear?.trim() || input.dueDate.slice(0, 4)
		const billNo = await this.generateBillNo(fiscalYear)
		const paymentReferenceNo = await this.generatePaymentReferenceNo(fundCode, fiscalYear)
		const totalAmount = computeRecordTotal(input.lineItems)
		const now = new Date()

		const created = await this.db.transaction(async tx => {
			const [record] = await tx
				.insert(billingRecords)
				.values({
					billNo,
					payeeName: input.payeeName.trim(),
					fundCode,
					totalAmount,
					amountCollected: "0.00",
					dueDate: toDateInput(input.dueDate),
					paymentReferenceNo,
					status: "Draft",
					fiscalYear,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!record) {
				throw new BadRequestException("Failed to create billing record.")
			}

			await tx.insert(billingRecordLines).values(
				input.lineItems.map((line, index) => ({
					billingRecordId: record.id,
					lineNo: index + 1,
					description: line.description.trim(),
					amount: toMoneyString(line.amount),
					createdAt: now,
					updatedAt: now,
				}))
			)

			return record
		})

		return this.getRecord(created.id)
	}

	async updateRecord(input: BillingRecordUpdateInput): Promise<BillingRecordOutput> {
		const existing = await this.getRecordRow(input.id)
		if (existing.status === "Paid") {
			throw new BadRequestException("Paid bills can no longer be edited.")
		}

		this.validateLineItems(input.lineItems)

		const fundCode = normalizeFundCode(input.fundCode)
		const fiscalYear = input.fiscalYear?.trim() || input.dueDate.slice(0, 4)
		const totalAmount = computeRecordTotal(input.lineItems)
		if (toNumber(totalAmount) + 0.009 < toNumber(existing.amountCollected)) {
			throw new BadRequestException(
				"Bill total cannot be reduced below the amount already collected."
			)
		}

		const dueDate = toDateInput(input.dueDate)
		const shouldRegeneratePaymentReference =
			toNumber(existing.amountCollected) <= 0.009 &&
			(existing.fundCode !== fundCode || (existing.fiscalYear ?? "") !== fiscalYear)
		const paymentReferenceNo = shouldRegeneratePaymentReference
			? await this.generatePaymentReferenceNo(fundCode, fiscalYear)
			: existing.paymentReferenceNo
		const nextStatus = deriveBillingStatus(
			existing.status as BillingRecordStatus,
			totalAmount,
			existing.amountCollected,
			dueDate
		)
		const now = new Date()

		await this.db.transaction(async tx => {
			const [updated] = await tx
				.update(billingRecords)
				.set({
					payeeName: input.payeeName.trim(),
					fundCode,
					totalAmount,
					dueDate,
					paymentReferenceNo,
					status: nextStatus,
					fiscalYear,
					updatedAt: now,
				})
				.where(eq(billingRecords.id, input.id))
				.returning()

			if (!updated) {
				throw new NotFoundException(`Billing record #${input.id} not found.`)
			}

			await tx.delete(billingRecordLines).where(eq(billingRecordLines.billingRecordId, input.id))
			await tx.insert(billingRecordLines).values(
				input.lineItems.map((line, index) => ({
					billingRecordId: input.id,
					lineNo: index + 1,
					description: line.description.trim(),
					amount: toMoneyString(line.amount),
					createdAt: now,
					updatedAt: now,
				}))
			)
		})

		return this.getRecord(input.id)
	}

	async setRecordStatus(input: BillingRecordSetStatusInput): Promise<BillingRecordOutput> {
		const existing = await this.getRecordRow(input.id)
		const currentStatus = existing.status as BillingRecordStatus
		const outstandingBalance = computeOutstandingBalance(
			existing.totalAmount,
			existing.amountCollected
		)

		if (currentStatus === "Paid") {
			throw new BadRequestException("Paid bills can no longer change status.")
		}

		switch (input.status) {
			case "Sent": {
				if (currentStatus !== "Draft") {
					throw new BadRequestException(`Cannot move bill from ${currentStatus} to Sent.`)
				}
				break
			}
			case "Overdue": {
				if (!["Sent", "Partially Paid"].includes(currentStatus)) {
					throw new BadRequestException(`Cannot move bill from ${currentStatus} to Overdue.`)
				}
				if (toNumber(outstandingBalance) <= 0.009) {
					throw new BadRequestException(
						"Only bills with an outstanding balance can be marked overdue."
					)
				}
				break
			}
		}

		const [updated] = await this.db
			.update(billingRecords)
			.set({
				status: input.status,
				updatedAt: new Date(),
			})
			.where(eq(billingRecords.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Billing record #${input.id} not found.`)
		}

		return this.getRecord(updated.id)
	}

	async listCollections(input: BillingCollectionListInput): Promise<BillingCollectionOutput[]> {
		await this.markDueRecordsAsOverdue()

		const conditions = [
			input.billingRecordId
				? eq(billingCollections.billingRecordId, input.billingRecordId)
				: undefined,
		].filter(Boolean)

		const query = this.db.select().from(billingCollections)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(billingCollections.collectionDate), desc(billingCollections.id))
				: await query.orderBy(desc(billingCollections.collectionDate), desc(billingCollections.id))

		if (rows.length === 0) return []

		const recordIds = Array.from(new Set(rows.map(row => row.billingRecordId)))
		const recordRows = await this.db
			.select()
			.from(billingRecords)
			.where(inArray(billingRecords.id, recordIds))

		const collections = this.hydrateCollections(rows, recordRows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return collections

		return collections.filter(collection => {
			const haystack = [
				collection.billNo,
				collection.payeeName,
				collection.fundCode,
				collection.paymentReferenceNo ?? "",
				collection.receiptNo ?? "",
				collection.paymentMethod ?? "",
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async createCollection(input: BillingCollectionCreateInput): Promise<BillingCollectionOutput> {
		const record = await this.getRecordRow(input.billingRecordId)
		if (record.status === "Draft") {
			throw new BadRequestException("Send the bill before recording a collection.")
		}
		if (record.status === "Paid") {
			throw new BadRequestException("This bill is already fully paid.")
		}

		const amountCollected = toNumber(input.amountCollected)
		if (amountCollected <= 0.009) {
			throw new BadRequestException("Collection amount must be greater than zero.")
		}

		const outstandingBalance = toNumber(
			computeOutstandingBalance(record.totalAmount, record.amountCollected)
		)
		if (amountCollected - outstandingBalance > 0.009) {
			throw new BadRequestException("Collection amount cannot exceed the outstanding balance.")
		}

		const fiscalYear = record.fiscalYear?.trim() || input.collectionDate.slice(0, 4)
		const receiptNo = input.receiptNo?.trim() || (await this.generateReceiptNo(fiscalYear))
		const nextAmountCollected = (toNumber(record.amountCollected) + amountCollected).toFixed(2)
		const nextStatus = deriveBillingStatus(
			record.status as BillingRecordStatus,
			record.totalAmount,
			nextAmountCollected,
			record.dueDate
		)
		const now = new Date()

		const createdCollection = await this.db.transaction(async tx => {
			const [collection] = await tx
				.insert(billingCollections)
				.values({
					billingRecordId: record.id,
					collectionDate: toDateInput(input.collectionDate),
					amountCollected: amountCollected.toFixed(2),
					paymentMethod: input.paymentMethod,
					receiptNo,
					recordedById: input.recordedById?.trim() || null,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!collection) {
				throw new BadRequestException("Failed to record billing collection.")
			}

			await tx
				.update(billingRecords)
				.set({
					amountCollected: nextAmountCollected,
					status: nextStatus,
					updatedAt: now,
				})
				.where(eq(billingRecords.id, record.id))

			return collection
		})

		return this.getCollection(createdCollection.id)
	}

	async markDueRecordsAsOverdue() {
		const today = startOfDay(new Date())
		const candidates = await this.db
			.select({
				id: billingRecords.id,
				totalAmount: billingRecords.totalAmount,
				amountCollected: billingRecords.amountCollected,
			})
			.from(billingRecords)
			.where(
				and(
					inArray(billingRecords.status, ["Sent", "Partially Paid"]),
					isNotNull(billingRecords.dueDate),
					lt(billingRecords.dueDate, today)
				)
			)

		const overdueIds = candidates
			.filter(
				candidate =>
					toNumber(computeOutstandingBalance(candidate.totalAmount, candidate.amountCollected)) >
					0.009
			)
			.map(candidate => candidate.id)

		if (overdueIds.length === 0) return 0

		await this.db
			.update(billingRecords)
			.set({ status: "Overdue", updatedAt: new Date() })
			.where(inArray(billingRecords.id, overdueIds))

		return overdueIds.length
	}

	private async getCollection(id: number) {
		const collectionRow = await this.getCollectionRow(id)
		const recordRow = await this.getRecordRow(collectionRow.billingRecordId)
		const [collection] = this.hydrateCollections([collectionRow], [recordRow])
		if (!collection) {
			throw new NotFoundException(`Billing collection #${id} not found.`)
		}
		return collection
	}

	private async hydrateRecords(rows: BillingRecordRow[]): Promise<BillingRecordOutput[]> {
		if (rows.length === 0) return []

		const recordIds = rows.map(row => row.id)
		const [lineRows, collectionRows] = await Promise.all([
			this.db
				.select()
				.from(billingRecordLines)
				.where(inArray(billingRecordLines.billingRecordId, recordIds))
				.orderBy(billingRecordLines.billingRecordId, billingRecordLines.lineNo),
			this.db
				.select()
				.from(billingCollections)
				.where(inArray(billingCollections.billingRecordId, recordIds))
				.orderBy(desc(billingCollections.collectionDate), desc(billingCollections.id)),
		])

		const linesByRecordId = new Map<number, BillingRecordLineRow[]>()
		for (const line of lineRows) {
			const lines = linesByRecordId.get(line.billingRecordId) ?? []
			lines.push(line)
			linesByRecordId.set(line.billingRecordId, lines)
		}

		const collectionsByRecordId = new Map<number, BillingCollectionRow[]>()
		for (const collection of collectionRows) {
			const collections = collectionsByRecordId.get(collection.billingRecordId) ?? []
			collections.push(collection)
			collectionsByRecordId.set(collection.billingRecordId, collections)
		}

		return rows.map(row => {
			const recordCollections = collectionsByRecordId.get(row.id) ?? []
			const outstandingBalance = computeOutstandingBalance(row.totalAmount, row.amountCollected)
			const lastCollectionDate = recordCollections[0]?.collectionDate ?? null

			return {
				id: row.id,
				billNo: row.billNo,
				payeeName: row.payeeName,
				fundCode: row.fundCode,
				totalAmount: toNumericString(row.totalAmount),
				amountCollected: toNumericString(row.amountCollected),
				outstandingBalance,
				dueDate: toDateOnly(row.dueDate),
				paymentReferenceNo: row.paymentReferenceNo ?? null,
				status: row.status as BillingRecordStatus,
				fiscalYear: row.fiscalYear ?? null,
				daysOverdue: computeDaysOverdue(row.dueDate, outstandingBalance),
				lastCollectionDate: toDateOnly(lastCollectionDate),
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
				lineItems: (linesByRecordId.get(row.id) ?? []).map(line => ({
					id: line.id,
					lineNo: line.lineNo,
					description: line.description,
					amount: toNumericString(line.amount),
				})),
				collections: recordCollections.map(collection => ({
					id: collection.id,
					collectionDate: toDateOnly(collection.collectionDate),
					amountCollected: toNumericString(collection.amountCollected),
					paymentMethod:
						(collection.paymentMethod as BillingRecordOutput["collections"][number]["paymentMethod"]) ??
						null,
					receiptNo: collection.receiptNo ?? null,
					recordedById: collection.recordedById ?? null,
					createdAt: toTimestamp(collection.createdAt),
					updatedAt: toTimestamp(collection.updatedAt),
				})),
			}
		})
	}

	private hydrateCollections(rows: BillingCollectionRow[], recordRows: BillingRecordRow[]) {
		const recordById = new Map(recordRows.map(record => [record.id, record]))

		return rows.map(row => {
			const record = recordById.get(row.billingRecordId)
			if (!record) {
				throw new NotFoundException(
					`Billing record #${row.billingRecordId} not found for collection #${row.id}.`
				)
			}

			return {
				id: row.id,
				billingRecordId: row.billingRecordId,
				billNo: record.billNo,
				payeeName: record.payeeName,
				fundCode: record.fundCode,
				paymentReferenceNo: record.paymentReferenceNo ?? null,
				billingStatus: record.status as BillingRecordStatus,
				collectionDate: toDateOnly(row.collectionDate),
				amountCollected: toNumericString(row.amountCollected),
				paymentMethod: (row.paymentMethod as BillingCollectionOutput["paymentMethod"]) ?? null,
				receiptNo: row.receiptNo ?? null,
				recordedById: row.recordedById ?? null,
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
			}
		})
	}

	private validateLineItems(lineItems: BillingRecordCreateInput["lineItems"]) {
		if (lineItems.length === 0) {
			throw new BadRequestException("At least one billing line item is required.")
		}

		const hasInvalidLine = lineItems.some(
			line => !line.description.trim() || toNumber(line.amount) <= 0.009
		)
		if (hasInvalidLine) {
			throw new BadRequestException(
				"Each billing line item requires a description and an amount greater than zero."
			)
		}
	}

	private async getRecordRow(id: number) {
		const [record] = await this.db
			.select()
			.from(billingRecords)
			.where(eq(billingRecords.id, id))
			.limit(1)

		if (!record) {
			throw new NotFoundException(`Billing record #${id} not found.`)
		}

		return record
	}

	private async getCollectionRow(id: number) {
		const [collection] = await this.db
			.select()
			.from(billingCollections)
			.where(eq(billingCollections.id, id))
			.limit(1)

		if (!collection) {
			throw new NotFoundException(`Billing collection #${id} not found.`)
		}

		return collection
	}

	private async generateBillNo(fiscalYear: string) {
		const normalizedFiscalYear = fiscalYear.trim() || String(new Date().getFullYear())
		const prefix = `BILL-${normalizedFiscalYear}-`
		const rows = await this.db
			.select({ billNo: billingRecords.billNo })
			.from(billingRecords)
			.where(eq(billingRecords.fiscalYear, normalizedFiscalYear))

		const max = rows.reduce((currentMax, row) => {
			if (!row.billNo.startsWith(prefix)) return currentMax
			const nextValue = Number(row.billNo.slice(prefix.length))
			return Number.isFinite(nextValue) && nextValue > currentMax ? nextValue : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}

	private async generatePaymentReferenceNo(fundCode: string, fiscalYear: string) {
		const normalizedFundCode = normalizeFundCode(fundCode)
		const normalizedFiscalYear = fiscalYear.trim() || String(new Date().getFullYear())
		const prefix = `PRN-${normalizeReferenceSegment(normalizedFundCode)}-${normalizedFiscalYear}-`
		const rows = await this.db
			.select({ paymentReferenceNo: billingRecords.paymentReferenceNo })
			.from(billingRecords)
			.where(
				and(
					eq(billingRecords.fiscalYear, normalizedFiscalYear),
					eq(billingRecords.fundCode, normalizedFundCode)
				)
			)

		const max = rows.reduce((currentMax, row) => {
			if (!row.paymentReferenceNo?.startsWith(prefix)) return currentMax
			const nextValue = Number(row.paymentReferenceNo.slice(prefix.length))
			return Number.isFinite(nextValue) && nextValue > currentMax ? nextValue : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}

	private async generateReceiptNo(fiscalYear: string) {
		const normalizedFiscalYear = fiscalYear.trim() || String(new Date().getFullYear())
		const prefix = `BC-OR-${normalizedFiscalYear}-`
		const rows = await this.db
			.select({ receiptNo: billingCollections.receiptNo })
			.from(billingCollections)

		const max = rows.reduce((currentMax, row) => {
			if (!row.receiptNo?.startsWith(prefix)) return currentMax
			const nextValue = Number(row.receiptNo.slice(prefix.length))
			return Number.isFinite(nextValue) && nextValue > currentMax ? nextValue : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}
}
