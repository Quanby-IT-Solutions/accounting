import { createDBClient } from "@repo/db/client"

import {
	assertCompanyAccess,
	assertManagedCompanyUser,
	assertPlatformAdministrator,
	canWriteCompanyAccounting,
	isCompanyAdministrator,
	isPlatformAdministrator,
	requireCurrentActor,
} from "./actor-policy"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({ users: { id: "id" } }))

const account = {
	id: "user-a",
	companyId: "company-a",
	role: "super_administrator",
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
} as const
function rows(actor: unknown = account) {
	const limit = jest.fn().mockResolvedValue(actor ? [actor] : [])
	;(createDBClient as jest.Mock).mockReturnValue({
		select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
	})
	return limit
}
afterEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})

describe("fresh actor authorization", () => {
	it("requires an explicit deployment grant even for a legacy super administrator", async () => {
		rows()
		expect(isPlatformAdministrator(account.id)).toBe(false)
		await expect(assertPlatformAdministrator(account.id)).rejects.toThrow("Platform administrator")
		process.env.PLATFORM_ADMIN_USER_IDS = "other-user, user-a"
		await expect(assertPlatformAdministrator(account.id)).resolves.toMatchObject({ id: account.id })
	})
	it.each([null, { ...account, isSuspended: true }, { ...account, lockedAt: new Date() }])(
		"rejects a missing or unavailable account",
		async actor => {
			rows(actor)
			await expect(requireCurrentActor(account.id)).rejects.toThrow("unavailable")
		}
	)
	it("checks current database state on every call", async () => {
		const limit = rows()
		await requireCurrentActor(account.id)
		limit.mockResolvedValue([{ ...account, isSuspended: true }])
		await expect(requireCurrentActor(account.id)).rejects.toThrow("unavailable")
		expect(limit).toHaveBeenCalledTimes(2)
	})
	it("allows a forced password account only in an explicit recovery context", async () => {
		rows({ ...account, mustChangePassword: true })
		await expect(requireCurrentActor(account.id)).rejects.toThrow("Change your password")
		await expect(
			requireCurrentActor(account.id, { allowPasswordChangeRequired: true })
		).resolves.toBeTruthy()
	})
	it("never treats the known foreign company ID as authorization", async () => {
		rows()
		await expect(assertCompanyAccess(account.id, "company-b")).rejects.toThrow(
			"Company access denied"
		)
		await expect(assertCompanyAccess(account.id, "company-a")).resolves.toMatchObject({
			companyId: "company-a",
		})
	})
	it("distinguishes tenant administration from accountant business access", () => {
		const accountant = { ...account, role: "accountant", isAdmin: false } as never
		expect(canWriteCompanyAccounting(accountant)).toBe(true)
		expect(isCompanyAdministrator(accountant)).toBe(false)
		expect(canWriteCompanyAccounting({ ...account, isAdmin: false })).toBe(false)
		expect(canWriteCompanyAccounting({ ...account, companyId: null, role: "accountant" })).toBe(
			false
		)
	})
	it("allows company Admin user management only within the same company", () => {
		expect(() =>
			assertManagedCompanyUser(account as never, { id: "member", companyId: "company-a" })
		).not.toThrow()
		expect(() =>
			assertManagedCompanyUser(account as never, { id: "foreign", companyId: "company-b" })
		).toThrow("Company administrator")
		expect(() =>
			assertManagedCompanyUser({ ...account, role: "accountant", isAdmin: false } as never, {
				id: "member",
				companyId: "company-a",
			})
		).toThrow("Company administrator")
		process.env.PLATFORM_ADMIN_USER_IDS = "platform-user"
		expect(() =>
			assertManagedCompanyUser(account as never, { id: "platform-user", companyId: "company-a" })
		).toThrow("Company administrator")
	})
})
