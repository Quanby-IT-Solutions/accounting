import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	financialStatementAnnotations,
	financialStatementLines,
	financialStatementRuns,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	trialBalanceRuns,
	users,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	buildFinancialStatementCsv,
	buildFinancialStatementPdfBase64,
	buildFinancialStatementXlsxBase64,
	statementDocumentFileName,
	statementDocumentMime,
	type StatementDocumentModel,
} from "./financial-statement-document"

type FinancialStatementRunSummary = V1Outputs["financialStatements"]["list"][number]
type FinancialStatementRunDetail = V1Outputs["financialStatements"]["get"]
type FinancialStatementLineOutput = FinancialStatementRunDetail["lines"][number]
type FinancialStatementAnnotationOutput = FinancialStatementRunDetail["annotations"][number]
type FinancialStatementExportOutput = V1Outputs["financialStatements"]["export"]
type StatementType = FinancialStatementRunSummary["statementType"]

type ListInput = NonNullable<V1Inputs["financialStatements"]["list"]>
type GenerateInput = V1Inputs["financialStatements"]["generate"]
type ReviewInput = V1Inputs["financialStatements"]["review"]
type ApproveInput = V1Inputs["financialStatements"]["approve"]
type ReopenInput = V1Inputs["financialStatements"]["reopen"]
type ArchiveInput = V1Inputs["financialStatements"]["archive"]
type AnnotationInput = V1Inputs["financialStatements"]["annotate"]
type ExportInput = V1Inputs["financialStatements"]["export"]

type RunRow = typeof financialStatementRuns.$inferSelect
type LineRow = typeof financialStatementLines.$inferSelect
type AnnotationRow = typeof financialStatementAnnotations.$inferSelect
type PeriodRow = typeof glPeriods.$inferSelect

type AccountBalance = {
	accountId: number | null
	accountCode: string
	accountName: string
	classification: string | null
	normalBalance: "debit" | "credit" | null
	beginningNet: number
	periodDebit: number
	periodCredit: number
	endingNet: number
}

type BalanceResult = {
	accounts: AccountBalance[]
	totalDebit: number
	totalCredit: number
	variance: number
	sourceEntryCount: number
	sourceLineCount: number
}

type LineSnapshot = {
	section: string
	label: string
	accountId: number | null
	accountCode: string | null
	classification: string | null
	normalBalance: "debit" | "credit" | null
	amount: number
	comparativeAmount: number
	isSubtotal: boolean
	isTotal: boolean
}

type StatementBuild = {
	lines: LineSnapshot[]
	netAmount: number
	comparativeNetAmount: number
}

const BALANCE_TOLERANCE = 0.009

const STATEMENT_LABELS: Record<StatementType, string> = {
	income_statement: "Income Statement",
	balance_sheet: "Balance Sheet",
	cash_flow: "Cash Flow Statement",
	retained_earnings: "Statement of Retained Earnings",
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function toMoney(value: string | number | null | undefined) {
	return round2(toNumber(value)).toFixed(2)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function toDateString(value: Date) {
	return value.toISOString().slice(0, 10)
}

function inferNormalBalance(classification: string | null): "debit" | "credit" | null {
	const normalized = classification?.trim().toLowerCase()
	if (!normalized) return null
	if (["asset", "expense", "contra_income", "contra income"].includes(normalized)) return "debit"
	if (["contra_asset", "contra asset"].includes(normalized)) return "credit"
	if (["liability", "equity", "income", "revenue"].includes(normalized)) return "credit"
	return null
}

function classificationGroup(
	classification: string | null
): "asset" | "liability" | "equity" | "income" | "expense" | null {
	const normalized = classification?.trim().toLowerCase()
	if (!normalized) return null
	if (["asset", "contra_asset", "contra asset"].includes(normalized)) return "asset"
	if (normalized === "liability") return "liability"
	if (normalized === "equity") return "equity"
	if (["income", "revenue", "contra_income", "contra income"].includes(normalized)) return "income"
	if (normalized === "expense") return "expense"
	return null
}

function isCashAccount(account: AccountBalance) {
	if (classificationGroup(account.classification) !== "asset") return false
	const haystack = `${account.accountCode} ${account.accountName}`.toLowerCase()
	return haystack.includes("cash") || haystack.includes("bank")
}

function normalizeStatus(value: string): FinancialStatementRunSummary["status"] {
	if (["draft", "generated", "reviewed", "approved", "exported", "archived"].includes(value)) {
		return value as FinancialStatementRunSummary["status"]
	}
	return "generated"
}

function normalizeStatementType(value: string): StatementType {
	if (["income_statement", "balance_sheet", "cash_flow", "retained_earnings"].includes(value)) {
		return value as StatementType
	}
	return "income_statement"
}

function normalizeExportFormat(value: string | null): FinancialStatementRunSummary["exportFormat"] {
	if (value === "csv" || value === "xlsx" || value === "pdf") return value
	return null
}

@Injectable()
export class FinancialStatementsService {
	private readonly db = createDBClient()

	async list(input: ListInput, actorId: string): Promise<FinancialStatementRunSummary[]> {
		const actorCompanyId = await this.resolveActorCompanyId(actorId)
		if (input.companyId && input.companyId !== actorCompanyId) {
			throw new BadRequestException("The requested company is outside the authenticated workspace.")
		}
		const search = input.search?.trim()
		const conditions = [
			eq(financialStatementRuns.companyId, actorCompanyId),
			input.statementType
				? eq(financialStatementRuns.statementType, input.statementType)
				: undefined,
			input.periodId ? eq(financialStatementRuns.periodId, input.periodId) : undefined,
			input.fiscalYear ? eq(financialStatementRuns.fiscalYear, input.fiscalYear) : undefined,
			input.status ? eq(financialStatementRuns.status, input.status) : undefined,
			search
				? or(
						ilike(financialStatementRuns.runNo, `%${search}%`),
						ilike(financialStatementRuns.fiscalYear, `%${search}%`),
						ilike(financialStatementRuns.periodLabel, `%${search}%`)
					)
				: undefined,
		].filter(Boolean)

		const query = this.db.select().from(financialStatementRuns)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(financialStatementRuns.generatedAt), desc(financialStatementRuns.id))
				: await query.orderBy(
						desc(financialStatementRuns.generatedAt),
						desc(financialStatementRuns.id)
					)

		return rows.map(row => this.mapRun(row))
	}

	async get(id: number, actorId?: string): Promise<FinancialStatementRunDetail> {
		const run = await this.getRunRow(id, actorId)
		return this.hydrateRun(run)
	}

	async generate(
		input: GenerateInput,
		defaultGeneratedById?: string
	): Promise<FinancialStatementRunDetail> {
		this.assertDistinctComparativePeriod(input.periodId, input.comparativePeriodId)
		const statementType = input.statementType
		const period = await this.getPeriodRow(input.periodId)

		let comparativePeriod: PeriodRow | null = null
		if (input.comparativePeriodId) {
			comparativePeriod = await this.getPeriodRow(input.comparativePeriodId)
		}

		const companyId = await this.resolveActorCompanyId(defaultGeneratedById)
		if (input.companyId && input.companyId !== companyId) {
			throw new BadRequestException("The requested company is outside the authenticated workspace.")
		}
		if (period.companyId && period.companyId !== companyId) {
			throw new BadRequestException(
				"The selected period is outside the authenticated company workspace."
			)
		}
		if (comparativePeriod?.companyId && comparativePeriod.companyId !== companyId) {
			throw new BadRequestException(
				"The comparative period is outside the authenticated company workspace."
			)
		}
		const generatedById = await this.resolveUserId(defaultGeneratedById ?? input.generatedById)

		const currentBalances = await this.computeBalances(period, companyId)
		if (currentBalances.accounts.length === 0) {
			throw new BadRequestException(
				"No posted ledger balances are available for the selected period."
			)
		}
		if (!currentBalances.accounts.some(account => classificationGroup(account.classification))) {
			throw new BadRequestException(
				"Required chart account classifications are missing; cannot map ledger balances to statement sections."
			)
		}

		const comparativeBalances = comparativePeriod
			? await this.computeBalances(comparativePeriod, companyId)
			: null
		const build = this.buildStatement(statementType, currentBalances, comparativeBalances)

		const isBalanced = Math.abs(currentBalances.variance) <= BALANCE_TOLERANCE
		const linkedTrialBalance = await this.findTrialBalanceRun(companyId, period.id)
		const periodRange = this.periodDateRange(period)
		const runNo = await this.generateRunNo(statementType, period)
		const now = new Date()

		const createdId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(financialStatementRuns)
				.values({
					runNo,
					companyId,
					statementType,
					periodId: period.id,
					fiscalYear: period.fiscalYear,
					periodLabel: period.label,
					periodStart: periodRange.start,
					periodEnd: periodRange.end,
					isComparative: Boolean(comparativePeriod),
					comparativePeriodId: comparativePeriod?.id ?? null,
					comparativeFiscalYear: comparativePeriod?.fiscalYear ?? null,
					comparativePeriodLabel: comparativePeriod?.label ?? null,
					status: "generated",
					trialBalanceRunId: linkedTrialBalance?.id ?? null,
					trialBalanceVariance: toMoney(currentBalances.variance),
					isTrialBalanceBalanced: isBalanced,
					netAmount: toMoney(build.netAmount),
					comparativeNetAmount: toMoney(build.comparativeNetAmount),
					sourceEntryCount: currentBalances.sourceEntryCount,
					sourceLineCount: currentBalances.sourceLineCount,
					notes: isBalanced ? null : "Source trial balance is out of balance.",
					generatedById,
					generatedAt: now,
					updatedAt: now,
				})
				.returning({ id: financialStatementRuns.id })

			if (!created) throw new BadRequestException("Failed to create financial statement run.")

			if (build.lines.length > 0) {
				await tx.insert(financialStatementLines).values(
					build.lines.map((line, index) => ({
						financialStatementRunId: created.id,
						lineNo: index + 1,
						section: line.section,
						label: line.label,
						accountId: line.accountId,
						accountCode: line.accountCode,
						classification: line.classification,
						normalBalance: line.normalBalance,
						amount: toMoney(line.amount),
						comparativeAmount: toMoney(line.comparativeAmount),
						variance: toMoney(line.amount - line.comparativeAmount),
						isSubtotal: line.isSubtotal,
						isTotal: line.isTotal,
						createdAt: now,
					}))
				)
			}

			return created.id
		})

		const detail = await this.get(createdId, defaultGeneratedById)
		await this.writeAudit({
			companyId,
			userId: generatedById,
			action: "create",
			entityId: String(createdId),
			activity: `Generated ${STATEMENT_LABELS[statementType]} ${detail.runNo} for ${detail.periodLabel ?? period.label}`,
			newValues: {
				statementType,
				netAmount: detail.netAmount,
				isTrialBalanceBalanced: detail.isTrialBalanceBalanced,
			},
		})

		return detail
	}

	async review(
		input: ReviewInput,
		defaultReviewedById?: string
	): Promise<FinancialStatementRunDetail> {
		const run = await this.getRunRow(input.id, defaultReviewedById)
		this.assertActive(run)
		if (run.status === "approved" || run.status === "exported") {
			throw new BadRequestException("Approved statements cannot be reviewed again; reopen first.")
		}

		const reviewedById = await this.resolveUserId(defaultReviewedById ?? input.reviewedById)
		await this.db
			.update(financialStatementRuns)
			.set({ status: "reviewed", reviewedById, reviewedAt: new Date(), updatedAt: new Date() })
			.where(eq(financialStatementRuns.id, input.id))

		if (input.annotation?.trim()) {
			await this.createAnnotation(
				{ id: input.id, userId: reviewedById ?? undefined, comment: input.annotation },
				reviewedById ?? undefined
			)
		}

		await this.writeAudit({
			companyId: run.companyId,
			userId: reviewedById,
			action: "update",
			entityId: String(run.id),
			activity: `Reviewed financial statement ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { status: "reviewed" },
		})

		return this.get(input.id, defaultReviewedById)
	}

	async approve(
		input: ApproveInput,
		defaultApprovedById?: string
	): Promise<FinancialStatementRunDetail> {
		const run = await this.getRunRow(input.id, defaultApprovedById)
		this.assertActive(run)

		if (!run.isTrialBalanceBalanced) {
			await this.writeAudit({
				companyId: run.companyId,
				userId: await this.resolveUserId(defaultApprovedById ?? input.approvedById),
				action: "update",
				entityId: String(run.id),
				activity: `Blocked approval of ${run.runNo ?? this.fallbackRunNo(run)} — source trial balance is out of balance`,
				newValues: { trialBalanceVariance: toMoney(run.trialBalanceVariance) },
			})
			throw new BadRequestException(
				"Approval is blocked because the source trial balance is out of balance."
			)
		}
		if (run.status === "exported") {
			throw new BadRequestException("Exported statements are already approved.")
		}

		const approvedById = await this.resolveUserId(defaultApprovedById ?? input.approvedById)
		await this.db
			.update(financialStatementRuns)
			.set({ status: "approved", approvedById, approvedAt: new Date(), updatedAt: new Date() })
			.where(eq(financialStatementRuns.id, input.id))

		if (input.annotation?.trim()) {
			await this.createAnnotation(
				{ id: input.id, userId: approvedById ?? undefined, comment: input.annotation },
				approvedById ?? undefined
			)
		}

		await this.writeAudit({
			companyId: run.companyId,
			userId: approvedById,
			action: "update",
			entityId: String(run.id),
			activity: `Approved financial statement ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { status: "approved" },
		})

		return this.get(input.id, defaultApprovedById)
	}

	async reopen(input: ReopenInput, defaultUserId?: string): Promise<FinancialStatementRunDetail> {
		const run = await this.getRunRow(input.id, defaultUserId)
		if (run.status === "archived") {
			throw new BadRequestException("Archived statements cannot be reopened.")
		}
		const reason = input.reason.trim()
		if (!reason)
			throw new BadRequestException("A reason is required to reopen or amend a statement.")

		const userId = await this.resolveUserId(defaultUserId ?? input.userId)
		const mode = input.mode ?? "reopen"
		await this.db
			.update(financialStatementRuns)
			.set({
				status: mode === "amend" ? "generated" : "draft",
				reopenReason: mode === "reopen" ? reason : run.reopenReason,
				amendReason: mode === "amend" ? reason : run.amendReason,
				approvedById: null,
				approvedAt: null,
				updatedAt: new Date(),
			})
			.where(eq(financialStatementRuns.id, input.id))

		await this.createAnnotation(
			{ id: input.id, userId: userId ?? undefined, comment: `[${mode}] ${reason}` },
			userId ?? undefined
		)

		await this.writeAudit({
			companyId: run.companyId,
			userId,
			action: "update",
			entityId: String(run.id),
			activity: `${mode === "amend" ? "Amended" : "Reopened"} financial statement ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { mode, reason },
		})

		return this.get(input.id, defaultUserId)
	}

	async archive(input: ArchiveInput, defaultUserId?: string): Promise<FinancialStatementRunDetail> {
		const run = await this.getRunRow(input.id, defaultUserId)
		if (run.status === "archived") return this.hydrateRun(run)

		const userId = await this.resolveUserId(defaultUserId ?? input.userId)
		await this.db
			.update(financialStatementRuns)
			.set({
				status: "archived",
				archivedById: userId,
				archivedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(financialStatementRuns.id, input.id))

		await this.writeAudit({
			companyId: run.companyId,
			userId,
			action: "update",
			entityId: String(run.id),
			activity: `Archived financial statement ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { status: "archived" },
		})

		return this.get(input.id, defaultUserId)
	}

	async createAnnotation(
		input: AnnotationInput,
		defaultUserId?: string
	): Promise<FinancialStatementAnnotationOutput> {
		const run = await this.getRunRow(input.id, defaultUserId)
		const userId = await this.resolveUserId(defaultUserId ?? input.userId)
		const comment = input.comment.trim()
		if (!comment) throw new BadRequestException("Annotation comment is required.")

		const [created] = await this.db
			.insert(financialStatementAnnotations)
			.values({
				financialStatementRunId: input.id,
				userId,
				authorName: userId ? await this.getUserName(userId) : null,
				comment,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create financial statement annotation.")

		await this.writeAudit({
			companyId: run.companyId,
			userId,
			action: "update",
			entityId: String(run.id),
			activity: `Annotated financial statement ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { comment },
		})

		return this.mapAnnotation(created)
	}

	async exportRun(
		input: ExportInput,
		defaultExportedById?: string
	): Promise<FinancialStatementExportOutput> {
		const run = await this.getRunRow(input.id, defaultExportedById)
		if (run.status === "archived") {
			throw new BadRequestException("Archived financial statements cannot be exported.")
		}
		const detail = await this.hydrateRun(run)
		const exportedById = await this.resolveUserId(defaultExportedById ?? input.exportedById)
		const exportContent = await this.buildExportContent(detail)
		const fileName = statementDocumentFileName(detail.runNo, input.format)
		const payload = exportContent[input.format]
		const generatedAt = new Date()

		await this.db
			.update(financialStatementRuns)
			.set({
				status: "exported",
				exportedById,
				exportedAt: generatedAt,
				exportFormat: input.format,
				outputPath: `/exports/financial-statements/${fileName}`,
				updatedAt: generatedAt,
			})
			.where(eq(financialStatementRuns.id, input.id))

		const updatedRun = await this.getRunRow(input.id, defaultExportedById)
		await this.writeAudit({
			companyId: run.companyId,
			userId: exportedById,
			action: "export",
			entityId: String(run.id),
			activity: `Exported financial statement ${detail.runNo} (${input.format.toUpperCase()})`,
			newValues: { format: input.format, fileName },
		})

		return {
			fileName,
			mimeType: payload.mimeType,
			encoding: payload.encoding,
			content: payload.content,
			rowCount: detail.lines.length,
			generatedAt: generatedAt.toISOString(),
			run: this.mapRun(updatedRun),
		}
	}

	async previewExport(
		input: ExportInput,
		defaultExportedById?: string
	): Promise<FinancialStatementExportOutput> {
		const run = await this.getRunRow(input.id, defaultExportedById)
		if (run.status === "archived") {
			throw new BadRequestException("Archived financial statements cannot be previewed for export.")
		}
		const detail = await this.hydrateRun(run)
		const exportContent = await this.buildExportContent(detail)
		const fileName = statementDocumentFileName(detail.runNo, input.format)
		const payload = exportContent[input.format]
		return {
			fileName,
			mimeType: payload.mimeType,
			encoding: payload.encoding,
			content: payload.content,
			rowCount: detail.lines.length,
			generatedAt: new Date().toISOString(),
			run: this.mapRun(run),
		}
	}

	async preview(
		input: GenerateInput,
		defaultGeneratedById?: string
	): Promise<V1Outputs["financialStatements"]["preview"]> {
		this.assertDistinctComparativePeriod(input.periodId, input.comparativePeriodId)
		const statementType = input.statementType
		const period = await this.getPeriodRow(input.periodId)

		let comparativePeriod: PeriodRow | null = null
		if (input.comparativePeriodId) {
			comparativePeriod = await this.getPeriodRow(input.comparativePeriodId)
		}

		const companyId = await this.resolveActorCompanyId(defaultGeneratedById)
		if (input.companyId && input.companyId !== companyId) {
			throw new BadRequestException("The requested company is outside the authenticated workspace.")
		}
		if (period.companyId && period.companyId !== companyId) {
			throw new BadRequestException(
				"The selected period is outside the authenticated company workspace."
			)
		}
		if (comparativePeriod?.companyId && comparativePeriod.companyId !== companyId) {
			throw new BadRequestException(
				"The comparative period is outside the authenticated company workspace."
			)
		}

		const currentBalances = await this.computeBalances(period, companyId)
		if (currentBalances.accounts.length === 0) {
			throw new BadRequestException(
				"No posted ledger balances are available for the selected period."
			)
		}
		if (!currentBalances.accounts.some(account => classificationGroup(account.classification))) {
			throw new BadRequestException(
				"Required chart account classifications are missing; cannot map ledger balances to statement sections."
			)
		}

		const comparativeBalances = comparativePeriod
			? await this.computeBalances(comparativePeriod, companyId)
			: null
		const build = this.buildStatement(statementType, currentBalances, comparativeBalances)
		const isBalanced = Math.abs(currentBalances.variance) <= BALANCE_TOLERANCE
		const periodRange = this.periodDateRange(period)

		return {
			statementType,
			periodId: period.id,
			fiscalYear: period.fiscalYear,
			periodLabel: period.label,
			periodStart: toDateString(periodRange.start),
			periodEnd: toDateString(periodRange.end),
			isComparative: Boolean(comparativePeriod),
			comparativePeriodId: comparativePeriod?.id ?? null,
			comparativeFiscalYear: comparativePeriod?.fiscalYear ?? null,
			comparativePeriodLabel: comparativePeriod?.label ?? null,
			trialBalanceVariance: toMoney(currentBalances.variance),
			isTrialBalanceBalanced: isBalanced,
			netAmount: toMoney(build.netAmount),
			comparativeNetAmount: toMoney(build.comparativeNetAmount),
			sourceEntryCount: currentBalances.sourceEntryCount,
			sourceLineCount: currentBalances.sourceLineCount,
			lines: build.lines.map((line, index) => ({
				lineNo: index + 1,
				section: line.section,
				label: line.label,
				accountId: line.accountId,
				accountCode: line.accountCode,
				classification: line.classification,
				normalBalance: line.normalBalance,
				amount: toMoney(line.amount),
				comparativeAmount: toMoney(line.comparativeAmount),
				variance: toMoney(line.amount - line.comparativeAmount),
				isSubtotal: line.isSubtotal,
				isTotal: line.isTotal,
			})),
		}
	}

	async previewDocument(
		input: V1Inputs["financialStatements"]["previewDocument"],
		defaultGeneratedById?: string
	): Promise<V1Outputs["financialStatements"]["previewDocument"]> {
		const preview = await this.preview(input, defaultGeneratedById)
		const companyId = await this.resolveActorCompanyId(defaultGeneratedById ?? input.generatedById)
		const company = await this.getCompanyHeading(companyId)
		const model: StatementDocumentModel = {
			companyName: company.legalName,
			tradeName: company.tradeName,
			tin: company.tin,
			businessAddress: company.businessAddress,
			statementTitle: STATEMENT_LABELS[preview.statementType],
			runNo: `PREVIEW-${preview.statementType.replaceAll("_", "-").toUpperCase()}`,
			status: "preview",
			periodLabel: preview.periodLabel ?? `${preview.periodStart} to ${preview.periodEnd}`,
			comparativePeriodLabel: preview.comparativePeriodLabel,
			isComparative: preview.isComparative,
			generatedAtLabel: new Date().toLocaleString("en-PH", {
				dateStyle: "medium",
				timeStyle: "short",
			}),
			currencyCode: "PHP",
			lines: preview.lines.map(line => ({
				section: line.section,
				label: line.label,
				amount: line.amount,
				comparativeAmount: line.comparativeAmount,
				variance: line.variance,
				isSubtotal: line.isSubtotal,
				isTotal: line.isTotal,
			})),
			netAmount: preview.netAmount,
		}

		const content =
			input.format === "pdf"
				? await buildFinancialStatementPdfBase64(model)
				: await buildFinancialStatementXlsxBase64(model)

		return {
			fileName: statementDocumentFileName(model.runNo, input.format),
			mimeType: statementDocumentMime(input.format),
			encoding: "base64",
			content,
			rowCount: preview.lines.length,
			generatedAt: new Date().toISOString(),
			format: input.format,
			statementType: preview.statementType,
			periodLabel: preview.periodLabel,
			comparativePeriodLabel: preview.comparativePeriodLabel,
			isComparative: preview.isComparative,
			netAmount: preview.netAmount,
			isTrialBalanceBalanced: preview.isTrialBalanceBalanced,
			trialBalanceVariance: preview.trialBalanceVariance,
			sourceEntryCount: preview.sourceEntryCount,
			sourceLineCount: preview.sourceLineCount,
		}
	}

	private assertDistinctComparativePeriod(periodId: number, comparativePeriodId?: number) {
		if (typeof comparativePeriodId === "number" && comparativePeriodId === periodId) {
			throw new BadRequestException(
				"Comparative period must be different from the reporting period."
			)
		}
	}

	// ── Balance computation ────────────────────────────────────────────────

	private async computeBalances(period: PeriodRow, companyId: string): Promise<BalanceResult> {
		const periodRows = await this.db
			.select()
			.from(glPeriods)
			.where(
				and(
					eq(glPeriods.fiscalYear, period.fiscalYear),
					or(eq(glPeriods.companyId, companyId), isNull(glPeriods.companyId))
				)
			)
			.orderBy(asc(glPeriods.periodNo))
		const periodNoByLabel = new Map(periodRows.map(row => [row.label, row.periodNo] as const))

		const rows = await this.db
			.select({
				entryId: glJournalEntries.id,
				period: glJournalEntries.period,
				accountId: glJournalEntryLines.accountId,
				accountCode: financeChartAccounts.accountCode,
				accountName: financeChartAccounts.title,
				classification: sql<
					string | null
				>`coalesce(${chartOfAccounts.accountType}::text, ${financeChartAccounts.classification})`,
				normalBalance: sql<
					"debit" | "credit" | null
				>`coalesce(${chartOfAccounts.normalBalance}::text, ${financeChartAccounts.normalBalance}::text)`,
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
					inArray(glJournalEntries.status, ["Posted", "Reversed"]),
					eq(glJournalEntries.fiscalYear, period.fiscalYear),
					eq(glJournalEntries.companyId, companyId)
				)
			)
			.orderBy(asc(financeChartAccounts.accountCode), asc(glJournalEntryLines.lineNo))

		const accountMap = new Map<string, AccountBalance>()
		const sourceEntryIds = new Set<number>()
		let sourceLineCount = 0

		for (const row of rows) {
			const rowPeriodNo = periodNoByLabel.get(row.period)
			if (!rowPeriodNo || rowPeriodNo > period.periodNo) continue

			const key = row.accountId
				? `account:${row.accountId}`
				: `entry:${row.entryId}:${row.accountCode ?? "unknown"}`
			const current = accountMap.get(key) ?? {
				accountId: row.accountId,
				accountCode: row.accountCode ?? "UNKNOWN",
				accountName: row.accountName ?? "Unknown account",
				classification: row.classification,
				normalBalance: row.normalBalance ?? inferNormalBalance(row.classification),
				beginningNet: 0,
				periodDebit: 0,
				periodCredit: 0,
				endingNet: 0,
			}

			const debit = toNumber(row.debitAmount)
			const credit = toNumber(row.creditAmount)
			if (rowPeriodNo < period.periodNo) {
				current.beginningNet += debit - credit
			}
			if (rowPeriodNo === period.periodNo) {
				current.periodDebit += debit
				current.periodCredit += credit
				sourceEntryIds.add(row.entryId)
				sourceLineCount += 1
			}

			accountMap.set(key, current)
		}

		const accounts = Array.from(accountMap.values())
			.map(account => ({
				...account,
				beginningNet: round2(account.beginningNet),
				endingNet: round2(account.beginningNet + account.periodDebit - account.periodCredit),
			}))
			.filter(
				account =>
					Math.abs(account.beginningNet) > BALANCE_TOLERANCE ||
					account.periodDebit > BALANCE_TOLERANCE ||
					account.periodCredit > BALANCE_TOLERANCE ||
					Math.abs(account.endingNet) > BALANCE_TOLERANCE
			)
			.sort((left, right) =>
				left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
			)

		const totals = accounts.reduce(
			(sum, account) => {
				if (account.endingNet > BALANCE_TOLERANCE) sum.debit += account.endingNet
				else if (account.endingNet < -BALANCE_TOLERANCE) sum.credit += Math.abs(account.endingNet)
				return sum
			},
			{ debit: 0, credit: 0 }
		)

		return {
			accounts,
			totalDebit: round2(totals.debit),
			totalCredit: round2(totals.credit),
			variance: round2(totals.debit - totals.credit),
			sourceEntryCount: sourceEntryIds.size,
			sourceLineCount,
		}
	}

	// ── Statement assembly (year-to-date through the selected period) ───────

	private buildStatement(
		statementType: StatementType,
		current: BalanceResult,
		comparative: BalanceResult | null
	): StatementBuild {
		const comparativeMap = new Map(
			(comparative?.accounts ?? []).map(account => [this.accountKey(account), account] as const)
		)
		const comparativeAmount = (account: AccountBalance, project: (a: AccountBalance) => number) => {
			const match = comparativeMap.get(this.accountKey(account))
			return match ? project(match) : 0
		}

		if (statementType === "income_statement") {
			return this.buildIncomeStatement(current, comparativeAmount)
		}
		if (statementType === "balance_sheet") {
			return this.buildBalanceSheet(current, comparativeAmount, comparative)
		}
		if (statementType === "cash_flow") {
			return this.buildCashFlow(current, comparativeAmount, comparative)
		}
		return this.buildRetainedEarnings(current, comparative)
	}

	private accountKey(account: AccountBalance) {
		return account.accountId ? `account:${account.accountId}` : `code:${account.accountCode}`
	}

	private revenueAmount(account: AccountBalance) {
		return round2(-account.endingNet)
	}

	private expenseAmount(account: AccountBalance) {
		return round2(account.endingNet)
	}

	private netIncome(balances: BalanceResult) {
		return round2(
			balances.accounts.reduce((sum, account) => {
				const group = classificationGroup(account.classification)
				if (group === "income") return sum + this.revenueAmount(account)
				if (group === "expense") return sum - this.expenseAmount(account)
				return sum
			}, 0)
		)
	}

	private buildIncomeStatement(
		current: BalanceResult,
		comparativeAmount: (account: AccountBalance, project: (a: AccountBalance) => number) => number
	): StatementBuild {
		const lines: LineSnapshot[] = []
		const revenue = current.accounts.filter(a => classificationGroup(a.classification) === "income")
		const expenses = current.accounts.filter(
			a => classificationGroup(a.classification) === "expense"
		)

		let revenueTotal = 0
		let revenueComparativeTotal = 0
		for (const account of revenue) {
			const amount = this.revenueAmount(account)
			const compare = comparativeAmount(account, a => this.revenueAmount(a))
			revenueTotal += amount
			revenueComparativeTotal += compare
			lines.push(this.accountLine("Revenue", account, amount, compare))
		}
		lines.push(
			this.totalLine("Revenue", "Total Revenue", revenueTotal, revenueComparativeTotal, true)
		)

		let expenseTotal = 0
		let expenseComparativeTotal = 0
		for (const account of expenses) {
			const amount = this.expenseAmount(account)
			const compare = comparativeAmount(account, a => this.expenseAmount(a))
			expenseTotal += amount
			expenseComparativeTotal += compare
			lines.push(this.accountLine("Expenses", account, amount, compare))
		}
		lines.push(
			this.totalLine("Expenses", "Total Expenses", expenseTotal, expenseComparativeTotal, true)
		)

		const net = round2(revenueTotal - expenseTotal)
		const comparativeNet = round2(revenueComparativeTotal - expenseComparativeTotal)
		lines.push(this.totalLine("Net Income", "Net Income", net, comparativeNet, false, true))

		return { lines, netAmount: net, comparativeNetAmount: comparativeNet }
	}

	private buildBalanceSheet(
		current: BalanceResult,
		comparativeAmount: (account: AccountBalance, project: (a: AccountBalance) => number) => number,
		comparative: BalanceResult | null
	): StatementBuild {
		const lines: LineSnapshot[] = []
		const assets = current.accounts.filter(a => classificationGroup(a.classification) === "asset")
		const liabilities = current.accounts.filter(
			a => classificationGroup(a.classification) === "liability"
		)
		const equity = current.accounts.filter(a => classificationGroup(a.classification) === "equity")

		const assetAmount = (a: AccountBalance) => round2(a.endingNet)
		const credAmount = (a: AccountBalance) => round2(-a.endingNet)

		let assetTotal = 0
		let assetComparativeTotal = 0
		for (const account of assets) {
			const amount = assetAmount(account)
			const compare = comparativeAmount(account, assetAmount)
			assetTotal += amount
			assetComparativeTotal += compare
			lines.push(this.accountLine("Assets", account, amount, compare))
		}
		lines.push(
			this.totalLine("Assets", "Total Assets", assetTotal, assetComparativeTotal, false, true)
		)

		let liabilityTotal = 0
		let liabilityComparativeTotal = 0
		for (const account of liabilities) {
			const amount = credAmount(account)
			const compare = comparativeAmount(account, credAmount)
			liabilityTotal += amount
			liabilityComparativeTotal += compare
			lines.push(this.accountLine("Liabilities", account, amount, compare))
		}
		lines.push(
			this.totalLine(
				"Liabilities",
				"Total Liabilities",
				liabilityTotal,
				liabilityComparativeTotal,
				true
			)
		)

		let equityTotal = 0
		let equityComparativeTotal = 0
		for (const account of equity) {
			const amount = credAmount(account)
			const compare = comparativeAmount(account, credAmount)
			equityTotal += amount
			equityComparativeTotal += compare
			lines.push(this.accountLine("Equity", account, amount, compare))
		}
		// Retained earnings for the period closes income/expense into equity.
		const netIncome = this.netIncome(current)
		const comparativeNetIncome = comparative ? this.netIncome(comparative) : 0
		equityTotal += netIncome
		equityComparativeTotal += comparativeNetIncome
		lines.push(
			this.totalLine("Equity", "Net Income (current period)", netIncome, comparativeNetIncome)
		)
		lines.push(this.totalLine("Equity", "Total Equity", equityTotal, equityComparativeTotal, true))

		lines.push(
			this.totalLine(
				"Liabilities & Equity",
				"Total Liabilities & Equity",
				round2(liabilityTotal + equityTotal),
				round2(liabilityComparativeTotal + equityComparativeTotal),
				false,
				true
			)
		)

		return {
			lines,
			netAmount: round2(assetTotal),
			comparativeNetAmount: round2(assetComparativeTotal),
		}
	}

	private buildCashFlow(
		current: BalanceResult,
		comparativeAmount: (account: AccountBalance, project: (a: AccountBalance) => number) => number,
		comparative: BalanceResult | null
	): StatementBuild {
		const lines: LineSnapshot[] = []
		const cashAccounts = current.accounts.filter(isCashAccount)

		const cashChange = (a: AccountBalance) => round2(a.endingNet - a.beginningNet)
		const netIncome = this.netIncome(current)
		const comparativeNetIncome = comparative ? this.netIncome(comparative) : 0

		let cashChangeTotal = 0
		let cashChangeComparativeTotal = 0
		let cashBeginningTotal = 0
		let cashEndingTotal = 0
		for (const account of cashAccounts) {
			const amount = cashChange(account)
			const compare = comparativeAmount(account, cashChange)
			cashChangeTotal += amount
			cashChangeComparativeTotal += compare
			cashBeginningTotal += account.beginningNet
			cashEndingTotal += account.endingNet
		}
		cashChangeTotal = round2(cashChangeTotal)
		cashEndingTotal = round2(cashEndingTotal)
		cashBeginningTotal = round2(cashBeginningTotal)

		lines.push(
			this.totalLine("Operating Activities", "Net Income", netIncome, comparativeNetIncome)
		)
		const workingCapital = round2(cashChangeTotal - netIncome)
		lines.push(
			this.totalLine(
				"Operating Activities",
				"Adjustments & changes in working capital",
				workingCapital,
				round2(cashChangeComparativeTotal - comparativeNetIncome)
			)
		)
		lines.push(
			this.totalLine(
				"Net Cash Flow",
				"Net Increase / (Decrease) in Cash",
				cashChangeTotal,
				cashChangeComparativeTotal,
				true
			)
		)
		lines.push(
			this.totalLine("Cash Balances", "Cash at Beginning of Period", cashBeginningTotal, 0)
		)
		lines.push(
			this.totalLine("Cash Balances", "Cash at End of Period", cashEndingTotal, 0, false, true)
		)

		return { lines, netAmount: cashChangeTotal, comparativeNetAmount: cashChangeComparativeTotal }
	}

	private buildRetainedEarnings(
		current: BalanceResult,
		comparative: BalanceResult | null
	): StatementBuild {
		const lines: LineSnapshot[] = []
		const beginningEquity = round2(
			current.accounts
				.filter(a => classificationGroup(a.classification) === "equity")
				.reduce((sum, a) => sum + -a.beginningNet, 0)
		)
		const netIncome = this.netIncome(current)
		const ending = round2(beginningEquity + netIncome)

		const comparativeNetIncome = comparative ? this.netIncome(comparative) : 0
		const comparativeBeginning = comparative
			? round2(
					comparative.accounts
						.filter(a => classificationGroup(a.classification) === "equity")
						.reduce((sum, a) => sum + -a.beginningNet, 0)
				)
			: 0
		const comparativeEnding = round2(comparativeBeginning + comparativeNetIncome)

		lines.push(
			this.totalLine(
				"Retained Earnings",
				"Equity, Beginning of Period",
				beginningEquity,
				comparativeBeginning
			)
		)
		lines.push(
			this.totalLine(
				"Retained Earnings",
				"Net Income for the Period",
				netIncome,
				comparativeNetIncome
			)
		)
		lines.push(
			this.totalLine(
				"Retained Earnings",
				"Equity, End of Period",
				ending,
				comparativeEnding,
				false,
				true
			)
		)

		return { lines, netAmount: ending, comparativeNetAmount: comparativeEnding }
	}

	private accountLine(
		section: string,
		account: AccountBalance,
		amount: number,
		comparativeAmount: number
	): LineSnapshot {
		return {
			section,
			label: `${account.accountCode} · ${account.accountName}`,
			accountId: account.accountId,
			accountCode: account.accountCode,
			classification: account.classification,
			normalBalance: account.normalBalance,
			amount: round2(amount),
			comparativeAmount: round2(comparativeAmount),
			isSubtotal: false,
			isTotal: false,
		}
	}

	private totalLine(
		section: string,
		label: string,
		amount: number,
		comparativeAmount: number,
		isSubtotal = false,
		isTotal = false
	): LineSnapshot {
		return {
			section,
			label,
			accountId: null,
			accountCode: null,
			classification: null,
			normalBalance: null,
			amount: round2(amount),
			comparativeAmount: round2(comparativeAmount),
			isSubtotal,
			isTotal,
		}
	}

	// ── Hydration / mapping ─────────────────────────────────────────────────

	private async hydrateRun(row: RunRow): Promise<FinancialStatementRunDetail> {
		const [lineRows, annotationRows] = await Promise.all([
			this.db
				.select()
				.from(financialStatementLines)
				.where(eq(financialStatementLines.financialStatementRunId, row.id))
				.orderBy(asc(financialStatementLines.lineNo)),
			this.db
				.select()
				.from(financialStatementAnnotations)
				.where(eq(financialStatementAnnotations.financialStatementRunId, row.id))
				.orderBy(
					desc(financialStatementAnnotations.createdAt),
					desc(financialStatementAnnotations.id)
				),
		])

		return {
			...this.mapRun(row),
			lines: lineRows.map(line => this.mapLine(line, row.periodId)),
			annotations: annotationRows.map(annotation => this.mapAnnotation(annotation)),
		}
	}

	private mapRun(row: RunRow): FinancialStatementRunSummary {
		return {
			id: row.id,
			runNo: row.runNo ?? this.fallbackRunNo(row),
			companyId: row.companyId,
			statementType: normalizeStatementType(row.statementType),
			periodId: row.periodId,
			fiscalYear: row.fiscalYear,
			periodLabel: row.periodLabel,
			periodStart: toDateString(row.periodStart),
			periodEnd: toDateString(row.periodEnd),
			isComparative: row.isComparative,
			comparativePeriodId: row.comparativePeriodId,
			comparativeFiscalYear: row.comparativeFiscalYear,
			comparativePeriodLabel: row.comparativePeriodLabel,
			status: normalizeStatus(row.status),
			trialBalanceRunId: row.trialBalanceRunId,
			trialBalanceVariance: toMoney(row.trialBalanceVariance),
			isTrialBalanceBalanced: row.isTrialBalanceBalanced,
			netAmount: toMoney(row.netAmount),
			comparativeNetAmount: toMoney(row.comparativeNetAmount),
			sourceEntryCount: row.sourceEntryCount,
			sourceLineCount: row.sourceLineCount,
			outputPath: row.outputPath,
			exportFormat: normalizeExportFormat(row.exportFormat),
			notes: row.notes,
			reopenReason: row.reopenReason,
			amendReason: row.amendReason,
			generatedById: row.generatedById,
			generatedAt: row.generatedAt.toISOString(),
			reviewedById: row.reviewedById,
			reviewedAt: toTimestamp(row.reviewedAt),
			approvedById: row.approvedById,
			approvedAt: toTimestamp(row.approvedAt),
			exportedById: row.exportedById,
			exportedAt: toTimestamp(row.exportedAt),
			archivedById: row.archivedById,
			archivedAt: toTimestamp(row.archivedAt),
		}
	}

	private mapLine(row: LineRow, periodId: number | null): FinancialStatementLineOutput {
		return {
			id: row.id,
			lineNo: row.lineNo,
			section: row.section,
			label: row.label,
			accountId: row.accountId,
			accountCode: row.accountCode,
			classification: row.classification,
			normalBalance: row.normalBalance,
			amount: toMoney(row.amount),
			comparativeAmount: toMoney(row.comparativeAmount),
			variance: toMoney(row.variance),
			isSubtotal: row.isSubtotal,
			isTotal: row.isTotal,
			ledgerDrillDown: { accountId: row.accountId, periodId },
		}
	}

	private mapAnnotation(row: AnnotationRow): FinancialStatementAnnotationOutput {
		return {
			id: row.id,
			financialStatementRunId: row.financialStatementRunId,
			userId: row.userId,
			authorName: row.authorName,
			comment: row.comment,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	// ── Lookups & helpers ───────────────────────────────────────────────────

	private assertActive(run: RunRow) {
		if (run.status === "archived") {
			throw new BadRequestException(
				"Archived statements cannot be modified; reopen is not allowed."
			)
		}
	}

	private async getRunRow(id: number, actorId?: string) {
		const actorCompanyId = actorId ? await this.resolveActorCompanyId(actorId) : null
		const [row] = await this.db
			.select()
			.from(financialStatementRuns)
			.where(
				and(
					eq(financialStatementRuns.id, id),
					actorCompanyId ? eq(financialStatementRuns.companyId, actorCompanyId) : undefined
				)
			)
			.limit(1)
		if (!row) throw new NotFoundException(`Financial statement run #${id} not found.`)
		return row
	}

	private async getPeriodRow(id: number) {
		const [row] = await this.db.select().from(glPeriods).where(eq(glPeriods.id, id)).limit(1)
		if (!row) throw new NotFoundException(`GL period #${id} not found.`)
		return row
	}

	private async findTrialBalanceRun(companyId: string, periodId: number) {
		const [row] = await this.db
			.select({ id: trialBalanceRuns.id })
			.from(trialBalanceRuns)
			.where(
				and(eq(trialBalanceRuns.companyId, companyId), eq(trialBalanceRuns.periodId, periodId))
			)
			.orderBy(desc(trialBalanceRuns.generatedAt), desc(trialBalanceRuns.id))
			.limit(1)
		return row ?? null
	}

	private async resolveActorCompanyId(actorId?: string) {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId) return scoped.companyId
		if (!actorId) throw new BadRequestException("An authenticated company workspace is required.")
		const [actor] = await this.db
			.select({ companyId: users.companyId })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		return actor.companyId
	}

	private async resolveUserId(preferredId?: string) {
		if (preferredId?.trim()) {
			const [existing] = await this.db
				.select({ id: users.id })
				.from(users)
				.where(eq(users.id, preferredId.trim()))
				.limit(1)
			if (existing) return existing.id
		}

		const [user] = await this.db.select({ id: users.id }).from(users).limit(1)
		return user?.id ?? null
	}

	private async getUserName(userId: string) {
		const [user] = await this.db
			.select({ name: users.name, fullname: users.fullname })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1)
		return user?.name || user?.fullname || null
	}

	private async generateRunNo(statementType: StatementType, period: PeriodRow) {
		const typeCode = statementType
			.split("_")
			.map(part => part.charAt(0).toUpperCase())
			.join("")
		const prefix = `FS-${typeCode}-${period.fiscalYear}-${String(period.periodNo).padStart(2, "0")}`
		const rows = await this.db
			.select({ runNo: financialStatementRuns.runNo })
			.from(financialStatementRuns)
			.where(ilike(financialStatementRuns.runNo, `${prefix}-%`))

		const maxSuffix = rows.reduce((max, row) => {
			const suffix = Number(row.runNo?.split("-").pop() ?? "0")
			return Number.isFinite(suffix) && suffix > max ? suffix : max
		}, 0)

		return `${prefix}-${String(maxSuffix + 1).padStart(4, "0")}`
	}

	private periodDateRange(period: PeriodRow) {
		const year = Number(period.fiscalYear)
		const safeYear = Number.isFinite(year) ? year : new Date().getFullYear()
		const monthIndex = Math.min(Math.max(period.periodNo, 1), 12) - 1
		const start = new Date(Date.UTC(safeYear, monthIndex, 1, 0, 0, 0, 0))
		const end = new Date(Date.UTC(safeYear, monthIndex + 1, 0, 23, 59, 59, 999))
		return { start, end }
	}

	private fallbackRunNo(row: Pick<RunRow, "id">) {
		return `FS-${String(row.id).padStart(6, "0")}`
	}

	private async buildExportContent(detail: FinancialStatementRunDetail) {
		const model = await this.toDocumentModel(detail)
		const csv = buildFinancialStatementCsv(model)
		const pdf = await buildFinancialStatementPdfBase64(model)
		const xlsx = await buildFinancialStatementXlsxBase64(model)
		return {
			csv: {
				content: csv,
				mimeType: statementDocumentMime("csv"),
				encoding: "utf8" as const,
			},
			xlsx: {
				content: xlsx,
				mimeType: statementDocumentMime("xlsx"),
				encoding: "base64" as const,
			},
			pdf: {
				content: pdf,
				mimeType: statementDocumentMime("pdf"),
				encoding: "base64" as const,
			},
		}
	}

	private async toDocumentModel(
		detail: FinancialStatementRunDetail
	): Promise<StatementDocumentModel> {
		const company = await this.getCompanyHeading(detail.companyId)
		return {
			companyName: company.legalName,
			tradeName: company.tradeName,
			tin: company.tin,
			businessAddress: company.businessAddress,
			statementTitle: STATEMENT_LABELS[detail.statementType],
			runNo: detail.runNo,
			status: detail.status,
			periodLabel: detail.periodLabel ?? `${detail.periodStart} to ${detail.periodEnd}`,
			comparativePeriodLabel: detail.comparativePeriodLabel,
			isComparative: detail.isComparative,
			generatedAtLabel: new Date(detail.generatedAt).toLocaleString("en-PH", {
				dateStyle: "medium",
				timeStyle: "short",
			}),
			currencyCode: "PHP",
			lines: detail.lines.map(line => ({
				section: line.section,
				label: line.label,
				amount: line.amount,
				comparativeAmount: line.comparativeAmount,
				variance: line.variance,
				isSubtotal: line.isSubtotal,
				isTotal: line.isTotal,
			})),
			netAmount: detail.netAmount,
		}
	}

	private async getCompanyHeading(companyId: string) {
		const [company] = await this.db
			.select({
				legalName: companies.legalName,
				tradeName: companies.tradeName,
				tin: companies.tin,
				businessAddress: companies.businessAddress,
			})
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		return {
			legalName: company?.legalName?.trim() || "Company",
			tradeName: company?.tradeName ?? null,
			tin: company?.tin ?? null,
			businessAddress: company?.businessAddress ?? null,
		}
	}

	private async writeAudit(input: {
		companyId: string
		userId: string | null
		action: "create" | "update" | "export"
		entityId: string
		activity: string
		newValues?: Record<string, unknown>
	}) {
		await this.db.insert(auditLogs).values({
			companyId: input.companyId,
			userId: input.userId,
			userName: input.userId ? await this.getUserName(input.userId) : null,
			action: input.action,
			module: "financial_statements",
			entityName: "financial_statement_run",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.newValues ?? null,
			createdAt: new Date(),
		})
	}
}
