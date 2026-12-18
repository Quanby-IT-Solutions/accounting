import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "../../modules/v1/setup/setup.service"
import { INVOICE_SETUP_REQUIREMENTS, loadSetupCompletionState } from "./setup-completion"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Readiness tests must use their mocked executor.")
	}),
}))

const incompleteRequirements = {
	companyProfile: false,
	chartOfAccounts: false,
	taxConfiguration: false,
	documentSeries: false,
	openingTrialBalance: false,
	productsServices: false,
	customers: false,
	usersRoles: false,
}

const completeRequirements = {
	companyProfile: true,
	chartOfAccounts: true,
	taxConfiguration: true,
	documentSeries: true,
	openingTrialBalance: true,
	productsServices: true,
	customers: true,
	usersRoles: true,
}

function fixture(row: Record<string, unknown> | null) {
	const execute = jest.fn().mockResolvedValue({ rows: row ? [row] : [] })
	const db = { execute } as unknown as Parameters<typeof loadSetupCompletionState>[0]
	return { db, execute }
}

function company(overrides: Record<string, unknown> = {}) {
	return {
		companyId: "company-a",
		...incompleteRequirements,
		companyMarkedComplete: false,
		checklistComplete: false,
		...overrides,
	}
}

describe("shared setup completion", () => {
	it("allows zero-VAT sales treatments to complete NON-VAT tax setup without an output VAT account", async () => {
		const { db, execute } = fixture(company(completeRequirements))
		await loadSetupCompletionState(db, { companyId: "company-a" })
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		const nonVatBranch = query.sql
			.split("CASE WHEN tc.business_tax_regime = 'non_vat' THEN")[1]
			?.split("WHEN tc.business_tax_regime = 'vat' THEN")[0]
		expect(nonVatBranch).toBeDefined()
		expect(nonVatBranch).toContain("tax.company_id = tc.id")
		expect(nonVatBranch).toContain("tax.is_active = true")
		expect(nonVatBranch).toContain("tax.tax_type IN ('non_vat', 'vat_exempt', 'out_of_scope')")
		expect(nonVatBranch).toContain("tax.rate = 0")
		expect(nonVatBranch).not.toContain("output_vat_account_id")
	})

	it("requires owned active VAT treatments without an output mapping and rejects unconfigured registration", async () => {
		const { db, execute } = fixture(company(completeRequirements))
		await loadSetupCompletionState(db, { companyId: "company-a" })
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		const vatBranch = query.sql
			.split("WHEN tc.business_tax_regime = 'vat' THEN")[1]
			?.split('AS "taxConfiguration"')[0]
		expect(vatBranch).toContain("tax.tax_type = 'vatable'")
		expect(vatBranch).toContain("tax.company_id = tc.id")
		expect(vatBranch).toContain("tax.is_active = true")
		expect(vatBranch).toContain("('vat_exempt', 'zero_rated', 'non_vat', 'out_of_scope')")
		expect(vatBranch).not.toContain("output_vat_account_id")
		expect(vatBranch).toContain("ELSE false END")
	})

	it("exposes the tax onboarding step as ready without account mappings or legacy accounting completion", async () => {
		const requirements = {
			...completeRequirements,
			chartOfAccounts: false,
			openingTrialBalance: false,
		}
		const execute = jest
			.fn()
			.mockResolvedValueOnce({ rows: [company(requirements)] })
			.mockResolvedValueOnce({ rows: [{ templateSaved: true, skippedSteps: ["tax"] }] })
		const service = Object.create(SetupService.prototype) as SetupService
		Object.defineProperty(service, "db", { value: { execute } })
		await expect(service.getState("invoice-owner")).resolves.toMatchObject({
			companyId: "company-a",
			isComplete: true,
			setupSteps: { company: true, tax: true, template: true, accounts: false, opening: false },
			skippedSteps: [],
		})
		expect(execute).toHaveBeenCalledTimes(2)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.sql).not.toContain("output_vat_account_id")
		expect(query.params).toContain("invoice-owner")
	})

	it("checks certificate facts instead of requiring separate COR and PTU numbers", async () => {
		const { db, execute } = fixture(company(completeRequirements))
		await loadSetupCompletionState(db, { companyId: "company-a" })
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		// Owner, 2026-12-18: TIN issuance date and tax relief are no longer required.
		expect(query.sql).not.toContain("tc.tin_issuance_date")
		expect(query.sql).not.toContain("tc.tax_relief")
		expect(query.sql).toContain("tc.registering_office IN ('head_office', 'branch')")
		expect(query.sql).not.toMatch(
			/NULLIF\(trim\(tc\.(?:rdo_code|bir_certificate_of_registration_no|ptu_accreditation_no)\)/
		)
	})
	it("uses system-owned software identity without requiring hidden legacy company values", async () => {
		const { db, execute } = fixture(company(completeRequirements))
		await loadSetupCompletionState(db, { companyId: "company-a" })
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.sql).toContain("FROM system_provider_profile provider")
		expect(query.sql).toContain("provider.software_name")
		expect(query.sql).toContain("provider.software_version")
		expect(query.sql).not.toMatch(/tc\.software_(?:name|version)/)
	})

	it("recognizes an already completed company when its checklist is missing or pending", async () => {
		const { db } = fixture(company({ companyMarkedComplete: true }))
		await expect(loadSetupCompletionState(db, { companyId: "company-a" })).resolves.toEqual({
			companyId: "company-a",
			isComplete: true,
			requirements: incompleteRequirements,
		})
	})

	it("recognizes a completed legacy checklist without a company completion marker", async () => {
		const { db } = fixture(company({ checklistComplete: true }))
		await expect(loadSetupCompletionState(db, { companyId: "company-a" })).resolves.toMatchObject({
			companyId: "company-a",
			isComplete: true,
		})
	})

	it("recognizes all live requirements without either completion marker", async () => {
		const { db } = fixture(company(completeRequirements))
		await expect(loadSetupCompletionState(db, { companyId: "company-a" })).resolves.toEqual({
			companyId: "company-a",
			isComplete: true,
			requirements: completeRequirements,
		})
	})

	it("completes invoice setup without requiring accounting setup or opening balances", async () => {
		const requirements = {
			...completeRequirements,
			chartOfAccounts: false,
			openingTrialBalance: false,
		}
		const { db } = fixture(company(requirements))
		await expect(loadSetupCompletionState(db, { companyId: "company-a" })).resolves.toEqual({
			companyId: "company-a",
			isComplete: true,
			requirements,
		})
	})

	it.each(INVOICE_SETUP_REQUIREMENTS)(
		"keeps genuinely incomplete setup blocked when %s is missing",
		async requirement => {
			const requirements = { ...completeRequirements, [requirement]: false }
			const { db } = fixture(company(requirements))
			await expect(loadSetupCompletionState(db, { companyId: "company-a" })).resolves.toEqual({
				companyId: "company-a",
				isComplete: false,
				requirements,
			})
		}
	)

	it("returns an incomplete state when the company does not exist", async () => {
		const { db } = fixture(null)
		await expect(loadSetupCompletionState(db, { companyId: "missing-company" })).resolves.toEqual({
			companyId: null,
			isComplete: false,
			requirements: incompleteRequirements,
		})
	})

	it("binds the requested invoice company rather than using an unrelated actor workspace", async () => {
		const { db, execute } = fixture(null)
		const companyId = "company-' OR true --"
		await loadSetupCompletionState(db, { companyId })
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.params).toContain(companyId)
		expect(query.sql).not.toContain(companyId)
		expect(query.sql).not.toContain("target_user")
	})

	it("retains the user-scoped demo company restriction for workspace setup", async () => {
		const { db, execute } = fixture(null)
		const userId = "user-a"
		await loadSetupCompletionState(db, { userId })
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.params).toContain(userId)
		expect(query.sql).toContain('FROM "users"')
		expect(query.sql).toContain("admin@quanby.com")
		expect(query.sql).toContain("quanby-company-demo")
	})
})
