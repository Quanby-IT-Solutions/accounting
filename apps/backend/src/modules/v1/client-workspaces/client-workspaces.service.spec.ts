import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	companies,
	companyOnboardingProgress,
	companyWorkspaceMemberships,
	sessions,
	users,
} from "@repo/db/schema"
import {
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
} from "@repo/db/workspace-access"

import { requireHomeActor } from "@/common/security/actor-policy"

import { ClientWorkspacesService } from "./client-workspaces.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({ requireHomeActor: jest.fn() }))
jest.mock("@repo/db/workspace-access", () => ({
	...jest.requireActual("../../../../../../packages/db/src/workspace-access"),
	resolveWorkspaceAccess: jest.fn(),
	resolveCompanyWorkspaceAccess: jest.fn(),
}))

const actor = {
	id: "manager",
	companyId: "firm-a",
	role: "super_administrator",
	isAdmin: true,
	name: "Firm manager",
} as const
const firm = {
	id: "firm-a",
	legalName: "Example accounting",
	tradeName: "Example",
	tin: "123456789",
	managingFirmCompanyId: null,
	workspaceType: "accounting_firm",
	workspaceStatus: "active",
}
const client = {
	...firm,
	id: "client-a",
	legalName: "Client A",
	managingFirmCompanyId: "firm-a",
	workspaceType: "business",
}
const access = {
	companyId: client.id,
	homeCompanyId: firm.id,
	role: "accountant",
	isAdmin: false,
	isClientWorkspace: true,
	workspaceRole: "accountant",
	isReadOnlyWorkspace: false,
} as const
function selection(rows: unknown[]) {
	const query: any = {
		then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const name of ["from", "where", "limit", "for", "innerJoin"])
		query[name] = jest.fn(() => query)
	return query
}
function fixture(rows: unknown[][]) {
	const queries = rows.map(selection)
	const writes: { table: unknown; operation: string; values?: any; filter?: any }[] = []
	const db: any = {
		select: jest.fn(),
		execute: jest.fn(),
		insert: (table: unknown) => ({
			values: (values: unknown) => {
				writes.push({ table, operation: "insert", values })
				return {
					then: (resolve: (value: unknown) => unknown) => Promise.resolve(undefined).then(resolve),
					onConflictDoUpdate: async () => undefined,
				}
			},
		}),
		update: (table: unknown) => ({
			set: (values: unknown) => ({
				where: async (filter: unknown) => {
					writes.push({ table, operation: "update", values, filter })
				},
			}),
		}),
		delete: (table: unknown) => ({
			where: async (filter: unknown) => {
				writes.push({ table, operation: "delete", filter })
			},
		}),
	}
	queries.forEach(query => db.select.mockReturnValueOnce(query))
	db.transaction = jest.fn((work: (transaction: unknown) => unknown) => work(db))
	jest.mocked(createDBClient).mockReturnValue(db)
	jest.mocked(requireHomeActor).mockResolvedValue(actor as never)
	jest.mocked(resolveWorkspaceAccess).mockResolvedValue(access)
	jest.mocked(resolveCompanyWorkspaceAccess).mockResolvedValue(access)
	return { service: new ClientWorkspacesService(), db, writes, queries }
}
function filter(query: ReturnType<typeof selection>) {
	return new PgDialect().sqlToQuery(query.where.mock.calls[0][0])
}

describe("separate client workspace administration", () => {
	it("creates only a fresh client, its onboarding and explicit grant without reassigning the user", async () => {
		const { service, writes } = fixture([[firm], [{ id: actor.id }], [firm]])
		const result = await service.create(actor.id, { legalName: "Client A" })
		expect(result.companyId).toEqual(expect.any(String))
		expect(
			writes.find(write => write.table === companies && write.operation === "insert")?.values
		).toMatchObject({
			id: result.companyId,
			managingFirmCompanyId: firm.id,
			legalName: "Client A",
			status: "draft",
			workspaceStatus: "active",
			accountsInitializedAt: null,
			taxCodesInitializedAt: null,
		})
		expect(writes.find(write => write.table === companyWorkspaceMemberships)?.values).toMatchObject(
			{ companyId: result.companyId, userId: actor.id, role: "administrator" }
		)
		expect(writes.some(write => write.table === companyOnboardingProgress)).toBe(true)
		expect(writes.some(write => write.table === auditLogs)).toBe(true)
		expect(writes.some(write => write.table === users)).toBe(false)
	})
	it("rejects non-manager creation and refuses to take over an existing TIN", async () => {
		const denied = fixture([[firm]])
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
		await expect(denied.service.create(actor.id, { legalName: "Client" })).rejects.toMatchObject({
			status: 403,
		})
		expect(denied.writes).toHaveLength(0)
		const duplicate = fixture([[firm], [{ id: actor.id }], [firm], [{ id: "existing-company" }]])
		await expect(
			duplicate.service.create(actor.id, { legalName: "Client", tin: "123-456-789" })
		).rejects.toMatchObject({ status: 409 })
		expect(duplicate.writes).toHaveLength(0)
	})
	it("switches only the caller's locked live session after explicit target authorization", async () => {
		const { service, writes, queries } = fixture([
			[{ id: "session-a", activeCompanyId: null }],
			[{ finishedAt: new Date() }],
		])
		await expect(service.switch(actor.id, "session-a", client.id)).resolves.toEqual({
			companyId: client.id,
			redirectTo: "/dashboard",
		})
		expect(filter(queries[0]!).params).toEqual(expect.arrayContaining(["session-a", actor.id]))
		expect(queries[0]!.for).toHaveBeenCalledWith("update")
		expect(resolveCompanyWorkspaceAccess).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: actor.id,
				sessionId: "session-a",
				companyId: client.id,
				homeCompanyId: firm.id,
			})
		)
		const change = writes.find(write => write.table === sessions)!
		expect(change.values.activeCompanyId).toBe(client.id)
		expect(new PgDialect().sqlToQuery(change.filter).params).toEqual(["session-a", actor.id])
		expect(writes.some(write => write.table === users)).toBe(false)
	})
	it("rejects missing sessions and revoked or foreign target grants before any switch write", async () => {
		const expired = fixture([[]])
		await expect(expired.service.switch(actor.id, "expired", client.id)).rejects.toMatchObject({
			status: 401,
		})
		expect(expired.writes).toHaveLength(0)
		const revoked = fixture([[{ id: "session-a" }]])
		jest
			.mocked(resolveCompanyWorkspaceAccess)
			.mockRejectedValue(new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED"))
		await expect(revoked.service.switch(actor.id, "session-a", "foreign")).rejects.toMatchObject({
			status: 403,
		})
		expect(revoked.writes).toHaveLength(0)
	})
	it("limits staff metadata to assigned clients while firm administrators can enter every managed client", async () => {
		const { service } = fixture([
			[firm],
			[client, { ...client, id: "unassigned" }],
			[{ companyId: client.id, role: "accountant" }],
			[],
		])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, isAdmin: false, role: "accountant" } as never)
		const result = await service.list(actor.id, "session")
		expect(result.canManage).toBe(false)
		expect(result.staff).toEqual([])
		expect(result.workspaces.map(workspace => workspace.id)).toEqual([firm.id, client.id])
		expect(result.selectorPolicy).toEqual({
			visible: false,
			mode: "accountant",
			activeClientCount: 1,
		})
		expect(result.workspaces.find(workspace => workspace.isHome)?.canEnter).toBe(false)
		const manager = fixture([[firm], [client], [], [], []])
		const directory = await manager.service.list(actor.id, "session")
		expect(directory.workspaces.find(workspace => workspace.id === client.id)).toMatchObject({
			role: "administrator",
			canEnter: true,
		})
		expect(directory.selectorPolicy).toEqual({
			visible: true,
			mode: "firm_admin",
			activeClientCount: 1,
		})
	})
	it.each([0, 1, 2, 3])(
		"shows an accountant selector only for multiple assigned active clients (%i)",
		async count => {
			const clients = Array.from({ length: count }, (_, i) => ({ ...client, id: `client-${i}` }))
			const archived = { ...client, id: "archived", workspaceStatus: "archived" }
			const f = fixture([
				[firm],
				[...clients, archived, { ...client, id: "unassigned" }],
				[...clients, archived].map(c => ({ companyId: c.id, role: "accountant" })),
				[],
			])
			jest
				.mocked(requireHomeActor)
				.mockResolvedValue({ ...actor, isAdmin: false, role: "accountant" } as never)
			const directory = await f.service.list(actor.id, "session")
			expect(directory.selectorPolicy).toEqual({
				visible: count >= 2,
				mode: "accountant",
				activeClientCount: count,
			})
			expect(directory.workspaces.some(w => w.id === "unassigned")).toBe(false)
		}
	)
	it.each([
		{ home: firm, account: { ...actor, isAdmin: false, role: "super_administrator" } },
		{ home: { ...firm, workspaceType: "business" }, account: actor },
		{ home: firm, account: actor, noClients: true },
	])(
		"keeps the selector hidden for ineligible roles, standalone firms or no clients",
		async ({ home, account, noClients }) => {
			const f = fixture([[home], noClients ? [] : [client], [], [], []])
			jest.mocked(requireHomeActor).mockResolvedValue(account as never)
			expect((await f.service.list(actor.id, "session")).selectorPolicy.visible).toBe(false)
		}
	)
	it("denies membership changes for a client outside the home firm", async () => {
		const { service, writes, queries } = fixture([[firm], [{ id: actor.id }], [firm], []])
		await expect(
			service.assign(actor.id, "foreign-client", "foreign-user", "administrator")
		).rejects.toMatchObject({ status: 404 })
		expect(filter(queries[3]!).params).toEqual(["foreign-client", firm.id])
		expect(writes).toHaveLength(0)
	})
	it("rejects assigning an employee outside the home firm", async () => {
		const { service, writes, queries } = fixture([[firm], [{ id: actor.id }], [firm], [client], []])
		await expect(
			service.assign(actor.id, client.id, "foreign-user", "viewer")
		).rejects.toMatchObject({ status: 404 })
		expect(filter(queries[4]!).params).toEqual(expect.arrayContaining(["foreign-user", firm.id]))
		expect(writes).toHaveLength(0)
	})
	it("archives the owned workspace without deleting memberships, sessions or accounting records", async () => {
		const { service, writes } = fixture([[firm], [{ id: actor.id }], [firm], [client]])
		await expect(service.setStatus(actor.id, client.id, "archived")).resolves.toEqual({
			ok: true,
			status: "archived",
		})
		expect(writes.filter(write => write.operation === "update")).toEqual([
			expect.objectContaining({
				table: companies,
				values: expect.objectContaining({ workspaceStatus: "archived" }),
			}),
		])
		expect(writes.some(write => write.operation === "delete")).toBe(false)
	})
})
