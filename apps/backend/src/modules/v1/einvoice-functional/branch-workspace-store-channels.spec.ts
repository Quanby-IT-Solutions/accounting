import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { BranchWorkspacesService } from "./branch-workspaces.service"

const mockExecute = jest.fn()
jest.mock("@repo/db/client", () => ({ createDBClient: () => ({ execute: mockExecute }) }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("drizzle-orm", () => ({
	sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({ text: parts.join("?"), values }),
}))

describe("store channels in the active branch workspace", () => {
	beforeEach(() => {
		mockExecute.mockReset()
		jest.mocked(requireCompanyBranchScope).mockResolvedValue({
			actor: { id: "staff", isAdmin: false, branchId: 1 } as never,
			companyId: "selected-company",
			branchId: 1,
		})
		mockExecute.mockResolvedValueOnce({
			rows: [{ id: 1, name: "Head Office", code: "000", isHeadOffice: true }],
		})
	})

	it.each([true, false])(
		"preserves physical store %s for an approved online store",
		async physicalStore => {
			mockExecute.mockResolvedValueOnce({ rows: [{ physicalStore, onlineStore: true }] })

			expect(await new BranchWorkspacesService().directory("staff")).toMatchObject({
				companyId: "selected-company",
				storeChannels: { physicalStore, onlineStore: true },
			})
			const query = mockExecute.mock.calls[1]![0]
			expect(query.values).toEqual(["selected-company", "applicant-onboarding-v1"])
			expect(query.text).toContain("approval.company_id")
			expect(query.text).toContain("application.collection_key = approval.entity_id")
			expect(query.text).toContain("approval.new_values->>'status' = 'approved'")
			expect(query.text).toContain("application.payload->>'status' = 'approved'")
		}
	)

	it("supports an earlier approved application that only opted in to an online store", async () => {
		mockExecute.mockResolvedValueOnce([{ physicalStore: null, onlineStore: true }])

		expect(await new BranchWorkspacesService().directory("staff")).toMatchObject({
			storeChannels: { physicalStore: true, onlineStore: true },
		})
	})

	it("keeps the legacy response when an approved application has no store choices", async () => {
		mockExecute.mockResolvedValueOnce({ rows: [{ physicalStore: null, onlineStore: null }] })

		expect(await new BranchWorkspacesService().directory("staff")).not.toHaveProperty(
			"storeChannels"
		)
	})
})
