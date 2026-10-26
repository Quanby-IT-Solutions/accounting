import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const requirements = {
	companyProfile: false,
	chartOfAccounts: false,
	taxConfiguration: false,
	documentSeries: false,
	openingTrialBalance: false,
	productsServices: false,
	customers: false,
	usersRoles: true,
}

const validCompanyProfile = {
	legalName: "Client Registered Company",
	tradeName: "Client Trading",
	tin: "123-456-789-000",
	branchCode: "00000",
	rdoCode: "043",
	birCertificateOfRegistrationNo: "CLIENT-COR",
	ptuAccreditationNo: "CLIENT-PTU",
	businessAddress: "Client registered address",
	zipCode: "1605",
	registeredEmail: "client@example.test",
	registeredPhone: "+63 900 000 0000",
	issuingScope: "Goods",
	dtiPsicDescriptor: "Client business activity",
	businessTaxRegime: "Non-VAT",
	vatTaxpayerClassification: "micro",
	taxRelief: "no",
}

function fixture(
	options: {
		companyId?: string | null
		isAdmin?: boolean
		finishedAt?: Date
		skippedSteps?: string[]
		templateSaved?: boolean
	} = {}
) {
	const service = new SetupService()
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: any) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes('"isAdmin" AS "isAdmin"'))
			return { rows: [{ companyId: options.companyId ?? null, isAdmin: options.isAdmin ?? true }] }
		if (query.sql.includes("to_jsonb(c)"))
			return {
				rows: [
					{
						profile: {
							legal_name: "Existing Company",
							tin: "123-456-789-000",
							registered_email: "existing@example.com",
						},
					},
				],
			}
		if (query.sql.includes("FROM system_provider_profile"))
			return {
				rows: [
					{
						softwareName: "QAcctg",
						softwareVersion: "1.0",
						posSupplierAccreditationIssuedAt: "2026-01-01",
						posSupplierAccreditationValidUntil: "2031-01-01",
					},
				],
			}
		if (query.sql.includes('INSERT INTO "companies"')) return { rows: [{ id: "private-company" }] }
		if (query.sql.includes('AS "templateSaved"')) return { rows: [{ ...options }] }
		return { rows: [] }
	})
	const db: { execute: typeof execute; transaction: jest.Mock } = {
		execute,
		transaction: jest.fn((callback: any) => callback(db)),
	}
	Object.defineProperty(service, "db", { value: db })
	jest.spyOn(service as any, "loadSetupCompletionState").mockResolvedValue({
		companyId: options.companyId ?? "private-company",
		isComplete: false,
		requirements,
	})
	return { service, queries, execute }
}

describe("company onboarding progress", () => {
	it.each(["company", "accounts", "tax", "template", "opening"])(
		"skips %s without marking financial setup complete",
		async step => {
			const { service, queries } = fixture({ companyId: "company-a" })
			await service.skipStep(step, "owner")
			const writes = queries.filter(query =>
				/INSERT|UPDATE/.test(query.sql.replace("FOR UPDATE", ""))
			)
			expect(writes).toHaveLength(1)
			expect(writes[0]!.sql).toContain("INSERT INTO company_onboarding_progress")
			expect(writes[0]!.params).toEqual(expect.arrayContaining(["company-a", step, "owner"]))
			expect(writes[0]!.sql).not.toContain("setup_completed_at")
		}
	)
	it.each([undefined, "unknown", {}, ["company"]])(
		"rejects invalid steps before any database operation",
		async step => {
			const { service, execute } = fixture()
			await expect(service.skipStep(step, "owner")).rejects.toBeInstanceOf(BadRequestException)
			expect(execute).not.toHaveBeenCalled()
		}
	)
	it("finishes navigation while leaving incomplete posting requirements intact", async () => {
		const { service, queries } = fixture({ companyId: "company-a", finishedAt: new Date() })
		await expect(service.finishOnboarding("owner")).resolves.toMatchObject({
			onboardingFinished: true,
			isComplete: false,
			redirectTo: "/dashboard",
			requirements,
		})
		expect(queries.some(query => query.sql.includes('UPDATE "companies"'))).toBe(false)
		expect(queries.some(query => query.sql.includes("INSERT INTO setup_checklist"))).toBe(false)
	})
	it("provisions an unsaved private company without fabricated taxpayer details or financial records", async () => {
		const { service, queries } = fixture()
		await service.skipStep("company", "owner")
		const insert = queries.find(query => query.sql.includes('INSERT INTO "companies"'))!
		expect(insert.params).toContain("")
		expect(insert.params.some(value => String(value).startsWith("PENDING:"))).toBe(true)
		expect(insert.params).not.toContain("small")
		expect(insert.params).not.toContain("no")
		expect(
			insert.params.some(
				value => String(value).includes("Setup Company") || String(value).includes("BIR-2303-SETUP")
			)
		).toBe(false)
		expect(
			queries.some(query =>
				/INSERT INTO\s+(?:chart_of_accounts|tax_configurations|customers|products_services|document_series)/i.test(
					query.sql
				)
			)
		).toBe(false)
	})
	it("rejects an empty Company Profile save without provisioning or marking the step saved", async () => {
		const { service, queries } = fixture()
		await expect(service.saveStep({ step: "company", draft: {} }, "owner")).rejects.toBeInstanceOf(
			BadRequestException
		)
		expect(queries.every(query => !/INSERT|UPDATE/.test(query.sql.replace("FOR UPDATE", "")))).toBe(
			true
		)
	})
	it.each([
		["Draft", "active"],
		["Archived", "inactive"],
	])("saving real company details with %s status persists %s", async (status, savedStatus) => {
		const { service, queries } = fixture({ companyId: "company-a" })
		await service.saveStep({ step: "company", draft: { ...validCompanyProfile, status } }, "owner")
		const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
		expect(update.params).toContain(savedStatus)
		expect(update.params).toContain(validCompanyProfile.legalName)
	})
	it.each([{ code: "23505" }, { cause: { code: "23505" } }])(
		"returns a usable conflict for a duplicate TIN instead of a server error",
		async error => {
			const { service } = fixture({ companyId: "company-a" })
			const db = (service as any).db
			db.transaction.mockRejectedValueOnce(error)
			await expect(
				(service as any).ensureCompanyForUser("owner", { tin: "123-456-789-000" })
			).rejects.toBeInstanceOf(ConflictException)
		}
	)
	it("prevents accountants from creating or editing their company identity", async () => {
		const { service } = fixture({ isAdmin: false })
		await expect(service.skipStep("company", "accountant")).rejects.toBeInstanceOf(
			ForbiddenException
		)
		const assigned = fixture({ companyId: "company-a", isAdmin: false })
		await expect(
			assigned.service.saveStep({ step: "company", draft: { legalName: "Forged" } }, "accountant")
		).rejects.toBeInstanceOf(ForbiddenException)
		await expect(assigned.service.skipStep("tax", "accountant")).rejects.toBeInstanceOf(
			ForbiddenException
		)
		await expect(assigned.service.finishOnboarding("accountant")).rejects.toBeInstanceOf(
			ForbiddenException
		)
		await expect(
			assigned.service.saveStep({ step: "company", draft: {} }, "accountant")
		).rejects.toBeInstanceOf(ForbiddenException)
	})
	it("retains omitted saved profile fields when an admin edits one field", async () => {
		const { service, queries } = fixture({ companyId: "company-a" })
		await (service as any).ensureCompanyForUser("owner", { legalName: "Changed name" })
		const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
		expect(update.params).toEqual(
			expect.arrayContaining(["Changed name", "123-456-789-000", "existing@example.com"])
		)
	})
	it("GET state reports saved templates and excludes skips once the step has saved data", async () => {
		const { service, queries } = fixture({
			companyId: "company-a",
			skippedSteps: ["company", "template"],
			templateSaved: true,
		})
		await expect(service.getState("owner")).resolves.toMatchObject({
			onboardingFinished: false,
			setupSteps: { company: false, template: true },
			skippedSteps: ["company"],
		})
		expect(queries.every(query => !/INSERT|UPDATE|DELETE/.test(query.sql))).toBe(true)
	})
	it("returns an empty opening preview for a user without a saved company", async () => {
		const { service, execute } = fixture()
		jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue(null)
		await expect(service.getOpeningBalances("owner")).resolves.toEqual({
			accounts: [],
			rows: [],
			savedAt: null,
		})
		expect(execute).not.toHaveBeenCalled()
	})
})
