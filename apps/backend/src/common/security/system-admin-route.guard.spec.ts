import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { createDBClient } from "@repo/db/client"

import { SystemAdminService } from "@/modules/v1/system-admin/system-admin.service"

import { requireCurrentActor, requireHomeActor, type CurrentActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"
import { runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(async () => ({ companyId: "company-a", isAdmin: true })),
	WorkspaceAccessError: class extends Error {},
}))
jest.mock("./actor-policy", () => ({
	requireHomeActor: jest.fn(),
	requireCurrentActor: jest.fn(),
	isPlatformAdministrator: () => false,
}))
jest.mock("./bir-monitoring-access", () => ({ isBirMonitoringOfficerId: () => false }))
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))

const id = "510d591d-e694-457f-823f-09d7336e7119"
const originalEnvironment = process.env
const actor: CurrentActor = {
	id,
	companyId: null,
	branchId: null,
	name: "Administrator",
	email: "administrator@example.test",
	isSuspended: false,
	lockedAt: null,
	role: "accountant",
	isAdmin: false,
	mustChangePassword: false,
}

function configure(reviewers: string | undefined, administrators: string | undefined) {
	process.env = {
		...originalEnvironment,
		ONBOARDING_ADMIN_USER_IDS: reviewers,
		SYSTEM_ADMIN_USER_IDS: administrators,
	}
}

function activate(method: string, path: string, headers: Record<string, string> = {}) {
	jest.mocked(requireHomeActor).mockResolvedValue(actor)
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: () => ({ where: () => ({ limit: async () => [{ id: "session-a" }] }) }),
		}),
	} as unknown as ReturnType<typeof createDBClient>)
	const request = {
		method,
		path: `/api/v1${path}`,
		headers,
		session: { user: { id }, session: { id: "session-a" } },
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as ExecutionContext
	return runWorkspaceContext(() =>
		new FreshActorGuard({ getAllAndOverride: () => false } as unknown as Reflector).canActivate(
			context
		)
	)
}

describe("system administration access", () => {
	afterEach(() => {
		process.env = originalEnvironment
	})

	it("lets a listed administrator read system data only", async () => {
		configure(id, id)
		await expect(activate("GET", "/system-admin/invoices")).resolves.toBe(true)
		for (const [method, path] of [
			["POST", "/system-admin/invoices"],
			["PATCH", "/system-admin/users"],
			["DELETE", "/system-admin/companies"],
			["GET", "/system-administration"],
			["GET", "/sales-invoice-official-receipt/invoices"],
			["GET", "/users"],
		] as const)
			await expect(activate(method, path)).rejects.toMatchObject({ status: 403 })
		await expect(
			activate("GET", "/system-admin/invoices", { "x-workspace-company-id": "company-a" })
		).rejects.toMatchObject({ status: 403 })
	})

	it("refuses a reviewer who is not a listed administrator", async () => {
		configure(id, undefined)
		await expect(activate("GET", "/system-admin/overview")).rejects.toMatchObject({ status: 403 })
	})

	it("checks the list again in the service, before any query, for every read", async () => {
		const select = jest.fn()
		jest
			.mocked(createDBClient)
			.mockReturnValue({ select } as unknown as ReturnType<typeof createDBClient>)
		jest.mocked(requireCurrentActor).mockResolvedValue(actor)
		const service = new SystemAdminService()
		const reads = [
			() => service.overview(id),
			() => service.companies(id, {}),
			() => service.invoices(id, {}),
			() => service.invoice(id, 1),
			() => service.customers(id, {}),
			() => service.users(id, {}),
			() => service.auditTrail(id, {}),
		]
		for (const [reviewers, administrators] of [
			[id, undefined],
			[undefined, id],
			[undefined, undefined],
		]) {
			configure(reviewers, administrators)
			for (const read of reads) await expect(read()).rejects.toMatchObject({ status: 403 })
		}
		expect(select).not.toHaveBeenCalled()
	})
})
