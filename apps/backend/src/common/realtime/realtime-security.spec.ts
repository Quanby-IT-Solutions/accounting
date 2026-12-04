import { getAuth } from "@repo/auth"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { requireHomeActor } from "@/common/security/actor-policy"

import { RealtimeGateway } from "./realtime.gateway"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@/config/env.config", () => ({ env: { CORS_ORIGINS: "https://app.example.test" } }))
jest.mock("@/common/security/actor-policy", () => ({
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: (id: string) => id === "platform",
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/workspace-access", () => ({ resolveWorkspaceAccess: jest.fn() }))

function client(id: string, cookie: string = id) {
	return {
		id,
		connected: true,
		handshake: {
			headers: { cookie, origin: "https://app.example.test" },
			auth: { role: "super_administrator", userId: "victim" },
		},
		join: jest.fn(),
		disconnect: jest.fn(),
		emit: jest.fn(),
	} as any
}

describe("authenticated company realtime delivery", () => {
	let gateway: RealtimeGateway
	let revoked: Set<string>
	let actors: Record<string, any>
	beforeEach(() => {
		gateway = new RealtimeGateway()
		revoked = new Set()
		actors = {
			a: { id: "a", companyId: "company-a", role: "super_administrator" },
			b: { id: "b", companyId: "company-b", role: "super_administrator" },
		}
		jest.mocked(getAuth).mockReturnValue({
			api: {
				getSession: async ({ headers }: any) => {
					const id = headers.get("cookie")
					return actors[id] && !revoked.has(id)
						? { user: { id }, session: { id: `session-${id}` } }
						: null
				},
			},
		} as any)
		jest.mocked(requireHomeActor).mockImplementation(async id => {
			if (!actors[id!] || actors[id!].isSuspended) throw new Error("Unavailable")
			return actors[id!]
		})
		jest.mocked(resolveWorkspaceAccess).mockImplementation(async (_db, input) => ({
			companyId: actors[input.userId].companyId,
			homeCompanyId: actors[input.userId].companyId,
			role: actors[input.userId].role,
			isAdmin: Boolean(actors[input.userId].isAdmin),
			isClientWorkspace: Boolean(actors[input.userId].workspaceRole),
			workspaceRole: actors[input.userId].workspaceRole ?? null,
			isFirmAdmin: false,
			isReadOnlyWorkspace: actors[input.userId].workspaceRole === "viewer",
		}))
	})
	afterEach(() => {
		for (const item of (gateway as any).clients.values()) gateway.handleDisconnect(item.client)
	})
	it("rejects an unauthenticated or disallowed-origin handshake", async () => {
		const anonymous = client("anonymous")
		await gateway.handleConnection(anonymous)
		expect(anonymous.disconnect).toHaveBeenCalledWith(true)
		const wrongOrigin = client("a")
		wrongOrigin.handshake.headers.origin = "https://evil.example"
		await gateway.handleConnection(wrongOrigin)
		expect(wrongOrigin.disconnect).toHaveBeenCalledWith(true)
		expect(wrongOrigin.join).not.toHaveBeenCalled()
	})
	it("checks socket sessions without silently extending the browser idle timeout", async () => {
		const auth = getAuth()
		const getSession = jest.fn(auth.api.getSession)
		jest.mocked(getAuth).mockReturnValue({ api: { getSession } } as any)
		const a = client("a")
		await gateway.handleConnection(a)
		await (gateway as any).validateClient(a)
		expect(getSession).toHaveBeenCalledTimes(2)
		for (const [input] of getSession.mock.calls) {
			expect(input?.query).toEqual({ disableCookieCache: true, disableRefresh: true })
		}
	})
	it("ignores claimed handshake identity and rejects foreign subscription identities", async () => {
		const a = client("a")
		await gateway.handleConnection(a)
		expect(a.join).toHaveBeenCalledWith("company:company-a")
		expect(a.join).not.toHaveBeenCalledWith("user:victim")
		await expect(gateway.handleSubscribe(a, { userId: "b" })).resolves.toEqual({ ok: false })
		await expect(
			gateway.handleSubscribe(a, { collections: [{ moduleKey: "../company-b" }] })
		).resolves.toEqual({ ok: false })
	})
	it("delivers company events only to that company, including an all-audience notification", async () => {
		const a = client("a"),
			b = client("b")
		await gateway.handleConnection(a)
		await gateway.handleConnection(b)
		a.emit.mockClear()
		b.emit.mockClear()
		await (gateway as any).deliver("notification.created", { title: "Private" }, "company-a", "all")
		expect(a.emit).toHaveBeenCalledWith("notification.created", { title: "Private" })
		expect(b.emit).not.toHaveBeenCalled()
	})
	it("revokes previously connected clients before any broadcast", async () => {
		const a = client("a")
		await gateway.handleConnection(a)
		a.emit.mockClear()
		revoked.add("a")
		await (gateway as any).deliver("collection.updated", {}, "company-a")
		expect(a.disconnect).toHaveBeenCalledWith(true)
		expect(a.emit).not.toHaveBeenCalled()
	})
	it("disconnects reassigned or suspended users before emitting", async () => {
		const a = client("a")
		await gateway.handleConnection(a)
		a.emit.mockClear()
		actors.a.companyId = "company-b"
		await (gateway as any).deliver("collection.updated", {}, "company-a")
		expect(a.disconnect).toHaveBeenCalledWith(true)
		expect(a.emit).not.toHaveBeenCalled()
	})
	it("disconnects a client whose membership was downgraded even when its legacy role is unchanged", async () => {
		actors.a.workspaceRole = "administrator"
		actors.a.isAdmin = true
		const a = client("a")
		await gateway.handleConnection(a)
		a.emit.mockClear()
		actors.a.workspaceRole = "viewer"
		actors.a.isAdmin = false
		await (gateway as any).deliver("collection.updated", {}, "company-a")
		expect(a.disconnect).toHaveBeenCalledWith(true)
		expect(a.emit).not.toHaveBeenCalled()
	})
	it("announces server-derived readiness after both company rooms have joined", async () => {
		const a = client("a")
		await gateway.handleConnection(a)
		expect(a.emit).toHaveBeenCalledWith("realtime.ready", {
			companyId: "company-a",
			userId: "a",
		})
		expect(a.join.mock.invocationCallOrder[1]).toBeLessThan(a.emit.mock.invocationCallOrder[0])
	})
	it("cleans up clients and timers when a room join fails or the app shuts down", async () => {
		const failed = client("a")
		failed.join.mockRejectedValueOnce(new Error("join failed"))
		await gateway.handleConnection(failed)
		expect(failed.disconnect).toHaveBeenCalledWith(true)
		expect((gateway as any).clients.size).toBe(0)
		expect(failed.emit).not.toHaveBeenCalled()
		const a = client("a")
		await gateway.handleConnection(a)
		gateway.onApplicationShutdown()
		expect(a.disconnect).toHaveBeenCalledWith(true)
		expect((gateway as any).clients.size).toBe(0)
	})
	it("does not emit if the socket disconnects while its session is being revalidated", async () => {
		const a = client("a")
		await gateway.handleConnection(a)
		a.emit.mockClear()
		let release!: (value: unknown) => void
		jest.mocked(getAuth).mockReturnValue({
			api: {
				getSession: () =>
					new Promise(resolve => {
						release = resolve
					}),
			},
		} as any)
		const pending = (gateway as any).deliver("collection.updated", {}, "company-a")
		gateway.handleDisconnect(a)
		release({ user: { id: "a" }, session: { id: "session-a" } })
		await pending
		expect(a.emit).not.toHaveBeenCalled()
	})
})
