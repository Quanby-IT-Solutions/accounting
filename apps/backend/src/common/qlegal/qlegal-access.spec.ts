import { ExecutionContext } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { createHash } from "node:crypto"

import { QlegalAccess, QlegalAccessGuard } from "./qlegal-access"

jest.mock("@thallesp/nestjs-better-auth", () => ({
	OptionalAuth: () => require("@nestjs/common").SetMetadata("OPTIONAL", true),
}))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({ users: { id: "id" } }))

const key = `qlegal_${"a".repeat(48)}`
const digest = createHash("sha256").update(key).digest("hex")
function setup(
	headers: Record<string, unknown> = {},
	actor: unknown = { id: "user", companyId: "company", isSuspended: false, lockedAt: null },
	configOverrides = {},
	session?: unknown
) {
	const config = new ConfigService({
		QLEGAL_API_KEY_SHA256: digest,
		QLEGAL_USER_ID: "user",
		QLEGAL_COMPANY_ID: "company",
		...configOverrides,
	})
	const guard = new QlegalAccessGuard(config)
	const limit = jest.fn().mockResolvedValue(actor ? [actor] : [])
	const chain = { from: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(), limit }
	;(guard as any).db = { select: jest.fn(() => chain) }
	const request: any = { headers, session }
	const context = { switchToHttp: () => ({ getRequest: () => request }) } as ExecutionContext
	return { guard, request, context, limit }
}
describe("QLegal direct API authentication", () => {
	it("accepts a valid key without login and supplies the configured audit actor", async () => {
		const s = setup({ "x-qlegal-api-key": key })
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(s.request.qlegalActorId).toBe("user")
	})
	it.each([undefined, "", "wrong-key", [key, key], `${key}x`])(
		"rejects missing or malformed credentials: %s",
		async value => {
			const s = setup(value === undefined ? {} : { "x-qlegal-api-key": value })
			await expect(s.guard.canActivate(s.context)).rejects.toThrow()
			expect(s.limit).not.toHaveBeenCalled()
		}
	)
	it.each([
		null,
		{ id: "user", companyId: "other" },
		{ id: "user", companyId: "company", isSuspended: true },
		{ id: "user", companyId: "company", lockedAt: new Date() },
	])("rejects unavailable or reassigned accounts", async actor => {
		const s = setup({ "x-qlegal-api-key": key }, actor)
		await expect(s.guard.canActivate(s.context)).rejects.toThrow()
	})
	it.each([
		{ QLEGAL_API_KEY_SHA256: undefined },
		{ QLEGAL_API_KEY_SHA256: "bad" },
		{ QLEGAL_USER_ID: "" },
		{ QLEGAL_COMPANY_ID: "" },
	])("fails closed for incomplete configuration", async overrides => {
		const s = setup({ "x-qlegal-api-key": key }, undefined, overrides)
		await expect(s.guard.canActivate(s.context)).rejects.toThrow()
	})
	it("preserves browser session access", async () => {
		const s = setup({}, undefined, {}, { user: { id: "browser-user" } })
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(s.request.qlegalActorId).toBe("browser-user")
	})
	it("does not let a session mask an invalid supplied key", async () => {
		const s = setup(
			{ "x-qlegal-api-key": "invalid" },
			undefined,
			{},
			{ user: { id: "browser-user" } }
		)
		await expect(s.guard.canActivate(s.context)).rejects.toThrow()
	})
	it("pairs optional session authentication with the mandatory key/session guard", () => {
		class Endpoints {
			@QlegalAccess() enabled() {}
			untouched() {}
		}
		expect(Reflect.getMetadata("OPTIONAL", Endpoints.prototype.enabled)).toBe(true)
		expect(Reflect.getMetadata("__guards__", Endpoints.prototype.enabled)).toContain(
			QlegalAccessGuard
		)
		expect(Reflect.getMetadata("OPTIONAL", Endpoints.prototype.untouched)).toBeUndefined()
	})
})
