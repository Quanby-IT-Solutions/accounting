import { PgDialect } from "drizzle-orm/pg-core"

import type { companies } from "@repo/db/schema"

import { reviewAnnual1701Ledger } from "./bir-1701-prefill"
import {
	assert1701IdentityBinding,
	audit1701Sources,
	profile1701Identity,
} from "./bir-1701-source-checks"
import { validatePersistedBirData } from "./bir-compliance.form-validation"

const company = {
	id: "company-a",
	legalName: "Registered Taxpayer",
	tin: "248-732-649-00000",
	branchCode: "00000",
	rdoCode: "048",
	businessAddress: "Recorded address",
	zipCode: "1230",
	registeredEmail: "taxpayer@example.test",
	registeredPhone: "098213922",
} as typeof companies.$inferSelect
const emptyCounts = {
	quarterly_total: 0,
	quarterly_draft: 0,
	quarterly_final: 0,
	quarterly_submitted: 0,
	prior_total: 0,
	prior_final: 0,
	prior_submitted: 0,
	annual_total: 0,
	annual_draft: 0,
	annual_final: 0,
	annual_submitted: 0,
	personal_candidates: 0,
	election_candidates: 0,
	tax_computations: 0,
	tax_paid_candidates: 0,
	invoice_count: 0,
	withholding_count: 0,
	collection_count: 0,
	payroll_count: 0,
}
const review = () =>
	reviewAnnual1701Ledger(
		"company-a",
		"2026-01-01",
		"2026-12-31",
		[],
		new Date("2026-11-06T00:00:00Z")
	)

describe("1701 registered identity and complete evidence inventory", () => {
	it.each([undefined, null, "", "   ", "248732649", "248-732-649-000", "24873264900000"])(
		"keeps blank draft and matching-primary-TIN representations valid: %j",
		taxpayerTin => {
			expect(() => assert1701IdentityBinding(company, 2026, { taxpayerTin })).not.toThrow()
		}
	)
	it.each([
		{ taxpayerTin: "99999999900000" },
		{ taxpayerTin: "invalid248732649" },
		{ taxpayerTin: 248732649 },
		{ taxpayerTin: "24873264" },
		{ systemPrefill: { companyId: "company-b", filingYear: 2026 } },
		{ systemPrefill: { companyId: "company-a", filingYear: 2025 } },
		{ systemPrefill: { companyId: "company-a", filingYear: "2026" } },
		{ systemPrefill: null },
		{ systemPrefill: [] },
	])(
		"rejects a foreign/malformed taxpayer identity or mismatched company/year snapshot: %j",
		data => {
			expect(() => assert1701IdentityBinding(company, 2026, data)).toThrow()
		}
	)
	it("accepts an own-company source snapshot for the selected filing year", () => {
		expect(() =>
			assert1701IdentityBinding(company, 2026, {
				taxpayerTin: "24873264900000",
				systemPrefill: { companyId: "company-a", filingYear: 2026 },
			})
		).not.toThrow()
	})
	it("copies a fitting recorded nine-digit contact exactly without padding or claiming independent verification", async () => {
		const profile = profile1701Identity(company, 2026)
		expect(profile.identity).toMatchObject({
			taxpayerTin: "24873264900000",
			taxpayerRdoCode: "048",
			zipCode: "1230",
			taxpayerContactNumber: "098213922",
		})
		expect(profile.issues).toEqual([])
		const checks = await audit1701Sources(
			{ execute: jest.fn().mockResolvedValue({ rows: [emptyCounts] }) } as never,
			company,
			review(),
			profile.issues
		)
		expect(checks.find(check => check.source === "registered_contact")).toMatchObject({
			status: "review_required",
			recordCount: 1,
			reason: expect.stringContaining("not independently verified"),
		})
	})
	it.each(["+63 912 345 6789", "0063 912 345 6789"])(
		"preserves %s when its explicit Philippine prefix can safely fit the printed contact grid",
		registeredPhone => {
			const profile = profile1701Identity({ ...company, registeredPhone }, 2026)
			expect(profile.identity.taxpayerContactNumber).toBe(registeredPhone)
			expect(profile.issues).toEqual([])
		}
	)
	it.each([
		["248732649", "00123", "24873264900123"],
		["248-732-649-123", "123", "24873264900123"],
		["248-732-649-00123", "00123", "24873264900123"],
	])("copies only an unambiguous recorded TIN and branch %s / %s", (tin, branchCode, expected) => {
		expect(profile1701Identity({ ...company, tin, branchCode }, 2026).identity.taxpayerTin).toBe(
			expected
		)
	})
	it.each([
		["taxpayerTin", { tin: "invalid248732649" }],
		["taxpayerTin", { tin: "24873264" }],
		["taxpayerTin", { branchCode: "ABCDE" }],
		["taxpayerTin", { branchCode: "00123" }],
		["taxpayerRdoCode", { rdoCode: "48" }],
		["zipCode", { zipCode: "12300" }],
		["emailAddress", { registeredEmail: "not-an-email" }],
		["taxpayerContactNumber", { registeredPhone: "09171234567 ext123" }],
		["taxpayerContactNumber", { registeredPhone: "1234567890123" }],
	])(
		"leaves unsafe stored %s blank with an actionable unresolved-field reason",
		(field, change) => {
			const profile = profile1701Identity({ ...company, ...change }, 2026)
			expect(profile.identity[field]).toBe("")
			expect(profile.issues).toEqual(expect.arrayContaining([expect.objectContaining({ field })]))
		}
	)
	it("reports absent credits as missing evidence, and unsupported certificate/payroll sources without inventing zero claims", async () => {
		const checks = await audit1701Sources(
			{ execute: jest.fn().mockResolvedValue({ rows: [emptyCounts] }) } as never,
			company,
			review(),
			[]
		)
		for (const source of [
			"quarterly_1701q_returns",
			"prior_annual_returns",
			"recorded_income_tax_payments",
			"invoice_withholding",
			"annual_elections",
		])
			expect(checks.find(check => check.source === source)).toMatchObject({
				status: "missing",
				recordCount: 0,
			})
		for (const source of [
			"received_2307",
			"employer_2316",
			"payroll_records",
			"income_tax_line_mappings",
		])
			expect(checks.find(check => check.source === source)?.status).toBe("unsupported")
	})
	it("exposes filed/draft/payment/withholding candidates for review without turning their counts into money", async () => {
		const counts = {
			...emptyCounts,
			annual_total: 1,
			annual_draft: 1,
			quarterly_total: 3,
			quarterly_draft: 1,
			quarterly_final: 1,
			quarterly_submitted: 1,
			prior_total: 1,
			prior_submitted: 1,
			tax_computations: 4,
			tax_paid_candidates: 2,
			withholding_count: 1,
			invoice_count: 1,
			collection_count: 1,
			payroll_count: 5,
			personal_candidates: 1,
			election_candidates: 2,
		}
		const sourceReview = review()
		const originalHash = sourceReview.sourceHash
		sourceReview.sourceChecks = await audit1701Sources(
			{ execute: jest.fn().mockResolvedValue({ rows: [counts] }) } as never,
			company,
			sourceReview,
			[]
		)
		expect(
			sourceReview.sourceChecks.find(check => check.source === "quarterly_1701q_returns")
		).toMatchObject({
			status: "review_required",
			recordCount: 3,
			reason: expect.stringContaining("1 draft, 1 finalized and 1 submitted"),
		})
		expect(
			sourceReview.sourceChecks.find(check => check.source === "recorded_income_tax_payments")
		).toMatchObject({ status: "review_required", recordCount: 2 })
		expect(
			sourceReview.sourceChecks.find(check => check.source === "invoice_withholding")?.status
		).toBe("review_required")
		expect(
			sourceReview.sourceChecks.find(check => check.source === "payroll_records")
		).toMatchObject({ status: "unsupported", recordCount: 5 })
		expect(sourceReview.sourceHash).toBe(originalHash)
		expect(sourceReview).not.toHaveProperty("taxpayerCredits")
		expect(() => validatePersistedBirData("1701", { systemPrefill: sourceReview })).not.toThrow()
	})
	it("uses tenant/year-qualified canonical sources and never queries unowned treasury or vendor-withholding tables", async () => {
		const execute = jest.fn().mockResolvedValue({ rows: [emptyCounts] })
		await audit1701Sources({ execute } as never, company, review(), [])
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.params).toContain("company-a")
		expect(query.params).toEqual(expect.arrayContaining([2026, 2025, "2026"]))
		for (const scope of ["f.company_id=", "r.company_id=", "i.company_id=", "collection_key="])
			expect(query.sql).toContain(scope)
		expect(query.sql).toContain("e.source_document_id=i.id::text")
		expect(query.sql).toContain("e.source_document_id=p.id::text")
		expect(query.sql).not.toContain("treasury_")
		expect(query.sql).not.toContain("final_withholding")
	})
})
