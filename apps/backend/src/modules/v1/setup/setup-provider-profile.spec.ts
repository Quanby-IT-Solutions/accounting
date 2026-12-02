import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const provider = {
	softwareName: "Provider App",
	softwareVersion: "2.5.0",
	posSupplierName: "Provider Inc.",
	posSupplierTin: "000-000-000-000",
	posSupplierAddress: "Provider address",
	posSupplierAccreditationNo: "DUMMY-ACC",
	posSupplierAccreditationIssuedAt: "2026-01-01",
	posSupplierAccreditationValidUntil: "2031-01-01",
	complianceNotes: "Provider-owned notes",
}
const protectedColumns = [
	"software_name",
	"software_version",
	"pos_supplier_name",
	"pos_supplier_tin",
	"pos_supplier_address",
	"pos_supplier_accreditation_no",
	"pos_supplier_accreditation_issued_at",
	"pos_supplier_accreditation_valid_until",
	"compliance_notes",
]

function fixture(
	companyId: string | null,
	providerProfile: Record<string, unknown> | null = provider,
	certificateDetails: Record<string, unknown> = {}
) {
	const service = new SetupService()
	const dialect = new PgDialect()
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: any) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes('UPDATE "companies"')) {
			for (const [column, key] of [
				["taxpayer_type", "taxpayerType"],
				["psic_code", "psicCode"],
				["business_registration_category", "businessRegistrationCategory"],
				["business_registration_date", "businessRegistrationDate"],
				["registered_tax_types", "registeredTaxTypes"],
			]) {
				const parameter = query.sql.match(new RegExp(`"${column}" = \\$(\\d+)`))
				if (!parameter) continue
				const value = query.params[Number(parameter[1]) - 1]
				certificateDetails[key!] = key === "registeredTaxTypes" ? JSON.parse(String(value)) : value
			}
		}
		if (query.sql.includes('"isAdmin" AS "isAdmin"'))
			return { rows: [{ companyId, isAdmin: true }] }
		if (query.sql.includes("to_jsonb(c)"))
			return { rows: [{ profile: { legal_name: "Taxpayer", tin: "123-456-789-000" } }] }
		if (query.sql.includes("FROM system_provider_profile"))
			return { rows: providerProfile ? [{ ...providerProfile }] : [] }
		if (query.sql.includes('INSERT INTO "companies"')) return { rows: [{ id: "new-company" }] }
		if (query.sql.includes('"status"::text'))
			return {
				rows: [
					{
						id: companyId,
						legalName: "Taxpayer",
						status: "active",
						tinIssuanceDate: "2020-01-15",
						registeringOffice: "head_office",
						...certificateDetails,
					},
				],
			}
		return { rows: [] }
	})
	const db: { execute: typeof execute; transaction: jest.Mock; insert: jest.Mock } = {
		execute,
		transaction: jest.fn((callback: any) => callback(db)),
		insert: jest.fn(() => ({ values: jest.fn(async () => undefined) })),
	}
	Object.defineProperty(service, "db", { value: db })
	jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue(companyId)
	return { service, queries }
}

describe("locked software and supplier metadata", () => {
	it("round trips a partial COR reference row while dropping an untouched added row", async () => {
		const { service } = fixture("own-company")
		await (service as any).ensureCompanyForUser("actor", {
			registeredTaxTypes: JSON.stringify([
				{ id: "partial-row", taxType: "Client registered tax", filingFrequency: null },
				{ id: "untouched-row" },
			]),
		})
		const loaded = await service.listModuleRecords("actor", "company-profile")
		const record = loaded.records[0] as Record<string, unknown>
		expect(JSON.parse(String(record.registeredTaxTypes))).toEqual([
			{
				id: "partial-row",
				taxType: "Client registered tax",
				formType: "",
				filingStartDate: "",
				filingFrequency: "",
				filingDueDate: "",
			},
		])
	})
	it("serializes stored COR obligations for the scalar form and preserves all certificate facts", async () => {
		const registeredTaxTypes = [
			{
				id: "row-saved",
				taxType: "Client registered tax",
				formType: "EXAMPLE-1",
				filingStartDate: "2024-02-29",
				filingFrequency: "As printed",
				filingDueDate: "As printed on the certificate",
			},
		]
		const { service, queries } = fixture("own-company", provider, {
			taxpayerType: "Client entity",
			psicCode: "12345",
			businessRegistrationCategory: "Client registry",
			businessRegistrationDate: "2024-02-29",
			registeredTaxTypes,
		})
		const result = await service.listModuleRecords("actor", "company-profile")
		expect(result.records[0]).toMatchObject({
			taxpayerType: "Client entity",
			psicCode: "12345",
			businessRegistrationCategory: "Client registry",
			businessRegistrationDate: "2024-02-29",
			registeredTaxTypes: JSON.stringify(registeredTaxTypes),
		})
		const companyQuery = queries.find(query => query.sql.includes('FROM "companies"'))!
		expect(companyQuery.sql).toContain(
			'"business_registration_date"::text AS "businessRegistrationDate"'
		)
		expect(companyQuery.sql).toContain('"registered_tax_types" AS "registeredTaxTypes"')
	})
	it("returns empty optional certificate values for an existing profile without those facts", async () => {
		const { service } = fixture("own-company")
		const result = await service.listModuleRecords("actor", "company-profile")
		expect(result.records[0]).toMatchObject({
			taxpayerType: "",
			psicCode: "",
			businessRegistrationCategory: "",
			businessRegistrationDate: "",
			registeredTaxTypes: "[]",
		})
	})
	it("prefills new profiles from the provider table and ignores forged payload values", async () => {
		const { service, queries } = fixture(null)
		await (service as any).ensureCompanyForUser("actor", {
			legalName: "Taxpayer",
			tin: "123-456-789-000",
			...Object.fromEntries(Object.keys(provider).map(key => [key, `forged-${key}`])),
		})
		const insert = queries.find(query => query.sql.includes('INSERT INTO "companies"'))!
		expect(insert.params).toContain("Quanby E-Invoicing")
		expect(insert.params).toContain("Version 1")
		expect(insert.params).toContain("DUMMY-ACC")
		expect(insert.params.some(value => String(value).includes("forged-"))).toBe(false)
	})
	it("allows taxpayer edits while preserving all legacy supplier values and the provider table", async () => {
		const { service, queries } = fixture("own-company")
		await (service as any).ensureCompanyForUser("actor", {
			legalName: "Edited Taxpayer",
			ptuAccreditationNo: "TAXPAYER-PTU",
			softwareName: "Forged",
			posSupplierTin: "Forged",
			posSupplierAccreditationNo: "Forged",
			complianceNotes: "Forged",
		})
		const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
		expect(update.params).toContain("Edited Taxpayer")
		expect(update.sql).toContain('"ptu_accreditation_no" =')
		expect(update.params).toContain("TAXPAYER-PTU")
		for (const column of protectedColumns) expect(update.sql).not.toContain(`"${column}" =`)
		expect(update.params).not.toContain("Forged")
		expect(
			queries.some(query =>
				/(?:INSERT INTO|UPDATE|DELETE FROM)\s+system_provider_profile/i.test(query.sql)
			)
		).toBe(false)
	})
	it("does not treat a managed-fields-only request as a taxpayer edit", async () => {
		const { service, queries } = fixture("own-company")
		await (service as any).ensureCompanyForUser("actor", {
			softwareName: "Forged",
			softwareVersion: "Forged",
			complianceNotes: "Forged",
			posSupplierName: "Forged",
			posSupplierAccreditationNo: "Forged",
		})
		expect(
			queries.every(query => !/UPDATE|INSERT/i.test(query.sql.replace("FOR UPDATE", "")))
		).toBe(true)
	})
	it("returns fresh managed software and accreditation separately from taxpayer profile data", async () => {
		const { service, queries } = fixture("own-company")
		const result = await service.listModuleRecords("actor", "company-profile")
		expect(result.records[0]).toMatchObject({
			legalName: "Taxpayer",
			tinIssuanceDate: "2020-01-15",
			registeringOffice: "Head office",
		})
		expect(result.managedFields).toEqual({
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "Version 1",
			posSupplierAccreditationNo: "DUMMY-ACC",
		})
		const companyQuery = queries.find(query => query.sql.includes('FROM "companies"'))!
		expect(companyQuery.sql).toContain('"tin_issuance_date"::text AS "tinIssuanceDate"')
		expect(companyQuery.sql).toContain('"registering_office" AS "registeringOffice"')
		for (const column of protectedColumns) expect(companyQuery.sql).not.toContain(`"${column}"`)
		const providerQuery = queries.find(query => query.sql.includes("FROM system_provider_profile"))!
		expect(providerQuery.sql).toContain(
			'SELECT software_name AS "softwareName", software_version AS "softwareVersion"'
		)
		for (const column of protectedColumns.filter(
			column =>
				!["software_name", "software_version", "pos_supplier_accreditation_no"].includes(column)
		))
			expect(providerQuery.sql).not.toContain(column)
	})
	it("loads managed software and accreditation for a new taxpayer without creating a company", async () => {
		const { service, queries } = fixture(null)
		await expect(service.listModuleRecords("actor", "company-profile")).resolves.toEqual({
			records: [],
			managedFields: {
				softwareName: "Quanby E-Invoicing",
				softwareVersion: "Version 1",
				posSupplierAccreditationNo: "DUMMY-ACC",
			},
		})
		expect(queries).toHaveLength(1)
		expect(queries[0]!.sql).toContain("FROM system_provider_profile")
		expect(queries[0]!.sql).not.toMatch(/INSERT|UPDATE|DELETE/)
	})
	it("keeps the release identity while reloading provider accreditation", async () => {
		const currentProvider = { ...provider }
		const { service } = fixture("own-company", currentProvider)
		expect((await service.listModuleRecords("actor", "company-profile")).managedFields).toEqual({
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "Version 1",
			posSupplierAccreditationNo: "DUMMY-ACC",
		})
		currentProvider.softwareName = "Updated Provider App"
		currentProvider.softwareVersion = "3.0.0"
		currentProvider.posSupplierAccreditationNo = "UPDATED-PROVIDER-ACC"
		expect((await service.listModuleRecords("actor", "company-profile")).managedFields).toEqual({
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "Version 1",
			posSupplierAccreditationNo: "UPDATED-PROVIDER-ACC",
		})
	})
	it.each([null, "own-company"])(
		"leaves optional accreditation blank when provider configuration is missing for company %s",
		async companyId => {
			const { service } = fixture(companyId, null)
			const result = await service.listModuleRecords("actor", "company-profile")
			expect(result.managedFields).toEqual({
				softwareName: "Quanby E-Invoicing",
				softwareVersion: "Version 1",
				posSupplierAccreditationNo: "",
			})
		}
	)
	it.each([null, undefined, "", "   "])(
		"leaves optional accreditation blank when its configured value is %s",
		async accreditation => {
			const { service } = fixture("own-company", {
				...provider,
				posSupplierAccreditationNo: accreditation,
			})
			const result = await service.listModuleRecords("actor", "company-profile")
			expect(result.managedFields).toEqual({
				softwareName: "Quanby E-Invoicing",
				softwareVersion: "Version 1",
				posSupplierAccreditationNo: "",
			})
		}
	)

	it("returns the standard product name and version for Company Profile", async () => {
		const { service } = fixture("own-company", {
			...provider,
			softwareName: "Quanby Computerized Accounting System",
			softwareVersion: "1.0.0",
		})
		expect((await service.listModuleRecords("actor", "company-profile")).managedFields).toEqual({
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "Version 1",
			posSupplierAccreditationNo: "DUMMY-ACC",
		})
	})
	it.each(["QAccounting", "Quanby POS + Accounting"])(
		"normalizes legacy provider name %s without changing provider data",
		async softwareName => {
			const stored = { ...provider, softwareName, softwareVersion: " 1.0.0 " }
			const snapshot = { ...stored }
			const { service } = fixture(null, stored)
			expect((await service.listModuleRecords("actor", "company-profile")).managedFields).toEqual({
				softwareName: "Quanby E-Invoicing",
				softwareVersion: "Version 1",
				posSupplierAccreditationNo: "DUMMY-ACC",
			})
			expect(stored).toEqual(snapshot)
		}
	)
	it("uses the release identity while trimming provider-managed accreditation", async () => {
		const { service } = fixture("own-company", {
			...provider,
			softwareName: " Custom Accounting App ",
			softwareVersion: " 4.2.0 ",
			posSupplierAccreditationNo: " OWNER-ACC ",
		})
		expect((await service.listModuleRecords("actor", "company-profile")).managedFields).toEqual({
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "Version 1",
			posSupplierAccreditationNo: "OWNER-ACC",
		})
	})
	it("keeps the release identity and leaves malformed accreditation empty", async () => {
		const { service } = fixture("own-company", {
			softwareName: 123,
			softwareVersion: null,
			posSupplierAccreditationNo: undefined,
		})
		expect((await service.listModuleRecords("actor", "company-profile")).managedFields).toEqual({
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "Version 1",
			posSupplierAccreditationNo: "",
		})
	})
	it("does not load managed accreditation for unrelated modules without a company", async () => {
		const { service, queries } = fixture(null)
		await expect(service.listModuleRecords("actor", "chart-of-accounts")).resolves.toEqual({
			records: [],
		})
		expect(queries).toHaveLength(0)
	})
})
