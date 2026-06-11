import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, desc, eq, gte, ilike, inArray, lt, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	apInvoiceLines,
	apInvoices,
	arInvoiceLines,
	arInvoices,
	auditLogs,
	financeChartAccounts,
	glJournalEntries,
	taxComputationRecords,
	taxScheduleTemplates,
	taxTypes,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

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

type TaxSourceLine = {
	source: TaxValidationIssueOutput["source"]
	invoiceId: number
	invoiceNo: string
	lineId: number
	lineNo: number
	accountCode: string | null
	taxTypeId: number | null
	lineTotal: string
	period: string
}

const AP_COMPUTATION_STATUSES = ["Pending", "Matched", "For Payment", "Paid"] as const
const AR_COMPUTATION_STATUSES = ["Sent", "Partially Paid", "Paid", "Overdue"] as const

@Injectable()
export class TaxManagementService {
	private readonly db = createDBClient()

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

	async listTaxComputations(input: TaxComputationListInput): Promise<TaxComputationOutput[]> {
		const conditions = [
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
		input: TaxComputationCreateInput
	): Promise<TaxComputationCreateOutput> {
		const taxType = await this.getTaxTypeRow(input.taxTypeId)
		if (!taxType.isActive) {
			throw new BadRequestException(`Tax type ${taxType.code} is inactive.`)
		}
		if (taxType.applicability === "Payroll") {
			throw new BadRequestException(
				"Payroll tax computation is not live-integrated yet in this release."
			)
		}

		const activeTemplates = await this.db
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
			taxType.applicability as TaxApplicability,
			periodInfo.start,
			periodInfo.end,
			input.period
		)

		let taxableAmount = 0
		let matchedLineCount = 0
		const validationIssues: TaxValidationIssueOutput[] = []

		for (const line of sourceLines) {
			const accountCode = this.normalizeAccountCode(line.accountCode)
			if (!accountCode || !accountCodeSet.has(accountCode)) continue

			if (line.taxTypeId === taxType.id) {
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
				message: line.taxTypeId
					? `Line tax type does not match ${taxType.code} for account ${accountCode}.`
					: `Line matches account ${accountCode} but has no assigned tax type.`,
				expectedTaxTypeId: taxType.id,
				assignedTaxTypeId: line.taxTypeId ?? null,
				period: line.period,
			})
		}

		const adjustments = this.normalizeSignedMoney(input.adjustments ?? "0", "Adjustments")
		const rateValue = this.toNumber(taxType.rate)
		const computedTax = ((taxableAmount * rateValue) / 100).toFixed(2)
		const finalTaxNum = Number(computedTax) + Number(adjustments)
		const finalTax = finalTaxNum.toFixed(2)
		const now = new Date()

		// VAT / sales breakdown for filing support. Output VAT applies to the sales
		// (AR) side, input VAT to the purchases (AP) side.
		const isApSide = taxType.applicability === "AP"
		const outputVat = isApSide ? "0.00" : computedTax
		const inputVat = isApSide ? computedTax : "0.00"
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

		const persisted = await this.db.transaction(async tx => {
			// Prevent duplicate active records for the same period + tax type.
			const [activeDuplicate] = await tx
				.select({ id: taxComputationRecords.id, status: taxComputationRecords.status })
				.from(taxComputationRecords)
				.where(
					and(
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
						eq(taxComputationRecords.period, input.period),
						eq(taxComputationRecords.taxTypeId, taxType.id),
						eq(taxComputationRecords.status, "Draft")
					)
				)
				.limit(1)

			const values = {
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
		})

		await this.appendAudit({
			action: "create",
			entityId: String(persisted.id),
			activity: `Computed ${taxType.code} tax for ${input.period} (source pull: ${matchedLineCount} line(s) matched, ${validationIssues.length} exception(s)).`,
		})

		return {
			record: this.mapTaxComputation(persisted, taxType),
			validationIssues,
			matchedLineCount,
		}
	}

	async setTaxComputationStatus(
		input: TaxComputationSetStatusInput
	): Promise<TaxComputationOutput> {
		const existing = await this.getTaxComputationRow(input.id)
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
		let action: "create" | "update" | "export" = "update"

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
					await this.ensureJournalEntryExists(input.journalEntryId)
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
				if (input.treasuryTransactionId) {
					changes.treasuryTransactionId = input.treasuryTransactionId
				}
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
			.where(eq(taxComputationRecords.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Tax computation #${input.id} not found.`)
		}

		await this.appendAudit({ action, entityId: String(updated.id), activity })

		const taxType = await this.getTaxTypeRow(updated.taxTypeId ?? 0)
		return this.mapTaxComputation(updated, taxType)
	}

	async amendTaxComputation(input: TaxComputationAmendInput): Promise<TaxComputationOutput> {
		const original = await this.getTaxComputationRow(input.id)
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

			await tx
				.update(taxComputationRecords)
				.set({ status: "Amended", updatedAt: now })
				.where(eq(taxComputationRecords.id, original.id))

			return created
		})

		await this.appendAudit({
			action: "create",
			entityId: String(amended.id),
			activity: `Amended tax record #${original.id} (${taxType.code} ${original.period}) into new draft #${amended.id}.`,
		})

		return this.mapTaxComputation(amended, taxType)
	}

	async exportTaxComputations(
		input: TaxComputationExportInput
	): Promise<TaxComputationExportOutput> {
		const records = await this.listTaxComputations(input)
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
		return {
			id: row.id,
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
		applicability: TaxApplicability,
		start: Date,
		end: Date,
		period: string
	): Promise<TaxSourceLine[]> {
		const includeAp = applicability === "AP" || applicability === "All"
		const includeAr = applicability === "AR" || applicability === "All"

		const [apLines, arLines] = await Promise.all([
			includeAp ? this.listApSourceLines(start, end, period) : Promise.resolve([]),
			includeAr ? this.listArSourceLines(start, end, period) : Promise.resolve([]),
		])

		return [...apLines, ...arLines]
	}

	private async listApSourceLines(
		start: Date,
		end: Date,
		period: string
	): Promise<TaxSourceLine[]> {
		const rows = await this.db
			.select({
				invoiceId: apInvoices.id,
				invoiceNo: apInvoices.invoiceNo,
				lineId: apInvoiceLines.id,
				lineNo: apInvoiceLines.lineNo,
				accountCode: apInvoiceLines.accountCode,
				taxTypeId: apInvoiceLines.taxTypeId,
				lineTotal: apInvoiceLines.lineTotal,
			})
			.from(apInvoiceLines)
			.innerJoin(apInvoices, eq(apInvoiceLines.invoiceId, apInvoices.id))
			.where(
				and(
					gte(apInvoices.invoiceDate, start),
					lt(apInvoices.invoiceDate, end),
					inArray(apInvoices.status, [...AP_COMPUTATION_STATUSES])
				)
			)
			.orderBy(desc(apInvoices.invoiceDate), asc(apInvoiceLines.lineNo))

		return rows.map(row => ({
			source: "AP",
			invoiceId: row.invoiceId,
			invoiceNo: row.invoiceNo,
			lineId: row.lineId,
			lineNo: row.lineNo,
			accountCode: row.accountCode ?? null,
			taxTypeId: row.taxTypeId ?? null,
			lineTotal: row.lineTotal,
			period,
		}))
	}

	private async listArSourceLines(
		start: Date,
		end: Date,
		period: string
	): Promise<TaxSourceLine[]> {
		const rows = await this.db
			.select({
				invoiceId: arInvoices.id,
				invoiceNo: arInvoices.invoiceNo,
				lineId: arInvoiceLines.id,
				lineNo: arInvoiceLines.lineNo,
				accountCode: arInvoiceLines.accountCode,
				taxTypeId: arInvoiceLines.taxTypeId,
				lineTotal: arInvoiceLines.lineTotal,
			})
			.from(arInvoiceLines)
			.innerJoin(arInvoices, eq(arInvoiceLines.invoiceId, arInvoices.id))
			.where(
				and(
					gte(arInvoices.invoiceDate, start),
					lt(arInvoices.invoiceDate, end),
					inArray(arInvoices.status, [...AR_COMPUTATION_STATUSES])
				)
			)
			.orderBy(desc(arInvoices.invoiceDate), asc(arInvoiceLines.lineNo))

		return rows.map(row => ({
			source: "AR",
			invoiceId: row.invoiceId,
			invoiceNo: row.invoiceNo,
			lineId: row.lineId,
			lineNo: row.lineNo,
			accountCode: row.accountCode ?? null,
			taxTypeId: row.taxTypeId ?? null,
			lineTotal: row.lineTotal,
			period,
		}))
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
			start: new Date(Date.UTC(year, month - 1, 1)),
			end: new Date(Date.UTC(year, month, 1)),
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
				.select({ id: apInvoiceLines.id })
				.from(apInvoiceLines)
				.where(eq(apInvoiceLines.taxTypeId, id))
				.limit(1),
			this.db
				.select({ id: arInvoiceLines.id })
				.from(arInvoiceLines)
				.where(eq(arInvoiceLines.taxTypeId, id))
				.limit(1),
		])

		if (linkedTemplate[0] || linkedComputation[0] || linkedApLine[0] || linkedArLine[0]) {
			throw new BadRequestException(
				"Tax type is already referenced by templates, computations, or invoice lines and cannot be deleted."
			)
		}
	}

	private async getTaxTypeRow(id: number) {
		const [row] = await this.db.select().from(taxTypes).where(eq(taxTypes.id, id)).limit(1)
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

	private async getTaxComputationRow(id: number) {
		const [row] = await this.db
			.select()
			.from(taxComputationRecords)
			.where(eq(taxComputationRecords.id, id))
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

	private async ensureJournalEntryExists(id: number) {
		const [row] = await this.db
			.select({ id: glJournalEntries.id })
			.from(glJournalEntries)
			.where(eq(glJournalEntries.id, id))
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

	private async appendAudit(entry: {
		action: "create" | "update" | "export" | "read"
		entityId: string | null
		activity: string
	}) {
		await this.db.insert(auditLogs).values({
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
