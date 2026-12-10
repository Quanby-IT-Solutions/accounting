import { Logger } from "@nestjs/common"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import type { CurrentActor } from "./actor-policy"
import { recordPageDenial } from "./audit-page-denial"

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
jest.mock("@repo/db/schema", () => ({ userPageAccess: {} }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

const actor = {
	id: "staff",
	companyId: "north",
	name: "Staff",
	email: "staff@x.test",
	role: "accountant",
	isAdmin: false,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	workspaceBranchId: 3,
} as CurrentActor
const audit = { module: "invoice-reports", entityName: "Invoice report" }

describe("recordPageDenial (DSH-1)", () => {
	beforeEach(() => jest.mocked(recordWorkspaceAudit).mockReset())

	it("appends one row in the actor's company with the refused route, not the query", async () => {
		await recordPageDenial(
			actor,
			{ routes: ["/accounting/sales-invoice"] },
			{ method: "GET", url: "/api/v1/invoice-reports?from=2026-12-01&search=ACME" },
			audit
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			companyId: "north",
			branchId: 3,
			userId: "staff",
			actorRole: "accountant",
			action: "read",
			module: "invoice-reports",
			entityName: "Invoice report",
			newValues: {
				outcome: "denied",
				status: 403,
				method: "GET",
				path: "/api/v1/invoice-reports",
				requiredPages: ["/accounting/sales-invoice"],
			},
		})
		expect(JSON.stringify(row)).not.toContain("ACME")
	})

	it("records a refused write as an update", async () => {
		await recordPageDenial(actor, { routes: ["/dashboard"] }, { method: "post", path: "/x" }, audit)
		expect(jest.mocked(recordWorkspaceAudit).mock.calls[0]![1].action).toBe("update")
	})

	it("never throws when the audit cannot be written", async () => {
		const error = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined)
		jest.mocked(recordWorkspaceAudit).mockRejectedValue(new Error("db down"))
		await expect(
			recordPageDenial(actor, { routes: ["/dashboard"] }, { method: "GET" }, audit)
		).resolves.toBeUndefined()
		expect(error).toHaveBeenCalledWith("Could not audit a denied invoice-reports request")
		error.mockRestore()
	})
})
