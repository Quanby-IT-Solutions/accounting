import { BadRequestException, ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { GET as getCatalog } from "../workspace-data/products-services"
import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: false, branchSeries: false })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

const basicProfile = {
	legalName: "RBE Demo",
	tradeName: "RBE Demo",
	tin: "000-000-707-00000",
	branchCode: "00000",
	registeringOffice: "Head office",
	businessAddress: "Demo Address",
	zipCode: "4500",
	registeredEmail: "owner@example.test",
	registeredPhone: "09170000000",
	issuingScope: "Goods",
	businessTaxRegime: "vat",
	vatTaxpayerClassification: "small",
}

function setupFixture(initial: string | null = null, isAdmin = true) {
	const service = new SetupService()
	let stored: unknown = initial
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		if (query.sql.includes('"isAdmin" AS "isAdmin"'))
			return { rows: [{ companyId: "company-a", isAdmin }] }
		if (query.sql.includes("to_jsonb(c)")) return { rows: [{ profile: {} }] }
		if (query.sql.includes("FROM system_provider_profile")) return { rows: [{}] }
		if (query.sql.includes("FROM audit_logs")) {
			expect(query.params).toContain("company-a")
			return { rows: [{ rbeTaxRegime: stored }] }
		}
		if (query.sql.includes('AS "businessTaxRegime"') && query.sql.includes('FROM "companies"'))
			return { rows: [{ id: "company-a", businessTaxRegime: "vat" }] }
		if (query.sql.includes('c.issuing_scope AS "issuingScope"'))
			return { rows: [{ id: "company-a", issuingScope: "goods_only" }] }
		if (query.sql.includes('AS "companyId"') && query.sql.includes('FROM "users"'))
			return { rows: [{ companyId: "company-a" }] }
		return { rows: [] }
	})
	const tx = { execute }
	const db = {
		execute,
		transaction: jest.fn(async (work: (connection: typeof tx) => unknown) => work(tx)),
	}
	Object.defineProperty(service, "db", { value: db })
	jest.mocked(createDBClient).mockReturnValue(db as never)
	jest
		.mocked(recordWorkspaceAudit)
		.mockReset()
		.mockImplementation(async (writer, input) => {
			if (input.module !== "company-profile") return null
			expect(writer).toBe(tx)
			stored = input.newValues?.rbeTaxRegime
			return 1
		})
	const save = (draft: Record<string, unknown>) =>
		service.saveStep({ step: "company", draft: { ...basicProfile, ...draft } }, "owner")
	return { service, save, execute }
}

describe("company RBE tax registration", () => {
	it.each([null, ""])("persists, preserves omission and explicitly clears with %j", async clear => {
		const { service, save } = setupFixture()
		const load = () => service.listModuleRecords("owner", "company-profile")
		await save({ rbeTaxRegime: "rbe_edr" })
		expect(await load()).toMatchObject({ records: [{ rbeTaxRegime: "rbe_edr" }] })
		await save({ tradeName: "Updated by older client" })
		expect(await load()).toMatchObject({ records: [{ rbeTaxRegime: "rbe_edr" }] })
		await save({ rbeTaxRegime: clear })
		expect(await load()).toMatchObject({ records: [{ rbeTaxRegime: "" }] })
		expect(recordWorkspaceAudit).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({
				oldValues: expect.objectContaining({ rbeTaxRegime: "rbe_edr" }),
				newValues: expect.objectContaining({ rbeTaxRegime: null }),
			})
		)
	})

	it.each([
		{ rbeTaxRegime: "unrecognized" },
		{ rbeTaxRegime: "rbe_ith", businessTaxRegime: "non_vat" },
		{ rbeTaxRegime: "rbe_edr", businessTaxRegime: "non_vat" },
	])("refuses invalid registration: %j", async draft => {
		const { save } = setupFixture()
		await expect(save(draft)).rejects.toBeInstanceOf(BadRequestException)
		expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	})

	it("refuses downgrading VAT registration while preserving a VAT-only RBE regime", async () => {
		const { save } = setupFixture("rbe_ith")
		await expect(save({ businessTaxRegime: "non_vat" })).rejects.toBeInstanceOf(BadRequestException)
	})

	it.each(["rbe_scit", "rbe_gie"])("allows %s alongside Non-VAT", async rbeTaxRegime => {
		const { save } = setupFixture()
		await expect(save({ rbeTaxRegime, businessTaxRegime: "non_vat" })).resolves.toMatchObject({
			ok: true,
		})
	})

	it("refuses changes from a non-administrator before loading company profile settings", async () => {
		const { save, execute } = setupFixture(null, false)
		await expect(save({ rbeTaxRegime: "rbe_scit" })).rejects.toBeInstanceOf(ForbiddenException)
		expect(execute).toHaveBeenCalledTimes(1)
	})

	it("shares settings with invoice-authorized catalog readers only", async () => {
		setupFixture("rbe_scit")
		const session = { user: { id: "owner" } }
		expect(await (await getCatalog(session)).json()).not.toHaveProperty("rbeTaxRegime")
		expect(await (await getCatalog(session, true)).json()).toMatchObject({
			rbeTaxRegime: "rbe_scit",
		})
	})
})
