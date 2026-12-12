import * as nest from "@nestjs/common"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import { RequireAnyPage, REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

// Exercise the controller's real handlers with isolated transport decorators.
function fixture() {
	const methods = [
		"listCreditMemos",
		"requestCreditMemo",
		"approveCreditMemo",
		"rejectCreditMemo",
		"postCreditMemo",
		"creditMemoPdf",
		"creditMemoJson",
		"listRefunds",
		"requestRefund",
		"approveRefund",
		"rejectRefund",
		"postRefund",
	] as const
	const service = Object.fromEntries(
		methods.map(method => [method, jest.fn(async () => ({ id: 1 }))])
	)
	const module = { exports: {} as Record<string, any> }
	const samplePdf = Buffer.from("%PDF-sample")
	const renderCreditMemoTemplatePreview = jest.fn(async () => samplePdf)
	const noDecorator = () => () => undefined
	class TransportError extends Error {
		constructor(
			readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	}
	const source = readFileSync(resolve(__dirname, "invoice-credits.controller.ts"), "utf8")
	runInNewContext(
		ts.transpileModule(source, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			console,
			require(name: string) {
				if (name === "@nestjs/common") return nest
				if (name === "../adjustment-documents/credit-memo-template-preview")
					return { renderCreditMemoTemplatePreview }
				if (name === "@orpc/nest") return { Implement: noDecorator }
				if (name === "@orpc/server")
					return {
						implement: () => ({ handler: (handler: unknown) => handler }),
						ORPCError: TransportError,
					}
				if (name === "@thallesp/nestjs-better-auth") return { Session: noDecorator }
				if (name === "@/common/security/require-any-page") return { RequireAnyPage }
				if (name === "@/config/api-versions.config")
					return {
						v1: { invoiceCredits: Object.fromEntries(methods.map(method => [method, {}])) },
					}
				return {}
			},
		}
	)
	const controller = new module.exports.InvoiceCreditsController(service, service, service)
	return { controller, service, renderCreditMemoTemplatePreview }
}

describe("invoice credit transport", () => {
	it.each([
		["requestCreditMemo", "request", "requestedById"],
		["approveCreditMemo", "approve", "approvedById"],
		["rejectCreditMemo", "reject", "rejectedById"],
		["postCreditMemo", "post", "postedById"],
		["requestRefund", "request", "requestedById"],
		["approveRefund", "approve", "approvedById"],
		["rejectRefund", "reject", "rejectedById"],
		["postRefund", "post", "postedById"],
	])("binds %s to the verified actor", async (method, target, field) => {
		const { controller, service } = fixture()
		service[target!] = jest.fn(async () => ({ id: 1 }))
		const handler = await controller[method!]({ user: { id: "session-actor" } })
		await handler({ input: { id: 1, [field!]: "foreign-actor" } })
		expect(service[target!]!).toHaveBeenCalledWith(
			{ id: 1, [field!]: "session-actor" },
			"session-actor"
		)
	})
	it("uses only invoice page access", () => {
		const { controller } = fixture()
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, controller.constructor)).toEqual({
			routes: ["/accounting/sales-invoice"],
		})
	})
	it("requires a session and renders the sample without touching issued records", async () => {
		const { controller, service, renderCreditMemoTemplatePreview } = fixture()
		await expect(controller.creditMemoTemplatePreview(undefined)).rejects.toBeInstanceOf(
			nest.UnauthorizedException
		)
		expect(renderCreditMemoTemplatePreview).not.toHaveBeenCalled()
		const response = await controller.creditMemoTemplatePreview({ user: { id: "actor" } })
		expect(response.getHeaders()).toMatchObject({
			type: "application/pdf",
			disposition: 'inline; filename="credit-memo-template.pdf"',
		})
		expect(renderCreditMemoTemplatePreview).toHaveBeenCalledTimes(1)
		expect(service.creditMemoPdf).not.toHaveBeenCalled()
	})
	it("serves posted credit memo JSON as an authenticated attachment", async () => {
		const { controller, service } = fixture()
		await expect(controller.creditMemoJson(7, undefined)).rejects.toBeInstanceOf(
			nest.UnauthorizedException
		)
		await expect(controller.creditMemoJson(0, { user: { id: "actor" } })).rejects.toBeInstanceOf(
			nest.BadRequestException
		)
		expect(service.creditMemoJson).not.toHaveBeenCalled()
		service.creditMemoJson!.mockImplementationOnce(async () => ({
			id: 7,
			bytes: Buffer.from("{}"),
			fileName: "credit-memo-CM-1.json",
		}))
		const response = await controller.creditMemoJson(7, { user: { id: "actor" } })
		expect(service.creditMemoJson).toHaveBeenCalledWith(7, "actor")
		expect(response.getHeaders()).toMatchObject({
			type: "application/json; charset=utf-8",
			disposition: 'attachment; filename="credit-memo-CM-1.json"',
		})
	})
	it("preserves actionable conflict status", async () => {
		const { controller, service } = fixture()
		service.list = jest
			.fn()
			.mockRejectedValue(
				new nest.ConflictException("This request ID belongs to different details.")
			)
		const handler = await controller.listCreditMemos({ user: { id: "actor" } })
		await expect(handler({ input: { salesInvoiceId: 1 } })).rejects.toMatchObject({
			code: "CONFLICT",
			message: "This request ID belongs to different details.",
		})
	})
})
