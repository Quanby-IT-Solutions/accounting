import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { requireHomeActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"
import { runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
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
jest.mock("./actor-policy", () => ({ requireHomeActor: jest.fn() }))
jest.mock("./bir-monitoring-access", () => ({ isBirMonitoringOfficerId: () => false }))
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(),
	WorkspaceAccessError: class extends Error {},
}))

const applicantId = "510d591d-e694-457f-823f-09d7336e7119"
const documentId = "d1c28b47-7e22-4df2-b178-4ffebb8e50d3"
const otherId = "0519a8f5-2ea3-4ae0-80ba-3cb26a0b49d2"

function requestFor(
	method: string,
	path: string,
	options: {
		emailVerified?: boolean
		headers?: Record<string, string>
		activeCompanyId?: string
	} = {}
) {
	const actor = {
		id: applicantId,
		onboardingRequired: true,
		emailVerified: options.emailVerified ?? true,
		companyId: null,
		mustChangePassword: false,
		isAdmin: false,
		role: "accountant",
	}
	jest
		.mocked(requireHomeActor)
		.mockResolvedValue(actor as Awaited<ReturnType<typeof requireHomeActor>>)
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => [
						{ id: "session-a", activeCompanyId: options.activeCompanyId ?? null },
					],
				}),
			}),
		}),
	} as unknown as ReturnType<typeof createDBClient>)
	const request = {
		method,
		path: `/api/v1${path}`,
		headers: options.headers ?? {},
		session: { user: { id: applicantId }, session: { id: "session-a" } },
		currentActor: undefined,
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as ExecutionContext
	const guard = new FreshActorGuard({ getAllAndOverride: () => false } as unknown as Reflector)
	return { request, run: () => runWorkspaceContext(() => guard.canActivate(context)) }
}

it.each([
	["GET", "/onboarding/application"],
	["PUT", "/onboarding/application"],
	["POST", "/onboarding/application/submit"],
	["POST", "/onboarding/application/documents"],
	["DELETE", `/onboarding/application/documents/${documentId}`],
	["GET", `/onboarding/applications/${applicantId}/documents/${documentId}`],
])("binds the verified home actor for %s %s only", async (method, path) => {
	const f = requestFor(method, path)
	await expect(f.run()).resolves.toBe(true)
	expect(f.request.currentActor).toMatchObject({ id: applicantId, companyId: null })
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
})

it.each([
	["POST", "/client-workspaces"],
	["GET", "/setup/state"],
	["GET", "/onboarding/applications"],
	["POST", "/onboarding/application/approve"],
	["GET", `/onboarding/applications/${otherId}/documents/${documentId}`],
	["DELETE", "/onboarding/application/documents/not-a-document-id"],
])("blocks %s %s while onboarding approval is pending", async (method, path) => {
	const f = requestFor(method, path)
	await expect(f.run()).rejects.toMatchObject({ status: 403 })
	expect(f.request.currentActor).toBeUndefined()
})

it("rejects unverified users and stale workspace bindings before accepting documents", async () => {
	const unverified = requestFor("POST", "/onboarding/application/documents", {
		emailVerified: false,
	})
	await expect(unverified.run()).rejects.toMatchObject({ status: 403 })
	const bound = requestFor("POST", "/onboarding/application/documents", {
		headers: { "x-workspace-user-id": applicantId, "x-workspace-company-id": "company-a" },
	})
	await expect(bound.run()).rejects.toMatchObject({ status: 403 })
})
