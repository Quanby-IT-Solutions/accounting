/**
 * RON-367 (P15): an account that may not review branch requests gets the same
 * 403 as before, and a marked review handler also writes one audit row.
 */
import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { requireHomeActor, type CurrentActor } from "./actor-policy"
import { AUDIT_PAGE_DENIAL } from "./audit-page-denial"
import { FreshActorGuard } from "./fresh-actor.guard"
import { runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@/config/env.config", () => ({ env: { CORS_ORIGINS: "https://fixture.example.test" } }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({
	sessions: {
		id: "id",
		userId: "userId",
		expiresAt: "expiresAt",
		activeCompanyId: "activeCompanyId",
	},
}))
jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(),
	WorkspaceAccessError: class extends Error {},
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("./actor-policy", () => ({
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: (id: string) => id === process.env.PLATFORM_ADMIN_USER_IDS,
}))
jest.mock("./bir-monitoring-access", () => ({ isBirMonitoringOfficerId: () => false }))
jest.mock("./page-access", () => ({
	assertActionPageAccess: jest.fn(),
	requiredActionPages: (requirement: { routes: string[] }) => requirement.routes,
}))

const reviewerId = "510d591d-e694-457f-823f-09d7336e7119"
const clientId = "0519a8f5-2ea3-4ae0-80ba-3cb26a0b49d2"
const requestId = "d1c28b47-7e22-4df2-b178-4ffebb8e50d3"
const audit = { module: "onboarding", entityName: "Branch request review" }
const originalEnvironment = process.env

beforeEach(() => {
	process.env = {
		...originalEnvironment,
		ONBOARDING_ADMIN_USER_IDS: reviewerId,
		PLATFORM_ADMIN_USER_IDS: "",
	}
	jest.clearAllMocks()
})

afterEach(() => {
	process.env = originalEnvironment
})

function activate(userId: string, method: string, path: string, marked = true) {
	const actor = {
		id: userId,
		companyId: "client-company",
		branchId: 7,
		name: "Client Administrator",
		email: "client@example.test",
		role: "administrator",
		isAdmin: true,
		mustChangePassword: false,
	} as unknown as CurrentActor
	jest.mocked(requireHomeActor).mockResolvedValue(actor)
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: () => ({
				where: () => ({ limit: async () => [{ id: "session-a", activeCompanyId: null }] }),
			}),
		}),
	} as unknown as ReturnType<typeof createDBClient>)
	const request = {
		method,
		path: `/api/v1${path}`,
		headers: {},
		session: { user: { id: userId }, session: { id: "session-a" } },
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as ExecutionContext
	const reflector = {
		getAllAndOverride: (key: string) => (marked && key === AUDIT_PAGE_DENIAL ? audit : undefined),
	} as unknown as Reflector
	return runWorkspaceContext(() => new FreshActorGuard(reflector).canActivate(context))
}

const refusal = { status: 403, message: "Onboarding administrator access is required." }

it.each([
	["GET", "/onboarding/branch-requests", "read"],
	["POST", `/onboarding/branch-requests/${requestId}/decision`, "update"],
	["GET", `/onboarding/branch-requests/${requestId}/documents/${requestId}`, "read"],
])("refuses and audits %s %s", async (method, path, action) => {
	await expect(activate(clientId, method, path)).rejects.toMatchObject(refusal)
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
	expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
	expect(jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]).toMatchObject({
		companyId: "client-company",
		userId: clientId,
		action,
		module: "onboarding",
		entityName: "Branch request review",
		newValues: { outcome: "denied", status: 403, method, reason: "administrator_required" },
	})
})

it("keeps the refusal when the audit row cannot be written", async () => {
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("unavailable"))
	await expect(activate(clientId, "GET", "/onboarding/branch-requests")).rejects.toMatchObject(
		refusal
	)
})

it("writes nothing for an unmarked review route", async () => {
	await expect(activate(clientId, "GET", "/onboarding/review", false)).rejects.toMatchObject(
		refusal
	)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("lets a reviewer through without a row", async () => {
	await expect(activate(reviewerId, "GET", "/onboarding/branch-requests")).resolves.toBe(true)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})
