import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray, ne } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	lguFmsLineItems as financeFmsLineItems,
	lguFmsRecords as financeFmsRecords,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type FinanceFmsOutput = V1Outputs["financeFms"]["list"][number]
type FinanceFmsListInput = NonNullable<V1Inputs["financeFms"]["list"]>
type CreateFinanceFmsInput = V1Inputs["financeFms"]["create"]
type UpdateFinanceFmsInput = V1Inputs["financeFms"]["update"]
type FinanceFmsStatus = V1Inputs["financeFms"]["setStatus"]["status"]
type FinanceFmsRecordType = CreateFinanceFmsInput["recordType"]

const STATUS_TRANSITIONS: Record<FinanceFmsStatus, FinanceFmsStatus[]> = {
	Draft: ["For Review"],
	"For Review": ["Approved"],
	Approved: ["Released"],
	Released: ["Audited"],
	Audited: [],
}

@Injectable()
export class FinanceFmsPageService {
	private readonly db = createDBClient()

	async list(filters: FinanceFmsListInput): Promise<FinanceFmsOutput[]> {
		const conditions = [
			filters.recordType ? eq(financeFmsRecords.recordType, filters.recordType) : undefined,
			filters.status ? eq(financeFmsRecords.status, filters.status) : undefined,
			filters.fiscalYear ? eq(financeFmsRecords.fiscalYear, filters.fiscalYear) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(financeFmsRecords)
		const rows = conditions.length > 0
			? await query.where(and(...conditions)).orderBy(desc(financeFmsRecords.createdAt))
			: await query.orderBy(desc(financeFmsRecords.createdAt))

		const search = filters.search?.trim().toLowerCase()
		const filteredRows = search
			? rows.filter(row => {
					const haystack =
						`${row.referenceNo} ${row.title} ${row.departmentName} ${row.recordType} ${row.preparedBy}`.toLowerCase()
					return haystack.includes(search)
				})
			: rows

		return this.withLineItems(filteredRows)
	}

	async get(referenceNo: string): Promise<FinanceFmsOutput> {
		const [row] = await this.db
			.select()
			.from(financeFmsRecords)
			.where(eq(financeFmsRecords.referenceNo, referenceNo))
			.limit(1)

		if (!row) throw new NotFoundException("Financial management record not found")

		const [record] = await this.withLineItems([row])
		if (!record) throw new NotFoundException("Financial management record not found")
		return record
	}

	async create(input: CreateFinanceFmsInput): Promise<FinanceFmsOutput> {
		const lineItems = this.normalizeLineItems(input.lineItems)
		const totalAmount = this.sumAmounts(lineItems)
		const referenceNo = await this.generateReferenceNo(input.recordType, input.fiscalYear)
		const now = new Date()

		await this.db
			.insert(financeFmsRecords)
			.values({
				referenceNo,
				recordType: input.recordType,
				title: input.title.trim(),
				departmentName: input.department.trim(),
				fiscalYear: input.fiscalYear.trim(),
				preparedBy: input.preparedBy.trim(),
				preparedByDesignation: this.normalizeOptionalText(input.preparedByDesignation),
				reviewedBy: this.normalizeOptionalText(input.reviewedBy),
				reviewedByDesignation: this.normalizeOptionalText(input.reviewedByDesignation),
				approvedBy: this.normalizeOptionalText(input.approvedBy),
				approvedByDesignation: this.normalizeOptionalText(input.approvedByDesignation),
				status: "Draft",
				totalAmount,
				remarks: this.normalizeOptionalText(input.remarks),
				createdById: input.createdById ?? null,
				updatedById: input.createdById ?? null,
				createdAt: now,
				updatedAt: now,
			})

		const [created] = await this.db
			.select({ id: financeFmsRecords.id })
			.from(financeFmsRecords)
			.where(eq(financeFmsRecords.referenceNo, referenceNo))
			.limit(1)

		if (!created) throw new NotFoundException("Created financial management record could not be loaded")

		await this.insertLineItems(created.id, lineItems, now)

		return this.get(referenceNo)
	}

	async update(input: UpdateFinanceFmsInput): Promise<FinanceFmsOutput> {
		const existing = await this.getRecordRow(input.id)

		if (existing.status !== "Draft") {
			throw new BadRequestException("Only draft financial management records can be edited.")
		}

		const nextRecordType = input.recordType ?? existing.recordType
		const nextFiscalYear = input.fiscalYear?.trim() || existing.fiscalYear
		const shouldRegenerateReference =
			nextRecordType !== existing.recordType || nextFiscalYear !== existing.fiscalYear
		const nextReferenceNo = shouldRegenerateReference
			? await this.generateReferenceNo(nextRecordType, nextFiscalYear, existing.referenceNo)
			: existing.referenceNo

		const lineItems = input.lineItems ? this.normalizeLineItems(input.lineItems) : null
		const totalAmount = lineItems ? this.sumAmounts(lineItems) : existing.totalAmount
		const now = new Date()

		await this.db
			.update(financeFmsRecords)
			.set({
				referenceNo: nextReferenceNo,
				recordType: nextRecordType,
				title: input.title?.trim() || existing.title,
				departmentName: input.department?.trim() || existing.departmentName,
				fiscalYear: nextFiscalYear,
				preparedBy: input.preparedBy?.trim() || existing.preparedBy,
				preparedByDesignation:
					input.preparedByDesignation !== undefined
						? this.normalizeOptionalText(input.preparedByDesignation)
						: existing.preparedByDesignation,
				reviewedBy:
					input.reviewedBy !== undefined
						? this.normalizeOptionalText(input.reviewedBy)
						: existing.reviewedBy,
				reviewedByDesignation:
					input.reviewedByDesignation !== undefined
						? this.normalizeOptionalText(input.reviewedByDesignation)
						: existing.reviewedByDesignation,
				approvedBy:
					input.approvedBy !== undefined
						? this.normalizeOptionalText(input.approvedBy)
						: existing.approvedBy,
				approvedByDesignation:
					input.approvedByDesignation !== undefined
						? this.normalizeOptionalText(input.approvedByDesignation)
						: existing.approvedByDesignation,
				remarks:
					input.remarks !== undefined
						? this.normalizeOptionalText(input.remarks)
						: existing.remarks,
				totalAmount,
				updatedById: input.updatedById ?? existing.updatedById,
				updatedAt: now,
			})
			.where(eq(financeFmsRecords.id, existing.id))

		if (lineItems) {
			await this.db.delete(financeFmsLineItems).where(eq(financeFmsLineItems.recordId, existing.id))
			await this.insertLineItems(existing.id, lineItems, now)
		}

		return this.get(nextReferenceNo)
	}

	async setStatus(referenceNo: string, status: FinanceFmsStatus, updatedById?: string): Promise<FinanceFmsOutput> {
		const existing = await this.getRecordRow(referenceNo)

		if (existing.status === status) {
			return this.get(referenceNo)
		}

		if (!STATUS_TRANSITIONS[existing.status].includes(status)) {
			throw new BadRequestException(
				`Invalid status transition from ${existing.status} to ${status}.`
			)
		}

		const now = new Date()

		await this.db
			.update(financeFmsRecords)
			.set({
				status,
				submittedAt: status === "For Review" ? now : existing.submittedAt,
				approvedAt: status === "Approved" ? now : existing.approvedAt,
				releasedAt: status === "Released" ? now : existing.releasedAt,
				auditedAt: status === "Audited" ? now : existing.auditedAt,
				updatedById: updatedById ?? existing.updatedById,
				updatedAt: now,
			})
			.where(eq(financeFmsRecords.id, existing.id))

		return this.get(referenceNo)
	}

	async remove(referenceNo: string) {
		const existing = await this.getRecordRow(referenceNo)

		if (existing.status !== "Draft") {
			throw new BadRequestException("Only draft financial management records can be deleted.")
		}

		await this.db.delete(financeFmsRecords).where(eq(financeFmsRecords.id, existing.id))
		return { ok: true, id: referenceNo }
	}

	private async getRecordRow(referenceNo: string) {
		const [row] = await this.db
			.select()
			.from(financeFmsRecords)
			.where(eq(financeFmsRecords.referenceNo, referenceNo))
			.limit(1)

		if (!row) throw new NotFoundException("Financial management record not found")
		return row
	}

	private async withLineItems(rows: Array<typeof financeFmsRecords.$inferSelect>): Promise<FinanceFmsOutput[]> {
		if (rows.length === 0) return []

		const recordIds = rows.map(row => row.id)
		const lineItems = await this.db
			.select()
			.from(financeFmsLineItems)
			.where(inArray(financeFmsLineItems.recordId, recordIds))
			.orderBy(financeFmsLineItems.recordId, financeFmsLineItems.lineNo)

		const lineItemsByRecord = new Map<number, typeof lineItems>()
		for (const item of lineItems) {
			const existing = lineItemsByRecord.get(item.recordId) ?? []
			existing.push(item)
			lineItemsByRecord.set(item.recordId, existing)
		}

		return rows.map(row => ({
			id: row.referenceNo,
			referenceNo: row.referenceNo,
			recordType: row.recordType,
			title: row.title,
			department: row.departmentName,
			fiscalYear: row.fiscalYear,
			preparedBy: row.preparedBy,
			preparedByDesignation: row.preparedByDesignation ?? "",
			reviewedBy: row.reviewedBy ?? "",
			reviewedByDesignation: row.reviewedByDesignation ?? "",
			approvedBy: row.approvedBy ?? "",
			approvedByDesignation: row.approvedByDesignation ?? "",
			status: row.status,
			lineItems: (lineItemsByRecord.get(row.id) ?? []).map(item => ({
				id: String(item.id),
				lineNo: item.lineNo,
				accountCode: item.accountCode ?? "",
				particulars: item.particulars,
				amount: item.amount,
				quarter: item.quarter,
				fundSource: item.fundSource,
				remarks: item.remarks ?? "",
			})),
			remarks: row.remarks ?? "",
			totalAmount: row.totalAmount,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}))
	}

	private normalizeLineItems(
		items: Array<{
			accountCode?: string
			particulars: string
			amount: string
			quarter: V1Inputs["financeFms"]["create"]["lineItems"][number]["quarter"]
			fundSource: string
			remarks?: string
		}>
	) {
		return items.map(item => ({
			accountCode: this.normalizeOptionalText(item.accountCode),
			particulars: item.particulars.trim(),
			amount: this.normalizeAmount(item.amount),
			quarter: item.quarter,
			fundSource: item.fundSource.trim(),
			remarks: this.normalizeOptionalText(item.remarks),
		}))
	}

	private normalizeAmount(value: string) {
		const parsed = Number(value)
		if (!Number.isFinite(parsed) || parsed < 0) {
			throw new BadRequestException("Amounts must be valid non-negative numbers.")
		}
		return parsed.toFixed(2)
	}

	private sumAmounts(items: Array<{ amount: string }>) {
		return items.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2)
	}

	private normalizeOptionalText(value: string | null | undefined) {
		const trimmed = value?.trim()
		return trimmed ? trimmed : null
	}

	private async insertLineItems(
		recordId: number,
		items: Array<{
			accountCode: string | null
			particulars: string
			amount: string
			quarter: V1Inputs["financeFms"]["create"]["lineItems"][number]["quarter"]
			fundSource: string
			remarks: string | null
		}>,
		now: Date,
	) {
		if (items.length === 0) return

		await this.db.insert(financeFmsLineItems).values(
			items.map((item, index) => ({
				recordId,
				lineNo: index + 1,
				accountCode: item.accountCode,
				particulars: item.particulars,
				amount: item.amount,
				quarter: item.quarter,
				fundSource: item.fundSource,
				remarks: item.remarks,
				createdAt: now,
				updatedAt: now,
			}))
		)
	}

	private async generateReferenceNo(
		recordType: FinanceFmsRecordType,
		fiscalYear: string,
		excludeReferenceNo?: string,
	) {
		const conditions = [
			eq(financeFmsRecords.recordType, recordType),
			eq(financeFmsRecords.fiscalYear, fiscalYear),
			excludeReferenceNo ? ne(financeFmsRecords.referenceNo, excludeReferenceNo) : undefined,
		].filter(Boolean)

		const existing = await this.db
			.select({ referenceNo: financeFmsRecords.referenceNo })
			.from(financeFmsRecords)
			.where(and(...conditions))

		const currentMax = existing.reduce((max, row) => {
			const suffix = Number(row.referenceNo.split("-").pop() ?? "0")
			return Number.isFinite(suffix) && suffix > max ? suffix : max
		}, 0)

		return `${this.buildPrefix(recordType)}-${fiscalYear}-${String(currentMax + 1).padStart(4, "0")}`
	}

	private buildPrefix(recordType: FinanceFmsRecordType) {
		return recordType
			.split(" ")
			.map(word => word[0])
			.join("")
			.toUpperCase()
	}
}
