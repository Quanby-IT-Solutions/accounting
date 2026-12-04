import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	companies,
	companyOnboardingProgress,
	companyWorkspaceMemberships,
	sessions,
	userRoleEnum,
	users,
} from "@repo/db/schema"
import {
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
} from "@repo/db/workspace-access"

import { isPlatformAdministrator, requireHomeActor } from "@/common/security/actor-policy"

import { ClientWorkspacesService } from "./client-workspaces.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => true),
}))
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
const personal = { ...client, id: "personal-a", managingFirmCompanyId: null, createdById: actor.id }
const access = {
	companyId: client.id,
	homeCompanyId: firm.id,
	role: "accountant",
	isAdmin: false,
	isClientWorkspace: true,
	workspaceRole: "accountant",
	isFirmAdmin: false,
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
		execute: jest.fn().mockResolvedValue([]),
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
	jest.mocked(isPlatformAdministrator).mockReturnValue(true)
	jest.mocked(requireHomeActor).mockClear()
	jest.mocked(requireHomeActor).mockResolvedValue(actor as never)
	jest.mocked(resolveWorkspaceAccess).mockResolvedValue(access)
	jest.mocked(resolveCompanyWorkspaceAccess).mockResolvedValue(access)
	const service = new ClientWorkspacesService()
	const originClients = jest.spyOn(service as any, "firmOriginClients").mockResolvedValue([])
	return { service, db, writes, queries, originClients }
}
function filter(query: ReturnType<typeof selection>) {
	return new PgDialect().sqlToQuery(query.where.mock.calls[0][0])
}

describe("separate client workspace administration", () => {
	it("includes legacy proven firm-origin clients without extending assignment/archive ownership", async () => {
		const origin = {
			...client,
			id: "staff-origin",
			managingFirmCompanyId: null,
			createdById: "staff",
		}
		const archived = { ...origin, id: "archived-origin", workspaceStatus: "archived" }
		const { service, originClients } = fixture([[firm], [client], [], [], [], []])
		originClients.mockResolvedValue([origin, archived])
		const result = await service.list(actor.id, "session")
		expect(result).toMatchObject({
			canManage: true,
			creationScope: "firm",
			selectorPolicy: { mode: "firm_admin", activeClientCount: 2 },
		})
		expect(result.workspaces.find(workspace => workspace.id === origin.id)).toMatchObject({
			role: "administrator",
			canEnter: true,
			canManage: false,
		})
		expect(result.workspaces.find(workspace => workspace.id === archived.id)).toMatchObject({
			canEnter: false,
			canManage: false,
		})
		expect(result.workspaces.find(workspace => workspace.id === client.id)?.canManage).toBe(true)
	})
	it("does not promote default-role viewers to firm-wide discovery or managed creation", async () => {
		const { service, originClients } = fixture([[firm], [client], [], [], []])
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
		const result = await service.list(actor.id, "session")
		expect(originClients).not.toHaveBeenCalled()
		expect(result).toMatchObject({ canManage: false, creationScope: "standalone" })
		expect(result.workspaces.map(workspace => workspace.id)).toEqual([firm.id])
	})
	it.each([
		{ ...firm, workspaceStatus: "archived" },
		{ ...firm, managingFirmCompanyId: "another-firm" },
		{ ...firm, workspaceType: "unsupported" },
	])("does not discover legacy origin clients outside an active root firm", async home => {
		const { service, originClients } = fixture([[home], [], [], [], [], []])
		await service.list(actor.id, "session")
		expect(originClients).not.toHaveBeenCalled()
	})
	it("uses the same frozen creation proof in directory discovery as the resolver", async () => {
		const { service, originClients, queries } = fixture([[]])
		originClients.mockRestore()
		await (service as any).firmOriginClients(firm)
		const query = filter(queries[0]!)
		expect(query.params).toEqual([firm.id])
		expect(query.sql).toContain('workspace_origin.company_id="companies"."id"')
		expect(query.sql).toContain('workspace_origin.user_id="companies"."created_by_id"')
		expect(query.sql).toContain("workspace_origin.new_values ? 'managingFirmCompanyId'")
		expect(query.sql).toContain(
			"workspace_origin.new_values->'managingFirmCompanyId'='null'::jsonb"
		)
		expect(query.sql).not.toContain('"users"')
	})
	it.each(["accountant", "viewer"] as const)(
		"uses fresh home-admin authority for all managed clients while the active client role is %s",
		async activeRole => {
			const clients = [client, { ...client, id: "client-b" }, { ...client, id: "client-c" }]
			const { service, writes } = fixture([
				[firm],
				clients,
				[],
				[
					{ companyId: "client-b", role: "viewer" },
					{ companyId: "client-c", role: "accountant" },
				],
				[],
				[],
			])
			jest.mocked(resolveWorkspaceAccess).mockResolvedValue({
				...access,
				role: activeRole === "viewer" ? "super_administrator" : "accountant",
				workspaceRole: activeRole,
				isAdmin: false,
				isFirmAdmin: false,
				isReadOnlyWorkspace: activeRole === "viewer",
			})
			const directory = await service.list(actor.id, "session")
			expect(requireHomeActor).toHaveBeenCalledWith(actor.id)
			expect(resolveWorkspaceAccess).toHaveBeenCalledWith(
				expect.anything(),
				expect.objectContaining({ homeCompanyId: firm.id, homeIsAdmin: true })
			)
			expect(directory).toMatchObject({
				canManage: true,
				activeCompanyId: client.id,
				selectorPolicy: { mode: "firm_admin", visible: true, activeClientCount: 3 },
			})
			expect(
				directory.workspaces
					.filter(workspace => !workspace.isHome)
					.map(workspace => ({
						id: workspace.id,
						role: workspace.role,
						canEnter: workspace.canEnter,
					}))
			).toEqual(clients.map(company => ({ id: company.id, role: "administrator", canEnter: true })))
			expect(writes).toEqual([])
		}
	)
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
	it.each(userRoleEnum.enumValues)(
		"lets non-admin home role %s create only its own new-client grant",
		async role => {
			const current = { ...actor, role, isAdmin: false }
			const { service, writes, db, queries } = fixture([
				[firm],
				[{ id: actor.id }],
				...(role === "accountant" ? [[firm]] : []),
			])
			jest.mocked(requireHomeActor).mockResolvedValue(current as never)
			const result = await service.create(actor.id, { legalName: "Own new client" })
			expect(jest.mocked(requireHomeActor).mock.invocationCallOrder[0]).toBeLessThan(
				db.transaction.mock.invocationCallOrder[0]
			)
			expect(filter(queries[1]!).params).toEqual([actor.id, firm.id, role, false, false, false])
			expect(filter(queries[1]!).sql).toContain('"users"."locked_at" is null')
			expect(queries[1]!.for).toHaveBeenCalledWith("share")
			expect(db.select).toHaveBeenCalledTimes(role === "accountant" ? 3 : 2)
			if (role === "accountant") expect(queries[2]!.for).toHaveBeenCalledWith("update")
			expect(writes.filter(write => write.table === companyWorkspaceMemberships)).toEqual([
				expect.objectContaining({
					operation: "insert",
					values: {
						companyId: result.companyId,
						userId: actor.id,
						role: "administrator",
						grantedByUserId: actor.id,
					},
				}),
			])
			expect(
				writes.find(write => write.table === companies && write.operation === "insert")?.values
			).toMatchObject({
				id: result.companyId,
				managingFirmCompanyId: role === "accountant" ? firm.id : null,
				createdById: actor.id,
			})
			expect(writes.find(write => write.table === auditLogs)?.values).toMatchObject({
				companyId: result.companyId,
				userId: actor.id,
				action: "create",
				module: "client-workspaces",
				entityId: result.companyId,
				newValues: {
					homeCompanyId: firm.id,
					managingFirmCompanyId: role === "accountant" ? firm.id : null,
				},
			})
			expect(
				writes.some(
					write => write.table === users || write.table === sessions || write.operation === "update"
				)
			).toBe(false)
		}
	)
	it("atomically enables a default root business when its accountant explicitly creates a company client", async () => {
		const business = { ...firm, workspaceType: "business" }
		const { service, writes, queries } = fixture([[business], [{ id: actor.id }], [business]])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, isAdmin: false, role: "accountant" } as never)
		const result = await service.create(actor.id, { legalName: "First company client" })
		expect(queries[1]!.for).toHaveBeenCalledWith("share")
		expect(queries[2]!.for).toHaveBeenCalledWith("update")
		expect(writes[0]).toMatchObject({
			table: companies,
			operation: "update",
			values: { workspaceType: "accounting_firm" },
		})
		expect(
			writes.find(write => write.table === companies && write.operation === "insert")?.values
		).toMatchObject({
			id: result.companyId,
			managingFirmCompanyId: firm.id,
			createdById: actor.id,
		})
		expect(writes.filter(write => write.table === companyWorkspaceMemberships)).toEqual([
			expect.objectContaining({
				values: {
					companyId: result.companyId,
					userId: actor.id,
					role: "administrator",
					grantedByUserId: actor.id,
				},
			}),
		])
		expect(writes.find(write => write.table === auditLogs)?.values.newValues).toMatchObject({
			homeCompanyId: firm.id,
			managingFirmCompanyId: firm.id,
		})
		expect(writes.some(write => write.table === users || write.table === sessions)).toBe(false)
	})
	it.each([
		{ title: "no home", home: null },
		{ title: "managed home", home: { ...firm, managingFirmCompanyId: "other-firm" } },
		{ title: "archived home", home: { ...firm, workspaceStatus: "archived" } },
	])("keeps accountant creation standalone for $title", async ({ home }) => {
		const { service, writes } = fixture([...(home ? [[home]] : []), [{ id: actor.id }]])
		jest.mocked(requireHomeActor).mockResolvedValue({
			...actor,
			role: "accountant",
			isAdmin: false,
			companyId: home ? firm.id : null,
		} as never)
		const result = await service.create(actor.id, { legalName: "New standalone client" })
		expect(writes.find(write => write.table === companies)?.values).toMatchObject({
			id: result.companyId,
			managingFirmCompanyId: null,
		})
		expect(
			writes.some(
				write => write.operation === "update" || write.table === users || write.table === sessions
			)
		).toBe(false)
	})
	it.each([
		null,
		{ ...firm, workspaceStatus: "archived" },
		{ ...firm, managingFirmCompanyId: "other-firm" },
		{ ...firm, workspaceType: "unsupported" },
	])(
		"rejects accountant managed creation if the locked home loses firm eligibility",
		async lockedHome => {
			const { service, writes } = fixture([
				[firm],
				[{ id: actor.id }],
				lockedHome ? [lockedHome] : [],
			])
			jest
				.mocked(requireHomeActor)
				.mockResolvedValue({ ...actor, role: "accountant", isAdmin: false } as never)
			await expect(service.create(actor.id, { legalName: "New client" })).rejects.toMatchObject({
				status: 403,
			})
			expect(writes).toEqual([])
		}
	)
	it("advertises firm creation for the raw accountant without granting firm administration", async () => {
		const { service } = fixture([[firm], [], [], [], []])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, role: "accountant", isAdmin: false } as never)
		expect(await service.list(actor.id, "session")).toMatchObject({
			creationScope: "firm",
			canManage: false,
			staff: [],
		})
	})
	it("discovers and opens all 23 proven legacy clients under a default root business without changing its type", async () => {
		const business = { ...firm, workspaceType: "business" }
		const origins = Array.from({ length: 23 }, (_, index) => ({
			...client,
			id: `legacy-${index}`,
			managingFirmCompanyId: null,
			createdById: `staff-${index}`,
		}))
		const { service, originClients, writes } = fixture([[business], [], [], [], [], []])
		originClients.mockResolvedValue(origins)
		const result = await service.list(actor.id, "session")
		expect(result).toMatchObject({
			canManage: true,
			firm: { enabled: true },
			selectorPolicy: { mode: "firm_admin", visible: true, activeClientCount: 23 },
		})
		expect(result.workspaces).toHaveLength(24)
		expect(
			result.workspaces
				.filter(workspace => !workspace.isHome)
				.every(workspace => workspace.canEnter && !workspace.canManage)
		).toBe(true)
		expect(writes).toEqual([])
		expect(business.workspaceType).toBe("business")
	})
	it("uses valid canonical parent relationships under a default business without exposing unassigned staff clients", async () => {
		const business = { ...firm, workspaceType: "business" }
		const { service } = fixture([
			[business],
			[client, { ...client, id: "unassigned" }],
			[],
			[{ companyId: client.id, role: "accountant" }],
			[],
		])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, role: "accountant", isAdmin: false } as never)
		const result = await service.list(actor.id, "session")
		expect(result).toMatchObject({
			canManage: false,
			creationScope: "firm",
			firm: { enabled: true },
			selectorPolicy: { mode: "accountant", activeClientCount: 1 },
		})
		expect(result.workspaces.map(workspace => workspace.id)).toEqual([firm.id, client.id])
		expect(result.workspaces.find(workspace => workspace.id === client.id)?.canEnter).toBe(true)
	})
	it("preserves verified administrator conversion of a root business home into a firm", async () => {
		const business = { ...firm, workspaceType: "business" }
		const { service, writes } = fixture([[business], [{ id: actor.id }], [business]])
		await service.create(actor.id, { legalName: "Managed client" })
		expect(
			writes.find(write => write.table === companies && write.operation === "update")
		).toMatchObject({ values: { workspaceType: "accounting_firm", updatedAt: expect.any(Date) } })
		expect(
			writes.find(write => write.table === companies && write.operation === "insert")?.values
		).toMatchObject({ managingFirmCompanyId: business.id })
		expect(writes.some(write => write.table === users || write.table === sessions)).toBe(false)
	})
	it.each([
		{ title: "no assigned home", account: { ...actor, companyId: null }, home: undefined },
		{ title: "missing home", account: actor, home: undefined },
		{
			title: "managed home",
			account: actor,
			home: { ...firm, managingFirmCompanyId: "parent-firm" },
		},
		{ title: "archived home", account: actor, home: { ...firm, workspaceStatus: "archived" } },
	])(
		"creates an independent client for an active account with $title",
		async ({ account, home }) => {
			const { service, writes, queries } = fixture([
				...(account.companyId ? [home ? [home] : []] : []),
				[{ id: actor.id }],
			])
			jest.mocked(requireHomeActor).mockResolvedValue(account as never)
			const result = await service.create(actor.id, { legalName: "Personal client" })
			expect(writes.find(write => write.table === companies)?.values).toMatchObject({
				id: result.companyId,
				managingFirmCompanyId: null,
				createdById: actor.id,
				workspaceType: "business",
			})
			expect(
				writes.find(write => write.table === companyWorkspaceMemberships)?.values
			).toMatchObject({ companyId: result.companyId, userId: actor.id, role: "administrator" })
			expect(
				writes.some(
					write => write.operation === "update" || write.table === users || write.table === sessions
				)
			).toBe(false)
			if (!account.companyId)
				expect(filter(queries[0]!).sql).toContain('"users"."company_id" is null')
		}
	)

	it("refuses to take over an existing TIN even for an eligible creator", async () => {
		const duplicate = fixture([[firm], [{ id: actor.id }], [{ id: "existing-company" }]])
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
		await expect(
			duplicate.service.create(actor.id, { legalName: "Client", tin: "123-456-789" })
		).rejects.toMatchObject({ status: 409 })
		expect(duplicate.writes).toHaveLength(0)
	})
	it.each([
		{ title: "suspended actor", account: { ...actor, isSuspended: true } },
		{ title: "locked actor", account: { ...actor, lockedAt: new Date() } },
		{ title: "password-change actor", account: { ...actor, mustChangePassword: true } },
	])("denies creation for $title before any data write", async ({ account }) => {
		const { service, writes } = fixture([])
		jest.mocked(requireHomeActor).mockResolvedValue(account as never)
		await expect(service.create(actor.id, { legalName: "New client" })).rejects.toMatchObject({
			status: 403,
		})
		expect(writes).toHaveLength(0)
	})

	it("rejects a changed account assignment or security state during the locked recheck", async () => {
		const { service, writes } = fixture([[firm], []])
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
		await expect(service.create(actor.id, { legalName: "New client" })).rejects.toThrow(
			/account changed/
		)
		expect(writes).toHaveLength(0)
	})
	it.each([
		undefined,
		{ ...firm, workspaceStatus: "archived" },
		{ ...firm, managingFirmCompanyId: "parent-firm" },
	])("revalidates the locked home before changing its workspace type", async lockedHome => {
		const { service, writes } = fixture([
			[firm],
			[{ id: actor.id }],
			lockedHome ? [lockedHome] : [],
		])
		await expect(service.create(actor.id, { legalName: "New client" })).rejects.toThrow(
			/unavailable for client creation/
		)
		expect(writes).toHaveLength(0)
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
			[],
			[{ companyId: client.id, role: "accountant" }],
			[],
		])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, isAdmin: false, role: "accountant" } as never)
		const result = await service.list(actor.id, "session")
		expect(result.canManage).toBe(false)
		expect(result.canCreate).toBe(true)
		expect(result.staff).toEqual([])
		expect(result.workspaces.map(workspace => workspace.id)).toEqual([firm.id, client.id])
		expect(result.selectorPolicy).toEqual({
			visible: false,
			mode: "accountant",
			activeClientCount: 1,
		})
		expect(result.workspaces.find(workspace => workspace.isHome)?.canEnter).toBe(false)
		const manager = fixture([[firm], [client], [], [], [], []])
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
	it.each(userRoleEnum.enumValues)(
		"advertises creation independently of management for non-admin role %s",
		async role => {
			const { service } = fixture([
				[firm],
				[client, { ...client, id: "unassigned" }],
				[],
				[{ companyId: client.id, role: "administrator" }],
				[],
			])
			jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, role, isAdmin: false } as never)
			const directory = await service.list(actor.id, "session")
			expect(directory).toMatchObject({ canCreate: true, canManage: false, staff: [] })
			expect(directory.workspaces.map(workspace => workspace.id)).toEqual([firm.id, client.id])
			expect(directory.workspaces.find(workspace => workspace.id === client.id)?.role).toBe(
				"administrator"
			)
		}
	)
	it("allows creation before a home company exists", async () => {
		const { service } = fixture([[]])
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, companyId: null } as never)
		expect(await service.list(actor.id, "session")).toMatchObject({
			canCreate: true,
			canManage: false,
			homeCompanyId: null,
			workspaces: [],
		})
	})
	it("lists only creator-owned standalone clients with explicit administrator membership without a home", async () => {
		const archived = { ...personal, id: "personal-archived", workspaceStatus: "archived" }
		const ungranted = { ...personal, id: "ungranted" }
		const viewer = { ...personal, id: "viewer-only" }
		const otherOwner = { ...personal, id: "other-owner", createdById: "other-user" }
		const managed = { ...personal, id: "managed", managingFirmCompanyId: "other-firm" }
		const { service, queries } = fixture([
			[personal, archived, ungranted, viewer, otherOwner, managed],
			[personal, archived, otherOwner, managed]
				.map(company => ({ companyId: company.id, role: "administrator" }))
				.concat([{ companyId: viewer.id, role: "viewer" }]),
			[],
		])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, companyId: null, isAdmin: false } as never)
		const result = await service.list(actor.id, "session")
		expect(result).toMatchObject({
			homeCompanyId: null,
			canCreate: true,
			canManage: false,
			staff: [],
			firm: null,
		})
		expect(result.workspaces.map(company => company.id)).toEqual([personal.id, archived.id])
		expect(result.workspaces[0]).toMatchObject({
			role: "administrator",
			canEnter: true,
			isHome: false,
		})
		expect(result.workspaces[1]).toMatchObject({ canEnter: false, isArchived: true })
		expect(queries[0]!.from).toHaveBeenCalledWith(companyWorkspaceMemberships)
		expect(queries[0]!.innerJoin).toHaveBeenCalledWith(companies, expect.anything())
		expect(filter(queries[0]!).params).toEqual([
			actor.id,
			"administrator",
			actor.id,
			"business",
			"accounting_firm",
		])
		expect(filter(queries[0]!).sql).toContain('"company_workspace_memberships"."user_id" =')
		expect(filter(queries[0]!).sql).toContain('"company_workspace_memberships"."role" =')
		expect(filter(queries[0]!).sql).toContain('"companies"."managing_firm_company_id" is null')
		expect(filter(queries[1]!).params[0]).toBe(actor.id)
	})
	it("keeps creator access after an owned root becomes a firm without including managed children", async () => {
		const ownedFirm = { ...personal, workspaceType: "accounting_firm" }
		const child = { ...personal, id: "managed-descendant", managingFirmCompanyId: ownedFirm.id }
		const { service } = fixture([
			[ownedFirm, child],
			[
				{ companyId: ownedFirm.id, role: "administrator" },
				{ companyId: child.id, role: "administrator" },
			],
			[],
		])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, companyId: null, isAdmin: false } as never)
		const result = await service.list(actor.id, "session")
		expect(result.workspaces.map(company => company.id)).toEqual([ownedFirm.id])
		expect(result.workspaces[0]).toMatchObject({ canEnter: true, role: "administrator" })
		expect(result.canManage).toBe(false)
		expect(result.staff).toEqual([])
	})
	it("keeps the current home enterable after an accountant creates its first personal client", async () => {
		const { service, writes } = fixture([
			[firm],
			[],
			[personal],
			[{ companyId: personal.id, role: "administrator" }],
			[],
		])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, isAdmin: false, role: "accountant" } as never)
		jest
			.mocked(resolveWorkspaceAccess)
			.mockResolvedValue({ ...access, companyId: firm.id, isClientWorkspace: false })
		const result = await service.list(actor.id, "session")
		expect(result.activeCompanyId).toBe(firm.id)
		expect(result.workspaces.find(company => company.isHome)).toMatchObject({
			canEnter: true,
			canManage: false,
		})
		expect(result.workspaces.find(company => company.id === personal.id)).toMatchObject({
			canEnter: true,
			canManage: false,
		})
		expect(result.selectorPolicy.activeClientCount).toBe(1)
		expect(writes).toEqual([])
	})
	it("advertises manager actions only for home-managed children, never a separate owned root", async () => {
		const { service } = fixture([
			[firm],
			[client],
			[personal],
			[{ companyId: personal.id, role: "administrator" }],
			[],
			[],
		])
		const result = await service.list(actor.id, "session")
		expect(result.canManage).toBe(true)
		expect(result.workspaces.find(company => company.id === client.id)?.canManage).toBe(true)
		expect(result.workspaces.find(company => company.id === personal.id)).toMatchObject({
			canEnter: true,
			canManage: false,
		})
		expect(result.workspaces.find(company => company.isHome)?.canManage).toBe(false)
	})
	it.each([
		{ ...firm, managingFirmCompanyId: "parent-firm", workspaceType: "business" },
		{ ...firm, workspaceStatus: "archived" },
	])(
		"keeps owned standalone clients usable independently of unavailable home state",
		async home => {
			const { service } = fixture([
				[home],
				[],
				[personal],
				[{ companyId: personal.id, role: "administrator" }],
				[],
			])
			jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
			const result = await service.list(actor.id, "session")
			expect(result.canCreate).toBe(true)
			expect(result.canManage).toBe(false)
			expect(result.workspaces.find(company => company.id === personal.id)).toMatchObject({
				canEnter: true,
				role: "administrator",
			})
			expect(result.staff).toEqual([])
		}
	)
	it.each([
		{ ...firm, managingFirmCompanyId: "parent-firm" },
		{ ...firm, workspaceStatus: "archived" },
	])(
		"allows standalone creation even when the existing home topology/status is unavailable",
		async home => {
			const { service } = fixture([[home], [], [], [], []])
			jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
			expect((await service.list(actor.id, "session")).canCreate).toBe(true)
		}
	)
	it.each(["members", "assign", "revoke", "setStatus"] as const)(
		"does not grant new creators firm-wide %s administration",
		async operation => {
			const { service, writes } = fixture([[firm]])
			jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, isAdmin: false } as never)
			const action =
				operation === "members"
					? service.members(actor.id, client.id)
					: operation === "assign"
						? service.assign(actor.id, client.id, "other-user", "administrator")
						: operation === "revoke"
							? service.revoke(actor.id, client.id, "other-user")
							: service.setStatus(actor.id, client.id, "archived")
			await expect(action).rejects.toMatchObject({ status: 403 })
			expect(writes).toHaveLength(0)
		}
	)
	it.each([0, 1, 2, 3])(
		"shows an accountant selector only for multiple assigned active clients (%i)",
		async count => {
			const clients = Array.from({ length: count }, (_, i) => ({ ...client, id: `client-${i}` }))
			const archived = { ...client, id: "archived", workspaceStatus: "archived" }
			const f = fixture([
				[firm],
				[...clients, archived, { ...client, id: "unassigned" }],
				[],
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
		{ home: { ...firm, workspaceType: "business" }, account: actor, noClients: true },
		{ home: firm, account: actor, noClients: true },
	])(
		"keeps the selector hidden for ineligible roles, standalone firms or no clients",
		async ({ home, account, noClients }) => {
			const f = fixture([[home], noClients ? [] : [client], [], [], [], []])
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
	it("advertises delete only for company-admin-owned business clients, including proven legacy origins", async () => {
		const origin = { ...client, id: "origin-a", managingFirmCompanyId: null, createdById: "staff" }
		const nestedFirm = { ...client, id: "nested-firm", workspaceType: "accounting_firm" }
		const f = fixture([
			[firm],
			[client, nestedFirm],
			[personal],
			[{ companyId: personal.id, role: "administrator" }],
			[],
			[],
		])
		f.originClients.mockResolvedValue([origin])
		const result = await f.service.list(actor.id, "session")
		expect(result.workspaces.find(row => row.id === client.id)?.canDelete).toBe(true)
		expect(result.workspaces.find(row => row.id === origin.id)).toMatchObject({
			canDelete: true,
			canManage: false,
		})
		for (const id of [firm.id, personal.id, nestedFirm.id])
			expect(result.workspaces.find(row => row.id === id)?.canDelete).toBe(false)
	})
	it("does not offer delete to assigned staff even when they are client administrators", async () => {
		const f = fixture([[firm], [client], [], [{ companyId: client.id, role: "administrator" }], []])
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, role: "accountant", isAdmin: false } as never)
		const result = await f.service.list(actor.id, "session")
		expect(result.workspaces.every(row => !row.canDelete)).toBe(true)
	})
	it("excludes deleted clients from the directory, selector counts and onboarding lookups", async () => {
		const deleted = { ...client, id: "deleted-a", workspaceStatus: "deleted" }
		const deletedOrigin = { ...personal, id: "deleted-origin", workspaceStatus: "deleted" }
		const f = fixture([[firm], [client, deleted], [deletedOrigin], [], [], []])
		f.originClients.mockResolvedValue([deletedOrigin])
		const result = await f.service.list(actor.id, "session")
		expect(result.workspaces.map(row => row.id)).toEqual([firm.id, client.id])
		expect(result.selectorPolicy.activeClientCount).toBe(1)
		expect(filter(f.queries[3]!).params).not.toContain(deleted.id)
		expect(filter(f.queries[4]!).params).not.toContain(deletedOrigin.id)
	})
	it.each(["active", "archived"])(
		"soft-deletes an owned %s client atomically without deleting any saved data",
		async status => {
			const f = fixture([
				[{ id: "session", activeCompanyId: null }],
				[firm],
				[{ id: actor.id }],
				[firm],
				[{ ...client, workspaceStatus: status }],
				[],
				[],
			])
			await expect(f.service.remove(actor.id, "session", client.id, "Client A")).resolves.toEqual({
				ok: true,
			})
			expect(f.db.transaction).toHaveBeenCalledTimes(1)
			expect(f.queries[2]!.for).toHaveBeenCalledWith("share")
			expect(f.queries[3]!.for).toHaveBeenCalledWith("update")
			expect(f.queries[4]!.for).toHaveBeenCalledWith("update")
			expect(f.queries[0]!.for).toHaveBeenCalledWith("update")
			expect(f.queries[0]!.from).toHaveBeenCalledWith(sessions)
			expect(f.queries[0]!.for.mock.invocationCallOrder[0]).toBeLessThan(
				f.queries[3]!.for.mock.invocationCallOrder[0]
			)
			expect(f.queries[3]!.for.mock.invocationCallOrder[0]).toBeLessThan(
				f.queries[4]!.for.mock.invocationCallOrder[0]
			)
			expect(f.writes).toEqual([
				expect.objectContaining({
					table: companies,
					operation: "update",
					values: { workspaceStatus: "deleted", updatedAt: expect.any(Date) },
				}),
				expect.objectContaining({
					table: auditLogs,
					operation: "insert",
					values: expect.objectContaining({
						companyId: client.id,
						userId: actor.id,
						action: "delete",
						activity: "Deleted client workspace",
						newValues: {
							homeCompanyId: firm.id,
							previousStatus: status,
							status: "deleted",
							recordsRetained: true,
						},
					}),
				}),
			])
			expect(
				f.writes.some(
					write =>
						write.operation === "delete" ||
						write.table === sessions ||
						write.table === users ||
						write.table === companyWorkspaceMemberships
				)
			).toBe(false)
			const target = filter(f.queries[4]!)
			expect(target.params).toEqual(expect.arrayContaining([client.id, "business", firm.id]))
			expect(target.sql).toContain(
				"workspace_origin.activity='Created a separate client workspace'"
			)
			expect(target.sql).toContain("workspace_origin.user_id=")
			expect(target.sql).toContain(
				"workspace_origin.new_values->'managingFirmCompanyId'='null'::jsonb"
			)
			expect(filter(f.queries[0]!).params).toEqual(expect.arrayContaining(["session", actor.id]))
		}
	)
	it("allows a strict proven-origin client to be deleted without granting broader client management", async () => {
		const origin = { ...client, managingFirmCompanyId: null, createdById: "staff" }
		const f = fixture([
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[origin],
			[],
			[],
		])
		await expect(f.service.remove(actor.id, "session", client.id, "Client A")).resolves.toEqual({
			ok: true,
		})
		expect(f.writes[0]?.values).toMatchObject({ workspaceStatus: "deleted" })
	})
	it.each([
		{ isAdmin: false, role: "super_administrator" },
		{ isAdmin: false, role: "accountant" },
	])("rejects delete without raw home-admin authority: %j", async account => {
		const f = fixture([[{ id: "session", activeCompanyId: null }], [firm]])
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, ...account } as never)
		await expect(
			f.service.remove(actor.id, "session", client.id, "Client A")
		).rejects.toMatchObject({ status: 403 })
		expect(f.writes).toEqual([])
	})
	it("rejects delete after the fresh home-admin/security recheck fails", async () => {
		const f = fixture([[{ id: "session", activeCompanyId: null }], [firm], []])
		await expect(f.service.remove(actor.id, "session", client.id, "Client A")).rejects.toThrow(
			"access changed"
		)
		expect(filter(f.queries[2]!).sql).toContain('"users"."isAdmin" =')
		expect(filter(f.queries[2]!).sql).toContain('"users"."locked_at" is null')
		expect(f.writes).toEqual([])
	})
	it("rejects deleting the home workspace", async () => {
		const f = fixture([
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
		])
		await expect(f.service.remove(actor.id, "session", firm.id, firm.legalName)).rejects.toThrow(
			"home company workspace"
		)
		expect(f.writes).toEqual([])
	})
	it("rejects a foreign client with no company ownership or frozen origin proof", async () => {
		const f = fixture([
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[],
		])
		await expect(f.service.remove(actor.id, "session", "foreign", "Foreign")).rejects.toMatchObject(
			{ status: 404 }
		)
		expect(filter(f.queries[4]!).params).toEqual(expect.arrayContaining(["foreign", firm.id]))
		expect(f.writes).toEqual([])
	})
	it("requires the locked client's current name rather than accepting stale confirmation", async () => {
		const f = fixture([
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[client],
		])
		await expect(f.service.remove(actor.id, "session", client.id, "Old name")).rejects.toThrow(
			"client name changed"
		)
		expect(f.writes).toEqual([])
	})
	it("trims legacy display-name whitespace but keeps confirmation case-sensitive", async () => {
		const rows = () => [
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[{ ...client, legalName: " Client A " }],
			[],
			[],
		]
		const accepted = fixture(rows())
		await expect(
			accepted.service.remove(actor.id, "session", client.id, " Client A ")
		).resolves.toEqual({ ok: true })
		const rejected = fixture(rows())
		await expect(
			rejected.service.remove(actor.id, "session", client.id, "client a")
		).rejects.toThrow("client name changed")
		expect(rejected.writes).toEqual([])
	})
	it("rejects an expired or another user's session before deletion", async () => {
		const f = fixture([[]])
		await expect(
			f.service.remove(actor.id, "session", client.id, "Client A")
		).rejects.toMatchObject({ status: 401 })
		expect(filter(f.queries[0]!).sql).toContain('"sessions"."expires_at" >')
		expect(f.db.select).toHaveBeenCalledTimes(1)
		expect(requireHomeActor).not.toHaveBeenCalled()
		expect(f.writes).toEqual([])
	})
	it("requires switching away from the currently selected client before deleting it", async () => {
		const f = fixture([
			[{ id: "session", activeCompanyId: client.id }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[client],
		])
		await expect(f.service.remove(actor.id, "session", client.id, "Client A")).rejects.toThrow(
			"Switch to your home company"
		)
		expect(f.writes).toEqual([])
	})
	it.each([
		{ users: [{ id: "client-home-user" }], children: [], error: "user's home company" },
		{ users: [], children: [{ id: "child-workspace" }], error: "manages other workspaces" },
	])("protects clients with home users or child companies: %j", async guard => {
		const f = fixture([
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[client],
			guard.users,
			guard.children,
		])
		await expect(f.service.remove(actor.id, "session", client.id, "Client A")).rejects.toThrow(
			guard.error
		)
		expect(f.writes).toEqual([])
	})
	it("keeps repeated deletion idempotent without a second audit or accounting write", async () => {
		const f = fixture([
			[{ id: "session", activeCompanyId: null }],
			[firm],
			[{ id: actor.id }],
			[firm],
			[{ ...client, workspaceStatus: "deleted" }],
		])
		await expect(f.service.remove(actor.id, "session", client.id, "Client A")).resolves.toEqual({
			ok: true,
		})
		expect(f.writes).toEqual([])
	})
	it.each(["members", "assign", "revoke", "setStatus"] as const)(
		"never revives or manages a deleted client through %s",
		async action => {
			const f = fixture(
				action === "members"
					? [[firm], [{ ...client, workspaceStatus: "deleted" }]]
					: [[firm], [{ id: actor.id }], [firm], [{ ...client, workspaceStatus: "deleted" }]]
			)
			const operation =
				action === "members"
					? f.service.members(actor.id, client.id)
					: action === "assign"
						? f.service.assign(actor.id, client.id, "staff", "accountant")
						: action === "revoke"
							? f.service.revoke(actor.id, client.id, "staff")
							: f.service.setStatus(actor.id, client.id, "active")
			await expect(operation).rejects.toMatchObject({ status: 404 })
			expect(f.writes).toEqual([])
		}
	)
})

describe("firm portfolio directory", () => {
	it("reports invoice counts while keeping lifecycle and membership actions disabled", async () => {
		const { service, db } = fixture([[{ ...firm, managingFirmCompanyId: "platform-home" }]])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue({ ...access, isFirmAdmin: true })
		db.execute.mockResolvedValue([
			{ ...firm, invoiceCount: 2 },
			{ ...client, invoiceCount: 3 },
		])
		const directory = await service.list(actor.id, "session")
		expect(directory).toMatchObject({
			portfolioInvoiceCount: 5,
			canSelectClients: true,
			canManage: false,
			canCreate: false,
			staff: [],
			selectorPolicy: { activeClientCount: 1, mode: "firm_admin" },
		})
		expect(directory.workspaces[1]).toMatchObject({
			canEnter: true,
			canManage: false,
			canDelete: false,
			invoiceCount: 3,
		})
		const { sql } = new PgDialect().sqlToQuery(db.execute.mock.calls[0][0])
		expect(sql).toContain("seller.managing_firm_company_id=firm.id")
		expect(sql).toContain("i.company_id=seller.id")
	})
})

describe("directory invoice counts", () => {
	it("limits platform counts to companies the caller can enter", async () => {
		const archived = { ...client, id: "archived", workspaceStatus: "archived" }
		const { service, db } = fixture([[firm], [client, archived], [], [], [], []])
		db.execute.mockResolvedValue([
			{ companyId: firm.id, count: 2 },
			{ companyId: client.id, count: 4 },
		])
		const result = await service.list(actor.id, "session")
		expect(result.portfolioInvoiceCount).toBe(6)
		expect(result.workspaces.map(row => [row.id, row.invoiceCount])).toEqual([
			[firm.id, 2],
			[client.id, 4],
			["archived", 0],
		])
		expect(new PgDialect().sqlToQuery(db.execute.mock.calls[0][0]).params).toEqual([
			firm.id,
			client.id,
		])
	})
	it("limits ordinary staff counts to their active home branch", async () => {
		const { service, db } = fixture([[client]])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, companyId: client.id, isAdmin: false } as never)
		db.execute.mockResolvedValue([{ companyId: client.id, count: 3 }])
		const result = await service.list(actor.id, "session")
		expect(result).toMatchObject({
			portfolioInvoiceCount: 3,
			canSelectClients: false,
			workspaces: [{ id: client.id, invoiceCount: 3 }],
		})
		const query = new PgDialect().sqlToQuery(db.execute.mock.calls[0][0])
		expect(query.params).toEqual([client.id, actor.id])
		expect(query.sql).toContain("b.id=i.branch_id")
	})
})

describe("ordinary client isolation", () => {
	it("does not expose another company through legacy memberships", async () => {
		const { service } = fixture([[{ ...firm, workspaceType: "business" }]])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		const result = await service.list(actor.id, "session")
		expect(result.canManage).toBe(false)
		expect(result.canCreate).toBe(false)
		expect(result.workspaces.map(item => item.id)).toEqual([actor.companyId])
		expect(result.selectorPolicy.visible).toBe(false)
	})
	it("denies client-company management without explicit platform authority", async () => {
		const { service, writes } = fixture([[{ id: "session" }]])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		await expect(service.create(actor.id, { legalName: "Another company" })).rejects.toThrow(
			"platform"
		)
		jest
			.mocked(resolveCompanyWorkspaceAccess)
			.mockRejectedValue(new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED"))
		await expect(service.switch(actor.id, "session", client.id)).rejects.toMatchObject({
			status: 403,
		})
		await expect(service.members(actor.id, client.id)).rejects.toThrow("platform")
		expect(writes).toEqual([])
	})
})

describe("independent client owner onboarding", () => {
	it("claims only the newly created first company and serializes the owner row", async () => {
		const { service, writes, queries } = fixture([[{ id: "new-owner" }]])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, id: "new-owner", companyId: null } as never)
		const result = await service.create("new-owner", { legalName: "Independent client" })
		expect(queries[0]!.for).toHaveBeenCalledWith("update")
		expect(filter(queries[0]!).sql).toContain('"users"."company_id" is null')
		expect(writes.find(write => write.table === users)).toMatchObject({
			operation: "update",
			values: { companyId: result.companyId, branchId: null },
		})
		expect(writes.find(write => write.table === companies)?.values.managingFirmCompanyId).toBeNull()
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, id: "new-owner", companyId: result.companyId } as never)
		await expect(service.create("new-owner", { legalName: "Second client" })).rejects.toThrow(
			"platform"
		)
	})
	it("does not claim an existing company when the owner assignment changed concurrently", async () => {
		const { service, writes } = fixture([[]])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		jest.mocked(requireHomeActor).mockResolvedValue({ ...actor, companyId: null } as never)
		await expect(service.create(actor.id, { legalName: "Independent client" })).rejects.toThrow(
			"account changed"
		)
		expect(writes).toEqual([])
	})
	it("does not allow an unassigned staff or legacy role label to create a company", async () => {
		const { service, writes } = fixture([])
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		jest
			.mocked(requireHomeActor)
			.mockResolvedValue({ ...actor, companyId: null, isAdmin: false } as never)
		await expect(service.create(actor.id, { legalName: "Independent client" })).rejects.toThrow(
			"platform"
		)
		expect(writes).toEqual([])
	})
})
