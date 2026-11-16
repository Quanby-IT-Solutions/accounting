import { BadRequestException, ForbiddenException, UnauthorizedException } from "@nestjs/common"
import type { UserSession } from "@thallesp/nestjs-better-auth"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { AccountingOverrideDeleteController } from "./accounting-override-delete.controller"

jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	isCompanyAdministrator: (actor: { companyId?: string; isAdmin?: boolean }) =>
		Boolean(actor.companyId && actor.isAdmin),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))
jest.mock("./accounting-override-delete.service", () => ({
	AccountingOverrideDeleteService: class {},
}))

const session = { user: { id: "admin-a" }, session: { id: "session-a" } } as UserSession
const actor = {
	id: "admin-a",
	companyId: "client-a",
	role: "super_administrator",
	isAdmin: true,
	workspaceRole: "administrator",
}
const target = { kind: "sales-invoice", id: 25 }
const input = {
	...target,
	token: "a".repeat(64),
	confirmation: "000025",
	reason: "Client entered a duplicate invoice.",
}
function fixture() {
	const service = {
		preview: jest.fn().mockResolvedValue({}),
		execute: jest.fn().mockResolvedValue({}),
	}
	const controller = new AccountingOverrideDeleteController(service as never)
	return { service, controller }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
})

it("binds both actions to the verified actor and live session, never a caller company", async () => {
	const f = fixture()
	await f.controller.preview(session, target)
	await f.controller.execute(session, input)
	expect(f.service.preview).toHaveBeenCalledWith(target, { ...actor, sessionId: "session-a" })
	expect(f.service.execute).toHaveBeenCalledWith(input, { ...actor, sessionId: "session-a" })
})

it.each(["preview", "execute"] as const)("requires authentication for %s", async method => {
	const f = fixture()
	await expect(f.controller[method](null as never, input)).rejects.toBeInstanceOf(
		UnauthorizedException
	)
	expect(f.service.preview).not.toHaveBeenCalled()
	expect(f.service.execute).not.toHaveBeenCalled()
})

it.each([
	{ isAdmin: false, role: "accountant" },
	{ isAdmin: false, role: "super_administrator" },
	{ isAdmin: true, workspaceRole: "viewer" },
])(
	"hides access and denies execution without effective company administration: %j",
	async changed => {
		const f = fixture()
		jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, ...changed } as never)
		await expect(f.controller.access(session)).resolves.toEqual({
			allowed: false,
			companyId: "client-a",
		})
		await expect(f.controller.preview(session, target)).rejects.toBeInstanceOf(ForbiddenException)
		await expect(f.controller.execute(session, input)).rejects.toBeInstanceOf(ForbiddenException)
		expect(f.service.execute).not.toHaveBeenCalled()
	}
)

it.each([
	{ ...target, companyId: "foreign-company" },
	{ ...target, id: 0 },
	{ ...target, id: 1.25 },
	{ ...target, id: "25" },
	{ ...target, kind: "all" },
])("rejects malformed or broadened preview targets: %j", async body => {
	const f = fixture()
	await expect(f.controller.preview(session, body)).rejects.toBeInstanceOf(BadRequestException)
	expect(f.service.preview).not.toHaveBeenCalled()
})

it.each([
	{ ...input, reason: "short" },
	{ ...input, confirmation: " " },
	{ ...input, token: "forged" },
	{ ...input, companyId: "foreign-company" },
])("requires a reason, typed confirmation and exact preview revision: %j", async body => {
	const f = fixture()
	await expect(f.controller.execute(session, body)).rejects.toBeInstanceOf(BadRequestException)
	expect(f.service.execute).not.toHaveBeenCalled()
})
