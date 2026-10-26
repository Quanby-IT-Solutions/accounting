import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET } from "./checklist"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

describe("workspace company profile checklist", () => {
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
