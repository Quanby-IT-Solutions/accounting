import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, ilike, inArray, lte, or } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	trialBalanceAnnotations,
	trialBalanceRunLedgerLines,
	trialBalanceRunLines,
	trialBalanceRuns,
	users,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { buildTrialBalancePdfBase64, buildTrialBalanceXlsxBase64 } from "./trial-balance-document"
import {
	calculateBalances,
	calculateSnapshotLedger,
	cents,
	money,
	reportingDateRange,
	reportingSourceFingerprint,
	type ReportingAccount,
	type ReportingLedgerLine,
} from "./trial-balance.calculation"

type TrialBalanceRunSummary = V1Outputs["trialBalance"]["list"][number]
type TrialBalanceRunDetail = V1Outputs["trialBalance"]["get"]
type TrialBalanceLineOutput = TrialBalanceRunDetail["lines"][number]
type TrialBalanceAnnotationOutput = TrialBalanceRunDetail["annotations"][number]
type TrialBalanceExportOutput = V1Outputs["trialBalance"]["export"]

type TrialBalanceListInput = NonNullable<V1Inputs["trialBalance"]["list"]>
type TrialBalanceGenerateInput = V1Inputs["trialBalance"]["generate"]
type TrialBalanceReviewInput = V1Inputs["trialBalance"]["review"]
type TrialBalanceAnnotationInput = V1Inputs["trialBalance"]["annotate"]
type TrialBalanceExportInput = V1Inputs["trialBalance"]["export"]

type TrialBalanceRunRow = typeof trialBalanceRuns.$inferSelect
type TrialBalanceLineRow = typeof trialBalanceRunLines.$inferSelect
type TrialBalanceAnnotationRow = typeof trialBalanceAnnotations.$inferSelect
type ReadDatabase = Pick<DBClient, "select">

function toMoney(value: string | number | null | undefined) {
	return money(cents(String(value ?? "0")))
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function toDateString(value: Date) {
	return new Date(value.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function normalizeStatus(value: string): TrialBalanceRunSummary["status"] {
	if (value === "variance" || value === "reviewed" || value === "final") return value
	return "generated"
}

function normalizeMode(value: string): TrialBalanceRunSummary["mode"] {
	return value === "official" ? "official" : "draft"
}

function normalizeExportFormat(value: string | null): TrialBalanceRunSummary["exportFormat"] {
	if (value === "csv" || value === "pdf" || value === "xlsx") return value
	return null
}

function csvValue(value: string | number | null | undefined) {
	const raw = String(value ?? "")
	// Spreadsheet programs must treat account names and other labels as text.
	const text = /^[=+@\t\r-]/.test(raw) && !/^-?\d+(?:\.\d+)?$/.test(raw) ? `'${raw}` : raw
	if (!/[",\r\n]/.test(text)) return text
	return `"${text.replaceAll('"', '""')}"`
}

@Injectable()
export class TrialBalanceService {
	private readonly db = createDBClient()

	async list(input: TrialBalanceListInput, actorId?: string): Promise<TrialBalanceRunSummary[]> {
		const search = input.search?.trim()
		const companyId = await this.resolveCompanyId(input.companyId, actorId)
		const conditions = [
			eq(trialBalanceRuns.companyId, companyId),
			input.periodId ? eq(trialBalanceRuns.periodId, input.periodId) : undefined,
			input.fiscalYear ? eq(trialBalanceRuns.fiscalYear, input.fiscalYear) : undefined,
			input.reportScope ? eq(trialBalanceRuns.reportScope, input.reportScope) : undefined,
			input.status ? eq(trialBalanceRuns.status, input.status) : undefined,
			search
				? or(
						ilike(trialBalanceRuns.runNo, `%${search}%`),
						ilike(trialBalanceRuns.fiscalYear, `%${search}%`),
						ilike(trialBalanceRuns.periodLabel, `%${search}%`)
					)
				: undefined,
		].filter(Boolean)

		const query = this.db.select().from(trialBalanceRuns)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(trialBalanceRuns.generatedAt), desc(trialBalanceRuns.id))
				: await query.orderBy(desc(trialBalanceRuns.generatedAt), desc(trialBalanceRuns.id))

		return rows.map(row => this.mapRun(row))
	}

	async get(id: number, actorId?: string): Promise<TrialBalanceRunDetail> {
		const run = await this.getRunRow(id, actorId)
		return this.hydrateRun(run)
	}

	async generate(
		input: TrialBalanceGenerateInput,
		actorId?: string
	): Promise<TrialBalanceRunDetail> {
		const generatedById = await this.resolveUserId(actorId)
		const companyId = await this.resolveCompanyId(input.companyId, generatedById)
		const reportScope = input.reportScope ?? "monthly"
		const mode = input.mode ?? "draft"
		const now = new Date()
		const createdId = await this.db.transaction(
			async tx => {
				const period =
					reportScope === "monthly" ? await this.getPeriodRow(input.periodId!, tx, true) : null
				if (period?.companyId && period.companyId !== companyId)
					throw new BadRequestException(
						"The selected period is outside the active company workspace."
					)
				const fiscalYear = reportScope === "annual" ? input.fiscalYear! : period!.fiscalYear
				const range = this.dateRange(
					fiscalYear,
					reportScope === "monthly" ? period!.periodNo : undefined
				)
				if (mode === "official")
					await this.assertPeriodsClosed(companyId, fiscalYear, reportScope, period?.id ?? null, tx)
				const [company] = await tx
					.select({ name: companies.legalName })
					.from(companies)
					.where(eq(companies.id, companyId))
					.limit(1)
				if (!company) throw new NotFoundException("Company profile not found.")
				const source = await this.reportingSource(companyId, range.end, tx)
				if (mode === "official") this.assertOfficialMappings(source.rows)
				const calculation = calculateBalances(source.accounts, source.rows, range.start, range.end)
				const runNo = `TB-${fiscalYear}-${reportScope === "annual" ? "ANNUAL" : String(period!.periodNo).padStart(2, "0")}-${randomUUID()}`
				const [created] = await tx
					.insert(trialBalanceRuns)
					.values({
						runNo,
						companyId,
						companyName: company.name,
						currencyCode: "PHP",
						reportScope,
						periodId: period?.id ?? null,
						fiscalYear,
						periodLabel:
							reportScope === "annual" ? `Year ended December 31, ${fiscalYear}` : period!.label,
						periodStart: range.start,
						periodEnd: range.end,
						status: calculation.isBalanced ? "generated" : "variance",
						mode,
						totalDebit: calculation.totalDebit,
						totalCredit: calculation.totalCredit,
						variance: calculation.variance,
						isBalanced: calculation.isBalanced,
						sourceEntryCount: calculation.sourceEntryCount,
						sourceLineCount: calculation.sourceLineCount,
						sourceFingerprint: reportingSourceFingerprint(source.accounts, source.rows),
						ledgerSnapshotAvailable: true,
						generatedById,
						generatedAt: now,
						notes: calculation.isBalanced ? null : "Variance detected during generation.",
					})
					.returning({ id: trialBalanceRuns.id })
				if (!created) throw new BadRequestException("Failed to create trial balance run.")
				for (let offset = 0; offset < calculation.lines.length; offset += 500)
					await tx.insert(trialBalanceRunLines).values(
						calculation.lines.slice(offset, offset + 500).map(line => ({
							...line,
							trialBalanceRunId: created.id,
							createdAt: now,
						}))
					)
				const periodRows = source.rows.filter(row => row.entryDate >= range.start)
				// Keep inserts bounded even for large annual books.
				for (let offset = 0; offset < periodRows.length; offset += 500)
					await tx.insert(trialBalanceRunLedgerLines).values(
						periodRows.slice(offset, offset + 500).map(row => ({
							trialBalanceRunId: created.id,
							sourceLineId: row.lineId,
							entryId: row.entryId,
							lineNo: row.lineNo!,
							accountCode: row.accountCode,
							entryDate: row.entryDate,
							referenceNo: row.referenceNo,
							description: row.description,
							sourceModule: row.sourceModule,
							sourceDocumentType: row.sourceDocumentType,
							sourceRecordId: row.sourceRecordId ?? null,
							debitAmount: money(cents(row.debitAmount)),
							creditAmount: money(cents(row.creditAmount)),
						}))
					)
				await this.writeAudit(
					{
						companyId,
						userId: generatedById,
						action: "create",
						entityId: String(created.id),
						activity: `Generated ${reportScope} trial balance ${runNo}`,
						newValues: {
							reportScope,
							totalDebit: calculation.totalDebit,
							totalCredit: calculation.totalCredit,
							variance: calculation.variance,
							sourceEntryCount: calculation.sourceEntryCount,
							sourceLineCount: calculation.sourceLineCount,
						},
					},
					tx
				)
				return created.id
			},
			{ isolationLevel: "repeatable read" }
		)
		return this.get(createdId, generatedById)
	}

	async review(input: TrialBalanceReviewInput, actorId?: string): Promise<TrialBalanceRunDetail> {
		const reviewedById = await this.resolveUserId(actorId)
		await this.db.transaction(async tx => {
			const run = await this.getRunRow(input.id, reviewedById, tx, true)
			if (!run.isBalanced)
				throw new BadRequestException("Trial balance variance must be cleared before review.")
			if (run.status === "final")
				throw new BadRequestException("Final trial balance runs cannot be reviewed again.")
			if (run.ledgerSnapshotAvailable && (await this.isStale(run, tx)))
				throw new BadRequestException(
					"The source ledger or account mapping changed. Regenerate the Trial Balance before review."
				)
			await tx
				.update(trialBalanceRuns)
				.set({ status: "reviewed", reviewedById, reviewedAt: new Date() })
				.where(and(eq(trialBalanceRuns.id, run.id), eq(trialBalanceRuns.companyId, run.companyId)))
			if (input.annotation?.trim())
				await tx.insert(trialBalanceAnnotations).values({
					trialBalanceRunId: run.id,
					userId: reviewedById,
					authorName: await this.getUserName(reviewedById, tx),
					comment: input.annotation.trim(),
					createdAt: new Date(),
					updatedAt: new Date(),
				})
			await this.writeAudit(
				{
					companyId: run.companyId,
					userId: reviewedById,
					action: "update",
					entityId: String(run.id),
					activity: `Reviewed trial balance ${run.runNo ?? this.fallbackRunNo(run)}`,
					newValues: { status: "reviewed", annotation: input.annotation?.trim() ?? null },
				},
				tx
			)
		})
		return this.get(input.id, reviewedById)
	}

	async createAnnotation(
		input: TrialBalanceAnnotationInput,
		actorId?: string
	): Promise<TrialBalanceAnnotationOutput> {
		const userId = await this.resolveUserId(actorId)
		const comment = input.comment.trim()
		if (!comment) throw new BadRequestException("Annotation comment is required.")
		return this.db.transaction(async tx => {
			const run = await this.getRunRow(input.id, userId, tx, true)
			const [created] = await tx
				.insert(trialBalanceAnnotations)
				.values({
					trialBalanceRunId: run.id,
					userId,
					authorName: await this.getUserName(userId, tx),
					comment,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()
			if (!created) throw new BadRequestException("Failed to create trial balance annotation.")
			await this.writeAudit(
				{
					companyId: run.companyId,
					userId,
					action: "update",
					entityId: String(run.id),
					activity: `Annotated trial balance ${run.runNo ?? this.fallbackRunNo(run)}`,
					newValues: { comment },
				},
				tx
			)
			return this.mapAnnotation(created)
		})
	}

	async exportRun(
		input: TrialBalanceExportInput,
		actorId?: string
	): Promise<TrialBalanceExportOutput> {
		const exportedById = await this.resolveUserId(actorId)
		const run = await this.getRunRow(input.id, exportedById)
		const detail = await this.hydrateRun(run)
		const ledgerLines = run.ledgerSnapshotAvailable ? await this.savedLedgerRows(run.id) : []
		const model = {
			...detail,
			status: input.final ? "final" : detail.status,
			ledgerLines: ledgerLines.map(row => ({ ...row, entryDate: toDateString(row.entryDate) })),
		}
		const fileName = this.exportFileName(detail, input.format)
		// Rendering has no database side effects and does not hold locks.
		let content: string
		try {
			content =
				input.format === "csv"
					? this.toCsv(detail)
					: input.format === "xlsx"
						? await buildTrialBalanceXlsxBase64(model)
						: await buildTrialBalancePdfBase64(model)
		} catch (error) {
			// Known precision/reconciliation validation should remain actionable to the
			// caller. Unexpected rendering failures retain their original error type.
			if (error instanceof RangeError) throw new BadRequestException(error.message)
			throw error
		}
		const generatedAt = new Date()
		await this.db.transaction(
			async tx => {
				const current = await this.getRunRow(input.id, exportedById, tx, true)
				if (input.final) {
					if (!current.isBalanced)
						throw new BadRequestException(
							"Final trial balance export is blocked while variance exists."
						)
					if (current.status !== "reviewed" && current.status !== "final")
						throw new BadRequestException("Review the Trial Balance before final export.")
					await this.assertPeriodsClosed(
						current.companyId,
						current.fiscalYear ?? "",
						current.reportScope === "annual" ? "annual" : "monthly",
						current.periodId,
						tx
					)
					if (!current.ledgerSnapshotAvailable || !current.sourceFingerprint)
						throw new BadRequestException(
							"Regenerate this legacy Trial Balance before finalizing it with a verifiable ledger snapshot."
						)
					const source = await this.reportingSource(current.companyId, current.periodEnd, tx)
					this.assertOfficialMappings(source.rows)
					if (
						reportingSourceFingerprint(source.accounts, source.rows) !== current.sourceFingerprint
					)
						throw new BadRequestException(
							"The source ledger or account mapping changed. Regenerate the Trial Balance before finalizing."
						)
				}
				await tx
					.update(trialBalanceRuns)
					.set({
						status: input.final ? "final" : current.status,
						exportedById,
						exportedAt: generatedAt,
						exportFormat: input.format,
						finalizedById: input.final
							? (current.finalizedById ?? exportedById)
							: current.finalizedById,
						finalizedAt: input.final ? (current.finalizedAt ?? generatedAt) : current.finalizedAt,
						outputPath: `/exports/trial-balance/${fileName}`,
					})
					.where(
						and(
							eq(trialBalanceRuns.id, current.id),
							eq(trialBalanceRuns.companyId, current.companyId)
						)
					)
				await this.writeAudit(
					{
						companyId: current.companyId,
						userId: exportedById,
						action: "export",
						entityId: String(current.id),
						activity: `${input.final ? "Final exported" : "Exported"} trial balance ${detail.runNo}`,
						newValues: { format: input.format, final: input.final ?? false, fileName },
					},
					tx
				)
			},
			{ isolationLevel: "repeatable read" }
		)
		return {
			fileName,
			content,
			mimeType:
				input.format === "csv"
					? "text/csv"
					: input.format === "xlsx"
						? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
						: "application/pdf",
			encoding: input.format === "csv" ? "utf8" : "base64",
			rowCount: detail.lines.length,
			generatedAt: generatedAt.toISOString(),
			run: this.mapRun(await this.getRunRow(input.id, exportedById)),
		}
	}

	async ledger(
		input: V1Inputs["trialBalance"]["ledger"],
		actorId?: string
	): Promise<V1Outputs["trialBalance"]["ledger"]> {
		const run = await this.getRunRow(input.runId, actorId)
		return this.db.transaction(
			async tx => {
				const [line] = await tx
					.select()
					.from(trialBalanceRunLines)
					.where(
						and(
							eq(trialBalanceRunLines.id, input.lineId),
							eq(trialBalanceRunLines.trialBalanceRunId, run.id)
						)
					)
					.limit(1)
				if (!line)
					throw new NotFoundException(
						"This account line does not belong to the selected Trial Balance."
					)
				if (line.accountId === null && line.accountCode === "UNKNOWN")
					throw new BadRequestException(
						"This line has no identifiable ledger account. Repair its mapping and regenerate the Trial Balance."
					)
				const allRows = run.ledgerSnapshotAvailable
					? await this.savedLedgerRows(run.id, tx, line.accountCode)
					: []
				let start = run.periodStart
				let end = run.periodEnd
				if (input.month !== undefined) {
					const selected = this.dateRange(
						run.fiscalYear ?? toDateString(run.periodStart).slice(0, 4),
						input.month
					)
					if (selected.start < run.periodStart || selected.end > run.periodEnd)
						throw new BadRequestException("Select a month within this Trial Balance range.")
					start = selected.start
					end = selected.end
				}
				const savedIds = new Map(allRows.map(row => [row.sourceLineId, row.id]))
				const projected = calculateSnapshotLedger(line, allRows, start, end)
				const full = calculateSnapshotLedger(line, allRows, run.periodStart, run.periodEnd)
				const control = cents(line.endingDebit) - cents(line.endingCredit)
				const difference = run.ledgerSnapshotAvailable ? cents(full.endingBalance) - control : null
				const stale = run.ledgerSnapshotAvailable && (await this.isStale(run, tx))
				const issues: string[] = []
				if (!run.ledgerSnapshotAvailable)
					issues.push(
						"This legacy run has no immutable ledger snapshot. Regenerate it to enable ledger drill-down."
					)
				if (stale)
					issues.push(
						"The source ledger or account mapping changed after this snapshot. Saved values have not been changed; regenerate before reporting."
					)
				if (difference !== null && difference !== 0n)
					issues.push("The saved ledger does not reconcile to the Trial Balance control balance.")
				const months = []
				for (let month = 1; month <= 12; month++) {
					const range = this.dateRange(
						run.fiscalYear ?? toDateString(run.periodStart).slice(0, 4),
						month
					)
					if (range.start < run.periodStart || range.end > run.periodEnd) continue
					const values = calculateSnapshotLedger(line, allRows, range.start, range.end)
					months.push({
						month,
						periodStart: toDateString(range.start),
						periodEnd: toDateString(range.end),
						openingBalance: values.beginningBalance,
						debit: values.totalDebit,
						credit: values.totalCredit,
						closingBalance: values.endingBalance,
					})
				}
				return {
					runId: run.id,
					lineId: line.id,
					accountId: line.accountId,
					accountCode: line.accountCode,
					accountName: line.accountName,
					normalBalance: line.normalBalance,
					periodStart: toDateString(start),
					periodEnd: toDateString(end),
					month: input.month ?? null,
					status: !run.ledgerSnapshotAvailable ? "unavailable" : stale ? "stale" : "available",
					issues,
					openingBalance: projected.beginningBalance,
					periodDebit: projected.totalDebit,
					periodCredit: projected.totalCredit,
					closingBalance: projected.endingBalance,
					controlDebit: toMoney(line.endingDebit),
					controlCredit: toMoney(line.endingCredit),
					difference: difference === null ? null : money(difference),
					isReconciled: difference === 0n,
					months: run.ledgerSnapshotAvailable ? months : [],
					entries: projected.lines.map(row => ({
						id: savedIds.get(row.sourceLineId)!,
						sourceLineId: row.sourceLineId,
						entryId: row.entryId,
						date: toDateString(row.entryDate),
						referenceNo: row.referenceNo,
						description: row.description,
						debit: row.debitAmount,
						credit: row.creditAmount,
						runningBalance: row.runningBalance,
						sourceModule: row.sourceModule,
						sourceDocumentType: row.sourceDocumentType,
						sourceRecordId: row.sourceRecordId,
					})),
				}
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
	}

	/** Shared date basis includes posted opening entries and all prior-year movements. */
	async ledgerRows(companyId: string, cutoff: Date, db: ReadDatabase = this.db) {
		return db
			.select({
				primaryAccountId: chartOfAccounts.id,
				lineNo: glJournalEntryLines.lineNo,
				entryStatus: glJournalEntries.status,
				lineId: glJournalEntryLines.id,
				entryId: glJournalEntries.id,
				entryDate: glJournalEntries.entryDate,
				referenceNo: glJournalEntries.referenceNo,
				description: glJournalEntries.description,
				sourceModule: glJournalEntries.sourceModule,
				sourceDocumentType: glJournalEntries.sourceDocumentType,
				sourceRecordId: glJournalEntries.sourceDocumentId,
				accountId: glJournalEntryLines.accountId,
				accountCode: financeChartAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				classification: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.leftJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, glJournalEntries.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode)
				)
			)
			.where(
				and(
					eq(glJournalEntries.companyId, companyId),
					inArray(glJournalEntries.status, ["Posted", "Reversed"]),
					lte(glJournalEntries.entryDate, cutoff)
				)
			)
			.orderBy(
				asc(glJournalEntries.entryDate),
				asc(glJournalEntries.id),
				asc(glJournalEntryLines.lineNo),
				asc(glJournalEntryLines.id)
			)
	}

	private async reportingSource(
		companyId: string,
		cutoff: Date,
		db: ReadDatabase = this.db
	): Promise<{ accounts: ReportingAccount[]; rows: ReportingLedgerLine[] }> {
		const [accounts, rows] = await Promise.all([
			db
				.select({
					accountId: financeChartAccounts.id,
					accountCode: chartOfAccounts.accountCode,
					accountName: chartOfAccounts.accountName,
					classification: chartOfAccounts.accountType,
					normalBalance: chartOfAccounts.normalBalance,
				})
				.from(chartOfAccounts)
				.leftJoin(
					financeChartAccounts,
					eq(financeChartAccounts.accountCode, chartOfAccounts.accountCode)
				)
				.where(eq(chartOfAccounts.companyId, companyId))
				.orderBy(asc(chartOfAccounts.accountCode)),
			this.ledgerRows(companyId, cutoff, db),
		])
		return {
			accounts,
			rows: rows.map(row => ({
				...row,
				accountCode: row.accountCode ?? "UNKNOWN",
				accountName: row.accountName ?? "Unmapped company COA account",
			})),
		}
	}

	private async savedLedgerRows(runId: number, db: ReadDatabase = this.db, accountCode?: string) {
		return db
			.select()
			.from(trialBalanceRunLedgerLines)
			.where(
				and(
					eq(trialBalanceRunLedgerLines.trialBalanceRunId, runId),
					accountCode === undefined
						? undefined
						: eq(trialBalanceRunLedgerLines.accountCode, accountCode)
				)
			)
			.orderBy(
				asc(trialBalanceRunLedgerLines.entryDate),
				asc(trialBalanceRunLedgerLines.entryId),
				asc(trialBalanceRunLedgerLines.lineNo),
				asc(trialBalanceRunLedgerLines.sourceLineId)
			)
	}

	private assertOfficialMappings(rows: ReportingLedgerLine[]) {
		if (
			rows.some(
				row =>
					row.primaryAccountId == null ||
					row.accountCode === "UNKNOWN" ||
					!row.classification ||
					!row.normalBalance
			)
		)
			throw new BadRequestException(
				"Repair unmapped company chart accounts and regenerate the Trial Balance before official or final reporting."
			)
	}

	private async isStale(run: TrialBalanceRunRow, db: ReadDatabase = this.db) {
		if (!run.sourceFingerprint) return true
		const source = await this.reportingSource(run.companyId, run.periodEnd, db)
		return reportingSourceFingerprint(source.accounts, source.rows) !== run.sourceFingerprint
	}

	private async assertPeriodsClosed(
		companyId: string,
		fiscalYear: string,
		scope: string,
		periodId: number | null,
		db: ReadDatabase
	) {
		if (scope !== "annual") {
			if (!periodId)
				throw new BadRequestException("Final trial balance requires a linked GL period.")
			const period = await this.getPeriodRow(periodId, db, true)
			if (period.companyId !== companyId || period.status !== "Closed")
				throw new BadRequestException(
					"Official/final trial balance requires a closed GL period in this company."
				)
			return
		}
		const periods = await db
			.select()
			.from(glPeriods)
			.where(and(eq(glPeriods.companyId, companyId), eq(glPeriods.fiscalYear, fiscalYear)))
			.orderBy(asc(glPeriods.periodNo))
			.for("share")
		const missing = Array.from({ length: 12 }, (_, index) => index + 1).filter(
			month => !periods.some(period => period.periodNo === month && period.status === "Closed")
		)
		if (missing.length)
			throw new BadRequestException(
				`Annual official/final reporting requires all 12 company GL periods to exist and be closed. Missing or open months: ${missing.join(", ")}.`
			)
	}

	private dateRange(fiscalYear: string, month?: number) {
		try {
			return reportingDateRange(fiscalYear, month)
		} catch (error) {
			throw new BadRequestException((error as Error).message)
		}
	}

	private async hydrateRun(row: TrialBalanceRunRow): Promise<TrialBalanceRunDetail> {
		const [lineRows, annotationRows] = await Promise.all([
			this.db
				.select()
				.from(trialBalanceRunLines)
				.where(eq(trialBalanceRunLines.trialBalanceRunId, row.id))
				.orderBy(asc(trialBalanceRunLines.lineNo)),
			this.db
				.select()
				.from(trialBalanceAnnotations)
				.where(eq(trialBalanceAnnotations.trialBalanceRunId, row.id))
				.orderBy(desc(trialBalanceAnnotations.createdAt), desc(trialBalanceAnnotations.id)),
		])

		return {
			...this.mapRun(row),
			lines: lineRows.map(line => this.mapLine(line, row.periodId)),
			annotations: annotationRows.map(annotation => this.mapAnnotation(annotation)),
		}
	}

	private mapRun(row: TrialBalanceRunRow): TrialBalanceRunSummary {
		return {
			id: row.id,
			runNo: row.runNo ?? this.fallbackRunNo(row),
			companyId: row.companyId,
			companyName: row.companyName ?? "Company",
			currencyCode: row.currencyCode ?? "PHP",
			reportScope: row.reportScope === "annual" ? "annual" : "monthly",
			ledgerSnapshotAvailable: row.ledgerSnapshotAvailable ?? false,
			periodId: row.periodId,
			fiscalYear: row.fiscalYear,
			periodLabel: row.periodLabel,
			periodStart: toDateString(row.periodStart),
			periodEnd: toDateString(row.periodEnd),
			status: normalizeStatus(row.status),
			mode: normalizeMode(row.mode),
			totalDebit: toMoney(row.totalDebit),
			totalCredit: toMoney(row.totalCredit),
			variance: toMoney(row.variance),
			isBalanced: row.isBalanced,
			sourceEntryCount: row.sourceEntryCount,
			sourceLineCount: row.sourceLineCount,
			generatedById: row.generatedById,
			generatedAt: row.generatedAt.toISOString(),
			reviewedById: row.reviewedById,
			reviewedAt: toTimestamp(row.reviewedAt),
			exportedById: row.exportedById,
			exportedAt: toTimestamp(row.exportedAt),
			exportFormat: normalizeExportFormat(row.exportFormat),
			finalizedById: row.finalizedById,
			finalizedAt: toTimestamp(row.finalizedAt),
			outputPath: row.outputPath,
			notes: row.notes,
		}
	}

	private mapLine(row: TrialBalanceLineRow, periodId: number | null): TrialBalanceLineOutput {
		return {
			id: row.id,
			lineNo: row.lineNo,
			accountId: row.accountId,
			accountCode: row.accountCode,
			accountName: row.accountName,
			classification: row.classification,
			normalBalance: row.normalBalance,
			beginningBalance: toMoney(row.beginningBalance),
			beginningBalanceSide:
				row.beginningBalanceSide === "debit" || row.beginningBalanceSide === "credit"
					? row.beginningBalanceSide
					: "zero",
			periodDebit: toMoney(row.periodDebit),
			periodCredit: toMoney(row.periodCredit),
			endingDebit: toMoney(row.endingDebit),
			endingCredit: toMoney(row.endingCredit),
			variance: toMoney(row.variance),
			ledgerDrillDown: {
				accountId: row.accountId,
				periodId,
			},
		}
	}

	private mapAnnotation(row: TrialBalanceAnnotationRow): TrialBalanceAnnotationOutput {
		return {
			id: row.id,
			trialBalanceRunId: row.trialBalanceRunId,
			userId: row.userId,
			authorName: row.authorName,
			comment: row.comment,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async getRunRow(id: number, actorId?: string, db: ReadDatabase = this.db, lock = false) {
		const companyId = await this.resolveCompanyId(undefined, actorId, db)
		const query = db
			.select()
			.from(trialBalanceRuns)
			.where(and(eq(trialBalanceRuns.id, id), eq(trialBalanceRuns.companyId, companyId)))
			.limit(1)
		const [row] = lock ? await query.for("update") : await query
		if (!row) throw new NotFoundException(`Trial balance run #${id} not found.`)
		return row
	}

	private async getPeriodRow(id: number, db: ReadDatabase = this.db, lock = false) {
		const query = db.select().from(glPeriods).where(eq(glPeriods.id, id)).limit(1)
		const [row] = lock ? await query.for("share") : await query
		if (!row) throw new NotFoundException(`GL period #${id} not found.`)
		return row
	}

	private async resolveCompanyId(
		preferredId?: string,
		actorId?: string,
		db: ReadDatabase = this.db
	) {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId) {
			if (preferredId?.trim() && preferredId.trim() !== scoped.companyId)
				throw new BadRequestException("The requested company is outside the active workspace.")
			return scoped.companyId
		}
		if (actorId) {
			const [actor] = await db
				.select({ companyId: users.companyId })
				.from(users)
				.where(eq(users.id, actorId))
				.limit(1)
			if (actor?.companyId) {
				if (preferredId?.trim() && preferredId.trim() !== actor.companyId) {
					throw new BadRequestException("The requested company is outside the active workspace.")
				}
				return actor.companyId
			}
		}

		throw new BadRequestException("The active user is not assigned to a company workspace.")
	}

	private async resolveUserId(actorId?: string) {
		if (!actorId?.trim()) throw new BadRequestException("An authenticated actor is required.")
		const [user] = await this.db
			.select({ id: users.id })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!user) throw new BadRequestException("The authenticated actor is unavailable.")
		return user.id
	}

	private async getUserName(userId: string, db: ReadDatabase = this.db) {
		const [user] = await db
			.select({ name: users.name, fullname: users.fullname })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1)
		return user?.name || user?.fullname || null
	}

	private fallbackRunNo(row: Pick<TrialBalanceRunRow, "id">) {
		return `TB-${String(row.id).padStart(6, "0")}`
	}

	private exportFileName(detail: TrialBalanceRunDetail, format: "csv" | "pdf" | "xlsx") {
		const safe = (value: string) =>
			value
				.slice(0, 100)
				.replace(/[^A-Za-z0-9_-]+/g, "-")
				.replace(/^-+|-+$/g, "")
		return `${safe(detail.companyName) || "Company"}-${detail.reportScope}-${safe(detail.fiscalYear ?? "period")}-${safe(detail.runNo)}.${format}`
	}

	private toCsv(detail: TrialBalanceRunDetail) {
		const rows: Array<Array<string | number>> = [
			[detail.companyName, detail.currencyCode],
			[
				detail.reportScope === "annual" ? "ANNUAL TRIAL BALANCE" : "TRIAL BALANCE",
				detail.periodStart,
				detail.periodEnd,
			],
			["Run", detail.runNo],
			["Account Code", "Account Name", "Debit", "Credit"],
			...detail.lines.map(line => [
				line.accountCode,
				line.accountName,
				toMoney(line.endingDebit),
				toMoney(line.endingCredit),
			]),
			["TOTAL", "", detail.totalDebit, detail.totalCredit],
			["DIFFERENCE", "", detail.variance, ""],
		]
		return rows.map(row => row.map(csvValue).join(",")).join("\r\n")
	}

	private async writeAudit(
		input: {
			companyId: string
			userId: string | null
			action: "create" | "update" | "export"
			entityId: string
			activity: string
			newValues?: Record<string, unknown>
		},
		db: Pick<DBClient, "insert" | "select"> = this.db
	) {
		await db.insert(auditLogs).values({
			companyId: input.companyId,
			userId: input.userId,
			userName: input.userId ? await this.getUserName(input.userId, db) : null,
			action: input.action,
			module: "trial_balance",
			entityName: "trial_balance_run",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.newValues ?? null,
			createdAt: new Date(),
		})
	}
}
