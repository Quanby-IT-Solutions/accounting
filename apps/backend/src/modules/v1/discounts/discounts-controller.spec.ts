import "reflect-metadata"

import { ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common"

import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { DiscountsController } from "./discounts.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (handler: unknown) => handler }),
	ORPCError: class extends Error {
		constructor(
			readonly code: string,
			input: { message: string }
		) {
			super(input.message)
		}
	},
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		discounts: Object.fromEntries(
			["list", "get", "create", "update", "approve", "reject", "reverse"].map(method => [
				method,
				{},
			])
		),
	},
}))
jest.mock("./discounts.service", () => ({ DiscountsService: class {} }))

const methods = ["list", "get", "create", "update", "approve", "reject", "reverse"] as const
function fixture() {
	const service = Object.fromEntries(
		methods.map(method => [method, jest.fn(async (..._args: any[]) => ({ ok: true }))])
	)
	return {
		controller: new DiscountsController(service as any),
		service,
		session: { user: { id: "authenticated-actor" } } as any,
	}
}

describe("Discounts authenticated HTTP boundary", () => {
	it.each(methods)(
		"passes the authenticated actor to %s instead of trusting payload authors",
		async method => {
			const { controller, service, session } = fixture()
			const handler: any = await controller[method](session)
			const input = {
				id: 1,
				requestedById: "foreign-user",
				approvedById: "foreign-user",
				rejectedById: "foreign-user",
				reversedById: "foreign-user",
			}
			await handler({ input })
			expect(service[method]).toHaveBeenCalledWith(
				method === "get" ? 1 : expect.any(Object),
				"authenticated-actor"
			)
			const author = (
				{
					create: "requestedById",
					approve: "approvedById",
					reject: "rejectedById",
					reverse: "reversedById",
				} as Partial<Record<(typeof methods)[number], string>>
			)[method]
			if (author)
				expect(service[method]!.mock.calls[0]![0]).toMatchObject({
					[author]: "authenticated-actor",
				})
		}
	)

	it.each(methods)("requires the Discounts page for %s", method => {
		expect(
			Reflect.getMetadata(REQUIRED_PAGE_ACCESS, DiscountsController.prototype[method])
		).toEqual({ routes: ["/accounting/discounts"] })
	})

	it.each([
		[new UnauthorizedException("Unavailable account"), "UNAUTHORIZED"],
		[new ForbiddenException("Page denied"), "FORBIDDEN"],
		[new NotFoundException("Record unavailable"), "NOT_FOUND"],
	] as const)("preserves HTTP authorization errors for the API client", async (error, code) => {
		const { controller, service, session } = fixture()
		service.get!.mockRejectedValueOnce(error)
		const handler: any = await controller.get(session)
		await expect(handler({ input: { id: 2 } })).rejects.toMatchObject({
			code,
			message: error.message,
		})
	})
})
