import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { createDBClient } from "@repo/db/client"
import { sessions, users } from "@repo/db/schema"

import { FreshActorGuard } from "./fresh-actor.guard"
import { assertOnboardingAdministrator } from "./onboarding-administration"
import { runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/workspace-access", () => ({ resolveWorkspaceAccess: jest.fn() }))
jest.mock("./bir-monitoring-access", () => ({ isBirMonitoringOfficerId: () => false }))
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))

const reviewer = {
	id: "510d591d-e694-457f-823f-09d7336e7119",
	email: "google-reviewer@example.test",
	name: "Reviewer",
	emailVerified: true,
	restrictedRedirectPath: "/onboarding",
	companyId: null,
	isAdmin: false,
	role: "accountant",
	lockedAt: null,
	isSuspended: false,
	mustChangePassword: false,
}
const otherId = "0519a8f5-2ea3-4ae0-80ba-3cb26a0b49d2"
const activeSession = { id: "test-session", activeCompanyId: null }
const environment = process.env

beforeEach(() => {
	process.env = {
		...environment,
		ONBOARDING_ADMIN_USER_IDS: reviewer.id,
		ONBOARDING_GOOGLE_REVIEWER_IDENTITY: `${reviewer.id}:${reviewer.email}`,
	}
	jest.clearAllMocks()
})

afterEach(() => {
	process.env = environment
})

function authorize(method: string, path: string) {
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: (table: unknown) => ({
				where: () => ({
					limit: async () => {
						if (table === users) return [reviewer]
						if (table === sessions) return [activeSession]
						throw new Error("Unexpected database read")
					},
				}),
			}),
		}),
	} as unknown as ReturnType<typeof createDBClient>)
	const request = {
		method,
		path: `/api/v1${path}`,
		session: { user: { id: reviewer.id }, session: { id: activeSession.id } },
		currentActor: undefined,
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as ExecutionContext
	const guard = new FreshActorGuard({ getAllAndOverride: () => false } as unknown as Reflector)
	return runWorkspaceContext(async () => {
		await guard.canActivate(context)
		return request.currentActor
	})
}

it("authorizes review for the assigned Google applicant using its fresh account row", async () => {
	await expect(authorize("POST", `/onboarding/review/${otherId}/decision`)).resolves.toMatchObject({
		id: reviewer.id,
		companyId: null,
		isAdmin: false,
		onboardingRequired: false,
	})
	await expect(assertOnboardingAdministrator(reviewer.id)).resolves.toMatchObject({
		id: reviewer.id,
		onboardingRequired: false,
	})
})

it.each([
	["POST", "/onboarding/application/submit"],
	["GET", "/setup/state"],
])("denies a designated reviewer's %s %s", async (method, path) => {
	await expect(authorize(method, path)).rejects.toMatchObject({ status: 403 })
})

it("requires the exact verified email recorded on the account for both guard and service", async () => {
	process.env.ONBOARDING_GOOGLE_REVIEWER_IDENTITY = `${reviewer.id}:different@example.test`

	await expect(authorize("GET", "/onboarding/review")).rejects.toMatchObject({ status: 403 })
	await expect(assertOnboardingAdministrator(reviewer.id)).rejects.toMatchObject({ status: 403 })
})
