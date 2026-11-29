import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"
import { and, desc, eq, inArray, sql } from "drizzle-orm"

import {
	aggregateCwtBookAllocations,
	assertCwtReady,
	CwtBookAllocationSchema,
	cwtCents,
	CwtFormDataSchema,
	CwtIdSchema,
	CwtListSchema,
	cwtMoney,
	CwtOutputSchema,
	cwtPeriod,
	CwtPeriodSchema,
	CwtPrefillInputSchema,
	CwtSaveInputSchema,
	CwtStatusSchema,
	cwtTotals,
	type CwtAutofill,
	type CwtBookAllocation,
	type CwtBookLine,
	type CwtDirection,
	type CwtSaveInput,
	type CwtSource,
} from "@repo/contracts/bir-2307"
import { withholdingForAtc } from "@repo/contracts/withholding-amount"
import { createDBClient } from "@repo/db/client"
import { auditLogs, birFormRecords, companies, gamPageCollections } from "@repo/db/schema"

import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import type { V1Inputs } from "@/config/contract-types"

import {
	automaticCwtAllocations,
	knownCwtSourceRows,
	type CwtSourceTaxMapping,
} from "./creditable-withholding.autofill"

type Row = typeof birFormRecords.$inferSelect
type PeriodInput = V1Inputs["birForms"]["ewtSources"]
type ReadDb = Pick<ReturnType<typeof createDBClient>, "execute" | "select">
const sourceHash = (
	sources: CwtSource[],
	allocations: CwtBookAllocation[] = [],
	snapshots: CwtBookLine[] = []
) =>
	createHash("sha256")
		.update(
			JSON.stringify(
				allocations.length
					? { version: 1, sources, allocations, snapshots }
					: sources.map(({ recordedGrossAmount, ...source }) => ({
							...source,
							incomeAmount: recordedGrossAmount ?? source.incomeAmount,
						}))
			)
		)
		.digest("hex")
const resultRows = <T>(result: unknown): T[] =>
	(Array.isArray(result) ? result : ((result as { rows?: T[] })?.rows ?? [])) as T[]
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
		"Select posted invoices reconciled to the Sales Book and its journal. For books autofill, review the actual tax-credit posting, ATC and income-base allocation. An invoice or posting does not prove receipt of the customer's Form 2307; record receipt separately.",
	purchases:
		"Select posted invoices reconciled to the Purchases Book and its journal. Books autofill uses actual reviewed creditable withholding postings and allocated income bases. Ordinary invoice VAT and final income withholding are not substitutes for actual creditable withholding; review income and business-tax sections separately.",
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
	private async company(companyId: string, db: ReadDb = this.db) {
		const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1)
		if (!company) throw new NotFoundException("Company workspace not found.")
		return company
	}
	private period(input: Pick<PeriodInput, "year" | "quarter">) {
		return calculation(() => cwtPeriod(input.year, input.quarter))
	}
	/** Posted books are supporting facts, not proof of a received/issued creditable certificate. */
	private async loadSources(
		companyId: string,
		input: PeriodInput,
		db: ReadDb = this.db
	): Promise<CwtSource[]> {
		const period = this.period(input)
		const result =
			input.direction === "sales"
				? await db.execute(sql`
				SELECT i.id, COALESCE(NULLIF(i.invoice_no,''), i.receipt_no) AS reference,
				 to_char(i.transaction_date + interval '8 hours', 'YYYY-MM-DD') AS date, i.customer_id AS "partyId",
				 COALESCE(NULLIF(i.source_customer_name,''), NULLIF(b.party_name,''), c.name,'') AS "partyName",
				 COALESCE(NULLIF(i.source_customer_tin,''), NULLIF(b.party_tin,''), c.tin,'') AS "partyTin",
				 COALESCE(NULLIF(i.source_customer_address,''), NULLIF(b.party_address,''), c.address,'') AS "partyAddress",
				 detail.base::numeric(16,2)::text AS "incomeAmount", i.net_amount::text AS "recordedGrossAmount", i.withholding_tax::text AS "withholdingAmount"
				FROM sales_invoice i
				JOIN gl_journal_entries j ON j.id=i.canonical_journal_entry_id AND j.company_id=${companyId} AND j.status='Posted'
				 AND j.source_module='sales-invoice' AND j.source_document_type='sales_invoice' AND j.source_document_id=i.id::text
				 AND j.branch_id IS NOT DISTINCT FROM i.branch_id AND j.currency_code='PHP'
				 AND (j.customer_id IS NULL OR j.customer_id=i.customer_id)
				LEFT JOIN looseleaf_source_documents b ON b.company_id=i.company_id AND b.canonical_journal_entry_id=j.id
				 AND b.branch_id IS NOT DISTINCT FROM i.branch_id AND b.journal_kind='sales_book' AND b.source_module='sales-invoice'
				 AND b.source_record_id=i.id::text AND b.posting_status='posted' AND b.reversal_of_id IS NULL
				 AND b.document_date=i.transaction_date AND b.gross_amount=i.net_amount
				CROSS JOIN LATERAL (SELECT coalesce(sum(l.net_amount-CASE WHEN l.vat_inclusive THEN l.output_vat_amount ELSE 0 END),0) AS base,
				 coalesce(sum(l.net_amount+CASE WHEN l.vat_inclusive THEN 0 ELSE l.output_vat_amount END),0) AS gross
				 FROM sales_invoice_line l WHERE l.sales_invoice_id=i.id) detail
				CROSS JOIN LATERAL (SELECT coalesce(sum(l.debit_amount),0) AS debit, coalesce(sum(l.credit_amount),0) AS credit
				 FROM gl_journal_entry_lines l WHERE l.entry_id=j.id) posted
				LEFT JOIN customers c ON c.id=i.customer_id AND c.company_id=${companyId}
				WHERE i.company_id=${companyId} AND i.status IN ('posted','paid','partially_paid') AND i.posted_at IS NOT NULL
				 AND (i.customer_id IS NULL OR c.id IS NOT NULL)
				 AND (i.record_origin<>'historical' OR (i.historical_facts_confirmed=true AND i.historical_receivable_confirmed=true AND i.evidence_type='original_invoice'))
				 AND detail.gross=i.net_amount AND detail.base>0 AND posted.debit=posted.credit AND posted.debit=i.net_amount AND posted.debit>0
				 AND i.transaction_date>=(${period.start}::date::timestamp-interval '8 hours') AND i.transaction_date<((${period.end}::date+1)::timestamp-interval '8 hours')
				 AND j.reversed_entry_id IS NULL AND NOT EXISTS (SELECT 1 FROM gl_journal_entries r WHERE r.company_id=${companyId} AND r.reversed_entry_id=j.id AND r.status='Posted')
				ORDER BY i.transaction_date,i.id`)
				: await db.execute(sql`
				SELECT i.id, i.invoice_no AS reference, to_char(i.invoice_date + interval '8 hours','YYYY-MM-DD') AS date,
				 i.supplier_id AS "partyId", COALESCE(NULLIF(b.party_name,''),s.name,'') AS "partyName", COALESCE(NULLIF(b.party_tin,''),s.tin,'') AS "partyTin", COALESCE(NULLIF(b.party_address,''),s.address,'') AS "partyAddress",
				 (CASE WHEN i.gross_amount + i.tax_amount = i.total_amount THEN i.gross_amount WHEN i.tax_amount > 0 THEN round(i.total_amount / 1.12, 2) ELSE i.total_amount END)::text AS "incomeAmount", NULL::text AS "withholdingAmount", i.atc AS atc
				FROM purchase_invoice i
				JOIN gl_journal_entries j ON j.id=i.journal_entry_id AND j.company_id=${companyId} AND j.status='Posted'
				 AND j.source_module='accounts-payable' AND j.source_document_type='ap_supplier_invoice' AND j.source_document_id=i.id::text
				 AND j.branch_id IS NOT DISTINCT FROM i.branch_id AND j.currency_code='PHP'
				 AND (j.supplier_id IS NULL OR j.supplier_id=i.supplier_id)
				LEFT JOIN looseleaf_source_documents b ON b.company_id=i.company_id AND b.canonical_journal_entry_id=j.id
				 AND b.branch_id IS NOT DISTINCT FROM i.branch_id AND b.journal_kind='purchases_book' AND b.source_module='accounts-payable'
				 AND b.source_record_id=i.id::text AND b.posting_status='posted' AND b.reversal_of_id IS NULL
				 AND b.document_date=i.invoice_date AND b.gross_amount=i.total_amount
				CROSS JOIN LATERAL (SELECT coalesce(sum(l.debit_amount),0) AS debit, coalesce(sum(l.credit_amount),0) AS credit
				 FROM gl_journal_entry_lines l WHERE l.entry_id=j.id) posted
				JOIN suppliers s ON s.id=i.supplier_id AND s.company_id=${companyId}
				WHERE i.company_id=${companyId} AND i.posting_status='posted' AND i.approval_status='approved'
				 AND (i.historical_record=false OR (i.historical_facts_confirmed=true AND i.historical_payable_confirmed=true AND i.attachment_key IS NOT NULL))
				 AND i.gross_amount>0 AND i.gross_amount+i.tax_amount=i.total_amount
				 AND posted.debit=posted.credit AND posted.debit=i.total_amount AND posted.debit>0
				 AND i.reversal_journal_entry_id IS NULL AND i.invoice_date>=(${period.start}::date::timestamp-interval '8 hours') AND i.invoice_date<((${period.end}::date+1)::timestamp-interval '8 hours')
				 AND j.reversed_entry_id IS NULL AND NOT EXISTS (SELECT 1 FROM gl_journal_entries r WHERE r.company_id=${companyId} AND r.reversed_entry_id=j.id AND r.status='Posted')
				ORDER BY i.invoice_date,i.id`)
		const rows = resultRows<CwtSource & { atc?: string | null }>(result)
		if (input.direction !== "purchases") return rows
		let missingAtc = 0
		const sources = rows.map(row => {
			const { atc, ...source } = row
			const withholding = withholdingForAtc(source.incomeAmount, atc)
			if (!withholding.hasCode && !source.withholdingAmount) missingAtc += 1
			return {
				...source,
				withholdingAmount: withholding.hasCode
					? withholding.withholding
					: (source.withholdingAmount ?? null),
			}
		})
		if (missingAtc) console.warn(`[2307-purchases] ${missingAtc} posted bills have no ATC`)
		// The certificate stays in the bill's invoice-date quarter. The withholding
		// journal itself is dated on the payment. A saved amount replaces the ATC estimate.
		if (typeof db.select !== "function" || !sources.length) return sources
		const keys = sources.map(source => `${companyId}:invoice:${source.id}`)
		const saved = await db
			.select({
				collectionKey: gamPageCollections.collectionKey,
				payload: gamPageCollections.payload,
			})
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, "ap-withholding"),
					inArray(gamPageCollections.collectionKey, keys)
				)
			)
		const totals = new Map(
			saved.flatMap(row => {
				const total =
					row.payload && typeof row.payload === "object" && "total" in row.payload
						? String((row.payload as { total?: unknown }).total ?? "")
						: ""
				return total ? [[row.collectionKey, total] as const] : []
			})
		)
		return sources.map(source => {
			const total = totals.get(`${companyId}:invoice:${source.id}`)
			return total ? { ...source, withholdingAmount: total } : source
		})
	}
	async sources(input: PeriodInput, actorId: string) {
		input = calculation(() => CwtPeriodSchema.parse(input))
		const actor = await this.actor(actorId, input.direction)
		return {
			sources: await this.loadSources(actor.companyId, input),
			warnings: [warnings[input.direction]],
		}
	}
	private async sourceTaxMappings(
		companyId: string,
		input: PeriodInput,
		sources: CwtSource[],
		db: ReadDb = this.db
	) {
		if (!sources.length) return [] as CwtSourceTaxMapping[]
		if (input.direction === "sales")
			return resultRows<CwtSourceTaxMapping>(
				await db.execute(sql`
		 SELECT i.id AS "sourceId", t.code AS atc,
		 (l.net_amount-CASE WHEN l.vat_inclusive THEN l.output_vat_amount ELSE 0 END)::numeric(16,2)::text AS "taxBase", l.description AS "incomePayment"
		 FROM sales_invoice i JOIN sales_invoice_line l ON l.sales_invoice_id=i.id
		 LEFT JOIN tax_types t ON t.id=l.filing_tax_type_id
		 WHERE i.company_id=${companyId} AND i.id IN (${sql.join(
				sources.map(source => sql`${source.id}`),
				sql`,`
			)})
		 ORDER BY i.id,l.line_no,l.id
		`)
			)
		return resultRows<CwtSourceTaxMapping>(
			await db.execute(sql`
		 SELECT i.id AS "sourceId", coalesce(nullif(trim(l.atc),''),nullif(trim(i.atc),''),t.code) AS atc,
		 (l.line_total-l.tax_amount)::numeric(16,2)::text AS "taxBase", l.description AS "incomePayment"
		 FROM purchase_invoice i JOIN purchase_invoice_line l ON l.supplier_invoice_id=i.id
		 LEFT JOIN tax_types t ON t.id=l.filing_tax_type_id
		 WHERE i.company_id=${companyId} AND i.id IN (${sql.join(
				sources.map(source => sql`${source.id}`),
				sql`,`
			)})
		 ORDER BY i.id,l.line_no,l.id
		`)
		)
	}
	/** Discover counterparties and actual posted tax facts without creating or approving certificates. */
	async autofill(input: PeriodInput, actorId: string): Promise<CwtAutofill> {
		const parsed = calculation(() => CwtPeriodSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction)
		const [company, available, lines, existing] = await Promise.all([
			this.company(actor.companyId),
			this.loadSources(actor.companyId, parsed),
			this.loadBookLines(actor.companyId, parsed),
			this.db
				.select()
				.from(birFormRecords)
				.where(
					and(
						eq(birFormRecords.companyId, actor.companyId),
						eq(birFormRecords.formType, "2307"),
						eq(birFormRecords.filingYear, parsed.year),
						sql`${birFormRecords.status}<>'voided'`,
						sql`${birFormRecords.formData}->>'direction'=${parsed.direction}`,
						sql`${birFormRecords.formData}->>'cwtVersion'='1'`,
						sql`${birFormRecords.formData}->>'quarter'=${String(parsed.quarter)}`
					)
				),
		])
		const mappings = await this.sourceTaxMappings(actor.companyId, parsed, available)
		const claimed = new Map<number, Set<number>>()
		for (const certificate of existing) {
			const ids = Array.isArray(certificate.formData.sourceIds)
				? certificate.formData.sourceIds
				: []
			for (const id of ids)
				if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) {
					const owners = claimed.get(id) ?? new Set<number>()
					owners.add(certificate.id)
					claimed.set(id, owners)
				}
		}
		const parties = new Map<string, CwtSource[]>()
		for (const source of available) {
			const key = source.partyId
				? `id:${source.partyId}`
				: `tin:${digits(source.partyTin)}:${source.partyName.trim().toUpperCase()}`
			const sources = parties.get(key) ?? []
			if (!sources.some(existing => existing.id === source.id)) sources.push(source)
			parties.set(key, sources)
		}
		const groups: CwtAutofill["groups"] = []
		const period = this.period(parsed)
		for (const [partyKey, allSources] of [...parties].sort(([a], [b]) => a.localeCompare(b))) {
			allSources.sort((a, b) => a.id - b.id)
			const unclaimed = allSources.filter(source => !claimed.has(source.id))
			const existingCertificateIds = [
				...new Set(allSources.flatMap(source => [...(claimed.get(source.id) ?? [])])),
			].sort((a, b) => a - b)
			const otherParty = parsed.direction === "sales" ? "payorTin" : "payeeTin"
			const unlinkedCertificates = existing.filter(
				certificate =>
					(!Array.isArray(certificate.formData.sourceIds) ||
						!certificate.formData.sourceIds.length) &&
					typeof certificate.formData[otherParty] === "string" &&
					tinWithBranch(certificate.formData[otherParty] as string) &&
					allSources.some(
						source =>
							tinWithBranch(source.partyTin) ===
							tinWithBranch(certificate.formData[otherParty] as string)
					)
			)
			for (const certificate of unlinkedCertificates)
				if (!existingCertificateIds.includes(certificate.id))
					existingCertificateIds.push(certificate.id)
			existingCertificateIds.sort((a, b) => a - b)
			const chunks = unclaimed.length
				? Array.from({ length: Math.ceil(unclaimed.length / 100) }, (_, index) =>
						unclaimed.slice(index * 100, index * 100 + 100)
					)
				: [[]]
			for (const sources of chunks) {
				const first = sources[0] ?? allSources[0]!
				const missingFacts: string[] = []
				if (unlinkedCertificates.length)
					missingFacts.push(
						"Existing certificates for this taxpayer have no invoice allocations. Review those records before preparing another certificate, to avoid counting the same withholding twice."
					)
				const validTin = (value: string) =>
					Boolean(tinWithBranch(value)) && !/^0+$/.test(digits(value))
				if (
					!tinWithBranch(company.tin, company.branchCode) ||
					!validTin(company.tin) ||
					!company.legalName.trim() ||
					!company.businessAddress.trim()
				)
					missingFacts.push(
						"Complete this company's registered TIN, name and address in Company Profile."
					)
				if (
					allSources.some(
						source =>
							!validTin(source.partyTin) || !source.partyName.trim() || !source.partyAddress.trim()
					)
				)
					missingFacts.push(
						"Complete the counterparty's registered TIN, name and address on its supporting source/master records."
					)
				if (
					new Set(allSources.map(source => tinWithBranch(source.partyTin)).filter(Boolean)).size > 1
				)
					missingFacts.push(
						"This counterparty's source records contain conflicting taxpayer TINs. Correct the source records before grouping a certificate."
					)
				if (!sources.length)
					missingFacts.push(
						"These sources are already included in saved certificates. Open the existing records instead of creating duplicates."
					)
				const automatic = automaticCwtAllocations(sources, lines, mappings, parsed.direction)
				missingFacts.push(...automatic.missingFacts)
				if (automatic.allocations.length > 100)
					missingFacts.push(
						"This group exceeds 100 posted allocations. Review the source grouping before preparing certificates; no rows were dropped."
					)
				let books: Awaited<ReturnType<CreditableWithholdingService["bookEvidence"]>> = {
					allocations: [],
					snapshots: [],
					rows: undefined,
				}
				if (!missingFacts.length) {
					try {
						books = await this.bookEvidence(
							actor.companyId,
							{ ...parsed, bookAllocations: automatic.allocations },
							sources,
							this.db,
							lines
						)
					} catch (error) {
						if (!(error instanceof BadRequestException)) throw error
						missingFacts.push(error.message)
					}
				}
				const prefix = parsed.direction === "sales" ? "payor" : "payee"
				const knownRows = knownCwtSourceRows(sources, mappings, parsed.quarter)
				if (knownRows.incomeRows.length > 10 || knownRows.businessRows.length > 10)
					missingFacts.push(
						"The known ATCs exceed the form's ten rows per section. All source bases remain available in the source details; no partial certificate can be prepared automatically."
					)
				const previewRows =
					knownRows.incomeRows.length <= 10 && knownRows.businessRows.length <= 10
						? knownRows
						: { incomeRows: [], businessRows: [] }
				const formData = calculation(() =>
					CwtFormDataSchema.parse({
						periodFrom: period.start,
						periodTo: period.end,
						...this.companyFields(company, parsed.direction),
						[`${prefix}Tin`]: first.partyTin,
						[`${prefix}Name`]: first.partyName,
						[`${prefix}Address`]: first.partyAddress,
						...(books.rows ?? previewRows),
						ewtConfirmed: false,
					})
				)
				groups.push({
					key: createHash("sha256")
						.update(
							JSON.stringify([actor.companyId, parsed, partyKey, sources.map(source => source.id)])
						)
						.digest("hex"),
					partyName: first.partyName,
					partyTin: first.partyTin,
					recordedWithholdingAmount: sources.some(source => source.withholdingAmount !== null)
						? calculation(() =>
								cwtMoney(
									sources.reduce(
										(sum, source) => sum + cwtCents(source.withholdingAmount ?? "0.00"),
										0n
									)
								)
							)
						: null,
					ready: !missingFacts.length && books.allocations.length > 0,
					missingFacts,
					existingCertificateIds,
					prefill: {
						automatic: true,
						formData,
						sourceSnapshots: sources,
						bookAllocations: books.allocations,
						bookSnapshots: books.snapshots,
						sourceIds: sources.map(source => source.id),
						sourceHash: sourceHash(sources, books.allocations, books.snapshots),
						warnings: [
							parsed.direction === "sales"
								? "Source mappings were matched automatically; this is not human approval or proof of receipt of the customer's certificate. Review the recorded amounts and supporting certificate before completion."
								: "Source mappings were matched automatically; this is not human approval or issuance. Review actual creditable withholding and supporting documents before completion.",
						],
						periodStart: period.start,
						periodEnd: period.end,
					},
				})
			}
		}
		return {
			groups,
			warnings: [
				"Automatically grouped from posted source records. Missing withholding facts must be corrected at their source; no tax is inferred from VAT or estimated rates. Draft preparation does not confirm receipt, signatures, review or issuance.",
			],
		}
	}
	private async loadBookLines(
		companyId: string,
		input: PeriodInput,
		db: ReadDb = this.db
	): Promise<CwtBookLine[]> {
		const period = this.period(input)
		const links =
			input.direction === "sales"
				? sql`LEFT JOIN sales_payments p ON j.source_module='payments' AND j.source_document_type='sales_payment'
			 AND p.id::text=j.source_document_id AND p.canonical_journal_entry_id=j.id AND p.status='posted'
			 LEFT JOIN sales_invoice si ON si.company_id=j.company_id AND
		 si.branch_id IS NOT DISTINCT FROM j.branch_id AND
			 ((j.source_module='sales-invoice' AND j.source_document_type='sales_invoice' AND si.id::text=j.source_document_id)
			 OR (j.source_module='payments' AND si.id=p.sales_invoice_id))`
				: sql`LEFT JOIN ap_vouchers p ON j.source_module='accounts-payable' AND j.source_document_type='ap_voucher_payment'
			 AND p.id::text=j.source_document_id AND p.payment_journal_entry_id=j.id AND p.status='paid'
			 LEFT JOIN purchase_invoice si ON si.company_id=j.company_id AND
		 si.branch_id IS NOT DISTINCT FROM j.branch_id AND
			 ((j.source_module='accounts-payable' AND j.source_document_type='ap_supplier_invoice' AND si.id::text=j.source_document_id)
			 OR (j.source_module='accounts-payable' AND j.source_document_type='ap_voucher_payment' AND si.id=p.supplier_invoice_id))`
		const party =
			input.direction === "sales"
				? sql`coalesce(j.customer_id,si.customer_id)`
				: sql`coalesce(j.supplier_id,si.supplier_id)`
		const side =
			input.direction === "sales"
				? // Every posted asset debit is returned, including 1150 Creditable Withholding Tax.
					// Cash and receivable debits stay in the book and are classified out later.
					sql`a.account_type='asset' AND l.debit_amount>0 AND l.credit_amount=0`
				: sql`a.account_type='liability' AND l.credit_amount>0 AND l.debit_amount=0`
		return resultRows<CwtBookLine>(
			await db.execute(sql`
		 SELECT l.id,j.id AS "entryId",to_char(j.entry_date+interval '8 hours','YYYY-MM-DD') AS date,
		 j.reference_no AS reference,f.id AS "accountId",f.account_code AS "accountCode",a.account_name AS "accountName",
		 l.debit_amount::text AS "debitAmount",l.credit_amount::text AS "creditAmount",
		 ${input.direction === "sales" ? party : sql`j.customer_id`} AS "customerId",
		 ${input.direction === "purchases" ? party : sql`j.supplier_id`} AS "supplierId",
		 coalesce(b.party_tin,'') AS "partyTin",coalesce(b.party_name,'') AS "partyName",si.id AS "sourceId"
		 FROM gl_journal_entry_lines l JOIN gl_journal_entries j ON j.id=l.entry_id
		 JOIN finance_chart_accounts f ON f.id=l.account_id AND f.is_active=true
		 JOIN chart_of_accounts a ON a.company_id=j.company_id AND a.account_code=f.account_code AND a.is_active=true AND a.is_posting_account=true
		 LEFT JOIN looseleaf_source_documents b ON b.company_id=j.company_id AND b.canonical_journal_entry_id=j.id
		 AND b.branch_id IS NOT DISTINCT FROM j.branch_id AND b.posting_status='posted' AND b.reversal_of_id IS NULL
		 ${links}
		 CROSS JOIN LATERAL (SELECT coalesce(sum(x.debit_amount),0) AS debit,coalesce(sum(x.credit_amount),0) AS credit
		 FROM gl_journal_entry_lines x WHERE x.entry_id=j.id) posted
		 WHERE j.company_id=${companyId} AND j.status='Posted' AND j.currency_code='PHP' AND ${side}
		 AND coalesce(j.source_module,'')<>'final-withholding'
		 AND j.entry_date>=(${period.start}::date::timestamp-interval '8 hours') AND j.entry_date<((${period.end}::date+1)::timestamp-interval '8 hours')
		 AND posted.debit=posted.credit AND posted.debit>0 AND j.reversed_entry_id IS NULL
		 AND NOT EXISTS(SELECT 1 FROM gl_journal_entries r WHERE r.company_id=j.company_id AND r.reversed_entry_id=j.id AND r.status='Posted')
		 AND NOT EXISTS(SELECT 1 FROM final_withholding_events fwt WHERE fwt.journal_line_id=l.id)
		 AND (${input.direction === "sales" ? sql`coalesce(j.source_module,'') NOT IN ('sales-invoice','payments') OR si.id IS NOT NULL` : sql`coalesce(j.source_module,'')<>'accounts-payable' OR si.id IS NOT NULL`})
		 AND (${input.direction === "sales" ? sql`j.customer_id IS NULL OR si.customer_id IS NULL OR j.customer_id=si.customer_id` : sql`j.supplier_id IS NULL OR si.supplier_id IS NULL OR j.supplier_id=si.supplier_id`})
		 ORDER BY j.entry_date,j.id,l.id
		`)
		)
	}
	async bookLines(input: PeriodInput, actorId: string) {
		const parsed = calculation(() => CwtPeriodSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction)
		return { lines: await this.loadBookLines(actor.companyId, parsed) }
	}
	private async bookEvidence(
		companyId: string,
		input: PeriodInput & { bookAllocations: CwtBookAllocation[] },
		sources: CwtSource[],
		db: ReadDb = this.db,
		availableLines?: CwtBookLine[]
	) {
		const allocations = [...input.bookAllocations].sort((a, b) => a.journalLineId - b.journalLineId)
		if (!allocations.length) return { allocations, snapshots: [] as CwtBookLine[], rows: undefined }
		check(
			allocations.every(allocation => sources.some(source => source.id === allocation.sourceId)),
			"A selected invoice is unavailable in this company/quarter. Reload the sources."
		)
		check(
			sources.length > 0 &&
				sources.every(source => allocations.some(a => a.sourceId === source.id)),
			"Classify at least one actual posted withholding line for every selected invoice, or prepare a reviewed manual certificate. Unclassified invoices cannot be treated as zero withholding."
		)
		check(
			new Set(allocations.map(a => a.journalLineId)).size === allocations.length,
			"Select each posted withholding line only once."
		)
		const available = availableLines ?? (await this.loadBookLines(companyId, input, db))
		const snapshots: CwtBookLine[] = []
		const allocatedBases = new Map<string, bigint>()
		for (const allocation of allocations) {
			const source = sources.find(s => s.id === allocation.sourceId)
			const line = available.find(l => l.id === allocation.journalLineId)
			check(
				source && line,
				"A selected invoice or posted withholding line is unavailable in this company/quarter. Reload the books."
			)
			check(
				line.sourceId === null || line.sourceId === source.id,
				"The posted line belongs to a different source invoice."
			)
			const partyId = input.direction === "sales" ? line.customerId : line.supplierId
			check(
				!partyId || partyId === source.partyId,
				"The posted withholding line's counterparty does not match the selected invoice."
			)
			check(
				!line.partyTin.trim() ||
					(tinWithBranch(line.partyTin) &&
						tinWithBranch(source.partyTin) &&
						tinWithBranch(line.partyTin) === tinWithBranch(source.partyTin)),
				"The posted book taxpayer TIN does not match the selected source."
			)
			check(
				partyId ||
					line.partyTin.trim() ||
					!line.partyName.trim() ||
					line.partyName.trim().toUpperCase() === source.partyName.trim().toUpperCase(),
				"The posted book counterparty name does not match the selected source."
			)
			check(
				allocation.recognitionDate.slice(0, 7) <= source.date.slice(0, 7),
				"The withholding line is recorded after the invoice month. Review and correct the withholding recognition books before automatic Form 2307 preparation; use reviewed manual support for unsupported timing."
			)
			const base = calculation(() => cwtCents(allocation.taxBase))
			const baseKey = `${source.id}:${allocation.section}`
			allocatedBases.set(baseKey, (allocatedBases.get(baseKey) ?? 0n) + base)
			check(
				allocatedBases.get(baseKey)! <= calculation(() => cwtCents(source.incomeAmount)),
				"Allocated income bases exceed the selected invoice's recorded pre-VAT income. Review the source allocations."
			)
			snapshots.push(line)
		}
		const rows = calculation(() => aggregateCwtBookAllocations(allocations, snapshots, input))
		return { allocations, snapshots, rows }
	}
	private async lockBookResources(
		db: ReadDb,
		companyId: string,
		direction: CwtDirection,
		allocations: CwtBookAllocation[]
	) {
		const keys = new Set(
			allocations.flatMap(a => [
				`2307:${companyId}:line:${a.journalLineId}`,
				`2307:${companyId}:${direction}:invoice:${a.sourceId}`,
			])
		)
		for (const key of [...keys].sort())
			await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`)
	}
	private async assertBookClaims(
		db: ReadDb,
		companyId: string,
		input: CwtSaveInput,
		sources: CwtSource[]
	) {
		if (!input.bookAllocations.length) return
		const lineIds = input.bookAllocations.map(a => a.journalLineId)
		const sourceIds = [...new Set(input.bookAllocations.map(a => a.sourceId))]
		const claims = resultRows<{ id: number; direction: string; allocation: unknown }>(
			await db.execute(sql`
		 SELECT f.id,f.form_data->>'direction' AS direction,allocation
		 FROM bir_form_records f CROSS JOIN LATERAL jsonb_array_elements(
		 CASE WHEN jsonb_typeof(f.form_data->'bookAllocations')='array' THEN f.form_data->'bookAllocations' ELSE '[]'::jsonb END) allocation
		 WHERE f.company_id=${companyId} AND f.form_type='2307' AND f.status<>'voided' AND f.id<>${input.id ?? 0}
		 AND (allocation->>'journalLineId' IN (${sql.join(
				lineIds.map(id => sql`${String(id)}`),
				sql`,`
			)})
		 OR (f.form_data->>'direction'=${input.direction} AND allocation->>'sourceId' IN (${sql.join(
				sourceIds.map(id => sql`${String(id)}`),
				sql`,`
			)})))
		`)
		)
		const bases = new Map<string, { sourceId: number; base: bigint }>()
		const addBase = (allocation: CwtBookAllocation) => {
			const key = `${allocation.sourceId}:${allocation.section}`
			bases.set(key, {
				sourceId: allocation.sourceId,
				base: (bases.get(key)?.base ?? 0n) + cwtCents(allocation.taxBase),
			})
		}
		for (const claim of claims) {
			const allocation = calculation(() => CwtBookAllocationSchema.parse(claim.allocation))
			if (lineIds.includes(allocation.journalLineId))
				throw new ConflictException(
					"A selected posted withholding line is already allocated to another active Form 2307 certificate. Open that certificate or void it before replacement."
				)
			if (claim.direction === input.direction) addBase(allocation)
		}
		for (const allocation of input.bookAllocations) addBase(allocation)
		for (const { sourceId, base } of bases.values()) {
			const source = sources.find(s => s.id === sourceId)
			check(
				source && base <= cwtCents(source.incomeAmount),
				"This invoice's pre-VAT income is already allocated to active certificates. Review or void the existing allocation before reusing its income base."
			)
		}
	}
	private async selected(
		companyId: string,
		input: PeriodInput & { sourceIds: number[] },
		db: ReadDb = this.db
	) {
		check(
			new Set(input.sourceIds).size === input.sourceIds.length,
			"Select each source invoice only once."
		)
		if (!input.sourceIds.length) return []
		const available = await this.loadSources(companyId, input, db)
		const selected = input.sourceIds.map(id => available.find(source => source.id === id))
		check(
			selected.every(Boolean),
			"A selected invoice is outside this company/quarter, unposted, reversed or no longer eligible. Reload the sources."
		)
		const sources = (selected as CwtSource[]).sort((a, b) => a.id - b.id)
		const first = sources[0]!
		const knownTins = new Set(sources.map(source => tinWithBranch(source.partyTin)).filter(Boolean))
		check(
			knownTins.size <= 1,
			"Selected invoices contain conflicting taxpayer TINs. Choose sources for one verified customer/supplier taxpayer only."
		)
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
		const books = await this.bookEvidence(actor.companyId, parsed, sources)
		const prefix = input.direction === "sales" ? "payor" : "payee",
			first = sources[0]
		const formData = CwtFormDataSchema.parse({
			periodFrom: period.start,
			periodTo: period.end,
			...this.companyFields(company, input.direction),
			...(books.rows ?? {}),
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
			sourceSnapshots: sources,
			bookAllocations: books.allocations,
			bookSnapshots: books.snapshots,
			sourceIds: sources.map(source => source.id),
			sourceHash: sourceHash(sources, books.allocations, books.snapshots),
			warnings: [warnings[input.direction]],
			periodStart: period.start,
			periodEnd: period.end,
		}
	}
	private async row(
		id: number,
		companyId: string,
		direction: CwtDirection,
		db: ReadDb = this.db
	): Promise<Row> {
		const [row] = await db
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
	private async validate(
		input: CwtSaveInput,
		companyId: string,
		ready = false,
		db: ReadDb = this.db
	) {
		const company = await this.company(companyId, db),
			period = this.period(input),
			sources = await this.selected(companyId, input, db)
		const currentBookLines = input.automatic
			? await this.loadBookLines(companyId, input, db)
			: undefined
		const books = await this.bookEvidence(companyId, input, sources, db, currentBookLines)
		if (input.automatic) {
			const current = automaticCwtAllocations(
				sources,
				currentBookLines ?? books.snapshots,
				await this.sourceTaxMappings(companyId, input, sources, db),
				input.direction
			)
			check(
				sources.length && !current.missingFacts.length && current.allocations.length,
				"Automatic withholding facts changed or are incomplete. Reload the automatic period preview and correct the supporting sources."
			)
			const canonical = (allocations: CwtBookAllocation[]) =>
				JSON.stringify([...allocations].sort((a, b) => a.journalLineId - b.journalLineId))
			check(
				canonical(current.allocations) === canonical(books.allocations),
				"Recorded ATC, income base or withholding allocation changed. Reload the automatic period preview."
			)
		}
		const currentHash = sourceHash(sources, books.allocations, books.snapshots)
		if (sources.length)
			check(
				input.sourceHash === currentHash,
				"Posted source details changed. Reload them before saving/reviewing this certificate."
			)
		const data = calculation(() => CwtFormDataSchema.parse(input.formData))
		if (books.rows) {
			const financial = (rows: typeof data.incomeRows) =>
				rows.map(row => ({
					incomePayment: row.incomePayment,
					atc: row.atc,
					firstMonth: cwtCents(row.firstMonth).toString(),
					secondMonth: cwtCents(row.secondMonth).toString(),
					thirdMonth: cwtCents(row.thirdMonth).toString(),
					taxWithheld: cwtCents(row.taxWithheld).toString(),
				}))
			check(
				calculation(
					() =>
						JSON.stringify(financial(data.incomeRows)) ===
							JSON.stringify(financial(books.rows.incomeRows)) &&
						JSON.stringify(financial(data.businessRows)) ===
							JSON.stringify(financial(books.rows.businessRows))
				),
				"Book-generated financial rows no longer match the reviewed posted allocations. Reload the book allocation preview before saving/reviewing."
			)
		}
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
		check(
			sources.every(
				source =>
					!tinWithBranch(source.partyTin) ||
					tinWithBranch(data[`${otherPrefix}Tin`]) === tinWithBranch(source.partyTin)
			),
			"The counterparty TIN must match every identified source taxpayer."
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
		if (
			!ready &&
			(["Name", "Address", "ZipCode"] as const).some(
				field => data[`${prefix}${field}`] !== bound[`${prefix}${field}`]
			)
		)
			bound.ewtConfirmed = false
		if (!ready && tinWithBranch(data[`${prefix}Tin`]) !== tinWithBranch(bound[`${prefix}Tin`]))
			bound.ewtConfirmed = false
		if (ready) calculation(() => assertCwtReady(bound, input.certificateReference))
		return {
			...bound,
			...(input.automatic ? { automatic: true } : {}),
			cwtVersion: 1,
			direction: input.direction,
			year: input.year,
			quarter: input.quarter,
			certificateReference: input.certificateReference,
			sourceIds: sources.map(source => source.id),
			sourceHash: currentHash,
			sourceSnapshots: sources,
			bookAllocations: books.allocations,
			bookSnapshots: books.snapshots,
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
		if (current?.formData.automatic === true) parsed.automatic = true
		if (current) {
			this.assertRevision(current, parsed.expectedUpdatedAt)
			check(
				current.status === "draft",
				"Reviewed/completed/voided certificates are immutable. Void an incorrect certificate and prepare a replacement."
			)
			check(
				current.filingYear === input.year && current.formData.quarter === input.quarter,
				"A saved certificate's direction and quarter cannot change."
			)
		}
		let saved: Row
		try {
			saved = await this.db.transaction(async tx => {
				const priorAllocations = current ? this.input(current).bookAllocations : []
				await this.lockBookResources(tx, actor.companyId, parsed.direction, [
					...parsed.bookAllocations,
					...priorAllocations,
				])
				const formData = await this.validate(parsed, actor.companyId, false, tx)
				await this.assertBookClaims(tx, actor.companyId, parsed, formData.sourceSnapshots)
				const now = new Date(Math.max(Date.now(), current ? current.updatedAt.getTime() + 1 : 0))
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
				let savedRow: Row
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
						.returning()
					if (!updated)
						throw new ConflictException("This certificate changed. Reload it before editing.")
					savedRow = updated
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
						.returning()
					check(created, "Could not save the certificate.")
					savedRow = created
				}
				await this.audit(
					actor,
					savedRow.id,
					current ? "update" : "create",
					{
						direction: parsed.direction,
						sourceIds: parsed.sourceIds,
						status: "draft",
					},
					tx
				)
				return savedRow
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
		return this.map(saved)
	}
	private input(row: Row): CwtSaveInput {
		return calculation(() =>
			CwtSaveInputSchema.parse({
				id: row.id,
				expectedUpdatedAt: row.updatedAt.toISOString(),
				direction: row.formData.direction,
				year: row.formData.year,
				quarter: row.formData.quarter,
				sourceIds: row.formData.sourceIds,
				bookAllocations: row.formData.bookAllocations,
				automatic: row.formData.automatic,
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
		this.assertRevision(current, parsed.expectedUpdatedAt)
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
		const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1))
		const saved = await this.db.transaction(async tx => {
			const currentInput = this.input(current)
			await this.lockBookResources(
				tx,
				actor.companyId,
				currentInput.direction,
				currentInput.bookAllocations
			)
			if (input.status !== "voided") {
				const data = await this.validate(currentInput, actor.companyId, true, tx)
				await this.assertBookClaims(tx, actor.companyId, currentInput, data.sourceSnapshots)
			}
			const [updated] = await tx
				.update(birFormRecords)
				.set({ status: input.status, updatedAt, updatedById: actorId })
				.where(
					and(
						eq(birFormRecords.id, current.id),
						eq(birFormRecords.companyId, actor.companyId),
						eq(birFormRecords.status, current.status),
						eq(birFormRecords.updatedAt, current.updatedAt)
					)
				)
				.returning()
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
			return updated
		})
		return this.map(saved)
	}
	async output(
		input: V1Inputs["birForms"]["ewtOutput"],
		actorId: string,
		format: "pdf" | "json" = "pdf"
	) {
		const parsed = calculation(() => CwtOutputSchema.parse(input))
		const actor = await this.actor(actorId, parsed.direction)
		return this.db.transaction(async tx => {
			let current = await this.row(parsed.id, actor.companyId, parsed.direction, tx)
			this.assertRevision(current, parsed.expectedUpdatedAt)
			const currentInput = this.input(current)
			await this.lockBookResources(
				tx,
				actor.companyId,
				currentInput.direction,
				currentInput.bookAllocations
			)
			if (currentInput.bookAllocations.length) {
				current = await this.row(parsed.id, actor.companyId, parsed.direction, tx)
				this.assertRevision(current, parsed.expectedUpdatedAt)
			}
			check(
				current.status !== "voided",
				"A voided certificate cannot be issued/downloaded as an active certificate."
			)
			const data = await this.validate(currentInput, actor.companyId, true, tx)
			await this.assertBookClaims(tx, actor.companyId, currentInput, data.sourceSnapshots)
			await this.audit(
				actor,
				current.id,
				"update",
				{ direction: input.direction, output: format, status: current.status, unsigned: true },
				tx
			)
			return this.map(current)
		})
	}
	private assertRevision(row: Row, expectedUpdatedAt: string | undefined) {
		if (expectedUpdatedAt !== row.updatedAt.toISOString())
			throw new ConflictException(
				"This certificate changed after you opened it. Reload the latest version before saving, reviewing or downloading."
			)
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
