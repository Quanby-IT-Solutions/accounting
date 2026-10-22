import { assertCompanyAccess } from "@/common/security/actor-policy"

import { AdjustmentDocumentsService } from "./adjustment-documents.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({ assertCompanyAccess: jest.fn() }))

describe("adjustment document company access", () => {
	it("checks the persisted document owner before reading snapshots or changing print history", async () => {
		const service = new AdjustmentDocumentsService()
		const transaction = jest.fn()
		Object.defineProperty(service, "db", {
			value: {
				select: () => ({
					from: () => ({ where: async () => [{ id: 42, companyId: "company-b" }] }),
				}),
				transaction,
			},
		})
		jest.mocked(assertCompanyAccess).mockRejectedValue(new Error("Company access denied"))
		await expect(service.get(42, "user-a")).rejects.toThrow("Company access denied")
		await expect(service.recordOutput({ id: 42, action: "print" }, "user-a")).rejects.toThrow(
			"Company access denied"
		)
		expect(assertCompanyAccess).toHaveBeenCalledWith("user-a", "company-b")
		expect(transaction).not.toHaveBeenCalled()
	})
})
