import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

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
	tin: "123-456-789-00000",
	branchCode: "00000",
	tinIssuanceDate: "2020-01-15",
	registeringOffice: "Head office",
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
		quanbyBirAdmin?: boolean
		registeredTaxTypes?: unknown
		certificateDetails?: Record<string, unknown>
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
							tin_issuance_date: "2020-01-15",
							registering_office: "branch",
							...options.certificateDetails,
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
	it("omits old accounting skips from invoice onboarding without rewriting saved progress", async () => {
		const { service, queries } = fixture({
			companyId: "company-a",
			skippedSteps: ["accounts", "opening", "tax"],
		})
		await expect(service.getState("owner")).resolves.toMatchObject({ skippedSteps: ["tax"] })
		expect(queries.every(query => !/INSERT|UPDATE/.test(query.sql))).toBe(true)
	})

	it.each(["company", "tax", "template"])(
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
	it.each([undefined, "unknown", "accounts", "opening", {}, ["company"]])(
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
			redirectTo: "/accounting/sales-invoice",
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
			expect.arrayContaining([
				"Changed name",
				"123-456-789-000",
				"existing@example.com",
				"2020-01-15",
				"branch",
			])
		)
	})
	it("saves the minimal required profile without COR tax references or optional permit numbers", async () => {
		const { service, queries } = fixture()
		const draft: Record<string, unknown> = { ...validCompanyProfile }
		for (const key of [
			"dtiPsicDescriptor",
			"rdoCode",
			"birCertificateOfRegistrationNo",
			"ptuAccreditationNo",
		])
			delete draft[key]
		await expect(service.saveStep({ step: "company", draft }, "owner")).resolves.toBeDefined()
		const insert = queries.find(query => query.sql.includes('INSERT INTO "companies"'))!
		expect(insert.params).toEqual(
			expect.arrayContaining(["non_vat", "micro", "no", "goods_only", "[]"])
		)
	})
	it("preserves saved COR facts and structured obligations during an unrelated partial edit", async () => {
		const registeredTaxTypes = [
			{
				id: "row-saved",
				taxType: "Client tax type",
				formType: "EXAMPLE-1",
				filingStartDate: "2024-02-29",
				filingFrequency: "Quarterly as printed",
				filingDueDate: "Deadline copied from certificate",
			},
		]
		const { service, queries } = fixture({
			companyId: "company-a",
			certificateDetails: {
				taxpayer_type: "Client entity type",
				psic_code: "12345",
				business_registration_category: "Client registration category",
				business_registration_date: "2020-01-15",
				registered_tax_types: registeredTaxTypes,
			},
		})
		await (service as any).ensureCompanyForUser("owner", { legalName: "Edited taxpayer" })
		const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
		expect(update.params).toEqual(
			expect.arrayContaining([
				"Client entity type",
				"12345",
				"Client registration category",
				"2020-01-15",
				JSON.stringify(registeredTaxTypes),
			])
		)
	})
	it.each([null, "company-a"])(
		"persists optional COR metadata and structured rows for company %s without deriving VAT registration",
		async companyId => {
			const registeredTaxTypes = [
				{
					id: "row-entered",
					taxType: "Client registered tax",
					formType: "EXAMPLE-1",
					filingStartDate: "2024-02-29",
					filingFrequency: "As printed",
					filingDueDate: "As printed on the COR",
				},
			]
			const { service, queries } = fixture({ companyId })
			await service.saveStep(
				{
					step: "company",
					draft: {
						...validCompanyProfile,
						taxpayerType: "Client entity",
						psicCode: "12345",
						businessRegistrationCategory: "Client registry",
						businessRegistrationDate: "2024-02-29",
						registeredTaxTypes: JSON.stringify(registeredTaxTypes),
					},
				},
				"owner"
			)
			const write = queries.find(query =>
				query.sql.includes(companyId ? 'UPDATE "companies"' : 'INSERT INTO "companies"')
			)!
			for (const column of [
				"taxpayer_type",
				"psic_code",
				"business_registration_category",
				"business_registration_date",
				"registered_tax_types",
			])
				expect(write.sql).toContain(`"${column}"`)
			expect(write.params).toEqual(
				expect.arrayContaining([
					"Client entity",
					"12345",
					"Client registry",
					"2024-02-29",
					JSON.stringify(registeredTaxTypes),
					"non_vat",
				])
			)
		}
	)
	it("allows explicit clearing of saved optional certificate details", async () => {
		const { service, queries } = fixture({
			companyId: "company-a",
			certificateDetails: {
				taxpayer_type: "Existing type",
				psic_code: "12345",
				business_registration_category: "Existing registry",
				business_registration_date: "2020-01-15",
				registered_tax_types: [{ id: "old-row" }],
			},
		})
		await (service as any).ensureCompanyForUser("owner", {
			taxpayerType: "",
			psicCode: "",
			businessRegistrationCategory: "",
			businessRegistrationDate: "",
			registeredTaxTypes: "[]",
		})
		const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
		for (const column of [
			"taxpayer_type",
			"psic_code",
			"business_registration_category",
			"business_registration_date",
		]) {
			const parameter = update.sql.match(new RegExp(`"${column}" = \\$(\\d+)`))!
			expect(update.params[Number(parameter[1]) - 1]).toBeNull()
		}
		expect(update.params).toContain("[]")
		expect(update.params).not.toContain("Existing type")
	})
	it("rejects malformed certificate rows on a partial edit before writing", async () => {
		const { service, queries } = fixture({ companyId: "company-a" })
		await expect(
			(service as any).ensureCompanyForUser("owner", { registeredTaxTypes: "{malformed" })
		).rejects.toBeInstanceOf(BadRequestException)
		expect(
			queries.some(query => /UPDATE "companies"|INSERT INTO "companies"/.test(query.sql))
		).toBe(false)
	})
	it.each([
		["Head office", "head_office"],
		["Branch", "branch"],
	])(
		"persists the certificate date and %s registering office on profile save",
		async (registeringOffice, storedOffice) => {
			const { service, queries } = fixture({ companyId: "company-a" })
			await service.saveStep(
				{
					step: "company",
					draft: {
						...validCompanyProfile,
						registeringOffice,
						rdoCode: "",
						birCertificateOfRegistrationNo: "",
						ptuAccreditationNo: "",
					},
				},
				"owner"
			)
			const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
			expect(update.sql).toContain('"tin_issuance_date" =')
			expect(update.sql).toContain('"registering_office" =')
			expect(update.params).toEqual(
				expect.arrayContaining(["2020-01-15", storedOffice, "company-a"])
			)
		}
	)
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
			status: null,
		})
		expect(execute).not.toHaveBeenCalled()
	})
})

describe("company registered forms in setup state", () => {
	it("returns only the assigned company's saved form codes", async () => {
		const a = fixture({
			companyId: "company-a",
			registeredTaxTypes: [{ formType: " 2550Q " }, { formType: "0619-E" }, null, { formType: 42 }],
		})
		const b = fixture({ companyId: "company-b", registeredTaxTypes: [{ formType: "2551Q" }] })
		expect((await a.service.getState("owner-a")).registeredBirForms).toEqual(["2550Q", "0619-E"])
		expect((await b.service.getState("owner-b")).registeredBirForms).toEqual(["2551Q"])
		expect(a.queries[0]!.params).toContain("company-a")
		expect(b.queries[0]!.params).toContain("company-b")
		expect(
			[...a.queries, ...b.queries].every(query => !/INSERT|UPDATE|DELETE/.test(query.sql))
		).toBe(true)
	})
	it("returns no forms without an assigned company", async () => {
		const { service, execute } = fixture()
		jest
			.spyOn(service as any, "loadSetupCompletionState")
			.mockResolvedValue({ companyId: null, isComplete: false, requirements })
		expect((await service.getState("unassigned")).registeredBirForms).toEqual([])
		expect(execute).not.toHaveBeenCalled()
	})
	it.each([undefined, null, {}, "invalid"])(
		"fails closed for malformed saved registrations %p",
		async registeredTaxTypes => {
			const { service } = fixture({ companyId: "company-a", registeredTaxTypes })
			expect((await service.getState("owner")).registeredBirForms).toEqual([])
		}
	)
})

test("platform administrator receives all forms without changing company registrations", async () => {
	const previous = process.env.PLATFORM_ADMIN_USER_IDS
	process.env.PLATFORM_ADMIN_USER_IDS = "platform-test"
	try {
		const { service, queries } = fixture({ companyId: "company-a", registeredTaxTypes: [] })
		expect((await service.getState("platform-test")).registeredBirForms).toHaveLength(21)
		expect((await service.getState("company-admin")).registeredBirForms).toEqual([])
		expect(queries.every(query => !/INSERT|UPDATE|DELETE/.test(query.sql))).toBe(true)
	} finally {
		if (previous === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
		else process.env.PLATFORM_ADMIN_USER_IDS = previous
	}
})

test("verified Quanby admin gets all sidebar forms with an empty COR list", async () => {
	const { service, queries } = fixture({
		companyId: "company-a",
		registeredTaxTypes: [],
		quanbyBirAdmin: true,
	})
	expect((await service.getState("quanby-user")).registeredBirForms).toHaveLength(21)
	expect(queries[0]!.params).toContain("quanby-user")
	expect(queries[0]!.sql).toContain('a."isAdmin" = true')
	expect(queries[0]!.sql).toContain("admin@quanby.com")
})
