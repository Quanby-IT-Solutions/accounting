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

function fixture(companyId: string | null) {
	const service = new SetupService()
	const dialect = new PgDialect()
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: any) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes('"isAdmin" AS "isAdmin"'))
			return { rows: [{ companyId, isAdmin: true }] }
		if (query.sql.includes("to_jsonb(c)"))
			return { rows: [{ profile: { legal_name: "Taxpayer", tin: "123-456-789-000" } }] }
		if (query.sql.includes("FROM system_provider_profile")) return { rows: [{ ...provider }] }
		if (query.sql.includes('INSERT INTO "companies"')) return { rows: [{ id: "new-company" }] }
		if (query.sql.includes('"status"::text'))
			return { rows: [{ id: companyId, legalName: "Taxpayer", status: "active" }] }
		return { rows: [] }
	})
	const db: { execute: typeof execute; transaction: jest.Mock } = {
		execute,
		transaction: jest.fn((callback: any) => callback(db)),
	}
	Object.defineProperty(service, "db", { value: db })
	jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue(companyId)
	return { service, queries }
}

describe("locked software and supplier metadata", () => {
	it("prefills new profiles from the provider table and ignores forged payload values", async () => {
		const { service, queries } = fixture(null)
		await (service as any).ensureCompanyForUser("actor", {
			legalName: "Taxpayer",
			tin: "123-456-789-000",
			...Object.fromEntries(Object.keys(provider).map(key => [key, `forged-${key}`])),
		})
		const insert = queries.find(query => query.sql.includes('INSERT INTO "companies"'))!
		expect(insert.params).toContain("Provider App")
		expect(insert.params).toContain("2.5.0")
		expect(insert.params).toContain("DUMMY-ACC")
		expect(insert.params.some(value => String(value).includes("forged-"))).toBe(false)
	})
	it("allows taxpayer edits while preserving all legacy supplier values and the provider table", async () => {
		const { service, queries } = fixture("own-company")
		await (service as any).ensureCompanyForUser("actor", {
			legalName: "Edited Taxpayer",
			softwareName: "Forged",
			posSupplierTin: "Forged",
			complianceNotes: "Forged",
		})
		const update = queries.find(query => query.sql.includes('UPDATE "companies"'))!
		expect(update.params).toContain("Edited Taxpayer")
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
		})
		expect(
			queries.every(query => !/UPDATE|INSERT/i.test(query.sql.replace("FOR UPDATE", "")))
		).toBe(true)
	})
	it("omits all provider data from the company-profile response query", async () => {
		const { service, queries } = fixture("own-company")
		const result = await service.listModuleRecords("actor", "company-profile")
		expect(result.records[0]).toMatchObject({ legalName: "Taxpayer" })
		for (const column of protectedColumns) expect(queries[0]!.sql).not.toContain(`"${column}"`)
	})
})
