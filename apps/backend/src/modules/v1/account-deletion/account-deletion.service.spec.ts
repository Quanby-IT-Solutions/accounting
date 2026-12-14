import { BadRequestException, ConflictException, HttpException } from "@nestjs/common"

import { getAuth } from "@repo/auth"

import {
	AccountDeletionCredentialsMismatch,
	AccountDeletionService,
	LAST_ADMINISTRATOR_MESSAGE,
} from "./account-deletion.service"

jest.mock("drizzle-orm", () => ({
	eq: (field: string, value: unknown) => ({ op: "eq", field, value }),
	ne: (field: string, value: unknown) => ({ op: "ne", field, value }),
	and: (...conditions: unknown[]) => ({ op: "and", conditions }),
	isNull: (field: string) => ({ op: "isNull", field }),
	sql: (...parts: unknown[]) => parts,
}))
jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () =>
	Object.fromEntries(
		["users", "accounts", "sessions", "securityEvents", "userEsigns"].map(name => [
			name,
			{ name, id: "id", userId: "userId", providerId: "providerId", email: "email" },
		])
	)
)
jest.mock("../users/users.service", () => ({ UsersService: class {} }))
jest.mock("../users/email.service", () => ({ EmailService: class {} }))

type Row = Record<string, unknown>

/** A select chain that resolves to the next queued result, however it is ended. */
function chain(result: unknown) {
	const query: any = {}
	for (const method of ["from", "where", "limit"]) query[method] = () => query
	query.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
		Promise.resolve(result).then(resolve, reject)
	return query
}

const requester = {
	id: "user-1",
	companyId: "company-1",
	name: "Ana Reyes",
	email: "Ana@Example.test",
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
}

function fixture(options: {
	user?: Row | null
	credential?: Row | null
	passwordMatches?: boolean
	otherActiveUser?: boolean
	anotherAdministrator?: boolean
	budgetAllowed?: boolean
	administrators?: Row[]
	sendFails?: boolean
}) {
	const writes: { kind: string; table?: string; value?: unknown }[] = []
	const outer: unknown[] = [
		options.user === undefined ? [requester] : options.user ? [options.user] : [],
		options.credential === undefined
			? [{ password: "hash" }]
			: options.credential
				? [options.credential]
				: [],
		options.administrators ?? [{ email: "boss@example.test", name: "Boss" }],
	]
	const inner: unknown[] = [options.otherActiveUser ? [{ id: "user-2" }] : []]
	const tx = {
		execute: jest.fn(),
		select: jest.fn(() => chain(inner.shift())),
		update: jest.fn((table: { name: string }) => ({
			set: (value: unknown) => {
				writes.push({ kind: "update", table: table.name, value })
				return { where: () => ({ returning: async () => [{ id: requester.id }] }) }
			},
		})),
		delete: jest.fn((table: { name: string }) => ({
			where: async () => writes.push({ kind: "delete", table: table.name }),
		})),
		insert: jest.fn((table: { name: string }) => ({
			values: async (value: unknown) => writes.push({ kind: "insert", table: table.name, value }),
		})),
	}
	const usersService = {
		consumeResetBudget: jest
			.fn()
			.mockResolvedValue({ allowed: options.budgetAllowed ?? true, retryAfterSeconds: 0 }),
		assertAnotherCompanyAdministrator: jest.fn(async () => {
			if (!options.anotherAdministrator) throw new BadRequestException(LAST_ADMINISTRATOR_MESSAGE)
		}),
	}
	const emailService = {
		sendAccountDeletionRequestedEmail: options.sendFails
			? jest.fn().mockRejectedValue(new Error("smtp down"))
			: jest.fn().mockResolvedValue({ success: true }),
	}
	;(getAuth as jest.Mock).mockReturnValue({
		$context: Promise.resolve({
			password: { verify: jest.fn().mockResolvedValue(options.passwordMatches ?? true) },
		}),
	})
	const service: any = new AccountDeletionService(usersService as any, emailService as any)
	service.db = {
		select: jest.fn(() => chain(outer.shift())),
		transaction: jest.fn(async (callback: (t: typeof tx) => unknown) => callback(tx)),
	}
	return { service, writes, usersService, emailService, tx }
}

const input = { email: "  ana@example.TEST ", password: "Correct-Horse-9" }

describe("AccountDeletionService (ACC-5B)", () => {
	it("suspends the login, ends every session, clears optional profile data and records the event", async () => {
		const { service, writes, emailService } = fixture({ anotherAdministrator: true })

		await expect(service.request("user-1", input, "203.0.113.7")).resolves.toEqual({
			status: "requested",
		})

		const update = writes.find(write => write.kind === "update")
		expect(update?.table).toBe("users")
		expect(update?.value).toMatchObject({
			isSuspended: true,
			phoneNumber: null,
			address: null,
			nationality: null,
			birthdate: null,
			gender: null,
			image: null,
		})
		expect((update?.value as Row).updatedAt).toBeInstanceOf(Date)
		// Identity kept for BIR retention.
		for (const key of ["name", "email", "fullname", "companyId", "branchId"])
			expect(update?.value).not.toHaveProperty(key)
		expect(writes.filter(write => write.kind === "delete").map(write => write.table)).toEqual([
			"userEsigns",
			"sessions",
		])
		const event = writes.find(write => write.kind === "insert")
		expect(event?.table).toBe("securityEvents")
		expect(event?.value).toEqual({
			eventType: "account_deletion_requested",
			userId: "user-1",
			ipAddress: "203.0.113.7",
			details: { action: "deletion_requested", source: "self_service", companyId: "company-1" },
		})
		expect(JSON.stringify(event?.value)).not.toMatch(/Ana|example\.test/i)
		expect(emailService.sendAccountDeletionRequestedEmail).toHaveBeenCalledTimes(1)
		const [to, html] = emailService.sendAccountDeletionRequestedEmail.mock.calls[0]
		expect(to).toBe("boss@example.test")
		expect(html).toContain("Boss")
		expect(html).toContain("Ana Reyes")
	})

	it("refuses an email that is not the session user's with a 403 and changes nothing", async () => {
		const { service, writes } = fixture({})
		await expect(
			service.request("user-1", { ...input, email: "someone@example.test" })
		).rejects.toBeInstanceOf(AccountDeletionCredentialsMismatch)
		expect(service.db.transaction).not.toHaveBeenCalled()
		expect(writes).toEqual([])
	})

	it("refuses a wrong password with a 403 and changes nothing", async () => {
		const { service, writes } = fixture({ passwordMatches: false })
		const refusal = service.request("user-1", input)
		await expect(refusal).rejects.toBeInstanceOf(AccountDeletionCredentialsMismatch)
		await expect(refusal).rejects.toMatchObject({ status: 403 })
		expect(service.db.transaction).not.toHaveBeenCalled()
		expect(writes).toEqual([])
	})

	it("refuses the last active administrator of a company with other active users (409)", async () => {
		const { service, writes, usersService } = fixture({
			otherActiveUser: true,
			anotherAdministrator: false,
		})
		const refusal = service.request("user-1", input)
		await expect(refusal).rejects.toBeInstanceOf(ConflictException)
		await expect(refusal).rejects.toThrow(LAST_ADMINISTRATOR_MESSAGE)
		expect(usersService.assertAnotherCompanyAdministrator).toHaveBeenCalled()
		expect(writes).toEqual([])
	})

	it("lets the company's only active user close their account (D-4)", async () => {
		const { service, writes, usersService } = fixture({ otherActiveUser: false })
		await expect(service.request("user-1", input)).resolves.toEqual({ status: "requested" })
		expect(usersService.assertAnotherCompanyAdministrator).not.toHaveBeenCalled()
		expect(writes.some(write => write.kind === "update")).toBe(true)
	})

	it("answers 429 after the budget is spent, before reading the account", async () => {
		const { service, usersService } = fixture({ budgetAllowed: false })
		const refusal = service.request("user-1", input)
		await expect(refusal).rejects.toBeInstanceOf(HttpException)
		await expect(refusal).rejects.toMatchObject({ status: 429 })
		expect(usersService.consumeResetBudget).toHaveBeenCalledWith(
			"account-deletion-user",
			"user-1",
			5,
			15 * 60 * 1000
		)
		expect(service.db.select).not.toHaveBeenCalled()
	})

	it("keeps the committed request when the administrator email fails", async () => {
		const { service, writes } = fixture({ anotherAdministrator: true, sendFails: true })
		await expect(service.request("user-1", input)).resolves.toEqual({ status: "requested" })
		expect(writes.some(write => write.kind === "update")).toBe(true)
	})

	it("sends no administrator email for an account without a company", async () => {
		const { service, emailService, usersService } = fixture({
			user: { ...requester, companyId: null },
		})
		await expect(service.request("user-1", input)).resolves.toEqual({ status: "requested" })
		expect(usersService.assertAnotherCompanyAdministrator).not.toHaveBeenCalled()
		expect(emailService.sendAccountDeletionRequestedEmail).not.toHaveBeenCalled()
	})
})
