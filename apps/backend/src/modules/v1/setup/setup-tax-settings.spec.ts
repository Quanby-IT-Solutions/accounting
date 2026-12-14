import { BadRequestException, ConflictException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
// electronic-invoicing merge (2026-12-13): these saves are audited now.
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))

// SET-4 (M18): tax configuration saves name the refused field, keep one
// active default per company, and never touch issued invoices.

const draft = {
	code: "VAT12",
	name: "VAT 12%",
	taxType: "VATable",
	rate: "12.0000",
	isDefault: "No",
	effectiveFrom: "2026-01-01",
	effectiveTo: "",
	status: "Active",
}

function fixture(
	options: {
		regime?: string
		defaults?: { id: number; code: string; isDefault?: boolean; isActive?: boolean }[]
	} = {}
) {
	const service = new SetupService()
	const dialect = new PgDialect()
	const queries: { sql: string; params: unknown[] }[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		if (query.sql.startsWith("SELECT business_tax_regime"))
			return { rows: [{ businessTaxRegime: options.regime ?? "vat" }] }
		if (/SELECT id, code, is_default/.test(query.sql))
			return {
				rows: (options.defaults ?? []).map(row => ({ isDefault: true, isActive: true, ...row })),
			}
		if (query.sql.includes("FOR UPDATE"))
			return { rows: [{ id: 4, taxType: "vatable", rate: "0.1200" }] }
		if (/UPDATE tax_configurations SET/.test(query.sql)) return { rows: [{ id: 4 }] }
		// electronic-invoicing merge (2026-12-13): a status change returns the saved row.
		if (/UPDATE "tax_configurations" SET/.test(query.sql)) return { rows: [{ id: 4 }] }
		if (/INSERT INTO "tax_configurations"/.test(query.sql)) return { rows: [{ id: 9 }] }
		return { rows: [] }
	})
	const transaction = jest.fn(async (work: (tx: { execute: typeof execute }) => unknown) =>
		work({ execute })
	)
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
	jest.spyOn(service as any, "ensureCompanyForUser").mockResolvedValue("own-company")
	jest.spyOn(service as any, "markSavedSetupStep").mockResolvedValue(undefined)
	// A locked read (SELECT ... FOR UPDATE) is not a write.
	const writes = () =>
		queries.filter(query => /\b(UPDATE|INSERT|DELETE)\b/.test(query.sql.replace(/FOR UPDATE/g, "")))
	return { service, queries, writes }
}

async function refusal(work: Promise<unknown>) {
	try {
		await work
	} catch (error) {
		return error as BadRequestException | ConflictException
	}
	throw new Error("Expected a refusal")
}

function fieldOf(error: BadRequestException | ConflictException) {
	return (error.getResponse() as { field?: string }).field
}

describe("tax configuration field refusals (SET-4)", () => {
	it.each([
		[{ isDefault: "" }, "isDefault", "Choose Yes or No for Default Tax Code."],
		[{ effectiveFrom: "2026-02-30" }, "effectiveFrom", "Effective-from date must be a valid date."],
		[
			{ effectiveTo: "2025-12-31" },
			"effectiveTo",
			"Effective-to date must be after effective-from date.",
		],
		[{ taxType: "Sales tax" }, "taxType", "Choose a valid tax treatment."],
		[{ rate: "-1" }, "rate", "Rate must be a valid non-negative percentage."],
		[{ status: "Gone" }, "status", "Choose Draft, Active, For Review, or Archived status."],
		[{ code: "" }, "code", "Code and name are required."],
		[{ name: "" }, "name", "Code and name are required."],
	])("an edit with %j names %s and keeps the message", async (change, field, message) => {
		const { service, writes } = fixture()
		const error = await refusal(service.updateRecord("tax", 4, { ...draft, ...change }, "admin"))
		expect(error).toBeInstanceOf(BadRequestException)
		expect(error.message).toBe(message)
		expect(fieldOf(error)).toBe(field)
		expect(writes()).toHaveLength(0)
	})

	it("a Non-VAT seller choosing a VAT treatment is refused on taxType", async () => {
		const { service, writes } = fixture({ regime: "non_vat" })
		const error = await refusal(service.updateRecord("tax", 4, { ...draft, rate: "0" }, "admin"))
		expect(error.message).toMatch(/^NON-VAT companies cannot configure VATable/)
		expect(fieldOf(error)).toBe("taxType")
		expect(writes()).toHaveLength(0)
	})

	it("a Non-VAT seller's non-zero rate is refused on rate", async () => {
		const { service } = fixture({ regime: "non_vat" })
		const error = await refusal(
			service.updateRecord("tax", 4, { ...draft, taxType: "Non-VAT", rate: "3" }, "admin")
		)
		expect(fieldOf(error)).toBe("rate")
	})

	it("a create names the missing code", async () => {
		const { service } = fixture()
		const error = await refusal(
			service.saveStep({ step: "tax", draft: { ...draft, code: "" } } as never, "admin")
		)
		expect(error.message).toBe("Tax code and name are required.")
		expect(fieldOf(error)).toBe("code")
	})
})

describe("one active default tax code per company (SET-4 AC1)", () => {
	it("refuses an edit that makes a second active default, writing nothing", async () => {
		const { service, writes, queries } = fixture({ defaults: [{ id: 1, code: "VAT12" }] })
		const error = await refusal(
			service.updateRecord("tax", 4, { ...draft, code: "ZR", isDefault: "Yes" }, "admin")
		)
		expect(error).toBeInstanceOf(ConflictException)
		expect(fieldOf(error)).toBe("isDefault")
		expect(writes()).toHaveLength(0)
		const check = queries.find(query => /SELECT id, code, is_default/.test(query.sql))
		expect(check?.params).toContain("own-company")
	})

	it("lets the current default stay the default", async () => {
		const { service, writes } = fixture({ defaults: [{ id: 4, code: "VAT12" }] })
		await expect(
			service.updateRecord("tax", 4, { ...draft, isDefault: "Yes" }, "admin")
		).resolves.toEqual({ ok: true })
		expect(writes()).toHaveLength(1)
	})

	it("an archived or non-default save skips the check", async () => {
		const { service, queries } = fixture({ defaults: [{ id: 1, code: "VAT12" }] })
		await service.updateRecord(
			"tax",
			4,
			{ ...draft, isDefault: "Yes", status: "Archived" },
			"admin"
		)
		await service.updateRecord("tax", 4, { ...draft, isDefault: "No" }, "admin")
		expect(queries.some(query => /SELECT id, code, is_default/.test(query.sql))).toBe(false)
	})

	it("refuses a create that makes a second active default", async () => {
		const { service, writes } = fixture({ defaults: [{ id: 1, code: "VAT12" }] })
		const error = await refusal(
			service.saveStep(
				{ step: "tax", draft: { ...draft, code: "ZR", isDefault: "Yes" } } as never,
				"admin"
			)
		)
		expect(error).toBeInstanceOf(ConflictException)
		expect(fieldOf(error)).toBe("isDefault")
		expect(writes()).toHaveLength(0)
	})
})

describe("issued invoices keep their amounts (SET-4 AC3)", () => {
	it("an edit, archive or restore writes only tax_configurations", async () => {
		const { service, writes } = fixture()
		await service.updateRecord("tax", 4, { ...draft, rate: "10" }, "admin")
		await service.updateRecordStatus("tax", 4, "Archived", "admin")
		await service.updateRecordStatus("tax", 4, "Active", "admin")
		for (const query of writes()) {
			expect(query.sql).toMatch(/tax_configurations/)
			expect(query.sql).not.toMatch(/sales_invoice/)
		}
	})
})
