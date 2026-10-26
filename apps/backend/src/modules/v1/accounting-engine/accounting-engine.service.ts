import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	branches,
	chartOfAccounts,
	financeChartAccounts,
	journalBatchAuditEvents,
	journalBatches,
	journalBatchLines,
	users,
} from "@repo/db/schema"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { CanonicalPostingService } from "./canonical-posting.service"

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
	normalized: Array<{
		accountId: number | null
		accountCode: string
		debit: string
		credit: string
		memo: string | null
	}>
	exceptionType: ExceptionType
	exceptionReason: string | null
	totalDebit: string
	totalCredit: string
}

@Injectable()
export class AccountingEngineService {
	private readonly db = createDBClient()

	constructor(private readonly canonicalPosting: CanonicalPostingService) {}

	async listBatches(input: ListInput, actorId: string): Promise<BatchOutput[]> {
		const companyId = await this.resolveCompanyId(undefined, actorId)
		const conditions = [
			eq(journalBatches.companyId, companyId),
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

	async getBatch(id: number, actorId: string): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRowForActor(id, actorId)
		return this.hydrateBatch(batch)
	}

	async generateBatch(
		input: GenerateInput,
		generatedById?: string | null,
		_actorRole?: string
	): Promise<BatchDetailOutput> {
		const actor = await requireCompanyActor(generatedById)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException(
				"Company accounting access is required for manual accounting batches."
			)
		// Source services derive automatic journals from locked, authorized records.
		// This endpoint accepts manual proposals only; callers cannot claim a sales,
		// payment, AP or other canonical identity, even for an existing document.
		if (input.sourceModule !== "manual") {
			throw new BadRequestException(
				"Generate automatic journals through their source document module."
			)
		}
		const companyId = await this.resolveCompanyId(input.companyId, generatedById)
		if (input.branchId) {
			const [branch] = await this.db
				.select({ id: branches.id })
				.from(branches)
				.where(and(eq(branches.id, input.branchId), eq(branches.companyId, companyId)))
				.limit(1)
			if (!branch) throw new NotFoundException("Branch is not available in this company workspace.")
		}
		const sourceDocumentType = "manual-journal"
		const sourceRecordId = randomUUID()
		// Block duplicate generation for an already-posted source.
		await this.ensureNoPostedDuplicate(
			companyId,
			input.sourceModule,
			sourceDocumentType,
			sourceRecordId
		)

		const validation = await this.validateGeneration(undefined, input.lines, companyId)
		const status = validation.exceptionType ? "exception" : "queued"
		const now = new Date()

		const batch = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(journalBatches)
				.values({
					companyId,
					branchId: input.branchId ?? null,
					batchNo: `PENDING-${Date.now()}-${Math.floor(Math.random() * 10_000)}`,
					sourceModule: input.sourceModule,
					sourceDocumentType,
					sourceRecordId,
					sourceReference: input.sourceReference?.trim() || null,
					entryDate: input.entryDate ? new Date(input.entryDate) : now,
					description: input.description.trim(),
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
					? `${input.sourceModule}:${sourceRecordId} — ${validation.exceptionReason}`
					: `${input.sourceModule}:${sourceRecordId} — ${input.description}`,
				actorId: generatedById ?? null,
			})

			return renamed ?? created
		})

		return this.hydrateBatch(batch)
	}

	async postBatch(input: PostInput, actorId: string): Promise<BatchDetailOutput> {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Company accounting access is required for manual batches.")
		const batch = await this.getBatchRowForActor(input.id, actorId)

		if (batch.status === "posted" || batch.status === "closed" || batch.journalEntryId) {
			throw new ConflictException(`Batch ${batch.batchNo} is already posted.`)
		}
		if (batch.sourceModule !== "manual" || batch.sourceDocumentType !== "manual-journal") {
			throw new BadRequestException("Post automatic journals through their source document module.")
		}
		if (batch.status !== "reviewed") {
			throw new BadRequestException("A batch requires independent review before posting.")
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

		const companyId = batch.companyId ?? (await this.resolveCompanyId(undefined, actorId))
		const entryDate = batch.entryDate ?? new Date()
		if (input.period && input.period !== entryDate.toISOString().slice(0, 7)) {
			throw new BadRequestException("Changing the reviewed transaction date requires a new review.")
		}
		await this.canonicalPosting.post({
			reviewedManualBatchId: batch.id,
			companyId,
			branchId: batch.branchId,
			entryDate,
			sourceModule: batch.sourceModule,
			sourceDocumentType: batch.sourceDocumentType,
			sourceDocumentId: batch.sourceRecordId,
			sourceReference: batch.sourceReference,
			description:
				batch.description?.trim() || `Posted from ${batch.batchNo} (${batch.sourceModule})`,
			postedById: actorId ?? null,
			lines: lines.map(line => ({
				accountCode: line.accountCode ?? "",
				debit: line.debit,
				credit: line.credit,
				memo: line.memo,
			})),
		})

		return this.getBatch(batch.id, actorId)
	}

	async retryBatch(input: RetryInput, actorId: string): Promise<BatchDetailOutput> {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Company accounting access is required for manual batches.")
		const batch = await this.getBatchRowForActor(input.id, actorId)

		if (batch.status === "posted" || batch.status === "closed") {
			throw new ConflictException(`Batch ${batch.batchNo} is already posted and cannot be retried.`)
		}

		if (batch.sourceModule !== "manual" || batch.sourceDocumentType !== "manual-journal") {
			throw new BadRequestException(
				"Retry automatic journals through their source document module."
			)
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

		const validation = await this.validateGeneration(undefined, lines, batch.companyId!)
		const status = validation.exceptionType ? "exception" : "queued"
		const now = new Date()

		const retried = await this.db.transaction(async tx => {
			const [current] = await tx
				.select()
				.from(journalBatches)
				.where(eq(journalBatches.id, batch.id))
				.for("update")
			if (!current || current.journalEntryId || ["posted", "closed"].includes(current.status)) {
				throw new ConflictException("This batch has already been posted.")
			}
			if (
				current.status !== batch.status ||
				current.updatedAt.getTime() !== batch.updatedAt.getTime()
			) {
				throw new ConflictException("Batch changed while retrying; reload it before retrying.")
			}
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
					// Retry regenerates this proposal; its latest preparer cannot approve it.
					generatedById: actorId,
					generatedAt: now,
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

	async setBatchStatus(input: SetStatusInput, actorId: string): Promise<BatchDetailOutput> {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Company administration is required for batch review.")
		const updated = await this.db.transaction(async tx => {
			const [batch] = await tx
				.select()
				.from(journalBatches)
				.where(and(eq(journalBatches.id, input.id), eq(journalBatches.companyId, actor.companyId)))
				.for("update")
			if (!batch) throw new NotFoundException(`Journal batch #${input.id} not found.`)
			if (input.status === "reviewed") {
				if (
					batch.status !== "queued" ||
					batch.sourceModule !== "manual" ||
					batch.sourceDocumentType !== "manual-journal"
				) {
					throw new BadRequestException("Only a queued manual batch can be marked reviewed.")
				}
				if (batch.generatedById === actorId)
					throw new ForbiddenException("A different company reviewer must review this batch.")
			} else if (input.status !== "closed" || batch.status !== "posted") {
				throw new BadRequestException("Only a posted batch can be closed.")
			}
			const [row] = await tx
				.update(journalBatches)
				.set({ status: input.status, updatedAt: new Date() })
				.where(eq(journalBatches.id, batch.id))
				.returning()
			await tx.insert(journalBatchAuditEvents).values({
				batchId: batch.id,
				action: input.status === "reviewed" ? "review" : "close",
				detail: `Status set to ${input.status}.`,
				actorId,
			})
			if (!row) throw new ConflictException("Failed to update journal batch.")
			return row
		})
		return this.hydrateBatch(updated)
	}

	async traceSource(input: { id: number }, actorId: string): Promise<BatchDetailOutput> {
		const batch = await this.getBatchRowForActor(input.id, actorId)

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
		lines: LineInput[],
		companyId: string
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
					.innerJoin(
						chartOfAccounts,
						and(
							eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode),
							eq(chartOfAccounts.companyId, companyId),
							eq(chartOfAccounts.isPostingAccount, true),
							eq(chartOfAccounts.isActive, true)
						)
					)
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

	private async ensureNoPostedDuplicate(
		companyId: string,
		sourceModule: string,
		sourceDocumentType: string,
		sourceRecordId: string
	) {
		const [existing] = await this.db
			.select({ id: journalBatches.id, batchNo: journalBatches.batchNo })
			.from(journalBatches)
			.where(
				and(
					eq(journalBatches.companyId, companyId),
					eq(journalBatches.sourceModule, sourceModule),
					eq(journalBatches.sourceDocumentType, sourceDocumentType),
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

	private async resolveCompanyId(preferredCompanyId?: string, actorId?: string | null) {
		const actor = await requireCompanyActor(actorId)
		if (preferredCompanyId && preferredCompanyId !== actor.companyId) {
			throw new ForbiddenException("The requested company is outside the active workspace.")
		}
		return actor.companyId
	}

	// ── Mapping / hydration ───────────────────────────────────────────────

	private async hydrateBatch(batch: BatchRow): Promise<BatchDetailOutput> {
		const [lineRows, accountRows, auditRows] = await Promise.all([
			this.db
				.select()
				.from(journalBatchLines)
				.where(eq(journalBatchLines.batchId, batch.id))
				.orderBy(asc(journalBatchLines.lineNo)),
			this.db
				.select({ accountCode: chartOfAccounts.accountCode, title: chartOfAccounts.accountName })
				.from(chartOfAccounts)
				.where(eq(chartOfAccounts.companyId, batch.companyId ?? "")),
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
				[batch.generatedById, ...auditRows.map(row => row.actorId)].filter((id): id is string =>
					Boolean(id)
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
			...this.mapBatch(
				batch,
				batch.generatedById ? (nameById.get(batch.generatedById) ?? null) : null
			),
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

	private async getBatchRowForActor(id: number, actorId: string) {
		const companyId = await this.resolveCompanyId(undefined, actorId)
		const [row] = await this.db
			.select()
			.from(journalBatches)
			.where(and(eq(journalBatches.id, id), eq(journalBatches.companyId, companyId)))
			.limit(1)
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
