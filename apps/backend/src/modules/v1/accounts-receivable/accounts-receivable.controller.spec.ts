import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { AccountsReceivableController } from "./accounts-receivable.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => {} }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: (handler: unknown) => handler }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))
jest.mock("@/config/api-versions.config", () => ({
	v1: { arInvoices: { list: {}, get: {}, agingSummary: {} } },
}))
jest.mock("@/common/security/orpc-http-error", () => ({
	withHttpErrors: (action: () => unknown) => action(),
}))
jest.mock("./accounts-receivable.service", () => ({ AccountsReceivableService: class {} }))

describe("read-only canonical AR controller", () => {
	const input = {
		salesInvoiceId: 42,
		search: "TXN-42",
		companyId: "forged-company",
		actorId: "forged-actor",
	}
	const session = { user: { id: "session-actor", companyId: "session-company" } } as any
	it.each(["list", "get", "agingSummary"] as const)(
		"%s uses only the session actor and delegates canonical identity",
		async method => {
			const service = {
				list: jest.fn().mockResolvedValue([]),
				get: jest.fn().mockResolvedValue({ id: 42 }),
				getAgingReport: jest.fn().mockResolvedValue([]),
			}
			const controller = new AccountsReceivableController(service as never)
			const handler = (await controller[method](session)) as any
			await handler({ input })
			if (method === "get") expect(service.get).toHaveBeenCalledWith(42, "session-actor")
			else
				expect(method === "list" ? service.list : service.getAgingReport).toHaveBeenCalledWith(
					input,
					"session-actor"
				)
		}
	)
	it("requires AR page access and exposes no independent writer or credit-memo handlers", () => {
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, AccountsReceivableController)).toEqual({
			routes: ["/accounting/accounts-receivable"],
		})
		expect(Object.getOwnPropertyNames(AccountsReceivableController.prototype).sort()).toEqual([
			"agingSummary",
			"constructor",
			"get",
			"list",
			"orderOfPayment",
		])
	})
	it("renders the order for the selected invoice using the signed-in actor", async () => {
		const orderOfPaymentPdf = jest.fn().mockResolvedValue(Buffer.from("%PDF-fixture"))
		const controller = new AccountsReceivableController({ orderOfPaymentPdf } as never)
		const file = await controller.orderOfPayment(42, session)
		expect(orderOfPaymentPdf).toHaveBeenCalledWith(42, "session-actor")
		expect(file.getHeaders().type).toBe("application/pdf")
	})
})
