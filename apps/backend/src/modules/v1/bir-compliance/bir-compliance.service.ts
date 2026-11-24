import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from "drizzle-orm"

import { toAppRole } from "@repo/contracts"
import { fqPeriod } from "@repo/contracts/bir-1601fq"
import { afPeriod } from "@repo/contracts/bir-1604f"
import {
	calculateVatReturn,
	mergeVatPurchaseReviews,
	normalizeVatReturn,
	vatPurchaseAmounts,
} from "@repo/contracts/bir-2550q"
import {
	calculateAdjustedBirDeadline,
	type AdjustedDeadlineInput,
} from "@repo/contracts/bir-deadline-adjustments"
import {
	BIR_FORM_CODES,
	canonicalBirForm,
	isFilingDate,
	registeredBirFormCodes,
} from "@repo/contracts/bir-filing"
import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	auditLogs,
	birFormRecords,
	birReportLines,
	birReportRuns,
	branches,
	companies,
	finalWithholdingRemittances,
	looseleafSourceDocuments,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	taxConfigurations,
	users,
} from "@repo/db/schema"

import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireCompanyActor,
} from "@/common/security/actor-policy"
import { requireLiveCompanyProfile } from "@/common/security/company-readiness"
import { assertActionPageAccess } from "@/common/security/page-access"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { AnnualWithholdingService } from "./annual-withholding.service"
import { annual1701Year, loadAnnual1701Ledger, wholePesoBookIncome } from "./bir-1701-prefill"
import {
	assert1701IdentityBinding,
	audit1701Sources,
	profile1701Identity,
} from "./bir-1701-source-checks"
import {
	SUPPORTED_BIR_FORMS,
	validateBirFormMetadata,
	validatePersistedBirData,
} from "./bir-compliance.form-validation"
import {
	assertBirPeriod,
	automatedBirReturnEligibility,
	canTransitionBirStatus,
	cents,
	centsMoney,
	compute2550QSummary,
	compute2551QSummary,
	hasBir0605PaymentMapping,
	isEligibleStatutorySalesStatus,
	manilaPeriodEnd,
	manilaPeriodStart,
	section116Rate,
	taxConfigurationCoversPeriod,
	type BirRecordStatus,
	type BirTaxComponents,
} from "./bir-compliance.rules"
import {
	invoiceTaxComponents,
	purchaseTaxComponents,
	reverseTaxComponents,
} from "./bir-compliance.sources"
import { assertVatReturnReady, vatPurchaseSources } from "./bir-compliance.vat"
import { CreditableWithholdingService } from "./creditable-withholding.service"
import { autoFillFinalWithholding } from "./final-withholding.autofill"
import { FinalWithholdingService } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

type ReportListInput = NonNullable<V1Inputs["birReports"]["list"]>
type ReportGenerateInput = V1Inputs["birReports"]["generate"]
type Preview2550QInput = V1Inputs["birReports"]["preview2550Q"]
type ReportStatusInput = V1Inputs["birReports"]["setStatus"]
type ReportExportInput = V1Inputs["birReports"]["export"]
type ReportOutputRecordInput = V1Inputs["birReports"]["recordOutput"]
type ReportOutput = V1Outputs["birReports"]["list"][number]
type ReportDetailOutput = V1Outputs["birReports"]["get"]
type FormListInput = NonNullable<V1Inputs["birForms"]["list"]>
type FormSaveInput = V1Inputs["birForms"]["save"]
type FormStatusInput = V1Inputs["birForms"]["setStatus"]
type FormExportInput = V1Inputs["birForms"]["export"]
type FormPrefillInput = V1Inputs["birForms"]["prefill"]
type FormOutput = V1Outputs["birForms"]["get"]

type Workspace = {
	companyId: string
	branchId: number | null
	userName: string
	quanbyBirAdmin?: boolean
}
type BookRow = typeof looseleafSourceDocuments.$inferSelect & { taxComponents?: BirTaxComponents }
type AutomatedReturnType = "2550Q" | "2551Q"
type StatutorySalesReportType =
	| "bir_sales_summary"
	| "senior_citizen_sales"
	| "pwd_sales"
	| "national_athlete_coach_sales"
	| "solo_parent_sales"
	| "void_transactions"
	| "refund_transactions"
	| "sales_returns"
	| "discount_summary"
	| "vat_output_sales_summary"

const STATUTORY_SALES_REPORT_TYPES = new Set<StatutorySalesReportType>([
	"bir_sales_summary",
	"senior_citizen_sales",
	"pwd_sales",
	"national_athlete_coach_sales",
	"solo_parent_sales",
	"void_transactions",
	"refund_transactions",
	"sales_returns",
	"discount_summary",
	"vat_output_sales_summary",
])

function dateOnly(value: Date) {
	return value.toISOString().slice(0, 10)
}

function timestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function endOfDate(value: string) {
	return new Date(`${value}T23:59:59.999Z`)
}

function startOfDate(value: string) {
	return new Date(`${value}T00:00:00.000Z`)
}

function money(value: string | number | null | undefined) {
	return calculation(() => centsMoney(cents(value ?? "0")))
}

function validatePeriod(start: string, end: string, quarter = false) {
	try {
		assertBirPeriod(start, end, quarter)
	} catch (error) {
		throw new BadRequestException(error instanceof Error ? error.message : "Invalid return period.")
	}
}

function calculation<T>(compute: () => T): T {
	try {
		return compute()
	} catch (error) {
		throw new BadRequestException(
			error instanceof Error ? error.message : "Unable to verify tax computation."
		)
	}
}

function quarterFromMonth(month: number) {
	return (["first", "second", "third", "fourth"] as const)[
		Math.min(3, Math.floor((month - 1) / 3))
	]!
}

function toVatTaxpayerClassification(value: string | null | undefined) {
	return (["micro", "small", "medium", "large"] as const).includes(
		value as "micro" | "small" | "medium" | "large"
	)
		? (value as "micro" | "small" | "medium" | "large")
		: "micro"
}

function businessTaxRegime(value: string | null | undefined) {
	return value === "vat" || value === "non_vat" ? value : "unconfigured"
}

function returnTaxType(reportType: AutomatedReturnType) {
	return reportType === "2550Q" ? "vatable" : "non_vat"
}

function returnLiability(report: Pick<ReportOutput, "reportType" | "summary">) {
	return money(
		report.reportType === "2550Q"
			? String(report.summary.vatPayable ?? "0")
			: String(report.summary.percentageTaxDue ?? "0")
	)
}

function birTinWithBranch(company: typeof companies.$inferSelect) {
	const tinDigits = company.tin.replace(/\D/g, "")
	if (tinDigits.length === 14) return tinDigits
	if (tinDigits.length === 12) return `${tinDigits.slice(0, 9)}00${tinDigits.slice(9)}`
	if (tinDigits.length !== 9) return ""
	const branchDigits = company.branchCode.replace(/\D/g, "")
	if (!/^\d{1,5}$/.test(branchDigits)) return tinDigits
	return `${tinDigits}${branchDigits.padStart(5, "0")}`
}

function csvValue(value: unknown) {
	const text = String(value ?? "")
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

@Injectable()
export class BirComplianceService {
	private readonly db = createDBClient()

	private assertRegisteredForm(
		company: typeof companies.$inferSelect,
		formType: string,
		actorId?: string,
		quanbyBirAdmin = false
	) {
		const code = canonicalBirForm(formType)
		if (
			!code ||
			(!quanbyBirAdmin &&
				!isPlatformAdministrator(actorId) &&
				!registeredBirFormCodes(company.registeredTaxTypes).includes(code))
		)
			throw new ForbiddenException("This BIR form is not registered for your company.")
	}

	async filingDeadline(input: AdjustedDeadlineInput, actorId: string) {
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		this.assertRegisteredForm(company, input.formType, actorId, workspace.quanbyBirAdmin)
		return calculation(() =>
			calculateAdjustedBirDeadline(
				input,
				(workspace.quanbyBirAdmin || isPlatformAdministrator(actorId)) &&
					!registeredBirFormCodes(company.registeredTaxTypes).includes(
						canonicalBirForm(input.formType) ?? ""
					)
					? [{ formType: input.formType, filingStartDate: "" }]
					: company.registeredTaxTypes,
				{ rdoCode: company.rdoCode }
			)
		)
	}

	private percentageTaxRegistrationStart(
		company: typeof companies.$inferSelect,
		periodStart: string,
		periodEnd: string
	) {
		const registrations = Array.isArray(company.registeredTaxTypes)
			? company.registeredTaxTypes.filter(row => row && canonicalBirForm(row.formType) === "2551Q")
			: []
		const dates = [...new Set(registrations.map(row => row.filingStartDate))]
		if (dates.length !== 1 || !isFilingDate(dates[0]))
			throw new BadRequestException(
				"Form 2551Q requires one valid, unambiguous registered filing start date in Company Profile."
			)
		const start = dates[0]
		if (start > periodStart)
			throw new BadRequestException(
				`Form 2551Q registration starts on ${start}, after the selected quarter begins (${periodStart} to ${periodEnd}). Review the actual registration and prepare any first or short-period return manually.`
			)
		return start
	}

	async listReports(input: ReportListInput, actorId: string): Promise<ReportOutput[]> {
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		const registered =
			workspace.quanbyBirAdmin || isPlatformAdministrator(actorId)
				? [...BIR_FORM_CODES]
				: registeredBirFormCodes(company.registeredTaxTypes)
		if (input.reportType && ["2550Q", "2551Q"].includes(input.reportType))
			this.assertRegisteredForm(company, input.reportType, actorId, workspace.quanbyBirAdmin)
		const conditions = [
			eq(birReportRuns.companyId, workspace.companyId),
			input.reportType ? eq(birReportRuns.reportType, input.reportType) : undefined,
			input.status ? eq(birReportRuns.status, input.status) : undefined,
			input.periodStart
				? gte(birReportRuns.periodStart, startOfDate(input.periodStart))
				: undefined,
			input.periodEnd ? lte(birReportRuns.periodEnd, endOfDate(input.periodEnd)) : undefined,
		].filter(Boolean)
		const rows = await this.db
			.select()
			.from(birReportRuns)
			.where(and(...conditions))
			.orderBy(desc(birReportRuns.generatedAt), desc(birReportRuns.id))
		return rows
			.filter(
				row => !["2550Q", "2551Q"].includes(row.reportType) || registered.includes(row.reportType)
			)
			.map(row => this.mapReport(row))
	}

	async getReport(id: number, actorId: string): Promise<ReportDetailOutput> {
		const workspace = await this.resolveWorkspace(actorId)
		const [row] = await this.db
			.select()
			.from(birReportRuns)
			.where(and(eq(birReportRuns.id, id), eq(birReportRuns.companyId, workspace.companyId)))
			.limit(1)
		if (!row) throw new NotFoundException("BIR report run not found.")
		if (["2550Q", "2551Q"].includes(row.reportType))
			this.assertRegisteredForm(
				await this.getCompany(workspace.companyId),
				row.reportType,
				actorId,
				workspace.quanbyBirAdmin
			)
		const lines = await this.db
			.select()
			.from(birReportLines)
			.where(eq(birReportLines.reportRunId, row.id))
			.orderBy(asc(birReportLines.lineNo))
		return {
			...this.mapReport(row),
			lines: lines.map(line => ({
				id: line.id,
				lineNo: line.lineNo,
				sourceBookRecordId: line.sourceBookRecordId,
				category: line.category,
				amount: money(line.amount),
				snapshot: line.snapshot,
				createdAt: line.createdAt.toISOString(),
			})),
		}
	}

	/**
	 * A read-only, live calculation for the 2550Q workspace. It intentionally
	 * reads only the posted Sales Book and Purchases Book rows, so collections
	 * and disbursements cannot double-count the VAT already recognised by their
	 * source invoice.
	 */
	async preview2550Q(
		input: Preview2550QInput,
		actorId: string
	): Promise<V1Outputs["birReports"]["preview2550Q"]> {
		validatePeriod(input.periodStart, input.periodEnd, true)
		const workspace = await this.resolveWorkspace(actorId)
		this.assertEligibleTaxRegime(
			await this.getCompany(workspace.companyId),
			"2550Q",
			actorId,
			workspace.quanbyBirAdmin
		)
		const branchId = await this.resolveBranch(input.branchId, { ...workspace, branchId: null })
		const books = await this.loadPostedBooks(
			workspace.companyId,
			branchId,
			input.periodStart,
			input.periodEnd
		)
		const summary = calculation(() =>
			compute2550QSummary(
				books.map(row => ({
					journalKind: row.journalKind,
					taxTreatment: row.taxTreatment,
					grossAmount: row.grossAmount,
					vatRate: row.vatRate,
					taxComponents: row.taxComponents,
				}))
			)
		)

		return {
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			sourceCount: books.length,
			summary,
		}
	}

	async generateReport(input: ReportGenerateInput, actorId: string): Promise<ReportDetailOutput> {
		validatePeriod(
			input.periodStart,
			input.periodEnd,
			input.reportType === "2550Q" || input.reportType === "2551Q"
		)
		if (STATUTORY_SALES_REPORT_TYPES.has(input.reportType as StatutorySalesReportType)) {
			return this.generateStatutorySalesReport(input, actorId)
		}
		if (input.reportType !== "2550Q" && input.reportType !== "2551Q") {
			throw new BadRequestException("Unsupported automated BIR report type.")
		}
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		this.assertEligibleTaxRegime(company, input.reportType, actorId, workspace.quanbyBirAdmin)
		const registrationStartDate =
			input.reportType === "2551Q"
				? this.percentageTaxRegistrationStart(company, input.periodStart, input.periodEnd)
				: undefined
		const branchId = await this.resolveBranch(input.branchId, { ...workspace, branchId: null })
		const books = await this.loadPostedBooks(
			workspace.companyId,
			branchId,
			input.periodStart,
			input.periodEnd
		)
		const snapshots = books.map(row => ({
			journalKind: row.journalKind,
			taxTreatment: row.taxTreatment,
			grossAmount: row.grossAmount,
			vatRate: row.vatRate,
			taxComponents: row.taxComponents,
		}))

		let summary: Record<string, unknown> = {}
		if (input.reportType === "2550Q") {
			summary = {
				...calculation(() => compute2550QSummary(snapshots)),
				vatReviewVersion: 1,
				sourceCount: books.length,
				calculationVersion: "exact-cent-v2",
			}
		} else if (input.reportType === "2551Q") {
			// Invoice-code entry dates/defaults do not establish the company's tax
			// registration or its historical liability. Use the registered period and
			// verified posted classifications for this Section 116 (PT010) calculation.
			const expectedRate = section116Rate(input.periodStart, input.periodEnd)
			summary = {
				...calculation(() => compute2551QSummary(snapshots, expectedRate)),
				registrationStartDate,
				percentageTaxBasis: "section-116-v1",
				percentageTaxAtc: "PT010",
				calculationVersion: "exact-cent-v2",
				sourceCount: books.length,
			}
		}

		const sourcePayload = {
			reportType: input.reportType,
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			branchId,
			books: books.map(row => [
				row.id,
				row.updatedAt.toISOString(),
				row.grossAmount,
				row.postingStatus,
				row.documentDate.toISOString(),
				row.taxTreatment,
				row.vatRate,
				row.taxComponents ?? null,
			]),
			summary,
		}
		const sourceHash = createHash("sha256").update(JSON.stringify(sourcePayload)).digest("hex")
		const [existing] = await this.db
			.select()
			.from(birReportRuns)
			.where(
				and(
					eq(birReportRuns.companyId, workspace.companyId),
					eq(birReportRuns.reportType, input.reportType),
					eq(birReportRuns.sourceHash, sourceHash),
					inArray(birReportRuns.status, [
						"draft",
						"generated",
						"reviewed",
						"finalized",
						"submitted",
					])
				)
			)
			.limit(1)
		if (existing) return this.getReport(existing.id, actorId)

		const reportId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(birReportRuns)
				.values({
					companyId: workspace.companyId,
					branchId,
					reportType: input.reportType,
					periodStart: startOfDate(input.periodStart),
					periodEnd: endOfDate(input.periodEnd),
					status: "generated",
					filters: { branchId },
					summary,
					sourceHash,
					generatedById: actorId,
				})
				.returning({ id: birReportRuns.id })
			if (!created) throw new BadRequestException("Failed to create BIR report run.")

			if (books.length) {
				await tx.insert(birReportLines).values(
					books.map((row, index) => ({
						reportRunId: created.id,
						lineNo: index + 1,
						sourceBookRecordId: row.id,
						category: `${row.journalKind}:${row.taxTreatment}`,
						amount: money(row.grossAmount),
						snapshot: this.bookSnapshot(row),
					}))
				)
			}
			await tx.insert(auditLogs).values({
				companyId: workspace.companyId,
				branchId,
				userId: actorId,
				userName: workspace.userName,
				action: "create",
				module: "bir_reports",
				entityName: "bir_report_run",
				entityId: String(created.id),
				activity: `Generated BIR ${input.reportType} report for ${input.periodStart} to ${input.periodEnd}`,
				newValues: { summary, sourceHash, sourceCount: books.length },
			})
			return created.id
		})
		return this.getReport(reportId, actorId)
	}

	async setReportStatus(input: ReportStatusInput, actorId: string): Promise<ReportDetailOutput> {
		const current = await this.getReport(input.id, actorId)
		if (["finalized", "submitted"].includes(input.status))
			await requireLiveCompanyProfile(current.companyId)
		if (current.reportType === "0605") {
			throw new BadRequestException(
				"Historic 0605 report runs are read-only. Create payment forms from finalized tax returns instead."
			)
		}
		if (!canTransitionBirStatus(current.status as BirRecordStatus, input.status)) {
			throw new BadRequestException(
				`BIR report status cannot change from ${current.status} to ${input.status}.`
			)
		}
		await this.db
			.update(birReportRuns)
			.set({ status: input.status })
			.where(eq(birReportRuns.id, input.id))
		await this.writeAudit(
			actorId,
			current.companyId,
			current.branchId,
			"update",
			"bir_reports",
			"bir_report_run",
			String(input.id),
			`Changed BIR ${current.reportType} report status to ${input.status}`,
			{ status: input.status }
		)
		return this.getReport(input.id, actorId)
	}

	async reviewReport(id: number, actorId: string) {
		return this.setReportStatus({ id, status: "reviewed" }, actorId)
	}

	async finalizeReport(id: number, actorId: string) {
		return this.setReportStatus({ id, status: "finalized" }, actorId)
	}

	async exportReport(input: ReportExportInput, actorId: string) {
		const report = await this.getReport(input.id, actorId)
		const fileName = `BIR-${report.reportType}-${report.periodStart}-${report.id}.${input.format}`
		const content =
			input.format === "json"
				? JSON.stringify(report, null, 2)
				: [
						["Report Type", report.reportType],
						["Period Start", report.periodStart],
						["Period End", report.periodEnd],
						["Status", report.status],
						[],
						["Summary Key", "Value"],
						...Object.entries(report.summary),
						[],
						["Line", "Source Book Record", "Category", "Amount", "Immutable Snapshot"],
						...report.lines.map(line => [
							line.lineNo,
							line.sourceBookRecordId,
							line.category,
							line.amount,
							JSON.stringify(line.snapshot),
						]),
					]
						.map(row => row.map(csvValue).join(","))
						.join("\r\n")
		await this.db
			.update(birReportRuns)
			.set({ outputPath: fileName })
			.where(and(eq(birReportRuns.id, report.id), eq(birReportRuns.companyId, report.companyId)))
		await this.writeAudit(
			actorId,
			report.companyId,
			report.branchId,
			"update",
			"bir_reports",
			"bir_report_run",
			String(report.id),
			`Exported BIR ${report.reportType} report as ${input.format.toUpperCase()}`,
			{ fileName, format: input.format }
		)
		return {
			fileName,
			mimeType: input.format === "csv" ? "text/csv;charset=utf-8" : "application/json",
			encoding: "utf8" as const,
			content,
			generatedAt: new Date().toISOString(),
		}
	}

	/** Records print/PDF evidence without recalculating a persisted report snapshot. */
	async recordReportOutput(input: ReportOutputRecordInput, actorId: string) {
		const report = await this.getReport(input.id, actorId)
		const generatedAt = new Date().toISOString()
		await this.writeAudit(
			actorId,
			report.companyId,
			report.branchId,
			"update",
			"bir_reports",
			"bir_report_run",
			String(report.id),
			`${input.kind === "pdf" ? "Exported PDF for" : "Printed"} BIR ${report.reportType} report`,
			{ kind: input.kind, generatedAt, sourceHash: report.sourceHash }
		)
		return this.getReport(report.id, actorId)
	}

	private async generateStatutorySalesReport(
		input: ReportGenerateInput,
		actorId: string
	): Promise<ReportDetailOutput> {
		const reportType = input.reportType as StatutorySalesReportType
		const workspace = await this.resolveWorkspace(actorId)
		const branchId = await this.resolveBranch(input.branchId, workspace)
		const filters = {
			branchId,
			terminalId: input.terminalId ?? null,
			taxTreatment: input.taxTreatment ?? null,
			salesStatus: input.salesStatus ?? null,
			beneficiaryCategory: input.beneficiaryCategory ?? null,
		}
		const lines = await this.buildStatutorySalesLines({
			companyId: workspace.companyId,
			branchId,
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			reportType,
			filters,
		})
		const summary = this.summarizeStatutorySalesLines(lines, reportType)
		const sourcePayload = {
			reportType,
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			filters,
			lines: lines.map(line => [
				line.sourceBookRecordId,
				line.category,
				line.amount,
				line.snapshot,
			]),
			summary,
		}
		const sourceHash = createHash("sha256").update(JSON.stringify(sourcePayload)).digest("hex")
		const [existing] = await this.db
			.select({ id: birReportRuns.id })
			.from(birReportRuns)
			.where(
				and(
					eq(birReportRuns.companyId, workspace.companyId),
					eq(birReportRuns.reportType, reportType),
					eq(birReportRuns.sourceHash, sourceHash),
					inArray(birReportRuns.status, [
						"draft",
						"generated",
						"reviewed",
						"finalized",
						"submitted",
					])
				)
			)
			.limit(1)
		if (existing) return this.getReport(existing.id, actorId)

		const reportId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(birReportRuns)
				.values({
					companyId: workspace.companyId,
					branchId,
					reportType,
					periodStart: startOfDate(input.periodStart),
					periodEnd: endOfDate(input.periodEnd),
					status: "generated",
					filters,
					summary,
					sourceHash,
					generatedById: actorId,
				})
				.returning({ id: birReportRuns.id })
			if (!created) throw new BadRequestException("Failed to persist the statutory sales report.")
			if (lines.length) {
				await tx.insert(birReportLines).values(
					lines.map((line, index) => ({
						reportRunId: created.id,
						lineNo: index + 1,
						sourceBookRecordId: line.sourceBookRecordId,
						category: line.category,
						amount: line.amount,
						snapshot: line.snapshot,
					}))
				)
			}
			await tx.insert(auditLogs).values({
				companyId: workspace.companyId,
				branchId,
				userId: actorId,
				userName: workspace.userName,
				action: "create",
				module: "bir_reports",
				entityName: "statutory_sales_report_run",
				entityId: String(created.id),
				activity: `Generated ${reportType} from ${lines.length} posted source records`,
				newValues: { filters, summary, sourceHash, sourceCount: lines.length },
			})
			return created.id
		})
		return this.getReport(reportId, actorId)
	}

	private async buildStatutorySalesLines(input: {
		companyId: string
		branchId: number | null
		periodStart: string
		periodEnd: string
		reportType: StatutorySalesReportType
		filters: Record<string, string | number | null>
	}) {
		const isAdjustment = new Set(["void_transactions", "refund_transactions", "sales_returns"])
		const beneficiaryType =
			input.reportType === "senior_citizen_sales"
				? "senior_citizen"
				: input.reportType === "pwd_sales"
					? "pwd"
					: input.reportType === "national_athlete_coach_sales"
						? "national_athlete_coach"
						: input.reportType === "solo_parent_sales"
							? "solo_parent"
							: input.filters.beneficiaryCategory

		if (isAdjustment.has(input.reportType)) {
			const documentType =
				input.reportType === "void_transactions"
					? "void"
					: input.reportType === "refund_transactions"
						? "refund"
						: "sales_return"
			const rows = await this.db
				.select({ document: adjustmentDocuments, invoice: salesInvoices })
				.from(adjustmentDocuments)
				.innerJoin(salesInvoices, eq(adjustmentDocuments.originalSalesInvoiceId, salesInvoices.id))
				.where(
					and(
						eq(adjustmentDocuments.companyId, input.companyId),
						eq(adjustmentDocuments.documentType, documentType),
						gte(adjustmentDocuments.issuedAt, manilaPeriodStart(input.periodStart)),
						lte(adjustmentDocuments.issuedAt, manilaPeriodEnd(input.periodEnd)),
						input.branchId ? eq(adjustmentDocuments.branchId, input.branchId) : undefined,
						input.filters.terminalId
							? eq(adjustmentDocuments.terminalId, Number(input.filters.terminalId))
							: undefined,
						input.filters.salesStatus
							? eq(
									salesInvoices.status,
									input.filters.salesStatus as typeof salesInvoices.status._.data
								)
							: undefined
					)
				)
			return rows.map(row => {
				const adjustmentSnapshot = row.document.adjustmentSnapshot as Record<string, unknown>
				return {
					sourceBookRecordId: null,
					category: input.reportType,
					amount: money((adjustmentSnapshot.adjustmentAmount as string | number) ?? 0),
					snapshot: {
						adjustmentDocumentNo: row.document.documentNo,
						adjustmentType: row.document.documentType,
						originalDocumentNo: row.document.originalDocumentNo,
						originalInvoiceId: row.invoice.id,
						receiptNo: row.invoice.receiptNo,
						invoiceNo: row.invoice.invoiceNo,
						transactionDate: row.invoice.transactionDate.toISOString(),
						terminalId: row.invoice.terminalId,
						reason: adjustmentSnapshot.reason,
						vatReversal: adjustmentSnapshot.vatReversal,
						refundMethod: adjustmentSnapshot.refundMethod,
						resultingBalance: adjustmentSnapshot.resultingBalance,
					},
				}
			})
		}

		if (input.reportType === "discount_summary" || beneficiaryType) {
			const rows = await this.db
				.select({ discount: salesDiscounts, invoice: salesInvoices })
				.from(salesDiscounts)
				.innerJoin(salesInvoices, eq(salesDiscounts.salesInvoiceId, salesInvoices.id))
				.where(
					and(
						eq(salesInvoices.companyId, input.companyId),
						inArray(salesInvoices.status, [
							"posted",
							"paid",
							"partially_paid",
							"voided",
							"refunded",
						]),
						gte(salesInvoices.transactionDate, manilaPeriodStart(input.periodStart)),
						lte(salesInvoices.transactionDate, manilaPeriodEnd(input.periodEnd)),
						isNotNull(salesDiscounts.approvedById),
						input.branchId ? eq(salesInvoices.branchId, input.branchId) : undefined,
						input.filters.terminalId
							? eq(salesInvoices.terminalId, Number(input.filters.terminalId))
							: undefined,
						beneficiaryType
							? eq(
									salesDiscounts.discountType,
									beneficiaryType as typeof salesDiscounts.discountType._.data
								)
							: undefined,
						input.filters.salesStatus
							? eq(
									salesInvoices.status,
									input.filters.salesStatus as typeof salesInvoices.status._.data
								)
							: undefined
					)
				)
			return rows
				.filter(
					row =>
						row.discount.approvedById &&
						Number(row.discount.amount) !== 0 &&
						isEligibleStatutorySalesStatus(row.invoice.status)
				)
				.map(row => ({
					sourceBookRecordId: null,
					category: row.discount.discountType,
					amount: money(row.discount.amount),
					snapshot: {
						discountId: row.discount.id,
						invoiceId: row.invoice.id,
						receiptNo: row.invoice.receiptNo,
						invoiceNo: row.invoice.invoiceNo,
						transactionNo: row.invoice.transactionNo,
						transactionDate: row.invoice.transactionDate.toISOString(),
						beneficiaryCategory: row.discount.discountType,
						beneficiaryName: row.discount.beneficiaryName,
						beneficiaryIdNo: row.discount.beneficiaryIdNo,
						beneficiaryEvidence: row.discount.beneficiaryEvidence,
						discountBasis: row.discount.discountBasis,
						discountAmount: money(row.discount.amount),
						vatImpactAmount: money(row.discount.vatImpactAmount),
						netSale: money(row.invoice.netAmount),
						taxTreatment:
							Number(row.invoice.vatableAmount) > 0
								? "vatable"
								: Number(row.invoice.zeroRatedAmount) > 0
									? "zero_rated"
									: "tax_exempt",
					},
				}))
		}

		const books = await this.db
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, input.companyId),
					eq(looseleafSourceDocuments.journalKind, "sales_book"),
					eq(looseleafSourceDocuments.postingStatus, "posted"),
					gte(looseleafSourceDocuments.documentDate, manilaPeriodStart(input.periodStart)),
					lte(looseleafSourceDocuments.documentDate, manilaPeriodEnd(input.periodEnd)),
					input.branchId ? eq(looseleafSourceDocuments.branchId, input.branchId) : undefined,
					input.filters.taxTreatment
						? eq(
								looseleafSourceDocuments.taxTreatment,
								input.filters.taxTreatment as typeof looseleafSourceDocuments.taxTreatment._.data
							)
						: undefined
				)
			)
			.orderBy(asc(looseleafSourceDocuments.documentDate), asc(looseleafSourceDocuments.id))
		const invoiceIds = books
			.filter(
				book => book.sourceModule === "sales-invoice" && /^\d+$/.test(book.sourceRecordId ?? "")
			)
			.map(book => Number(book.sourceRecordId))
		const invoices = invoiceIds.length
			? await this.db
					.select()
					.from(salesInvoices)
					.where(
						and(eq(salesInvoices.companyId, input.companyId), inArray(salesInvoices.id, invoiceIds))
					)
			: []
		const invoiceById = new Map(invoices.map(invoice => [invoice.id, invoice]))
		return books
			.filter(book => {
				const invoice = invoiceById.get(Number(book.sourceRecordId))
				if (input.filters.terminalId && invoice?.terminalId !== Number(input.filters.terminalId))
					return false
				if (input.filters.salesStatus && invoice?.status !== input.filters.salesStatus) return false
				return input.reportType !== "vat_output_sales_summary" || book.taxTreatment === "vatable"
			})
			.map(book => ({
				sourceBookRecordId: book.id,
				category: `${book.journalKind}:${book.taxTreatment}`,
				amount: money(book.grossAmount),
				snapshot: this.bookSnapshot(book),
			}))
	}

	private summarizeStatutorySalesLines(
		lines: Array<{ category: string; amount: string; snapshot: Record<string, unknown> }>,
		reportType: StatutorySalesReportType
	) {
		const total = lines.reduce((sum, line) => sum + cents(line.amount), 0n)
		const vat = lines.reduce((sum, line) => {
			if (line.snapshot.vatReversal !== undefined)
				return sum + cents(String(line.snapshot.vatReversal ?? "0"))
			if (line.snapshot.vatImpactAmount !== undefined)
				return sum + cents(String(line.snapshot.vatImpactAmount ?? "0"))
			if (line.snapshot.taxTreatment !== "vatable") return sum
			const summary = compute2550QSummary([
				{
					journalKind: "sales_book",
					taxTreatment: "vatable",
					grossAmount: line.amount,
					vatRate: String(line.snapshot.vatRate ?? "0.12"),
					taxComponents: line.snapshot.taxComponents as BirTaxComponents | undefined,
				},
			])
			return sum + cents(summary.outputVat)
		}, 0n)
		const discountTotal = lines.reduce(
			(sum, line) => sum + cents(String(line.snapshot.discountAmount ?? "0")),
			0n
		)
		return {
			reportLabel: reportType,
			sourceCount: lines.length,
			grossTotal: centsMoney(total),
			discountTotal: centsMoney(discountTotal),
			vatTotal: centsMoney(vat < 0n ? -vat : vat),
			netTotal: centsMoney(total - discountTotal),
		}
	}

	async listForms(input: FormListInput, actorId: string): Promise<FormOutput[]> {
		if (input.formType === "2307")
			throw new BadRequestException(
				"Use the direction-specific Sales/Purchases Form 2307 certificate lists."
			)
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		const registered =
			workspace.quanbyBirAdmin || isPlatformAdministrator(actorId)
				? [...BIR_FORM_CODES]
				: registeredBirFormCodes(company.registeredTaxTypes)
		if (input.formType)
			this.assertRegisteredForm(company, input.formType, actorId, workspace.quanbyBirAdmin)
		if (!registered.length) return []
		const conditions = [
			ne(birFormRecords.formType, "2307"),
			inArray(birFormRecords.formType, registered),
			eq(birFormRecords.companyId, workspace.companyId),
			input.formType ? eq(birFormRecords.formType, input.formType) : undefined,
			input.filingYear ? eq(birFormRecords.filingYear, input.filingYear) : undefined,
			input.status ? eq(birFormRecords.status, input.status) : undefined,
		].filter(Boolean)
		const rows = await this.db
			.select()
			.from(birFormRecords)
			.where(and(...conditions))
			.orderBy(desc(birFormRecords.updatedAt), desc(birFormRecords.id))
		return rows.map(row => this.mapForm(row))
	}

	async getForm(id: number, actorId: string): Promise<FormOutput> {
		const workspace = await this.resolveWorkspace(actorId)
		const [row] = await this.db
			.select()
			.from(birFormRecords)
			.where(and(eq(birFormRecords.id, id), eq(birFormRecords.companyId, workspace.companyId)))
			.limit(1)
		if (!row) throw new NotFoundException("BIR form record not found.")
		if (row.formType === "2307") {
			if (row.formData.direction !== "sales" && row.formData.direction !== "purchases")
				throw new BadRequestException(
					"Legacy Form 2307 has no verified sales/purchases direction. Review it before migration."
				)
			return new CreditableWithholdingService().get(
				{ id, direction: row.formData.direction },
				actorId
			)
		}
		this.assertRegisteredForm(
			await this.getCompany(workspace.companyId),
			row.formType,
			actorId,
			workspace.quanbyBirAdmin
		)
		return this.mapForm(row)
	}

	async saveForm(input: FormSaveInput, actorId: string): Promise<FormOutput> {
		if (input.formType === "2307")
			throw new BadRequestException(
				"Save Form 2307 through its Sales/Purchases certificate workspace so direction, company and supporting sources are validated."
			)
		if (!SUPPORTED_BIR_FORMS.has(input.formType))
			throw new BadRequestException("Unsupported BIR form type.")
		if (!Number.isInteger(input.filingYear) || input.filingYear < 1900 || input.filingYear > 9999)
			throw new BadRequestException("Enter a valid four-digit filing year.")
		if (Boolean(input.periodStart) !== Boolean(input.periodEnd))
			throw new BadRequestException("Provide both return period dates.")
		if (input.periodStart && input.periodEnd) validatePeriod(input.periodStart, input.periodEnd)
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		this.assertRegisteredForm(company, input.formType, actorId, workspace.quanbyBirAdmin)
		if (input.formType === "1701")
			assert1701IdentityBinding(company, input.filingYear, input.formData)
		let branchId = await this.resolveBranch(input.branchId, workspace)
		if (
			input.formType === "1604-F" &&
			(input.formData.afVersion === 1 ||
				["generated", "reviewed", "finalized", "submitted"].includes(input.status ?? "draft"))
		) {
			if (input.branchId || input.reportRunId)
				throw new BadRequestException(
					"Annual withholding generation requires company-wide sources."
				)
			const period = afPeriod(input.formData.year)
			if (
				input.filingYear !== Number(period.year) ||
				input.periodStart !== period.start ||
				input.periodEnd !== period.end
			)
				throw new BadRequestException(
					"Annual filing year and dates must match the generated calendar-year sources."
				)
			branchId = null
			const verified = await new AnnualWithholdingService().verify(
				input.formData,
				actorId,
				["reviewed", "finalized", "submitted"].includes(input.status ?? "draft"),
				input.status === "submitted"
			)
			input = {
				...input,
				formData: {
					...input.formData,
					...verified,
					...this.companyPrefill(company),
					tin: birTinWithBranch(company),
					withholdingAgentName: company.legalName,
				},
			}
		}
		if (
			input.formType === "1601-FQ" &&
			(input.formData.fqVersion === 1 ||
				["generated", "reviewed", "finalized", "submitted"].includes(input.status ?? "draft"))
		) {
			if (input.branchId || input.reportRunId)
				throw new BadRequestException(
					"Automatic 1601-FQ uses a company-wide quarterly withholding snapshot."
				)
			branchId = null
			const verified = await new QuarterlyWithholdingService().verify(
				input.formData,
				actorId,
				["reviewed", "finalized", "submitted"].includes(input.status ?? "draft")
			)
			input = {
				...input,
				formData: {
					...input.formData,
					...verified,
					...this.companyPrefill(company),
					tin: birTinWithBranch(company),
					withholdingAgentName: company.legalName,
				},
			}
		}
		if (
			input.formType === "0619-F" &&
			["reviewed", "finalized", "submitted"].includes(input.status ?? "draft")
		)
			await new FinalWithholdingService().verify(input.formData, actorId, true)
		if (input.formType === "0619-F" && input.formData.fwtVersion === 1) {
			if (input.branchId)
				throw new BadRequestException(
					"Automatic 0619-F currently requires company-wide consolidation."
				)
			branchId = null
			const verified = await new FinalWithholdingService().verify(input.formData, actorId)
			input = {
				...input,
				formData: {
					...input.formData,
					...verified,
					...this.companyPrefill(company),
					tin: birTinWithBranch(company),
					withholdingAgentName: company.legalName,
				},
			}
		}
		let linkedReport: ReportDetailOutput | null = null
		let lockedLinked0605Data: Record<string, unknown> | null = null
		let lockedVatData: Record<string, unknown> | null = null
		if (input.reportRunId) {
			if (!["2550Q", "2551Q", "0605"].includes(input.formType))
				throw new BadRequestException(
					"This manually prepared form cannot link to an unrelated sales-tax report."
				)
			const report = await this.getReport(input.reportRunId, actorId)
			if (report.status === "voided")
				throw new BadRequestException("A form cannot be linked to a voided report.")
			if (
				(input.periodStart && input.periodStart !== report.periodStart) ||
				(input.periodEnd && input.periodEnd !== report.periodEnd)
			)
				throw new BadRequestException("The form period must match its linked source report.")
			if (input.formType === "2550Q" || input.formType === "2551Q") {
				if (report.reportType !== input.formType)
					throw new BadRequestException("The report type must match the selected tax form.")
				if (input.branchId && report.branchId !== input.branchId)
					throw new BadRequestException("The form must use its source report's branch.")
				linkedReport = report
				branchId = report.branchId
				const prefill = await this.prefillForm(
					{
						formType: input.formType,
						reportRunId: report.id,
						periodStart: report.periodStart,
						periodEnd: report.periodEnd,
					},
					actorId
				)
				lockedVatData = Object.fromEntries(
					(input.formType === "2551Q"
						? ["periodType", "yearEndedMonth", "yearEndedYear", "quarter", "scheduleRows"]
						: [
								"periodType",
								"yearEndedMonth",
								"yearEndedYear",
								"quarter",
								"periodFrom",
								"periodTo",
								"vatableSales",
								"vatableOutputTax",
								"zeroRatedSales",
								"exemptSales",
								"domesticPurchases",
								"domesticPurchasesInputTax",
								"domesticPurchasesNoInputTax",
								"vatExemptImportations",
								"exemptSalesForAllocation",
								"totalSalesForAllocation",
							]
					).map(key => [key, prefill.formData[key]])
				)
				if (input.formType === "2550Q") {
					const sources = calculation(() => vatPurchaseSources(report.lines))
					const purchaseReviewRows = mergeVatPurchaseReviews(
						sources,
						input.formData.purchaseReviewRows
					)
					lockedVatData = {
						...lockedVatData,
						...vatPurchaseAmounts(purchaseReviewRows),
						purchaseReviewRows,
						vatReviewVersion: 1,
						sourceReportLinked: true,
						nilReturn: report.lines.length === 0,
					}
				}
			}
			if (input.formType === "0605") {
				const payment = await this.prepareLinked0605Form(company, report)
				if (!payment.supported) {
					throw new BadRequestException(payment.reason ?? "Unable to prepare linked Form 0605.")
				}
				if (input.branchId && report.branchId && input.branchId !== report.branchId) {
					throw new BadRequestException("The linked 0605 form must use the return's branch.")
				}
				linkedReport = report
				lockedLinked0605Data = payment.formData
				branchId = report.branchId ?? branchId
			}
		}
		const now = new Date()
		const requestedStatus = input.status ?? "draft"
		const linkedPeriodEnd = linkedReport
			? new Date(`${linkedReport.periodEnd}T00:00:00.000Z`)
			: null
		let formNumber =
			input.formType === "1604-F" && input.formData.afVersion === 1
				? `BIR-1604-F-${input.formData.year}-${input.formData.originalFormId || "original"}`
				: input.formType === "1601-FQ" && input.formData.fqVersion === 1
					? `BIR-1601-FQ-${input.formData.year}-Q${input.formData.quarter}-${input.formData.originalFormId || "original"}`
					: input.formType === "0619-F" && input.formData.fwtVersion === 1
						? `BIR-0619-F-${input.formData.monthOf}-${input.formData.taxTypeCode}-${input.formData.originalFormId || "original"}`
						: linkedReport && input.formType === "0605"
							? `BIR-0605-${linkedReport.reportType}-${linkedReport.id}`
							: input.formNumber?.trim() ||
								`BIR-${input.formType}-${input.filingYear}-${Date.now().toString(36).toUpperCase()}`
		if (input.formType === "1604-F" && input.formData.afVersion === 1) {
			const prior = await this.db
				.select()
				.from(birFormRecords)
				.where(
					and(
						eq(birFormRecords.companyId, workspace.companyId),
						eq(birFormRecords.formType, "1604-F")
					)
				)
			const same = prior.filter(
				r =>
					r.formData.afVersion === 1 &&
					r.formData.year === input.formData.year &&
					(r.formData.originalFormId ?? null) === (input.formData.originalFormId ?? null)
			)
			const active = same.find(r => r.status !== "voided")
			if (active) formNumber = active.formNumber
			else if (same.length) formNumber += `-R${same.length + 1}`
		}
		if (input.formType === "1601-FQ" && input.formData.fqVersion === 1) {
			const prior = await this.db
				.select()
				.from(birFormRecords)
				.where(
					and(
						eq(birFormRecords.companyId, workspace.companyId),
						eq(birFormRecords.formType, "1601-FQ")
					)
				)
			const same = prior.filter(
				row =>
					row.formData.fqVersion === 1 &&
					row.formData.year === input.formData.year &&
					row.formData.quarter === input.formData.quarter &&
					(row.formData.originalFormId ?? null) === (input.formData.originalFormId ?? null)
			)
			const active = same.find(row => row.status !== "voided")
			if (active) formNumber = active.formNumber
			else if (same.length) formNumber += `-R${same.length + 1}`
		}
		if (input.formType === "0619-F" && input.formData.fwtVersion === 1) {
			const prior = await this.db
				.select()
				.from(birFormRecords)
				.where(
					and(
						eq(birFormRecords.companyId, workspace.companyId),
						eq(birFormRecords.formType, "0619-F")
					)
				)
			const sameIdentity = prior.filter(
				row =>
					row.formData.fwtVersion === 1 &&
					row.formData.monthOf === input.formData.monthOf &&
					row.formData.taxTypeCode === input.formData.taxTypeCode &&
					(row.formData.originalFormId ?? null) === (input.formData.originalFormId ?? null)
			)
			const active = sameIdentity.find(row => row.status !== "voided")
			if (active) formNumber = active.formNumber
			else if (sameIdentity.length) formNumber += `-R${sameIdentity.length + 1}`
		}
		let formData = lockedLinked0605Data
			? { ...input.formData, ...lockedLinked0605Data }
			: { ...input.formData, ...lockedVatData }
		if (input.formType === "2550Q") {
			formData = normalizeVatReturn(formData)
			if (["reviewed", "finalized", "submitted"].includes(requestedStatus)) {
				calculation(() => assertVatReturnReady(formData))
				if (input.reportRunId) await this.assertVatSourcesCurrent(input.reportRunId, actorId)
			}
		}
		calculation(() => validatePersistedBirData(input.formType, formData))
		calculation(() =>
			validateBirFormMetadata(input.formType, formData, {
				filingYear: linkedPeriodEnd?.getUTCFullYear() ?? input.filingYear,
				periodStart: linkedReport?.periodStart ?? input.periodStart,
				periodEnd: linkedReport?.periodEnd ?? input.periodEnd,
			})
		)
		const values = {
			branchId,
			reportRunId: input.reportRunId ?? null,
			formType: input.formType,
			formVersion: input.formVersion ?? "current",
			formNumber,
			filingYear: linkedPeriodEnd?.getUTCFullYear() ?? input.filingYear,
			periodStart: linkedReport
				? startOfDate(linkedReport.periodStart)
				: input.periodStart
					? startOfDate(input.periodStart)
					: null,
			periodEnd: linkedReport
				? endOfDate(linkedReport.periodEnd)
				: input.periodEnd
					? endOfDate(input.periodEnd)
					: null,
			taxpayerTin: company.tin,
			taxpayerName: company.legalName,
			status: requestedStatus,
			formData,
			templatePath: input.templatePath,
			outputPath: input.outputPath ?? null,
			updatedById: actorId,
			filedAt: requestedStatus === "submitted" ? now : null,
			updatedAt: now,
		}

		let id: number
		const [matchingNumber] = input.id
			? []
			: await this.db
					.select({ id: birFormRecords.id })
					.from(birFormRecords)
					.where(
						and(
							eq(birFormRecords.companyId, workspace.companyId),
							eq(birFormRecords.formNumber, formNumber)
						)
					)
					.limit(1)
		const [matchingLinked0605] =
			input.id || input.formType !== "0605" || !input.reportRunId
				? []
				: await this.db
						.select({ id: birFormRecords.id })
						.from(birFormRecords)
						.where(
							and(
								eq(birFormRecords.companyId, workspace.companyId),
								eq(birFormRecords.formType, "0605"),
								eq(birFormRecords.reportRunId, input.reportRunId)
							)
						)
						.limit(1)
		const existingId = input.id ?? matchingNumber?.id ?? matchingLinked0605?.id
		if (existingId) {
			const current = await this.getForm(existingId, actorId)
			if (
				current.formType === "1604-F" &&
				current.formData.afVersion === 1 &&
				input.formData.afVersion !== 1
			)
				throw new BadRequestException("A generated annual return cannot become a manual draft.")
			if (
				current.formType === "1601-FQ" &&
				current.formData.fqVersion === 1 &&
				input.formData.fqVersion !== 1
			)
				throw new BadRequestException(
					"A generated quarterly withholding return cannot become a manual draft."
				)
			if (
				current.formType === "0619-F" &&
				current.formData.fwtVersion === 1 &&
				input.formData.fwtVersion !== 1
			)
				throw new BadRequestException(
					"A generated withholding return cannot be converted to a manual draft."
				)
			if (["reviewed", "finalized", "submitted", "voided"].includes(current.status)) {
				throw new BadRequestException(
					"Reviewed, finalized, submitted, or voided forms are immutable."
				)
			}
			if (current.formType !== input.formType)
				throw new BadRequestException("A saved form cannot change its BIR form type.")
			if (current.reportRunId && current.reportRunId !== input.reportRunId) {
				const canRefreshSource =
					["2550Q", "2551Q"].includes(current.formType) &&
					linkedReport?.reportType === current.formType &&
					linkedReport.companyId === current.companyId &&
					linkedReport.branchId === current.branchId &&
					linkedReport.periodStart === current.periodStart &&
					linkedReport.periodEnd === current.periodEnd &&
					linkedReport.summary.calculationVersion === "exact-cent-v2"
				if (!canRefreshSource)
					throw new BadRequestException(
						"A report-linked form can only refresh a validated source for the same company, tax type, branch, and filing period. Linked Form 0605 must retain its original tax-return reference."
					)
			}
			if (!canTransitionBirStatus(current.status as BirRecordStatus, requestedStatus)) {
				throw new BadRequestException(
					`BIR form status cannot change from ${current.status} to ${requestedStatus}.`
				)
			}
			const [updated] = await this.db
				.update(birFormRecords)
				.set(values)
				.where(
					and(
						eq(birFormRecords.id, existingId),
						eq(birFormRecords.companyId, workspace.companyId),
						inArray(birFormRecords.status, ["draft", "generated"])
					)
				)
				.returning({ id: birFormRecords.id })
			if (!updated)
				throw new BadRequestException("The form changed during saving. Reload it before editing.")
			id = updated.id
		} else {
			if (!new Set<BirRecordStatus>(["draft", "generated"]).has(requestedStatus)) {
				throw new BadRequestException("A new BIR form must start as draft or generated.")
			}
			const [created] = await this.db
				.insert(birFormRecords)
				.values({ companyId: workspace.companyId, createdById: actorId, createdAt: now, ...values })
				.returning({ id: birFormRecords.id })
			if (!created) throw new BadRequestException("Failed to save BIR form.")
			id = created.id
		}
		await this.writeAudit(
			actorId,
			workspace.companyId,
			branchId,
			existingId ? "update" : "create",
			"bir_forms",
			"bir_form_record",
			String(id),
			`${existingId ? "Updated" : "Created"} BIR ${input.formType} form ${formNumber}`,
			{ status: requestedStatus, reportRunId: input.reportRunId ?? null }
		)
		return this.getForm(id, actorId)
	}

	private async assertVatSourcesCurrent(reportId: number, actorId: string) {
		const original = await this.getReport(reportId, actorId)
		const latest = await this.generateReport(
			{
				reportType: "2550Q",
				branchId: original.branchId ?? undefined,
				periodStart: original.periodStart,
				periodEnd: original.periodEnd,
			},
			actorId
		)
		if (latest.sourceHash !== original.sourceHash)
			throw new BadRequestException(
				"Posted sources changed. Refresh the draft, or void and regenerate a reviewed return, before finalizing."
			)
	}

	async setFormStatus(input: FormStatusInput, actorId: string): Promise<FormOutput> {
		const current = await this.getForm(input.id, actorId)
		if (input.annualFilingEvidence) {
			if (current.formType !== "1604-F" || input.status !== "submitted")
				throw new BadRequestException(
					"Annual filing evidence is only recorded with an actual 1604-F filing."
				)
			current.formData = {
				...current.formData,
				alphalistValidationEvidence: input.annualFilingEvidence.validationReference,
				filingAcknowledgement: input.annualFilingEvidence.filingAcknowledgement,
			}
		}
		if (current.formType === "2307") {
			if (!input.expectedUpdatedAt)
				throw new ConflictException(
					"Reload the certificate and provide its observed revision before changing its status."
				)
			if (input.status === "draft" || input.status === "generated")
				throw new BadRequestException("Use the certificate lifecycle for Form 2307.")
			return new CreditableWithholdingService().status(
				{
					id: input.id,
					direction: current.formData.direction as "sales" | "purchases",
					status: input.status,
					expectedUpdatedAt: input.expectedUpdatedAt,
				},
				actorId
			)
		}
		if (
			current.formType === "1604-F" &&
			["generated", "reviewed", "finalized", "submitted"].includes(input.status)
		)
			await new AnnualWithholdingService().verify(
				current.formData,
				actorId,
				input.status !== "generated",
				input.status === "submitted"
			)
		if (
			current.formType === "1601-FQ" &&
			["generated", "reviewed", "finalized", "submitted"].includes(input.status)
		)
			await new QuarterlyWithholdingService().verify(
				current.formData,
				actorId,
				input.status !== "generated"
			)
		if (
			current.formType === "0619-F" &&
			["reviewed", "finalized", "submitted"].includes(input.status)
		)
			await new FinalWithholdingService().verify(current.formData, actorId, true)
		if (["finalized", "submitted"].includes(input.status))
			await requireLiveCompanyProfile(current.companyId)
		if (
			current.formType === "2550Q" &&
			["reviewed", "finalized", "submitted"].includes(input.status)
		) {
			calculation(() =>
				assertVatReturnReady({ ...current.formData, sourceReportLinked: !!current.reportRunId })
			)
			if (current.reportRunId && input.status !== "submitted")
				await this.assertVatSourcesCurrent(current.reportRunId, actorId)
		}
		if (input.status !== "voided")
			calculation(() => validatePersistedBirData(current.formType, current.formData))
		if (!canTransitionBirStatus(current.status as BirRecordStatus, input.status)) {
			throw new BadRequestException(
				`BIR form status cannot change from ${current.status} to ${input.status}.`
			)
		}
		const now = new Date()
		await this.db.transaction(async tx => {
			const [updated] = await tx
				.update(birFormRecords)
				.set({
					status: input.status,
					...(input.annualFilingEvidence ? { formData: current.formData } : {}),
					filedAt:
						input.status === "submitted" ? now : current.filedAt ? new Date(current.filedAt) : null,
					updatedById: actorId,
					updatedAt: now,
				})
				.where(
					and(
						eq(birFormRecords.id, input.id),
						eq(birFormRecords.companyId, current.companyId),
						eq(birFormRecords.status, current.status)
					)
				)
				.returning({ id: birFormRecords.id })
			if (!updated)
				throw new BadRequestException(
					"The form changed during review. Reload it before continuing."
				)
			if (
				current.formType === "2550Q" &&
				current.reportRunId &&
				["reviewed", "finalized", "submitted"].includes(input.status)
			) {
				await tx
					.update(birReportRuns)
					.set({ status: input.status })
					.where(
						and(
							eq(birReportRuns.id, current.reportRunId),
							eq(birReportRuns.companyId, current.companyId)
						)
					)
			}
		})
		await this.writeAudit(
			actorId,
			current.companyId,
			current.branchId,
			"update",
			"bir_forms",
			"bir_form_record",
			String(input.id),
			`Changed BIR ${current.formType} form status to ${input.status}`,
			{ status: input.status }
		)
		return this.getForm(input.id, actorId)
	}

	async deleteForm(input: { id: number }, actorId: string): Promise<void> {
		const form = await this.getForm(input.id, actorId)
		// Only a filed return is deletable. Enforced here rather than only in the row menu
		// so a direct API call cannot remove a draft that is still work in progress.
		if (form.status !== "submitted")
			throw new BadRequestException(
				"Only a filed return can be deleted. A draft cannot be deleted."
			)
		if (form.formType === "2307")
			throw new BadRequestException(
				"Delete Form 2307 through its Sales/Purchases certificate workspace so its supporting sources stay consistent."
			)
		// Remittances reference the form row directly, so the delete would otherwise fail
		// with a foreign-key error instead of an explanation.
		const [remittance] = await this.db
			.select({ id: finalWithholdingRemittances.id })
			.from(finalWithholdingRemittances)
			.where(eq(finalWithholdingRemittances.formId, form.id))
			.limit(1)
		if (remittance)
			throw new BadRequestException(
				"This return already has recorded remittances. Remove those remittances before deleting it."
			)
		// The audit entry is the only trace left once the row is gone.
		await this.writeAudit(
			actorId,
			form.companyId,
			form.branchId,
			"delete",
			"bir_forms",
			"bir_form_record",
			String(form.id),
			`Deleted BIR ${form.formType} return ${form.formNumber}`,
			{ status: form.status, formNumber: form.formNumber, formType: form.formType }
		)
		const [deleted] = await this.db
			.delete(birFormRecords)
			.where(and(eq(birFormRecords.id, form.id), eq(birFormRecords.companyId, form.companyId)))
			.returning({ id: birFormRecords.id })
		if (!deleted) throw new NotFoundException(`BIR form #${form.id} not found.`)
	}

	async exportForm(input: FormExportInput, actorId: string) {
		const form = await this.getForm(input.id, actorId)
		if (form.formType === "2307") {
			if (!input.expectedUpdatedAt)
				throw new ConflictException(
					"Reload the certificate and provide its observed revision before exporting it."
				)
			const verified = await new CreditableWithholdingService().output(
				{
					id: form.id,
					direction: form.formData.direction as "sales" | "purchases",
					expectedUpdatedAt: input.expectedUpdatedAt,
				},
				actorId,
				"json"
			)
			return {
				fileName: `BIR-${verified.formType}-${verified.formNumber}.json`.replace(
					/[^A-Za-z0-9._-]+/g,
					"-"
				),
				mimeType: "application/json",
				encoding: "utf8" as const,
				content: JSON.stringify(verified, null, 2),
				generatedAt: new Date().toISOString(),
			}
		}
		if (form.formType === "1604-F" && form.formData.afVersion === 1 && form.status !== "submitted")
			await new AnnualWithholdingService().verify(form.formData, actorId)
		if (form.formType === "1601-FQ" && form.status !== "submitted")
			await new QuarterlyWithholdingService().verify(form.formData, actorId, true)
		if (form.formType === "0619-F" && form.status !== "submitted")
			await new FinalWithholdingService().verify(form.formData, actorId, true)
		const fileName = `BIR-${form.formType}-${form.formNumber}.json`.replace(
			/[^A-Za-z0-9._-]+/g,
			"-"
		)
		const content = JSON.stringify(form, null, 2)
		await this.db
			.update(birFormRecords)
			.set({ outputPath: fileName, updatedById: actorId, updatedAt: new Date() })
			.where(and(eq(birFormRecords.id, form.id), eq(birFormRecords.companyId, form.companyId)))
		await this.writeAudit(
			actorId,
			form.companyId,
			form.branchId,
			"update",
			"bir_forms",
			"bir_form_record",
			String(form.id),
			`Exported persisted BIR ${form.formType} form data`,
			{ fileName, format: input.format }
		)
		return {
			fileName,
			mimeType: "application/json",
			encoding: "utf8" as const,
			content,
			generatedAt: new Date().toISOString(),
		}
	}

	async prefillForm(
		input: FormPrefillInput,
		actorId: string
	): Promise<V1Outputs["birForms"]["prefill"]> {
		if (input.formType === "2307")
			throw new BadRequestException(
				"Prepare Form 2307 in its Sales/Purchases certificate workspace."
			)
		if (!SUPPORTED_BIR_FORMS.has(input.formType))
			throw new BadRequestException("Unsupported BIR form type.")
		validatePeriod(
			input.periodStart,
			input.periodEnd,
			input.formType === "2550Q" || input.formType === "2551Q"
		)
		if (input.formType === "1701") return this.prefill1701(input, actorId)
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		this.assertRegisteredForm(company, input.formType, actorId, workspace.quanbyBirAdmin)
		if (input.autoFillPreview)
			return autoFillFinalWithholding(input, actorId, {
				...this.companyPrefill(company),
				tin: birTinWithBranch(company),
				withholdingAgentName: company.legalName,
			})
		let report = input.reportRunId ? await this.getReport(input.reportRunId, actorId) : null
		if (input.formType === "1604-F" && input.afReview) {
			if (input.branchId || input.reportRunId)
				throw new BadRequestException(
					"1604-F generation requires company-wide withholding sources."
				)
			const period = afPeriod(input.periodStart.slice(0, 4))
			if (input.periodStart !== period.start || input.periodEnd !== period.end)
				throw new BadRequestException("Select a complete calendar year.")
			const generated = await new AnnualWithholdingService().generate(
				{ year: period.year, originalFormId: input.originalFormId, afReview: input.afReview },
				actorId
			)
			return {
				supported: true,
				reason: null,
				reportRun: null,
				formData: {
					...this.companyPrefill(company),
					tin: birTinWithBranch(company),
					withholdingAgentName: company.legalName,
					...generated,
				},
			}
		}
		if (input.formType === "1601-FQ" && input.completenessConfirmed === true) {
			if (input.branchId || input.reportRunId)
				throw new BadRequestException("1601-FQ requires company-wide withholding sources.")
			const period = fqPeriod(
				input.periodStart.slice(0, 4),
				Math.floor((Number(input.periodStart.slice(5, 7)) - 1) / 3) + 1
			)
			if (period.start !== input.periodStart || period.end !== input.periodEnd)
				throw new BadRequestException("Select one complete calendar quarter.")
			const generated = await new QuarterlyWithholdingService().generate(
				{
					year: period.year,
					quarter: period.quarter,
					originalFormId: input.originalFormId,
					completenessConfirmed: true,
				},
				actorId
			)
			return {
				supported: true,
				reason: null,
				reportRun: null,
				formData: {
					...this.companyPrefill(company),
					tin: birTinWithBranch(company),
					withholdingAgentName: company.legalName,
					...generated,
				},
			}
		}
		if (input.formType === "0619-F") {
			if (!input.fwtCategory)
				return {
					supported: false,
					reason:
						"Select WB or WF in the final-withholding register to generate financial amounts.",
					reportRun: null,
					formData: this.companyPrefill(company),
				}
			if (input.branchId || input.reportRunId)
				throw new BadRequestException("0619-F uses the company-wide final-withholding register.")
			const generated = await new FinalWithholdingService().generate(
				{
					monthOf: input.periodStart.slice(0, 7),
					taxTypeCode: input.fwtCategory,
					originalFormId: input.originalFormId,
					completenessConfirmed: input.completenessConfirmed,
				},
				actorId
			)
			calculation(() =>
				validateBirFormMetadata("0619-F", generated, {
					filingYear: Number(input.periodStart.slice(0, 4)),
					periodStart: input.periodStart,
					periodEnd: input.periodEnd,
				})
			)
			return {
				supported: true,
				reason: null,
				reportRun: null,
				formData: {
					...this.companyPrefill(company),
					tin: birTinWithBranch(company),
					withholdingAgentName: company.legalName,
					...generated,
				},
			}
		}
		if (
			report &&
			(report.status === "voided" ||
				report.periodStart !== input.periodStart ||
				report.periodEnd !== input.periodEnd ||
				(input.branchId !== undefined && report.branchId !== input.branchId))
		)
			throw new BadRequestException(
				"Select a non-voided source report matching the requested period and branch."
			)
		if (report && !["2550Q", "2551Q", "0605"].includes(input.formType))
			throw new BadRequestException("This form has no compatible automatic source report.")
		if (!report && ["2550Q", "2551Q"].includes(input.formType)) {
			report = await this.generateReport(
				{
					reportType: input.formType as AutomatedReturnType,
					periodStart: input.periodStart,
					periodEnd: input.periodEnd,
					branchId: input.branchId,
				},
				actorId
			)
		}
		if (input.formType === "2550Q" || input.formType === "2551Q") {
			this.assertEligibleTaxRegime(company, input.formType, actorId, workspace.quanbyBirAdmin)
		}
		if (!report && input.formType === "0605") {
			return {
				supported: false,
				reason: "Choose a finalized 2550Q or 2551Q return before preparing Form 0605.",
				reportRun: null,
				formData: this.companyPrefill(company),
			}
		}
		if (!["2550Q", "2551Q", "0605"].includes(input.formType)) {
			return {
				supported: false,
				reason:
					"This form remains manual until its payroll, withholding, or income-tax source module is available.",
				reportRun: report,
				formData: this.companyPrefill(company),
			}
		}
		if (!report) throw new BadRequestException("The selected BIR report is unavailable.")
		if (report.branchId !== null)
			throw new BadRequestException(
				"Automatic form preparation requires a consolidated company report. Branch-specific BIR registration details must be verified manually."
			)
		if (report.summary.calculationVersion !== "exact-cent-v2")
			throw new BadRequestException(
				"Regenerate this return using the current validated tax calculation before preparing a form."
			)
		if (input.formType === "0605") {
			const payment = await this.prepareLinked0605Form(company, report)
			return {
				supported: payment.supported,
				reason: payment.reason,
				reportRun: report,
				formData: payment.formData,
			}
		}
		if (report.reportType !== input.formType)
			throw new BadRequestException("The selected report type does not match the form.")
		const periodEnd = new Date(`${report.periodEnd}T00:00:00.000Z`)
		const common = this.companyPrefill(company)
		let formData: Record<string, unknown>
		if (input.formType === "2550Q") {
			const purchaseReviewRows = calculation(() => vatPurchaseSources(report.lines))
			const totalSalesForAllocation = centsMoney(
				cents(String(report.summary.vatableSales ?? "0")) +
					cents(String(report.summary.zeroRatedSales ?? "0")) +
					cents(String(report.summary.exemptSales ?? "0"))
			)
			formData = {
				...common,
				taxpayerTin: birTinWithBranch(company),
				taxpayerName: company.legalName,
				registeredAddress: company.businessAddress,
				zipCode: company.zipCode,
				contactNumber: company.registeredPhone,
				emailAddress: company.registeredEmail,
				rdoCode: company.rdoCode,
				classification: toVatTaxpayerClassification(company.vatTaxpayerClassification),
				taxRelief: company.taxRelief === "yes" ? "yes" : "no",
				taxReliefDetails: company.taxReliefDetails ?? "",
				periodType: "calendar",
				yearEndedMonth: "12",
				yearEndedYear: String(periodEnd.getUTCFullYear()),
				quarter: quarterFromMonth(periodEnd.getUTCMonth() + 1),
				periodFrom: report.periodStart,
				periodTo: report.periodEnd,
				vatableSales: report.summary.vatableSales ?? "0.00",
				vatableOutputTax: report.summary.outputVat ?? "0.00",
				zeroRatedSales: report.summary.zeroRatedSales ?? "0.00",
				exemptSales: report.summary.exemptSales ?? "0.00",
				exemptSalesForAllocation: report.summary.exemptSales ?? "0.00",
				totalSalesForAllocation,
				...vatPurchaseAmounts(purchaseReviewRows),
				purchaseReviewRows,
				vatReviewVersion: 1,
				sourceReportLinked: true,
				adjustmentsReviewed: false,
				nilReturn: report.lines.length === 0,
				nilReturnConfirmed: false,
			}
		} else if (input.formType === "2551Q") {
			formData = {
				...common,
				taxpayerTin: birTinWithBranch(company),
				taxpayerName: company.legalName,
				registeredAddress: company.businessAddress,
				contactNumber: company.registeredPhone,
				emailAddress: company.registeredEmail,
				rdoCode: company.rdoCode,
				periodType: "calendar",
				yearEndedMonth: "12",
				yearEndedYear: String(periodEnd.getUTCFullYear()),
				quarter: quarterFromMonth(periodEnd.getUTCMonth() + 1),
				zipCode: company.zipCode,
				scheduleRows: [
					{
						atc: String(report.summary.percentageTaxAtc ?? "PT010"),
						taxableAmount: String(report.summary.grossTaxableSales ?? "0.00"),
						taxRate: String(report.summary.percentageTaxRate ?? "0.0000"),
						taxDue: String(report.summary.percentageTaxDue ?? "0.00"),
					},
				],
			}
		} else {
			throw new BadRequestException("Unsupported automatic BIR form type.")
		}
		return { supported: true, reason: null, reportRun: report, formData }
	}

	private async prefill1701(
		input: FormPrefillInput,
		actorId: string
	): Promise<V1Outputs["birForms"]["prefill"]> {
		const actor = await requireCompanyActor(actorId)
		const year = annual1701Year(input.periodStart, input.periodEnd)
		if (input.branchId !== undefined)
			throw new BadRequestException(
				"1701 annual autofill requires consolidated company books, not a branch-specific return."
			)
		if (input.reportRunId !== undefined)
			throw new BadRequestException(
				"1701 annual autofill cannot use an unrelated sales-tax report."
			)
		return this.db.transaction(
			async tx => {
				const [homeWorkspaceUser] = await tx
					.select()
					.from(users)
					.where(
						and(
							eq(users.id, actorId),
							eq(users.companyId, homeCompanyForWorkspace(actor.id, actor.companyId))
						)
					)
					.limit(1)
				const current = workspaceUser(actor.id, homeWorkspaceUser)
				if (!current || current.isSuspended || current.lockedAt || current.mustChangePassword)
					throw new ForbiddenException("The active company account is unavailable.")
				if (!canWriteCompanyAccounting(current))
					throw new ForbiddenException(
						"Company accounting access is required for income-tax autofill."
					)
				await assertActionPageAccess(current, { routes: ["/accounting/bir-forms"] }, {})
				if (!current.isAdmin && current.branchId !== null)
					throw new ForbiddenException(
						"Consolidated annual income-tax autofill requires company-wide accounting access."
					)
				const [company] = await tx
					.select()
					.from(companies)
					.where(eq(companies.id, actor.companyId))
					.limit(1)
				if (!company) throw new NotFoundException("Company workspace not found.")
				this.assertRegisteredForm(
					company,
					"1701",
					actorId,
					current.isAdmin && current.email?.trim().toLowerCase() === "admin@quanby.com"
				)
				const sourceReview = await loadAnnual1701Ledger(
					tx,
					company.id,
					input.periodStart,
					input.periodEnd
				)
				const profile = profile1701Identity(company, year)
				const formData: Record<string, unknown> = { ...profile.identity }
				sourceReview.unresolvedFields.push(...profile.issues)
				sourceReview.sourceChecks = await audit1701Sources(
					tx,
					company,
					sourceReview,
					profile.issues
				)
				if (sourceReview.status === "available")
					formData.taxpayerReconciliation = { netIncomePerBooks: wholePesoBookIncome(sourceReview) }
				else
					sourceReview.unresolvedFields.push({
						field: "taxpayerReconciliation.netIncomePerBooks",
						reason: "Validated annual book income is unavailable; no nil return is assumed.",
					})
				return {
					supported: true,
					reason:
						"Partial autofill from the saved company profile and posted books. Review unresolved facts before preparing or filing the return.",
					reportRun: null,
					formData,
					sourceReview,
				}
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
	}

	private async prepareLinked0605Form(
		company: typeof companies.$inferSelect,
		report: ReportDetailOutput
	): Promise<{ supported: boolean; reason: string | null; formData: Record<string, unknown> }> {
		if (report.branchId !== null || report.summary.calculationVersion !== "exact-cent-v2")
			return {
				supported: false,
				reason:
					"Regenerate and finalize a consolidated company return with the current validated tax calculation before preparing Form 0605.",
				formData: this.companyPrefill(company),
			}
		if (report.reportType !== "2550Q" && report.reportType !== "2551Q") {
			return {
				supported: false,
				reason: "Form 0605 can only be linked to a 2550Q or 2551Q return.",
				formData: this.companyPrefill(company),
			}
		}
		if (!new Set(["finalized", "submitted"]).has(report.status)) {
			return {
				supported: false,
				reason: "Review and finalize the selected tax return before preparing Form 0605.",
				formData: this.companyPrefill(company),
			}
		}
		let liability = returnLiability(report)
		let paymentPenalties: Record<string, unknown> = {}
		if (report.reportType === "2550Q") {
			const finalized = await this.db
				.select()
				.from(birFormRecords)
				.where(
					and(
						eq(birFormRecords.companyId, company.id),
						eq(birFormRecords.reportRunId, report.id),
						eq(birFormRecords.formType, "2550Q"),
						inArray(birFormRecords.status, ["finalized", "submitted"])
					)
				)
			if (finalized.length !== 1)
				return {
					supported: false,
					reason:
						"Select a report with exactly one finalized 2550Q form, including reviewed credits and adjustments.",
					formData: this.companyPrefill(company),
				}
			const data = finalized[0]!.formData
			calculation(() => assertVatReturnReady({ ...data, sourceReportLinked: true }))
			const calculated = calculateVatReturn(data)
			liability = calculated.taxStillPayable.toFixed(2)
			paymentPenalties = {
				surcharge: data.surcharge ?? "0.00",
				interest: data.interest ?? "0.00",
				compromise: data.compromise ?? "0.00",
			}
		}
		if (calculation(() => cents(liability)) <= 0n)
			return {
				supported: false,
				reason: "The finalized return has no positive basic tax liability for Form 0605.",
				formData: this.companyPrefill(company),
			}
		const reportType = report.reportType as AutomatedReturnType
		const configurations = await this.db
			.select()
			.from(taxConfigurations)
			.where(
				and(
					eq(taxConfigurations.companyId, company.id),
					eq(taxConfigurations.taxType, returnTaxType(reportType)),
					eq(taxConfigurations.isActive, true)
				)
			)

		const applicable = configurations.filter(
			config =>
				taxConfigurationCoversPeriod(config, report.periodStart, report.periodEnd) &&
				(report.summary.taxConfigurationId === undefined ||
					report.summary.taxConfigurationId === config.id)
		)
		const preferred = applicable.filter(config => config.isDefault)
		const candidates = preferred.length ? preferred : applicable
		const configuration = candidates.length === 1 ? candidates[0] : undefined
		const paymentTaxTypeCode = configuration?.birPaymentTaxTypeCode ?? null
		const paymentAtc = configuration?.birPaymentAtc ?? null
		if (!hasBir0605PaymentMapping({ taxTypeCode: paymentTaxTypeCode, atc: paymentAtc })) {
			return {
				supported: false,
				reason:
					"Configure the verified BIR 0605 tax-type code and ATC on the active tax rule before creating this payment form.",
				formData: this.companyPrefill(company),
			}
		}
		const taxTypeCode = paymentTaxTypeCode!.trim()
		const atc = paymentAtc!.trim()
		const periodEnd = new Date(`${report.periodEnd}T00:00:00.000Z`)
		return {
			supported: true,
			reason: null,
			formData: {
				...this.companyPrefill(company),
				sourceReportReference: `BIR ${report.reportType} #${report.id}`,
				tin: birTinWithBranch(company),
				taxpayerName: company.legalName,
				registeredAddress: company.businessAddress,
				telephone: company.registeredPhone,
				zipCode: company.zipCode,
				rdoCode: company.rdoCode,
				classification: "non-individual",
				lineOfBusiness: company.businessStyle ?? company.tradeName,
				returnPeriod: report.periodEnd,
				calendar: true,
				fiscal: false,
				yearEndedMonth: "12",
				yearEndedYear: String(periodEnd.getUTCFullYear()),
				quarter: (["1st", "2nd", "3rd", "4th"] as const)[Math.floor(periodEnd.getUTCMonth() / 3)],
				taxTypeCode,
				atc,
				basicTax: liability,
				...paymentPenalties,
				fullPayment: true,
			},
		}
	}

	private assertEligibleTaxRegime(
		company: typeof companies.$inferSelect,
		reportType: AutomatedReturnType,
		actorId?: string,
		quanbyBirAdmin = false
	) {
		this.assertRegisteredForm(company, reportType, actorId, quanbyBirAdmin)
		const regime = businessTaxRegime(company.businessTaxRegime)
		const eligibility = automatedBirReturnEligibility(regime, reportType)
		if (!eligibility.eligible) throw new BadRequestException(eligibility.reason)
	}

	private async loadPostedBooks(
		companyId: string,
		branchId: number | null,
		periodStart: string,
		periodEnd: string
	): Promise<BookRow[]> {
		const rows: BookRow[] = await this.db
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, companyId),
					eq(looseleafSourceDocuments.postingStatus, "posted"),
					inArray(looseleafSourceDocuments.journalKind, ["sales_book", "purchases_book"]),
					gte(looseleafSourceDocuments.documentDate, manilaPeriodStart(periodStart)),
					lte(looseleafSourceDocuments.documentDate, manilaPeriodEnd(periodEnd)),
					branchId ? eq(looseleafSourceDocuments.branchId, branchId) : undefined
				)
			)
			.orderBy(asc(looseleafSourceDocuments.documentDate), asc(looseleafSourceDocuments.id))
		// The book intentionally has one row per document. Its single tax label
		// cannot represent a mixed invoice, and its rate may be rounded. Resolve
		// posted source details instead of dividing the entire document by 1.12.
		const reversalIds = rows.flatMap(row => (row.reversalOfId ? [row.reversalOfId] : []))
		const originals: BookRow[] = reversalIds.length
			? await this.db
					.select()
					.from(looseleafSourceDocuments)
					.where(
						and(
							eq(looseleafSourceDocuments.companyId, companyId),
							inArray(looseleafSourceDocuments.id, reversalIds)
						)
					)
			: []
		const allRows = [...rows, ...originals]
		const invoiceIds = allRows
			.filter(row => row.sourceModule === "sales-invoice" && /^\d+$/.test(row.sourceRecordId ?? ""))
			.map(row => Number(row.sourceRecordId))
		const invoiceLines = invoiceIds.length
			? await this.db
					.select({
						invoiceId: salesInvoices.id,
						netAmount: salesInvoiceLines.netAmount,
						outputVatAmount: salesInvoiceLines.outputVatAmount,
						vatInclusive: salesInvoiceLines.vatInclusive,
						taxType: sql<
							typeof taxConfigurations.$inferSelect.taxType
						>`coalesce(${salesInvoiceLines.taxType}, ${taxConfigurations.taxType})`,
						taxCompanyId: sql<string>`case when ${salesInvoiceLines.taxType} is not null then ${salesInvoices.companyId} else ${taxConfigurations.companyId} end`,
					})
					.from(salesInvoiceLines)
					.innerJoin(salesInvoices, eq(salesInvoiceLines.salesInvoiceId, salesInvoices.id))
					.leftJoin(taxConfigurations, eq(salesInvoiceLines.taxConfigId, taxConfigurations.id))
					.where(and(eq(salesInvoices.companyId, companyId), inArray(salesInvoices.id, invoiceIds)))
			: []
		const apIds = allRows
			.filter(
				row =>
					row.sourceModule === "accounts-payable" &&
					row.journalKind === "purchases_book" &&
					/^\d+$/.test(row.sourceRecordId ?? "")
			)
			.map(row => Number(row.sourceRecordId))
		const purchases = apIds.length
			? await this.db
					.select()
					.from(apSupplierInvoices)
					.where(
						and(eq(apSupplierInvoices.companyId, companyId), inArray(apSupplierInvoices.id, apIds))
					)
			: []
		const purchaseLines = apIds.length
			? await this.db
					.select({
						invoiceId: apSupplierInvoices.id,
						lineTotal: apSupplierInvoiceLines.lineTotal,
						taxAmount: apSupplierInvoiceLines.taxAmount,
					})
					.from(apSupplierInvoiceLines)
					.innerJoin(
						apSupplierInvoices,
						eq(apSupplierInvoiceLines.supplierInvoiceId, apSupplierInvoices.id)
					)
					.where(
						and(eq(apSupplierInvoices.companyId, companyId), inArray(apSupplierInvoices.id, apIds))
					)
			: []
		const purchaseById = new Map(purchases.map(row => [row.id, row]))
		const componentByBook = new Map<number, BirTaxComponents>()
		for (const row of allRows) {
			if (componentByBook.has(row.id)) continue
			if (row.sourceModule === "sales-invoice") {
				const lines = invoiceLines
					.filter(line => line.invoiceId === Number(row.sourceRecordId))
					.map(line => ({
						...line,
						taxType: line.taxCompanyId === companyId ? line.taxType : null,
					}))
				componentByBook.set(
					row.id,
					calculation(() => invoiceTaxComponents(lines, row.grossAmount))
				)
			} else if (row.sourceModule === "accounts-payable" && row.journalKind === "purchases_book") {
				const purchase = purchaseById.get(Number(row.sourceRecordId))
				if (
					!purchase ||
					calculation(() => cents(purchase.totalAmount)) !==
						calculation(() => cents(row.grossAmount))
				)
					throw new BadRequestException(
						`Purchase Book ${row.referenceNo} does not match its company-owned supplier invoice. Review the source before generation.`
					)
				componentByBook.set(
					row.id,
					calculation(() =>
						purchaseTaxComponents(
							purchase.grossAmount,
							purchase.taxAmount,
							purchase.totalAmount,
							purchaseLines.filter(line => line.invoiceId === purchase.id)
						)
					)
				)
			}
		}
		const originalById = new Map(originals.map(row => [row.id, row]))
		for (const row of rows) {
			const direct = componentByBook.get(row.id)
			if (direct) {
				row.taxComponents = direct
				continue
			}
			if (row.reversalOfId) {
				const original = originalById.get(row.reversalOfId)
				const components = componentByBook.get(row.reversalOfId)
				if (
					original &&
					components &&
					calculation(() => cents(row.grossAmount) === -cents(original.grossAmount))
				) {
					row.taxComponents = reverseTaxComponents(components)
					continue
				}
			}
			if (
				["sales-returns", "discounts", "void-transactions", "accounts-payable-reversal"].includes(
					row.sourceModule ?? ""
				)
			)
				throw new BadRequestException(
					`Book adjustment ${row.referenceNo} has no verified complete tax breakdown. Review and prepare this quarter manually; automatic generation will not estimate its VAT or exemption allocation.`
				)
		}
		return rows
	}

	private bookSnapshot(row: BookRow): Record<string, unknown> {
		return {
			id: row.id,
			companyId: row.companyId,
			branchId: row.branchId,
			documentType: row.documentType,
			journalKind: row.journalKind,
			documentDate: row.documentDate.toISOString(),
			partyTin: row.partyTin,
			partyName: row.partyName,
			partyAddress: row.partyAddress,
			invoiceNo: row.invoiceNo,
			referenceNo: row.referenceNo,
			sourceModule: row.sourceModule,
			sourceRecordId: row.sourceRecordId,
			postingStatus: row.postingStatus,
			canonicalJournalEntryId: row.canonicalJournalEntryId,
			reversalOfId: row.reversalOfId,
			description: row.description,
			taxTreatment: row.taxTreatment,
			grossAmount: row.grossAmount,
			vatRate: row.vatRate,
			taxComponents: row.taxComponents,
		}
	}

	private companyPrefill(company: typeof companies.$inferSelect) {
		return {
			taxpayerTin: birTinWithBranch(company),
			taxpayerName: company.legalName,
			registeredAddress: company.businessAddress,
			zipCode: company.zipCode,
			contactNumber: company.registeredPhone,
			emailAddress: company.registeredEmail,
			rdoCode: company.rdoCode,
			businessStyle: company.businessStyle ?? company.tradeName,
		}
	}

	private async resolveWorkspace(actorId: string): Promise<Workspace> {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId)
			return {
				companyId: scoped.companyId,
				branchId:
					toAppRole(scoped.role) === "super_administrator" ? null : (scoped.branchId ?? null),
				userName: scoped.name,
				quanbyBirAdmin:
					!scoped.isClientWorkspace &&
					scoped.isAdmin &&
					scoped.email.trim().toLowerCase() === "admin@quanby.com",
			}
		const [actor] = await this.db
			.select({
				companyId: users.companyId,
				branchId: users.branchId,
				userName: users.name,
				role: users.role,
				email: users.email,
				isAdmin: users.isAdmin,
			})
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		return {
			companyId: actor.companyId,
			branchId: toAppRole(actor.role) === "super_administrator" ? null : (actor.branchId ?? null),
			userName: actor.userName,
			quanbyBirAdmin:
				actor.isAdmin === true && actor.email?.trim().toLowerCase() === "admin@quanby.com",
		}
	}

	private async resolveBranch(requested: number | undefined, workspace: Workspace) {
		const branchId = requested ?? workspace.branchId
		if (!branchId) return null
		const [branch] = await this.db
			.select({ id: branches.id })
			.from(branches)
			.where(and(eq(branches.id, branchId), eq(branches.companyId, workspace.companyId)))
			.limit(1)
		if (!branch)
			throw new BadRequestException(
				"The selected branch does not belong to the authenticated company."
			)
		return branch.id
	}

	private async getCompany(companyId: string) {
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new NotFoundException("Company workspace not found.")
		return company
	}

	private async writeAudit(
		actorId: string,
		companyId: string,
		branchId: number | null,
		action: "create" | "update" | "delete",
		module: string,
		entityName: string,
		entityId: string,
		activity: string,
		newValues: Record<string, unknown>
	) {
		const workspace = await this.resolveWorkspace(actorId)
		await this.db.insert(auditLogs).values({
			companyId,
			branchId,
			userId: actorId,
			userName: workspace.userName,
			action,
			module,
			entityName,
			entityId,
			activity,
			newValues,
		})
	}

	private mapReport(row: typeof birReportRuns.$inferSelect): ReportOutput {
		return {
			id: row.id,
			companyId: row.companyId,
			branchId: row.branchId,
			reportType: row.reportType,
			periodStart: dateOnly(row.periodStart),
			periodEnd: dateOnly(row.periodEnd),
			status: row.status,
			filters: row.filters,
			summary: row.summary,
			sourceHash: row.sourceHash,
			outputPath: row.outputPath,
			generatedById: row.generatedById,
			generatedAt: row.generatedAt.toISOString(),
		}
	}

	private mapForm(row: typeof birFormRecords.$inferSelect): FormOutput {
		return {
			id: row.id,
			companyId: row.companyId,
			branchId: row.branchId,
			reportRunId: row.reportRunId,
			formType: row.formType,
			formVersion: row.formVersion,
			formNumber: row.formNumber,
			filingYear: row.filingYear,
			periodStart: row.periodStart ? dateOnly(row.periodStart) : null,
			periodEnd: row.periodEnd ? dateOnly(row.periodEnd) : null,
			taxpayerTin: row.taxpayerTin,
			taxpayerName: row.taxpayerName,
			status: row.status,
			formData: row.formData,
			templatePath: row.templatePath,
			outputPath: row.outputPath,
			createdById: row.createdById,
			updatedById: row.updatedById,
			filedAt: timestamp(row.filedAt),
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}
}
