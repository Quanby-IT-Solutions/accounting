// SET-9 (S-b): credential, token and buyer-link routes never get a receipt.
import { lastValueFrom, of } from "rxjs"

import { IdempotencyInterceptor } from "./idempotency.interceptor"

const mockTouched: string[] = []

jest.mock("@repo/db/client", () => ({
	createDBClient: () => ({
		select: () => {
			mockTouched.push("select")
			return { from: () => ({ where: () => ({ limit: async () => [] }) }) }
		},
		insert: () => {
			mockTouched.push("insert")
			return { values: async () => undefined }
		},
		update: () => {
			mockTouched.push("update")
			return { set: () => ({ where: async () => undefined }) }
		},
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

async function send(url: string) {
	mockTouched.length = 0
	const request = {
		method: "POST",
		originalUrl: url,
		body: { id: 1 },
		headers: { "idempotency-key": "11111111-1111-4111-8111-111111111111" },
		user: { id: "user-1", companyId: "company-1" },
	}
	const context = {
		getType: () => "http" as const,
		switchToHttp: () => ({ getRequest: () => request }),
	}
	const handle = jest.fn(() => of({ buyerUrl: "https://example.test/buyer-invoice/token" }))
	await lastValueFrom(new IdempotencyInterceptor().intercept(context as never, { handle }))
	await new Promise(resolve => setImmediate(resolve))
	return handle
}

describe("SET-9 routes without receipts", () => {
	it.each([
		"/api/v1/users/staff-1/reset-password",
		"/API/V1/Users/staff-1/Reset-Password/",
		"/api/v1/users/forgot-password/request",
		"/api/v1/users/forgot-password/reset?source=mail",
		"/api/v1/auth/change-password",
		"/api/v1/auth/two-factor/verify-otp",
		"/api/v1/einvoice/buyer-link",
		"/api/v1/einvoice/buyer-link/?x=1",
		"/api/v1/einvoice/buyer/abcdefghijklmnopqrstuvwxyz",
	])("runs %s without reading or writing a receipt", async url => {
		expect(await send(url)).toHaveBeenCalledTimes(1)
		expect(mockTouched).toEqual([])
	})

	it.each([
		"/api/v1/users",
		"/api/v1/users/staff-1",
		"/api/v1/einvoice/send",
		"/api/v1/authors",
	])("still keeps a receipt for %s", async url => {
		await send(url)
		expect(mockTouched).toContain("insert")
	})
})
