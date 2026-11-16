import { ForbiddenException, UnauthorizedException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import { assertOverrideDeleteActor, type OverrideDeleteActor } from "./override-delete.auth"

jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(),
	WorkspaceAccessError: class extends Error {},
}))

const actor: OverrideDeleteActor = {
	id: "admin-a",
	sessionId: "session-a",
	companyId: "client-a",
	name: "Administrator",
	email: "administrator@example.invalid",
	role: "super_administrator",
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
}
const home = { ...actor, companyId: "firm-a", role: "accountant" as const, isAdmin: false }
const access = {
	companyId: "client-a",
	homeCompanyId: "firm-a",
	role: "super_administrator" as const,
	isAdmin: true,
	isClientWorkspace: true,
	workspaceRole: "administrator" as const,
	isReadOnlyWorkspace: false,
}
function fixture(changed: Record<string, unknown> = {}, sessionExists = true) {
	const execute = jest
		.fn()
		.mockResolvedValueOnce({ rows: [{ ...home, ...changed }] })
		.mockResolvedValueOnce({ rows: sessionExists ? [{ id: actor.sessionId }] : [] })
		.mockResolvedValue({ rows: [] })
	return { db: { execute } as never, execute }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(resolveWorkspaceAccess).mockResolvedValue(access)
})

it("revalidates and locks the live managed-client administrator grant", async () => {
	const f = fixture()
	await expect(assertOverrideDeleteActor(f.db, actor)).resolves.toMatchObject({
		companyId: "client-a",
		isAdmin: true,
		sessionId: "session-a",
	})
	expect(resolveWorkspaceAccess).toHaveBeenCalledWith(f.db, {
		userId: "admin-a",
		sessionId: "session-a",
		homeCompanyId: "firm-a",
		homeRole: "accountant",
		homeIsAdmin: false,
	})
	const queries = f.execute.mock.calls.map(([query]) => new PgDialect().sqlToQuery(query))
	expect(queries).toHaveLength(4)
	expect(queries.every(query => query.sql.includes("FOR SHARE"))).toBe(true)
	expect(queries[0]?.params).toEqual(["admin-a"])
	expect(queries[1]?.params).toEqual(["session-a", "admin-a"])
	expect(queries[2]?.params).toEqual(["firm-a", "client-a"])
	expect(queries[3]?.params).toEqual(["client-a", "admin-a"])
	expect(queries.every(query => !/\b(?:INSERT|UPDATE|DELETE)\b/.test(query.sql))).toBe(true)
})

it.each([
	{ companyId: "client-b" },
	{ isAdmin: false, role: "super_administrator" as const },
	{ isReadOnlyWorkspace: true },
])("rejects changed selection, revoked grants or read-only access: %j", async changed => {
	const f = fixture()
	jest.mocked(resolveWorkspaceAccess).mockResolvedValue({ ...access, ...changed })
	await expect(assertOverrideDeleteActor(f.db, actor)).rejects.toBeInstanceOf(ForbiddenException)
})

it.each([{ isSuspended: true }, { lockedAt: new Date() }])(
	"rejects an account disabled after preview: %j",
	async changed => {
		const f = fixture(changed)
		await expect(assertOverrideDeleteActor(f.db, actor)).rejects.toBeInstanceOf(
			UnauthorizedException
		)
		expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
	}
)

it("rejects a newly required password change", async () => {
	const f = fixture({ mustChangePassword: true })
	await expect(assertOverrideDeleteActor(f.db, actor)).rejects.toBeInstanceOf(ForbiddenException)
	expect(f.execute).toHaveBeenCalledTimes(1)
})

it("rejects an expired or missing live session before querying source records", async () => {
	const f = fixture({}, false)
	await expect(assertOverrideDeleteActor(f.db, actor)).rejects.toBeInstanceOf(UnauthorizedException)
	expect(f.execute).toHaveBeenCalledTimes(2)
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
})

it("requires an authenticated session identity", async () => {
	const f = fixture()
	await expect(assertOverrideDeleteActor(f.db, { ...actor, sessionId: "" })).rejects.toBeInstanceOf(
		UnauthorizedException
	)
	expect(f.execute).not.toHaveBeenCalled()
})

it("turns revoked workspace access into a safe reload response", async () => {
	const f = fixture()
	jest
		.mocked(resolveWorkspaceAccess)
		.mockRejectedValue(new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED"))
	await expect(assertOverrideDeleteActor(f.db, actor)).rejects.toThrow(
		"Workspace changed. Reload before continuing."
	)
})
