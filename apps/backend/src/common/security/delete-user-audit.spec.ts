import "reflect-metadata"

import { UsersController } from "../../modules/v1/users/users.controller"
import { AUDIT_PAGE_DENIAL } from "./audit-page-denial"
import { REQUIRED_PAGE_ACCESS } from "./require-any-page"

jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => {},
	Session: () => () => {},
}))
jest.mock("@orpc/nest", () => ({ Implement: () => () => {} }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@repo/contracts", () => ({ defaultAppRole: jest.fn(), toAppRole: jest.fn() }))
jest.mock("../../config/api-versions.config", () => ({ v1: { users: {} } }))
jest.mock("../../modules/v1/users/users.service", () => ({ UsersService: class {} }))

// L1 (SET-9): a refused user deletion is audited like a refused create or update.
describe("users.delete page-denial audit", () => {
	it.each(["createUser", "updateUser", "deleteUser"] as const)(
		"%s is user administration and audits a refusal",
		method => {
			const handler = UsersController.prototype[method]
			expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler)).toEqual({
				module: "setup",
				entityName: "Staff account",
			})
			expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
				userAdministration: true,
			})
		}
	)
})
