// SET-9: staff account rules (M23): self protection, sessions and branch.
import { COMPANY_ADMIN_APP_ROUTE_PATHS } from "@repo/contracts"
import { branches, sessions, users } from "@repo/db/schema"

import { requireCurrentActor, requireHomeActor } from "@/common/security/actor-policy"
import { isSelfProfileChange } from "@/common/security/self-profile"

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
	allowedRoutes: COMPANY_ADMIN_APP_ROUTE_PATHS,
	restrictedRedirectPath: "/dashboard",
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
}

function fixture(target: typeof staff | typeof admin = staff) {
	const service: any = Object.create(UsersService.prototype)
	service.securityEventsService = { log: jest.fn() }
	service.hydrateOne = jest.fn((value: unknown) => value)
	service.replacePageAccess = jest.fn()
	service.findOne = jest.fn().mockResolvedValue(target)
	const deleted: unknown[] = []
	const updates: any[] = []
	const tx: any = {
		execute: jest.fn(),
		select: () => ({
			from: (table: unknown) => ({
				where: () => ({
					// Another active company Admin exists.
					limit: async () => [{ id: "admin-b" }],
					for: async () => (table === branches ? [{ id: 11 }] : [{ id: admin.id }]),
				}),
			}),
		}),
		update: (table: unknown) => ({
			set: (value: object) => ({
				where: () => ({
					returning: async () => {
						updates.push({ table, value })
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
	service.db = {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
		transaction: (callback: (value: unknown) => unknown) => callback(tx),
	}
	jest.mocked(requireCurrentActor).mockResolvedValue(admin as never)
	jest.mocked(requireHomeActor).mockResolvedValue(admin as never)
	return { service, updates, deleted }
}

describe("SET-9 staff account rules", () => {
	it.each([
		["role", { role: "accountant", branchId: 11 }, "You cannot change your own role."],
		["admin flag", { isAdmin: false }, "You cannot change your own role."],
		["deactivation", { isSuspended: true }, "You cannot delete or deactivate your own account."],
	])(
		"rejects an Admin's own %s change, even with another Admin",
		async (_name, change, message) => {
			// A platform Admin may send the admin flag; the self rule still holds.
			process.env.PLATFORM_ADMIN_USER_IDS = admin.id
			try {
				const { service, updates } = fixture(admin)
				await expect(service.update(admin.id, change, admin.id)).rejects.toThrow(message)
				expect(updates).toHaveLength(0)
			} finally {
				delete process.env.PLATFORM_ADMIN_USER_IDS
			}
		}
	)

	it("lets an Admin save their own name with the role they already have", async () => {
		const { service, updates, deleted } = fixture(admin)
		await service.update(admin.id, { name: "Renamed", role: "super_administrator" }, admin.id)
		expect(updates).toHaveLength(1)
		expect(deleted).not.toContain(sessions)
	})

	it("keeps sessions on a display-name edit", async () => {
		const { service, updates, deleted } = fixture()
		await service.update(staff.id, { name: "New Display Name" }, admin.id)
		expect(updates[0]).toMatchObject({ table: users, value: { name: "New Display Name" } })
		expect(updates[0].value).not.toHaveProperty("branchId")
		expect(deleted).toEqual([])
		expect(service.replacePageAccess).not.toHaveBeenCalled()
	})

	it("deactivates by flag, keeps the record and ends the sessions", async () => {
		const { service, updates, deleted } = fixture()
		await service.update(staff.id, { isSuspended: true }, admin.id)
		expect(updates[0]).toMatchObject({ table: users, value: { isSuspended: true } })
		expect(deleted).toEqual([sessions])
		expect(service.securityEventsService.log).toHaveBeenCalledWith(
			"account_deactivated",
			staff.id,
			null,
			null,
			expect.objectContaining({ actorId: admin.id, action: "deactivated" })
		)
	})

	it("treats only profile fields as a profile change", () => {
		expect(isSelfProfileChange({ id: "a", name: "n", role: undefined })).toBe(true)
		expect(isSelfProfileChange({ name: "n", role: "accountant" })).toBe(false)
		expect(isSelfProfileChange({ username: "n" })).toBe(false)
	})
})
