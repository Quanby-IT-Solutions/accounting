import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm"

import { taxReconciliationColumns } from "@repo/contracts/src/report-layout"
import { createDBClient, type DBClient } from "@repo/db/client"
import {
	apSupplierInvoiceLines,
	auditLogs,
	chartOfAccounts,
	financeChartAccounts,
	glJournalEntries,
	salesInvoiceLines,
	taxComputationRecords,
	taxScheduleTemplates,
	taxTypes,
	users,
} from "@repo/db/schema"

import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"
import { reportCsv } from "@/common/reporting/spreadsheet-csv"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	canonicalTaxSources,
	rows,
	type CanonicalTaxSource,
	type TaxSourceScope,
} from "./canonical-tax-sources"

type TaxTypeOutput = V1Outputs["taxManagement"]["taxTypes"]["list"][number]
type TaxTypeListInput = NonNullable<V1Inputs["taxManagement"]["taxTypes"]["list"]>
type TaxTypeCreateInput = V1Inputs["taxManagement"]["taxTypes"]["create"]
type TaxTypeUpdateInput = V1Inputs["taxManagement"]["taxTypes"]["update"]

type TaxTemplateOutput = V1Outputs["taxManagement"]["taxTemplates"]["list"][number]
type TaxTemplateListInput = NonNullable<V1Inputs["taxManagement"]["taxTemplates"]["list"]>
type TaxTemplateCreateInput = V1Inputs["taxManagement"]["taxTemplates"]["create"]
type TaxTemplateUpdateInput = V1Inputs["taxManagement"]["taxTemplates"]["update"]

type TaxComputationOutput = V1Outputs["taxManagement"]["taxComputations"]["list"][number]
type TaxComputationListInput = NonNullable<V1Inputs["taxManagement"]["taxComputations"]["list"]>
type TaxComputationCreateInput = V1Inputs["taxManagement"]["taxComputations"]["create"]
type TaxComputationCreateOutput = V1Outputs["taxManagement"]["taxComputations"]["create"]
type TaxComputationSetStatusInput = V1Inputs["taxManagement"]["taxComputations"]["setStatus"]
type TaxComputationAmendInput = V1Inputs["taxManagement"]["taxComputations"]["amend"]
type TaxComputationExportInput = NonNullable<V1Inputs["taxManagement"]["taxComputations"]["export"]>
type TaxComputationExportOutput = V1Outputs["taxManagement"]["taxComputations"]["export"]
type TaxValidationIssueOutput = TaxComputationCreateOutput["validationIssues"][number]

// Active = blocks a duplicate record for the same period + tax type.
const ACTIVE_COMPUTATION_STATUSES = ["For Review", "Filed", "Paid"] as const

type TaxTypeRow = typeof taxTypes.$inferSelect
type TaxTemplateRow = typeof taxScheduleTemplates.$inferSelect
type TaxComputationRow = typeof taxComputationRecords.$inferSelect

type TaxApplicability = TaxTypeOutput["applicability"]
type TaxComputationStatus = TaxComputationOutput["status"]

type TaxSourceLine = CanonicalTaxSource

@Injectable()
export class TaxManagementService {
	private readonly db = createDBClient()

	private async sourceScope(
		actorId: string,
		write = false,
		client: DBClient = this.db
	): Promise<TaxSourceScope & { actorName: string }> {
		const actor = await requireCompanyActor(actorId)
		const [homeWorkspaceUser] = await client
			.select({
				branchId: users.branchId,
				role: users.role,
				isAdmin: users.isAdmin,
				isSuspended: users.isSuspended,
				lockedAt: users.lockedAt,
				mustChangePassword: users.mustChangePassword,
			})
			.from(users)
			.where(
				and(
					eq(users.id, actor.id),
					eq(users.companyId, homeCompanyForWorkspace(actor.id, actor.companyId))
				)
			)
			.limit(1)
			.for("share")
		const workspace = workspaceUser(actor.id, homeWorkspaceUser)
		if (!workspace || workspace.isSuspended || workspace.lockedAt || workspace.mustChangePassword)
			throw new ForbiddenException("The company workspace is unavailable.")
		const current = { ...actor, ...workspace }
		await assertActionPageAccess(current, { routes: ["/accounting/tax-management"] }, {})
		if (write && !canWriteCompanyAccounting(current))
			throw new ForbiddenException("Accountant or company administrator access is required.")
		return {
			companyId: actor.companyId,
			branchId: current.isAdmin ? null : (workspace.branchId ?? null),
			actorName: actor.name,
		}
	}

	async listSourceLines(
		input: V1Inputs["taxManagement"]["sourceLines"]["list"],
		actorId: string
	): Promise<V1Outputs["taxManagement"]["sourceLines"]["list"]> {
		const scope = await this.sourceScope(actorId)
		const { start, end } = this.parseMonthPeriod(input.period)
		const [lines, accounts] = await Promise.all([
			canonicalTaxSources(this.db, scope, start, end, input.period, input.applicability ?? "All"),
			this.db
				.select({
					accountCode: chartOfAccounts.accountCode,
					accountName: chartOfAccounts.accountName,
				})
				.from(chartOfAccounts)
				.where(
					and(eq(chartOfAccounts.companyId, scope.companyId), eq(chartOfAccounts.isActive, true))
				)
				.orderBy(asc(chartOfAccounts.accountCode)),
		])
		return { lines, accounts }
	}

	async sourceVoucherJournalId(
		input: { source: CanonicalTaxSource["source"]; lineId: number; period: string },
		actorId: string
	) {
		const scope = await this.sourceScope(actorId)
		const { start, end } = this.parseMonthPeriod(input.period)
		const [line] = await canonicalTaxSources(
			this.db,
			scope,
			start,
			end,
			input.period,
			input.source,
			input.lineId
		)
		if (!line) throw new NotFoundException("Tax source line not found for the selected period.")
		return line.journalEntryId
	}

	async exportReconciliation(
		input: V1Inputs["taxManagement"]["sourceLines"]["exportReconciliation"],
		actorId: string
	): Promise<V1Outputs["taxManagement"]["sourceLines"]["exportReconciliation"]> {
		const scope = await this.sourceScope(actorId)
		const { start, end } = this.parseMonthPeriod(input.period)
		const applicability = input.applicability ?? "All"
		const [lines, types] = await Promise.all([
			canonicalTaxSources(this.db, scope, start, end, input.period, applicability),
			this.db
				.select({ id: taxTypes.id, code: taxTypes.code, isActive: taxTypes.isActive })
				.from(taxTypes),
		])
		const typesById = new Map(types.map(type => [type.id, type]))
		const csv = reportCsv(
			taxReconciliationColumns,
			lines.map(line => {
				const type = line.taxTypeId === null ? undefined : typesById.get(line.taxTypeId)
				const notes = [
					line.validationMessage,
					!line.accountCode || !type ? "Missing filing classification" : null,
					type && !type.isActive ? "Inactive filing tax type" : null,
				]
					.filter(Boolean)
					.join(". ")
				return { ...line, taxType: type?.code ?? null, reviewNotes: notes }
			}),
			input.layout
		)
		await this.db.insert(auditLogs).values({
			companyId: scope.companyId,
			branchId: scope.branchId,
			userId: actorId,
			userName: scope.actorName,
			action: "export",
			module: "tax-management",
			entityName: "tax_reconciliation_schedule",
			activity: `Exported ${lines.length} canonical invoice lines for tax reconciliation.`,
			newValues: {
				period: input.period,
				applicability,
				rowCount: lines.length,
				...(input.layout ? { layout: input.layout } : {}),
			},
		})
		return {
			filename: `tax-reconciliation-${input.period}-${applicability.toLowerCase()}.csv`,
			csv,
			rowCount: lines.length,
		}
	}

	async assignSourceLine(
		input: V1Inputs["taxManagement"]["sourceLines"]["assign"],
		actorId: string
	) {
		await this.db.transaction(async tx => {
			const scope = await this.sourceScope(actorId, true, tx)
			const [taxType] = await tx
				.select()
				.from(taxTypes)
				.where(eq(taxTypes.id, input.taxTypeId))
				.limit(1)
				.for("share")
			if (!taxType) throw new NotFoundException("Filing tax type was not found.")
			if (!taxType.isActive || ![input.source, "All"].includes(taxType.applicability))
				throw new BadRequestException(
					"Choose an active filing tax type applicable to this invoice."
				)
			const accountCode = this.normalizeRequiredAccountCode(input.accountCode)
			const [account] = await tx
				.select({ id: chartOfAccounts.id })
				.from(chartOfAccounts)
				.where(
					and(
						eq(chartOfAccounts.companyId, scope.companyId),
						eq(chartOfAccounts.accountCode, accountCode),
						eq(chartOfAccounts.isActive, true)
					)
				)
				.limit(1)
				.for("share")
			if (!account)
				throw new BadRequestException(
					"Choose an active account from this company’s chart of accounts."
				)
			const branch = scope.branchId === null ? sql`true` : sql`i.branch_id=${scope.branchId}`
			const selected =
				input.source === "AP"
					? rows<{ id: number; accountCode: string | null; taxTypeId: number | null }>(
							await tx.execute(sql`
				SELECT l.id,l.filing_account_code AS "accountCode",l.filing_tax_type_id AS "taxTypeId" FROM purchase_invoice_line l JOIN purchase_invoice i ON i.id=l.supplier_invoice_id
				WHERE l.id=${input.lineId} AND i.company_id=${scope.companyId} AND ${branch}
				AND i.posting_status='posted' AND i.journal_entry_id IS NOT NULL AND i.approval_status='approved'
				AND (NOT i.historical_record OR (i.historical_facts_confirmed AND i.historical_payable_confirmed AND i.attachment_key IS NOT NULL))
 AND EXISTS(SELECT 1 FROM gl_journal_entries e WHERE e.id=i.journal_entry_id AND e.company_id=i.company_id AND e.branch_id IS NOT DISTINCT FROM i.branch_id AND e.status='Posted' AND e.source_module='accounts-payable' AND e.source_document_type='ap_supplier_invoice' AND e.source_document_id=i.id::text) FOR UPDATE OF i,l
			`)
						)
					: rows<{ id: number; accountCode: string | null; taxTypeId: number | null }>(
							await tx.execute(sql`
				SELECT l.id,l.filing_account_code AS "accountCode",l.filing_tax_type_id AS "taxTypeId" FROM sales_invoice_line l JOIN sales_invoice i ON i.id=l.sales_invoice_id
				WHERE l.id=${input.lineId} AND i.company_id=${scope.companyId} AND ${branch}
				AND i.status IN ('posted','partially_paid','paid') AND i.canonical_journal_entry_id IS NOT NULL AND i.posted_at IS NOT NULL
				AND nullif(btrim(i.invoice_no),'') IS NOT NULL AND (i.record_origin<>'historical' OR (i.historical_facts_confirmed AND i.historical_receivable_confirmed AND i.evidence_type='original_invoice'))
 AND EXISTS(SELECT 1 FROM gl_journal_entries e WHERE e.id=i.canonical_journal_entry_id AND e.company_id=i.company_id AND e.branch_id IS NOT DISTINCT FROM i.branch_id AND e.status IN ('Posted','Reversed') AND e.source_module='sales-invoice' AND e.source_document_type='sales_invoice' AND e.source_document_id=i.id::text) FOR UPDATE OF i,l
			`)
						)
			if (!selected[0])
				throw new NotFoundException("Issued invoice line was not found in this company and branch.")
			const metadata = { filingTaxTypeId: taxType.id, filingAccountCode: accountCode }
			if (input.source === "AP")
				await tx
					.update(apSupplierInvoiceLines)
					.set(metadata)
					.where(eq(apSupplierInvoiceLines.id, input.lineId))
			else
				await tx
					.update(salesInvoiceLines)
					.set(metadata)
					.where(eq(salesInvoiceLines.id, input.lineId))
			await tx.insert(auditLogs).values({
				companyId: scope.companyId,
				branchId: scope.branchId,
				userId: actorId,
				action: "update",
				module: "tax-management",
				entityName: input.source === "AP" ? "purchase_invoice_line" : "sales_invoice_line",
				entityId: String(input.lineId),
				activity:
					"Assigned filing classification to an existing canonical invoice line; invoice amounts and posting are unchanged.",
				oldValues: selected[0],
				newValues: metadata,
			})
		})
		return { ok: true, lineId: input.lineId }
	}

	async listTaxTypes(input: TaxTypeListInput): Promise<TaxTypeOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			search
				? or(
						ilike(taxTypes.code, `%${search}%`),
						ilike(taxTypes.name, `%${search}%`),
						ilike(taxTypes.applicability, `%${search}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(taxTypes.isActive, input.isActive),
			input.applicability ? eq(taxTypes.applicability, input.applicability) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(taxTypes)
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(asc(taxTypes.code))
				: await query.orderBy(asc(taxTypes.code))

		return rows.map(row => this.mapTaxType(row))
	}

	async createTaxType(input: TaxTypeCreateInput): Promise<TaxTypeOutput> {
		const code = this.normalizeTaxCode(input.code)
		const [duplicate] = await this.db
			.select({ id: taxTypes.id })
			.from(taxTypes)
			.where(eq(taxTypes.code, code))
			.limit(1)

		if (duplicate) {
			throw new ConflictException(`Tax type ${code} already exists.`)
		}

		const [created] = await this.db
			.insert(taxTypes)
			.values({
				code,
				name: input.name.trim(),
				rate: this.normalizeRate(input.rate),
				applicability: input.applicability,
				isActive: input.isActive ?? true,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) {
			throw new ConflictException("Failed to create tax type.")
		}

		return this.mapTaxType(created)
	}

	async updateTaxType(input: TaxTypeUpdateInput): Promise<TaxTypeOutput> {
		const existing = await this.getTaxTypeRow(input.id)
		const code = this.normalizeTaxCode(input.code)

		if (code !== existing.code) {
			const [duplicate] = await this.db
				.select({ id: taxTypes.id })
				.from(taxTypes)
				.where(eq(taxTypes.code, code))
				.limit(1)

			if (duplicate) {
				throw new ConflictException(`Tax type ${code} already exists.`)
			}
		}

		const [updated] = await this.db
			.update(taxTypes)
			.set({
				code,
				name: input.name.trim(),
				rate: this.normalizeRate(input.rate),
				applicability: input.applicability,
				isActive: input.isActive,
				updatedAt: new Date(),
			})
			.where(eq(taxTypes.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Tax type #${input.id} not found.`)
		}

		return this.mapTaxType(updated)
	}

	async deleteTaxType(id: number) {
		await this.getTaxTypeRow(id)
		await this.ensureTaxTypeNotReferenced(id)
		await this.db.delete(taxTypes).where(eq(taxTypes.id, id))
		return { ok: true, id }
	}

	async listTaxTemplates(input: TaxTemplateListInput): Promise<TaxTemplateOutput[]> {
		const conditions = [
			input.isActive === undefined ? undefined : eq(taxScheduleTemplates.isActive, input.isActive),
			input.taxTypeId ? eq(taxScheduleTemplates.taxTypeId, input.taxTypeId) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(taxScheduleTemplates)
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(asc(taxScheduleTemplates.name))
				: await query.orderBy(asc(taxScheduleTemplates.name))

		const hydrated = await this.hydrateTemplates(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated

		return hydrated.filter(template => {
			const haystack = [
				template.name,
				template.taxTypeCode,
				template.taxTypeName,
				template.applicability,
				template.description ?? "",
				...template.applicableAccountCodes,
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async createTaxTemplate(input: TaxTemplateCreateInput): Promise<TaxTemplateOutput> {
		const taxType = await this.getTaxTypeRow(input.taxTypeId)
		const applicableAccountCodes = await this.normalizeTemplateAccountCodes(
			input.applicableAccountCodes
		)

		const [created] = await this.db
			.insert(taxScheduleTemplates)
			.values({
				name: input.name.trim(),
				taxTypeId: taxType.id,
				applicableAccountCodes,
				description: this.normalizeNullableText(input.description),
				frequency: input.frequency ?? null,
				nextDueDate: this.parseNullableDate(input.nextDueDate),
				isActive: input.isActive ?? true,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) {
			throw new ConflictException("Failed to create tax template.")
		}

		return this.mapTaxTemplate(created, taxType)
	}

	async updateTaxTemplate(input: TaxTemplateUpdateInput): Promise<TaxTemplateOutput> {
		await this.getTaxTemplateRow(input.id)
		const taxType = await this.getTaxTypeRow(input.taxTypeId)
		const applicableAccountCodes = await this.normalizeTemplateAccountCodes(
			input.applicableAccountCodes
		)

		const [updated] = await this.db
			.update(taxScheduleTemplates)
			.set({
				name: input.name.trim(),
				taxTypeId: taxType.id,
				applicableAccountCodes,
				description: this.normalizeNullableText(input.description),
				frequency: input.frequency ?? null,
				nextDueDate: this.parseNullableDate(input.nextDueDate),
				isActive: input.isActive,
				updatedAt: new Date(),
			})
			.where(eq(taxScheduleTemplates.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Tax template #${input.id} not found.`)
		}

		return this.mapTaxTemplate(updated, taxType)
	}

	async deleteTaxTemplate(id: number) {
		await this.getTaxTemplateRow(id)
		await this.db.delete(taxScheduleTemplates).where(eq(taxScheduleTemplates.id, id))
		return { ok: true, id }
	}

	async listTaxComputations(
		input: TaxComputationListInput,
		actorId: string
	): Promise<TaxComputationOutput[]> {
		const actor = await this.sourceScope(actorId)
		if (actor.branchId !== null)
			throw new ForbiddenException(
				"Company-wide accounting access is required to view tax computations."
			)
		const conditions = [
			eq(taxComputationRecords.companyId, actor.companyId),
			input.status ? eq(taxComputationRecords.status, input.status) : undefined,
			input.taxTypeId ? eq(taxComputationRecords.taxTypeId, input.taxTypeId) : undefined,
			input.period ? eq(taxComputationRecords.period, input.period) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(taxComputationRecords)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(taxComputationRecords.period), desc(taxComputationRecords.id))
				: await query.orderBy(desc(taxComputationRecords.period), desc(taxComputationRecords.id))

		const hydrated = await this.hydrateComputations(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated

		return hydrated.filter(record => {
			const haystack = [
				record.referenceNo,
				record.period,
				record.fiscalYear ?? "",
				record.taxTypeCode,
				record.taxTypeName,
				record.status,
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async createTaxComputation(
		input: TaxComputationCreateInput,
		actorId: string
	): Promise<TaxComputationCreateOutput> {
		return this.db.transaction(tx => this.computeTaxComputation(input, actorId, tx), {
			isolationLevel: "serializable",
		})
	}

	private async computeTaxComputation(
		input: TaxComputationCreateInput,
		actorId: string,
		tx: DBClient
	): Promise<TaxComputationCreateOutput> {
		const scope = await this.sourceScope(actorId, true, tx)
		if (scope.branchId !== null)
			throw new ForbiddenException("Company-wide accounting access is required to compute tax.")
		const taxType = await this.getTaxTypeRow(input.taxTypeId, tx)
		if (!taxType.isActive) {
			throw new BadRequestException(`Tax type ${taxType.code} is inactive.`)
		}
		if (taxType.applicability === "Payroll") {
			throw new BadRequestException(
				"Payroll tax computation is not live-integrated yet in this release."
			)
		}

		const activeTemplates = await tx
			.select()
			.from(taxScheduleTemplates)
			.where(
				and(eq(taxScheduleTemplates.taxTypeId, taxType.id), eq(taxScheduleTemplates.isActive, true))
			)
			.orderBy(asc(taxScheduleTemplates.name))

		if (activeTemplates.length === 0) {
			throw new BadRequestException(
				`No active tax template is configured for tax type ${taxType.code}.`
			)
		}

		const periodInfo = this.parseMonthPeriod(input.period, input.fiscalYear)
		const accountCodeSet = new Set(
			activeTemplates.flatMap(template =>
				(template.applicableAccountCodes ?? [])
					.map(code => this.normalizeAccountCode(code))
					.filter((code): code is string => Boolean(code))
			)
		)
		const sourceLines = await this.listComputationSourceLines(
			scope,
			taxType.applicability as TaxApplicability,
			periodInfo.start,
			periodInfo.end,
			input.period,
			tx
		)

		let taxableAmount = 0
		let matchedLineCount = 0
		const validationIssues: TaxValidationIssueOutput[] = []

		for (const line of sourceLines) {
			const accountCode = this.normalizeAccountCode(line.accountCode)
			if (accountCode && !accountCodeSet.has(accountCode) && line.taxTypeId !== taxType.id) continue

			if (
				accountCode &&
				accountCodeSet.has(accountCode) &&
				line.taxTypeId === taxType.id &&
				!line.validationMessage
			) {
				taxableAmount += this.toNumber(line.lineTotal)
				matchedLineCount += 1
				continue
			}

			validationIssues.push({
				source: line.source,
				invoiceId: line.invoiceId,
				invoiceNo: line.invoiceNo,
				lineId: line.lineId,
				lineNo: line.lineNo,
				accountCode,
				message:
					line.validationMessage ??
					(accountCode && !accountCodeSet.has(accountCode)
						? `Filing account ${accountCode} is not included in the active ${taxType.code} template. Review the template and line classification.`
						: !accountCode
							? "Assign a filing account and tax type to this canonical invoice line."
							: line.taxTypeId
								? `Line tax type does not match ${taxType.code} for account ${accountCode}.`
								: `Line matches account ${accountCode} but has no assigned tax type.`),
				expectedTaxTypeId: taxType.id,
				assignedTaxTypeId: line.taxTypeId ?? null,
				period: line.period,
			})
		}
		if (validationIssues.length) {
			throw new BadRequestException(
				`Review Source Lines before computing: ${validationIssues.length} invoice line(s) need an explicit filing account/tax classification.`
			)
		}

		const adjustments = this.normalizeSignedMoney(input.adjustments ?? "0", "Adjustments")
		const rateValue = this.toNumber(taxType.rate)
		const computedTax = ((taxableAmount * rateValue) / 100).toFixed(2)
		const finalTaxNum = Number(computedTax) + Number(adjustments)
		const finalTax = finalTaxNum.toFixed(2)
		const now = new Date()

		// VAT / sales breakdown for filing support. Output VAT applies to the sales
		// (AR) side, input VAT to the purchases (AP) side.
		const matchedLines = sourceLines.filter(
			line =>
				line.taxTypeId === taxType.id &&
				accountCodeSet.has(this.normalizeAccountCode(line.accountCode) ?? "")
		)
		const outputVat = matchedLines
			.reduce((total, line) => total + this.toNumber(line.outputVat), 0)
			.toFixed(2)
		const inputVat = matchedLines
			.reduce((total, line) => total + this.toNumber(line.inputVat), 0)
			.toFixed(2)
		// The existing VAT filing catalog has an explicit VAT code. Never substitute
		// a current rate for a different recorded input/output amount.
		if (taxType.code === "VAT") {
			const recorded = taxType.applicability === "AP" ? inputVat : outputVat
			if (
				taxType.applicability === "All" ||
				Math.abs(Number(recorded) - Number(computedTax)) > 0.009
			)
				throw new BadRequestException(
					"The VAT filing rate/base does not reconcile to recorded invoice VAT. Review Source Lines and the filing template before computing."
				)
		}
		const taxableSales = taxableAmount.toFixed(2)
		const grossSales = input.grossSales
			? this.normalizeSignedMoney(input.grossSales, "Gross sales")
			: taxableSales
		const exemptSales = input.exemptSales
			? this.normalizeSignedMoney(input.exemptSales, "Exempt sales")
			: "0.00"
		const zeroRatedSales = input.zeroRatedSales
			? this.normalizeSignedMoney(input.zeroRatedSales, "Zero-rated sales")
			: "0.00"
		const payableAmount = (finalTaxNum >= 0 ? finalTaxNum : 0).toFixed(2)
		const refundableAmount = (finalTaxNum < 0 ? -finalTaxNum : 0).toFixed(2)
		const dueDate = this.parseNullableDate(input.dueDate)
		const notes = this.normalizeNullableText(input.notes)

		const persisted = await (async () => {
			// Prevent duplicate active records for the same period + tax type.
			const [activeDuplicate] = await tx
				.select({ id: taxComputationRecords.id, status: taxComputationRecords.status })
				.from(taxComputationRecords)
				.where(
					and(
						eq(taxComputationRecords.companyId, scope.companyId),
						eq(taxComputationRecords.period, input.period),
						eq(taxComputationRecords.taxTypeId, taxType.id),
						inArray(taxComputationRecords.status, [...ACTIVE_COMPUTATION_STATUSES])
					)
				)
				.limit(1)

			if (activeDuplicate) {
				throw new ConflictException(
					`An active ${activeDuplicate.status} tax record already exists for ${taxType.code} ${input.period}.`
				)
			}

			const [existingDraft] = await tx
				.select()
				.from(taxComputationRecords)
				.where(
					and(
						eq(taxComputationRecords.companyId, scope.companyId),
						eq(taxComputationRecords.period, input.period),
						eq(taxComputationRecords.taxTypeId, taxType.id),
						eq(taxComputationRecords.status, "Draft")
					)
				)
				.limit(1)

			const values = {
				companyId: scope.companyId,
				createdById: actorId,
				fiscalYear: periodInfo.fiscalYear,
				taxableAmount: taxableSales,
				computedTax,
				adjustments,
				finalTax,
				status: "Draft" as const,
				dueDate,
				grossSales,
				taxableSales,
				exemptSales,
				zeroRatedSales,
				outputVat,
				inputVat,
				payableAmount,
				refundableAmount,
				notes,
				updatedAt: now,
			}

			if (existingDraft) {
				const [updated] = await tx
					.update(taxComputationRecords)
					.set(values)
					.where(eq(taxComputationRecords.id, existingDraft.id))
					.returning()

				if (!updated) {
					throw new ConflictException("Failed to update tax computation draft.")
				}

				return updated
			}

			const [created] = await tx
				.insert(taxComputationRecords)
				.values({
					period: input.period,
					taxTypeId: taxType.id,
					...values,
					createdAt: now,
				})
				.returning()

			if (!created) {
				throw new ConflictException("Failed to create tax computation record.")
			}

			return created
		})()

		await this.appendAudit(
			{
				companyId: scope.companyId,
				actorId,
				action: "create",
				entityId: String(persisted.id),
				activity: `Computed ${taxType.code} tax for ${input.period} (source pull: ${matchedLineCount} line(s) matched, ${validationIssues.length} exception(s)).`,
			},
			tx
		)

		return {
			record: this.mapTaxComputation(persisted, taxType),
			validationIssues,
			matchedLineCount,
		}
	}

	async setTaxComputationStatus(
		input: TaxComputationSetStatusInput,
		actorId: string
	): Promise<TaxComputationOutput> {
		const scope = await this.sourceScope(actorId, true)
		if (scope.branchId !== null)
			throw new ForbiddenException(
				"Company-wide accounting access is required to change tax computations."
			)
		const existing = await this.getTaxComputationRow(input.id, scope.companyId)
		const currentStatus = existing.status as TaxComputationStatus
		const nextStatus = input.status

		if (currentStatus === nextStatus) {
			const taxType = await this.getTaxTypeRow(existing.taxTypeId ?? 0)
			return this.mapTaxComputation(existing, taxType)
		}

		if (currentStatus === "Amended" || currentStatus === "Archived") {
			throw new BadRequestException(
				`Tax record is ${currentStatus} and can no longer change status.`
			)
		}

		const now = new Date()
		const changes: Partial<typeof taxComputationRecords.$inferInsert> = {
			status: nextStatus,
			updatedAt: now,
		}
		let activity = `Tax record moved from ${currentStatus} to ${nextStatus}.`
		const action = "update" as const

		switch (nextStatus) {
			case "Draft":
				if (currentStatus !== "For Review") {
					throw new BadRequestException("Only a For Review record can return to Draft.")
				}
				break
			case "For Review":
				if (currentStatus !== "Draft") {
					throw new BadRequestException(
						`Cannot move tax computation from ${currentStatus} to For Review.`
					)
				}
				break
			case "Filed": {
				if (currentStatus !== "For Review") {
					throw new BadRequestException(
						`Cannot move tax computation from ${currentStatus} to Filed.`
					)
				}
				const filingReference = input.filingReference?.trim()
				if (!filingReference) {
					throw new BadRequestException("A filing reference is required before marking Filed.")
				}
				changes.filingReference = filingReference
				changes.filingDate = this.parseNullableDate(input.filingDate) ?? now
				if (input.journalEntryId) {
					await this.ensureJournalEntryExists(input.journalEntryId, scope.companyId)
					changes.journalEntryId = input.journalEntryId
				}
				activity = `Filed ${existing.period} tax record (ref ${filingReference}).`
				break
			}
			case "Paid": {
				if (currentStatus !== "Filed") {
					throw new BadRequestException(
						`Cannot move tax computation from ${currentStatus} to Paid.`
					)
				}
				const paymentReference = input.paymentReference?.trim()
				if (!paymentReference) {
					throw new BadRequestException("A payment reference is required before marking Paid.")
				}
				changes.paymentReference = paymentReference
				changes.paidDate = this.parseNullableDate(input.paidDate) ?? now
				if (input.treasuryTransactionId)
					throw new BadRequestException(
						"A treasury link requires verified company ownership; enter the actual payment reference instead."
					)
				activity = `Paid ${existing.period} tax record (ref ${paymentReference}).`
				break
			}
			case "Archived":
				activity = `Archived ${existing.period} tax record.`
				break
			case "Amended":
				throw new BadRequestException("Use the amend action to supersede a filed record.")
		}

		if (input.notes !== undefined) {
			changes.notes = this.normalizeNullableText(input.notes)
		}

		const [updated] = await this.db
			.update(taxComputationRecords)
			.set(changes)
			.where(
				and(
					eq(taxComputationRecords.id, input.id),
					eq(taxComputationRecords.companyId, scope.companyId),
					eq(taxComputationRecords.status, currentStatus)
				)
			)
			.returning()

		if (!updated) {
			throw new NotFoundException(`Tax computation #${input.id} not found.`)
		}

		await this.appendAudit({
			companyId: scope.companyId,
			actorId,
			action,
			entityId: String(updated.id),
			activity,
		})

		const taxType = await this.getTaxTypeRow(updated.taxTypeId ?? 0)
		return this.mapTaxComputation(updated, taxType)
	}

	async amendTaxComputation(
		input: TaxComputationAmendInput,
		actorId: string
	): Promise<TaxComputationOutput> {
		const scope = await this.sourceScope(actorId, true)
		if (scope.branchId !== null)
			throw new ForbiddenException(
				"Company-wide accounting access is required to amend tax computations."
			)
		const original = await this.getTaxComputationRow(input.id, scope.companyId)
		const originalStatus = original.status as TaxComputationStatus

		if (originalStatus !== "Filed" && originalStatus !== "Paid") {
			throw new BadRequestException("Only a Filed or Paid tax record can be amended.")
		}

		const taxType = await this.getTaxTypeRow(original.taxTypeId ?? 0)
		const adjustments =
			input.adjustments !== undefined
				? this.normalizeSignedMoney(input.adjustments, "Adjustments")
				: original.adjustments
		const finalTax = (Number(original.computedTax) + Number(adjustments)).toFixed(2)
		const finalTaxNum = Number(finalTax)
		const now = new Date()

		const amended = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(taxComputationRecords)
				.values({
					companyId: scope.companyId,
					createdById: actorId,
					period: original.period,
					taxTypeId: original.taxTypeId,
					fiscalYear: original.fiscalYear,
					taxableAmount: original.taxableAmount,
					computedTax: original.computedTax,
					adjustments,
					finalTax,
					status: "Draft",
					dueDate: original.dueDate,
					grossSales: original.grossSales,
					taxableSales: original.taxableSales,
					exemptSales: original.exemptSales,
					zeroRatedSales: original.zeroRatedSales,
					outputVat: original.outputVat,
					inputVat: original.inputVat,
					payableAmount: (finalTaxNum >= 0 ? finalTaxNum : 0).toFixed(2),
					refundableAmount: (finalTaxNum < 0 ? -finalTaxNum : 0).toFixed(2),
					amendedFromId: original.id,
					notes: this.normalizeNullableText(input.notes),
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!created) {
				throw new ConflictException("Failed to create amended tax record.")
			}

			const [superseded] = await tx
				.update(taxComputationRecords)
				.set({ status: "Amended", updatedAt: now })
				.where(
					and(
						eq(taxComputationRecords.id, original.id),
						eq(taxComputationRecords.companyId, scope.companyId),
						eq(taxComputationRecords.status, originalStatus)
					)
				)
				.returning()
			if (!superseded)
				throw new ConflictException("The original tax record changed. Reload before amending.")

			return created
		})

		await this.appendAudit({
			companyId: scope.companyId,
			actorId,
			action: "create",
			entityId: String(amended.id),
			activity: `Amended tax record #${original.id} (${taxType.code} ${original.period}) into new draft #${amended.id}.`,
		})

		return this.mapTaxComputation(amended, taxType)
	}

	async exportTaxComputations(
		input: TaxComputationExportInput,
		actorId: string
	): Promise<TaxComputationExportOutput> {
		const actor = await requireCompanyActor(actorId)
		const records = await this.listTaxComputations(input, actorId)
		const header = [
			"Reference No",
			"Period",
			"Tax Type",
			"Status",
			"Taxable Amount",
			"Computed Tax",
			"Adjustments",
			"Final Tax",
			"Output VAT",
			"Input VAT",
			"Payable",
			"Refundable",
			"Filing Reference",
			"Filing Date",
			"Payment Reference",
			"Paid Date",
		]

		const rows = records.map(r =>
			[
				r.referenceNo,
				r.period,
				r.taxTypeCode,
				r.status,
				r.taxableAmount,
				r.computedTax,
				r.adjustments,
				r.finalTax,
				r.outputVat,
				r.inputVat,
				r.payableAmount,
				r.refundableAmount,
				r.filingReference ?? "",
				r.filingDate ?? "",
				r.paymentReference ?? "",
				r.paidDate ?? "",
			]
				.map(value => this.toCsvCell(value))
				.join(",")
		)

		const csv = [header.map(value => this.toCsvCell(value)).join(","), ...rows].join("\r\n")

		await this.appendAudit({
			companyId: actor.companyId,
			actorId,
			action: "export",
			entityId: null,
			activity: `Exported ${records.length} tax record(s) as filing-support CSV.`,
		})

		return {
			filename: `tax-filing-support-${new Date().toISOString().slice(0, 10)}.csv`,
			csv,
			rowCount: records.length,
		}
	}

	private mapTaxType(row: TaxTypeRow): TaxTypeOutput {
		return {
			id: row.id,
			code: row.code,
			name: row.name,
			rate: row.rate,
			applicability: row.applicability as TaxApplicability,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapTaxTemplate(row: TaxTemplateRow, taxType: TaxTypeRow): TaxTemplateOutput {
		return {
			id: row.id,
			name: row.name,
			taxTypeId: taxType.id,
			taxTypeCode: taxType.code,
			taxTypeName: taxType.name,
			taxRate: taxType.rate,
			applicability: taxType.applicability as TaxApplicability,
			applicableAccountCodes: [...(row.applicableAccountCodes ?? [])],
			description: row.description ?? null,
			frequency: (row.frequency as TaxTemplateOutput["frequency"]) ?? null,
			nextDueDate: row.nextDueDate ? row.nextDueDate.toISOString() : null,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapTaxComputation(row: TaxComputationRow, taxType: TaxTypeRow): TaxComputationOutput {
		if (!row.companyId)
			throw new NotFoundException("Tax computation has no verified company owner.")
		return {
			id: row.id,
			companyId: row.companyId,
			referenceNo: `TAX-${row.period.replace(/-/g, "")}-${taxType.code}-${String(row.id).padStart(4, "0")}`,
			period: row.period,
			fiscalYear: row.fiscalYear ?? null,
			taxTypeId: taxType.id,
			taxTypeCode: taxType.code,
			taxTypeName: taxType.name,
			taxRate: taxType.rate,
			taxableAmount: row.taxableAmount,
			computedTax: row.computedTax,
			adjustments: row.adjustments,
			finalTax: row.finalTax,
			status: row.status as TaxComputationStatus,
			dueDate: row.dueDate ? row.dueDate.toISOString() : null,
			grossSales: row.grossSales,
			taxableSales: row.taxableSales,
			exemptSales: row.exemptSales,
			zeroRatedSales: row.zeroRatedSales,
			outputVat: row.outputVat,
			inputVat: row.inputVat,
			payableAmount: row.payableAmount,
			refundableAmount: row.refundableAmount,
			filingReference: row.filingReference ?? null,
			filingDate: row.filingDate ? row.filingDate.toISOString() : null,
			paymentReference: row.paymentReference ?? null,
			paidDate: row.paidDate ? row.paidDate.toISOString() : null,
			journalEntryId: row.journalEntryId ?? null,
			treasuryTransactionId: row.treasuryTransactionId ?? null,
			amendedFromId: row.amendedFromId ?? null,
			notes: row.notes ?? null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async hydrateTemplates(rows: TaxTemplateRow[]): Promise<TaxTemplateOutput[]> {
		if (rows.length === 0) return []

		const taxTypeIds = Array.from(
			new Set(
				rows.map(row => row.taxTypeId).filter((value): value is number => typeof value === "number")
			)
		)
		const taxTypeRows = taxTypeIds.length
			? await this.db.select().from(taxTypes).where(inArray(taxTypes.id, taxTypeIds))
			: []
		const taxTypeById = new Map(taxTypeRows.map(row => [row.id, row] as const))

		return rows.flatMap(row => {
			const taxType = row.taxTypeId ? taxTypeById.get(row.taxTypeId) : undefined
			return taxType ? [this.mapTaxTemplate(row, taxType)] : []
		})
	}

	private async hydrateComputations(rows: TaxComputationRow[]): Promise<TaxComputationOutput[]> {
		if (rows.length === 0) return []

		const taxTypeIds = Array.from(
			new Set(
				rows.map(row => row.taxTypeId).filter((value): value is number => typeof value === "number")
			)
		)
		const taxTypeRows = taxTypeIds.length
			? await this.db.select().from(taxTypes).where(inArray(taxTypes.id, taxTypeIds))
			: []
		const taxTypeById = new Map(taxTypeRows.map(row => [row.id, row] as const))

		return rows.flatMap(row => {
			const taxType = row.taxTypeId ? taxTypeById.get(row.taxTypeId) : undefined
			return taxType ? [this.mapTaxComputation(row, taxType)] : []
		})
	}

	private async listComputationSourceLines(
		scope: TaxSourceScope,
		applicability: TaxApplicability,
		start: Date,
		end: Date,
		period: string,
		client: DBClient = this.db
	): Promise<TaxSourceLine[]> {
		if (applicability === "Payroll") return []
		return canonicalTaxSources(client, scope, start, end, period, applicability)
	}

	private parseMonthPeriod(period: string, fiscalYear?: string) {
		const match = /^(\d{4})-(\d{2})$/.exec(period)
		if (!match) {
			throw new BadRequestException("Tax computation period must use YYYY-MM format.")
		}

		const year = Number(match[1])
		const month = Number(match[2])
		if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
			throw new BadRequestException("Tax computation period must point to a valid month.")
		}

		return {
			start: parsePhilippineBusinessDate(
				`${year}-${String(month).padStart(2, "0")}-01`,
				"Period start",
				new Date(),
				true
			),
			end: parsePhilippineBusinessDate(
				`${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}-01`,
				"Period end",
				new Date(),
				true
			),
			fiscalYear: fiscalYear?.trim() || String(year),
		}
	}

	private async normalizeTemplateAccountCodes(accountCodes: string[]) {
		const normalized = Array.from(
			new Set(accountCodes.map(code => this.normalizeRequiredAccountCode(code)))
		)

		if (normalized.length === 0) {
			throw new BadRequestException("At least one account code is required for a tax template.")
		}

		const rows = await this.db
			.select({ accountCode: financeChartAccounts.accountCode })
			.from(financeChartAccounts)
			.where(inArray(financeChartAccounts.accountCode, normalized))

		const existingCodeSet = new Set(rows.map(row => row.accountCode))
		const missingAccountCodes = normalized.filter(code => !existingCodeSet.has(code))
		if (missingAccountCodes.length > 0) {
			throw new NotFoundException(
				`Unknown tax template account code(s): ${missingAccountCodes.join(", ")}.`
			)
		}

		return normalized
	}

	private async ensureTaxTypeNotReferenced(id: number) {
		const [linkedTemplate, linkedComputation, linkedApLine, linkedArLine] = await Promise.all([
			this.db
				.select({ id: taxScheduleTemplates.id })
				.from(taxScheduleTemplates)
				.where(eq(taxScheduleTemplates.taxTypeId, id))
				.limit(1),
			this.db
				.select({ id: taxComputationRecords.id })
				.from(taxComputationRecords)
				.where(eq(taxComputationRecords.taxTypeId, id))
				.limit(1),
			this.db
				.select({ id: apSupplierInvoiceLines.id })
				.from(apSupplierInvoiceLines)
				.where(eq(apSupplierInvoiceLines.filingTaxTypeId, id))
				.limit(1),
			this.db
				.select({ id: salesInvoiceLines.id })
				.from(salesInvoiceLines)
				.where(eq(salesInvoiceLines.filingTaxTypeId, id))
				.limit(1),
		])

		if (linkedTemplate[0] || linkedComputation[0] || linkedApLine[0] || linkedArLine[0]) {
			throw new BadRequestException(
				"Tax type is already referenced by templates, computations, or invoice lines and cannot be deleted."
			)
		}
	}

	private async getTaxTypeRow(id: number, client: DBClient = this.db) {
		const [row] = await client.select().from(taxTypes).where(eq(taxTypes.id, id)).limit(1)
		if (!row) {
			throw new NotFoundException(`Tax type #${id} not found.`)
		}
		return row
	}

	private async getTaxTemplateRow(id: number) {
		const [row] = await this.db
			.select()
			.from(taxScheduleTemplates)
			.where(eq(taxScheduleTemplates.id, id))
			.limit(1)

		if (!row) {
			throw new NotFoundException(`Tax template #${id} not found.`)
		}
		return row
	}

	private async getTaxComputationRow(id: number, companyId: string) {
		const [row] = await this.db
			.select()
			.from(taxComputationRecords)
			.where(and(eq(taxComputationRecords.id, id), eq(taxComputationRecords.companyId, companyId)))
			.limit(1)

		if (!row) {
			throw new NotFoundException(`Tax computation #${id} not found.`)
		}
		if (!row.taxTypeId) {
			throw new BadRequestException(`Tax computation #${id} is missing a tax type reference.`)
		}
		return row
	}

	private normalizeTaxCode(value: string) {
		const code = value.trim().toUpperCase()
		if (!code) {
			throw new BadRequestException("Tax type code is required.")
		}
		return code
	}

	private normalizeRate(value: string) {
		const parsed = Number(value)
		if (!Number.isFinite(parsed) || parsed < 0) {
			throw new BadRequestException("Tax rate must be a valid non-negative number.")
		}
		return parsed.toFixed(4)
	}

	private normalizeSignedMoney(value: string, label: string) {
		const parsed = Number(value)
		if (!Number.isFinite(parsed)) {
			throw new BadRequestException(`${label} must be a valid number.`)
		}
		return parsed.toFixed(2)
	}

	private normalizeRequiredAccountCode(value: string) {
		const accountCode = this.normalizeAccountCode(value)
		if (!accountCode) {
			throw new BadRequestException("Account code values cannot be blank.")
		}
		return accountCode
	}

	private normalizeAccountCode(value?: string | null) {
		const accountCode = value?.trim().toUpperCase()
		return accountCode ? accountCode : null
	}

	private normalizeNullableText(value?: string | null) {
		const trimmed = value?.trim()
		return trimmed ? trimmed : null
	}

	private parseNullableDate(value?: string | null) {
		if (!value) return null
		const parsed = new Date(value)
		if (Number.isNaN(parsed.getTime())) {
			throw new BadRequestException(`Invalid date value: ${value}`)
		}
		return parsed
	}

	private async ensureJournalEntryExists(id: number, companyId: string) {
		const [row] = await this.db
			.select({ id: glJournalEntries.id })
			.from(glJournalEntries)
			.where(and(eq(glJournalEntries.id, id), eq(glJournalEntries.companyId, companyId)))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Journal entry #${id} not found.`)
		}
	}

	private toCsvCell(value: string | number | null | undefined) {
		const text = value === null || value === undefined ? "" : String(value)
		if (/[",\r\n]/.test(text)) {
			return `"${text.replace(/"/g, '""')}"`
		}
		return text
	}

	private async appendAudit(
		entry: {
			companyId: string
			actorId: string
			action: "create" | "update" | "export" | "read"
			entityId: string | null
			activity: string
		},
		client: DBClient = this.db
	) {
		await client.insert(auditLogs).values({
			companyId: entry.companyId,
			userId: entry.actorId,
			action: entry.action,
			module: "tax-management",
			entityName: "tax_computation_records",
			entityId: entry.entityId,
			activity: entry.activity,
			createdAt: new Date(),
		})
	}

	private toNumber(value: string | number | null | undefined) {
		const parsed = Number(value ?? 0)
		return Number.isFinite(parsed) ? parsed : 0
	}
}
