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
	it.each(["tax"])("deletes an owned %s record", async moduleKey => {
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
		await expect(service.deleteRecord("tax", 4, "actor")).rejects.toThrow("used by transactions")
	})
	it("does not apply an explicit tax preset to an absent company", async () => {
		const service = new SetupService()
		const execute = jest.fn().mockResolvedValue({ rows: [] })
		Object.defineProperty(service, "db", {
			value: { transaction: async (work: (tx: unknown) => Promise<void>) => work({ execute }) },
		})
		const tax = jest.spyOn(service as any, "upsertTaxCode")
		await expect((service as any).initializeTaxRecords("company-a")).rejects.toThrow(
			"Company not found."
		)
		expect(execute).toHaveBeenCalledTimes(1)
		expect(tax).not.toHaveBeenCalled()
	})
})
