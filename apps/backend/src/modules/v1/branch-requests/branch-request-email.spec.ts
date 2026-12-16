import type { BranchRequest } from "@repo/contracts/branch-requests"

import { buildBranchRequestEmailTemplate } from "../users/email/templates/branch-request-email.template"

const request: BranchRequest = {
	id: "00000000-0000-4000-8000-000000000001",
	type: "new",
	status: "changes_requested",
	version: 1,
	companyId: "company",
	companyName: "North & Co",
	branchId: null,
	requestedBy: { name: "Maria", email: "maria@example.test" },
	details: { code: "001", tinBranchSuffix: "00001", name: "<b>Cebu</b>", address: "A", rdo: "81" },
	current: null,
	documents: [],
	corrections: [{ item: "address", remark: "Match the <COR>" }],
	reviewNote: null,
	submittedAt: "2026-12-16T00:00:00.000Z",
	updatedAt: "2026-12-16T00:00:00.000Z",
}
const build = (changes: Partial<BranchRequest> = {}) =>
	buildBranchRequestEmailTemplate({
		request: { ...request, ...changes },
		frontendUrl: "https://invoices.ph/",
	})

it("lists each correction, escapes what people typed and links to the Branches page", () => {
	const html = build()
	expect(html).toContain("Registered address")
	expect(html).toContain("Match the &lt;COR&gt;")
	expect(html).not.toContain("<b>Cebu</b>")
	expect(html).toContain("https://invoices.ph/settings/branches")
})

it("tells a new branch to set up its invoice numbers, and a changed one that it is applied", () => {
	const approved: Partial<BranchRequest> = { status: "approved", corrections: [] }
	expect(build(approved)).toContain("Set up invoice numbers")
	expect(build({ ...approved, type: "change" })).toContain("Your branch changes are approved")
})
