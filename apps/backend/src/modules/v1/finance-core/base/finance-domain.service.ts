import { BadRequestException, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray, ne } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type FinanceOutput = V1Outputs["budgetProposals"]["list"][number]
type FinanceListInput = NonNullable<V1Inputs["budgetProposals"]["list"]>
type FinanceCreateInput = V1Inputs["budgetProposals"]["create"]
type FinanceUpdateInput = V1Inputs["budgetProposals"]["update"]
type FinanceStatus = V1Inputs["budgetProposals"]["setStatus"]["status"]

type FinanceExtraFieldKey =
	| "sourceProposalRef"
	| "sourceAllocationRef"
	| "linkedPrNo"
	| "collectionSource"
	| "accountableOffice"
	| "linkedFundReleaseRef"
	| "linkedPoNo"
	| "observationType"
	| "linkedExpenditureRef"
	| "resolutionStatus"

type RecordTableSelect = {
	id: number
	referenceNo: string
	title: string
	departmentId: string | null
	departmentName: string
	fiscalYear: string
	preparedBy: string
	preparedByDesignation: string | null
	reviewedBy: string | null
	reviewedByDesignation: string | null
	approvedBy: string | null
	approvedByDesignation: string | null
	sourceDocumentType: string | null
	sourceDocumentNo: string | null
	status: FinanceStatus
	totalAmount: string
	remarks: string | null
	submittedAt: Date | null
	approvedAt: Date | null
	releasedAt: Date | null
	auditedAt: Date | null
	createdById: string | null
	updatedById: string | null
	createdAt: Date
	updatedAt: Date
} & Partial<Record<FinanceExtraFieldKey, string | null>>

type RecordTable = {
	id: unknown
	referenceNo: unknown
	title: unknown
	departmentId: unknown
	departmentName: unknown
	fiscalYear: unknown
	preparedBy: unknown
	preparedByDesignation: unknown
	reviewedBy: unknown
	reviewedByDesignation: unknown
	approvedBy: unknown
	approvedByDesignation: unknown
	sourceDocumentType: unknown
	sourceDocumentNo: unknown
	status: unknown
	totalAmount: unknown
	remarks: unknown
	submittedAt: unknown
	approvedAt: unknown
	releasedAt: unknown
	auditedAt: unknown
	createdById: unknown
	updatedById: unknown
	createdAt: unknown
	updatedAt: unknown
	$inferSelect: RecordTableSelect
} & Partial<Record<FinanceExtraFieldKey, unknown>>

type LineItemTable = {
	id: unknown
	recordId: unknown
	lineNo: unknown
	accountCode: unknown
	particulars: unknown
	amount: unknown
	quarter: unknown
	fundSource: unknown
	remarks: unknown
	createdAt: unknown
	updatedAt: unknown
	$inferSelect: {
		id: number
		recordId: number
		lineNo: number
		accountCode: string | null
		particulars: string
		amount: string
		quarter: V1Inputs["budgetProposals"]["create"]["lineItems"][number]["quarter"]
		fundSource: string
		remarks: string | null
		createdAt: Date
		updatedAt: Date
	}
}

type FinanceDomainTables = {
	records: RecordTable
	lineItems: LineItemTable
	label: string
	prefix: string
	extraFieldKeys?: readonly FinanceExtraFieldKey[]
}

const STATUS_TRANSITIONS: Record<FinanceStatus, FinanceStatus[]> = {
	"Draft": ["For Review"],
	"For Review": ["Draft", "Approved"],
	"Approved": ["Draft", "Released"],
	"Released": ["Audited"],
	"Audited": [],
}

export class FinanceDomainService {
	protected readonly db = createDBClient()

	constructor(protected readonly tables: FinanceDomainTables) {}

	async list(filters: FinanceListInput): Promise<FinanceOutput[]> {
		const conditions = [
			filters.status ? eq(this.tables.records.status as never, filters.status) : undefined,
			filters.fiscalYear
				? eq(this.tables.records.fiscalYear as never, filters.fiscalYear)
				: undefined,
		].filter(Boolean)

		const query = this.db.select().from(this.tables.records as never)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(this.tables.records.createdAt as never))
				: await query.orderBy(desc(this.tables.records.createdAt as never))

		const search = filters.search?.trim().toLowerCase()
		const filteredRows = search
			? (rows as Array<RecordTable["$inferSelect"]>).filter(row => {
					const haystack = [
						row.referenceNo,
						row.title,
						row.departmentName,
						row.preparedBy,
						row.sourceDocumentNo ?? "",
						this.buildExtraSearchValue(row),
					]
						.join(" ")
						.toLowerCase()
					return haystack.includes(search)
				})
			: (rows as Array<RecordTable["$inferSelect"]>)

		return this.withLineItems(filteredRows)
	}

	async get(referenceNo: string): Promise<FinanceOutput> {
		const [row] = await this.db
			.select()
			.from(this.tables.records as never)
			.where(eq(this.tables.records.referenceNo as never, referenceNo))
			.limit(1)

		if (!row) throw new NotFoundException(`${this.tables.label} not found`)

		const [record] = await this.withLineItems([row as RecordTable["$inferSelect"]])
		if (!record) throw new NotFoundException(`${this.tables.label} not found`)
		return record
	}

	async create(input: FinanceCreateInput): Promise<FinanceOutput> {
		const lineItems = this.normalizeLineItems(input.lineItems)
		const totalAmount = this.sumAmounts(lineItems)
		const referenceNo = await this.generateReferenceNo(input.fiscalYear)
		const now = new Date()

		await this.db.insert(this.tables.records as any).values({
			referenceNo,
			title: input.title.trim(),
			departmentId: input.departmentId ?? null,
			departmentName: input.department.trim(),
			fiscalYear: input.fiscalYear.trim(),
			preparedBy: input.preparedBy.trim(),
			preparedByDesignation: this.normalizeOptionalText(input.preparedByDesignation),
			reviewedBy: this.normalizeOptionalText(input.reviewedBy),
			reviewedByDesignation: this.normalizeOptionalText(input.reviewedByDesignation),
			approvedBy: this.normalizeOptionalText(input.approvedBy),
			approvedByDesignation: this.normalizeOptionalText(input.approvedByDesignation),
			sourceDocumentType: this.normalizeOptionalText(input.sourceDocumentType),
			sourceDocumentNo: this.normalizeOptionalText(input.sourceDocumentNo),
			status: "Draft",
			totalAmount,
			remarks: this.normalizeOptionalText(input.remarks),
			...this.buildExtraRecordValues(input),
			createdById: input.createdById ?? null,
			updatedById: input.createdById ?? null,
			createdAt: now,
			updatedAt: now,
		} as any)

		const [created] = await this.db
			.select({ id: this.tables.records.id as any })
			.from(this.tables.records as any)
			.where(eq(this.tables.records.referenceNo as any, referenceNo))
			.limit(1)

		if (!created)
			throw new NotFoundException(`Created ${this.tables.label.toLowerCase()} could not be loaded`)

		await this.insertLineItems((created as { id: number }).id, lineItems, now)
		return this.get(referenceNo)
	}

	async update(input: FinanceUpdateInput): Promise<FinanceOutput> {
		const existing = await this.getRecordRow(input.id)

		if (existing.status !== "Draft") {
			throw new BadRequestException(
				`Only draft ${this.tables.label.toLowerCase()} records can be edited.`
			)
		}

		const lineItems = input.lineItems ? this.normalizeLineItems(input.lineItems) : null
		const totalAmount = lineItems ? this.sumAmounts(lineItems) : existing.totalAmount
		const now = new Date()

		await this.db
			.update(this.tables.records as any)
			.set({
				title: input.title?.trim() || existing.title,
				departmentId: input.departmentId !== undefined ? input.departmentId : existing.departmentId,
				departmentName: input.department?.trim() || existing.departmentName,
				fiscalYear: input.fiscalYear?.trim() || existing.fiscalYear,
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
				sourceDocumentType:
					input.sourceDocumentType !== undefined
						? this.normalizeOptionalText(input.sourceDocumentType)
						: existing.sourceDocumentType,
				sourceDocumentNo:
					input.sourceDocumentNo !== undefined
						? this.normalizeOptionalText(input.sourceDocumentNo)
						: existing.sourceDocumentNo,
				remarks:
					input.remarks !== undefined
						? this.normalizeOptionalText(input.remarks)
						: existing.remarks,
				...this.buildExtraRecordValues(input, existing),
				totalAmount,
				updatedById: input.updatedById ?? existing.updatedById,
				updatedAt: now,
			} as any)
			.where(eq(this.tables.records.id as any, existing.id))

		if (lineItems) {
			await this.db
				.delete(this.tables.lineItems as any)
				.where(eq(this.tables.lineItems.recordId as any, existing.id))
			await this.insertLineItems(existing.id, lineItems, now)
		}

		return this.get(existing.referenceNo)
	}

	async setStatus(
		referenceNo: string,
		status: FinanceStatus,
		updatedById?: string
	): Promise<FinanceOutput> {
		const existing = await this.getRecordRow(referenceNo)

		if (existing.status === status) return this.get(referenceNo)

		if (!STATUS_TRANSITIONS[existing.status].includes(status)) {
			throw new BadRequestException(
				`Invalid status transition from ${existing.status} to ${status}.`
			)
		}

		const now = new Date()

		await this.db
			.update(this.tables.records as any)
			.set({
				status,
				submittedAt: status === "For Review" ? now : existing.submittedAt,
				approvedAt: status === "Approved" ? now : existing.approvedAt,
				releasedAt: status === "Released" ? now : existing.releasedAt,
				auditedAt: status === "Audited" ? now : existing.auditedAt,
				updatedById: updatedById ?? existing.updatedById,
				updatedAt: now,
			} as any)
			.where(eq(this.tables.records.id as any, existing.id))

		return this.get(referenceNo)
	}

	async remove(referenceNo: string) {
		const existing = await this.getRecordRow(referenceNo)

		if (existing.status !== "Draft") {
			throw new BadRequestException(
				`Only draft ${this.tables.label.toLowerCase()} records can be deleted.`
			)
		}

		await this.db
			.delete(this.tables.records as any)
			.where(eq(this.tables.records.id as any, existing.id))
		return { ok: true, id: referenceNo }
	}

	protected async getRecordRow(referenceNo: string) {
		const [row] = await this.db
			.select()
			.from(this.tables.records as never)
			.where(eq(this.tables.records.referenceNo as never, referenceNo))
			.limit(1)

		if (!row) throw new NotFoundException(`${this.tables.label} not found`)
		return row as RecordTable["$inferSelect"]
	}

	protected async withLineItems(
		rows: Array<RecordTable["$inferSelect"]>
	): Promise<FinanceOutput[]> {
		if (rows.length === 0) return []

		const recordIds = rows.map(row => row.id)
		const lineItems = (await this.db
			.select()
			.from(this.tables.lineItems as never)
			.where(inArray(this.tables.lineItems.recordId as never, recordIds))
			.orderBy(
				this.tables.lineItems.recordId as never,
				this.tables.lineItems.lineNo as never
			)) as Array<LineItemTable["$inferSelect"]>

		const lineItemsByRecord = new Map<number, Array<LineItemTable["$inferSelect"]>>()
		for (const item of lineItems) {
			const existing = lineItemsByRecord.get(item.recordId) ?? []
			existing.push(item)
			lineItemsByRecord.set(item.recordId, existing)
		}

		return rows.map(row => ({
			id: row.referenceNo,
			referenceNo: row.referenceNo,
			title: row.title,
			department: row.departmentName,
			departmentId: row.departmentId ?? "",
			fiscalYear: row.fiscalYear,
			preparedBy: row.preparedBy,
			preparedByDesignation: row.preparedByDesignation ?? "",
			reviewedBy: row.reviewedBy ?? "",
			reviewedByDesignation: row.reviewedByDesignation ?? "",
			approvedBy: row.approvedBy ?? "",
			approvedByDesignation: row.approvedByDesignation ?? "",
			sourceDocumentType: row.sourceDocumentType ?? "",
			sourceDocumentNo: row.sourceDocumentNo ?? "",
			...this.buildExtraOutputFields(row),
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

	protected buildExtraRecordValues(
		input: Partial<Record<FinanceExtraFieldKey, string | undefined>>,
		existing?: Partial<Record<FinanceExtraFieldKey, string | null>>
	) {
		const extraFieldKeys = this.tables.extraFieldKeys ?? []
		if (extraFieldKeys.length === 0) return {}

		return Object.fromEntries(
			extraFieldKeys.map(key => [
				key,
				input[key] !== undefined
					? this.normalizeOptionalText(input[key])
					: (existing?.[key] ?? null),
			])
		)
	}

	protected buildExtraOutputFields(
		row: RecordTableSelect
	): Partial<Record<FinanceExtraFieldKey, string>> {
		const extraFieldKeys = this.tables.extraFieldKeys ?? []
		if (extraFieldKeys.length === 0) return {}

		return Object.fromEntries(extraFieldKeys.map(key => [key, row[key] ?? ""]))
	}

	protected buildExtraSearchValue(row: RecordTableSelect) {
		const extraFieldKeys = this.tables.extraFieldKeys ?? []
		if (extraFieldKeys.length === 0) return ""

		return extraFieldKeys.map(key => row[key] ?? "").join(" ")
	}

	protected normalizeLineItems(
		items: Array<{
			accountCode?: string
			particulars: string
			amount: string
			quarter: V1Inputs["budgetProposals"]["create"]["lineItems"][number]["quarter"]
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

	protected normalizeAmount(value: string) {
		const parsed = Number(value)
		if (!Number.isFinite(parsed) || parsed < 0) {
			throw new BadRequestException("Amounts must be valid non-negative numbers.")
		}
		return parsed.toFixed(2)
	}

	protected sumAmounts(items: Array<{ amount: string }>) {
		return items.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2)
	}

	protected normalizeOptionalText(value: string | null | undefined) {
		const trimmed = value?.trim()
		return trimmed ? trimmed : null
	}

	protected async insertLineItems(
		recordId: number,
		items: Array<{
			accountCode: string | null
			particulars: string
			amount: string
			quarter: V1Inputs["budgetProposals"]["create"]["lineItems"][number]["quarter"]
			fundSource: string
			remarks: string | null
		}>,
		now: Date
	) {
		if (items.length === 0) return

		await this.db.insert(this.tables.lineItems as any).values(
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
			})) as any
		)
	}

	protected async generateReferenceNo(fiscalYear: string, excludeReferenceNo?: string) {
		const conditions = [
			eq(this.tables.records.fiscalYear as never, fiscalYear),
			excludeReferenceNo
				? ne(this.tables.records.referenceNo as never, excludeReferenceNo)
				: undefined,
		].filter(Boolean)

		const existing = (await this.db
			.select({ referenceNo: this.tables.records.referenceNo as never })
			.from(this.tables.records as never)
			.where(and(...conditions))) as Array<{ referenceNo: string }>

		const currentMax = existing.reduce((max, row) => {
			const suffix = Number(row.referenceNo.split("-").pop() ?? "0")
			return Number.isFinite(suffix) && suffix > max ? suffix : max
		}, 0)

		return `${this.tables.prefix}-${fiscalYear}-${String(currentMax + 1).padStart(4, "0")}`
	}
}
