import { EventEmitter } from "node:events"
import { lastValueFrom, of, throwError } from "rxjs"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { CollectionRealtimeInterceptor } from "./collection-realtime.interceptor"

jest.mock("@/common/realtime/realtime.service", () => ({ RealtimeService: class {} }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@repo/contracts", () => ({ APP_ROLES: ["super_administrator"] }))

function fixture(input: Record<string, unknown> = {}) {
	const realtime = { emitCollectionUpdated: jest.fn(), emitNotificationCreated: jest.fn() }
	const interceptor = new CollectionRealtimeInterceptor(realtime as any)
	const request = {
		method: "POST",
		originalUrl: "/api/v1/sales-invoices/4/post",
		currentActor: { id: "actor-a", companyId: "company-a" },
		...input,
	}
	const response = Object.assign(new EventEmitter(), { statusCode: 200 })
	const context = {
		getType: () => "http",
		switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
	} as any
	return { interceptor, request, response, context, realtime }
}

async function finish(response: ReturnType<typeof fixture>["response"], status = 200) {
	response.statusCode = status
	response.emit("finish")
	await new Promise(resolve => setImmediate(resolve))
}

describe("completed workspace mutation invalidation", () => {
	afterEach(() => jest.clearAllMocks())

	it.each(["POST", "PUT", "PATCH", "DELETE"])(
		"publishes a %s mutation after the HTTP response finishes",
		async method => {
			const { interceptor, context, response, realtime } = fixture({ method })
			// @Implement returns a procedure; its HTTP adapter runs and sends later.
			const procedure = { handler: () => {} }
			await lastValueFrom(interceptor.intercept(context, { handle: () => of(procedure) }))
			expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
			await finish(response, 201)
			expect(realtime.emitCollectionUpdated).toHaveBeenCalledTimes(1)
			expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith({
				moduleKey: "sales-invoices",
				collectionKey: "*",
				companyId: "company-a",
				actorId: "actor-a",
				updatedAt: expect.any(String),
			})
			expect(response.listenerCount("finish")).toBe(0)
			expect(response.listenerCount("close")).toBe(0)
		}
	)

	it("covers handlers that send raw responses and return no data", async () => {
		const { interceptor, context, response, realtime } = fixture({
			originalUrl: "/api/v2/workspace-data/customers",
		})
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(undefined) }))
		await finish(response, 204)
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith(
			expect.objectContaining({ moduleKey: "workspace-data", companyId: "company-a" })
		)
	})

	it.each([302, 303, 307, 400, 401, 403, 409, 500])(
		"does not publish failed or redirected HTTP status %s",
		async status => {
			const { interceptor, context, response, realtime } = fixture()
			await lastValueFrom(interceptor.intercept(context, { handle: () => of({ error: true }) }))
			await finish(response, status)
			expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
		}
	)

	it("does not publish a thrown procedure error or an aborted response", async () => {
		const { interceptor, context, response, realtime } = fixture()
		await expect(
			lastValueFrom(
				interceptor.intercept(context, { handle: () => throwError(() => new Error("failed")) })
			)
		).rejects.toThrow("failed")
		await finish(response, 500)
		expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
		const aborted = fixture()
		await lastValueFrom(aborted.interceptor.intercept(aborted.context, { handle: () => of(null) }))
		aborted.response.emit("close")
		await finish(aborted.response)
		expect(aborted.realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	it.each(["GET", "HEAD", "OPTIONS"])("ignores %s reads", async method => {
		const { interceptor, context, response, realtime } = fixture({ method })
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
		await finish(response)
		expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	it.each(["auth/sign-in/email", "ocr/source-document", "upload/file"])(
		"ignores transient or authentication endpoint %s",
		async path => {
			const { interceptor, context, response, realtime } = fixture({
				originalUrl: `/api/v1/${path}`,
			})
			await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
			await finish(response)
			expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
		}
	)

	it.each(["accounting/invoice-pdf", "e-journal/preview"])(
		"does not announce a read-only POST preview for %s",
		async path => {
			const { interceptor, context, response, realtime } = fixture({
				originalUrl: `/api/v1/${path}?format=pdf`,
			})
			await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
			await finish(response)
			expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
		}
	)

	it("continues publishing an e-journal export that saves its manifest and audit record", async () => {
		const { interceptor, context, response, realtime } = fixture({
			originalUrl: "/api/v1/e-journal/export",
		})
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
		await finish(response)
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith(
			expect.objectContaining({ moduleKey: "e-journal" })
		)
	})

	it.each([
		{ formType: "2550Q", reportRunId: 4 },
		{ formType: "2551Q", reportRunId: 5 },
		{ formType: "0605", reportRunId: 6 },
		{ formType: "1701" },
	])("does not broadcast read-only BIR form prefill %j", async body => {
		const { interceptor, context, response, realtime } = fixture({
			originalUrl: "/api/v1/bir-forms/prefill",
			body,
		})
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
		await finish(response)
		expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	it.each(["2550Q", "2551Q"])(
		"broadcasts %s preparation that persists a new source report",
		async formType => {
			const { interceptor, context, response, realtime } = fixture({
				originalUrl: "/api/v1/bir-forms/prefill",
				body: { formType },
			})
			await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
			await finish(response)
			expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith(
				expect.objectContaining({ moduleKey: "bir-forms", companyId: "company-a" })
			)
		}
	)

	it("never derives ownership from submitted or returned record data", async () => {
		const { interceptor, context, response, realtime } = fixture({
			body: { companyId: "foreign-company", actorId: "victim", payload: [{ secret: true }] },
		})
		await lastValueFrom(
			interceptor.intercept(context, { handle: () => of({ companyId: "foreign-company" }) })
		)
		await finish(response)
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith({
			moduleKey: "sales-invoices",
			collectionKey: "*",
			companyId: "company-a",
			actorId: "actor-a",
			updatedAt: expect.any(String),
		})
	})

	it("does not broadcast when authenticated company ownership is unavailable", async () => {
		const { interceptor, context, response, realtime } = fixture({
			currentActor: undefined,
			body: { companyId: "foreign-company", user: { id: "victim", companyId: "foreign-company" } },
		})
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
		await finish(response)
		expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	it("resolves a validated integration actor instead of a different browser session", async () => {
		jest.mocked(requireCompanyActor).mockResolvedValue({
			id: "integration-actor",
			companyId: "integration-company",
		} as any)
		const { interceptor, context, response, realtime } = fixture({
			qlegalActorId: "integration-actor",
			body: { companyId: "foreign-company" },
		})
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
		await finish(response)
		expect(requireCompanyActor).toHaveBeenCalledWith("integration-actor")
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith(
			expect.objectContaining({ companyId: "integration-company", actorId: "integration-actor" })
		)
	})

	it("preserves legacy collection targets and server-scoped notifications", async () => {
		const { interceptor, context, response, realtime } = fixture({
			method: "PUT",
			originalUrl: "/api/v1/gam/state/system-notifications/items",
			body: {
				payload: [{ id: "n1", title: "Title", message: "Message", context: { companyId: "evil" } }],
			},
		})
		await lastValueFrom(interceptor.intercept(context, { handle: () => of(null) }))
		await finish(response)
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith(
			expect.objectContaining({ moduleKey: "system-notifications", collectionKey: "items" })
		)
		expect(realtime.emitNotificationCreated).toHaveBeenCalledWith(
			expect.objectContaining({ context: { companyId: "company-a" } })
		)
	})
})
