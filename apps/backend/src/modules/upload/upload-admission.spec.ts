import { EventEmitter } from "node:events"

import { requireCompanyActor, requireHomeActor } from "@/common/security/actor-policy"

import { UploadAdmissionGuard } from "./upload-admission.guard"

jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	requireHomeActor: jest.fn(),
}))

function context(companyId: string, length = "100") {
	const response = Object.assign(new EventEmitter(), {
		statusCode: 200,
		headersSent: false,
		end: jest.fn(),
	})
	const request = {
		session: { user: { id: companyId } },
		headers: { "content-length": length },
		destroy: jest.fn(),
	}
	return {
		response,
		request,
		context: {
			switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
		} as any,
	}
}

describe("multipart admission before buffering", () => {
	it("budgets personal signature uploads against the home company rather than the selected client", async () => {
		jest.mocked(requireHomeActor).mockResolvedValue({ id: "staff", companyId: "firm" } as never)
		const guard = new UploadAdmissionGuard()
		const fixture = context("client")
		Object.assign(fixture.request, { query: { folder: "signatures" } })
		await expect(guard.canActivate(fixture.context)).resolves.toBe(true)
		expect((guard as any).activeByCompany.get("firm")).toBe(1)
		expect((guard as any).activeByCompany.has("client")).toBe(false)
		fixture.response.emit("finish")
	})
	beforeEach(() =>
		jest
			.mocked(requireCompanyActor)
			.mockImplementation(async id => ({ id, companyId: id }) as never)
	)
	it("rejects the third concurrent company upload and releases each slot only once", async () => {
		const guard = new UploadAdmissionGuard()
		const first = context("a"),
			second = context("a"),
			third = context("a")
		await expect(guard.canActivate(first.context)).resolves.toBe(true)
		await expect(guard.canActivate(second.context)).resolves.toBe(true)
		await expect(guard.canActivate(third.context)).rejects.toMatchObject({ status: 429 })
		first.response.emit("finish")
		first.response.emit("close")
		await expect(guard.canActivate(third.context)).resolves.toBe(true)
		second.response.emit("close")
		third.response.emit("close")
		expect((guard as any).active).toBe(0)
	})
	it("bounds global buffers even when requests come from different companies", async () => {
		const guard = new UploadAdmissionGuard()
		const accepted = ["a", "b", "c", "d"].map(id => context(id))
		for (const item of accepted) await guard.canActivate(item.context)
		await expect(guard.canActivate(context("e").context)).rejects.toMatchObject({ status: 429 })
		accepted.forEach(item => item.response.emit("close"))
	})
	it("rejects oversized request declarations before any upload buffer is allocated", async () => {
		const guard = new UploadAdmissionGuard()
		await expect(guard.canActivate(context("a", "1000000000").context)).rejects.toMatchObject({
			status: 413,
		})
		expect((guard as any).active).toBe(0)
	})
	it("aborts a slow multipart request before releasing its slot, even if end emits finish", async () => {
		jest.useFakeTimers()
		try {
			const guard = new UploadAdmissionGuard()
			const pending = context("a")
			const order: string[] = []
			pending.response.end.mockImplementation(() => {
				pending.response.emit("finish")
				expect((guard as any).active).toBe(1)
				order.push("response")
			})
			pending.request.destroy.mockImplementation(() => {
				expect((guard as any).active).toBe(1)
				order.push("abort")
			})
			await guard.canActivate(pending.context)
			jest.advanceTimersByTime(30_000)
			expect(pending.response.statusCode).toBe(408)
			expect(pending.request.destroy).toHaveBeenCalledTimes(1)
			expect(order).toEqual(["response", "abort"])
			expect((guard as any).active).toBe(0)
		} finally {
			jest.useRealTimers()
		}
	})
})
