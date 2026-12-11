// SET-9 (S-a): no route's receipt hash is derived from a password.
import { createHash, randomUUID } from "node:crypto"
import { lastValueFrom, of } from "rxjs"

import { IdempotencyInterceptor } from "./idempotency.interceptor"

const mockState: { row: { requestHash?: string; body?: unknown } | null } = { row: null }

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
				mockState.row = value.payload
			},
		}),
		update: () => ({
			set: (value: { payload: { requestHash?: string; body?: unknown } }) => ({
				where: async () => {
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

const URL = "/api/v1/any/route"
const secret = () => `Aa1!-${randomUUID()}`
const sha = (body: unknown) =>
	createHash("sha256")
		.update(JSON.stringify({ method: "POST", url: URL, body }))
		.digest("hex")

async function hashOf(body: unknown) {
	mockState.row = null
	const request = {
		method: "POST",
		originalUrl: URL,
		body,
		headers: { "idempotency-key": "11111111-1111-4111-8111-111111111111" },
		user: { id: "user-1", companyId: "company-1" },
	}
	const context = {
		getType: () => "http" as const,
		switchToHttp: () => ({ getRequest: () => request }),
	}
	await lastValueFrom(
		new IdempotencyInterceptor().intercept(context as never, { handle: () => of({ ok: true }) })
	)
	await new Promise(resolve => setImmediate(resolve))
	return (mockState.row as { requestHash?: string } | null)?.requestHash
}

describe("SET-9 passwords in the receipt hash", () => {
	it.each([
		"password",
		"newPassword",
		"currentPassword",
		"tempPassword",
		"temporaryPassword",
		"confirmPassword",
		"passwordConfirmation",
		"new_password",
		"userPwd",
	])("leaves %s out, at the top and nested", async key => {
		const body = (value: string) => ({
			name: "Staff",
			[key]: value,
			nested: { [key]: value, keep: 1 },
			list: [{ [key]: value, keep: 2 }],
		})
		const hash = await hashOf(body(secret()))
		expect(hash).toBe(sha({ name: "Staff", nested: { keep: 1 }, list: [{ keep: 2 }] }))
		expect(await hashOf(body(secret()))).toBe(hash)
	})

	it.each([
		{ mustChangePassword: false },
		{ clearMustChangePassword: true },
		{ passwordExpiresAt: "2026-12-11T00:00:00.000Z" },
		{ passwordPolicy: "strict" },
		{ nested: { name: "Other" } },
		{ list: ["a", "b"] },
	])("still hashes every other field: %j", async body => {
		expect(await hashOf(body)).toBe(sha(body))
	})

	it("keeps bodies that are not plain objects as sent", async () => {
		for (const body of [null, "text", 7, ["x"], { at: new Date(0) }])
			expect(await hashOf(body)).toBe(sha(body))
	})
})
