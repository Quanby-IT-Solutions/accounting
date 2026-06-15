import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	journalBatchAuditEvents,
	journalBatches,
	journalBatchLines,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type BatchOutput = V1Outputs["accountingEngine"]["list"][number]
type BatchDetailOutput = V1Outputs["accountingEngine"]["get"]
type BatchLineOutput = BatchDetailOutput["lines"][number]
type BatchAuditOutput = BatchDetailOutput["auditTrail"][number]
type ListInput = NonNullable<V1Inputs["accountingEngine"]["list"]>
type GenerateInput = V1Inputs["accountingEngine"]["generate"]
type PostInput = V1Inputs["accountingEngine"]["post"]
type RetryInput = V1Inputs["accountingEngine"]["retry"]
type SetStatusInput = V1Inputs["accountingEngine"]["setStatus"]
type LineInput = GenerateInput["lines"][number]

type BatchRow = typeof journalBatches.$inferSelect
type BatchLineRow = typeof journalBatchLines.$inferSelect
type ExceptionType = BatchOutput["exceptionType"]

// Source statuses that mean the originating document is not yet postable.
const INCOMPLETE_SOURCE_STATUSES = new Set([
	"draft",
	"pending",
	"for review",
	"voided",
	"cancelled",
	"canceled",
	"rejected",
])

type LineValidation = {
	normalized: Array<{ accountId: number | null; accountCode: string; debit: string; credit: string; memo: string | null }>
	exceptionType: ExceptionType
	exceptionReason: string | null
	totalDebit: string
	totalCredit: string
}

@Injectable()
export class AccountingEngineService {
	private readonly db = createDBClient()

	async listBatches(input: ListInput): Promise<BatchOutput[]> {
		const conditions = [
			input.status ? eq(journalBatches.status, input.status) : undefined,
			input.sourceModule ? eq(journalBatches.sourceModule, input.sourceModule) : undefined,
			input.search?.trim()
				? or(
						ilike(journalBatches.batchNo, `%${input.search.trim()}%`),
						ilike(journalBatches.sourceRecordId, `%${input.search.trim()}%`),
						ilike(journalBatches.sourceReference, `%${input.search.trim()}%`)
					)
				: undefined,
		].filter(Boolean)

		const query = this.db
			.select({ batch: journalBatches, generatedByName: users.name })
			.from(journalBatches)
			.leftJoin(users, eq(users.id, journalBatches.generatedById))
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(desc(journalBatches.id))
				: await query.orderBy(desc(journalBatches.id))

		return rows.map(row => this.mapBatch(row.batch, row.generatedByName))
	}

	async getBatch(id: number): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRow(id)
		return this.hydrateBatch(batch)
	}

	async generateBatch(
		input: GenerateInput,
		generatedById?: string | null
	): Promise<BatchDetailOutput> {
		// Block duplicate generation for an already-posted source.
		await this.ensureNoPostedDuplicate(input.sourceModule, input.sourceRecordId)

		const validation = await this.validateGeneration(input.sourceStatus, input.lines)
		const status = validation.exceptionType ? "exception" : "queued"
		const now = new Date()

		const batch = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(journalBatches)
				.values({
					batchNo: "PENDING",
					sourceModule: input.sourceModule,
					sourceRecordId: input.sourceRecordId,
					sourceReference: input.sourceReference?.trim() || null,
					status,
					totalDebit: validation.totalDebit,
					totalCredit: validation.totalCredit,
					exceptionType: validation.exceptionType,
					exceptionReason: validation.exceptionReason,
					generatedById: generatedById ?? null,
					generatedAt: now,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!created) {
				throw new ConflictException("Failed to create journal batch.")
			}

			const batchNo = `JB-${String(created.id).padStart(6, "0")}`
			const [renamed] = await tx
				.update(journalBatches)
				.set({ batchNo })
				.where(eq(journalBatches.id, created.id))
				.returning()

			await tx.insert(journalBatchLines).values(
				validation.normalized.map((line, index) => ({
					batchId: created.id,
					lineNo: index + 1,
					accountId: line.accountId,
					accountCode: line.accountCode,
					debit: line.debit,
					credit: line.credit,
					memo: line.memo,
				}))
			)

			await tx.insert(journalBatchAuditEvents).values({
				batchId: created.id,
				action: validation.exceptionType ? "generate_exception" : "generate",
				detail: validation.exceptionReason
					? `${input.sourceModule}:${input.sourceRecordId} — ${validation.exceptionReason}`
					: `${input.sourceModule}:${input.sourceRecordId} — ${input.description}`,
				actorId: generatedById ?? null,
			})

			return renamed ?? created
		})

		return this.hydrateBatch(batch)
	}

	async postBatch(input: PostInput, actorId?: string | null): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRow(input.id)

		if (batch.status === "posted" || batch.status === "closed" || batch.journalEntryId) {
			throw new ConflictException(`Batch ${batch.batchNo} is already posted.`)
		}
		if (batch.status === "exception") {
			throw new BadRequestException(
				`Batch ${batch.batchNo} has unresolved exceptions; retry it before posting.`
			)
		}
		if (this.toNumber(batch.totalDebit) !== this.toNumber(batch.totalCredit)) {
			throw new BadRequestException(`Batch ${batch.batchNo} is unbalanced and cannot be posted.`)
		}

		const lines = await this.db
			.select()
			.from(journalBatchLines)
			.where(eq(journalBatchLines.batchId, batch.id))
			.orderBy(asc(journalBatchLines.lineNo))

		if (lines.length < 2) {
			throw new BadRequestException("A postable batch must have at least two lines.")
		}

		const period = this.resolvePeriod(input.period)
		const now = new Date()

		const posted = await this.db.transaction(async tx => {
			const [entry] = await tx
				.insert(glJournalEntries)
				.values({
					entryDate: now,
					description: `Posted from ${batch.batchNo} (${batch.sourceModule})`,
					referenceNo: `JE-${batch.batchNo}`,
					period: period.period,
					fiscalYear: period.fiscalYear,
					status: "Posted",
					sourceModule: batch.sourceModule,
					sourceDocumentType: batch.sourceModule,
					sourceDocumentId: batch.sourceRecordId,
					sourceReference: batch.sourceReference,
					isManual: false,
					postedAt: now,
				})
				.returning()

			if (!entry) {
				throw new ConflictException("Failed to create journal entry.")
			}

			await tx.insert(glJournalEntryLines).values(
				lines.map(line => ({
					entryId: entry.id,
					lineNo: line.lineNo,
					accountId: line.accountId,
					debitAmount: line.debit,
					creditAmount: line.credit,
					remarks: line.memo,
				}))
			)

			const [updated] = await tx
				.update(journalBatches)
				.set({ status: "posted", journalEntryId: entry.id, postedAt: now, updatedAt: now })
				.where(eq(journalBatches.id, batch.id))
				.returning()

			await tx.insert(journalBatchAuditEvents).values({
				batchId: batch.id,
				action: "post",
				detail: `Posted to journal entry ${entry.referenceNo} (#${entry.id}).`,
				actorId: actorId ?? null,
			})

			return updated ?? batch
		})

		return this.hydrateBatch(posted)
	}

	async retryBatch(input: RetryInput, actorId?: string | null): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRow(input.id)

		if (batch.status === "posted" || batch.status === "closed") {
			throw new ConflictException(`Batch ${batch.batchNo} is already posted and cannot be retried.`)
		}

		// Re-validate using corrected lines if provided, otherwise the stored lines.
		const lines: LineInput[] = input.lines
			? input.lines
			: (
					await this.db
						.select()
						.from(journalBatchLines)
						.where(eq(journalBatchLines.batchId, batch.id))
						.orderBy(asc(journalBatchLines.lineNo))
				).map(line => ({
					accountCode: line.accountCode ?? "",
					debit: line.debit,
					credit: line.credit,
					memo: line.memo ?? undefined,
				}))

		const validation = await this.validateGeneration(undefined, lines)
		const status = validation.exceptionType ? "exception" : "queued"
		const now = new Date()

		const retried = await this.db.transaction(async tx => {
			if (input.lines) {
				await tx.delete(journalBatchLines).where(eq(journalBatchLines.batchId, batch.id))
				await tx.insert(journalBatchLines).values(
					validation.normalized.map((line, index) => ({
						batchId: batch.id,
						lineNo: index + 1,
						accountId: line.accountId,
						accountCode: line.accountCode,
						debit: line.debit,
						credit: line.credit,
						memo: line.memo,
					}))
				)
			}

			const [updated] = await tx
				.update(journalBatches)
				.set({
					status,
					totalDebit: validation.totalDebit,
					totalCredit: validation.totalCredit,
					exceptionType: validation.exceptionType,
					exceptionReason: validation.exceptionReason,
					retryReason: input.reason.trim(),
					retryCount: batch.retryCount + 1,
					updatedAt: now,
				})
				.where(eq(journalBatches.id, batch.id))
				.returning()

			await tx.insert(journalBatchAuditEvents).values({
				batchId: batch.id,
				action: "retry",
				detail: `Retry #${batch.retryCount + 1}: ${input.reason.trim()} → ${status}`,
				actorId: actorId ?? null,
			})

			return updated ?? batch
		})

		return this.hydrateBatch(retried)
	}

	async setBatchStatus(input: SetStatusInput, actorId?: string | null): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRow(input.id)

		if (input.status === "reviewed" && batch.status !== "queued") {
			throw new BadRequestException("Only a queued batch can be marked reviewed.")
		}
		if (input.status === "closed" && batch.status !== "posted") {
			throw new BadRequestException("Only a posted batch can be closed.")
		}

		const [updated] = await this.db
			.update(journalBatches)
			.set({ status: input.status, updatedAt: new Date() })
			.where(eq(journalBatches.id, batch.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Journal batch #${input.id} not found.`)
		}

		await this.db.insert(journalBatchAuditEvents).values({
			batchId: batch.id,
			action: input.status === "reviewed" ? "review" : "close",
			detail: `Status set to ${input.status}.`,
			actorId: actorId ?? null,
		})

		return this.hydrateBatch(updated)
	}

	async traceSource(
		input: { id: number },
		actorId?: string | null
	): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRow(input.id)

		await this.db.insert(journalBatchAuditEvents).values({
			batchId: batch.id,
			action: "source_trace_open",
			detail: `Opened source ${batch.sourceModule}:${batch.sourceRecordId}.`,
			actorId: actorId ?? null,
		})

		return this.hydrateBatch(batch)
	}

	// ── Validation ─────────────────────────────────────────────────────────

	private async validateGeneration(
		sourceStatus: string | undefined,
		lines: LineInput[]
	): Promise<LineValidation> {
		let totalDebit = 0
		let totalCredit = 0
		for (const line of lines) {
			totalDebit += this.toNumber(line.debit)
			totalCredit += this.toNumber(line.credit)
		}
		const totals = { totalDebit: totalDebit.toFixed(2), totalCredit: totalCredit.toFixed(2) }

		// Resolve account mappings (must exist and be active).
		const codes = Array.from(
			new Set(lines.map(line => line.accountCode.trim().toUpperCase()).filter(Boolean))
		)
		const accountRows = codes.length
			? await this.db
					.select({
						id: financeChartAccounts.id,
						code: financeChartAccounts.accountCode,
						isActive: financeChartAccounts.isActive,
					})
					.from(financeChartAccounts)
					.where(inArray(financeChartAccounts.accountCode, codes))
			: []
		const accountByCode = new Map(accountRows.map(row => [row.code, row]))

		const normalized = lines.map(line => {
			const code = line.accountCode.trim().toUpperCase()
			const account = accountByCode.get(code)
			return {
				accountId: account?.id ?? null,
				accountCode: code,
				debit: this.toNumber(line.debit).toFixed(2),
				credit: this.toNumber(line.credit).toFixed(2),
				memo: line.memo?.trim() ? line.memo.trim() : null,
			}
		})

		// 1. Incomplete source.
		if (sourceStatus && INCOMPLETE_SOURCE_STATUSES.has(sourceStatus.trim().toLowerCase())) {
			return {
				normalized,
				...totals,
				exceptionType: "incomplete_source",
				exceptionReason: `Source document status "${sourceStatus}" is not postable.`,
			}
		}

		// 2. Missing / inactive mappings.
		const missing = normalized.filter(line => line.accountId === null).map(line => line.accountCode)
		const inactive = normalized
			.filter(line => {
				const account = accountByCode.get(line.accountCode)
				return account && !account.isActive
			})
			.map(line => line.accountCode)
		if (missing.length > 0 || inactive.length > 0) {
			const parts: string[] = []
			if (missing.length) parts.push(`unknown account(s): ${missing.join(", ")}`)
			if (inactive.length) parts.push(`inactive account(s): ${inactive.join(", ")}`)
			return {
				normalized,
				...totals,
				exceptionType: "missing_mapping",
				exceptionReason: parts.join("; "),
			}
		}

		// 3. Unbalanced.
		if (totalDebit.toFixed(2) !== totalCredit.toFixed(2)) {
			return {
				normalized,
				...totals,
				exceptionType: "unbalanced",
				exceptionReason: `Total debit ${totals.totalDebit} does not equal total credit ${totals.totalCredit}.`,
			}
		}

		return { normalized, ...totals, exceptionType: null, exceptionReason: null }
	}

	private async ensureNoPostedDuplicate(sourceModule: string, sourceRecordId: string) {
		const [existing] = await this.db
			.select({ id: journalBatches.id, batchNo: journalBatches.batchNo })
			.from(journalBatches)
			.where(
				and(
					eq(journalBatches.sourceModule, sourceModule),
					eq(journalBatches.sourceRecordId, sourceRecordId),
					inArray(journalBatches.status, ["posted", "closed"])
				)
			)
			.limit(1)

		if (existing) {
			throw new ConflictException(
				`Source ${sourceModule}:${sourceRecordId} already has a posted batch (${existing.batchNo}).`
			)
		}
	}

	// ── Mapping / hydration ───────────────────────────────────────────────

	private async hydrateBatch(batch: BatchRow): Promise<BatchDetailOutput> {
		const [lineRows, accountRows, auditRows] = await Promise.all([
			this.db
				.select()
				.from(journalBatchLines)
				.where(eq(journalBatchLines.batchId, batch.id))
				.orderBy(asc(journalBatchLines.lineNo)),
			this.db.select().from(financeChartAccounts),
			this.db
				.select()
				.from(journalBatchAuditEvents)
				.where(eq(journalBatchAuditEvents.batchId, batch.id))
				.orderBy(desc(journalBatchAuditEvents.id)),
		])

		const titleByCode = new Map(accountRows.map(row => [row.accountCode, row.title]))

		// Resolve display names for the generator and every audit actor in one query.
		const userIds = Array.from(
			new Set(
				[batch.generatedById, ...auditRows.map(row => row.actorId)].filter(
					(id): id is string => Boolean(id)
				)
			)
		)
		const userRows = userIds.length
			? await this.db
					.select({ id: users.id, name: users.name })
					.from(users)
					.where(inArray(users.id, userIds))
			: []
		const nameById = new Map(userRows.map(row => [row.id, row.name]))

		return {
			...this.mapBatch(batch, batch.generatedById ? (nameById.get(batch.generatedById) ?? null) : null),
			lines: lineRows.map(line => this.mapLine(line, titleByCode)),
			auditTrail: auditRows.map(row =>
				this.mapAudit(row, row.actorId ? (nameById.get(row.actorId) ?? null) : null)
			),
		}
	}

	private mapBatch(row: BatchRow, generatedByName: string | null): BatchOutput {
		return {
			id: row.id,
			batchNo: row.batchNo,
			sourceModule: row.sourceModule,
			sourceRecordId: row.sourceRecordId,
			sourceReference: row.sourceReference ?? null,
			status: row.status as BatchOutput["status"],
			totalDebit: row.totalDebit,
			totalCredit: row.totalCredit,
			journalEntryId: row.journalEntryId ?? null,
			exceptionType: (row.exceptionType as ExceptionType) ?? null,
			exceptionReason: row.exceptionReason ?? null,
			retryReason: row.retryReason ?? null,
			retryCount: row.retryCount,
			generatedById: row.generatedById ?? null,
			generatedByName,
			generatedAt: row.generatedAt.toISOString(),
			postedAt: row.postedAt ? row.postedAt.toISOString() : null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapLine(row: BatchLineRow, titleByCode: Map<string, string>): BatchLineOutput {
		return {
			id: row.id,
			lineNo: row.lineNo,
			accountId: row.accountId ?? null,
			accountCode: row.accountCode ?? null,
			accountTitle: row.accountCode ? (titleByCode.get(row.accountCode) ?? null) : null,
			debit: row.debit,
			credit: row.credit,
			memo: row.memo ?? null,
		}
	}

	private mapAudit(
		row: typeof journalBatchAuditEvents.$inferSelect,
		actorName: string | null
	): BatchAuditOutput {
		return {
			id: row.id,
			action: row.action,
			detail: row.detail ?? null,
			actorId: row.actorId ?? null,
			actorName,
			createdAt: row.createdAt.toISOString(),
		}
	}

	private async getBatchRow(id: number) {
		const [row] = await this.db.select().from(journalBatches).where(eq(journalBatches.id, id)).limit(1)
		if (!row) {
			throw new NotFoundException(`Journal batch #${id} not found.`)
		}
		return row
	}

	private resolvePeriod(period?: string) {
		if (period && /^\d{4}-\d{2}$/.test(period)) {
			return { period, fiscalYear: period.slice(0, 4) }
		}
		const now = new Date()
		const year = now.getUTCFullYear()
		const month = String(now.getUTCMonth() + 1).padStart(2, "0")
		return { period: `${year}-${month}`, fiscalYear: String(year) }
	}

	private toNumber(value: string | number | null | undefined) {
		const parsed = Number(value ?? 0)
		return Number.isFinite(parsed) ? parsed : 0
	}
}
