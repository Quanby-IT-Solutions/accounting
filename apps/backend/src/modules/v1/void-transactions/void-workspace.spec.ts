import { voidBranchScope, voidInvoiceMatchesWorkspace } from "./void-workspace"

describe("void invoice workspace authorization", () => {
	it("allows a company super administrator to request a void for accounting invoices without a branch", () => {
		const workspace = {
			companyId: "company-one",
			branchId: voidBranchScope("super_administrator", 1),
		}
		expect(
			voidInvoiceMatchesWorkspace(workspace, { companyId: "company-one", branchId: null })
		).toBe(true)
		expect(voidInvoiceMatchesWorkspace(workspace, { companyId: "company-one", branchId: 2 })).toBe(
			true
		)
	})
	it("retains company isolation for super administrators", () => {
		const workspace = {
			companyId: "company-one",
			branchId: voidBranchScope("super_administrator", 1),
		}
		expect(voidInvoiceMatchesWorkspace(workspace, { companyId: "company-two", branchId: 1 })).toBe(
			false
		)
	})
	it("retains assigned branch restrictions for other users", () => {
		const workspace = { companyId: "company-one", branchId: voidBranchScope("accountant", 1) }
		expect(voidInvoiceMatchesWorkspace(workspace, { companyId: "company-one", branchId: 1 })).toBe(
			true
		)
		expect(
			voidInvoiceMatchesWorkspace(workspace, { companyId: "company-one", branchId: null })
		).toBe(false)
		expect(voidInvoiceMatchesWorkspace(workspace, { companyId: "company-one", branchId: 2 })).toBe(
			false
		)
	})
})
