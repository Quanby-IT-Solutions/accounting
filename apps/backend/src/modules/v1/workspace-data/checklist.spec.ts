import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET } from "./checklist"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

describe("workspace company profile checklist", () => {
	it("does not require VAT accounts or VATable codes for a NON-VAT company's checklist", async () => {
		const execute = jest
			.fn()
			.mockResolvedValue([{ chart_of_accounts: true, tax_configuration: true }])
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await GET({ user: { id: "non-vat-owner" } })
		const body = (await response.json()) as { steps: Array<{ id: string; complete: boolean }> }
		expect(body.steps.find(step => step.id === "chart-of-accounts")?.complete).toBe(true)
		expect(body.steps.find(step => step.id === "tax-configuration")?.complete).toBe(true)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.sql).toContain("c.business_tax_regime = 'vat' AND coa.account_code = '2100'")
		expect(query.sql).toContain("CASE WHEN c.business_tax_regime = 'vat' THEN 12 ELSE 11 END")
		const nonVatBranch = query.sql
			.split("CASE WHEN c.business_tax_regime = 'non_vat' THEN")[1]
			?.split("WHEN c.business_tax_regime = 'vat' THEN")[0]
		expect(nonVatBranch).toContain("tc_nonvat.company_id = t.company_id")
		expect(nonVatBranch).toContain("tc_nonvat.is_active = true")
		expect(nonVatBranch).toContain("tc_nonvat.rate = 0")
		expect(nonVatBranch).not.toContain("output_vat_account_id")
	})

	it("checks operational setup without optional COR references or company permit numbers", async () => {
		const queries: Array<{ sql: string; params: unknown[] }> = []
		const execute = jest.fn(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			queries.push(query)
			return [{ company_profile: true }]
		})
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await GET({ user: { id: "user-a" } })
		expect(response.status).toBe(200)
		expect(await response.json()).toMatchObject({
			steps: expect.arrayContaining([
				{
					id: "company-profile",
					label: "Company Profile",
					description: expect.any(String),
					href: "/accounting/company-profile",
					complete: true,
					isRequired: true,
				},
			]),
		})
		const companyGate = queries[0]!.sql.split(") AS company_profile")[0]!
		for (const optionalReference of [
			"dti_psic_descriptor",
			"registered_tax_types",
			"rdo_code",
			"bir_certificate_of_registration_no",
			"ptu_accreditation_no",
		])
			expect(companyGate).not.toContain(optionalReference)
		for (const operationalField of [
			"business_tax_regime",
			"vat_taxpayer_classification",
			"tax_relief",
			"issuing_scope",
			"tin_issuance_date",
			"registering_office",
		])
			expect(companyGate).toContain(operationalField)
		expect(companyGate).toContain("c.default_goods_invoice_title = 'Sales Invoice'")
		expect(companyGate).toContain("c.default_services_invoice_title = 'Service Invoice'")
		expect(queries[0]!.params).toContain("user-a")
	})
	it("requires authentication before reading company setup", async () => {
		jest.mocked(createDBClient).mockClear()
		expect((await GET(null)).status).toBe(401)
		expect(createDBClient).not.toHaveBeenCalled()
	})
})
