import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/workspace-context", () => ({
	getWorkspaceActor: jest.fn(() => ({ id: "owner", companyId: "company-a", isAdmin: true })),
}))

// M1 (SET-4): every successful tax code change writes one audit row.
// Since the electronic-invoicing merge (2026-12-13) the row is upstream's
// (`auditTaxConfiguration`), written in the same transaction as the change.
function fixture({ existing = true }: { existing?: boolean } = {}) {
	const service = new SetupService()
	let record: Record<string, unknown> | null = !existing
		? null
		: {
				id: 3,
				code: "VAT12",
				name: "VAT 12%",
				taxType: "vatable",
				rate: "0.12",
				status: "active",
			}
	const execute = jest.fn(async (statement: any) => {
		const { sql, params } = new PgDialect().sqlToQuery(statement)
		if (sql.trim().startsWith("SELECT") && sql.includes('AS "outputVatAccountId"'))
			return { rows: record ? [{ ...record }] : [] }
		if (sql.includes("business_tax_regime")) return { rows: [{ businessTaxRegime: "vat" }] }
		if (sql.includes("UPDATE tax_configurations SET")) {
			record = { ...record, name: "Renamed" }
			return { rows: [{ ...record }] }
		}
		if (sql.includes('UPDATE "tax_configurations"')) {
			record = { ...record, status: params[1] }
			return { rows: [{ ...record }] }
		}
		if (sql.includes('DELETE FROM "tax_configurations"')) {
			const deleted = record
			record = null
			return { rows: deleted ? [deleted] : [] }
		}
		if (sql.includes('INSERT INTO "tax_configurations"')) {
			// The setup tax step only inserts: an existing code returns no row.
			if (record) return { rows: [] }
			record = {
				id: 3,
				code: "VAT12",
				name: "Renamed",
				taxType: "vatable",
				rate: "0.12",
				status: "active",
			}
			return { rows: [{ ...record }] }
		}
		if (sql.includes("FOR UPDATE")) return { rows: record ? [{ ...record }] : [] }
		return { rows: [] }
	})
	const db: any = { execute, transaction: jest.fn((work: any) => work(db)) }
	Object.defineProperty(service, "db", { value: db })
	jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("company-a")
	jest.spyOn(service as any, "ensureCompanyForUser").mockResolvedValue("company-a")
	jest.spyOn(service as any, "markSavedSetupStep").mockResolvedValue(undefined)
	return service
}

const draft = {
	code: "VAT12",
	name: "Renamed",
	taxType: "VATable",
	rate: "12",
	effectiveFrom: "2026-01-01",
	isDefault: "No",
}
const audits = () => jest.mocked(recordWorkspaceAudit).mock.calls.map(call => call[1])

describe("tax code audit trail", () => {
	beforeEach(() => jest.clearAllMocks())

	it("records an edit with the values before and after", async () => {
		await fixture().updateRecord("tax", 3, draft, "owner")
		expect(audits()).toEqual([
			expect.objectContaining({
				action: "update",
				entityName: "tax_configuration",
				entityId: "3",
				companyId: "company-a",
				userId: "owner",
				oldValues: expect.objectContaining({ name: "VAT 12%" }),
				newValues: expect.objectContaining({ name: "Renamed" }),
			}),
		])
	})

	it.each([
		["Archived", "Updated tax configuration VAT12", "archived"],
		["Active", "Updated tax configuration VAT12", "active"],
	])("records a status change to %s", async (status, activity, saved) => {
		await fixture().updateRecordStatus("tax", 3, status, "owner")
		expect(audits()).toEqual([
			expect.objectContaining({
				action: "update",
				activity,
				oldValues: expect.objectContaining({ code: "VAT12" }),
				newValues: expect.objectContaining({ status: saved }),
			}),
		])
	})

	it("records a delete with the values it had", async () => {
		await fixture().deleteRecord("tax", 3, "owner")
		expect(audits()).toEqual([
			expect.objectContaining({
				action: "delete",
				oldValues: expect.objectContaining({ code: "VAT12" }),
				newValues: null,
			}),
		])
	})

	it("records a create when the setup tax step inserts a new code", async () => {
		await fixture({ existing: false }).saveStep({ step: "tax", draft }, "owner")
		expect(audits()).toEqual([
			expect.objectContaining({
				action: "create",
				activity: "Created tax configuration VAT12",
				oldValues: null,
				newValues: expect.objectContaining({ code: "VAT12" }),
			}),
		])
	})

	it("refuses the setup tax step for an existing code and records nothing", async () => {
		await expect(fixture().saveStep({ step: "tax", draft }, "owner")).rejects.toMatchObject({
			status: 409,
		})
		expect(audits()).toEqual([])
	})

	it("records nothing for a refused change", async () => {
		await expect(fixture().deleteRecord("tax", 0, "owner")).rejects.toThrow()
		expect(audits()).toEqual([])
	})
})
