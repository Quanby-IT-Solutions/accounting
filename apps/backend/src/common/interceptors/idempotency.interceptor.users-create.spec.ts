// SET-9: a users.create receipt holds nothing derived from the temporary password.
import { createHash, randomUUID } from "node:crypto"
import { lastValueFrom, of } from "rxjs"

import { IdempotencyInterceptor } from "./idempotency.interceptor"

const mockState: { row: { requestHash?: string; body?: unknown } | null; writes: unknown[] } = {
	row: null,
	writes: [],
}

jest.mock("@repo/db/client", () => ({
	createDBClient: () => ({
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => (mockState.row ? [{ payload: mockState.row }] : []),
				}),
			}),
		}),
		insert: () => ({
			values: async (value: { payload: { requestHash?: string; body?: unknown } }) => {
				mockState.writes.push(value)
				mockState.row = value.payload
			},
		}),
		update: () => ({
			set: (value: { payload: { requestHash?: string; body?: unknown } }) => ({
				where: async () => {
					mockState.writes.push(value)
					mockState.row = value.payload
				},
			}),
		}),
		delete: () => ({ where: async () => undefined }),
	}),
}))

jest.mock("@repo/db/schema", () => ({
	gamPageCollections: {
		moduleKey: "moduleKey",
		collectionKey: "collectionKey",
		payload: "payload",
	},
}))

const FIRST_PASSWORD = `Aa1!-${randomUUID()}`
const SECOND_PASSWORD = `Aa1!-${randomUUID()}`
const account = (password: string, changes: object = {}) => ({
	email: "staff@example.test",
	name: "Staff",
	password,
	role: "accountant",
	branchId: 11,
	...changes,
})
const sha = (method: string, url: string, body: unknown) =>
	createHash("sha256").update(JSON.stringify({ method, url, body })).digest("hex")

const interceptor = new IdempotencyInterceptor()

async function send(body: unknown, url = "/api/v1/users", method = "POST") {
	const request = {
		method,
		originalUrl: url,
		body,
		headers: { "idempotency-key": "11111111-1111-4111-8111-111111111111" },
		user: { id: "admin-1", companyId: "company-1" },
	}
	const context = {
		getType: () => "http" as const,
		switchToHttp: () => ({ getRequest: () => request }),
	}
	const handle = jest.fn(() => of({ id: "staff-1", email: "staff@example.test" }))
	const answer = await lastValueFrom(interceptor.intercept(context as never, { handle }))
	await new Promise(resolve => setImmediate(resolve))
	return { answer, handle }
}

beforeEach(() => {
	mockState.row = null
	mockState.writes = []
})

describe("SET-9 users.create receipt", () => {
	it.each(["/api/v1/users", "/api/v1/users/", "/API/V1/Users?source=app"])(
		"hashes two creates that differ only in the password the same (%s)",
		async url => {
			await send(account(FIRST_PASSWORD), url)
			const firstHash = mockState.row?.requestHash
			const replay = await send(account(SECOND_PASSWORD), url)
			expect(replay.handle).not.toHaveBeenCalled()
			expect(replay.answer).toEqual({ id: "staff-1", email: "staff@example.test" })
			mockState.row = null
			await send(account(SECOND_PASSWORD), url)
			expect(mockState.row).toMatchObject({ requestHash: firstHash })
		}
	)

	it("stores neither the password nor a hash input that contains it", async () => {
		const body = account(FIRST_PASSWORD)
		await send(body)
		const { password: _password, ...rest } = body
		expect(mockState.row?.requestHash).toBe(sha("POST", "/api/v1/users", rest))
		const stored = JSON.stringify(mockState.writes)
		expect(mockState.writes.length).toBeGreaterThan(0)
		expect(stored).not.toContain(FIRST_PASSWORD)
		expect(stored).not.toContain('"password"')
		expect(stored).not.toContain(sha("POST", "/api/v1/users", body))
		// The handler still receives the password.
		expect(body.password).toBe(FIRST_PASSWORD)
	})

	it.each([
		{ email: "other@example.test" },
		{ name: "Other" },
		{ role: "super_administrator" },
		{ branchId: 12 },
		{ position: "Bookkeeper" },
	])("still refuses the same key when another field differs: %j", async changes => {
		await send(account(FIRST_PASSWORD))
		await expect(send(account(FIRST_PASSWORD, changes))).rejects.toThrow(/different details/)
	})

	it.each([
		["POST", "/api/v1/users/staff-1/reset-password"],
		["PATCH", "/api/v1/users/staff-1"],
		["POST", "/api/v1/client-workspaces/c1/users"],
	])("hashes a body without passwords whole: %s %s", async (method, url) => {
		const body = { email: "staff@example.test", name: "Staff", mustChangePassword: true }
		await send(body, url, method)
		expect(mockState.row?.requestHash).toBe(sha(method, url, body))
	})
})
