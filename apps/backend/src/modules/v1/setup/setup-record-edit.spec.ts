import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const storedColumns: Record<string, string> = {
	id: "id",
	company_id: "companyId",
	account_code: "accountCode",
	account_name: "accountName",
	account_type: "accountType",
	normal_balance: "normalBalance",
	is_posting_account: "isPostingAccount",
	is_system_required: "isSystemRequired",
	is_active: "isActive",
	status: "status",
	account_notes: "accountNotes",
}

function fixture(overrides: Record<string, unknown> = {}) {
	const service = new SetupService()
	const record: Record<string, unknown> = {
		id: 4,
		companyId: "own-company",
		accountCode: "6100",
		accountName: "Original account",
		accountType: "expense",
		normalBalance: "debit",
		isPostingAccount: true,
		isSystemRequired: false,
		isActive: true,
		status: null,
		accountNotes: "Original notes",
		...overrides,
	}
	const dialect = new PgDialect()
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		const sql = query.sql
		if (/UPDATE\s+"?chart_of_accounts"?\s+SET/.test(sql)) {
			const where = sql.split("WHERE")[1] ?? ""
			for (const column of ["id", "company_id"]) {
				const match = where.match(new RegExp(`${column} = \\$(\\d+)`))
				if (match && query.params[Number(match[1]) - 1] !== record[storedColumns[column]!])
					return { rows: [] }
			}
			for (const match of sql.split("WHERE")[0]!.matchAll(/(\w+) = \$(\d+)/g)) {
				const key = storedColumns[match[1]!]
				if (key) record[key] = query.params[Number(match[2]) - 1]
			}
			return { rows: sql.includes("RETURNING") ? [{ id: record.id }] : [] }
		}
		if (sql.includes("FOR UPDATE")) {
			return {
				rows:
					query.params[0] === record.id && query.params[1] === record.companyId
						? [{ ...record }]
						: [],
			}
		}
		if (sql.includes('INSERT INTO "chart_of_accounts"')) {
			const insert = sql.match(
				/INSERT INTO "chart_of_accounts"\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)\s*ON CONFLICT/
			)
			if (!insert) throw new Error("Unexpected account insert")
			const columns = insert[1]!.split(",").map(column => column.trim().replaceAll('"', ""))
			const values = insert[2]!.split(",")
			columns.forEach((column, index) => {
				const key = storedColumns[column]
				const parameter = values[index]?.match(/\$(\d+)/)
				if (key && parameter) record[key] = query.params[Number(parameter[1]) - 1]
			})
			return { rows: [{ id: record.id }] }
		}
		return { rows: query.params.includes(record.companyId) ? [{ ...record }] : [] }
	})
	const transaction = jest.fn(async (work: (tx: { execute: typeof execute }) => Promise<void>) =>
		work({ execute })
	)
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
	return { service, record, execute, queries, transaction }
}

const editedDraft = {
	accountCode: "6205",
	accountName: "Updated account",
	accountType: "Contra Income",
	normalBalance: "Credit",
	isPostingAccount: "No",
	isSystemRequired: "Yes",
	accountNotes: "Updated notes",
}

describe("persisted chart of accounts edits", () => {
	it.each(["Contra Asset", "contra_asset", "contra-asset"])(
		"creates and reloads %s as a distinct credit-normal account class",
		async accountType => {
			const { service, record } = fixture()
			await (service as any).ensureRequiredAccounts("own-company", {
				accountCode: "1590",
				accountName: "Accumulated depreciation",
				accountType,
				status: "Active",
			})
			expect(record).toMatchObject({ accountType: "contra_asset", normalBalance: "credit" })
			expect((await service.listModuleRecords("actor", "chart-of-accounts")).records[0]).toEqual(
				expect.objectContaining({ accountType: "Contra Asset", normalBalance: "Credit" })
			)
		}
	)

	it("saves Contra Asset on edit and retains an explicitly selected normal balance", async () => {
		const { service, record } = fixture()
		const draft = {
			accountCode: "1590",
			accountName: "Accumulated depreciation",
			accountType: "Contra Asset",
			status: "Active",
		}
		await service.updateRecord("accounts", 4, draft, "actor")
		expect(record).toMatchObject({ accountType: "contra_asset", normalBalance: "credit" })
		await service.updateRecord("accounts", 4, { ...draft, normalBalance: "Debit" }, "actor")
		expect(record).toMatchObject({ accountType: "contra_asset", normalBalance: "debit" })
		expect((await service.listModuleRecords("actor", "chart-of-accounts")).records[0]).toEqual(
			expect.objectContaining({ accountType: "Contra Asset", normalBalance: "Debit" })
		)
	})

	it.each([
		["Draft", "draft"],
		["Active", "active"],
		["For Review", "for_review"],
		["Archived", "archived"],
	])("preserves every edited field and %s status after reload", async (status, storedStatus) => {
		const { service, record, queries } = fixture()
		await expect(
			service.updateRecord("accounts", 4, { ...editedDraft, status }, "actor")
		).resolves.toEqual({ ok: true })
		expect(record).toEqual({
			id: 4,
			companyId: "own-company",
			accountCode: "6205",
			accountName: "Updated account",
			accountType: "contra_income",
			normalBalance: "credit",
			isPostingAccount: false,
			isSystemRequired: true,
			isActive: status === "Active",
			status: storedStatus,
			accountNotes: "Updated notes",
		})
		expect(queries[0]!.sql).toMatch(/WHERE id = \$\d+ AND company_id = \$\d+ RETURNING id/)
		expect((await service.listModuleRecords("actor", "chart-of-accounts")).records).toEqual([
			expect.objectContaining({ id: "4", ...editedDraft, status }),
		])
	})

	it.each(["Draft", "Active", "For Review", "Archived"])(
		"creates a %s account with all fields and posting eligibility in one write",
		async status => {
			const { service, record, queries } = fixture()
			jest.spyOn(service as any, "initializeCompanyRecords").mockResolvedValue(undefined)
			await (service as any).ensureRequiredAccounts("own-company", { ...editedDraft, status })
			expect(queries).toHaveLength(1)
			expect(record.isActive).toBe(status === "Active")
			expect((await service.listModuleRecords("actor", "chart-of-accounts")).records).toEqual([
				expect.objectContaining({ ...editedDraft, status }),
			])
		}
	)

	it.each([true, false])("retains legacy account status when is_active is %p", async isActive => {
		const { service } = fixture({ isActive, status: null })
		expect((await service.listModuleRecords("actor", "chart-of-accounts")).records[0]?.status).toBe(
			isActive ? "Active" : "Archived"
		)
	})

	it("can clear notes instead of restoring their previous value", async () => {
		const { service, record } = fixture()
		await service.updateRecord(
			"accounts",
			4,
			{ ...editedDraft, accountNotes: "", status: "Active" },
			"actor"
		)
		expect(record.accountNotes).toBeNull()
		expect((await service.listModuleRecords("actor", "chart-of-accounts")).records[0]).toEqual(
			expect.objectContaining({ accountNotes: "" })
		)
	})

	it("keeps archive and restore synchronized with the selected workflow status", async () => {
		const { service, record } = fixture({ status: "for_review", isActive: false })
		await service.updateRecordStatus("accounts", 4, "Archived", "actor")
		expect(record.status).toBe("archived")
		expect((await service.listModuleRecords("actor", "chart-of-accounts")).records[0]?.status).toBe(
			"Archived"
		)
		await service.updateRecordStatus("accounts", 4, "Active", "actor")
		expect(record.isActive).toBe(true)
		expect(record.status).toBe("active")
		expect((await service.listModuleRecords("actor", "chart-of-accounts")).records[0]?.status).toBe(
			"Active"
		)
	})

	it("never edits an account belonging to another company", async () => {
		const { service, record } = fixture({ companyId: "another-company" })
		const before = { ...record }
		await expect(
			service.updateRecord("accounts", 4, { ...editedDraft, status: "Draft" }, "actor")
		).rejects.toThrow("Record not found in your company.")
		expect(record).toEqual(before)
	})

	it.each(["Pending", "", null, false, {}])(
		"rejects invalid status %p before writing",
		async status => {
			const { service, execute } = fixture()
			await expect(
				service.updateRecord("accounts", 4, { ...editedDraft, status }, "actor")
			).rejects.toThrow("Choose Draft, Active, For Review, or Archived status.")
			expect(execute).not.toHaveBeenCalled()
		}
	)

	it("propagates failed writes without reporting success or replacing stored fields", async () => {
		const { service, execute, record } = fixture()
		const before = { ...record }
		execute.mockRejectedValueOnce(new Error("Database unavailable"))
		await expect(
			service.updateRecord("accounts", 4, { ...editedDraft, status: "Draft" }, "actor")
		).rejects.toThrow("Database unavailable")
		expect(record).toEqual(before)
	})
})
