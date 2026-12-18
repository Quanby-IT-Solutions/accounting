import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { GET, type ChecklistResponse } from "./checklist"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

describe("workspace company profile checklist", () => {
	it("does not require VAT accounts or VATable codes for a NON-VAT company's checklist", async () => {
		const execute = jest.fn().mockResolvedValue([{ tax_configuration: true }])
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await GET({ user: { id: "non-vat-owner" } })
		const body = (await response.json()) as { steps: Array<{ id: string; complete: boolean }> }
		expect(body.steps.some(step => step.id === "chart-of-accounts")).toBe(false)
		expect(body.steps.find(step => step.id === "tax-configuration")?.complete).toBe(true)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		const nonVatBranch = query.sql
			.split("CASE WHEN c.business_tax_regime = 'non_vat' THEN")[1]
			?.split("WHEN c.business_tax_regime = 'vat' THEN")[0]
		expect(nonVatBranch).toContain("tc_nonvat.company_id = t.company_id")
		expect(nonVatBranch).toContain("tc_nonvat.is_active = true")
		expect(nonVatBranch).toContain("tc_nonvat.rate = 0")
		expect(nonVatBranch).not.toContain("output_vat_account_id")
	})

	it("makes a VAT company ready without account mappings or an opening journal", async () => {
		const execute = jest.fn().mockResolvedValue({
			rows: [
				{
					company_profile: true,
					tax_configuration: true,
					document_series: true,
					products_services: true,
					customers: true,
					users_roles: true,
					chart_of_accounts: false,
					opening_trial_balance: false,
				},
			],
		})
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await GET({ user: { id: "vat-owner" } })
		const body = (await response.json()) as ChecklistResponse
		expect(response.status).toBe(200)
		expect(body).toMatchObject({ isAllComplete: true, requiredComplete: true, nextHref: null })
		expect(body.steps.map(step => step.id)).toEqual([
			"company-profile",
			"tax-configuration",
			"document-series",
			"products-services",
			"customers",
			"users-roles",
		])
		expect(body.steps.every(step => !/account|mapping|trial balance/i.test(step.description))).toBe(
			true
		)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		for (const accountingDependency of [
			"chart_of_accounts",
			"output_vat_account_id",
			"gl_journal_entries",
			"gl_journal_entry_lines",
			"debit_amount",
			"credit_amount",
		])
			expect(query.sql).not.toContain(accountingDependency)
		const vatBranch = query.sql
			.split("WHEN c.business_tax_regime = 'vat' THEN (")[1]
			?.split("ELSE false END AS tax_configuration")[0]
		expect(vatBranch).toContain("tc_vat.company_id = t.company_id")
		expect(vatBranch).toContain("tc_vat.is_active = true")
		expect(vatBranch).toContain("tc_vat.tax_type = 'vatable'")
		expect(vatBranch).toContain("tc_other.is_active = true")
		expect(vatBranch).toContain("('vat_exempt', 'zero_rated', 'non_vat', 'out_of_scope')")
	})

	it("keeps incomplete sales tax configuration as an actionable invoice setup gate", async () => {
		const execute = jest.fn().mockResolvedValue([
			{
				company_profile: true,
				tax_configuration: false,
				document_series: true,
				products_services: true,
				customers: true,
				users_roles: true,
			},
		])
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const response = await GET({ user: { id: "unconfigured-tax-owner" } })
		const body = (await response.json()) as ChecklistResponse
		expect(body).toMatchObject({
			isAllComplete: false,
			requiredComplete: false,
			nextHref: "/accounting/tax-configuration",
		})
		expect(body.steps.find(step => step.id === "tax-configuration")).toMatchObject({
			complete: false,
			isRequired: true,
		})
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
			// Owner, 2026-12-18: no longer asked for.
			"tax_relief",
			"tin_issuance_date",
		])
			expect(companyGate).not.toContain(optionalReference)
		for (const operationalField of [
			"business_tax_regime",
			"vat_taxpayer_classification",
			"issuing_scope",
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
