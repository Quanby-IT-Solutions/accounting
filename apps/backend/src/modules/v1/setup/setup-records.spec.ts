import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

describe("setup record deletion", () => {
	function fixture() {
		const service = new SetupService()
		const execute = jest.fn().mockResolvedValue({ rows: [{ id: 4 }] })
		Object.defineProperty(service, "db", { value: { execute } })
		jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
		return { service, execute }
	}
	it.each(["accounts", "tax"])("deletes an owned %s record", async moduleKey => {
		const { service, execute } = fixture()
		await expect(service.deleteRecord(moduleKey, 4, "actor")).resolves.toEqual({ ok: true })
		expect(execute).toHaveBeenCalledTimes(1)
	})
	it("rejects unknown modules and invalid IDs without a database write", async () => {
		const { service, execute } = fixture()
		await expect(service.deleteRecord("users", 4, "actor")).rejects.toThrow("Invalid")
		await expect(service.deleteRecord("accounts", NaN, "actor")).rejects.toThrow("Invalid")
		expect(execute).not.toHaveBeenCalled()
	})
	it("reports an absent or other-company record", async () => {
		const { service, execute } = fixture()
		execute.mockResolvedValue({ rows: [] })
		await expect(service.deleteRecord("tax", 4, "actor")).rejects.toThrow("your company")
	})
	it("preserves referenced records with a useful error", async () => {
		const { service, execute } = fixture()
		execute.mockRejectedValue({ cause: { code: "23503" } })
		await expect(service.deleteRecord("accounts", 4, "actor")).rejects.toThrow(
			"used by transactions"
		)
	})
	it("does not recreate deleted defaults when saving an initialized account step", async () => {
		const { service } = fixture()
		jest.spyOn(service as any, "initializeCompanyRecords").mockResolvedValue(undefined)
		const upsert = jest.spyOn(service as any, "upsertAccount").mockResolvedValue(undefined)
		await (service as any).ensureRequiredAccounts("own-company", {})
		expect(upsert).not.toHaveBeenCalled()
	})
	it("updates an account by ID, including a changed code", async () => {
		const { service, execute } = fixture()
		await expect(
			service.updateRecord(
				"accounts",
				4,
				{
					accountCode: "QA-NEW",
					accountName: "Renamed account",
					accountType: "Asset",
					normalBalance: "Debit",
				},
				"actor"
			)
		).resolves.toEqual({ ok: true })
		expect(execute).toHaveBeenCalledTimes(1)
	})
	it("does not turn an edit of a missing record into an insert", async () => {
		const { service, execute } = fixture()
		execute.mockResolvedValue({ rows: [] })
		await expect(
			service.updateRecord("accounts", 4, { accountCode: "NEW", accountName: "New" }, "actor")
		).rejects.toThrow("your company")
	})
	it("reports duplicate codes when editing", async () => {
		const { service, execute } = fixture()
		execute.mockRejectedValue({ cause: { code: "23505" } })
		await expect(
			service.updateRecord(
				"accounts",
				4,
				{ accountCode: "1010", accountName: "Duplicate" },
				"actor"
			)
		).rejects.toThrow("already exists")
	})
	it.each(["accounts", "tax"])(
		"does not apply an explicit %s preset to an absent company",
		async moduleKey => {
			const service = new SetupService()
			const execute = jest.fn().mockResolvedValue({ rows: [] })
			Object.defineProperty(service, "db", {
				value: { transaction: async (work: (tx: unknown) => Promise<void>) => work({ execute }) },
			})
			const account = jest.spyOn(service as any, "upsertAccount")
			const tax = jest.spyOn(service as any, "upsertTaxCode")
			await expect(
				(service as any).initializeCompanyRecords("company-a", moduleKey)
			).rejects.toThrow("Company not found.")
			expect(execute).toHaveBeenCalledTimes(1)
			expect(account).not.toHaveBeenCalled()
			expect(tax).not.toHaveBeenCalled()
		}
	)
})
