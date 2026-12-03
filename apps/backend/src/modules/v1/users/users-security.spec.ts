import { createHash } from "node:crypto"

import { getAuth } from "@repo/auth"
import { accounts, passwordHistory, sessions, users, verifications } from "@repo/db/schema"

import {
	assertPlatformAdministrator,
	isPlatformAdministrator,
	requireCurrentActor,
	requireHomeActor,
} from "@/common/security/actor-policy"

import { UsersService } from "./users.service"

jest.mock("drizzle-orm", () => ({
	eq: (field: string, value: unknown) => ({ op: "eq", field, value }),
	ne: (field: string, value: unknown) => ({ op: "ne", field, value }),
	gt: (field: string, value: unknown) => ({ op: "gt", field, value }),
	and: (...conditions: unknown[]) => ({ op: "and", conditions }),
	desc: (value: unknown) => value,
	inArray: (field: string, value: unknown) => ({ field, value }),
	isNull: (field: string) => ({ op: "isNull", field }),
	sql: (...parts: unknown[]) => parts,
}))
jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () =>
	Object.fromEntries(
		[
			"users",
			"accounts",
			"verifications",
			"sessions",
			"passwordHistory",
			"userEsigns",
			"userPageAccess",
		].map(name => [
			name,
			{
				name,
				id: "id",
				userId: "userId",
				providerId: "providerId",
				identifier: "identifier",
				value: "value",
				expiresAt: "expiresAt",
				email: "email",
			},
		])
	)
)
jest.mock("@repo/contracts", () => ({
	APP_ROUTE_PATHS: ["/dashboard", "/users"],
	ACCOUNTANT_APP_ROUTE_PATHS: ["/dashboard"],
	COMPANY_ADMIN_APP_ROUTE_PATHS: ["/dashboard", "/users"],
	DASHBOARD_ROUTE: "/dashboard",
	USER_MANAGEMENT_ROUTE: "/users",
	normalizeAllowedRoutes: (routes: unknown) => routes,
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCurrentActor: jest.fn(),
	requireHomeActor: jest.fn(),
	assertPlatformAdministrator: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const owner = {
	id: "a",
	companyId: "company-a",
	name: "Owner",
	email: "a@example.test",
	role: "super_administrator",
	isSuspended: false,
	updatedAt: new Date("2026-10-28T01:00:00.123Z"),
}
afterEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})
function fixture() {
	const target: any = Object.create(UsersService.prototype)
	target.findOne = jest.fn().mockResolvedValue(owner)
	target.emailService = {
		sendPasswordResetEmail: jest.fn(),
		sendForgotPasswordLinkEmail: jest.fn(),
	}
	target.securityEventsService = { log: jest.fn() }
	target.hashPassword = jest.fn().mockResolvedValue("new-hash")
	target.assertPasswordPolicy = jest.fn()
	target.ensurePasswordNotReused = jest.fn()
	target.verifyCurrentPassword = jest.fn().mockResolvedValue({ password: "old-hash" })
	target.getCredentialAccount = jest.fn().mockResolvedValue({ password: "old-hash" })
	target.lockPasswordOwner = jest.fn()
	target.persistPassword = jest.fn()
	target.db = { transaction: jest.fn(async (callback: any) => callback({})) }
	;(requireCurrentActor as jest.Mock).mockResolvedValue(owner)
	;(requireHomeActor as jest.Mock).mockResolvedValue(owner)
	;(isPlatformAdministrator as jest.Mock).mockReturnValue(false)
	;(assertPlatformAdministrator as jest.Mock).mockRejectedValue(
		new Error("Platform administrator required")
	)
	return target
}

describe("authorized credential and signature changes", () => {
	it("does not allow self-profile updates to grant company administrator access", async () => {
		const s = fixture()
		await expect(s.update("a", { isAdmin: true }, "a")).rejects.toThrow(
			"Administrative user changes"
		)
		expect(s.db.transaction).not.toHaveBeenCalled()
	})
	it("expires target sessions atomically when a platform administrator changes company rights", async () => {
		const s = fixture()
		;(isPlatformAdministrator as jest.Mock).mockReturnValue(true)
		s.findOne.mockResolvedValue({
			...owner,
			isAdmin: false,
			isSuspended: false,
			allowedRoutes: ["/dashboard"],
			restrictedRedirectPath: "/dashboard",
		})
		s.hydrateOne = jest.fn(value => value)
		s.replacePageAccess = jest.fn()
		const removeSessions = jest.fn()
		const updated = { ...owner, isAdmin: true }
		const tx = {
			select: () => ({ from: () => ({ where: () => ({ for: async () => [{ id: owner.id }] }) }) }),
			update: () => ({ set: () => ({ where: () => ({ returning: async () => [updated] }) }) }),
			delete: (table: unknown) => ({
				where: async () => {
					removeSessions(table)
				},
			}),
		}
		s.db.transaction = jest.fn(async (callback: any) => callback(tx))
		await s.update("a", { isAdmin: true }, "a")
		expect(removeSessions).toHaveBeenCalledWith(sessions)
	})
	it("does not allow an authenticated legacy administrator to reset another user's password", async () => {
		const s = fixture()
		await expect(s.resetPassword("b", "new-password", { actorId: "a" })).rejects.toThrow(
			"Company administrator"
		)
	})
	it("requires the owner's current password even when the request labels itself an admin reset", async () => {
		const s = fixture()
		await expect(
			s.resetPassword("a", "new-password", {
				actorId: "a",
				reason: "admin-reset",
				initiatedBy: "Admin",
			})
		).rejects.toThrow("Current password is required")
		expect(s.db.transaction).not.toHaveBeenCalled()
	})
	it("derives the audit actor and preserves only the authenticated self-change session", async () => {
		const s = fixture()
		await s.resetPassword("a", "new-password", {
			actorId: "a",
			currentPassword: "correct",
			currentSessionId: "session-a",
			initiatedBy: "forged",
		})
		expect(s.verifyCurrentPassword).toHaveBeenCalledWith("a", "correct")
		expect(s.persistPassword).toHaveBeenCalledWith({}, owner, "new-hash", "old-hash", {
			mustChangePassword: false,
			keepSessionId: "session-a",
		})
		expect(s.emailService.sendPasswordResetEmail).toHaveBeenCalledWith(
			owner.email,
			owner.name,
			owner.name
		)
		expect(s.securityEventsService.log.mock.calls[0][4]).toMatchObject({
			actorId: "a",
			action: "self-service",
		})
	})
	it("changes the home account password from a selected client without applying client ownership", async () => {
		const s = fixture()
		jest
			.mocked(requireCurrentActor)
			.mockResolvedValue({ ...owner, companyId: "client-a", workspaceRole: "viewer" } as never)
		await s.resetPassword("a", "new-password", { actorId: "a", currentPassword: "correct" })
		expect(requireHomeActor).toHaveBeenCalledWith("a", { allowPasswordChangeRequired: true })
		expect(s.lockPasswordOwner).toHaveBeenCalledWith({}, "a", undefined)
		expect(s.persistPassword).toHaveBeenCalledWith({}, owner, "new-hash", "old-hash", {
			mustChangePassword: false,
			keepSessionId: undefined,
		})
	})
	it("does not report a failed reset after the credential transaction committed when notification fails", async () => {
		const s = fixture()
		s.emailService.sendPasswordResetEmail.mockRejectedValue(new Error("Mail unavailable"))
		await expect(
			s.resetPassword("a", "new-password", { actorId: "a", currentPassword: "correct" })
		).resolves.toMatchObject({ id: "a", message: "Password reset successfully" })
		expect(s.persistPassword).toHaveBeenCalledTimes(1)
		expect(s.securityEventsService.log).toHaveBeenCalledWith(
			"password_change",
			"a",
			null,
			null,
			expect.objectContaining({ action: "self-service" })
		)
	})
	it("expires every target session after an explicitly approved administrative reset", async () => {
		const s = fixture()
		;(isPlatformAdministrator as jest.Mock).mockReturnValue(true)
		process.env.PLATFORM_ADMIN_USER_IDS = "a"
		await s.resetPassword("b", "new-password", { actorId: "a" })
		expect(s.persistPassword.mock.calls[0][4]).toEqual({
			mustChangePassword: true,
			keepSessionId: undefined,
		})
	})
	it("never lets an administrator replace someone else's e-signature", async () => {
		const s = fixture()
		await expect(s.setEsign("b", "data:image/png;base64,YQ==", "a")).rejects.toThrow(
			"account owner"
		)
	})
	it("accepts an owned uploaded signature but rejects a foreign key or active image payload", async () => {
		const s = fixture()
		jest
			.mocked(requireCurrentActor)
			.mockResolvedValue({ ...owner, companyId: "client-a", workspaceRole: "viewer" } as never)
		const key = "companies/company-a/users/a/signatures/12345678-1234-1234-1234-123456789abc.png"
		const owned = `/upload/file?key=${encodeURIComponent(key)}`
		s.db = {
			select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
			insert: () => ({ values: jest.fn() }),
		}
		await expect(s.setEsign("a", owned, "a")).resolves.toEqual({ esign: owned })
		expect(requireHomeActor).toHaveBeenCalledWith("a")
		await expect(
			s.setEsign(
				"a",
				`/upload/file?key=${encodeURIComponent(key.replace("company-a", "company-b"))}`,
				"a"
			)
		).rejects.toThrow("File access denied")
		await expect(
			s.setEsign("a", "data:image/png;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+", "a")
		).rejects.toThrow("Invalid signature image")
		await expect(s.setEsign("a", "https://external.example/signature.png", "a")).rejects.toThrow(
			"uploaded signature"
		)
	})
	it("returns generic success and explicit throttling independently of account existence", async () => {
		const s = fixture()
		s.consumeResetBudget = jest.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
		s.issuePasswordResetLink = jest.fn()
		const unknown = await s.requestForgotPassword("missing@example.test", "127.0.0.1")
		expect(unknown.message).toContain("If this address is registered")
		s.issuePasswordResetLink.mockClear()
		s.consumeResetBudget.mockResolvedValue({ allowed: false, retryAfterSeconds: 123 })
		for (const email of [owner.email, "missing@example.test"]) {
			await expect(s.requestForgotPassword(email, "127.0.0.1")).rejects.toMatchObject({
				status: 429,
				retryAfterSeconds: 123,
				message: "Too many password reset requests. Please try again later.",
			})
		}
		expect(s.issuePasswordResetLink).not.toHaveBeenCalled()
	})
	it("keeps the response uniform when reset mail or token delivery fails", async () => {
		const s = fixture()
		s.consumeResetBudget = jest.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
		s.issuePasswordResetLink = jest.fn().mockRejectedValue(new Error("SMTP unavailable"))
		const logger = jest.spyOn(console, "error").mockImplementation(() => undefined)
		try {
			await expect(s.requestForgotPassword(owner.email, "127.0.0.1")).resolves.toEqual({
				message: "If this address is registered, a password reset link will be sent.",
			})
			expect(logger).toHaveBeenCalledWith("Password reset delivery is unavailable")
		} finally {
			logger.mockRestore()
		}
	})
	it("stores a hash of an emailed token, never the bearer token itself", async () => {
		const s = fixture()
		const inserted: any[] = []
		const tx: any = {
			execute: jest.fn(),
			delete: () => ({ where: jest.fn() }),
			insert: () => ({
				values: async (value: any) => {
					inserted.push(value)
				},
			}),
		}
		s.db = {
			select: () => ({ from: () => ({ where: () => ({ limit: async () => [owner] }) }) }),
			transaction: (callback: any) => callback(tx),
		}
		await s.issuePasswordResetLink(owner.email)
		const resetUrl = new URL(s.emailService.sendForgotPasswordLinkEmail.mock.calls[0][2])
		const token = resetUrl.searchParams.get("token")!
		expect(inserted[0].value).toBe(createHash("sha256").update(token).digest("hex"))
		expect(inserted[0].value).not.toBe(token)
	})
	it("changes password/history and expires sessions using the transaction client", async () => {
		const s = fixture()
		const writes: any[] = []
		const tx: any = {
			select: () => ({
				from: () => ({ where: () => ({ limit: async () => [{ password: "old-hash" }] }) }),
			}),
			update: (table: any) => ({
				set: (values: any) => ({
					where: async () => {
						writes.push(["update", table, values])
					},
				}),
			}),
			insert: (table: any) => ({
				values: async (values: any) => {
					writes.push(["insert", table, values])
				},
			}),
			delete: (table: any) => ({
				where: async () => {
					writes.push(["delete", table])
				},
			}),
		}
		await UsersService.prototype["persistPassword"].call(
			s,
			tx,
			owner as any,
			"new-hash",
			"old-hash",
			{ mustChangePassword: true }
		)
		expect(writes).toEqual(
			expect.arrayContaining([
				["update", accounts, expect.objectContaining({ password: "new-hash" })],
				["insert", passwordHistory, expect.objectContaining({ passwordHash: "new-hash" })],
				["delete", sessions],
				["delete", verifications],
			])
		)
	})
})

describe("one-use password recovery transaction", () => {
	function recovery() {
		const s = fixture()
		delete s.persistPassword
		s.consumeResetBudget = jest.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
		const token = "a".repeat(64)
		const tables: Record<string, any[]> = {
			users: [{ ...owner }],
			accounts: [{ userId: "a", providerId: "credential", password: "old-hash" }],
			verifications: [
				{
					identifier: `password-reset:${owner.email}`,
					value: createHash("sha256").update(token).digest("hex"),
					expiresAt: new Date(Date.now() + 60_000),
				},
			],
			sessions: [{ id: "old-session", userId: "a" }],
			passwordHistory: [],
		}
		const locks: string[] = []
		function matches(row: any, predicate: any): boolean {
			if (!predicate) return true
			if (predicate.op === "and")
				return predicate.conditions.every((entry: any) => matches(row, entry))
			if (predicate.op === "eq") return row[predicate.field] === predicate.value
			if (predicate.op === "ne") return row[predicate.field] !== predicate.value
			if (predicate.op === "gt") return row[predicate.field] > predicate.value
			throw new Error("Unexpected predicate")
		}
		const tx: any = {
			select: () => ({
				from: (table: any) => {
					let predicate: unknown
					let count = Infinity
					const query: any = {
						where: (value: unknown) => {
							predicate = value
							return query
						},
						limit: (value: number) => {
							count = value
							return query
						},
						for: (mode: string) => {
							locks.push(`${table.name}:${mode}`)
							return query
						},
						then: (resolve: any, reject: any) =>
							Promise.resolve(
								tables[table.name]?.filter(row => matches(row, predicate)).slice(0, count) ?? []
							).then(resolve, reject),
					}
					return query
				},
			}),
			update: (table: any) => ({
				set: (values: any) => ({
					where: async (predicate: unknown) => {
						for (const row of tables[table.name] ?? [])
							if (matches(row, predicate)) Object.assign(row, values)
					},
				}),
			}),
			insert: (table: any) => ({
				values: async (value: unknown) => {
					tables[table.name]!.push(value)
				},
			}),
			delete: (table: any) => ({
				where: async (predicate: unknown) => {
					tables[table.name] = tables[table.name]!.filter(row => !matches(row, predicate))
				},
			}),
		}
		// The real database serializes these two callbacks on the FOR UPDATE user lock.
		let queue = Promise.resolve()
		s.db = {
			transaction: (callback: any) => {
				const operation = queue.then(async () => {
					const snapshot = structuredClone(tables)
					try {
						return await callback(tx)
					} catch (error) {
						Object.assign(tables, snapshot)
						throw error
					}
				})
				queue = operation.catch(() => undefined)
				return operation
			},
		}
		return { s, tables, token, locks }
	}
	it("accepts exactly one of two concurrent uses and expires every old session", async () => {
		const { s, tables, token, locks } = recovery()
		const results = await Promise.allSettled([
			s.completeForgotPassword(owner.email, token, "new-password", "127.0.0.1"),
			s.completeForgotPassword(owner.email, token, "new-password", "127.0.0.1"),
		])
		expect(results.map(value => value.status).sort()).toEqual(["fulfilled", "rejected"])
		expect(tables.accounts![0].password).toBe("new-hash")
		expect(tables.passwordHistory).toHaveLength(1)
		expect(tables.verifications).toHaveLength(0)
		expect(tables.sessions).toHaveLength(0)
		expect(locks).toContain("users:update")
		expect(locks).toContain("verifications:update")
	})
	it("leaves the token and credentials unchanged when hashing or persistence fails", async () => {
		const { s, tables, token } = recovery()
		s.hashPassword.mockRejectedValue(new Error("Hasher unavailable"))
		await expect(s.completeForgotPassword(owner.email, token, "new-password")).rejects.toThrow(
			"Hasher unavailable"
		)
		expect(tables.accounts![0].password).toBe("old-hash")
		expect(tables.verifications).toHaveLength(1)
		expect(tables.sessions).toHaveLength(1)
	})
	it("does not redeem an old plaintext token record after the hashed-token rollout", async () => {
		const { s, tables, token } = recovery()
		tables.verifications![0].value = token
		await expect(s.completeForgotPassword(owner.email, token, "new-password")).rejects.toThrow(
			"Invalid or expired"
		)
		expect(tables.accounts![0].password).toBe("old-hash")
	})
})

describe("shared password reset request budgets", () => {
	/** A shared store with transaction advisory locks, used by separate service instances. */
	function sharedStore() {
		const rows = new Map<string, any>()
		const locks = new Map<string, Promise<void>>()
		const db = {
			transaction: async (operation: (tx: any) => Promise<unknown>) => {
				let unlock: (() => void) | undefined
				const tx = {
					execute: async (query: any[]) => {
						const identifier = query[1] as string
						const prior = locks.get(identifier) ?? Promise.resolve()
						const released = new Promise<void>(resolve => {
							unlock = resolve
						})
						locks.set(
							identifier,
							prior.then(() => released)
						)
						await prior
					},
					select: () => ({
						from: () => ({
							where: (predicate: any) => ({
								limit: async () => {
									const record = rows.get(predicate.value)
									return record ? [{ ...record }] : []
								},
							}),
						}),
					}),
					update: () => ({
						set: (values: any) => ({
							where: async (predicate: any) => {
								rows.set(predicate.value, { ...rows.get(predicate.value), ...values })
							},
						}),
					}),
					delete: () => ({
						where: async (predicate: any) => {
							rows.delete(predicate.value)
						},
					}),
					insert: () => ({
						values: async (value: any) => {
							rows.set(value.identifier, value)
						},
					}),
				}
				try {
					return await operation(tx)
				} finally {
					unlock?.()
				}
			},
		}
		const worker = () => {
			const service = fixture()
			service.db = db
			service.issuePasswordResetLink = jest.fn()
			return service
		}
		return { worker, rows }
	}

	it("allows at most three emails per normalized address across concurrent workers and source IPs", async () => {
		const store = sharedStore()
		const workers = Array.from({ length: 6 }, () => store.worker())
		const results = await Promise.allSettled(
			Array.from({ length: 50 }, (_, index) =>
				workers[index % workers.length].requestForgotPassword(
					index % 2 ? " OWNER@example.test " : "owner@example.test",
					`192.0.2.${index}`
				)
			)
		)
		expect(results.filter(result => result.status === "fulfilled")).toHaveLength(3)
		const denied = results.filter(result => result.status === "rejected") as PromiseRejectedResult[]
		expect(denied).toHaveLength(47)
		for (const result of denied) expect(result.reason).toMatchObject({ status: 429 })
		expect(
			workers.reduce(
				(count, service) => count + service.issuePasswordResetLink.mock.calls.length,
				0
			)
		).toBe(3)
		for (const [identifier, value] of store.rows) {
			expect(identifier).toMatch(/^security-reset-limit:[a-f0-9]{64}$/)
			expect(JSON.stringify(value)).not.toContain("owner@example.test")
			expect(JSON.stringify(value)).not.toContain("192.0.2.")
		}
	})

	it("limits one IP even when the attacker rotates email addresses", async () => {
		const store = sharedStore()
		const service = store.worker()
		for (let attempt = 0; attempt < 20; attempt++) {
			await service.requestForgotPassword(`recipient-${attempt}@example.test`, "192.0.2.1")
		}
		await expect(
			service.requestForgotPassword("next@example.test", "192.0.2.1")
		).rejects.toMatchObject({ status: 429 })
		expect(service.issuePasswordResetLink).toHaveBeenCalledTimes(20)
	})

	it("enforces the shared global ceiling when both email and IP rotate", async () => {
		const store = sharedStore()
		const service = store.worker()
		for (let attempt = 0; attempt < 200; attempt++) {
			await service.requestForgotPassword(`recipient-${attempt}@example.test`, `source-${attempt}`)
		}
		await expect(
			service.requestForgotPassword("next@example.test", "another-source")
		).rejects.toMatchObject({ status: 429 })
		expect(service.issuePasswordResetLink).toHaveBeenCalledTimes(200)
	})

	it("reports the remaining window and renews only expired limiter records", async () => {
		jest.useFakeTimers()
		try {
			jest.setSystemTime(new Date("2026-10-27T00:00:00.000Z"))
			const store = sharedStore()
			const challenge = {
				identifier: "password-reset:owner@example.test",
				value: "original-token-hash",
			}
			store.rows.set(challenge.identifier, challenge)
			const service = store.worker()
			for (let attempt = 0; attempt < 3; attempt++)
				await service.requestForgotPassword(owner.email, "source")
			jest.setSystemTime(new Date("2026-10-27T00:01:00.001Z"))
			await expect(service.requestForgotPassword(owner.email, "source")).rejects.toMatchObject({
				status: 429,
				retryAfterSeconds: 3540,
			})
			jest.setSystemTime(new Date("2026-10-27T01:00:00.000Z"))
			await expect(service.requestForgotPassword(owner.email, "source")).resolves.toHaveProperty(
				"message"
			)
			expect(service.issuePasswordResetLink).toHaveBeenCalledTimes(4)
			expect(store.rows.get(challenge.identifier)).toBe(challenge)
		} finally {
			jest.useRealTimers()
		}
	})
})
