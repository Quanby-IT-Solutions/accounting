import { lastValueFrom, of, throwError } from "rxjs"

import { IdempotencyInterceptor } from "./idempotency.interceptor"

const mockState: {
	row: { requestHash?: string; body?: unknown } | null
	failInsert: boolean
	deleted: number
} = { row: null, failInsert: false, deleted: 0 }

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
				if (mockState.failInsert) throw new Error("duplicate")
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
		delete: () => ({
			where: async () => {
				mockState.deleted += 1
				mockState.row = null
			},
		}),
	}),
}))

jest.mock("@repo/db/schema", () => ({
	gamPageCollections: {
		moduleKey: "moduleKey",
		collectionKey: "collectionKey",
		payload: "payload",
	},
}))

const key = "11111111-1111-4111-8111-111111111111"

function context(body: unknown = { customerId: 1 }, header: string | null = key) {
	const request = {
		method: "POST",
		originalUrl: "/api/v1/sales-invoices",
		body,
		headers: header ? { "idempotency-key": header } : {},
		user: { id: "user-1", companyId: "company-1" },
	}
	return {
		getType: () => "http" as const,
		switchToHttp: () => ({ getRequest: () => request }),
	}
}

async function flush() {
	await new Promise(resolve => setImmediate(resolve))
}

describe("offline idempotency receipts", () => {
	const interceptor = new IdempotencyInterceptor()

	beforeEach(() => {
		mockState.row = null
		mockState.failInsert = false
		mockState.deleted = 0
	})

	it("stores the handler result and returns it when the same change is replayed", async () => {
		const handle = jest.fn(() => of({ id: "9", referenceNo: "SI-000009" }))
		const first = await lastValueFrom(interceptor.intercept(context() as never, { handle }))
		await flush()
		expect(first).toEqual({ id: "9", referenceNo: "SI-000009" })
		handle.mockClear()
		const second = await lastValueFrom(interceptor.intercept(context() as never, { handle }))
		expect(second).toEqual({ id: "9", referenceNo: "SI-000009" })
		expect(handle).not.toHaveBeenCalled()
	})

	it("rejects the same key when the request details differ", async () => {
		await lastValueFrom(
			interceptor.intercept(context() as never, { handle: () => of({ id: "9" }) })
		)
		await flush()
		await expect(
			lastValueFrom(
				interceptor.intercept(context({ customerId: 2 }) as never, {
					handle: () => of({ id: "10" }),
				})
			)
		).rejects.toThrow(/different details/)
	})

	it("releases the reservation when the handler fails so a retry can run", async () => {
		await expect(
			lastValueFrom(
				interceptor.intercept(context() as never, {
					handle: () => throwError(() => new Error("The invoice could not be posted.")),
				})
			)
		).rejects.toThrow(/could not be posted/)
		await flush()
		expect(mockState.deleted).toBe(1)
		expect(mockState.row).toBeNull()
	})

	it("leaves requests without an idempotency key unchanged", async () => {
		const handle = jest.fn(() => of({ id: "9" }))
		await lastValueFrom(
			interceptor.intercept(context({ customerId: 1 }, null) as never, { handle })
		)
		expect(handle).toHaveBeenCalledTimes(1)
		expect(mockState.row).toBeNull()
	})
})
