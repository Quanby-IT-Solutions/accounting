import * as nest from "@nestjs/common"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import { RequireAnyPage, REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

// Exercise the controller's real handlers with isolated transport decorators.
function fixture() {
	const methods = ["list", "get", "request", "update", "approve", "reject", "post"] as const
	const service = Object.fromEntries(
		methods.map(method => [method, jest.fn(async () => ({ id: 1 }))])
	)
	const module = { exports: {} as Record<string, any> }
	const noDecorator = () => () => undefined
	class TransportError extends Error {
		constructor(
			readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	}
	const source = readFileSync(resolve(__dirname, "refund-transactions.controller.ts"), "utf8")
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
						v1: { refundTransactions: Object.fromEntries(methods.map(method => [method, {}])) },
					}
				return {}
			},
		}
	)
	const controller = new module.exports.RefundTransactionsController(service)
	return { controller, service }
}

describe("refund transport authentication and page policy", () => {
	it.each([
		["request", "requestedById"],
		["approve", "approvedById"],
		["reject", "rejectedById"],
		["post", "postedById"],
	])("overrides the supplied %s actor with the verified session", async (method, actorField) => {
		const { controller, service } = fixture()
		const handler = await controller[method!]({ user: { id: "session-actor" } })
		await handler({ input: { id: 1, [actorField!]: "foreign-actor" } })
		expect(service[method!]!).toHaveBeenCalledWith(
			{ id: 1, [actorField!]: "session-actor" },
			"session-actor"
		)
	})
	it.each(["list", "get", "update"])("requires the session actor for %s", async method => {
		const { controller, service } = fixture()
		const handler = await controller[method]({ user: { id: "session-actor" } })
		await handler({ input: { id: 1 } })
		expect(service[method]).toHaveBeenCalledWith(method === "get" ? 1 : { id: 1 }, "session-actor")
	})
	it("declares the refund page policy on every write and preserves unauthorized responses", async () => {
		const { controller, service } = fixture()
		for (const method of ["request", "update", "approve", "reject", "post"])
			expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, controller[method])).toEqual({
				routes: ["/accounting/refund-transactions"],
			})
		service.list!.mockRejectedValueOnce(new nest.UnauthorizedException("Account unavailable"))
		const handler = await controller.list({ user: { id: "session-actor" } })
		await expect(handler({ input: {} })).rejects.toMatchObject({ code: "UNAUTHORIZED" })
	})
})
