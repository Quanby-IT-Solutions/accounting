import { accounts, passwordHistory, securityEvents, userPageAccess, users } from "@repo/db/schema"

import { RegisterAccountSchema } from "./dto/register-account.dto"
import { UsersService } from "./users.service"

jest.mock("@/common/security/password-breach-check", () => ({
	assertPasswordNotBreached: jest.fn().mockResolvedValue(undefined),
}))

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
	CORE_APP_ROUTE_PATHS: ["/dashboard", "/accounting/company-profile"],
	APP_ROUTE_PATHS: ["/dashboard", "/accounting/company-profile"],
	DASHBOARD_ROUTE: "/dashboard",
	USER_MANAGEMENT_ROUTE: "/accounting/user-management",
	normalizeAllowedRoutes: (routes: unknown) => routes,
}))
jest.mock("@/common/security/actor-policy", () => ({}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const input = {
	name: " Example Owner ",
	email: " OWNER@example.test ",
	password: "Example-password-only-123",
}

function fixture(existing: Record<string, unknown>[] = [], failCredential = false) {
	const service: any = Object.create(UsersService.prototype)
	let rows = existing.map(row => ({ table: users, value: { ...row } }))
	const initialRows = structuredClone(rows)
	service.consumeResetBudget = jest.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
	service.hashPassword = jest.fn().mockResolvedValue("canonical-auth-hash")
	const tx = {
		execute: jest.fn(),
		select: () => ({ from: () => ({ where: () => ({ limit: async () => existing }) }) }),
		insert: (table: unknown) => ({
			values: async (value: any) => {
				if (table === accounts && failCredential) throw new Error("Credential storage failed")
				for (const record of Array.isArray(value) ? value : [value])
					rows.push({ table: table as any, value: record })
			},
		}),
		delete: () => ({ where: async () => {} }),
	}
	service.db = {
		transaction: jest.fn(async (callback: any) => {
			const before = rows.slice()
			try {
				return await callback(tx)
			} catch (error) {
				rows = before
				throw error
			}
		}),
	}
	return { service, rows: () => rows, initialRows, tx }
}

describe("public workspace registration", () => {
	it("normalizes identity and stores only a canonical password hash with a new unassigned owner", async () => {
		const f = fixture()
		const result = await f.service.register(input, "test-source")
		expect(result).toEqual({ id: expect.any(String), email: "owner@example.test" })
		const user = f.rows().find(row => row.table === users)!.value
		expect(user).toMatchObject({
			name: "Example Owner",
			email: "owner@example.test",
			companyId: null,
			branchId: null,
			officeId: null,
			role: "super_administrator",
			isAdmin: true,
			mustChangePassword: false,
			isSuspended: false,
			lockedAt: null,
			failedLoginCount: 0,
		})
		expect(user).not.toHaveProperty("userType")
		expect(f.service.hashPassword).toHaveBeenCalledWith(input.password)
		expect(f.rows().find(row => row.table === accounts)!.value).toMatchObject({
			userId: result.id,
			providerId: "credential",
			password: "canonical-auth-hash",
		})
		expect(f.rows().find(row => row.table === passwordHistory)!.value).toMatchObject({
			userId: result.id,
			passwordHash: "canonical-auth-hash",
		})
		expect(f.rows().filter(row => row.table === userPageAccess)).toHaveLength(2)
		expect(f.rows().find(row => row.table === securityEvents)!.value).toMatchObject({
			userId: result.id,
			details: { action: "registered", companyId: null },
		})
		expect(JSON.stringify(f.rows())).not.toContain(input.password)
	})
	it.each([
		"companyId",
		"isAdmin",
		"role",
		"userType",
		"allowedRoutes",
		"emailVerified",
		"lockedAt",
	])("rejects caller-controlled %s before any database work", async key => {
		const f = fixture()
		await expect(f.service.register({ ...input, [key]: "malicious" })).rejects.toThrow(
			"Please check"
		)
		expect(f.service.consumeResetBudget).not.toHaveBeenCalled()
		expect(f.service.hashPassword).not.toHaveBeenCalled()
		expect(f.service.db.transaction).not.toHaveBeenCalled()
	})
	it("validates whitespace-only names, invalid emails and password bounds", () => {
		for (const bad of [
			{ ...input, name: "  " },
			{ ...input, email: "bad" },
			{ ...input, password: "short" },
			{ ...input, password: "all-lowercase-123!" },
			{ ...input, password: "Password123!" },
			{ ...input, password: "a".repeat(129) },
		]) {
			expect(RegisterAccountSchema.safeParse(bad).success).toBe(false)
		}
	})
	it("leaves an existing account and its lock state untouched", async () => {
		const existing = {
			id: "existing",
			email: "owner@example.test",
			lockedAt: "original-lock",
			failedLoginCount: 3,
		}
		const f = fixture([existing])
		await expect(f.service.register(input)).rejects.toThrow("already exists. Please sign in")
		expect(f.rows()).toEqual(f.initialRows)
	})
	it("rolls back all account, credential and grant creation if any insert fails", async () => {
		const f = fixture([], true)
		await expect(f.service.register(input)).rejects.toThrow("Credential storage failed")
		expect(f.rows()).toEqual([])
	})
	it("applies a shared database budget before expensive password hashing", async () => {
		const f = fixture()
		f.service.consumeResetBudget.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 })
		await expect(f.service.register(input)).rejects.toMatchObject({ status: 429 })
		expect(f.service.hashPassword).not.toHaveBeenCalled()
		expect(f.rows()).toEqual([])
	})
	it("reports a competing unique-email insert without exposing database errors", async () => {
		const f = fixture()
		f.service.db.transaction.mockRejectedValue({ cause: { code: "23505" } })
		await expect(f.service.register(input)).rejects.toThrow("already exists. Please sign in")
	})
})
