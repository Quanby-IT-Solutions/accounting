import { PgDialect } from "drizzle-orm/pg-core"

import {
	assertCwtReady,
	CwtFormDataSchema,
	cwtPeriod,
	cwtTotals,
	type CwtSource,
} from "@repo/contracts/bir-2307"
import { createDBClient } from "@repo/db/client"
import { auditLogs, birFormRecords, companies } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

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
const period = { direction: "sales" as const, year: 2026, quarter: 4 }
function readyData() {
	return CwtFormDataSchema.parse({
		periodFrom: "2026-10-01",
		periodTo: "2026-12-31",
		payeeTin: company.tin,
		payeeName: company.legalName,
		payeeAddress: company.businessAddress,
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
		row?: ReturnType<typeof savedRow> | null
		actor?: object
		failUpdate?: boolean
		company?: object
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
			queries.push(compile(query))
			return { rows: options.sources ?? [] }
		}),
		insert: (table: unknown) => ({
			values: (value: any) => {
				writes.push({ table, value })
				if (table === birFormRecords) row = { ...savedRow(), ...value }
				return { returning: async () => [{ id: 1 }] }
			},
		}),
		update: (table: unknown) => ({
			set: (value: any) => ({
				where: (query: unknown) => ({
					returning: async () => {
						writes.push({ table, value, query: compile(query) })
						if (options.failUpdate) return []
						row = { ...row!, ...value }
						return [{ id: 1 }]
					},
				}),
			}),
		}),
		transaction: async (work: (tx: unknown) => Promise<unknown>): Promise<any> => work(db),
	}
	jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, ...options.actor } as never)
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
	jest.mocked(createDBClient).mockReturnValue(db as never)
	return { service: new CreditableWithholdingService(), db, queries, writes }
}
beforeEach(() => jest.clearAllMocks())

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
		expect(result.sourceHash).toMatch(/^[a-f0-9]{64}$/)
		expect(result.warnings[0]).toContain("does not prove receipt")
		expect(writes).toEqual([])
		const query = queries.find(q => q.sql.includes("FROM sales_invoice"))!
		expect(query.params.filter(value => value === company.id).length).toBeGreaterThanOrEqual(4)
		expect(query.sql).toContain("j.status='Posted'")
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
		expect(query.sql).not.toMatch(/final_withholding|tax_amount/)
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
		const result = await service.status({ id: 1, direction: "sales", status: "reviewed" }, actor.id)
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
		await expect(service.output({ id: 1, direction: "sales" }, actor.id)).rejects.toThrow(
			"registered address"
		)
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
		const result = await service.output({ id: 1, direction: "sales" }, actor.id)
		expect(result.formData).toMatchObject({
			payeeName: "Historical registered name",
			payeeAddress: "Historical registered address",
		})
		expect(writes.every(write => write.table === auditLogs)).toBe(true)
	})
	it("does not issue a draft directly or edit a reviewed certificate", async () => {
		const { service, writes } = fixture()
		await expect(
			service.status({ id: 1, direction: "sales", status: "submitted" }, actor.id)
		).rejects.toThrow("Cannot change")
		const locked = fixture({ row: savedRow({ status: "reviewed" }) })
		await expect(
			locked.service.save(
				{ ...period, id: 1, sourceIds: [], certificateReference: "", formData: readyData() },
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
			service.status({ id: 1, direction: "sales", status: "voided" }, actor.id)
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
		await expect(service.output({ id: 1, direction: "sales" }, actor.id)).resolves.toMatchObject({
			status: "draft",
		})
		expect(writes).toHaveLength(1)
		expect(writes[0]!.table).toBe(auditLogs)
		await expect(
			service.status({ id: 1, direction: "sales", status: "reviewed" }, actor.id)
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
			await expect(service.output({ id: 1, direction: "sales" }, actor.id)).rejects.toMatchObject({
				status: 400,
			})
			expect(writes).toEqual([])
		}
	})
	it("detects concurrent status changes", async () => {
		const { service } = fixture({ failUpdate: true })
		await expect(
			service.status({ id: 1, direction: "sales", status: "reviewed" }, actor.id)
		).rejects.toMatchObject({ status: 409 })
	})
})

describe("Form 2307 exact printed calculations", () => {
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
