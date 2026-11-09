import { ServiceUnavailableException } from "@nestjs/common"

import { users, verifications } from "@repo/db/schema"

import { requireCurrentActor, requireHomeActor } from "@/common/security/actor-policy"
import { assertPasswordNotBreached } from "@/common/security/password-breach-check"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () =>
	Object.fromEntries(
		[
			"users",
			"accounts",
			"passwordHistory",
			"securityEvents",
			"userPageAccess",
			"sessions",
			"verifications",
			"userEsigns",
		].map(name => [name, { name, id: "id", email: "email", userId: "userId" }])
	)
)
jest.mock("@repo/contracts", () => ({
	APP_ROUTE_PATHS: ["/dashboard"],
	CORE_APP_ROUTE_PATHS: ["/dashboard"],
	ACCOUNTANT_APP_ROUTE_PATHS: ["/dashboard"],
	COMPANY_ADMIN_APP_ROUTE_PATHS: ["/dashboard"],
	DASHBOARD_ROUTE: "/dashboard",
	USER_MANAGEMENT_ROUTE: "/users",
	normalizeAllowedRoutes: (routes: unknown) => routes,
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCurrentActor: jest.fn(),
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: () => true,
	assertManagedCompanyUser: jest.fn(),
}))
jest.mock("@/common/security/password-breach-check", () => ({
	assertPasswordNotBreached: jest.fn(),
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const account = {
	id: "owner",
	companyId: "company-a",
	name: "Owner",
	email: "owner@example.test",
	role: "accountant",
	isSuspended: false,
}
const strongPassword = "R7!Marine#Cloud4"
function fixture() {
	const service: any = Object.create(UsersService.prototype)
	service.consumeResetBudget = jest.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
	service.hashPassword = jest.fn().mockResolvedValue("new-hash")
	service.findOne = jest.fn().mockResolvedValue(account)
	service.verifyCurrentPassword = jest.fn().mockResolvedValue({ password: "existing-hash" })
	service.getCredentialAccount = jest.fn().mockResolvedValue({ password: "existing-hash" })
	service.ensurePasswordNotReused = jest.fn()
	service.persistPassword = jest.fn()
	const tx = {
		select: () => ({
			from: (table: unknown) => ({
				where: () => ({
					for: async () =>
						table === users ? [account] : table === verifications ? [{ id: "one-use-token" }] : [],
				}),
			}),
		}),
		insert: jest.fn(),
		update: jest.fn(),
		delete: jest.fn(),
	}
	service.db = {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
		transaction: jest.fn(async (callback: any) => callback(tx)),
	}
	jest.mocked(requireCurrentActor).mockResolvedValue(account as never)
	jest.mocked(requireHomeActor).mockResolvedValue(account as never)
	jest.mocked(assertPasswordNotBreached).mockReset().mockResolvedValue(undefined)
	return { service, tx }
}

describe("authoritative password validation before credential writes", () => {
	it.each(["register", "create", "self-change", "admin-reset", "recovery"])(
		"rejects weak passwords through %s without hashing, deleting tokens, or modifying credentials",
		async operation => {
			const { service, tx } = fixture()
			const input = { name: account.name, email: account.email, password: "weakpassword" }
			const action =
				operation === "register"
					? service.register(input)
					: operation === "create"
						? service.create(input, "owner")
						: operation === "self-change"
							? service.resetPassword("owner", input.password, {
									actorId: "owner",
									currentPassword: "old",
								})
							: operation === "admin-reset"
								? service.resetPassword("other", input.password, { actorId: "owner" })
								: service.completeForgotPassword(account.email, "a".repeat(64), input.password)
			await expect(action).rejects.toMatchObject({ status: 400 })
			expect(service.hashPassword).not.toHaveBeenCalled()
			expect(service.persistPassword).not.toHaveBeenCalled()
			expect(tx.insert).not.toHaveBeenCalled()
			expect(tx.update).not.toHaveBeenCalled()
			expect(tx.delete).not.toHaveBeenCalled()
			expect(assertPasswordNotBreached).not.toHaveBeenCalled()
		}
	)
	it.each(["register", "create", "self-change", "admin-reset", "recovery"])(
		"preserves existing data when the breached-password check is unavailable during %s",
		async operation => {
			const { service, tx } = fixture()
			jest
				.mocked(assertPasswordNotBreached)
				.mockRejectedValue(
					new ServiceUnavailableException("Password security check is temporarily unavailable")
				)
			const input = { name: account.name, email: account.email, password: strongPassword }
			const action =
				operation === "register"
					? service.register(input)
					: operation === "create"
						? service.create(input, "owner")
						: operation === "self-change"
							? service.resetPassword("owner", strongPassword, {
									actorId: "owner",
									currentPassword: "old",
								})
							: operation === "admin-reset"
								? service.resetPassword("other", strongPassword, { actorId: "owner" })
								: service.completeForgotPassword(account.email, "a".repeat(64), strongPassword)
			await expect(action).rejects.toMatchObject({ status: 503 })
			expect(service.hashPassword).not.toHaveBeenCalled()
			expect(service.persistPassword).not.toHaveBeenCalled()
			expect(tx.insert).not.toHaveBeenCalled()
			expect(tx.update).not.toHaveBeenCalled()
			expect(tx.delete).not.toHaveBeenCalled()
		}
	)
})
