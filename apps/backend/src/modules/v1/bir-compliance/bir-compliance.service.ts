import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	birFormRecords,
	birReportLines,
	birReportRuns,
	branches,
	companies,
	looseleafSourceDocuments,
	taxConfigurations,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	automatedBirReturnEligibility,
	canTransitionBirStatus,
	compute2550QSummary,
	compute2551QSummary,
	hasBir0605PaymentMapping,
	type BirRecordStatus,
} from "./bir-compliance.rules"

type ReportListInput = NonNullable<V1Inputs["birReports"]["list"]>
type ReportGenerateInput = V1Inputs["birReports"]["generate"]
type Preview2550QInput = V1Inputs["birReports"]["preview2550Q"]
type ReportStatusInput = V1Inputs["birReports"]["setStatus"]
type ReportExportInput = V1Inputs["birReports"]["export"]
type ReportOutput = V1Outputs["birReports"]["list"][number]
type ReportDetailOutput = V1Outputs["birReports"]["get"]
type FormListInput = NonNullable<V1Inputs["birForms"]["list"]>
type FormSaveInput = V1Inputs["birForms"]["save"]
type FormStatusInput = V1Inputs["birForms"]["setStatus"]
type FormExportInput = V1Inputs["birForms"]["export"]
type FormPrefillInput = V1Inputs["birForms"]["prefill"]
type FormOutput = V1Outputs["birForms"]["get"]

type Workspace = { companyId: string; branchId: number | null; userName: string }
type BookRow = typeof looseleafSourceDocuments.$inferSelect
type AutomatedReturnType = "2550Q" | "2551Q"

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
	const parsed = Number(value ?? 0)
	return (
		Math.round(((Number.isFinite(parsed) ? parsed : 0) + Number.EPSILON) * 100) / 100
	).toFixed(2)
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
		: "small"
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
			? Number(report.summary.vatPayable ?? 0)
			: Number(report.summary.percentageTaxDue ?? 0)
	)
}

function birTinWithBranch(company: typeof companies.$inferSelect) {
	const tinDigits = company.tin.replace(/\D/g, "")
	if (tinDigits.length === 14) return tinDigits
	const baseTin = tinDigits.slice(0, 9).padEnd(9, "0")
	const branchCode = company.branchCode.replace(/\D/g, "").padStart(5, "0").slice(-5)
	return `${baseTin}${branchCode}`
}

function csvValue(value: unknown) {
	const text = String(value ?? "")
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

@Injectable()
export class BirComplianceService {
	private readonly db = createDBClient()

	async listReports(input: ReportListInput, actorId: string): Promise<ReportOutput[]> {
		const workspace = await this.resolveWorkspace(actorId)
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
		return rows.map(row => this.mapReport(row))
	}

	async getReport(id: number, actorId: string): Promise<ReportDetailOutput> {
		const workspace = await this.resolveWorkspace(actorId)
		const [row] = await this.db
			.select()
			.from(birReportRuns)
			.where(and(eq(birReportRuns.id, id), eq(birReportRuns.companyId, workspace.companyId)))
			.limit(1)
		if (!row) throw new NotFoundException("BIR report run not found.")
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
		if (input.periodStart > input.periodEnd)
			throw new BadRequestException("Period start must not be after period end.")
		const workspace = await this.resolveWorkspace(actorId)
		this.assertEligibleTaxRegime(await this.getCompany(workspace.companyId), "2550Q")
		const branchId = await this.resolveBranch(input.branchId, workspace)
		const books = await this.loadPostedBooks(
			workspace.companyId,
			branchId,
			input.periodStart,
			input.periodEnd
		)
		const summary = compute2550QSummary(
			books.map(row => ({
				journalKind: row.journalKind,
				taxTreatment: row.taxTreatment,
				grossAmount: row.grossAmount,
				vatRate: row.vatRate,
			}))
		)

		return {
			periodStart: input.periodStart,
			periodEnd: input.periodEnd,
			sourceCount: books.length,
			summary,
		}
	}

	async generateReport(input: ReportGenerateInput, actorId: string): Promise<ReportDetailOutput> {
		if (input.periodStart > input.periodEnd)
			throw new BadRequestException("Period start must not be after period end.")
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		this.assertEligibleTaxRegime(company, input.reportType)
		const branchId = await this.resolveBranch(input.branchId, workspace)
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
		}))

		let summary: Record<string, unknown>
		if (input.reportType === "2550Q") {
			summary = { ...compute2550QSummary(snapshots), sourceCount: books.length }
		} else if (input.reportType === "2551Q") {
			const [config] = await this.db
				.select()
				.from(taxConfigurations)
				.where(
					and(
						eq(taxConfigurations.companyId, workspace.companyId),
						eq(taxConfigurations.taxType, "non_vat"),
						eq(taxConfigurations.isActive, true)
					)
				)
				.orderBy(desc(taxConfigurations.isDefault), desc(taxConfigurations.effectiveFrom))
				.limit(1)
			if (!config) {
				throw new BadRequestException(
					"Form 2551Q requires an active non-VAT percentage-tax configuration."
				)
			}
			summary = {
				...compute2551QSummary(snapshots, config.rate),
				taxConfigurationCode: config.code,
				sourceCount: books.length,
			}
		} else {
			throw new BadRequestException("Unsupported automated BIR report type.")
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
					eq(birReportRuns.sourceHash, sourceHash)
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

	async listForms(input: FormListInput, actorId: string): Promise<FormOutput[]> {
		const workspace = await this.resolveWorkspace(actorId)
		const conditions = [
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
		return this.mapForm(row)
	}

	async saveForm(input: FormSaveInput, actorId: string): Promise<FormOutput> {
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		let branchId = await this.resolveBranch(input.branchId, workspace)
		let linkedReport: ReportDetailOutput | null = null
		let lockedLinked0605Data: Record<string, unknown> | null = null
		if (input.reportRunId) {
			const report = await this.getReport(input.reportRunId, actorId)
			if (report.status === "voided")
				throw new BadRequestException("A form cannot be linked to a voided report.")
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
		const formNumber =
			linkedReport && input.formType === "0605"
				? `BIR-0605-${linkedReport.reportType}-${linkedReport.id}`
				: input.formNumber?.trim() ||
					`BIR-${input.formType}-${input.filingYear}-${Date.now().toString(36).toUpperCase()}`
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
			formData: lockedLinked0605Data
				? { ...input.formData, ...lockedLinked0605Data }
				: input.formData,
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
			if (current.status === "submitted" || current.status === "voided") {
				throw new BadRequestException("Submitted or voided forms are immutable.")
			}
			if (
				current.formType === "0605" &&
				current.reportRunId &&
				current.reportRunId !== input.reportRunId
			) {
				throw new BadRequestException(
					"A report-linked Form 0605 must retain its original tax-return reference."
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
					and(eq(birFormRecords.id, existingId), eq(birFormRecords.companyId, workspace.companyId))
				)
				.returning({ id: birFormRecords.id })
			if (!updated) throw new NotFoundException("BIR form record not found.")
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

	async setFormStatus(input: FormStatusInput, actorId: string): Promise<FormOutput> {
		const current = await this.getForm(input.id, actorId)
		if (!canTransitionBirStatus(current.status as BirRecordStatus, input.status)) {
			throw new BadRequestException(
				`BIR form status cannot change from ${current.status} to ${input.status}.`
			)
		}
		const now = new Date()
		await this.db
			.update(birFormRecords)
			.set({
				status: input.status,
				filedAt:
					input.status === "submitted" ? now : current.filedAt ? new Date(current.filedAt) : null,
				updatedById: actorId,
				updatedAt: now,
			})
			.where(eq(birFormRecords.id, input.id))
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

	async exportForm(input: FormExportInput, actorId: string) {
		const form = await this.getForm(input.id, actorId)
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
		const workspace = await this.resolveWorkspace(actorId)
		const company = await this.getCompany(workspace.companyId)
		let report = input.reportRunId ? await this.getReport(input.reportRunId, actorId) : null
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
			this.assertEligibleTaxRegime(company, input.formType)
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
		const periodEnd = new Date(`${input.periodEnd}T00:00:00.000Z`)
		const common = this.companyPrefill(company)
		let formData: Record<string, unknown>
		if (input.formType === "2550Q") {
			const purchasesWithoutInputVat = money(
				Number(report.summary.zeroRatedPurchases ?? 0) + Number(report.summary.exemptPurchases ?? 0)
			)
			const totalSalesForAllocation = money(
				Number(report.summary.vatableSales ?? 0) +
					Number(report.summary.zeroRatedSales ?? 0) +
					Number(report.summary.exemptSales ?? 0)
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
				yearEndedMonth: String(periodEnd.getUTCMonth() + 1).padStart(2, "0"),
				yearEndedYear: String(periodEnd.getUTCFullYear()),
				quarter: quarterFromMonth(periodEnd.getUTCMonth() + 1),
				periodFrom: input.periodStart,
				periodTo: input.periodEnd,
				vatableSales: report.summary.vatableSales ?? "0.00",
				vatableOutputTax: report.summary.outputVat ?? "0.00",
				zeroRatedSales: report.summary.zeroRatedSales ?? "0.00",
				exemptSales: report.summary.exemptSales ?? "0.00",
				domesticPurchases: report.summary.vatablePurchases ?? "0.00",
				domesticPurchasesInputTax: report.summary.inputVat ?? "0.00",
				// The source books currently do not distinguish local non-creditable
				// purchases from exempt importations. Keep all no-input purchase
				// movement on line 48 until an importation source classification exists.
				domesticPurchasesNoInputTax: purchasesWithoutInputVat,
				vatExemptImportations: "0.00",
				exemptSalesForAllocation: report.summary.exemptSales ?? "0.00",
				totalSalesForAllocation,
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
				yearEndedMonth: String(periodEnd.getUTCMonth() + 1).padStart(2, "0"),
				yearEndedYear: String(periodEnd.getUTCFullYear()),
				quarter: quarterFromMonth(periodEnd.getUTCMonth() + 1),
				scheduleRows: [
					{
						atc: String(report.summary.taxConfigurationCode ?? "PT010"),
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

	private async prepareLinked0605Form(
		company: typeof companies.$inferSelect,
		report: ReportDetailOutput
	): Promise<{ supported: boolean; reason: string | null; formData: Record<string, unknown> }> {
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
		const reportType = report.reportType as AutomatedReturnType
		const [configuration] = await this.db
			.select()
			.from(taxConfigurations)
			.where(
				and(
					eq(taxConfigurations.companyId, company.id),
					eq(taxConfigurations.taxType, returnTaxType(reportType)),
					eq(taxConfigurations.isActive, true)
				)
			)
			.orderBy(desc(taxConfigurations.isDefault), desc(taxConfigurations.effectiveFrom))
			.limit(1)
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
				yearEndedMonth: String(periodEnd.getUTCMonth() + 1).padStart(2, "0"),
				yearEndedYear: String(periodEnd.getUTCFullYear()),
				quarter: quarterFromMonth(periodEnd.getUTCMonth() + 1),
				taxTypeCode,
				atc,
				basicTax: returnLiability(report),
				fullPayment: true,
			},
		}
	}

	private assertEligibleTaxRegime(
		company: typeof companies.$inferSelect,
		reportType: AutomatedReturnType
	) {
		const regime = businessTaxRegime(company.businessTaxRegime)
		const eligibility = automatedBirReturnEligibility(regime, reportType)
		if (!eligibility.eligible) throw new BadRequestException(eligibility.reason)
	}

	private async loadPostedBooks(
		companyId: string,
		branchId: number | null,
		periodStart: string,
		periodEnd: string
	) {
		return this.db
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, companyId),
					eq(looseleafSourceDocuments.postingStatus, "posted"),
					inArray(looseleafSourceDocuments.journalKind, ["sales_book", "purchases_book"]),
					gte(looseleafSourceDocuments.documentDate, startOfDate(periodStart)),
					lte(looseleafSourceDocuments.documentDate, endOfDate(periodEnd)),
					branchId ? eq(looseleafSourceDocuments.branchId, branchId) : undefined
				)
			)
			.orderBy(asc(looseleafSourceDocuments.documentDate), asc(looseleafSourceDocuments.id))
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
		}
	}

	private companyPrefill(company: typeof companies.$inferSelect) {
		return {
			taxpayerTin: birTinWithBranch(company),
			taxpayerName: company.legalName,
			registeredAddress: company.businessAddress,
			contactNumber: company.registeredPhone,
			emailAddress: company.registeredEmail,
			rdoCode: company.rdoCode,
			businessStyle: company.businessStyle ?? company.tradeName,
		}
	}

	private async resolveWorkspace(actorId: string): Promise<Workspace> {
		const [actor] = await this.db
			.select({ companyId: users.companyId, branchId: users.branchId, userName: users.name })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		return {
			companyId: actor.companyId,
			branchId: actor.branchId ?? null,
			userName: actor.userName,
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
		action: "create" | "update",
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
