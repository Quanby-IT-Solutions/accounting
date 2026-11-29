import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common"
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	chartOfAccounts,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	journalBatchAuditEvents,
	journalBatches,
	journalBatchLines,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import {
	assertOpenPostingPeriod,
	buildCanonicalSourceKey,
	derivePostingPeriod,
	prepareCanonicalLines,
} from "./canonical-posting.rules"

export type CanonicalJournalLine = {
	primaryAccountId?: number
	accountCode?: string
	debit: string | number
	credit: string | number
	memo?: string | null
}

export type CanonicalPostingInput = {
	/** Only the manual engine route supplies this; automatic source services derive their own journals. */
	reviewedManualBatchId?: number
	companyId: string
	branchId?: number | null
	terminalId?: number | null
	customerId?: number | null
	supplierId?: number | null
	entryDate: Date
	sourceModule: string
	sourceDocumentType: string
	sourceDocumentId: string
	sourceReference?: string | null
	description: string
	postedById?: string | null
	reversesJournalEntryId?: number | null
	lines: CanonicalJournalLine[]
}

export type CanonicalPostingResult = {
	batchId: number
	batchNo: string
	journalEntryId: number
	referenceNo: string
	created: boolean
}

type ResolvedLine = {
	accountCode: string
	debit: string | number
	credit: string | number
	memo?: string | null
}

@Injectable()
export class CanonicalPostingService {
	private readonly db = createDBClient()

	async post(input: CanonicalPostingInput): Promise<CanonicalPostingResult> {
		if (input.sourceModule !== "manual" || !input.reviewedManualBatchId) {
			throw new ForbiddenException(
				"Automatic journals must be posted within their source transaction."
			)
		}
		try {
			return await this.db.transaction(tx => this.postWithinTransaction(tx, input))
		} catch (error) {
			await this.recordException(input, error)
			throw error
		}
	}

	async postWithinTransaction(
		tx: any,
		input: CanonicalPostingInput
	): Promise<CanonicalPostingResult> {
		if (!input.companyId.trim()) {
			throw new BadRequestException("A company is required for canonical posting.")
		}

		if (input.sourceModule === "manual") await this.assertReviewedManualBatch(tx, input)

		const identity = {
			companyId: input.companyId.trim(),
			sourceModule: input.sourceModule.trim(),
			sourceDocumentType: input.sourceDocumentType.trim(),
			sourceDocumentId: input.sourceDocumentId.trim(),
		}
		if (!identity.sourceModule || !identity.sourceDocumentType || !identity.sourceDocumentId) {
			throw new BadRequestException("A complete source identity is required for posting.")
		}

		// Serialize retries of this source before checking its unique journal identity.
		await tx.execute(
			sql`select pg_advisory_xact_lock(hashtextextended(${buildCanonicalSourceKey(identity)}, 0))`
		)

		const [alreadyPosted] = await tx
			.select({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
			.from(glJournalEntries)
			.where(
				and(
					eq(glJournalEntries.companyId, identity.companyId),
					eq(glJournalEntries.sourceModule, identity.sourceModule),
					eq(glJournalEntries.sourceDocumentType, identity.sourceDocumentType),
					eq(glJournalEntries.sourceDocumentId, identity.sourceDocumentId)
				)
			)
			.limit(1)

		if (alreadyPosted) {
			const [batch] = await tx
				.select({ id: journalBatches.id, batchNo: journalBatches.batchNo })
				.from(journalBatches)
				.where(eq(journalBatches.journalEntryId, alreadyPosted.id))
				.limit(1)
			if (!batch) {
				throw new ConflictException(
					`Canonical source ${buildCanonicalSourceKey(identity)} is already posted without a batch trace.`
				)
			}
			return {
				batchId: batch.id,
				batchNo: batch.batchNo,
				journalEntryId: alreadyPosted.id,
				referenceNo: alreadyPosted.referenceNo,
				created: false,
			}
		}

		const period = derivePostingPeriod(input.entryDate)
		await this.ensureFiscalYearPeriods(tx, identity.companyId, period.fiscalYear)
		const [periodRow] = await tx
			.select({ id: glPeriods.id, status: glPeriods.status })
			.from(glPeriods)
			.where(
				and(
					eq(glPeriods.companyId, identity.companyId),
					eq(glPeriods.fiscalYear, period.fiscalYear),
					eq(glPeriods.periodNo, period.periodNo)
				)
			)
			.limit(1)
		if (!periodRow) {
			throw new BadRequestException(`Accounting period ${period.period} is not configured.`)
		}
		assertOpenPostingPeriod(periodRow.status, period.period)

		const resolvedLines = await this.resolvePrimaryAccountCodes(tx, identity.companyId, input.lines)
		const prepared = prepareCanonicalLines(resolvedLines)
		const accountCodes = Array.from(new Set(prepared.lines.map(line => line.accountCode)))
		const accountRows = await tx
			.select({
				id: financeChartAccounts.id,
				accountCode: financeChartAccounts.accountCode,
				isActive: financeChartAccounts.isActive,
			})
			.from(financeChartAccounts)
			.where(inArray(financeChartAccounts.accountCode, accountCodes))
		const accountsByCode = new Map(
			(accountRows as Array<{ id: number; accountCode: string; isActive: boolean }>).map(row => [
				row.accountCode,
				row,
			])
		)
		const missing = accountCodes.filter(code => !accountsByCode.get(code)?.isActive)
		if (missing.length > 0) {
			throw new BadRequestException(
				`Canonical posting is missing active account mapping(s): ${missing.join(", ")}.`
			)
		}

		let [batch] = await tx
			.select()
			.from(journalBatches)
			.where(
				and(
					eq(journalBatches.companyId, identity.companyId),
					eq(journalBatches.sourceModule, identity.sourceModule),
					eq(journalBatches.sourceDocumentType, identity.sourceDocumentType),
					eq(journalBatches.sourceRecordId, identity.sourceDocumentId)
				)
			)
			.limit(1)

		const now = new Date()
		if (!batch) {
			;[batch] = await tx
				.insert(journalBatches)
				.values({
					companyId: identity.companyId,
					branchId: input.branchId ?? null,
					batchNo: `PENDING-${Date.now()}-${Math.floor(Math.random() * 10_000)}`,
					sourceModule: identity.sourceModule,
					sourceDocumentType: identity.sourceDocumentType,
					sourceRecordId: identity.sourceDocumentId,
					sourceReference: input.sourceReference?.trim() || null,
					entryDate: input.entryDate,
					description: input.description.trim(),
					status: "queued",
					totalDebit: prepared.totalDebit,
					totalCredit: prepared.totalCredit,
					generatedById: input.postedById ?? null,
					generatedAt: now,
					createdAt: now,
					updatedAt: now,
				})
				.returning()
		}
		if (!batch) throw new ConflictException("Failed to create a canonical journal batch.")

		if (batch.journalEntryId) {
			throw new ConflictException(`Journal batch ${batch.batchNo} is already posted.`)
		}

		const batchNo = batch.batchNo.startsWith("PENDING-")
			? `JB-${String(batch.id).padStart(8, "0")}`
			: batch.batchNo
		await tx
			.update(journalBatches)
			.set({
				batchNo,
				status: "queued",
				totalDebit: prepared.totalDebit,
				totalCredit: prepared.totalCredit,
				exceptionType: null,
				exceptionReason: null,
				entryDate: input.entryDate,
				description: input.description.trim(),
				updatedAt: now,
			})
			.where(eq(journalBatches.id, batch.id))

		await tx.delete(journalBatchLines).where(eq(journalBatchLines.batchId, batch.id))
		await tx.insert(journalBatchLines).values(
			prepared.lines.map((line, index) => ({
				batchId: batch.id,
				lineNo: index + 1,
				accountId: accountsByCode.get(line.accountCode)?.id ?? null,
				accountCode: line.accountCode,
				debit: line.debit,
				credit: line.credit,
				memo: line.memo,
			}))
		)

		const referenceNo = `JE-${batchNo}`
		const [entry] = await tx
			.insert(glJournalEntries)
			.values({
				companyId: identity.companyId,
				entryDate: input.entryDate,
				description: input.description.trim(),
				referenceNo,
				period: period.label,
				currencyCode: "PHP",
				exchangeRate: "1",
				status: "Posted",
				fiscalYear: period.fiscalYear,
				sourceModule: identity.sourceModule,
				sourceDocumentType: identity.sourceDocumentType,
				sourceDocumentId: identity.sourceDocumentId,
				sourceReference: input.sourceReference?.trim() || null,
				branchId: input.branchId ?? null,
				terminalId: input.terminalId ?? null,
				customerId: input.customerId ?? null,
				supplierId: input.supplierId ?? null,
				isManual: identity.sourceModule === "manual",
				reversedEntryId: input.reversesJournalEntryId ?? null,
				preparerId: input.postedById ?? null,
				postedById: input.postedById ?? null,
				postedAt: now,
				createdById: input.postedById ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: glJournalEntries.id })
		if (!entry) throw new ConflictException("Failed to create the canonical journal entry.")

		await tx.insert(glJournalEntryLines).values(
			prepared.lines.map((line, index) => ({
				entryId: entry.id,
				lineNo: index + 1,
				accountId: accountsByCode.get(line.accountCode)?.id ?? null,
				debitAmount: line.debit,
				creditAmount: line.credit,
				currencyAmount: "0.00",
				remarks: line.memo,
				createdAt: now,
				updatedAt: now,
			}))
		)

		await tx
			.update(journalBatches)
			.set({ status: "posted", journalEntryId: entry.id, postedAt: now, updatedAt: now })
			.where(eq(journalBatches.id, batch.id))
		await tx.insert(journalBatchAuditEvents).values({
			batchId: batch.id,
			action: "post",
			detail: `Posted ${buildCanonicalSourceKey(identity)} as ${referenceNo}.`,
			actorId: input.postedById ?? null,
		})
		await recordWorkspaceAudit(tx, {
			companyId: identity.companyId,
			branchId: input.branchId ?? null,
			terminalId: input.terminalId ?? null,
			userId: input.postedById ?? null,
			action: "post",
			module: identity.sourceModule,
			entityName: identity.sourceDocumentType,
			entityId: identity.sourceDocumentId,
			activity: `${input.description.trim()} posted as ${referenceNo}`,
			reference: input.sourceReference?.trim() || referenceNo,
			newValues: {
				batchNo,
				journalEntryId: entry.id,
				totalDebit: prepared.totalDebit,
				totalCredit: prepared.totalCredit,
			},
			createdAt: now,
		})

		return { batchId: batch.id, batchNo, journalEntryId: entry.id, referenceNo, created: true }
	}

	private async assertReviewedManualBatch(tx: any, input: CanonicalPostingInput) {
		const actor = await requireCompanyActor(input.postedById)
		if (
			!canWriteCompanyAccounting(actor) ||
			actor.companyId !== input.companyId ||
			!input.reviewedManualBatchId
		) {
			throw new ForbiddenException("Company accounting access is required for manual posting.")
		}
		const [batch] = await tx
			.select()
			.from(journalBatches)
			.where(
				and(
					eq(journalBatches.id, input.reviewedManualBatchId),
					eq(journalBatches.companyId, actor.companyId)
				)
			)
			.for("update")
		if (
			!batch ||
			batch.status !== "reviewed" ||
			batch.journalEntryId ||
			batch.sourceModule !== "manual" ||
			batch.sourceDocumentType !== "manual-journal" ||
			batch.sourceRecordId !== input.sourceDocumentId ||
			input.sourceDocumentType !== batch.sourceDocumentType
		) {
			throw new ConflictException("Manual batch is no longer reviewed and available for posting.")
		}
		const [review] = await tx
			.select()
			.from(journalBatchAuditEvents)
			.where(
				and(
					eq(journalBatchAuditEvents.batchId, batch.id),
					eq(journalBatchAuditEvents.action, "review")
				)
			)
			.orderBy(sql`${journalBatchAuditEvents.id} desc`)
			.limit(1)
		if (!review?.actorId || review.actorId === batch.generatedById) {
			throw new ForbiddenException("An independent review is required before posting.")
		}
		const lines = await tx
			.select()
			.from(journalBatchLines)
			.where(eq(journalBatchLines.batchId, batch.id))
			.orderBy(journalBatchLines.lineNo)
		const stored = prepareCanonicalLines(
			lines.map((line: any) => ({
				accountCode: line.accountCode ?? "",
				debit: line.debit,
				credit: line.credit,
				memo: line.memo,
			}))
		)
		const supplied = prepareCanonicalLines(
			input.lines.map(line => ({ ...line, accountCode: line.accountCode ?? "" }))
		)
		if (
			JSON.stringify(stored) !== JSON.stringify(supplied) ||
			new Date(batch.entryDate).getTime() !== input.entryDate.getTime() ||
			batch.description !== input.description ||
			(batch.branchId ?? null) !== (input.branchId ?? null)
		) {
			throw new ConflictException("The reviewed batch changed; review it again before posting.")
		}
	}

	async recordException(input: CanonicalPostingInput, error: unknown) {
		const reason = error instanceof Error ? error.message : "Canonical posting failed."
		const exceptionType = reason.toLowerCase().includes("period")
			? "closed_period"
			: reason.toLowerCase().includes("mapping") || reason.toLowerCase().includes("account")
				? "missing_mapping"
				: reason.toLowerCase().includes("balance")
					? "unbalanced"
					: "posting_error"
		try {
			const [existing] = await this.db
				.select({
					id: journalBatches.id,
					status: journalBatches.status,
					journalEntryId: journalBatches.journalEntryId,
				})
				.from(journalBatches)
				.where(
					and(
						eq(journalBatches.companyId, input.companyId),
						eq(journalBatches.sourceModule, input.sourceModule),
						eq(journalBatches.sourceDocumentType, input.sourceDocumentType),
						eq(journalBatches.sourceRecordId, input.sourceDocumentId)
					)
				)
				.limit(1)
			if (existing) {
				if (existing.journalEntryId || existing.status === "posted") return
				await this.db
					.update(journalBatches)
					.set({
						status: "exception",
						exceptionType,
						exceptionReason: reason,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(journalBatches.id, existing.id),
							isNull(journalBatches.journalEntryId),
							ne(journalBatches.status, "posted")
						)
					)
				return
			}
			const [created] = await this.db
				.insert(journalBatches)
				.values({
					companyId: input.companyId,
					branchId: input.branchId ?? null,
					batchNo: `ERR-${Date.now()}-${Math.floor(Math.random() * 10_000)}`,
					sourceModule: input.sourceModule,
					sourceDocumentType: input.sourceDocumentType,
					sourceRecordId: input.sourceDocumentId,
					sourceReference: input.sourceReference?.trim() || null,
					entryDate: input.entryDate,
					description: input.description,
					status: "exception",
					exceptionType,
					exceptionReason: reason,
					generatedById: input.postedById ?? null,
				})
				.onConflictDoNothing()
				.returning({ id: journalBatches.id })
			if (created) {
				await this.db.insert(journalBatchAuditEvents).values({
					batchId: created.id,
					action: "post_exception",
					detail: reason,
					actorId: input.postedById ?? null,
				})
			}
		} catch {
			// Preserve the original posting error when exception telemetry itself cannot be written.
		}
	}

	private async resolvePrimaryAccountCodes(
		tx: any,
		companyId: string,
		lines: CanonicalJournalLine[]
	): Promise<ResolvedLine[]> {
		const ids = Array.from(
			new Set(lines.map(line => line.primaryAccountId).filter((id): id is number => Boolean(id)))
		)
		const primaryRows = ids.length
			? await tx
					.select({
						id: chartOfAccounts.id,
						companyId: chartOfAccounts.companyId,
						accountCode: chartOfAccounts.accountCode,
						accountName: chartOfAccounts.accountName,
						accountType: chartOfAccounts.accountType,
						normalBalance: chartOfAccounts.normalBalance,
						isActive: chartOfAccounts.isActive,
						isPostingAccount: chartOfAccounts.isPostingAccount,
						status: chartOfAccounts.status,
					})
					.from(chartOfAccounts)
					.where(inArray(chartOfAccounts.id, ids))
			: []
		const primaryById = new Map(
			(primaryRows as Array<(typeof chartOfAccounts)["$inferSelect"]>).map(row => [row.id, row])
		)

		if (primaryRows.length !== ids.length)
			throw new BadRequestException("A primary posting account is unavailable.")

		for (const row of primaryRows as Array<(typeof chartOfAccounts)["$inferSelect"]>) {
			if (
				row.companyId !== companyId ||
				!row.isActive ||
				!row.isPostingAccount ||
				(row.status !== null && row.status !== undefined && row.status !== "active")
			) {
				throw new BadRequestException(
					`Account ${row.accountCode} is not an active posting account for this company.`
				)
			}
		}

		const companyRows: Array<(typeof chartOfAccounts)["$inferSelect"]> = await tx
			.select()
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true)
				)
			)
		const ownedCodes = new Set(
			companyRows
				.filter(
					row =>
						row.isActive &&
						row.isPostingAccount &&
						(row.status === null || row.status === undefined || row.status === "active")
				)
				.map(row => row.accountCode)
		)
		const resolvedLines = lines.map(line => {
			const accountCode =
				line.accountCode?.trim() || primaryById.get(line.primaryAccountId ?? -1)?.accountCode
			if (!accountCode || !ownedCodes.has(accountCode)) {
				throw new BadRequestException(
					"Every canonical posting line requires an active company-owned posting account."
				)
			}
			if (
				line.primaryAccountId &&
				primaryById.get(line.primaryAccountId)?.accountCode !== accountCode
			) {
				throw new BadRequestException(
					"Posting account identity does not match its company mapping."
				)
			}
			return { accountCode, debit: line.debit, credit: line.credit, memo: line.memo }
		})

		if (ids.length) {
			// Initialize the complete company mapping set before a transaction can post
			// both an invoice (AR/revenue) and its collection (cash/AR). One consistent
			// code order prevents the second posting from introducing earlier map locks.
			const companyRows: Array<(typeof chartOfAccounts)["$inferSelect"]> = await tx
				.select({
					accountCode: chartOfAccounts.accountCode,
					accountName: chartOfAccounts.accountName,
					accountType: chartOfAccounts.accountType,
					normalBalance: chartOfAccounts.normalBalance,
					isActive: chartOfAccounts.isActive,
				})
				.from(chartOfAccounts)
				.where(
					and(
						eq(chartOfAccounts.companyId, companyId),
						eq(chartOfAccounts.isActive, true),
						eq(chartOfAccounts.isPostingAccount, true)
					)
				)
				.orderBy(chartOfAccounts.accountCode)
			const orderedRows = [...companyRows].sort((left, right) =>
				left.accountCode < right.accountCode ? -1 : left.accountCode > right.accountCode ? 1 : 0
			)
			if (orderedRows.length) {
				const now = new Date()
				await tx
					.insert(financeChartAccounts)
					.values(
						orderedRows.map(row => ({
							accountCode: row.accountCode,
							title: row.accountName,
							classification: row.accountType,
							normalBalance: row.normalBalance,
							isActive: row.isActive,
							createdAt: now,
							updatedAt: now,
						}))
					)
					.onConflictDoNothing()
			}
		}

		return resolvedLines
	}

	private async ensureFiscalYearPeriods(tx: any, companyId: string, fiscalYear: string) {
		for (let month = 1; month <= 12; month += 1) {
			const date = new Date(Date.UTC(Number(fiscalYear), month - 1, 1))
			const label = date.toLocaleString("en-US", {
				month: "long",
				year: "numeric",
				timeZone: "UTC",
			})
			await tx
				.insert(glPeriods)
				.values({ companyId, fiscalYear, periodNo: month, label, status: "Open" })
				.onConflictDoNothing()
		}
	}
}
