import { PgDialect } from "drizzle-orm/pg-core"

import { SetupController } from "./setup.controller"
import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))

type StoredRecord = Record<string, unknown> & {
	id: number
	companyId: string
	isActive: boolean
	isSystemRequired: boolean
}

function fixture(moduleKey = "accounts", overrides: Partial<StoredRecord> = {}) {
	const service = new SetupService()
	const record: StoredRecord = {
		id: 4,
		companyId: "own-company",
		accountCode: "6100",
		accountName: "Current server name",
		accountType: "expense",
		normalBalance: "debit",
		isPostingAccount: true,
		isSystemRequired: false,
		accountNotes: "Current server notes",
		code: "CUSTOM",
		name: "Current tax name",
		taxType: "vatable",
		rate: "0.1200",
		isDefault: false,
		isActive: true,
		...overrides,
	}
	const dialect = new PgDialect()
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("FOR UPDATE")) {
			return {
				rows:
					query.params[0] === record.id && query.params[1] === record.companyId
						? [{ id: record.id, isSystemRequired: record.isSystemRequired }]
						: [],
			}
		}
		if (query.sql.trimStart().startsWith("UPDATE")) {
			const bindingOffset = 1
			if (
				query.params[1 + bindingOffset] === record.id &&
				query.params[2 + bindingOffset] === record.companyId
			) {
				record.isActive = query.params[0] as boolean
				record.status = query.params[1]
			}
			return { rows: [] }
		}
		return { rows: query.params.includes(record.companyId) ? [{ ...record }] : [] }
	})
	const transaction = jest.fn(async (work: (tx: { execute: typeof execute }) => Promise<void>) =>
		work({ execute })
	)
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	const getCompany = jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
	const listModule = moduleKey === "accounts" ? "chart-of-accounts" : "tax-configuration"
	return { service, record, execute, queries, transaction, getCompany, listModule }
}

describe("persisted setup record archive and restore", () => {
	it.each(["accounts", "tax"])(
		"keeps %s archived after an authoritative reload",
		async moduleKey => {
			const { service, record, listModule } = fixture(moduleKey)
			await expect(service.updateRecordStatus(moduleKey, 4, "Archived", "actor")).resolves.toEqual({
				ok: true,
			})
			expect(record.isActive).toBe(false)
			expect((await service.listModuleRecords("actor", listModule)).records).toEqual([
				expect.objectContaining({ id: "4", status: "Archived" }),
			])
		}
	)

	it.each(["accounts", "tax"])("restores %s as active after a reload", async moduleKey => {
		const { service, record, listModule } = fixture(moduleKey, { isActive: false })
		await service.updateRecordStatus(moduleKey, 4, "Active", "actor")
		expect(record.isActive).toBe(true)
		expect((await service.listModuleRecords("actor", listModule)).records).toEqual([
			expect.objectContaining({ id: "4", status: "Active" }),
		])
	})

	it.each(["accounts", "tax"])(
		"updates only the %s status without replacing server details",
		async moduleKey => {
			const { service, record, queries } = fixture(moduleKey)
			const original = { ...record }
			await service.updateRecordStatus(moduleKey, 4, "Archived", "actor")
			expect(record).toEqual({
				...original,
				isActive: false,
				status: "archived",
			})
			const table = moduleKey === "accounts" ? "chart_of_accounts" : "tax_configurations"
			expect(queries[0]!.sql).toContain(`FROM "${table}"`)
			expect(queries[0]!.sql).toContain("FOR UPDATE")
			expect(queries[0]!.params).toEqual([4, "own-company"])
			expect(queries[1]!.sql).toContain(`UPDATE "${table}"`)
			expect(queries[1]!.sql).toMatch(/SET is_active = \$1,[\s\S]*updated_at = now\(\)/)
			expect(queries[1]!.sql).toMatch(/status = \$2/)
			expect(queries[1]!.sql).toMatch(/WHERE id = \$3 AND company_id = \$4/)
			expect(queries[1]!.params).toEqual([false, "archived", 4, "own-company"])
		}
	)

	it.each(["accounts", "tax"])("cannot archive another company's %s record", async moduleKey => {
		const { service, record, execute } = fixture(moduleKey, { companyId: "other-company" })
		await expect(service.updateRecordStatus(moduleKey, 4, "Archived", "actor")).rejects.toThrow(
			"Record not found in your company."
		)
		expect(record.isActive).toBe(true)
		expect(execute).toHaveBeenCalledTimes(1)
	})

	it("does not create or modify an absent record", async () => {
		const { service, record, execute } = fixture()
		await expect(service.updateRecordStatus("accounts", 99, "Archived", "actor")).rejects.toThrow(
			"Record not found in your company."
		)
		expect(record.isActive).toBe(true)
		expect(execute).toHaveBeenCalledTimes(1)
	})

	it("rejects system-required account archive using the stored flag", async () => {
		const { service, record, execute } = fixture("accounts", { isSystemRequired: true })
		await expect(service.updateRecordStatus("accounts", 4, "Archived", "actor")).rejects.toThrow(
			"System-required accounts cannot be archived."
		)
		expect(record.isActive).toBe(true)
		expect(execute).toHaveBeenCalledTimes(1)
	})

	it("can restore a system-required account", async () => {
		const { service, record } = fixture("accounts", {
			isActive: false,
			isSystemRequired: true,
		})
		await service.updateRecordStatus("accounts", 4, "Active", "actor")
		expect(record.isActive).toBe(true)
	})

	it.each([undefined, null, "", "Draft", "Inactive", "archived", true, {}])(
		"rejects invalid status %p before accessing the database",
		async status => {
			const { service, execute, transaction, getCompany } = fixture()
			await expect(service.updateRecordStatus("accounts", 4, status, "actor")).rejects.toThrow(
				"Choose Active or Archived status."
			)
			expect(getCompany).not.toHaveBeenCalled()
			expect(transaction).not.toHaveBeenCalled()
			expect(execute).not.toHaveBeenCalled()
		}
	)

	it.each([0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1])(
		"rejects unsafe record ID %p",
		async id => {
			const { service, transaction, getCompany } = fixture()
			await expect(service.updateRecordStatus("accounts", id, "Archived", "actor")).rejects.toThrow(
				"Invalid setup record."
			)
			expect(getCompany).not.toHaveBeenCalled()
			expect(transaction).not.toHaveBeenCalled()
		}
	)

	it("rejects unsupported modules before database access", async () => {
		const { service, transaction, getCompany } = fixture()
		await expect(service.updateRecordStatus("users", 4, "Archived", "actor")).rejects.toThrow(
			"Invalid setup record."
		)
		expect(getCompany).not.toHaveBeenCalled()
		expect(transaction).not.toHaveBeenCalled()
	})

	it("requires the authenticated actor's company", async () => {
		const { service, transaction, getCompany } = fixture()
		getCompany.mockResolvedValue(null)
		await expect(service.updateRecordStatus("accounts", 4, "Archived", "actor")).rejects.toThrow(
			"Save Company Profile first."
		)
		expect(getCompany).toHaveBeenCalledWith("actor")
		expect(transaction).not.toHaveBeenCalled()
	})

	it.each(["read", "write"])(
		"propagates failed %s instead of reporting archive success",
		async operation => {
			const { service, record, execute } = fixture()
			if (operation === "write") execute.mockImplementationOnce(execute.getMockImplementation()!)
			execute.mockRejectedValueOnce(new Error("Database unavailable"))
			await expect(service.updateRecordStatus("accounts", 4, "Archived", "actor")).rejects.toThrow(
				"Database unavailable"
			)
			expect(record.isActive).toBe(true)
		}
	)
})

describe("setup status endpoint", () => {
	it("forwards only the requested status, record identity, and authenticated actor", async () => {
		const updateRecordStatus = jest.fn().mockResolvedValue({ ok: true })
		const controller = new SetupController({ updateRecordStatus } as unknown as SetupService)
		const session = { user: { id: "actor" } } as Parameters<
			SetupController["updateRecordStatus"]
		>[3]
		await expect(
			controller.updateRecordStatus(
				"accounts",
				"4",
				{ status: "Archived", accountName: "Stale name", isSystemRequired: false } as {
					status: unknown
				},
				session
			)
		).resolves.toEqual({ ok: true })
		expect(updateRecordStatus).toHaveBeenCalledWith("accounts", 4, "Archived", "actor")
	})

	it("requires an authenticated actor", async () => {
		const updateRecordStatus = jest.fn()
		const controller = new SetupController({ updateRecordStatus } as unknown as SetupService)
		await expect(
			controller.updateRecordStatus(
				"accounts",
				"4",
				{ status: "Archived" },
				null as unknown as Parameters<SetupController["updateRecordStatus"]>[3]
			)
		).rejects.toThrow("Authentication required.")
		expect(updateRecordStatus).not.toHaveBeenCalled()
	})
})
