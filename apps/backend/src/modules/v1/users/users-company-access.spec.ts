import { PgDialect } from "drizzle-orm/pg-core"

import { sessions, users } from "@repo/db/schema"

import { requireCurrentActor } from "@/common/security/actor-policy"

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
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const admin = {
	id: "admin-a",
	companyId: "company-a",
	name: "Company Admin",
	email: "admin@example.test",
	role: "super_administrator",
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
}
const accountant = {
	...admin,
	id: "accountant-a",
	name: "Accountant",
	role: "accountant",
	isAdmin: false,
	allowedRoutes: ["/dashboard", "/accounting/sales-invoice"],
	restrictedRedirectPath: "/dashboard",
}
const createInput = {
	email: " accountant@example.test ",
	password: "long-enough-password",
	name: "Accountant",
	role: "accountant",
	isAdmin: false,
	allowedRoutes: accountant.allowedRoutes,
	restrictedRedirectPath: "/dashboard",
}

function fixture(actor = admin) {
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
	const tx: any = {
		insert: (table: unknown) => ({
			values: (value: unknown) => {
				writes.push({ table, value })
				return { returning: async () => [{ ...accountant, ...(value as object) }] }
			},
		}),
		update: (table: unknown) => ({
			set: (value: unknown) => ({
				where: (condition: unknown) => ({
					returning: async () => {
						writes.push({ table, value, condition })
						return [{ ...accountant, ...(value as object) }]
					},
				}),
			}),
		}),
		delete: (table: unknown) => ({
			where: async (condition: unknown) => {
				writes.push({ table, condition, deleted: true })
			},
		}),
		execute: jest.fn(),
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
	}
	service.db = {
		select: jest.fn(() => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) })),
		transaction: jest.fn((callback: (value: unknown) => unknown) => callback(tx)),
	}
	jest.mocked(requireCurrentActor).mockResolvedValue(actor as never)
	return { service, writes, tx }
}

beforeEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})
afterEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})

describe("company Admin and Accountant hierarchy", () => {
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
		expect(service.securityEventsService.log.mock.calls[0][4]).toMatchObject({
			actorId: admin.id,
			companyId: admin.companyId,
		})
		expect(service.replacePageAccess.mock.calls[0][3]).toBe(admin.id)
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

	it("an Accountant sees only their own user record", async () => {
		const { service } = fixture(accountant)
		await expect(service.listForActor(accountant.id)).resolves.toEqual([accountant])
		expect(service.db.select).not.toHaveBeenCalled()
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
})
