import { BadRequestException, ForbiddenException, Logger } from "@nestjs/common"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { WorkspaceSwitchDenials } from "./workspace-switch-denials"

const actorRow = { id: "staff", name: "Staff", role: "accountant", companyId: "home" }
let rows: unknown[] = [actorRow]
jest.mock("@repo/db/client", () => ({
	createDBClient: () => ({
		select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
	}),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

describe("WorkspaceSwitchDenials (WSP-1)", () => {
	const denials = new WorkspaceSwitchDenials()
	beforeEach(() => {
		rows = [actorRow]
		jest.mocked(recordWorkspaceAudit).mockReset()
	})

	it("audits a refused switch in the caller's home company", async () => {
		await denials.record("staff", "session", "foreign", new ForbiddenException("no"))
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		expect(jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]).toMatchObject({
			companyId: "home",
			userId: "staff",
			action: "update",
			module: "client-workspaces",
			entityId: "foreign",
			activity: "Denied workspace switch",
			newValues: { outcome: "denied", status: 403, requestedCompanyId: "foreign" },
		})
	})

	it("ignores anything that is not a refusal", async () => {
		await denials.record("staff", "session", "foreign", new BadRequestException("bad"))
		await denials.record("staff", "session", "foreign", new Error("boom"))
		expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	})

	it("never throws when the audit cannot be written", async () => {
		const error = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined)
		jest.mocked(recordWorkspaceAudit).mockRejectedValue(new Error("db down"))
		await expect(
			denials.record("staff", "session", "foreign", new ForbiddenException("no"))
		).resolves.toBeUndefined()
		expect(error).toHaveBeenCalledWith("Could not audit a denied workspace switch")
		error.mockRestore()
	})
})
