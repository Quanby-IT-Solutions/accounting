import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { authenticateSocketWorkspace } from "@/common/realtime/socket-workspace-auth"

import { requireHomeActor, type CurrentActor } from "./actor-policy"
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
jest.mock("./actor-policy", () => ({
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: (id: string) => id === process.env.PLATFORM_ADMIN_USER_IDS,
}))
jest.mock("./bir-monitoring-access", () => ({ isBirMonitoringOfficerId: () => false }))
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))

const reviewerId = "510d591d-e694-457f-823f-09d7336e7119"
const applicantId = "0519a8f5-2ea3-4ae0-80ba-3cb26a0b49d2"
const documentId = "d1c28b47-7e22-4df2-b178-4ffebb8e50d3"
const originalEnvironment = process.env

beforeEach(() => {
	process.env = {
		...originalEnvironment,
		ONBOARDING_ADMIN_USER_IDS: reviewerId,
		PLATFORM_ADMIN_USER_IDS: reviewerId,
	}
	jest.clearAllMocks()
})

afterEach(() => {
	process.env = originalEnvironment
})

function reviewer(actorOverrides: Partial<CurrentActor> = {}): CurrentActor {
	return {
		id: reviewerId,
		companyId: "review-staff-company",
		branchId: 7,
		name: "Reviewer",
		email: "reviewer@example.test",
		isSuspended: false,
		lockedAt: null,
		role: "super_administrator",
		isAdmin: true,
		mustChangePassword: false,
		...actorOverrides,
	}
}

function activate(
	method: string,
	path: string,
	actorOverrides: Partial<CurrentActor> = {},
	headers: Record<string, string> = {}
) {
	const actor = reviewer(actorOverrides)
	jest.mocked(requireHomeActor).mockResolvedValue(actor)
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => [{ id: "session-a", activeCompanyId: "dormant-selection" }],
				}),
			}),
		}),
	} as unknown as ReturnType<typeof createDBClient>)
	const request = {
		method,
		path: `/api/v1${path}`,
		headers,
		session: {
			user: { id: actor.id, canReviewOnboarding: true },
			session: { id: "session-a" },
		},
		currentActor: undefined,
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as ExecutionContext
	return {
		request,
		result: runWorkspaceContext(() =>
			new FreshActorGuard({ getAllAndOverride: () => false } as unknown as Reflector).canActivate(
				context
			)
		),
	}
}

it.each([
	["GET", "/onboarding/review"],
	["GET", `/onboarding/review/${applicantId}`],
	["POST", `/onboarding/review/${applicantId}/decision`],
	["GET", `/onboarding/applications/${applicantId}/documents/${documentId}`],
	["GET", `/users/${reviewerId}`],
	["POST", `/users/${reviewerId}/reset-password`],
])("allows and leaves tenancy unscoped for %s %s", async (method, path) => {
	const f = activate(method, path)
	await expect(f.result).resolves.toBe(true)
	expect(f.request.currentActor).toMatchObject({ id: reviewerId, companyId: null, isAdmin: false })
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
})

it.each([
	["GET", "/sales-invoice-official-receipt/invoices"],
	["GET", "/bir-monitoring/companies"],
	["POST", "/client-workspaces"],
	["GET", "/onboarding/application"],
	["GET", `/users/${applicantId}`],
	["PATCH", `/users/${reviewerId}`],
	["POST", `/users/${applicantId}/reset-password`],
	["GET", `/onboarding/applications/${reviewerId}/documents/${documentId}`],
	["GET", `/onboarding/review/${applicantId}/decision`],
	["POST", `/onboarding/review/${applicantId}/decision/extra`],
])("rejects %s %s even when also on the platform allowlist", async (method, path) => {
	await expect(activate(method, path).result).rejects.toMatchObject({ status: 403 })
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
})

it("checks the live allowlist independently of the supplied projected session flag", async () => {
	process.env.ONBOARDING_ADMIN_USER_IDS = ""
	await expect(activate("GET", "/onboarding/review").result).rejects.toMatchObject({ status: 403 })
})

it("refuses review actions from a pending applicant, forced password change or bound workspace", async () => {
	await expect(
		activate("GET", "/onboarding/review", { onboardingRequired: true }).result
	).rejects.toMatchObject({ status: 403 })
	await expect(
		activate("GET", "/onboarding/review", { mustChangePassword: true }).result
	).rejects.toMatchObject({ status: 403 })
	await expect(
		activate("GET", "/onboarding/review", {}, { "x-workspace-branch-id": "7" }).result
	).rejects.toMatchObject({ status: 403 })
})

it("refuses a dedicated reviewer's realtime connection before tenant lookup", async () => {
	jest.mocked(getAuth).mockReturnValue({
		api: {
			getSession: async () => ({ user: { id: reviewerId }, session: { id: "session-a" } }),
		},
	} as unknown as ReturnType<typeof getAuth>)
	jest.mocked(requireHomeActor).mockResolvedValue(reviewer())
	const client = {
		handshake: { headers: { origin: "https://fixture.example.test" } },
	} as Parameters<typeof authenticateSocketWorkspace>[0]
	await expect(authenticateSocketWorkspace(client)).rejects.toThrow("Workspace access denied")
	expect(createDBClient).not.toHaveBeenCalled()
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
})
