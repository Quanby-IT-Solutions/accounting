import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq, ilike, inArray, lte, or } from "drizzle-orm"
import PDFDocument from "pdfkit"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	trialBalanceAnnotations,
	trialBalanceRunLines,
	trialBalanceRuns,
	users,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { calculateBalances, cents, money } from "./trial-balance.calculation"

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
type PeriodRow = typeof glPeriods.$inferSelect

type TrialBalanceLineSnapshot = {
	lineNo: number
	accountId: number | null
	accountCode: string
	accountName: string
	classification: string | null
	normalBalance: "debit" | "credit" | null
	beginningBalance: string
	beginningBalanceSide: "debit" | "credit" | "zero"
	periodDebit: string
	periodCredit: string
	endingDebit: string
	endingCredit: string
	variance: string
}

type TrialBalanceCalculation = {
	lines: TrialBalanceLineSnapshot[]
	totalDebit: string
	totalCredit: string
	variance: string
	isBalanced: boolean
	sourceEntryCount: number
	sourceLineCount: number
}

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
	if (value === "csv" || value === "pdf") return value
	return null
}

function csvValue(value: string | number | null | undefined) {
	const text = String(value ?? "")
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
		const run = await this.getRunRow(id)
		const companyId = await this.resolveCompanyId(undefined, actorId)
		if (run.companyId !== companyId) {
			throw new NotFoundException(`Trial balance run #${id} not found.`)
		}
		return this.hydrateRun(run)
	}

	async generate(
		input: TrialBalanceGenerateInput,
		defaultGeneratedById?: string
	): Promise<TrialBalanceRunDetail> {
		const period = await this.getPeriodRow(input.periodId)
		const mode = input.mode ?? "draft"
		if (mode === "official" && period.status !== "Closed") {
			throw new BadRequestException("Official trial balance runs require a closed GL period.")
		}

		const companyId = await this.resolveCompanyId(input.companyId, defaultGeneratedById)
		if (period.companyId && period.companyId !== companyId) {
			throw new BadRequestException("The selected period is outside the active company workspace.")
		}
		const generatedById = await this.resolveUserId(defaultGeneratedById ?? input.generatedById)
		const periodRange = this.periodDateRange(period)
		const calculation = await this.calculateTrialBalance(period, companyId)
		const runNo = await this.generateRunNo(period)
		const now = new Date()

		const createdId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(trialBalanceRuns)
				.values({
					runNo,
					companyId,
					periodId: period.id,
					fiscalYear: period.fiscalYear,
					periodLabel: period.label,
					periodStart: periodRange.start,
					periodEnd: periodRange.end,
					status: calculation.isBalanced ? "generated" : "variance",
					mode,
					totalDebit: calculation.totalDebit,
					totalCredit: calculation.totalCredit,
					variance: calculation.variance,
					isBalanced: calculation.isBalanced,
					sourceEntryCount: calculation.sourceEntryCount,
					sourceLineCount: calculation.sourceLineCount,
					generatedById,
					generatedAt: now,
					notes: calculation.isBalanced ? null : "Variance detected during generation.",
				})
				.returning({ id: trialBalanceRuns.id })

			if (!created) throw new BadRequestException("Failed to create trial balance run.")

			if (calculation.lines.length > 0) {
				await tx.insert(trialBalanceRunLines).values(
					calculation.lines.map(line => ({
						trialBalanceRunId: created.id,
						lineNo: line.lineNo,
						accountId: line.accountId,
						accountCode: line.accountCode,
						accountName: line.accountName,
						classification: line.classification,
						normalBalance: line.normalBalance,
						beginningBalance: line.beginningBalance,
						beginningBalanceSide: line.beginningBalanceSide,
						periodDebit: line.periodDebit,
						periodCredit: line.periodCredit,
						endingDebit: line.endingDebit,
						endingCredit: line.endingCredit,
						variance: line.variance,
						createdAt: now,
					}))
				)
			}

			return created.id
		})

		const detail = await this.hydrateRun(await this.getRunRow(createdId))
		await this.writeAudit({
			companyId,
			userId: generatedById,
			action: "create",
			entityId: String(createdId),
			activity: `Generated trial balance ${detail.runNo} for ${detail.periodLabel ?? period.label}`,
			newValues: {
				totalDebit: detail.totalDebit,
				totalCredit: detail.totalCredit,
				variance: detail.variance,
				sourceEntryCount: detail.sourceEntryCount,
				sourceLineCount: detail.sourceLineCount,
			},
		})

		if (!detail.isBalanced) {
			await this.writeAudit({
				companyId,
				userId: generatedById,
				action: "update",
				entityId: String(createdId),
				activity: `Detected trial balance variance for ${detail.runNo}`,
				newValues: { variance: detail.variance },
			})
		}

		return detail
	}

	async review(
		input: TrialBalanceReviewInput,
		defaultReviewedById?: string
	): Promise<TrialBalanceRunDetail> {
		const run = await this.getRunRow(input.id)
		if (!run.isBalanced) {
			throw new BadRequestException("Trial balance variance must be cleared before review.")
		}
		if (run.status === "final") {
			throw new BadRequestException("Final trial balance runs cannot be reviewed again.")
		}

		const reviewedById = await this.resolveUserId(defaultReviewedById ?? input.reviewedById)
		await this.db
			.update(trialBalanceRuns)
			.set({
				status: "reviewed",
				reviewedById,
				reviewedAt: new Date(),
			})
			.where(eq(trialBalanceRuns.id, input.id))

		if (input.annotation?.trim()) {
			await this.createAnnotation(
				{
					id: input.id,
					userId: reviewedById ?? undefined,
					comment: input.annotation,
				},
				reviewedById ?? undefined
			)
		}

		await this.writeAudit({
			companyId: run.companyId,
			userId: reviewedById,
			action: "update",
			entityId: String(run.id),
			activity: `Reviewed trial balance ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { status: "reviewed", annotation: input.annotation?.trim() ?? null },
		})

		return this.hydrateRun(await this.getRunRow(input.id))
	}

	async createAnnotation(
		input: TrialBalanceAnnotationInput,
		defaultUserId?: string
	): Promise<TrialBalanceAnnotationOutput> {
		const run = await this.getRunRow(input.id)
		const userId = await this.resolveUserId(defaultUserId ?? input.userId)
		const comment = input.comment.trim()
		if (!comment) throw new BadRequestException("Annotation comment is required.")

		const [created] = await this.db
			.insert(trialBalanceAnnotations)
			.values({
				trialBalanceRunId: input.id,
				userId,
				authorName: userId ? await this.getUserName(userId) : null,
				comment,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create trial balance annotation.")

		await this.writeAudit({
			companyId: run.companyId,
			userId,
			action: "update",
			entityId: String(run.id),
			activity: `Annotated trial balance ${run.runNo ?? this.fallbackRunNo(run)}`,
			newValues: { comment },
		})

		return this.mapAnnotation(created)
	}

	async exportRun(
		input: TrialBalanceExportInput,
		defaultExportedById?: string
	): Promise<TrialBalanceExportOutput> {
		const run = await this.getRunRow(input.id)
		const detail = await this.hydrateRun(run)

		if (input.final) {
			if (!detail.isBalanced) {
				throw new BadRequestException(
					"Final trial balance export is blocked while variance exists."
				)
			}
			if (!detail.periodId) {
				throw new BadRequestException("Final trial balance export requires a linked GL period.")
			}
			const period = await this.getPeriodRow(detail.periodId)
			if (period.status !== "Closed") {
				throw new BadRequestException("Final trial balance export requires a closed GL period.")
			}
		}

		const exportedById = await this.resolveUserId(defaultExportedById ?? input.exportedById)
		const fileName = this.exportFileName(detail, input.format)
		const generatedAt = new Date()
		const exportContent =
			input.format === "csv"
				? {
						content: this.toCsv(detail),
						mimeType: "text/csv",
						encoding: "utf8" as const,
					}
				: {
						content: await this.toPdfBase64(detail),
						mimeType: "application/pdf",
						encoding: "base64" as const,
					}

		await this.db
			.update(trialBalanceRuns)
			.set({
				status: input.final ? "final" : run.status,
				exportedById,
				exportedAt: generatedAt,
				exportFormat: input.format,
				finalizedById: input.final ? exportedById : run.finalizedById,
				finalizedAt: input.final ? generatedAt : run.finalizedAt,
				outputPath: `/exports/trial-balance/${fileName}`,
			})
			.where(eq(trialBalanceRuns.id, input.id))

		const updatedRun = await this.getRunRow(input.id)
		await this.writeAudit({
			companyId: run.companyId,
			userId: exportedById,
			action: "export",
			entityId: String(run.id),
			activity: `${input.final ? "Final exported" : "Exported"} trial balance ${detail.runNo}`,
			newValues: { format: input.format, final: input.final ?? false, fileName },
		})

		return {
			fileName,
			mimeType: exportContent.mimeType,
			encoding: exportContent.encoding,
			content: exportContent.content,
			rowCount: detail.lines.length,
			generatedAt: generatedAt.toISOString(),
			run: this.mapRun(updatedRun),
		}
	}

	/** Shared date basis includes posted opening entries and all prior-year movements. */
	async ledgerRows(
		companyId: string,
		cutoff: Date,
		db: Pick<ReturnType<typeof createDBClient>, "select"> = this.db
	) {
		return db
			.select({
				primaryAccountId: chartOfAccounts.id,
				lineId: glJournalEntryLines.id,
				entryId: glJournalEntries.id,
				entryDate: glJournalEntries.entryDate,
				referenceNo: glJournalEntries.referenceNo,
				description: glJournalEntries.description,
				sourceModule: glJournalEntries.sourceModule,
				sourceDocumentType: glJournalEntries.sourceDocumentType,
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
				asc(glJournalEntryLines.lineNo)
			)
	}

	private async calculateTrialBalance(
		period: PeriodRow,
		companyId: string
	): Promise<TrialBalanceCalculation> {
		const range = this.periodDateRange(period)
		const [accounts, rows] = await Promise.all([
			this.db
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
				.where(eq(chartOfAccounts.companyId, companyId)),
			this.ledgerRows(companyId, range.end),
		])
		return calculateBalances(
			accounts,
			rows.map(row => ({
				...row,
				accountCode: row.accountCode ?? "UNKNOWN",
				accountName: row.accountName ?? "Unmapped company COA account",
			})),
			range.start,
			range.end
		)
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

	private async getRunRow(id: number) {
		const [row] = await this.db
			.select()
			.from(trialBalanceRuns)
			.where(eq(trialBalanceRuns.id, id))
			.limit(1)
		if (!row) throw new NotFoundException(`Trial balance run #${id} not found.`)
		return row
	}

	private async getPeriodRow(id: number) {
		const [row] = await this.db.select().from(glPeriods).where(eq(glPeriods.id, id)).limit(1)
		if (!row) throw new NotFoundException(`GL period #${id} not found.`)
		return row
	}

	private async resolveCompanyId(preferredId?: string, actorId?: string) {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId) {
			if (preferredId?.trim() && preferredId.trim() !== scoped.companyId)
				throw new BadRequestException("The requested company is outside the active workspace.")
			return scoped.companyId
		}
		if (actorId) {
			const [actor] = await this.db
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

	private async generateRunNo(period: PeriodRow) {
		const prefix = `TB-${period.fiscalYear}-${String(period.periodNo).padStart(2, "0")}`
		const rows = await this.db
			.select({ runNo: trialBalanceRuns.runNo })
			.from(trialBalanceRuns)
			.where(ilike(trialBalanceRuns.runNo, `${prefix}-%`))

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
		const start = new Date(Date.UTC(safeYear, monthIndex, 1) - 8 * 60 * 60 * 1000)
		const end = new Date(Date.UTC(safeYear, monthIndex + 1, 1) - 8 * 60 * 60 * 1000 - 1)
		return { start, end }
	}

	private fallbackRunNo(row: Pick<TrialBalanceRunRow, "id">) {
		return `TB-${String(row.id).padStart(6, "0")}`
	}

	private exportFileName(detail: TrialBalanceRunDetail, format: "csv" | "pdf") {
		const runNo = detail.runNo.replace(/[^A-Za-z0-9_-]+/g, "-")
		return `${runNo}.${format}`
	}

	private toCsv(detail: TrialBalanceRunDetail) {
		const header = [
			"Account Code",
			"Account Name",
			"Beginning Balance",
			"Beginning Side",
			"Period Debit",
			"Period Credit",
			"Ending Debit",
			"Ending Credit",
			"Variance",
		]

		const rows = detail.lines.map(line => [
			line.accountCode,
			line.accountName,
			line.beginningBalance,
			line.beginningBalanceSide,
			line.periodDebit,
			line.periodCredit,
			line.endingDebit,
			line.endingCredit,
			line.variance,
		])

		const totals = [
			"TOTAL",
			"",
			"",
			"",
			"",
			"",
			detail.totalDebit,
			detail.totalCredit,
			detail.variance,
		]

		return [header, ...rows, totals].map(row => row.map(csvValue).join(",")).join("\r\n")
	}

	private async toPdfBase64(detail: TrialBalanceRunDetail) {
		return new Promise<string>((resolve, reject) => {
			const doc = new PDFDocument({ size: "A4", margin: 40 })
			const chunks: Buffer[] = []

			doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
			doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")))
			doc.on("error", reject)

			doc.fontSize(16).text("Trial Balance", { align: "center" })
			doc.moveDown(0.5)
			doc.fontSize(10).text(`Run No.: ${detail.runNo}`)
			doc.text(`Period: ${detail.periodLabel ?? detail.periodStart}`)
			doc.text(`Status: ${detail.status}`)
			doc.moveDown()

			doc.fontSize(8)
			doc.text("Account", 40, doc.y, { continued: true, width: 190 })
			doc.text("Beginning", 230, doc.y, { continued: true, width: 70, align: "right" })
			doc.text("Debit", 300, doc.y, { continued: true, width: 70, align: "right" })
			doc.text("Credit", 370, doc.y, { continued: true, width: 70, align: "right" })
			doc.text("Ending Dr", 440, doc.y, { continued: true, width: 55, align: "right" })
			doc.text("Ending Cr", 495, doc.y, { width: 55, align: "right" })
			doc.moveDown(0.5)

			for (const line of detail.lines) {
				if (doc.y > 740) {
					doc.addPage()
					doc.fontSize(8)
				}
				doc.text(`${line.accountCode} ${line.accountName}`, 40, doc.y, {
					continued: true,
					width: 190,
				})
				doc.text(line.beginningBalance, 230, doc.y, {
					continued: true,
					width: 70,
					align: "right",
				})
				doc.text(line.periodDebit, 300, doc.y, { continued: true, width: 70, align: "right" })
				doc.text(line.periodCredit, 370, doc.y, { continued: true, width: 70, align: "right" })
				doc.text(line.endingDebit, 440, doc.y, { continued: true, width: 55, align: "right" })
				doc.text(line.endingCredit, 495, doc.y, { width: 55, align: "right" })
			}

			doc.moveDown()
			doc.fontSize(9).text(`Total Debit: ${detail.totalDebit}`, { align: "right" })
			doc.text(`Total Credit: ${detail.totalCredit}`, { align: "right" })
			doc.text(`Variance: ${detail.variance}`, { align: "right" })
			doc.end()
		})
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
			module: "trial_balance",
			entityName: "trial_balance_run",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.newValues ?? null,
			createdAt: new Date(),
		})
	}
}
