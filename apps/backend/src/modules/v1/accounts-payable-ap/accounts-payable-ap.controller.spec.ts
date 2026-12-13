import {
	BadRequestException,
	ConflictException,
	Logger,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"

import { AccountsPayableApController } from "./accounts-payable-ap.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (handler: unknown) => handler }),
	ORPCError: class extends Error {
		readonly code: string
		readonly status: number
		constructor(code: string, options: { message: string; status: number }) {
			super(options.message)
			this.code = code
			this.status = options.status
		}
	},
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({ v1: { accountsPayable: {} } }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("./accounts-payable-ap.service", () => ({ AccountsPayableService: class {} }))

const methods = [
	"listPurchaseOrders",
	"getPurchaseOrder",
	"createPurchaseOrder",
	"approvePurchaseOrder",
	"listPostingAccounts",
	"listInvoices",
	"listExpenses",
	"getInvoice",
	"createInvoice",
	"approveInvoice",
	"disputeInvoice",
	"postInvoice",
	"cancelInvoice",
	"listVouchers",
	"createVoucher",
	"payVoucher",
	"reverseVoucher",
] as const
type Method = (typeof methods)[number]

const session = { user: { id: "session-actor" } } as never
const input = {
	id: 42,
	supplierId: 3,
	invoiceNo: "SUP-42",
	createdById: "forged-actor",
	actorById: "forged-actor",
}

function fixture() {
	const service = Object.fromEntries(methods.map(method => [method, jest.fn()])) as Record<
		Method,
		jest.Mock
	>
	const controller = new AccountsPayableApController(service as never)
	async function invoke(method: Method) {
		const handler = (await controller[method](session)) as unknown as (args: {
			input: typeof input
		}) => Promise<unknown>
		return handler({ input })
	}
	return { service, invoke }
}

describe("Accounts Payable API errors", () => {
	beforeEach(() => jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined))
	afterEach(() => jest.restoreAllMocks())
	// Keep the real withHttpErrors helper so the controller's business rejections
	// reach oRPC as deliberate HTTP errors instead of generic internal errors.
	it.each(methods)("preserves a missing-record error from %s", async method => {
		const { service, invoke } = fixture()
		service[method].mockRejectedValue(new NotFoundException("Supplier #3 not found."))

		await expect(invoke(method)).rejects.toMatchObject({
			code: "NOT_FOUND",
			status: 404,
			message: "Supplier #3 not found.",
		})
	})

	it("runs the expense report for the authenticated actor", async () => {
		const { service, invoke } = fixture()
		const rows = [{ id: 101, invoiceNo: "SUP-42", debitAmount: "100.00" }]
		service.listExpenses.mockResolvedValue(rows)
		await expect(invoke("listExpenses")).resolves.toBe(rows)
		expect(service.listExpenses).toHaveBeenCalledWith(input, "session-actor")
	})

	describe.each(["createPurchaseOrder", "createInvoice"] as const)("%s", method => {
		it.each([
			{
				error: new BadRequestException("Each line requires a positive quantity."),
				code: "BAD_REQUEST",
				status: 400,
			},
			{
				error: new ConflictException("This purchase document already exists."),
				code: "CONFLICT",
				status: 409,
			},
			{
				error: new ServiceUnavailableException(
					"The uploaded supplier invoice could not be verified. Keep the form open and retry."
				),
				code: "SERVICE_UNAVAILABLE",
				status: 503,
			},
		])("returns $code with the actionable service message", async ({ error, code, status }) => {
			const { service, invoke } = fixture()
			service[method].mockRejectedValue(error)

			await expect(invoke(method)).rejects.toMatchObject({
				code,
				status,
				message: error.message,
			})
		})

		it("returns the created document using the authenticated actor", async () => {
			const { service, invoke } = fixture()
			const created = { id: 42, supplierId: 3 }
			service[method].mockResolvedValue(created)

			await expect(invoke(method)).resolves.toBe(created)
			expect(service[method]).toHaveBeenCalledWith(
				method === "createPurchaseOrder" ? { ...input, createdById: "session-actor" } : input,
				"session-actor"
			)
		})

		it("returns a safe explanation for unexpected failures", async () => {
			const { service, invoke } = fixture()
			const error = new Error("Unexpected database failure")
			service[method].mockRejectedValue(error)

			await expect(invoke(method)).rejects.toMatchObject({
				code: "INTERNAL_SERVER_ERROR",
				status: 500,
				message: expect.stringContaining("Please retry or contact support."),
			})
		})
	})
})
