import { PgDialect } from "drizzle-orm/pg-core"

import {
	accounts,
	branches,
	passwordHistory,
	securityEvents,
	sessions,
	userPageAccess,
	users,
} from "@repo/db/schema"

import { requireCurrentActor, requireHomeActor } from "@/common/security/actor-policy"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/contracts", () => ({
	APP_ROUTE_PATHS: ["/dashboard", "/accounting/sales-invoice", "/accounting/user-management"],
	ACCOUNTANT_APP_ROUTE_PATHS: ["/dashboard", "/accounting/sales-invoice"],
	COMPANY_ADMIN_APP_ROUTE_PATHS: [
		"/dashboard",
		"/accounting/sales-invoice",
		"/accounting/user-management",
	],
	DASHBOARD_ROUTE: "/dashboard",
	USER_MANAGEMENT_ROUTE: "/accounting/user-management",
	normalizeAllowedRoutes: (routes: string[]) => routes,
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCurrentActor: jest.fn(),
	requireHomeActor: jest.fn(),
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const admin = {
	id: "admin-a",
	companyId: "company-a",
	branchId: null,
	name: "Company Admin",
	email: "admin@example.test",
	role: "super_administrator",
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	updatedAt: new Date("2026-10-28T01:00:00.123Z"),
}
const accountant = {
	...admin,
	id: "accountant-a",
	name: "Accountant",
	branchId: 11,
	role: "accountant",
	isAdmin: false,
	allowedRoutes: ["/dashboard", "/accounting/sales-invoice"],
	restrictedRedirectPath: "/dashboard",
}
const createInput = {
	email: " accountant@example.test ",
	password: "long-enough-password",
	name: "Accountant",
	branchId: 11,
	role: "accountant",
	isAdmin: false,
	allowedRoutes: accountant.allowedRoutes,
	restrictedRedirectPath: "/dashboard",
}
// oRPC SmartCoercion materializes omitted optional keys with undefined values.
const absentTransportFields = {
	companyId: undefined,
	isAdmin: undefined,
	email: undefined,
	role: undefined,
	allowedRoutes: undefined,
	officeId: undefined,
	isSuspended: undefined,
	failedLoginCount: undefined,
	lockedAt: undefined,
	lastLoginAt: undefined,
	dormantFlaggedAt: undefined,
	passwordExpiresAt: undefined,
	mustChangePassword: undefined,
}

function fixture(
	actor = admin,
	options: {
		failTable?: unknown
		writeError?: unknown
		otherAdmins?: object[]
		concurrentTarget?: Record<string, unknown>
		freshManager?: boolean
	} = {}
) {
	const service: any = Object.create(UsersService.prototype)
	service.securityEventsService = { log: jest.fn() }
	service.hashPassword = jest.fn().mockResolvedValue("password-hash")
	service.assertPasswordPolicy = jest.fn()
	service.issuePasswordResetLink = jest.fn()
	service.hydrateOne = jest.fn((value: unknown) => value)
	service.hydratePageAccess = jest.fn((value: unknown) => value)
	service.replacePageAccess = jest.fn()
	service.findOne = jest.fn().mockResolvedValue(accountant)
	const writes: any[] = []
	const predicates: any[] = []
	const matchesCurrentSnapshot = (condition: unknown) => {
		predicates.push(condition)
		if (!options.concurrentTarget) return true
		const query = new PgDialect().sqlToQuery(condition as never)
		const columnFields: Record<string, string> = {
			id: "id",
			company_id: "companyId",
			branch_id: "branchId",
			role: "role",
			isAdmin: "isAdmin",
			is_suspended: "isSuspended",
			locked_at: "lockedAt",
		}
		for (const match of query.sql.matchAll(/"users"\."([^"]+)"( = \$(\d+)| is null)/g)) {
			const value = options.concurrentTarget[columnFields[match[1]!]!]
			if (match[2] === " is null") {
				if (value !== null) return false
			} else {
				const expected = query.params[Number(match[3]) - 1]
				if ((value instanceof Date ? value.toISOString() : value) !== expected) return false
			}
		}
		const timestamp = query.sql.match(
			/date_trunc\('milliseconds', "users"\."updated_at"\) = \$(\d+)::timestamp/
		)
		if (timestamp) {
			const value = options.concurrentTarget.updatedAt as Date
			if (value.toISOString() !== query.params[Number(timestamp[1]) - 1]) return false
		}
		return true
	}
	const tx: any = {
		insert: (table: unknown) => ({
			values: (value: unknown) => {
				if (table === options.failTable) throw options.writeError ?? new Error("Storage failed")
				writes.push({ table, value })
				return { returning: async () => [{ ...accountant, ...(value as object) }] }
			},
		}),
		update: (table: unknown) => ({
			set: (value: unknown) => ({
				where: (condition: unknown) => ({
					returning: async () => {
						if (!matchesCurrentSnapshot(condition)) return []
						writes.push({ table, value, condition })
						return [{ ...accountant, ...(value as object) }]
					},
				}),
			}),
		}),
		delete: (table: unknown) => ({
			where: (condition: unknown) => {
				const operation = Promise.resolve().then(() => {
					if (table === users && !matchesCurrentSnapshot(condition)) return []
					writes.push({ table, condition, deleted: true })
					return [{ id: accountant.id }]
				})
				return Object.assign(operation, { returning: () => operation })
			},
		}),
		execute: jest.fn(),
		select: () => ({
			from: (table: unknown) => ({
				where: (condition: unknown) => {
					tx.adminPredicate = condition
					return {
						limit: async () => options.otherAdmins ?? [],
						for: async () =>
							table === branches
								? [{ id: new PgDialect().sqlToQuery(condition as never).params[0] }]
								: options.freshManager === false
									? []
									: [{ id: actor.id }],
					}
				},
			}),
		}),
	}
	service.db = {
		select: jest.fn(() => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) })),
		transaction: jest.fn(async (callback: (value: unknown) => unknown) => {
			const count = writes.length
			try {
				return await callback(tx)
			} catch (error) {
				writes.splice(count)
				throw error
			}
		}),
	}
	jest.mocked(requireCurrentActor).mockResolvedValue(actor as never)
	jest.mocked(requireHomeActor).mockResolvedValue(actor as never)
	return { service, writes, tx, predicates }
}

beforeEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})
afterEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})

describe("company Admin and Accountant hierarchy", () => {
	it.each([{}, { clientWorkspaceIds: [] }])(
		"creates an ordinary business account without client assignment prerequisites: %j",
		async optionalAssignments => {
			const { service, writes } = fixture()
			jest.mocked(requireHomeActor).mockRejectedValue(new Error("No accounting firm membership"))
			service.clientAssignmentFirm = jest
				.fn()
				.mockRejectedValue(new Error("Not an accounting firm"))
			service.replaceClientWorkspaces = jest.fn()
			await service.create({ ...createInput, ...optionalAssignments }, admin.id)
			expect(writes.find(write => write.table === users).value).toMatchObject({
				companyId: admin.companyId,
				role: "accountant",
			})
			expect(service.clientAssignmentFirm).not.toHaveBeenCalled()
			expect(service.replaceClientWorkspaces).not.toHaveBeenCalled()
		}
	)
	it("creates an Accountant in the authenticated Admin's company and audits the actual actor", async () => {
		const { service, writes } = fixture()
		await service.create(createInput, admin.id)
		expect(writes.find(write => write.table === users).value).toMatchObject({
			companyId: admin.companyId,
			role: "accountant",
			isAdmin: false,
			email: "accountant@example.test",
			mustChangePassword: true,
		})
		expect(writes.find(write => write.table === securityEvents).value.details).toMatchObject({
			actorId: admin.id,
			companyId: admin.companyId,
		})
		expect(service.replacePageAccess.mock.calls[0][3]).toBe(admin.id)
		const created = writes.find(write => write.table === users).value
		expect(created).not.toHaveProperty("userType")
		expect(writes.find(write => write.table === accounts).value).toMatchObject({
			id: expect.stringMatching(/^[\da-f-]{36}$/),
			accountId: created.id,
			providerId: "credential",
			userId: created.id,
			password: "password-hash",
		})
		expect(writes.find(write => write.table === passwordHistory).value).toMatchObject({
			userId: created.id,
			passwordHash: "password-hash",
		})
		expect(service.hashPassword).toHaveBeenCalledWith(createInput.password)
		expect(writes.find(write => write.table === accounts).value.password).not.toBe(
			createInput.password
		)
	})

	it("rolls back the identity and does not send setup mail if credential storage fails", async () => {
		const { service, writes } = fixture(admin, { failTable: accounts })
		await expect(service.create(createInput, admin.id)).rejects.toThrow("Storage failed")
		expect(writes).toEqual([])
		expect(service.issuePasswordResetLink).not.toHaveBeenCalled()
	})

	it("rolls back all account records if the creation audit cannot be saved", async () => {
		const { service, writes } = fixture(admin, { failTable: securityEvents })
		await expect(service.create(createInput, admin.id)).rejects.toThrow("Storage failed")
		expect(writes).toEqual([])
		expect(service.issuePasswordResetLink).not.toHaveBeenCalled()
	})

	it("rolls back the account when its page grants cannot be stored", async () => {
		const { service, writes } = fixture()
		service.replacePageAccess.mockRejectedValue(new Error("Grant storage failed"))
		await expect(service.create(createInput, admin.id)).rejects.toThrow("Grant storage failed")
		expect(writes).toEqual([])
		expect(service.issuePasswordResetLink).not.toHaveBeenCalled()
	})

	it("creates a usable account without automatically sending a setup email", async () => {
		const { service, writes } = fixture()
		service.issuePasswordResetLink.mockRejectedValue(new Error("Delivery unavailable"))
		await expect(service.create(createInput, admin.id)).resolves.toMatchObject({
			email: "accountant@example.test",
			mustChangePassword: true,
		})
		expect(writes.some(write => write.table === accounts)).toBe(true)
		expect(writes.some(write => write.table === securityEvents)).toBe(true)
		expect(service.issuePasswordResetLink).not.toHaveBeenCalled()
	})

	it("creates an inactive account without inviting it to sign in", async () => {
		const { service, writes } = fixture()
		await service.create({ ...createInput, isSuspended: true }, admin.id)
		expect(writes.find(write => write.table === users).value.isSuspended).toBe(true)
		expect(service.issuePasswordResetLink).not.toHaveBeenCalled()
	})

	it("reports a concurrent duplicate-email constraint as a conflict and leaves no partial user", async () => {
		const { service, writes } = fixture(admin, {
			failTable: users,
			writeError: { cause: { code: "23505" } },
		})
		await expect(service.create(createInput, admin.id)).rejects.toMatchObject({ status: 409 })
		expect(writes).toEqual([])
	})

	it("uses the platform actor's current company and derives company Admin authority from the role", async () => {
		const { service, writes } = fixture()
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		await service.create({ ...createInput, branchId: null, role: "super_administrator" }, admin.id)
		expect(writes.find(write => write.table === users).value).toMatchObject({
			companyId: "company-a",
			role: "super_administrator",
			isAdmin: true,
		})
	})

	it("requires a company for a platform actor without a current workspace", async () => {
		const { service } = fixture({ ...admin, companyId: null } as never)
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		await expect(service.create(createInput, admin.id)).rejects.toThrow("Select a company")
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it("rejects a nonexistent explicit company before creating a platform invitation", async () => {
		const { service } = fixture()
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		await expect(
			service.create({ ...createInput, companyId: "company-missing" }, admin.id)
		).rejects.toThrow("selected company does not exist")
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it.each([
		{ companyId: "company-b" },
		{ isAdmin: true },
		{ officeId: "foreign-office" },
		{ allowedRoutes: ["/superadmin/approval-sequence"] },
		{ allowedRoutes: ["/accounting/user-management"] },
	])(
		"rejects forged account assignments or elevated grants before creating records: %j",
		async changes => {
			const { service } = fixture()
			await expect(service.create({ ...createInput, ...changes }, admin.id)).rejects.toMatchObject({
				status: 403,
			})
			expect(service.db.select).not.toHaveBeenCalled()
			expect(service.db.transaction).not.toHaveBeenCalled()
		}
	)

	it("lets a company Admin invite another company Admin without accepting a privilege flag", async () => {
		const { service, writes } = fixture()
		await service.create(
			{
				...createInput,
				branchId: null,
				role: "super_administrator",
				allowedRoutes: ["/dashboard", "/accounting/user-management"],
			},
			admin.id
		)
		expect(writes.find(write => write.table === users).value).toMatchObject({
			companyId: "company-a",
			isAdmin: true,
			role: "super_administrator",
		})
	})

	it("an Accountant cannot create users or change anyone's permissions, including their own", async () => {
		const { service } = fixture(accountant)
		await expect(service.create(createInput, accountant.id)).rejects.toMatchObject({ status: 403 })
		await expect(
			service.update(accountant.id, { isAdmin: true }, accountant.id)
		).rejects.toMatchObject({ status: 403 })
		await expect(
			service.update(accountant.id, { role: "super_administrator" }, accountant.id)
		).rejects.toMatchObject({ status: 403 })
		await expect(
			service.update(accountant.id, { companyId: "company-b" }, accountant.id)
		).rejects.toMatchObject({ status: 403 })
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it("uses the Admin's company in the database predicate when listing members", async () => {
		const { service } = fixture()
		let predicate: any
		service.db.select = () => ({
			from: () => ({
				where: (value: unknown) => {
					predicate = value
					return { orderBy: async () => [accountant] }
				},
			}),
		})
		await expect(service.listForActor(admin.id)).resolves.toEqual([accountant])
		const query = new PgDialect().sqlToQuery(predicate)
		expect(query.sql).toContain('"users"."company_id"')
		expect(query.params).toContain("company-a")
	})

	it.each(["/accounting/bir-reports", "/accounting/unknown-retired-page"])(
		"keeps new and legacy company accounts visible when a stored redirect is retired: %s",
		async restrictedRedirectPath => {
			const { service, writes } = fixture()
			const legacy = { ...accountant, id: "legacy-user", restrictedRedirectPath }
			const newlyCreated = {
				...accountant,
				id: "new-user",
				name: "New company account",
				restrictedRedirectPath: "/accounting/sales-invoice",
			}
			service.hydratePageAccess = (UsersService.prototype as any).hydratePageAccess.bind(service)
			service.findAll = jest.fn()
			let companyPredicate: unknown
			service.db.select = jest.fn(() => ({
				from: (table: unknown) => {
					const rows =
						table === users
							? [newlyCreated, legacy]
							: table === userPageAccess
								? [
										{ userId: legacy.id, routePath: "/dashboard" },
										{ userId: legacy.id, routePath: restrictedRedirectPath },
										{ userId: newlyCreated.id, routePath: "/dashboard" },
										{ userId: newlyCreated.id, routePath: "/accounting/sales-invoice" },
									]
								: []
					const query: any = {
						where: (condition: unknown) => {
							if (table === users) companyPredicate = condition
							return query
						},
						innerJoin: () => query,
						orderBy: async () => rows,
						then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
					}
					return query
				},
			}))
			const result = await service.listForActor(admin.id)
			expect(result.map((user: { id: string }) => user.id)).toEqual([newlyCreated.id, legacy.id])
			expect(result[0]).toMatchObject({ restrictedRedirectPath: "/accounting/sales-invoice" })
			expect(result[1]).toMatchObject({
				restrictedRedirectPath: "/dashboard",
				allowedRoutes: ["/dashboard"],
			})
			expect(legacy.restrictedRedirectPath).toBe(restrictedRedirectPath)
			const query = new PgDialect().sqlToQuery(companyPredicate as never)
			expect(query.sql).toContain('"users"."company_id"')
			expect(query.params).toEqual(["company-a"])
			expect(service.findAll).not.toHaveBeenCalled()
			expect(writes).toEqual([])
		}
	)
	it("omits deleted client assignments while retaining active and archived workspace labels", async () => {
		const { service, writes } = fixture()
		const membership = {
			userId: accountant.id,
			managingFirmCompanyId: accountant.companyId,
			name: "Client",
			tradeName: "Client trade name",
		}
		const memberships = [
			{ ...membership, id: "active-client", workspaceStatus: "active" },
			{ ...membership, id: "archived-client", workspaceStatus: "archived" },
			{ ...membership, id: "deleted-client", workspaceStatus: "deleted" },
			{
				...membership,
				id: "foreign-client",
				workspaceStatus: "active",
				managingFirmCompanyId: "other-company",
			},
			{ ...membership, id: "other-user-client", workspaceStatus: "active", userId: "other-user" },
		]
		function selection(rows: unknown[]) {
			const query: any = {
				then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
			}
			for (const method of ["from", "innerJoin", "where"]) query[method] = () => query
			return query
		}
		service.db.select = jest
			.fn()
			.mockReturnValueOnce(selection([{ userId: accountant.id, routePath: "/dashboard" }]))
			.mockReturnValueOnce(selection(memberships))
		const [result] = await (UsersService.prototype as any).hydratePageAccess.call(service, [
			accountant,
		])
		expect(result.clientWorkspaces).toEqual([
			{
				id: "active-client",
				name: "Client",
				tradeName: "Client trade name",
				workspaceStatus: "active",
				role: "accountant",
			},
			{
				id: "archived-client",
				name: "Client",
				tradeName: "Client trade name",
				workspaceStatus: "archived",
				role: "accountant",
			},
		])
		expect(memberships[2]?.workspaceStatus).toBe("deleted")
		expect(writes).toEqual([])
	})

	it.each(["create", "update"])(
		"still rejects a retired redirect supplied to %s before writes",
		async operation => {
			const { service, writes } = fixture()
			const input = { restrictedRedirectPath: "/accounting/bir-reports" }
			const result =
				operation === "create"
					? service.create({ ...createInput, ...input }, admin.id)
					: service.update(accountant.id, input, admin.id)
			await expect(result).rejects.toThrow("Unknown route path")
			expect(service.db.transaction).not.toHaveBeenCalled()
			expect(writes).toEqual([])
		}
	)

	it("an Accountant sees only their own user record", async () => {
		const { service } = fixture(accountant)
		await expect(service.listForActor(accountant.id)).resolves.toEqual([accountant])
		expect(service.db.select).not.toHaveBeenCalled()
	})
	it("saves Edit Account client assignments when omitted transport fields have undefined values", async () => {
		const { service, writes, tx } = fixture()
		const firm = { id: admin.companyId }
		service.clientAssignmentFirm = jest.fn().mockResolvedValue(firm)
		service.replaceClientWorkspaces = jest.fn().mockResolvedValue(undefined)
		jest.mocked(requireHomeActor).mockClear()
		jest.mocked(requireCurrentActor).mockClear()
		await service.update(
			accountant.id,
			{
				...absentTransportFields,
				id: accountant.id,
				name: "Updated Accountant",
				fullname: "Accountant Full Name",
				username: "accountant",
				position: "Accountant",
				restrictedRedirectPath: "/dashboard",
				clientWorkspaceIds: ["client-a"],
			},
			admin.id
		)
		expect(requireHomeActor).toHaveBeenCalledWith(admin.id)
		expect(requireCurrentActor).not.toHaveBeenCalled()
		expect(service.clientAssignmentFirm).toHaveBeenCalledWith(tx, admin)
		expect(service.replaceClientWorkspaces).toHaveBeenCalledWith(
			tx,
			admin,
			expect.objectContaining({ id: accountant.id, companyId: admin.companyId }),
			["client-a"],
			firm
		)
		const update = writes.find(write => write.table === users && !write.deleted)
		expect(update.value).toMatchObject({ name: "Updated Accountant" })
		for (const key of Object.keys(absentTransportFields))
			expect(update.value).not.toHaveProperty(key)
		expect(new PgDialect().sqlToQuery(update.condition).params).toContain(admin.companyId)
		expect(service.securityEventsService.log).toHaveBeenCalledWith(
			"account_change",
			accountant.id,
			null,
			null,
			expect.objectContaining({
				actorId: admin.id,
				changedFields: ["name", "fullname", "username", "position", "restrictedRedirectPath"],
			})
		)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(false)
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})
	it.each([
		{ isAdmin: false },
		{ failedLoginCount: 0 },
		{ lockedAt: null },
		{ lockedAt: new Date("2026-11-01T12:00:00Z") },
		{ lastLoginAt: null },
		{ dormantFlaggedAt: null },
		{ passwordExpiresAt: null },
		{ mustChangePassword: false },
	])(
		"still rejects explicit security recovery values from a company administrator: %j",
		async input => {
			const { service, writes } = fixture()
			await expect(service.update(accountant.id, input, admin.id)).rejects.toMatchObject({
				status: 403,
				message: "Security recovery fields require platform approval",
			})
			expect(service.db.transaction).not.toHaveBeenCalled()
			expect(writes).toEqual([])
		}
	)
	it("keeps undefined transport fields out of an ordinary home-owned self-profile update", async () => {
		const { service, writes } = fixture(accountant)
		jest.mocked(requireHomeActor).mockClear()
		jest.mocked(requireCurrentActor).mockClear()
		jest.mocked(requireCurrentActor).mockResolvedValue({
			...accountant,
			companyId: "client-a",
			role: "super_administrator",
			workspaceRole: "viewer",
			isClientWorkspace: true,
		} as never)
		await service.update(
			accountant.id,
			{
				...absentTransportFields,
				clientWorkspaceIds: undefined,
				id: accountant.id,
				name: "Updated profile",
			},
			accountant.id
		)
		expect(requireHomeActor).toHaveBeenCalledWith(accountant.id)
		expect(requireCurrentActor).not.toHaveBeenCalled()
		const update = writes.find(write => write.table === users && !write.deleted)
		expect(update.value).toMatchObject({ name: "Updated profile" })
		for (const key of Object.keys(absentTransportFields))
			expect(update.value).not.toHaveProperty(key)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(false)
		expect(service.securityEventsService.log).toHaveBeenCalledWith(
			"account_change",
			accountant.id,
			null,
			null,
			expect.objectContaining({ actorId: accountant.id, changedFields: ["name"] })
		)
	})
	it("reads and updates the home-owned self profile while a client viewer workspace is selected", async () => {
		const { service, writes } = fixture(accountant)
		jest.mocked(requireCurrentActor).mockResolvedValue({
			...accountant,
			companyId: "client-a",
			role: "super_administrator",
			workspaceRole: "viewer",
			isClientWorkspace: true,
		} as never)
		await expect(service.findOneForActor(accountant.id, accountant.id)).resolves.toEqual(accountant)
		await service.update(accountant.id, { name: "Updated profile" }, accountant.id)
		const write = writes.find(write => write.table === users && !write.deleted)
		expect(write.value).toMatchObject({ name: "Updated profile" })
		const query = new PgDialect().sqlToQuery(write.condition)
		expect(query.params).toContain("company-a")
		expect(query.params).not.toContain("client-a")
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(false)
	})
	it("keeps administration of another user bound to the selected client rather than home authority", async () => {
		const { service, writes } = fixture(admin)
		jest.mocked(requireCurrentActor).mockResolvedValue({ ...admin, companyId: "client-a" } as never)
		service.findOne.mockResolvedValue({ ...accountant, companyId: "client-a" })
		await service.update(accountant.id, { name: "Client user" }, admin.id)
		const write = writes.find(write => write.table === users && !write.deleted)
		const query = new PgDialect().sqlToQuery(write.condition)
		expect(query.params).toContain("client-a")
		expect(query.params).not.toContain("company-a")
	})

	it.each(["findOneForActor", "update", "resetPassword", "remove"])(
		"does not permit a known foreign user ID through %s",
		async operation => {
			const { service } = fixture()
			service.findOne.mockResolvedValue({ ...accountant, companyId: "company-b" })
			const request =
				operation === "findOneForActor"
					? service[operation](accountant.id, admin.id)
					: operation === "resetPassword"
						? service[operation](accountant.id, "new-password", { actorId: admin.id })
						: operation === "update"
							? service[operation](accountant.id, { name: "Forged" }, admin.id)
							: service[operation](accountant.id, admin.id)
			await expect(request).rejects.toMatchObject({ status: 403 })
			expect(service.db.transaction).not.toHaveBeenCalled()
		}
	)

	it("protects a platform administrator even when assigned to the same company", async () => {
		const { service } = fixture()
		process.env.PLATFORM_ADMIN_USER_IDS = accountant.id
		await expect(
			service.update(accountant.id, { isSuspended: true }, admin.id)
		).rejects.toMatchObject({ status: 403 })
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it("binds company user updates to the company predicate and expires sessions for access changes", async () => {
		const { service, writes } = fixture()
		await service.update(
			accountant.id,
			{ allowedRoutes: ["/dashboard"], name: "Updated" },
			admin.id
		)
		const update = writes.find(write => write.table === users && !write.deleted)
		const query = new PgDialect().sqlToQuery(update.condition)
		expect(query.params).toEqual(expect.arrayContaining([accountant.id, admin.companyId]))
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
	})

	it("preserves sessions when renaming a user with the same normalized email", async () => {
		const { service, writes } = fixture()
		await service.update(
			accountant.id,
			{ name: "Updated Name", email: ` ${accountant.email.toUpperCase()} ` },
			admin.id
		)
		const update = writes.find(write => write.table === users && !write.deleted).value
		expect(update).toMatchObject({ name: "Updated Name", email: accountant.email })
		expect(update).not.toHaveProperty("emailVerified")
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(false)
	})
	it("preserves sessions when a full User Management save repeats unchanged security and route values", async () => {
		const { service, writes } = fixture()
		service.findOne.mockResolvedValue({ ...accountant, officeId: null })
		await service.update(
			accountant.id,
			{
				name: "Updated display name",
				role: "accountant",
				isSuspended: false,
				officeId: null,
				allowedRoutes: [...accountant.allowedRoutes].reverse(),
			},
			admin.id
		)
		expect(writes.some(write => write.table === users && !write.deleted)).toBe(true)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(false)
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})
	it("compares repeated lock timestamps by value without revoking sessions again", async () => {
		const { service, writes } = fixture()
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		const lockedAt = new Date("2026-11-01T12:00:00Z")
		service.findOne.mockResolvedValue({ ...accountant, lockedAt, mustChangePassword: false })
		await service.update(
			accountant.id,
			{ lockedAt: new Date(lockedAt), mustChangePassword: false },
			admin.id
		)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(false)
	})
	it.each([{ officeId: "new-office" }, { isSuspended: true }, { role: "super_administrator" }])(
		"still revokes sessions for an actual security change %j",
		async changes => {
			const { service, writes } = fixture()
			if ("officeId" in changes) process.env.PLATFORM_ADMIN_USER_IDS = admin.id
			await service.update(accountant.id, changes, admin.id)
			expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
		}
	)

	it("invalidates sessions and resets verification when the email actually changes", async () => {
		const { service, writes } = fixture()
		await service.update(
			accountant.id,
			{ name: "Updated Name", email: " NEW-EMAIL@example.test " },
			admin.id
		)
		expect(writes.find(write => write.table === users && !write.deleted).value).toMatchObject({
			email: "new-email@example.test",
			emailVerified: false,
		})
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
	})

	it("deactivates a company user while preserving their account and business records", async () => {
		const { service } = fixture()
		service.update = jest.fn().mockResolvedValue({ ...accountant, isSuspended: true })
		await expect(service.remove(accountant.id, admin.id)).resolves.toMatchObject({
			id: accountant.id,
			message: expect.stringContaining("preserved"),
		})
		expect(service.update).toHaveBeenCalledWith(accountant.id, { isSuspended: true }, admin.id)
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it("does not let a company or platform Admin delete or deactivate their own account", async () => {
		const { service } = fixture()
		await expect(service.remove(admin.id, admin.id)).rejects.toThrow("your own account")
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		await expect(service.remove(admin.id, admin.id)).rejects.toThrow("your own account")
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it("applies the same company-local last Admin check to platform deletion", async () => {
		const { service, writes, tx } = fixture()
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		service.findOne.mockResolvedValue({
			...accountant,
			companyId: "company-b",
			isAdmin: true,
			role: "super_administrator",
			allowedRoutes: ["/dashboard", "/accounting/user-management"],
		})
		await expect(service.remove(accountant.id, admin.id)).rejects.toThrow(
			"At least one active company Admin"
		)
		const query = new PgDialect().sqlToQuery(tx.adminPredicate)
		expect(query.params).toEqual(expect.arrayContaining(["company-b", accountant.id, true, false]))
		expect(query.params).not.toContain(admin.companyId)
		expect(writes).toEqual([])
	})

	it("records a permitted platform deletion in the same transaction as removing the account", async () => {
		const { service, writes } = fixture()
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		await service.remove(accountant.id, admin.id)
		expect(writes.find(write => write.table === securityEvents).value).toMatchObject({
			eventType: "account_deleted",
			details: { userId: accountant.id, actorId: admin.id },
		})
		expect(writes.some(write => write.table === users && write.deleted)).toBe(true)
	})

	it("prevents the last company Admin from being suspended inside the serialized transaction", async () => {
		const { service, tx } = fixture()
		service.findOne.mockResolvedValue({
			...accountant,
			...admin,
			allowedRoutes: ["/dashboard", "/accounting/user-management"],
		})
		await expect(service.update(admin.id, { isSuspended: true }, admin.id)).rejects.toThrow(
			"At least one active company Admin"
		)
		expect(tx.execute).toHaveBeenCalled()
	})

	it("repairs a legacy Admin role without authority when Admin is explicitly selected", async () => {
		const { service, writes } = fixture()
		service.findOne.mockResolvedValue({ ...accountant, role: "super_administrator" })
		await service.update(accountant.id, { role: "super_administrator" }, admin.id)
		expect(writes.find(write => write.table === users && !write.deleted).value.isAdmin).toBe(true)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
	})

	it("demotes a company Admin, drops administrative grants, and revokes sessions atomically", async () => {
		const { service, writes } = fixture(admin, { otherAdmins: [{ id: admin.id }] })
		service.findOne.mockResolvedValue({
			...accountant,
			role: "super_administrator",
			isAdmin: true,
			allowedRoutes: ["/dashboard", "/accounting/sales-invoice", "/accounting/user-management"],
		})
		await service.update(accountant.id, { role: "accountant" }, admin.id)
		expect(writes.find(write => write.table === users && !write.deleted).value).toMatchObject({
			role: "accountant",
			isAdmin: false,
		})
		expect(service.replacePageAccess.mock.calls[0][2]).toEqual(accountant.allowedRoutes)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
	})

	it.each([{ lockedAt: new Date() }, { companyId: "company-b" }, { role: "accountant" }])(
		"a platform actor cannot leave a company without a working Admin: %j",
		async changes => {
			const { service, writes, tx } = fixture()
			process.env.PLATFORM_ADMIN_USER_IDS = admin.id
			service.findOne.mockResolvedValue({
				...accountant,
				isAdmin: true,
				role: "super_administrator",
				allowedRoutes: ["/dashboard", "/accounting/user-management"],
			})
			await expect(service.update(accountant.id, changes, admin.id)).rejects.toThrow(
				"At least one active company Admin"
			)
			expect(tx.execute).toHaveBeenCalled()
			expect(writes).toEqual([])
		}
	)

	it.each([
		{ companyId: "company-b" },
		{ role: "super_administrator", isAdmin: true },
		{ isSuspended: true },
		{ lockedAt: new Date("2026-10-28T01:02:00Z") },
		{ updatedAt: new Date("2026-10-28T01:00:01Z") },
	])("rejects an update whose target changed after authorization: %j", async concurrent => {
		const { service, writes, predicates } = fixture(admin, {
			concurrentTarget: { ...accountant, ...concurrent },
		})
		await expect(
			service.update(accountant.id, { name: "Stale edit" }, admin.id)
		).rejects.toMatchObject({
			status: 409,
			message: expect.stringContaining("changed while you were editing"),
		})
		expect(writes).toEqual([])
		const query = new PgDialect().sqlToQuery(predicates[0])
		for (const column of [
			"company_id",
			"role",
			"isAdmin",
			"is_suspended",
			"locked_at",
			"updated_at",
		])
			expect(query.sql).toContain(`"users"."${column}"`)
		expect(query.sql).toContain("date_trunc('milliseconds'")
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})

	it("rejects a stale platform demotion after the target moved to another company", async () => {
		const target = {
			...accountant,
			role: "super_administrator",
			isAdmin: true,
			allowedRoutes: ["/dashboard", "/accounting/user-management"],
		}
		const { service, writes, predicates } = fixture(admin, {
			otherAdmins: [{ id: "remaining-admin-in-old-company" }],
			concurrentTarget: { ...target, companyId: "company-b" },
		})
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		service.findOne.mockResolvedValue(target)
		await expect(service.update(target.id, { role: "accountant" }, admin.id)).rejects.toMatchObject(
			{ status: 409 }
		)
		expect(writes).toEqual([])
		expect(new PgDialect().sqlToQuery(predicates[0]).params).toContain("company-a")
	})

	it("does not delete a platform target that moved after the original last Admin check", async () => {
		const target = {
			...accountant,
			role: "super_administrator",
			isAdmin: true,
			allowedRoutes: ["/dashboard", "/accounting/user-management"],
		}
		const { service, writes, predicates } = fixture(admin, {
			otherAdmins: [{ id: "remaining-admin-in-old-company" }],
			concurrentTarget: { ...target, companyId: "company-b" },
		})
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		service.findOne.mockResolvedValue(target)
		await expect(service.remove(target.id, admin.id)).rejects.toMatchObject({ status: 409 })
		// The deletion audit must roll back along with the failed snapshot comparison.
		expect(writes).toEqual([])
		expect(new PgDialect().sqlToQuery(predicates[0]).params).toContain("company-a")
	})

	it("does not disable an Accountant snapshot that was concurrently promoted to the last Admin", async () => {
		const { service, writes } = fixture(admin, {
			concurrentTarget: { ...accountant, role: "super_administrator", isAdmin: true },
		})
		await expect(
			service.update(accountant.id, { isSuspended: true }, admin.id)
		).rejects.toMatchObject({ status: 409 })
		expect(writes).toEqual([])
	})

	it("accepts an unchanged target snapshot and expires sessions after a security edit", async () => {
		const { service, writes } = fixture(admin, { concurrentTarget: { ...accountant } })
		await service.update(accountant.id, { isSuspended: true }, admin.id)
		expect(writes.find(write => write.table === users).value.isSuspended).toBe(true)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
	})
})

describe("branch assignment authorization at account writes", () => {
	it("saves the validated branch and does not send unsolicited setup mail", async () => {
		const { service, writes } = fixture()
		await service.create(createInput, admin.id)
		expect(writes.find(write => write.table === users).value.branchId).toBe(11)
		expect(service.issuePasswordResetLink).not.toHaveBeenCalled()
	})
	it("revokes existing sessions in the same transaction when the assigned branch changes", async () => {
		const { service, writes } = fixture()
		await service.update(accountant.id, { branchId: 12 }, admin.id)
		expect(writes.find(write => write.table === users).value.branchId).toBe(12)
		expect(writes.some(write => write.table === sessions && write.deleted)).toBe(true)
	})
	it.each(["create", "update"])(
		"rejects revoked administrator authority before %s writes",
		async operation => {
			const { service, writes } = fixture(admin, { freshManager: false })
			await expect(
				operation === "create"
					? service.create(createInput, admin.id)
					: service.update(accountant.id, { branchId: 12 }, admin.id)
			).rejects.toThrow("administration access changed")
			expect(writes).toEqual([])
		}
	)
	it("does not let staff assign its own branch through a profile update", async () => {
		const { service, writes } = fixture(accountant as never)
		await expect(
			service.update(accountant.id, { branchId: 12 }, accountant.id)
		).rejects.toMatchObject({ status: 403 })
		expect(writes).toEqual([])
	})
})
