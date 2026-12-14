// SET-9 (m4): the last active Admin keeps their own email.
import { COMPANY_ADMIN_APP_ROUTE_PATHS } from "@repo/contracts"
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

function fixture(target: typeof staff | typeof admin = staff, otherAdmins = [{ id: "admin-b" }]) {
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
					limit: async () => otherAdmins,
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

describe("SET-9 own email", () => {
	const refusal = "Add another active company Admin before changing your own email."

	it("refuses the only active Admin", async () => {
		const { service, updates, deleted } = fixture(admin, [])
		await expect(
			service.update(admin.id, { email: "typo@example.test" }, admin.id)
		).rejects.toThrow(refusal)
		expect(updates).toHaveLength(0)
		expect(deleted).toEqual([])
	})

	it("allows it with another active Admin and ends the sessions", async () => {
		const { service, updates, deleted } = fixture(admin)
		await service.update(admin.id, { email: "new@example.test" }, admin.id)
		expect(updates).toHaveLength(1)
		expect(deleted).toContain(sessions)
	})

	it("lets the only Admin save the same email in another case, with a new name", async () => {
		const { service, updates } = fixture({ ...admin, email: "Admin@Example.test" }, [])
		await service.update(admin.id, { email: "admin@example.test", name: "Renamed" }, admin.id)
		expect(updates).toHaveLength(1)
	})

	it("does not limit an Admin changing a staff member's email", async () => {
		const { service, updates } = fixture(staff, [])
		await service.update(staff.id, { email: "moved@example.test" }, admin.id)
		expect(updates).toHaveLength(1)
	})
})
