import { PgDialect } from "drizzle-orm/pg-core"

import {
	assertCwtReady,
	CwtFormDataSchema,
	CwtIdSchema,
	CwtOutputSchema,
	cwtPeriod,
	CwtSaveInputSchema,
	CwtStatusSchema,
	cwtTotals,
	type CwtBookAllocation,
	type CwtBookLine,
	type CwtSource,
} from "@repo/contracts/bir-2307"
import { createDBClient } from "@repo/db/client"
import { auditLogs, birFormRecords, companies } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import type { CwtSourceTaxMapping } from "./creditable-withholding.autofill"
import { CreditableWithholdingService } from "./creditable-withholding.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: (actor: { isAdmin: boolean; role: string }) =>
		actor.isAdmin || actor.role === "accountant",
}))
const company = {
	id: "company-a",
	legalName: "Sample Company",
	tin: "123-456-789",
	branchCode: "00000",
	businessAddress: "Sample City",
	zipCode: "1000",
	registeredTaxTypes: [],
}
const source: CwtSource = {
	id: 12,
	reference: "INV-0012",
	date: "2026-10-01",
	partyId: 8,
	partyName: "Sample Counterparty",
	partyTin: "987-654-321",
	partyAddress: "Other City",
	incomeAmount: "1000.00",
	withholdingAmount: "20.00",
}
const actor = {
	id: "actor-a",
	companyId: company.id,
	name: "Accountant",
	isAdmin: false,
	role: "accountant",
	branchId: null,
}
const expectedUpdatedAt = "2026-11-09T00:00:00.000Z"
const period = { direction: "sales" as const, year: 2026, quarter: 4 }
function readyData() {
	return CwtFormDataSchema.parse({
		periodFrom: "2026-10-01",
		periodTo: "2026-12-31",
		payeeTin: company.tin,
		payeeName: company.legalName,
		payeeAddress: company.businessAddress,
		payeeZipCode: company.zipCode,
		payorTin: source.partyTin,
		payorName: source.partyName,
		payorAddress: source.partyAddress,
		incomeRows: [
			{
				incomePayment: "Reviewed professional income",
				atc: "WI010",
				firstMonth: "1000.00",
				secondMonth: "0.00",
				thirdMonth: "0.00",
				taxWithheld: "20.00",
			},
		],
		ewtConfirmed: true,
		evidenceReference: "Actual reviewed certificate/support",
	})
}
function savedRow(extra: Record<string, unknown> = {}) {
	return {
		id: 1,
		companyId: company.id,
		branchId: null,
		reportRunId: null,
		formType: "2307",
		formVersion: "January 2018 (ENCS) v3",
		formNumber: "2307-S-INTERNAL",
		filingYear: 2026,
		periodStart: new Date("2026-09-30T16:00:00Z"),
		periodEnd: new Date("2026-12-30T16:00:00Z"),
		taxpayerTin: company.tin,
		taxpayerName: company.legalName,
		status: "draft",
		formData: { ...readyData(), cwtVersion: 1, ...period, sourceIds: [], certificateReference: "" },
		templatePath: "/bir-forms/2307-Jan-2018-ENCS-v3.pdf",
		outputPath: null,
		createdById: actor.id,
		updatedById: actor.id,
		filedAt: null,
		createdAt: new Date("2026-11-09T00:00:00Z"),
		updatedAt: new Date("2026-11-09T00:00:00Z"),
		...extra,
	}
}
function fixture(
	options: {
		sources?: CwtSource[]
		bookLines?: CwtBookLine[]
		mappings?: CwtSourceTaxMapping[]
		claims?: Array<{ id: number; direction: string; allocation: CwtBookAllocation }>
		row?: ReturnType<typeof savedRow> | null
		actor?: object
		failUpdate?: boolean
		company?: object
		afterCommit?: (row: ReturnType<typeof savedRow>) => ReturnType<typeof savedRow>
	} = {}
) {
	let row = options.row === undefined ? savedRow() : options.row
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = [],
		writes: Array<{ table: unknown; value: any; query?: ReturnType<PgDialect["sqlToQuery"]> }> = []
	const compile = (query: unknown) => new PgDialect().sqlToQuery(query as never)
	const db = {
		select: () => ({
			from: (table: unknown) => {
				const rows: any[] =
					table === companies ? [{ ...company, ...options.company }] : row ? [row] : []
				const builder: any = {
					where: (query: unknown) => {
						queries.push(compile(query))
						return builder
					},
					limit: () => Promise.resolve(rows),
					orderBy: () => Promise.resolve(rows),
					then: (resolve: (value: any[]) => unknown) => Promise.resolve(rows).then(resolve),
				}
				return builder
			},
		}),
		execute: jest.fn(async (query: unknown) => {
			const compiled = compile(query)
			queries.push(compiled)
			if (compiled.sql.includes("pg_advisory_xact_lock")) return { rows: [] }
			if (compiled.sql.includes("FROM bir_form_records f CROSS JOIN LATERAL"))
				return { rows: options.claims ?? [] }
			if (compiled.sql.includes("FROM gl_journal_entry_lines l JOIN gl_journal_entries"))
				return { rows: options.bookLines ?? [] }
			if (compiled.sql.includes('AS "taxBase"')) return { rows: options.mappings ?? [] }
			return { rows: options.sources ?? [] }
		}),
		insert: (table: unknown) => ({
			values: (value: any) => {
				writes.push({ table, value })
				if (table === birFormRecords) row = { ...savedRow(), ...value }
				return { returning: async () => (row ? [row] : []) }
			},
		}),
		update: (table: unknown) => ({
			set: (value: any) => ({
				where: (query: unknown) => ({
					returning: async () => {
						writes.push({ table, value, query: compile(query) })
						if (options.failUpdate) return []
						row = { ...row!, ...value }
						return [row]
					},
				}),
			}),
		}),
		transaction: async (work: (tx: unknown) => Promise<unknown>): Promise<any> => {
			const result = await work(db)
			if (row && options.afterCommit) row = options.afterCommit(row)
			return result
		},
	}
	jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, ...options.actor } as never)
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
	jest.mocked(createDBClient).mockReturnValue(db as never)
	return { service: new CreditableWithholdingService(), db, queries, writes }
}
beforeEach(() => jest.clearAllMocks())

const allocation: CwtBookAllocation = {
	sourceId: 12,
	journalLineId: 41,
	section: "income",
	atc: "WC010",
	incomePayment: "Reviewed service income",
	taxBase: "1000.00",
	recognitionDate: "2026-10-01",
	confirmed: true,
}
function bookLine(direction: "sales" | "purchases", extra: Partial<CwtBookLine> = {}): CwtBookLine {
	return {
		id: 41,
		entryId: 50,
		date: "2026-10-01",
		reference: "BOOK-0050",
		accountId: 3,
		accountCode: direction === "sales" ? "CWT-CREDIT" : "EWT-PAYABLE",
		accountName: "Reviewed creditable withholding account",
		debitAmount: direction === "sales" ? "20.00" : "0.00",
		creditAmount: direction === "purchases" ? "20.00" : "0.00",
		customerId: direction === "sales" ? 8 : null,
		supplierId: direction === "purchases" ? 8 : null,
		partyTin: source.partyTin,
		partyName: source.partyName,
		sourceId: null,
		...extra,
	}
}
describe("Form 2307 automatic period discovery", () => {
	const mapping: CwtSourceTaxMapping = {
		sourceId: 12,
		atc: "WI010",
		taxBase: "1000.00",
		incomePayment: "Recorded professional income",
	}
	it.each(["sales", "purchases"] as const)(
		"discovers %s counterparties, sources and monthly rows without selections or writes",
		async direction => {
			const next = { ...source, id: 13, date: "2026-11-01" }
			const other = {
				...source,
				id: 14,
				partyId: 9,
				partyName: "Other taxpayer",
				partyTin: "111222333",
			}
			const { service, queries, writes } = fixture({
				row: null,
				sources: [other, next, source],
				bookLines: [
					bookLine(direction, { sourceId: 12 }),
					bookLine(direction, { id: 42, sourceId: 13, date: next.date }),
					bookLine(direction, {
						id: 43,
						sourceId: 14,
						partyTin: other.partyTin,
						customerId: direction === "sales" ? 9 : null,
						supplierId: direction === "purchases" ? 9 : null,
					}),
				],
				mappings: [mapping, { ...mapping, sourceId: 13 }, { ...mapping, sourceId: 14 }],
			})
			const result = await service.autofill({ ...period, direction }, actor.id)
			expect(result.groups).toHaveLength(2)
			const group = result.groups.find(group => group.partyName === source.partyName)!
			expect(group).toMatchObject({
				ready: true,
				missingFacts: [],
				existingCertificateIds: [],
				recordedWithholdingAmount: "40.00",
				prefill: {
					automatic: true,
					sourceIds: [12, 13],
					formData: {
						periodFrom: "2026-10-01",
						periodTo: "2026-12-31",
						ewtConfirmed: false,
						evidenceReference: "",
						incomeRows: [
							{
								atc: "WI010",
								firstMonth: "1000.00",
								secondMonth: "1000.00",
								thirdMonth: "0.00",
								taxWithheld: "40.00",
							},
						],
					},
				},
			})
			expect(group.prefill.bookAllocations.map(allocation => allocation.journalLineId)).toEqual([
				41, 42,
			])
			expect(group.prefill.sourceHash).toMatch(/^[a-f0-9]{64}$/)
			expect(writes).toEqual([])
			const taxQuery = queries.find(query => query.sql.includes('AS "taxBase"'))!
			expect(taxQuery.params).toEqual(expect.arrayContaining([company.id, 12, 13, 14]))
			expect(taxQuery.sql).toContain("LEFT JOIN tax_types t ON t.id=l.filing_tax_type_id")
			expect(taxQuery.sql).not.toMatch(/tax_rate|bir_payment_atc|t\.rate/)
			if (direction === "sales")
				expect(taxQuery.sql).toContain(
					"CASE WHEN l.vat_inclusive THEN l.output_vat_amount ELSE 0 END"
				)
		}
	)
	it("retains known identity, income and recorded header withholding when actual tax classification is missing", async () => {
		const { service, writes } = fixture({ row: null, sources: [source] })
		const group = (await service.autofill(period, actor.id)).groups[0]!
		expect(group).toMatchObject({
			ready: false,
			recordedWithholdingAmount: "20.00",
			prefill: {
				sourceIds: [12],
				bookAllocations: [],
				formData: {
					payeeName: company.legalName,
					payorName: source.partyName,
					payorTin: source.partyTin,
					incomeRows: [
						{
							firstMonth: "1000.00",
							secondMonth: "0.00",
							thirdMonth: "0.00",
							atc: "",
							taxWithheld: "",
						},
					],
					ewtConfirmed: false,
				},
			},
		})
		expect(group.missingFacts.join(" ")).toContain("ATC")
		expect(writes).toEqual([])
	})
	it("shows recorded sales withholding with a single persisted ATC while blocking unreconciled books", async () => {
		const { service } = fixture({ row: null, sources: [source], mappings: [mapping] })
		const group = (await service.autofill(period, actor.id)).groups[0]!
		expect(group.ready).toBe(false)
		expect(group.prefill.formData.incomeRows[0]).toMatchObject({
			atc: "WI010",
			firstMonth: "1000.00",
			taxWithheld: "20.00",
		})
		expect(group.missingFacts.join(" ")).toContain("actual posted")
		expect(group.prefill.bookAllocations).toEqual([])
	})
	it("leaves unrecorded purchase withholding blank even when an ATC is stored", async () => {
		const { service } = fixture({
			row: null,
			sources: [{ ...source, withholdingAmount: null }],
			mappings: [mapping],
		})
		const group = (await service.autofill({ ...period, direction: "purchases" }, actor.id))
			.groups[0]!
		expect(group.recordedWithholdingAmount).toBeNull()
		expect(group.ready).toBe(false)
		expect(group.prefill.formData.incomeRows[0]?.taxWithheld).toBe("")
	})
	it("reuses claimed sources and still offers new unclaimed invoices for the same party", async () => {
		const existing = savedRow({
			formData: { ...readyData(), cwtVersion: 1, ...period, sourceIds: [12] },
		})
		const { service } = fixture({
			row: existing,
			sources: [source, { ...source, id: 13 }],
			mappings: [{ ...mapping, sourceId: 13 }],
			bookLines: [bookLine("sales", { sourceId: 13 })],
		})
		const group = (await service.autofill(period, actor.id)).groups[0]!
		expect(group).toMatchObject({
			ready: true,
			existingCertificateIds: [1],
			prefill: { sourceIds: [13] },
		})
	})
	it("blocks duplicate preparation when an existing unallocated certificate covers this taxpayer", async () => {
		const { service, writes } = fixture({
			sources: [source],
			mappings: [mapping],
			bookLines: [bookLine("sales", { sourceId: 12 })],
		})
		const group = (await service.autofill(period, actor.id)).groups[0]!
		expect(group.ready).toBe(false)
		expect(group.existingCertificateIds).toEqual([1])
		expect(group.missingFacts.join(" ")).toContain("no invoice allocations")
		expect(writes).toEqual([])
	})
	it("saves automatic data only as an unconfirmed draft and rechecks changed source ATCs", async () => {
		const mappings = [{ ...mapping }]
		const { service, writes } = fixture({
			row: null,
			sources: [source],
			mappings,
			bookLines: [bookLine("sales", { sourceId: 12 })],
		})
		const group = (await service.autofill(period, actor.id)).groups[0]!
		const saved = await service.save(
			{
				...period,
				automatic: true,
				sourceIds: group.prefill.sourceIds,
				sourceHash: group.prefill.sourceHash,
				bookAllocations: group.prefill.bookAllocations,
				formData: group.prefill.formData,
				certificateReference: "",
			},
			actor.id
		)
		expect(saved.status).toBe("draft")
		expect(saved.formData).toMatchObject({
			automatic: true,
			ewtConfirmed: false,
			evidenceReference: "",
		})
		mappings[0]!.atc = "WC010"
		await expect(
			service.save(
				{
					...period,
					sourceIds: group.prefill.sourceIds,
					sourceHash: group.prefill.sourceHash,
					bookAllocations: group.prefill.bookAllocations,
					formData: group.prefill.formData,
					automatic: false,
					id: saved.id,
					expectedUpdatedAt: saved.updatedAt,
					certificateReference: "",
				},
				actor.id
			)
		).rejects.toThrow("Recorded ATC")
		expect(writes.filter(write => write.table === birFormRecords)).toHaveLength(1)
	})
	it("rejects an additional withholding posting that appeared after the automatic preview", async () => {
		const lines = [bookLine("sales", { sourceId: 12 })]
		const { service, writes } = fixture({
			row: null,
			sources: [source],
			mappings: [mapping],
			bookLines: lines,
		})
		const group = (await service.autofill(period, actor.id)).groups[0]!
		lines.push(bookLine("sales", { id: 42, sourceId: 12 }))
		await expect(
			service.save(
				{
					...period,
					automatic: true,
					sourceIds: group.prefill.sourceIds,
					sourceHash: group.prefill.sourceHash,
					bookAllocations: group.prefill.bookAllocations,
					formData: group.prefill.formData,
					certificateReference: "",
				},
				actor.id
			)
		).rejects.toThrow("Automatic withholding facts changed")
		expect(writes).toEqual([])
	})
})
describe("Form 2307 reviewed book autofill", () => {
	it.each(["sales", "purchases"] as const)(
		"allows independent income and business bases on the same %s invoice",
		async direction => {
			const { service } = fixture({
				sources: [source],
				bookLines: [
					bookLine(direction),
					bookLine(direction, {
						id: 42,
						...(direction === "sales" ? { debitAmount: "50.00" } : { creditAmount: "50.00" }),
					}),
				],
			})
			const input = {
				...period,
				direction,
				sourceIds: [12],
				bookAllocations: [
					allocation,
					{
						...allocation,
						journalLineId: 42,
						section: "business" as const,
						atc: "WV010",
						incomePayment: "Reviewed business-tax base",
					},
				],
			}
			const prepared = await service.prefill(input, actor.id)
			expect(prepared.formData.incomeRows[0]).toMatchObject({
				firstMonth: "1000.00",
				taxWithheld: "20.00",
			})
			expect(prepared.formData.businessRows[0]).toMatchObject({
				firstMonth: "1000.00",
				taxWithheld: "50.00",
			})
			await expect(
				service.save(
					{ ...input, sourceHash: prepared.sourceHash, formData: prepared.formData },
					actor.id
				)
			).resolves.toMatchObject({
				formData: { totals: { income: { income: "1000.00" }, business: { income: "1000.00" } } },
			})
		}
	)
	it("does not consume income headroom with another certificate's business-tax base", async () => {
		const { service } = fixture({
			sources: [source],
			bookLines: [bookLine("sales")],
			claims: [
				{
					id: 2,
					direction: "sales",
					allocation: { ...allocation, journalLineId: 99, section: "business" },
				},
			],
		})
		const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
		const prepared = await service.prefill(input, actor.id)
		await expect(
			service.save(
				{ ...input, sourceHash: prepared.sourceHash, formData: prepared.formData },
				actor.id
			)
		).resolves.toMatchObject({ formData: { bookAllocations: [allocation] } })
	})
	it("still rejects the same tax line claimed by another section or direction", async () => {
		const { service, writes } = fixture({
			sources: [source],
			bookLines: [bookLine("sales")],
			claims: [
				{ id: 2, direction: "purchases", allocation: { ...allocation, section: "business" } },
			],
		})
		const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
		const prepared = await service.prefill(input, actor.id)
		await expect(
			service.save(
				{ ...input, sourceHash: prepared.sourceHash, formData: prepared.formData },
				actor.id
			)
		).rejects.toMatchObject({ status: 409 })
		expect(writes).toEqual([])
		await expect(
			service.prefill(
				{ ...input, bookAllocations: [allocation, { ...allocation, section: "business" }] },
				actor.id
			)
		).rejects.toThrow("only once")
	})
	it.each(["sales", "purchases"] as const)(
		"generates and reopens %s exact posted amounts without a rate inference",
		async direction => {
			const { service, writes, queries } = fixture({
				sources: [source],
				bookLines: [bookLine(direction)],
			})
			const input = { ...period, direction, sourceIds: [12], bookAllocations: [allocation] }
			const prepared = await service.prefill(input, actor.id)
			expect(prepared.formData.incomeRows).toEqual([
				{
					incomePayment: allocation.incomePayment,
					atc: "WC010",
					firstMonth: "1000.00",
					secondMonth: "0.00",
					thirdMonth: "0.00",
					taxWithheld: "20.00",
				},
			])
			expect(prepared.bookAllocations).toEqual([allocation])
			expect(prepared.bookSnapshots).toEqual([bookLine(direction)])
			expect(prepared.formData.ewtConfirmed).toBe(false)
			expect(writes).toEqual([])
			const saved = await service.save(
				{
					...input,
					sourceHash: prepared.sourceHash,
					formData: {
						...prepared.formData,
						ewtConfirmed: true,
						evidenceReference: "Reviewed posted tax line and support",
					},
				},
				actor.id
			)
			expect(saved.formData).toMatchObject({
				bookAllocations: [allocation],
				bookSnapshots: [bookLine(direction)],
				totals: { income: { income: "1000.00", withheld: "20.00" } },
				ewtConfirmed: true,
			})
			const reopened = await service.get({ id: saved.id, direction }, actor.id)
			expect(reopened.formData.bookAllocations).toEqual([allocation])
			await expect(
				service.output({ id: saved.id, direction, expectedUpdatedAt: saved.updatedAt }, actor.id)
			).resolves.toMatchObject({ id: saved.id })
			const locks = queries
				.filter(q => q.sql.includes("pg_advisory_xact_lock"))
				.map(q => q.params[0])
			expect(locks.slice(0, 2)).toEqual(
				[`2307:${company.id}:line:41`, `2307:${company.id}:${direction}:invoice:12`].sort()
			)
			const claims = queries.find(q => q.sql.includes("jsonb_array_elements"))!
			expect(claims.params).toEqual(expect.arrayContaining([company.id, direction, "41", "12"]))
			expect(claims.sql).toContain("f.status<>'voided'")
			expect(claims.sql).toContain("f.id<>")
		}
	)
	it.each(["sales", "purchases"] as const)(
		"requires the %s source book and tax-side active company account proof",
		async direction => {
			const { service, queries } = fixture()
			await service.bookLines({ ...period, direction }, actor.id)
			const query = queries.find(q => q.sql.includes("FROM gl_journal_entry_lines"))!
			expect(query.params).toContain(company.id)
			expect(query.sql).toContain("a.company_id=j.company_id")
			expect(query.sql).toContain("a.is_active=true AND a.is_posting_account=true")
			expect(query.sql).toContain(
				direction === "sales" ? "a.account_type='asset'" : "a.account_type='liability'"
			)
			expect(query.sql).toContain("j.currency_code='PHP'")
			expect(query.sql).toContain("posted.debit=posted.credit")
			expect(query.sql).toContain("final_withholding_events")
			expect(query.sql).toContain("coalesce(j.source_module,'')<>'final-withholding'")
			expect(query.sql).toContain("r.reversed_entry_id=j.id")
		}
	)
	it.each([
		{ change: { sourceId: 999 }, message: "unavailable" },
		{ change: { taxBase: "1000.01" }, message: "exceed" },
		{ change: { taxBase: "19.99" }, message: "cover the actual posted tax" },
		{ change: { recognitionDate: "2026-10-02" }, message: "match the posted journal date" },
		{ change: { recognitionDate: "2026-11-01" }, message: "after the invoice month" },
	])("rejects unsafe allocation $change", async ({ change, message }) => {
		const { service, writes } = fixture({ sources: [source], bookLines: [bookLine("sales")] })
		await expect(
			service.prefill(
				{ ...period, sourceIds: [12], bookAllocations: [{ ...allocation, ...change }] },
				actor.id
			)
		).rejects.toThrow(message)
		expect(writes).toEqual([])
	})
	it.each([
		{ change: { sourceId: 13 }, message: "different source invoice" },
		{ change: { customerId: 9 }, message: "counterparty" },
		{ change: { partyTin: "111222333" }, message: "TIN" },
		{
			change: { debitAmount: "0.00", creditAmount: "20.00" },
			message: "positive EWT tax-credit debit",
		},
	])("rejects mismatched fresh book line $change", async ({ change, message }) => {
		const { service } = fixture({ sources: [source], bookLines: [bookLine("sales", change)] })
		await expect(
			service.prefill({ ...period, sourceIds: [12], bookAllocations: [allocation] }, actor.id)
		).rejects.toThrow(message)
	})
	it("rejects duplicate lines, missing source coverage and cumulative base overflow", async () => {
		const { service } = fixture({
			sources: [source, { ...source, id: 13 }],
			bookLines: [bookLine("sales"), bookLine("sales", { id: 42, debitAmount: "1.00" })],
		})
		await expect(
			service.prefill(
				{ ...period, sourceIds: [12], bookAllocations: [allocation, allocation] },
				actor.id
			)
		).rejects.toThrow("only once")
		await expect(
			service.prefill({ ...period, sourceIds: [12, 13], bookAllocations: [allocation] }, actor.id)
		).rejects.toThrow("every selected invoice")
		await expect(
			service.prefill(
				{
					...period,
					sourceIds: [12],
					bookAllocations: [allocation, { ...allocation, journalLineId: 42, taxBase: "1.00" }],
				},
				actor.id
			)
		).rejects.toThrow("exceed")
	})
	it("does not silently regenerate edited financial rows on save", async () => {
		const { service, writes } = fixture({ sources: [source], bookLines: [bookLine("sales")] })
		const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
		const prepared = await service.prefill(input, actor.id)
		await expect(
			service.save(
				{
					...input,
					sourceHash: prepared.sourceHash,
					formData: {
						...prepared.formData,
						incomeRows: [{ ...prepared.formData.incomeRows[0]!, taxWithheld: "19.99" }],
					},
				},
				actor.id
			)
		).rejects.toThrow("financial rows")
		expect(writes).toEqual([])
	})
	it("returns a validation error for a malformed book-generated amount", async () => {
		const { service, writes } = fixture({ sources: [source], bookLines: [bookLine("sales")] })
		const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
		const prepared = await service.prefill(input, actor.id)
		await expect(
			service.save(
				{
					...input,
					sourceHash: prepared.sourceHash,
					formData: {
						...prepared.formData,
						incomeRows: [{ ...prepared.formData.incomeRows[0]!, firstMonth: "bad" }],
					},
				},
				actor.id
			)
		).rejects.toMatchObject({ status: 400 })
		expect(writes).toEqual([])
	})
	it.each(["status", "output"] as const)(
		"rechecks other active certificate allocations on %s",
		async action => {
			const options: NonNullable<Parameters<typeof fixture>[0]> = {
				sources: [source],
				bookLines: [bookLine("sales")],
				claims: [],
			}
			const { service, writes } = fixture(options)
			const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
			const prepared = await service.prefill(input, actor.id)
			const saved = await service.save(
				{
					...input,
					sourceHash: prepared.sourceHash,
					formData: {
						...prepared.formData,
						ewtConfirmed: true,
						evidenceReference: "Reviewed books",
					},
				},
				actor.id
			)
			const count = writes.length
			options.claims = [{ id: 2, direction: "sales", allocation }]
			await expect(
				action === "status"
					? service.status(
							{
								id: saved.id,
								direction: "sales",
								expectedUpdatedAt: saved.updatedAt,
								status: "reviewed",
							},
							actor.id
						)
					: service.output(
							{ id: saved.id, direction: "sales", expectedUpdatedAt: saved.updatedAt },
							actor.id
						)
			).rejects.toMatchObject({ status: 409 })
			expect(writes).toHaveLength(count)
		}
	)
	it.each(["line", "base"] as const)(
		"blocks an already-claimed $type from another active certificate",
		async type => {
			const { service, writes } = fixture({
				sources: [source],
				bookLines: [bookLine("sales")],
				claims: [
					{
						id: 2,
						direction: "sales",
						allocation: {
							...allocation,
							journalLineId: type === "line" ? 41 : 99,
							taxBase: "0.01",
						},
					},
				],
			})
			const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
			const prepared = await service.prefill(input, actor.id)
			await expect(
				service.save(
					{ ...input, sourceHash: prepared.sourceHash, formData: prepared.formData },
					actor.id
				)
			).rejects.toThrow(type === "line" ? "already allocated" : "already allocated to active")
			expect(writes).toEqual([])
		}
	)
	it.each(["status", "output"] as const)(
		"rechecks changed GL evidence on $type before writes or audit",
		async type => {
			const options = { sources: [source], bookLines: [bookLine("sales")] }
			const { service, writes } = fixture(options)
			const input = { ...period, sourceIds: [12], bookAllocations: [allocation] }
			const prepared = await service.prefill(input, actor.id)
			const saved = await service.save(
				{
					...input,
					sourceHash: prepared.sourceHash,
					formData: {
						...prepared.formData,
						ewtConfirmed: true,
						evidenceReference: "Reviewed actual books",
					},
				},
				actor.id
			)
			const count = writes.length
			options.bookLines = [bookLine("sales", { debitAmount: "20.01" })]
			await expect(
				type === "status"
					? service.status(
							{
								id: saved.id,
								direction: "sales",
								expectedUpdatedAt: saved.updatedAt,
								status: "reviewed",
							},
							actor.id
						)
					: service.output(
							{ id: saved.id, direction: "sales", expectedUpdatedAt: saved.updatedAt },
							actor.id
						)
			).rejects.toThrow("source details changed")
			expect(writes).toHaveLength(count)
		}
	)
	it("preserves legacy manual-source hash despite correcting the displayed sales base", async () => {
		const { service } = fixture({ sources: [source] })
		const legacy = await service.prefill({ ...period, sourceIds: [12] }, actor.id)
		const fresh = fixture({
			sources: [{ ...source, incomeAmount: "892.86", recordedGrossAmount: "1000.00" }],
		}).service
		const prepared = await fresh.prefill({ ...period, sourceIds: [12] }, actor.id)
		expect(prepared.sourceHash).toBe(legacy.sourceHash)
		expect(prepared.sourceSnapshots[0]!.incomeAmount).toBe("892.86")
		expect(prepared.bookAllocations).toEqual([])
		expect(prepared.bookSnapshots).toEqual([])
	})
})

describe("Form 2307 posted support and tenant scope", () => {
	it("preserves the company's actual nonzero branch in the printed TIN", async () => {
		const { service } = fixture({ company: { branchCode: "00123" } })
		const result = await service.prefill({ ...period, sourceIds: [] }, actor.id)
		expect(result.formData.payeeTin).toBe("12345678900123")
	})
	it.each(["sales", "purchases"] as const)(
		"requires the specific %s certificate page before accessing sources",
		async direction => {
			const { service, db } = fixture()
			jest.mocked(assertActionPageAccess).mockRejectedValueOnce(new Error("Direction page denied"))
			await expect(service.sources({ ...period, direction }, actor.id)).rejects.toThrow(
				"Direction page denied"
			)
			expect(assertActionPageAccess).toHaveBeenCalledWith(
				expect.objectContaining({ companyId: company.id }),
				{ routes: [`/accounting/bir-forms/2307-${direction}`] },
				{}
			)
			expect(db.execute).not.toHaveBeenCalled()
		}
	)
	it("prefills actual sales identities and serials without inventing certificate rows or receipt evidence", async () => {
		const { service, writes, queries } = fixture({ sources: [source] })
		const result = await service.prefill({ ...period, sourceIds: [12] }, actor.id)
		expect(result.formData).toMatchObject({
			payeeName: company.legalName,
			payorName: source.partyName,
			payeeTin: "12345678900000",
			incomeRows: [],
			businessRows: [],
			ewtConfirmed: false,
			evidenceReference: "",
		})
		expect(result.sourceIds).toEqual([12])
		expect(result.sourceSnapshots).toEqual([source])
		expect(result.sourceHash).toMatch(/^[a-f0-9]{64}$/)
		expect(result.warnings[0]).toContain("does not prove receipt")
		expect(writes).toEqual([])
		const query = queries.find(q => q.sql.includes("FROM sales_invoice"))!
		expect(query.params.filter(value => value === company.id).length).toBeGreaterThanOrEqual(4)
		expect(query.sql).toContain("j.status='Posted'")
		expect(query.sql).toContain(
			"COALESCE(NULLIF(i.source_customer_name,''), NULLIF(b.party_name,''), c.name,'')"
		)
		expect(query.sql).toContain(
			"COALESCE(NULLIF(i.source_customer_tin,''), NULLIF(b.party_tin,''), c.tin,'')"
		)
		expect(query.sql).toContain(
			"COALESCE(NULLIF(i.source_customer_address,''), NULLIF(b.party_address,''), c.address,'')"
		)
		expect(query.sql).toContain("j.customer_id IS NULL OR j.customer_id=i.customer_id")
		expect(query.sql).toContain("r.reversed_entry_id=j.id")
		expect(query.sql).toContain("interval '8 hours'")
		expect(query.params).toEqual(expect.arrayContaining(["2026-10-01", "2026-12-31"]))
	})
	it("keeps issued purchase parties reversed and never maps VAT/FWT into creditable tax", async () => {
		const { service, queries } = fixture({ sources: [{ ...source, withholdingAmount: null }] })
		const result = await service.prefill(
			{ ...period, direction: "purchases", sourceIds: [12] },
			actor.id
		)
		expect(result.formData).toMatchObject({
			payorName: company.legalName,
			payeeName: source.partyName,
			incomeRows: [],
			businessRows: [],
		})
		const query = queries.find(q => q.sql.includes("FROM purchase_invoice"))!
		expect(query.sql).toContain('NULL::text AS "withholdingAmount"')
		expect(query.sql).toContain("s.company_id=")
		expect(query.sql).toContain("COALESCE(NULLIF(b.party_name,''),s.name,'')")
		expect(query.sql).toContain("COALESCE(NULLIF(b.party_tin,''),s.tin,'')")
		expect(query.sql).toContain("COALESCE(NULLIF(b.party_address,''),s.address,'')")
		expect(query.sql).toContain("j.supplier_id IS NULL OR j.supplier_id=i.supplier_id")
		expect(query.sql).not.toMatch(/final_withholding|tax_rate/)
	})
	it.each([{ sourceIds: [999] }, { sourceIds: [12, 12] }])(
		"rejects missing, foreign, unposted or duplicate selected sources %j",
		async ({ sourceIds }) => {
			const { service, writes } = fixture({ sources: [source] })
			await expect(service.prefill({ ...period, sourceIds }, actor.id)).rejects.toMatchObject({
				status: 400,
			})
			expect(writes).toEqual([])
		}
	)
	it("rejects mixing different customers in one certificate", async () => {
		const { service } = fixture({ sources: [source, { ...source, id: 13, partyId: 9 }] })
		await expect(service.prefill({ ...period, sourceIds: [12, 13] }, actor.id)).rejects.toThrow(
			"one identified"
		)
	})
	it("rejects conflicting frozen taxpayer TINs even when invoice customer IDs are identical", async () => {
		const { service } = fixture({
			sources: [source, { ...source, id: 13, partyTin: "111-222-333" }],
		})
		await expect(service.prefill({ ...period, sourceIds: [12, 13] }, actor.id)).rejects.toThrow(
			"conflicting taxpayer TINs"
		)
	})
	it("accepts the same taxpayer TIN in nine-digit and full zero-branch formats", async () => {
		const { service } = fixture({
			sources: [source, { ...source, id: 13, partyTin: "98765432100000" }],
		})
		await expect(
			service.prefill({ ...period, sourceIds: [12, 13] }, actor.id)
		).resolves.toMatchObject({ sourceIds: [12, 13] })
	})
	it("scopes every certificate lookup to company, canonical form/version and direction", async () => {
		const { service, queries } = fixture({ row: null })
		await expect(service.get({ id: 900, direction: "sales" }, actor.id)).rejects.toMatchObject({
			status: 404,
		})
		expect(queries[0]!.params).toEqual(expect.arrayContaining([900, company.id, "2307", "sales"]))
		expect(queries[0]!.sql).toContain("cwtVersion")
	})
	it.each(["sales", "purchases"] as const)(
		"scopes the %s directory without a COR return-registration requirement",
		async direction => {
			const { service, queries } = fixture()
			await service.list({ direction, year: 2026 }, actor.id)
			expect(queries[0]!.params).toEqual(
				expect.arrayContaining([company.id, "2307", direction, 2026])
			)
		}
	)
	it("denies company-wide sources to branch-restricted staff", async () => {
		const { service, db } = fixture({ actor: { branchId: 2 } })
		await expect(service.sources(period, actor.id)).rejects.toMatchObject({ status: 403 })
		expect(db.execute).not.toHaveBeenCalled()
	})
})

describe("Form 2307 drafts, immutable evidence and output", () => {
	it.each(["sales", "purchases"] as const)(
		"persists cleared confirmation when %s company binding changes until the updated details are confirmed again",
		async direction => {
			const prefix = direction === "sales" ? "payee" : "payor"
			const original =
				direction === "sales"
					? readyData()
					: CwtFormDataSchema.parse({
							...readyData(),
							payorTin: company.tin,
							payorName: company.legalName,
							payorAddress: company.businessAddress,
							payorZipCode: company.zipCode,
							payeeTin: source.partyTin,
							payeeName: source.partyName,
							payeeAddress: source.partyAddress,
							payeeZipCode: "",
						})
			for (const profile of [
				{ legalName: "Updated registered name" },
				{ businessAddress: "Updated registered address" },
				{ zipCode: "2000" },
			]) {
				const { service } = fixture({
					company: profile,
					row: savedRow({
						formData: {
							...original,
							cwtVersion: 1,
							...period,
							direction,
							sourceIds: [],
							certificateReference: "",
						},
					}),
				})
				const saved = await service.save(
					{
						...period,
						direction,
						id: 1,
						expectedUpdatedAt,
						sourceIds: [],
						certificateReference: "",
						formData: original,
					},
					actor.id
				)
				expect(saved.formData.ewtConfirmed).toBe(false)
				expect((await service.get({ id: 1, direction }, actor.id)).formData.ewtConfirmed).toBe(
					false
				)
				await expect(
					service.status(
						{ id: 1, direction, expectedUpdatedAt: saved.updatedAt, status: "reviewed" },
						actor.id
					)
				).rejects.toThrow("Review the actual creditable withholding")
				await expect(
					service.output({ id: 1, direction, expectedUpdatedAt: saved.updatedAt }, actor.id)
				).rejects.toThrow("Review the actual creditable withholding")
				const confirmed = await service.save(
					{
						...period,
						direction,
						id: 1,
						expectedUpdatedAt: saved.updatedAt,
						sourceIds: [],
						certificateReference: "",
						formData: { ...CwtFormDataSchema.parse(saved.formData), ewtConfirmed: true },
					},
					actor.id
				)
				expect(confirmed.formData[`${prefix}Name`]).toBe(profile.legalName ?? company.legalName)
				await expect(
					service.status(
						{ id: 1, direction, expectedUpdatedAt: confirmed.updatedAt, status: "reviewed" },
						actor.id
					)
				).resolves.toMatchObject({ status: "reviewed" })
			}
		}
	)
	it.each(["sales", "purchases"] as const)(
		"preserves confirmation for equivalent %s 9/12/14-digit printed TIN representations",
		async direction => {
			const prefix = direction === "sales" ? "payee" : "payor"
			const original =
				direction === "sales"
					? readyData()
					: CwtFormDataSchema.parse({
							...readyData(),
							payorTin: company.tin,
							payorName: company.legalName,
							payorAddress: company.businessAddress,
							payorZipCode: company.zipCode,
							payeeTin: source.partyTin,
							payeeName: source.partyName,
							payeeAddress: source.partyAddress,
							payeeZipCode: "",
						})
			for (const [tin, branchCode] of [
				["123-456-789", "00000"],
				["123456789123", "00123"],
				["12345678900123", "00123"],
			]) {
				const { service } = fixture({ company: { branchCode }, row: null })
				const saved = await service.save(
					{
						...period,
						direction,
						sourceIds: [],
						certificateReference: "",
						formData: { ...original, [`${prefix}Tin`]: tin },
					},
					actor.id
				)
				expect(saved.formData.ewtConfirmed).toBe(true)
				await expect(
					service.output({ id: 1, direction, expectedUpdatedAt: saved.updatedAt }, actor.id)
				).resolves.toMatchObject({ status: "draft" })
			}
		}
	)
	it.each(["create", "update"])(
		"returns its exact %s snapshot even if another edit commits before response handling",
		async action => {
			const { service } = fixture({
				row: action === "create" ? null : savedRow(),
				afterCommit: row => ({
					...row,
					updatedAt: new Date("2099-01-01T00:00:00Z"),
					formData: { ...row.formData, certificateReference: "OTHER-EDIT" },
				}),
			})
			const result = await service.save(
				{
					...period,
					...(action === "update" ? { id: 1, expectedUpdatedAt } : {}),
					sourceIds: [],
					certificateReference: "MY-EDIT",
					formData: readyData(),
				},
				actor.id
			)
			expect(result.formData.certificateReference).toBe("MY-EDIT")
			expect(result.updatedAt).not.toBe("2099-01-01T00:00:00.000Z")
			expect(
				(await service.get({ id: result.id, direction: "sales" }, actor.id)).formData
					.certificateReference
			).toBe("OTHER-EDIT")
		}
	)
	it("returns the exact status transition snapshot rather than a newer post-commit revision", async () => {
		const { service } = fixture({
			afterCommit: row => ({
				...row,
				status: "voided",
				updatedAt: new Date("2099-01-01T00:00:00Z"),
			}),
		})
		const result = await service.status(
			{ id: 1, direction: "sales", expectedUpdatedAt, status: "reviewed" },
			actor.id
		)
		expect(result.status).toBe("reviewed")
		expect(result.updatedAt).not.toBe("2099-01-01T00:00:00.000Z")
		expect((await service.get({ id: 1, direction: "sales" }, actor.id)).status).toBe("voided")
	})
	it("rejects stale editor saves, reviews and downloads after an earlier save has completed", async () => {
		const { service, writes } = fixture()
		const first = await service.save(
			{
				...period,
				id: 1,
				expectedUpdatedAt,
				sourceIds: [],
				certificateReference: "CURRENT",
				formData: readyData(),
			},
			actor.id
		)
		expect(first.updatedAt).not.toBe(expectedUpdatedAt)
		const count = writes.length
		await expect(
			service.save(
				{
					...period,
					id: 1,
					expectedUpdatedAt,
					sourceIds: [],
					certificateReference: "STALE",
					formData: readyData(),
				},
				actor.id
			)
		).rejects.toMatchObject({ status: 409 })
		await expect(
			service.status({ id: 1, direction: "sales", expectedUpdatedAt, status: "reviewed" }, actor.id)
		).rejects.toMatchObject({ status: 409 })
		await expect(
			service.output({ id: 1, direction: "sales", expectedUpdatedAt }, actor.id)
		).rejects.toMatchObject({ status: 409 })
		expect(writes).toHaveLength(count)
		expect(
			(await service.get({ id: 1, direction: "sales" }, actor.id)).formData.certificateReference
		).toBe("CURRENT")
	})
	it("advances each save/status revision by at least one millisecond even in the same clock tick", async () => {
		jest.useFakeTimers().setSystemTime(new Date(expectedUpdatedAt))
		try {
			const { service } = fixture()
			const saved = await service.save(
				{
					...period,
					id: 1,
					expectedUpdatedAt,
					sourceIds: [],
					certificateReference: "",
					formData: readyData(),
				},
				actor.id
			)
			expect(saved.updatedAt).toBe("2026-11-09T00:00:00.001Z")
			const reviewed = await service.status(
				{ id: 1, direction: "sales", expectedUpdatedAt: saved.updatedAt, status: "reviewed" },
				actor.id
			)
			expect(reviewed.updatedAt).toBe("2026-11-09T00:00:00.002Z")
		} finally {
			jest.useRealTimers()
		}
	})
	it("saves an incomplete manual draft with server identity/internal serial, distinct from optional control reference", async () => {
		const { service, writes } = fixture({ row: null })
		const result = await service.save(
			{
				...period,
				sourceIds: [],
				certificateReference: "",
				formData: CwtFormDataSchema.parse({
					periodFrom: "2026-10-01",
					periodTo: "2026-12-31",
					payeeName: "Forged name",
				}),
			},
			actor.id
		)
		expect(result).toMatchObject({
			companyId: company.id,
			formType: "2307",
			status: "draft",
			periodStart: "2026-10-01",
			periodEnd: "2026-12-31",
			formData: {
				direction: "sales",
				certificateReference: "",
				payeeName: company.legalName,
				payeeTin: "12345678900000",
				incomeRows: [],
				sourceSnapshots: [],
			},
		})
		expect(result.formNumber).toMatch(/^2307-S-2026-Q4-/)
		expect(writes.some(write => write.table === auditLogs)).toBe(true)
		expect(writes.every(write => write.table === birFormRecords || write.table === auditLogs)).toBe(
			true
		)
	})
	it("rejects forged own-company TIN and period before persistence", async () => {
		for (const changes of [{ payeeTin: source.partyTin }, { periodFrom: "2026-09-01" }]) {
			const { service, writes } = fixture({ row: null })
			await expect(
				service.save(
					{
						...period,
						sourceIds: [],
						certificateReference: "",
						formData: { ...readyData(), ...changes },
					},
					actor.id
				)
			).rejects.toMatchObject({ status: 400 })
			expect(writes).toEqual([])
		}
	})
	it("rejects tampered/stale source hashes and cross-party TIN overrides", async () => {
		const { service, writes } = fixture({ sources: [source], row: null })
		const prefill = await service.prefill({ ...period, sourceIds: [12] }, actor.id)
		for (const override of [
			{ sourceHash: "0".repeat(64) },
			{ formData: { ...readyData(), payorTin: "111-222-333" } },
		]) {
			await expect(
				service.save(
					{
						...period,
						sourceIds: [12],
						sourceHash: prefill.sourceHash,
						certificateReference: "",
						formData: readyData(),
						...override,
					},
					actor.id
				)
			).rejects.toMatchObject({ status: 400 })
		}
		expect(writes).toEqual([])
	})
	it("allows reviewed complete unsigned certificates with no fabricated mandatory certificate number", async () => {
		const { service, writes } = fixture()
		const result = await service.status(
			{ id: 1, direction: "sales", expectedUpdatedAt, status: "reviewed" },
			actor.id
		)
		expect(result.status).toBe("reviewed")
		expect(result.filedAt).toBeNull()
		const write = writes.find(write => write.table === birFormRecords)!
		expect(write.value).not.toHaveProperty("filedAt")
		expect(write.query!.params).toEqual(expect.arrayContaining([company.id, "draft"]))
		expect(write.query!.sql).toContain('"updated_at"')
	})
	it("validates the printed saved identity rather than replacing missing fields from the current profile", async () => {
		const { service, writes } = fixture({
			row: savedRow({ formData: { ...savedRow().formData, payeeAddress: "" } }),
		})
		await expect(
			service.output({ id: 1, direction: "sales", expectedUpdatedAt }, actor.id)
		).rejects.toThrow("registered address")
		expect(writes).toEqual([])
	})
	it("retains a valid historical printed name/address without silently rewriting it on output", async () => {
		const { service, writes } = fixture({
			row: savedRow({
				formData: {
					...savedRow().formData,
					payeeName: "Historical registered name",
					payeeAddress: "Historical registered address",
				},
			}),
		})
		const result = await service.output({ id: 1, direction: "sales", expectedUpdatedAt }, actor.id)
		expect(result.formData).toMatchObject({
			payeeName: "Historical registered name",
			payeeAddress: "Historical registered address",
		})
		expect(writes.every(write => write.table === auditLogs)).toBe(true)
	})
	it("does not issue a draft directly or edit a reviewed certificate", async () => {
		const { service, writes } = fixture()
		await expect(
			service.status(
				{ id: 1, direction: "sales", expectedUpdatedAt, status: "submitted" },
				actor.id
			)
		).rejects.toThrow("Cannot change")
		const locked = fixture({ row: savedRow({ status: "reviewed" }) })
		await expect(
			locked.service.save(
				{
					...period,
					id: 1,
					expectedUpdatedAt,
					sourceIds: [],
					certificateReference: "",
					formData: readyData(),
				},
				actor.id
			)
		).rejects.toThrow("immutable")
		expect(writes).toEqual([])
		expect(locked.writes).toEqual([])
	})
	it("voids and retains a certificate even when its former source is no longer available", async () => {
		const { service, writes, db } = fixture({
			row: savedRow({
				status: "submitted",
				formData: { ...savedRow().formData, sourceIds: [999] },
			}),
		})
		await expect(
			service.status({ id: 1, direction: "sales", expectedUpdatedAt, status: "voided" }, actor.id)
		).resolves.toMatchObject({ status: "voided" })
		expect(db.execute).not.toHaveBeenCalled()
		expect(writes.find(write => write.table === birFormRecords)!.value).toEqual(
			expect.objectContaining({ status: "voided" })
		)
	})
	it("allows a viewer to validate/download a ready record, without mutating certificate status", async () => {
		const { service, writes } = fixture({
			actor: { role: "super_administrator", isAdmin: false, workspaceRole: "viewer" },
		})
		await expect(
			service.output({ id: 1, direction: "sales", expectedUpdatedAt }, actor.id)
		).resolves.toMatchObject({
			status: "draft",
		})
		expect(writes).toHaveLength(1)
		expect(writes[0]!.table).toBe(auditLogs)
		await expect(
			service.status({ id: 1, direction: "sales", expectedUpdatedAt, status: "reviewed" }, actor.id)
		).rejects.toMatchObject({ status: 403 })
	})
	it("blocks incomplete/voided/stale-source output", async () => {
		for (const row of [
			savedRow({ status: "voided" }),
			savedRow({ formData: { ...savedRow().formData, incomeRows: [] } }),
			savedRow({
				formData: { ...savedRow().formData, sourceIds: [999], sourceHash: "0".repeat(64) },
			}),
		]) {
			const { service, writes } = fixture({ row })
			await expect(
				service.output({ id: 1, direction: "sales", expectedUpdatedAt }, actor.id)
			).rejects.toMatchObject({
				status: 400,
			})
			expect(writes).toEqual([])
		}
	})
	it("detects concurrent status changes", async () => {
		const { service } = fixture({ failUpdate: true })
		await expect(
			service.status({ id: 1, direction: "sales", expectedUpdatedAt, status: "reviewed" }, actor.id)
		).rejects.toMatchObject({ status: 409 })
	})
})

describe("Form 2307 exact printed calculations", () => {
	it("requires a client-observed revision only for existing-record mutations/output, not reads or new drafts", () => {
		const draft = { ...period, sourceIds: [], certificateReference: "", formData: readyData() }
		expect(CwtSaveInputSchema.safeParse(draft).success).toBe(true)
		expect(CwtSaveInputSchema.safeParse({ ...draft, id: 1 }).success).toBe(false)
		expect(CwtSaveInputSchema.safeParse({ ...draft, id: 1, expectedUpdatedAt }).success).toBe(true)
		expect(CwtIdSchema.safeParse({ id: 1, direction: "sales" }).success).toBe(true)
		expect(CwtOutputSchema.safeParse({ id: 1, direction: "sales" }).success).toBe(false)
		expect(
			CwtStatusSchema.safeParse({ id: 1, direction: "sales", status: "reviewed" }).success
		).toBe(false)
	})
	it("adds entered monthly payments exactly and keeps income/business totals separate without inferring a rate", () => {
		const data = readyData()
		data.incomeRows[0] = {
			...data.incomeRows[0]!,
			firstMonth: "0.10",
			secondMonth: "0.20",
			thirdMonth: "1000.01",
			taxWithheld: "17.23",
		}
		data.businessRows = [
			{
				...data.incomeRows[0]!,
				atc: "WB010",
				firstMonth: "50.00",
				secondMonth: "0",
				thirdMonth: "0",
				taxWithheld: "1.00",
			},
		]
		expect(cwtTotals(data)).toEqual({
			income: { income: "1000.31", withheld: "17.23" },
			business: { income: "50.00", withheld: "1.00" },
		})
		expect(() => assertCwtReady(data)).not.toThrow()
	})
	it.each([
		{ ewtConfirmed: false },
		{ evidenceReference: "" },
		{ incomeRows: [{ ...readyData().incomeRows[0]!, secondMonth: "" }] },
		{ incomeRows: [{ ...readyData().incomeRows[0]!, atc: "" }] },
		{ incomeRows: [{ ...readyData().incomeRows[0]!, taxWithheld: "2000" }] },
	])("requires actual completed/reviewed withholding facts: %j", changes => {
		expect(() => assertCwtReady({ ...readyData(), ...changes })).toThrow()
	})
	it("validates quarter boundaries, decimal precision and the official ten-row limits", () => {
		expect(cwtPeriod(2024, 1)).toEqual({ start: "2024-01-01", end: "2024-03-31" })
		expect(cwtPeriod(2026, 4)).toEqual({ start: "2026-10-01", end: "2026-12-31" })
		expect(() => cwtPeriod(2026, 5)).toThrow()
		expect(CwtFormDataSchema.safeParse({ incomeRows: [{ firstMonth: "1.001" }] }).success).toBe(
			false
		)
		expect(
			CwtFormDataSchema.safeParse({ incomeRows: Array.from({ length: 11 }, () => ({})) }).success
		).toBe(false)
		expect(
			CwtFormDataSchema.safeParse({ businessRows: Array.from({ length: 11 }, () => ({})) }).success
		).toBe(false)
	})
	it("rejects unprintable amounts, totals and ZIP codes before review/output", () => {
		const base = readyData()
		for (const changes of [
			{ payeeZipCode: "12345" },
			{ incomeRows: [{ ...base.incomeRows[0]!, firstMonth: "10000000000.00" }] },
			{
				incomeRows: Array.from({ length: 2 }, () => ({
					...base.incomeRows[0]!,
					firstMonth: "6000000000.00",
				})),
			},
		])
			expect(() => assertCwtReady({ ...base, ...changes })).toThrow()
	})
})
