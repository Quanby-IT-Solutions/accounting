import { createDBClient } from "@repo/db/client"

import {
	assertCompanyAccess,
	assertPlatformAdministrator,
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
}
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
})
