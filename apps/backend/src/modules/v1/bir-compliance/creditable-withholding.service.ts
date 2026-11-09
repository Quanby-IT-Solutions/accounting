import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"
import { and, desc, eq, sql } from "drizzle-orm"

import {
	assertCwtReady,
	CwtFormDataSchema,
	CwtIdSchema,
	CwtListSchema,
	cwtPeriod,
	CwtPeriodSchema,
	CwtPrefillInputSchema,
	CwtSaveInputSchema,
	CwtStatusSchema,
	cwtTotals,
	type CwtDirection,
	type CwtSaveInput,
	type CwtSource,
} from "@repo/contracts/bir-2307"
import { createDBClient } from "@repo/db/client"
import { auditLogs, birFormRecords, companies } from "@repo/db/schema"

import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import type { V1Inputs } from "@/config/contract-types"

type Row = typeof birFormRecords.$inferSelect
type PeriodInput = V1Inputs["birForms"]["ewtSources"]
const sourceHash = (sources: CwtSource[]) =>
	createHash("sha256").update(JSON.stringify(sources)).digest("hex")
const digits = (value: string) => value.replace(/\D/g, "")
function tinWithBranch(value: string, branchCode = "00000") {
	const number = digits(value)
	if (number.length === 14) return number
	if (number.length === 12) return `${number.slice(0, 9)}00${number.slice(9)}`
	if (number.length !== 9) return ""
	const branch = digits(branchCode)
	return /^\d{1,5}$/.test(branch) ? `${number}${branch.padStart(5, "0")}` : ""
}
function check(value: unknown, message: string): asserts value {
	if (!value) throw new BadRequestException(message)
}
function calculation<T>(work: () => T): T {
	try {
		return work()
	} catch (error) {
		throw new BadRequestException(
			error instanceof Error ? error.message : "Invalid certificate data."
		)
	}
}
const warnings = {
	sales:
		"Invoice withholding is only a source amount. Enter and review the actual customer-issued creditable certificate; an invoice does not prove receipt of Form 2307 or its ATC/monthly bases.",
	purchases:
		"Posted purchase invoices contain no separately verified EWT amount or ATC. Enter the actual creditable withholding and monthly income payments from reviewed support; purchase VAT and final withholding are not Form 2307.",
}

@Injectable()
export class CreditableWithholdingService {
	private readonly db = createDBClient()
	private async actor(actorId: string, direction: CwtDirection, write = false) {
		const actor = await requireCompanyActor(actorId)
		await assertActionPageAccess(
			actor,
			{
				routes: [
					direction === "sales"
						? "/accounting/bir-forms/2307-sales"
						: "/accounting/bir-forms/2307-purchases",
				],
			},
			{}
		)
		if (actor.branchId && !actor.isAdmin)
			throw new ForbiddenException(
				"Company-wide Form 2307 access requires an administrator or an accountant without a branch restriction."
			)
		if (write && (actor.workspaceRole === "viewer" || !canWriteCompanyAccounting(actor)))
			throw new ForbiddenException("Accounting write access is required.")
		return actor
	}
	private async company(companyId: string) {
		const [company] = await this.db
			.select()
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new NotFoundException("Company workspace not found.")
		return company
	}
	private period(input: Pick<PeriodInput, "year" | "quarter">) {
		return calculation(() => cwtPeriod(input.year, input.quarter))
	}
	/** Posted books are supporting facts, not proof of a received/issued creditable certificate. */
	private async loadSources(companyId: string, input: PeriodInput): Promise<CwtSource[]> {
		const period = this.period(input)
		const result =
			input.direction === "sales"
				? await this.db.execute(sql`
				SELECT i.id, COALESCE(NULLIF(i.invoice_no,''), i.receipt_no) AS reference,
				 to_char(i.transaction_date + interval '8 hours', 'YYYY-MM-DD') AS date, i.customer_id AS "partyId",
				 COALESCE(NULLIF(i.source_customer_name,''), c.name,'') AS "partyName",
				 COALESCE(NULLIF(i.source_customer_tin,''), c.tin,'') AS "partyTin",
				 COALESCE(NULLIF(i.source_customer_address,''), c.address,'') AS "partyAddress",
				 i.net_amount::text AS "incomeAmount", i.withholding_tax::text AS "withholdingAmount"
				FROM sales_invoice i
				JOIN gl_journal_entries j ON j.id=i.canonical_journal_entry_id AND j.company_id=${companyId} AND j.status='Posted'
				 AND j.source_module='sales-invoice' AND j.source_document_type='sales_invoice' AND j.source_document_id=i.id::text
				LEFT JOIN customers c ON c.id=i.customer_id AND c.company_id=${companyId}
				WHERE i.company_id=${companyId} AND i.status IN ('posted','paid','partially_paid') AND i.posted_at IS NOT NULL
				 AND (i.customer_id IS NULL OR c.id IS NOT NULL)
				 AND i.withholding_tax>0 AND i.transaction_date>=(${period.start}::date::timestamp-interval '8 hours') AND i.transaction_date<((${period.end}::date+1)::timestamp-interval '8 hours')
				 AND j.reversed_entry_id IS NULL AND NOT EXISTS (SELECT 1 FROM gl_journal_entries r WHERE r.company_id=${companyId} AND r.reversed_entry_id=j.id AND r.status='Posted')
				ORDER BY i.transaction_date,i.id`)
				: await this.db.execute(sql`
				SELECT i.id, i.invoice_no AS reference, to_char(i.invoice_date + interval '8 hours','YYYY-MM-DD') AS date,
				 i.supplier_id AS "partyId", COALESCE(s.name,'') AS "partyName", COALESCE(s.tin,'') AS "partyTin", COALESCE(s.address,'') AS "partyAddress",
				 i.gross_amount::text AS "incomeAmount", NULL::text AS "withholdingAmount"
				FROM purchase_invoice i
				JOIN gl_journal_entries j ON j.id=i.journal_entry_id AND j.company_id=${companyId} AND j.status='Posted'
				 AND j.source_module='accounts-payable' AND j.source_document_type='ap_supplier_invoice' AND j.source_document_id=i.id::text
				JOIN suppliers s ON s.id=i.supplier_id AND s.company_id=${companyId}
				WHERE i.company_id=${companyId} AND i.posting_status='posted' AND i.approval_status='approved'
				 AND i.reversal_journal_entry_id IS NULL AND i.invoice_date>=(${period.start}::date::timestamp-interval '8 hours') AND i.invoice_date<((${period.end}::date+1)::timestamp-interval '8 hours')
				 AND j.reversed_entry_id IS NULL AND NOT EXISTS (SELECT 1 FROM gl_journal_entries r WHERE r.company_id=${companyId} AND r.reversed_entry_id=j.id AND r.status='Posted')
				ORDER BY i.invoice_date,i.id`)
		return (Array.isArray(result) ? result : result.rows) as CwtSource[]
	}
	async sources(input: PeriodInput, actorId: string) {
		input = calculation(() => CwtPeriodSchema.parse(input))
		const actor = await this.actor(actorId, input.direction)
		return {
			sources: await this.loadSources(actor.companyId, input),
			warnings: [warnings[input.direction]],
		}
	}
	private async selected(companyId: string, input: PeriodInput & { sourceIds: number[] }) {
		check(
			new Set(input.sourceIds).size === input.sourceIds.length,
			"Select each source invoice only once."
		)
		if (!input.sourceIds.length) return []
		const available = await this.loadSources(companyId, input)
		const selected = input.sourceIds.map(id => available.find(source => source.id === id))
		check(
			selected.every(Boolean),
			"A selected invoice is outside this company/quarter, unposted, reversed or no longer eligible. Reload the sources."
		)
		const sources = (selected as CwtSource[]).sort((a, b) => a.id - b.id)
		const first = sources[0]!
		const key = (source: CwtSource) =>
			source.partyId
				? `id:${source.partyId}`
				: `tin:${digits(source.partyTin)}:${source.partyName.trim().toUpperCase()}`
		check(
			(first.partyId || digits(first.partyTin)) &&
				sources.every(source => key(source) === key(first)),
			"Use invoices from one identified customer/supplier per certificate."
		)
		return sources
	}
	private companyFields(company: typeof companies.$inferSelect, direction: CwtDirection) {
		const prefix = direction === "sales" ? "payee" : "payor"
		return {
			[`${prefix}Tin`]: tinWithBranch(company.tin, company.branchCode),
			[`${prefix}Name`]: company.legalName,
			[`${prefix}Address`]: company.businessAddress,
			[`${prefix}ZipCode`]: company.zipCode,
		}
	}
	async prefill(input: V1Inputs["birForms"]["ewtPrefill"], actorId: string) {
		const parsed = calculation(() => CwtPrefillInputSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction),
			company = await this.company(actor.companyId),
			period = this.period(input)
		const sources = await this.selected(actor.companyId, parsed)
		const prefix = input.direction === "sales" ? "payor" : "payee",
			first = sources[0]
		const formData = CwtFormDataSchema.parse({
			periodFrom: period.start,
			periodTo: period.end,
			...this.companyFields(company, input.direction),
			...(first
				? {
						[`${prefix}Tin`]: first.partyTin,
						[`${prefix}Name`]: first.partyName,
						[`${prefix}Address`]: first.partyAddress,
					}
				: {}),
		})
		return {
			formData,
			sourceIds: sources.map(source => source.id),
			sourceHash: sourceHash(sources),
			warnings: [warnings[input.direction]],
			periodStart: period.start,
			periodEnd: period.end,
		}
	}
	private async row(id: number, companyId: string, direction: CwtDirection): Promise<Row> {
		const [row] = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(
					eq(birFormRecords.id, id),
					eq(birFormRecords.companyId, companyId),
					eq(birFormRecords.formType, "2307"),
					sql`${birFormRecords.formData}->>'direction'=${direction}`,
					sql`${birFormRecords.formData}->>'cwtVersion'='1'`
				)
			)
			.limit(1)
		if (!row)
			throw new NotFoundException("Form 2307 certificate not found in this workspace/direction.")
		return row
	}
	async get(input: V1Inputs["birForms"]["ewtGet"], actorId: string) {
		const parsed = calculation(() => CwtIdSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction)
		return this.map(await this.row(parsed.id, actor.companyId, parsed.direction))
	}
	async list(input: V1Inputs["birForms"]["ewtList"], actorId: string) {
		input = calculation(() => CwtListSchema.parse(input))
		const actor = await this.actor(actorId, input.direction)
		const rows = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(
					eq(birFormRecords.companyId, actor.companyId),
					eq(birFormRecords.formType, "2307"),
					sql`${birFormRecords.formData}->>'direction'=${input.direction}`,
					sql`${birFormRecords.formData}->>'cwtVersion'='1'`,
					input.year ? eq(birFormRecords.filingYear, input.year) : undefined
				)
			)
			.orderBy(desc(birFormRecords.updatedAt), desc(birFormRecords.id))
		return rows.map(row => this.map(row))
	}
	private async validate(input: CwtSaveInput, companyId: string, ready = false) {
		const company = await this.company(companyId),
			period = this.period(input),
			sources = await this.selected(companyId, input)
		const currentHash = sourceHash(sources)
		if (sources.length)
			check(
				input.sourceHash === currentHash,
				"Posted source details changed. Reload them before saving/reviewing this certificate."
			)
		const data = calculation(() => CwtFormDataSchema.parse(input.formData))
		check(
			data.periodFrom === period.start && data.periodTo === period.end,
			"The certificate dates must match the selected calendar quarter."
		)
		const prefix = input.direction === "sales" ? "payee" : "payor"
		const ownTin = tinWithBranch(company.tin, company.branchCode)
		if (data[`${prefix}Tin`])
			check(
				ownTin && tinWithBranch(data[`${prefix}Tin`]) === ownTin,
				"The certificate's own-party TIN must match this company."
			)
		const otherPrefix = input.direction === "sales" ? "payor" : "payee"
		if (sources.length && digits(sources[0]!.partyTin))
			check(
				tinWithBranch(data[`${otherPrefix}Tin`]) === tinWithBranch(sources[0]!.partyTin),
				"The counterparty TIN must match the selected source. Correct its supporting master/source record before preparing a different taxpayer's certificate."
			)
		if (
			!ready &&
			/^[\d -]+$/.test(data[`${otherPrefix}Tin`]) &&
			tinWithBranch(data[`${otherPrefix}Tin`])
		)
			data[`${otherPrefix}Tin`] = tinWithBranch(data[`${otherPrefix}Tin`])
		// Review/output must validate the saved printed snapshot; only draft saves refresh company facts.
		const bound = ready
			? data
			: CwtFormDataSchema.parse({
					...data,
					...this.companyFields(company, input.direction),
				})
		if (ready) calculation(() => assertCwtReady(bound, input.certificateReference))
		return {
			...bound,
			cwtVersion: 1,
			direction: input.direction,
			year: input.year,
			quarter: input.quarter,
			certificateReference: input.certificateReference,
			sourceIds: sources.map(source => source.id),
			sourceHash: currentHash,
			sourceSnapshots: sources,
			totals: cwtTotals(bound),
		}
	}
	async save(input: V1Inputs["birForms"]["ewtSave"], actorId: string) {
		const parsed = calculation(() => CwtSaveInputSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction, true),
			period = this.period(input)
		const current = input.id
			? await this.row(input.id, actor.companyId, input.direction)
			: undefined
		if (current) {
			check(
				current.status === "draft",
				"Reviewed/completed/voided certificates are immutable. Void an incorrect certificate and prepare a replacement."
			)
			check(
				current.filingYear === input.year && current.formData.quarter === input.quarter,
				"A saved certificate's direction and quarter cannot change."
			)
		}
		const formData = await this.validate(parsed, actor.companyId),
			now = new Date()
		const ownPrefix = input.direction === "sales" ? "payee" : "payor"
		const values = {
			formData,
			filingYear: input.year,
			periodStart: parsePhilippineBusinessDate(period.start, "Quarter start", now, true),
			periodEnd: parsePhilippineBusinessDate(period.end, "Quarter end", now, true),
			taxpayerTin: formData[`${ownPrefix}Tin`],
			taxpayerName: formData[`${ownPrefix}Name`],
			updatedById: actorId,
			updatedAt: now,
		}
		let id: number
		try {
			id = await this.db.transaction(async tx => {
				let savedId: number
				if (current) {
					const [updated] = await tx
						.update(birFormRecords)
						.set(values)
						.where(
							and(
								eq(birFormRecords.id, current.id),
								eq(birFormRecords.companyId, actor.companyId),
								eq(birFormRecords.status, "draft"),
								eq(birFormRecords.updatedAt, current.updatedAt)
							)
						)
						.returning({ id: birFormRecords.id })
					if (!updated)
						throw new ConflictException("This certificate changed. Reload it before editing.")
					savedId = updated.id
				} else {
					const [created] = await tx
						.insert(birFormRecords)
						.values({
							...values,
							companyId: actor.companyId,
							formType: "2307",
							formVersion: "January 2018 (ENCS) v3",
							formNumber: `2307-${input.direction === "sales" ? "S" : "P"}-${input.year}-Q${input.quarter}-${randomUUID()}`,
							status: "draft",
							templatePath: "/bir-forms/2307-Jan-2018-ENCS-v3.pdf",
							createdById: actorId,
							createdAt: now,
						})
						.returning({ id: birFormRecords.id })
					check(created, "Could not save the certificate.")
					savedId = created.id
				}
				await this.audit(
					actor,
					savedId,
					current ? "update" : "create",
					{
						direction: parsed.direction,
						sourceIds: parsed.sourceIds,
						status: "draft",
					},
					tx
				)
				return savedId
			})
		} catch (error) {
			if (
				(error as { code?: string }).code === "23505" ||
				(error as { cause?: { code?: string } }).cause?.code === "23505"
			)
				throw new ConflictException(
					"This certificate reference already exists for these parties and quarter. Open the existing record or void it before replacement."
				)
			throw error
		}
		return this.get({ id, direction: input.direction }, actorId)
	}
	private input(row: Row): CwtSaveInput {
		return calculation(() =>
			CwtSaveInputSchema.parse({
				id: row.id,
				direction: row.formData.direction,
				year: row.formData.year,
				quarter: row.formData.quarter,
				sourceIds: row.formData.sourceIds,
				sourceHash: row.formData.sourceHash,
				certificateReference: row.formData.certificateReference,
				formData: row.formData,
			})
		)
	}
	async status(input: V1Inputs["birForms"]["ewtStatus"], actorId: string) {
		const parsed = calculation(() => CwtStatusSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction, true),
			current = await this.row(parsed.id, actor.companyId, parsed.direction)
		const transitions: Record<string, string[]> = {
			draft: ["reviewed", "voided"],
			reviewed: ["finalized", "voided"],
			finalized: ["submitted", "voided"],
			submitted: ["voided"],
			voided: [],
		}
		check(
			transitions[current.status]?.includes(input.status),
			`Cannot change a certificate from ${current.status} to ${input.status}.`
		)
		if (input.status !== "voided") await this.validate(this.input(current), actor.companyId, true)
		await this.db.transaction(async tx => {
			const [updated] = await tx
				.update(birFormRecords)
				.set({ status: input.status, updatedAt: new Date(), updatedById: actorId })
				.where(
					and(
						eq(birFormRecords.id, current.id),
						eq(birFormRecords.companyId, actor.companyId),
						eq(birFormRecords.status, current.status),
						eq(birFormRecords.updatedAt, current.updatedAt)
					)
				)
				.returning({ id: birFormRecords.id })
			if (!updated)
				throw new ConflictException("This certificate changed. Reload it before continuing.")
			await this.audit(
				actor,
				current.id,
				"update",
				{
					direction: input.direction,
					status: input.status,
				},
				tx
			)
		})
		return this.get({ id: current.id, direction: input.direction }, actorId)
	}
	async output(input: V1Inputs["birForms"]["ewtGet"], actorId: string) {
		const parsed = calculation(() => CwtIdSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction),
			current = await this.row(parsed.id, actor.companyId, parsed.direction)
		check(
			current.status !== "voided",
			"A voided certificate cannot be issued/downloaded as an active certificate."
		)
		await this.validate(this.input(current), actor.companyId, true)
		await this.audit(actor, current.id, "update", {
			direction: input.direction,
			output: "pdf",
			status: current.status,
			unsigned: true,
		})
		return this.map(current)
	}
	private async audit(
		actor: Awaited<ReturnType<typeof requireCompanyActor>>,
		id: number,
		action: "create" | "update",
		values: Record<string, unknown>,
		db: Pick<typeof this.db, "insert"> = this.db
	) {
		await db.insert(auditLogs).values({
			companyId: actor.companyId,
			branchId: null,
			userId: actor.id,
			userName: actor.name,
			action,
			module: "bir_forms",
			entityName: "bir_form_record",
			entityId: String(id),
			activity: `Form 2307 ${action}`,
			newValues: values,
		})
	}
	private map(row: Row) {
		return {
			...row,
			periodStart: row.periodStart ? philippineDateOnly(row.periodStart) : null,
			periodEnd: row.periodEnd ? philippineDateOnly(row.periodEnd) : null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
			filedAt: row.filedAt?.toISOString() ?? null,
		}
	}
}
