import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
const audit = jest.mocked(recordWorkspaceAudit)

beforeEach(() => audit.mockReset().mockResolvedValue(1))

const storedColumns: Record<string, string> = {
	id: "id",
	company_id: "companyId",
	code: "code",
	name: "name",
	tax_type: "taxType",
	rate: "rate",
	output_vat_account_id: "outputVatAccountId",
	is_default: "isDefault",
	is_active: "isActive",
	status: "status",
	effective_from: "effectiveFrom",
	effective_to: "effectiveTo",
	discount_vat_rule: "discountVatRule",
	tax_notes: "taxNotes",
	bir_payment_tax_type_code: "birPaymentTaxTypeCode",
	bir_payment_atc: "birPaymentAtc",
}

const editedDraft = {
	code: "UPDATED-TAX",
	name: "Updated rule",
	taxType: "Non-VAT",
	rate: "0.5000",
	outputVatAccount: "2105 - Updated output account",
	isDefault: "Yes",
	effectiveFrom: "2026-07-01",
	effectiveTo: "2026-12-31",
	discountVatRule: "Updated discount treatment",
	taxNotes: "Updated notes",
	birPaymentTaxTypeCode: "PT",
	birPaymentAtc: "PT010",
}

function fixture(overrides: Record<string, unknown> = {}, businessTaxRegime = "vat") {
	const service = new SetupService()
	const record: Record<string, unknown> = {
		id: 4,
		companyId: "own-company",
		code: "ORIGINAL",
		name: "Original rule",
		taxType: "vatable",
		rate: "0.1200",
		outputVatAccountId: 21,
		isDefault: false,
		isActive: true,
		status: null,
		effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
		effectiveTo: null,
		discountVatRule: "Original discount treatment",
		taxNotes: "Original notes",
		birPaymentTaxTypeCode: "VAT",
		birPaymentAtc: "VT010",
		...overrides,
	}
	const accounts = [
		{ id: 21, companyId: "own-company", code: "2100", name: "Output VAT Payable" },
		{ id: 25, companyId: "own-company", code: "2105", name: "Updated output account" },
		{ id: 99, companyId: "other-company", code: "2999", name: "Other company's account" },
	]
	const dialect = new PgDialect()
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		if (query.sql.startsWith("SELECT business_tax_regime")) return { rows: [{ businessTaxRegime }] }
		if (query.sql.startsWith("SELECT id FROM chart_of_accounts")) {
			return {
				rows: accounts.filter(
					account => account.companyId === query.params[0] && account.code === query.params[1]
				),
			}
		}
		if (/UPDATE\s+"?tax_configurations"?\s+SET/.test(query.sql)) {
			const where = query.sql.split("WHERE")[1] ?? ""
			for (const column of ["id", "company_id"]) {
				const match = where.match(new RegExp(`${column} = \\$(\\d+)`))
				if (match && query.params[Number(match[1]) - 1] !== record[storedColumns[column]!])
					return { rows: [] }
			}
			for (const match of query.sql.split("WHERE")[0]!.matchAll(/(\w+) = \$(\d+)/g)) {
				const key = storedColumns[match[1]!]
				if (key) record[key] = query.params[Number(match[2]) - 1]
			}
			for (const match of query.sql
				.split("WHERE")[0]!
				.matchAll(/(\w+) = CASE WHEN \$(\d+) THEN \$(\d+) ELSE \1 END/g)) {
				const key = storedColumns[match[1]!]
				if (key && query.params[Number(match[2]) - 1])
					record[key] = query.params[Number(match[3]) - 1]
			}
			return { rows: query.sql.includes("RETURNING") ? [{ ...record }] : [] }
		}
		if (query.sql.includes("FOR UPDATE")) {
			return {
				rows:
					query.params[0] === record.id && query.params[1] === record.companyId
						? [{ ...record, isSystemRequired: false }]
						: [],
			}
		}
		if (query.sql.includes('INSERT INTO "tax_configurations"')) {
			const insert = query.sql.match(
				/INSERT INTO "tax_configurations"\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)\s*ON CONFLICT/
			)
			if (!insert) throw new Error("Unexpected tax insert")
			const columns = insert[1]!.split(",").map(column => column.trim().replaceAll('"', ""))
			const values = insert[2]!.split(",")
			columns.forEach((column, index) => {
				const key = storedColumns[column]
				const parameter = values[index]?.match(/\$(\d+)/)
				const retention = query.sql.match(new RegExp(`"${column}" = CASE\\s+WHEN \\$(\\d+) THEN`))
				if (retention && query.params[Number(retention[1]) - 1] === true) return
				if (key && parameter) record[key] = query.params[Number(parameter[1]) - 1]
			})
			return { rows: [{ ...record }] }
		}
		const account = accounts.find(
			item => item.id === record.outputVatAccountId && item.companyId === record.companyId
		)
		return {
			rows: query.params.includes(record.companyId)
				? [{ ...record, outputVatAccount: account ? `${account.code} - ${account.name}` : null }]
				: [],
		}
	})
	const transaction = jest.fn(async (work: (tx: { execute: typeof execute }) => Promise<void>) => {
		const previous = { ...record }
		try {
			return await work({ execute })
		} catch (error) {
			Object.assign(record, previous)
			throw error
		}
	})
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	const getCompany = jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
	return { service, record, execute, queries, getCompany }
}

describe("persisted tax configuration edits", () => {
	it("records the actor and before and after tax rules as part of the tax update", async () => {
		const { service, execute } = fixture()
		await service.updateRecord("tax", 4, { ...editedDraft, status: "Active" }, "actor")
		expect(audit).toHaveBeenCalledWith(
			{ execute },
			expect.objectContaining({
				companyId: "own-company",
				userId: "actor",
				entityId: "4",
				action: "update",
				oldValues: expect.objectContaining({ code: "ORIGINAL", rate: "0.1200" }),
				newValues: expect.objectContaining({ code: "UPDATED-TAX", rate: "0.0050" }),
			})
		)
	})

	it("rolls back the tax update when its audit record cannot be appended", async () => {
		const { service, record } = fixture()
		audit.mockRejectedValueOnce(new Error("Audit storage unavailable"))
		await expect(
			service.updateRecord("tax", 4, { ...editedDraft, status: "Active" }, "actor")
		).rejects.toThrow("Audit storage unavailable")
		expect(record).toMatchObject({ code: "ORIGINAL", rate: "0.1200" })
	})

	it("preserves custom output VAT and payment mappings when the invoice settings omit hidden fields", async () => {
		const mappings = {
			outputVatAccountId: 25,
			birPaymentTaxTypeCode: "CUSTOM-TYPE",
			birPaymentAtc: "CUSTOM-ATC",
		}
		const { service, record, queries } = fixture(mappings)
		const draft: Partial<typeof editedDraft> = { ...editedDraft, taxType: "VATable", rate: "12" }
		delete draft.outputVatAccount
		delete draft.birPaymentTaxTypeCode
		delete draft.birPaymentAtc
		await service.updateRecord("tax", 4, { ...draft, status: "Active" }, "actor")
		expect(record).toMatchObject({ ...mappings, rate: "0.1200", taxType: "vatable" })
		expect(queries.some(query => query.sql.includes("FROM chart_of_accounts"))).toBe(false)
	})

	it.each(["", null])(
		"allows explicit %j output VAT mapping on an active VAT rule",
		async outputVatAccount => {
			const { service, record } = fixture()
			await service.updateRecord(
				"tax",
				4,
				{ ...editedDraft, taxType: "VATable", rate: "12", status: "Active", outputVatAccount },
				"actor"
			)
			expect(record).toMatchObject({
				outputVatAccountId: null,
				taxType: "vatable",
				rate: "0.1200",
				status: "active",
			})
		}
	)

	it.each([undefined, null, ""])(
		"creates an active VAT rule with optional mapping %j and no account repair",
		async outputVatAccount => {
			const { service, record, queries } = fixture()
			const draft: Record<string, unknown> = {
				code: "INVOICE-VAT",
				name: "Invoice VAT",
				taxType: "VATable",
				rate: "12",
				status: "Active",
				isDefault: "Yes",
				effectiveFrom: "2026-12-01",
			}
			if (outputVatAccount !== undefined) draft.outputVatAccount = outputVatAccount
			await (service as any).ensureTaxConfigurations("own-company", draft)
			expect(record).toMatchObject({
				outputVatAccountId: null,
				taxType: "vatable",
				rate: "0.1200",
				isActive: true,
				isDefault: true,
				effectiveFrom: new Date("2026-12-01T00:00:00.000Z"),
			})
			expect(queries.some(query => query.sql.includes("chart_of_accounts"))).toBe(false)
		}
	)

	it("preserves hidden mapping values on a generic tax upsert when the mapping argument is omitted", async () => {
		const { service, record } = fixture({
			outputVatAccountId: 25,
			birPaymentTaxTypeCode: "CUSTOM-TYPE",
			birPaymentAtc: "CUSTOM-ATC",
		})
		await (service as any).upsertTaxCode(
			"own-company",
			undefined,
			"VAT12",
			"VAT 12%",
			"vatable",
			"0.1200",
			true
		)
		expect(record).toMatchObject({
			outputVatAccountId: 25,
			birPaymentTaxTypeCode: "CUSTOM-TYPE",
			birPaymentAtc: "CUSTOM-ATC",
		})
	})

	it.each(["Non-VAT", "Exempt sales (no VAT / percentage tax)", "Out of Scope"])(
		"saves %s with no output VAT mapping for NON-VAT companies",
		async taxType => {
			const { service, record } = fixture({}, "non_vat")
			await service.updateRecord(
				"tax",
				4,
				{ ...editedDraft, taxType, rate: "0", outputVatAccount: "" },
				"actor"
			)
			expect(record.outputVatAccountId).toBeNull()
			expect(record.rate).toBe("0.0000")
			const [reloaded] = (await service.listModuleRecords("actor", "tax-configuration")).records
			expect((reloaded as Record<string, unknown>)?.outputVatAccount).toBe("")
		}
	)

	it("permits archiving a historical VAT rule but blocks reactivating it after switching to NON-VAT", async () => {
		const { service, record } = fixture({}, "non_vat")
		await service.updateRecordStatus("tax", 4, "Archived", "actor")
		expect(record.isActive).toBe(false)
		await expect(service.updateRecordStatus("tax", 4, "Active", "actor")).rejects.toThrow(
			"NON-VAT companies cannot configure"
		)
		expect(record.isActive).toBe(false)
	})

	it.each(["VATable", "Zero Rated"])(
		"rejects editing a NON-VAT company's rule to %s",
		async taxType => {
			const { service, record, queries } = fixture({}, "non_vat")
			const previous = { ...record }
			await expect(
				service.updateRecord("tax", 4, { ...editedDraft, taxType, rate: "0" }, "actor")
			).rejects.toThrow("NON-VAT companies cannot configure")
			expect(record).toEqual(previous)
			expect(queries.some(query => /UPDATE|INSERT/.test(query.sql))).toBe(false)
		}
	)

	it.each([
		["Draft", "draft"],
		["Active", "active"],
		["For Review", "for_review"],
		["Archived", "archived"],
	])("preserves every edited field and %s status after reload", async (status, storedStatus) => {
		const { service, record, queries } = fixture()
		await expect(
			service.updateRecord("tax", 4, { ...editedDraft, status }, "actor")
		).resolves.toEqual({ ok: true })
		expect(record).toEqual({
			id: 4,
			companyId: "own-company",
			code: editedDraft.code,
			name: editedDraft.name,
			taxType: "non_vat",
			rate: "0.0050",
			outputVatAccountId: 25,
			isDefault: true,
			isActive: status === "Active",
			status: storedStatus,
			effectiveFrom: new Date("2026-07-01T00:00:00.000Z"),
			effectiveTo: new Date("2026-12-31T00:00:00.000Z"),
			discountVatRule: editedDraft.discountVatRule,
			taxNotes: editedDraft.taxNotes,
			birPaymentTaxTypeCode: editedDraft.birPaymentTaxTypeCode,
			birPaymentAtc: editedDraft.birPaymentAtc,
		})
		const updateQuery = queries.find(query => query.sql.includes("UPDATE tax_configurations"))!
		expect(updateQuery.sql).toMatch(/WHERE id = \$\d+ AND company_id = \$\d+ RETURNING\s+id\b/)
		expect(updateQuery.sql).not.toContain("ON CONFLICT")
		expect((await service.listModuleRecords("actor", "tax-configuration")).records).toEqual([
			expect.objectContaining({ id: "4", ...editedDraft, rate: "0.5000", status }),
		])
	})

	it.each(["Draft", "Active", "For Review", "Archived"])(
		"creates %s tax configuration in one complete write",
		async status => {
			const { service, record, queries } = fixture()
			jest.spyOn(service as any, "initializeTaxRecords").mockResolvedValue(undefined)
			await (service as any).ensureTaxConfigurations("own-company", { ...editedDraft, status })
			expect(queries.filter(query => /INSERT|UPDATE/.test(query.sql))).toHaveLength(1)
			expect(record.isActive).toBe(status === "Active")
			expect(record.rate).toBe("0.0050")
			expect((await service.listModuleRecords("actor", "tax-configuration")).records).toEqual([
				expect.objectContaining({ ...editedDraft, status }),
			])
		}
	)

	it.each([
		["12.0000", "0.1200"],
		["1", "0.0100"],
		["0.5", "0.0050"],
		["0.12", "0.0012"],
		["0", "0.0000"],
	])("saves %s percent as fraction %s and survives repeated edits", async (rate, fraction) => {
		const { service, record } = fixture()
		await service.updateRecord("tax", 4, { ...editedDraft, rate, status: "Active" }, "actor")
		expect(record.rate).toBe(fraction)
		const [reloaded] = (await service.listModuleRecords("actor", "tax-configuration")).records
		expect((reloaded as Record<string, unknown>).rate).toBe(Number(rate).toFixed(4))
		await service.updateRecord("tax", 4, reloaded!, "actor")
		expect(record.rate).toBe(fraction)
	})

	it("retains normalized seed rates and verified payment mappings", async () => {
		const { service, record, queries } = fixture()
		await (service as any).upsertTaxCode(
			"own-company",
			21,
			"VAT12",
			"VAT 12%",
			"vatable",
			"0.1200",
			true
		)
		expect(record.rate).toBe("0.1200")
		expect(record.birPaymentTaxTypeCode).toBe("VAT")
		expect(record.birPaymentAtc).toBe("VT010")
		expect(queries[0]!.sql).toContain('THEN "tax_configurations"."bir_payment_tax_type_code"')
		expect(queries[0]!.sql).toContain('THEN "tax_configurations"."bir_payment_atc"')
	})

	it.each([true, false])("preserves legacy boolean status %p", async isActive => {
		const { service } = fixture({ isActive })
		expect((await service.listModuleRecords("actor", "tax-configuration")).records[0]!.status).toBe(
			isActive ? "Active" : "Archived"
		)
	})

	it("clears optional dates, notes and payment mappings", async () => {
		const { service, record } = fixture()
		const cleared = {
			...editedDraft,
			effectiveTo: "",
			discountVatRule: "",
			taxNotes: "",
			birPaymentTaxTypeCode: "",
			birPaymentAtc: "",
			status: "Active",
		}
		await service.updateRecord("tax", 4, cleared, "actor")
		for (const key of [
			"effectiveTo",
			"discountVatRule",
			"taxNotes",
			"birPaymentTaxTypeCode",
			"birPaymentAtc",
		])
			expect(record[key]).toBeNull()
		expect((await service.listModuleRecords("actor", "tax-configuration")).records[0]).toEqual(
			expect.objectContaining(cleared)
		)
	})

	it("keeps archive and restore synchronized without changing edited fields", async () => {
		const { service, record } = fixture({ status: "for_review", isActive: false })
		const before = { ...record }
		await service.updateRecordStatus("tax", 4, "Archived", "actor")
		expect(record).toEqual({ ...before, status: "archived", isActive: false })
		await service.updateRecordStatus("tax", 4, "Active", "actor")
		expect(record).toEqual({ ...before, status: "active", isActive: true })
	})

	it.each(["Pending", "", null, false, {}])(
		"rejects invalid status %p before writing",
		async status => {
			const { service, execute } = fixture()
			await expect(
				service.updateRecord("tax", 4, { ...editedDraft, status }, "actor")
			).rejects.toThrow("Choose Draft, Active, For Review, or Archived status.")
			expect(execute).not.toHaveBeenCalled()
		}
	)

	it.each([
		{ taxType: "Unsupported" },
		{ taxType: "" },
		{ taxType: null },
		{ isDefault: "Sometimes" },
		{ isDefault: "" },
		{ isDefault: true },
	])("rejects invalid treatment/default selection %p before a write", async changes => {
		const { service, execute } = fixture()
		await expect(
			service.updateRecord("tax", 4, { ...editedDraft, ...changes }, "actor")
		).rejects.toThrow(/Choose/)
		expect(execute).not.toHaveBeenCalled()
	})

	it.each(["invalid", "", "-1", "Infinity", true, null, "100000"])(
		"rejects invalid rate %p without changing stored values",
		async rate => {
			const { service, execute, record } = fixture()
			const before = { ...record }
			await expect(
				service.updateRecord("tax", 4, { ...editedDraft, rate }, "actor")
			).rejects.toThrow("Rate must be a valid non-negative percentage.")
			expect(execute).not.toHaveBeenCalled()
			expect(record).toEqual(before)
		}
	)

	it.each([
		{ effectiveFrom: "" },
		{ effectiveFrom: "2026-02-30" },
		{ effectiveFrom: "invalid" },
		{ effectiveTo: "invalid" },
		{ effectiveTo: "2026-06-01" },
		{ effectiveTo: "2026-07-01" },
	])("rejects invalid effective period %p without a write", async changes => {
		const { service, execute } = fixture()
		await expect(
			service.updateRecord("tax", 4, { ...editedDraft, ...changes }, "actor")
		).rejects.toThrow(/date/)
		expect(execute).not.toHaveBeenCalled()
	})

	it.each(["2999 - Other company's account", "missing"])(
		"never substitutes an account for invalid mapping %p",
		async outputVatAccount => {
			const { service, record, queries } = fixture()
			const before = { ...record }
			await expect(
				service.updateRecord(
					"tax",
					4,
					{ ...editedDraft, taxType: "VATable", outputVatAccount },
					"actor"
				)
			).rejects.toThrow("Choose an Output VAT account in your company.")
			expect(queries.some(query => /UPDATE|INSERT/.test(query.sql))).toBe(false)
			expect(record).toEqual(before)
		}
	)

	it("does not edit a different company's tax rule or create a replacement", async () => {
		const { service, record, queries } = fixture({ companyId: "other-company" })
		const before = { ...record }
		await expect(service.updateRecord("tax", 4, editedDraft, "actor")).rejects.toThrow(
			"Record not found in your company."
		)
		expect(record).toEqual(before)
		expect(queries.some(query => query.sql.includes("INSERT"))).toBe(false)
	})

	it("does not turn an edit of an absent ID into an insert", async () => {
		const { service, record } = fixture()
		const before = { ...record }
		await expect(service.updateRecord("tax", 999, editedDraft, "actor")).rejects.toThrow(
			"Record not found in your company."
		)
		expect(record).toEqual(before)
	})

	it("rejects duplicate codes without modifying the existing record", async () => {
		const { service, execute, record } = fixture()
		const before = { ...record }
		execute
			.mockImplementationOnce(execute.getMockImplementation()!)
			.mockRejectedValueOnce({ cause: { code: "23505" } })
		await expect(service.updateRecord("tax", 4, editedDraft, "actor")).rejects.toThrow(
			"This code already exists in your company."
		)
		expect(record).toEqual(before)
	})

	it.each(["read", "write"])("does not report success after a failed %s", async operation => {
		const { service, execute, record } = fixture()
		const before = { ...record }
		if (operation === "write") execute.mockImplementationOnce(execute.getMockImplementation()!)
		execute.mockRejectedValueOnce(new Error("Database unavailable"))
		await expect(service.updateRecord("tax", 4, editedDraft, "actor")).rejects.toThrow(
			"Database unavailable"
		)
		expect(record).toEqual(before)
	})
})
