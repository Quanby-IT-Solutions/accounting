// SET-10: staff page grants and branch assignment (M23).
import { PgDialect } from "drizzle-orm/pg-core"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
} from "@repo/contracts"
import { branches, sessions } from "@repo/db/schema"

import { requireCurrentActor, requireHomeActor } from "@/common/security/actor-policy"

import { UsersService } from "../../modules/v1/users/users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCurrentActor: jest.fn(),
	requireHomeActor: jest.fn(),
}))
jest.mock("../../modules/v1/security-events/security-events.service", () => ({
	SecurityEventsService: class {},
}))
jest.mock("../../modules/v1/users/email.service", () => ({ EmailService: class {} }))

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
	updatedAt: new Date("2026-12-11T01:00:00.123Z"),
}
const staff = {
	...admin,
	id: "staff-a",
	name: "Staff",
	email: "staff@example.test",
	branchId: 11,
	role: "accountant",
	isAdmin: false,
	allowedRoutes: ["/dashboard", "/accounting/sales-invoice"],
	restrictedRedirectPath: "/dashboard",
}
// A legacy account: an Admin role label without Admin authority.
const legacy = { ...staff, role: "super_administrator" }

/** [companyBranches] are the active branches of company-a. */
function fixture(target: typeof staff = staff, companyBranches = [11, 12]) {
	const service: any = Object.create(UsersService.prototype)
	service.securityEventsService = { log: jest.fn() }
	service.hydrateOne = jest.fn((value: unknown) => value)
	service.replacePageAccess = jest.fn()
	service.findOne = jest.fn().mockResolvedValue(target)
	const deleted: unknown[] = []
	const updates: any[] = []
	const tx: any = {
		select: () => ({
			from: (table: unknown) => ({
				where: (condition: unknown) => ({
					for: async () => {
						if (table !== branches) return [{ id: admin.id }]
						const [id, companyId] = new PgDialect().sqlToQuery(condition as never).params
						return companyId === "company-a" && companyBranches.includes(id as number)
							? [{ id }]
							: []
					},
				}),
			}),
		}),
		update: () => ({
			set: (value: object) => ({
				where: () => ({
					returning: async () => {
						updates.push(value)
						return [{ ...target, ...value }]
					},
				}),
			}),
		}),
		delete: (table: unknown) => ({
			where: async () => {
				deleted.push(table)
			},
		}),
	}
	service.db = { transaction: (callback: (value: unknown) => unknown) => callback(tx) }
	jest.mocked(requireCurrentActor).mockResolvedValue(admin as never)
	jest.mocked(requireHomeActor).mockResolvedValue(admin as never)
	return { service, updates, deleted }
}

const adminOnly = APP_ROUTE_PATHS.filter(
	route => !ACCOUNTANT_APP_ROUTE_PATHS.includes(route) && route !== "/accounting/client-workspaces"
)

describe("SET-10 page grants", () => {
	it.each(adminOnly)("rejects granting %s to an Accountant", async route => {
		const { service, updates } = fixture()
		await expect(
			service.update(staff.id, { allowedRoutes: [...staff.allowedRoutes, route] }, admin.id)
		).rejects.toMatchObject({ status: 403 })
		expect(updates).toHaveLength(0)
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})

	// electronic-invoicing merge (2026-12-13): the platform-only pages are
	// refused before this rule, as pages no company may grant.
	const companyAdminOnly = adminOnly.filter(route => COMPANY_ADMIN_APP_ROUTE_PATHS.includes(route))
	const platformOnly = adminOnly.filter(route => !COMPANY_ADMIN_APP_ROUTE_PATHS.includes(route))

	it.each(companyAdminOnly)("rejects granting %s to a legacy non-Admin account", async route => {
		const { service, updates } = fixture(legacy)
		await expect(
			service.update(staff.id, { allowedRoutes: [...staff.allowedRoutes, route] }, admin.id)
		).rejects.toThrow("administrator-only")
		expect(updates).toHaveLength(0)
	})

	it.each(platformOnly)("rejects granting the platform page %s to anyone", async route => {
		const { service, updates } = fixture(legacy)
		await expect(
			service.update(staff.id, { allowedRoutes: [...staff.allowedRoutes, route] }, admin.id)
		).rejects.toMatchObject({ status: 403 })
		expect(updates).toHaveLength(0)
	})

	it("lets a legacy account keep an administrator page it already holds", async () => {
		const held = [...staff.allowedRoutes, "/accounting/company-profile"]
		const { service } = fixture({ ...legacy, allowedRoutes: held })
		await service.update(staff.id, { allowedRoutes: [...held, "/accounting/customers"] }, admin.id)
		expect(service.replacePageAccess).toHaveBeenCalled()
	})

	it("keeps Dashboard when the list leaves it out", async () => {
		const { service } = fixture()
		await service.update(staff.id, { allowedRoutes: [] }, admin.id)
		expect(service.replacePageAccess.mock.calls[0][2]).toEqual(["/dashboard"])
	})

	it("ends the sessions when grants change, keeping untouched grants", async () => {
		const { service, deleted } = fixture()
		await service.update(
			staff.id,
			{ allowedRoutes: [...staff.allowedRoutes, "/accounting/customers"] },
			admin.id
		)
		expect(deleted).toEqual([sessions])
		expect(service.replacePageAccess).toHaveBeenCalledWith(
			expect.anything(),
			staff.id,
			["/dashboard", "/accounting/customers", "/accounting/sales-invoice"],
			admin.id,
			{ keepUntouched: true }
		)
	})

	it("changes nothing for the same grants in another order", async () => {
		const { service, deleted } = fixture()
		await service.update(staff.id, { allowedRoutes: [...staff.allowedRoutes].reverse() }, admin.id)
		expect(deleted).toEqual([])
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})

	it("deletes only removed grants and leaves stored rows in place", async () => {
		const service: any = Object.create(UsersService.prototype)
		const where = jest.fn()
		const onConflictDoNothing = jest.fn()
		const values = jest.fn((_rows: unknown) => ({ onConflictDoNothing }))
		const tx = { delete: () => ({ where }), insert: () => ({ values }) }
		await service.replacePageAccess(tx, staff.id, staff.allowedRoutes, admin.id, {
			keepUntouched: true,
		})
		const { params } = new PgDialect().sqlToQuery(where.mock.calls[0][0])
		expect(params).toContain("/accounting/customers")
		for (const kept of staff.allowedRoutes) expect(params).not.toContain(kept)
		// A stored row wins over the new one: its granter and date stay.
		expect(onConflictDoNothing).toHaveBeenCalled()
		expect(values).toHaveBeenCalledWith(
			staff.allowedRoutes.map(routePath => expect.objectContaining({ routePath }))
		)
	})
})

describe("SET-10 branch assignment", () => {
	it("moves staff to another branch of the company and ends their sessions", async () => {
		const { service, updates, deleted } = fixture()
		await service.update(staff.id, { branchId: 12 }, admin.id)
		expect(updates[0]).toMatchObject({ branchId: 12 })
		expect(deleted).toEqual([sessions])
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})

	it("rejects a branch of another company", async () => {
		const { service, updates, deleted } = fixture()
		await expect(service.update(staff.id, { branchId: 99 }, admin.id)).rejects.toMatchObject({
			status: 400,
			message: "Select an active branch in this company.",
		})
		expect(updates).toHaveLength(0)
		expect(deleted).toEqual([])
	})

	it("keeps sessions when the same branch is saved again", async () => {
		const { service, deleted } = fixture()
		await service.update(staff.id, { branchId: 11 }, admin.id)
		expect(deleted).toEqual([])
	})

	it("refuses to leave staff without a branch", async () => {
		const { service, updates } = fixture()
		await expect(service.update(staff.id, { branchId: null }, admin.id)).rejects.toThrow(
			"active branch"
		)
		expect(updates).toHaveLength(0)
	})
})
