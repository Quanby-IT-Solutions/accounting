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
const scope = jest.mocked(requireCompanyBranchScope)
describe("branch workspace directory", () => {
	beforeEach(() => {
		jest.clearAllMocks()
	})
	it("lists the administrator's active company branches independently of the current selected branch", async () => {
		scope.mockResolvedValue({
			actor: { id: "owner", companyId: "company-a", isAdmin: true, workspaceBranchId: 2 } as never,
			companyId: "company-a",
			branchId: 2,
		})
		const branches = [
			{ id: 1, name: "Head office", code: "000", isHeadOffice: true },
			{ id: 2, name: "Branch two", code: "002", isHeadOffice: false },
		]
		mockExecute.mockResolvedValue({ rows: branches })
		const result = await new BranchWorkspacesService().directory("owner")
		expect(result).toEqual({
			companyId: "company-a",
			isAdmin: true,
			assignedBranchId: null,
			branches,
		})
		expect(scope).toHaveBeenCalledWith(
			"owner",
			{},
			expect.objectContaining({ execute: mockExecute })
		)
		const query = mockExecute.mock.calls[0]![0]
		expect(query.values).toEqual(["company-a", true, null])
		expect(query.text).toContain("is_active=true AND status='active'")
	})
	it("restricts staff to their one assigned branch and never accepts a caller company", async () => {
		scope.mockResolvedValue({
			actor: { id: "staff", companyId: "company-a", isAdmin: false, branchId: 2 } as never,
			companyId: "company-a",
			branchId: 2,
		})
		const branch = { id: 2, name: "Branch two", code: "002", isHeadOffice: false }
		mockExecute.mockResolvedValue([branch])
		expect(await new BranchWorkspacesService().directory("staff")).toEqual({
			companyId: "company-a",
			isAdmin: false,
			assignedBranchId: 2,
			branches: [branch],
		})
		expect(mockExecute.mock.calls[0]![0].values).toEqual(["company-a", false, 2])
	})
	it("does not query branch labels after fresh company or branch access is denied", async () => {
		scope.mockRejectedValue(new Error("No active branch assignment"))
		await expect(new BranchWorkspacesService().directory("staff")).rejects.toThrow(
			"No active branch assignment"
		)
		expect(mockExecute).not.toHaveBeenCalled()
	})
})
