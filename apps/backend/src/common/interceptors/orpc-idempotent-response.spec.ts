import { defer, lastValueFrom, of } from "rxjs"

import { IdempotencyInterceptor } from "./idempotency.interceptor"
import {
	captureIdempotentResponse,
	expectIdempotentResponse,
	IDEMPOTENT_RESPONSE,
	takeIdempotentResponse,
} from "./orpc-idempotent-response"

/**
 * INV-6 (AC2, AC3): the global IdempotencyInterceptor on an oRPC route
 * (`salesInvoices.create`, `salesInvoices.post`). An oRPC route sends its own
 * answer, so the handler's observable emits `undefined`; the send-response hook
 * keeps the answer on the request for the receipt.
 */
const mockState: {
	row: { requestHash?: string; body?: unknown } | null
	deleted: number
} = { row: null, deleted: 0 }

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
				if (mockState.row) throw new Error("duplicate")
				mockState.row = value.payload
			},
		}),
		update: () => ({
			set: (value: { payload: { requestHash?: string; body?: unknown } }) => ({
				where: async () => {
					// Stored as JSON: an undefined body is dropped, as in Postgres.
					mockState.row = JSON.parse(JSON.stringify(value.payload))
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
	gamPageCollections: { moduleKey: "moduleKey", collectionKey: "collectionKey", payload: "payload" },
}))

const key = "22222222-2222-4222-8222-222222222222"
const posted = { id: 41, invoiceNo: "SI-B001-000000000041", status: "posted", totalAmountDue: "120.00" }

function request(body: unknown = { companyId: "north", lineItems: [] }, header: string | null = key) {
	return {
		method: "POST",
		originalUrl: "/api/v1/sales-invoice-official-receipt/invoices",
		body,
		headers: header ? { "idempotency-key": header } : {},
		user: { id: "user-1", companyId: "north" },
	} as Record<string | symbol, unknown>
}

function context(req: object) {
	return { getType: () => "http" as const, switchToHttp: () => ({ getRequest: () => req }) }
}

/** An oRPC route: it sends [status, body] itself and emits undefined. */
function orpcRoute(req: object, status: number, body: unknown) {
	return jest.fn(() =>
		defer(async () => {
			await captureIdempotentResponse({
				request: req,
				response: {},
				standardResponse: { status, headers: {}, body },
				next: async () => undefined,
			} as never)
			return undefined
		})
	)
}

async function flush() {
	await new Promise(resolve => setImmediate(resolve))
}

describe("idempotency receipts on oRPC routes (INV-6)", () => {
	const interceptor = new IdempotencyInterceptor()

	beforeEach(() => {
		mockState.row = null
		mockState.deleted = 0
	})

	it("stores the oRPC answer and replays it without running the route again", async () => {
		const first = request()
		const handle = orpcRoute(first, 200, posted)
		const sent = await lastValueFrom(interceptor.intercept(context(first) as never, { handle }))
		await flush()
		expect(sent).toBeUndefined()
		expect(mockState.row?.body).toEqual(posted)
		expect(first[IDEMPOTENT_RESPONSE]).toBeUndefined()

		const again = request()
		const replayRoute = orpcRoute(again, 200, { ...posted, id: 42 })
		const replay = await lastValueFrom(
			interceptor.intercept(context(again) as never, { handle: replayRoute })
		)
		// One invoice per key: the stored answer comes back, the route is not run.
		expect(replay).toEqual(posted)
		expect(replayRoute).not.toHaveBeenCalled()
	})

	it("answers 409 for the same key with a changed body", async () => {
		const first = request()
		await lastValueFrom(
			interceptor.intercept(context(first) as never, { handle: orpcRoute(first, 200, posted) })
		)
		await flush()
		const changed = request({ companyId: "north", lineItems: [{ quantity: "2" }] })
		const route = orpcRoute(changed, 200, posted)
		await expect(
			lastValueFrom(interceptor.intercept(context(changed) as never, { handle: route }))
		).rejects.toThrow(/different details/)
		expect(route).not.toHaveBeenCalled()
	})

	it("frees the key when the oRPC route refused the write", async () => {
		const first = request()
		await lastValueFrom(
			interceptor.intercept(context(first) as never, {
				handle: orpcRoute(first, 400, { message: "Line 1: Quantity must be greater than zero." }),
			})
		)
		await flush()
		expect(mockState.deleted).toBe(1)
		expect(mockState.row).toBeNull()
		// The same intent can be sent again and now runs.
		const retry = request()
		const route = orpcRoute(retry, 200, posted)
		await lastValueFrom(interceptor.intercept(context(retry) as never, { handle: route }))
		expect(route).toHaveBeenCalledTimes(1)
	})

	it("leaves requests without the header exactly as before", async () => {
		const plain = request(undefined, null)
		const route = orpcRoute(plain, 200, posted)
		await lastValueFrom(interceptor.intercept(context(plain) as never, { handle: route }))
		expect(route).toHaveBeenCalledTimes(1)
		expect(mockState.row).toBeNull()
		expect(IDEMPOTENT_RESPONSE in plain).toBe(false)
	})

	it("keeps a REST handler's returned value as before", async () => {
		const rest = request()
		const handle = jest.fn(() => of({ id: "9" }))
		await lastValueFrom(interceptor.intercept(context(rest) as never, { handle }))
		await flush()
		expect(mockState.row?.body).toEqual({ id: "9" })
	})

	it("the send-response hook copies nothing onto an unmarked request", async () => {
		const unmarked = {}
		const next = jest.fn(async () => "sent")
		await expect(
			captureIdempotentResponse({
				request: unmarked,
				response: {},
				standardResponse: { status: 200, headers: {}, body: posted },
				next,
			} as never)
		).resolves.toBe("sent")
		expect(next).toHaveBeenCalledTimes(1)
		expect(IDEMPOTENT_RESPONSE in unmarked).toBe(false)
		const marked = {}
		expectIdempotentResponse(marked)
		expect(takeIdempotentResponse(marked)).toBeUndefined()
		expect(IDEMPOTENT_RESPONSE in marked).toBe(false)
	})
})
