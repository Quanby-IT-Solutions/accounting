import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

describe("saved chart accounts for invoice setup", () => {
	it.each([true, false])("retains legacy account status when is_active is %p", async isActive => {
		const service = new SetupService()
		const execute = jest.fn(async () => ({
			rows: [{ id: 4, accountCode: "6100", accountName: "Expense", isActive, status: null }],
		}))
		Object.defineProperty(service, "db", { value: { execute } })
		jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
		const result = await service.listModuleRecords("actor", "chart-of-accounts")
		expect(result.records[0]?.status).toBe(isActive ? "Active" : "Archived")
	})
})
