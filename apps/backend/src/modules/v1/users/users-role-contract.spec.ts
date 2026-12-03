import { APP_ROLES } from "@repo/contracts"
import {
	CreateUserSchema,
	UpdateUserSchema,
	UserSchema,
} from "@repo/contracts/src/modules/v1/users/users.schema"

import { CreateUserDto, UpdateUserDto } from "./dto"
import { UsersController } from "./users.controller"

// Source contract modules intentionally use emitted .js relative specifiers.
jest.mock(
	"../../../../../../packages/contracts/src/app-roles.js",
	() => jest.requireActual("@repo/contracts/src/app-roles"),
	{ virtual: true }
)
jest.mock(
	"../../../../../../packages/contracts/src/app-routes.js",
	() => jest.requireActual("@repo/contracts/src/app-routes"),
	{ virtual: true }
)
jest.mock(
	"../../../../../../packages/contracts/src/password-policy.js",
	() => jest.requireActual("@repo/contracts/src/password-policy"),
	{ virtual: true }
)
jest.mock("./users.service", () => ({ UsersService: class {} }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("@orpc/nest", () => ({ Implement: () => () => {} }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => {},
	Session: () => () => {},
}))
jest.mock("@/config/api-versions.config", () => ({ v1: { users: {} } }))

describe("role-only user contracts", () => {
	it("distinguishes omitted client assignments from an explicit empty replacement", () => {
		const input = {
			id: "accountant",
			name: "Accountant",
			email: "accountant@example.test",
			password: "Separate-role-token-762!",
		}
		for (const schema of [
			CreateUserDto.schema,
			CreateUserSchema,
			UpdateUserDto.schema,
			UpdateUserSchema,
		]) {
			expect(schema.parse(input)).not.toHaveProperty("clientWorkspaceIds")
			expect(schema.parse({ ...input, clientWorkspaceIds: [] }).clientWorkspaceIds).toEqual([])
			expect(
				schema.parse({ ...input, clientWorkspaceIds: ["client-a", "client-b"] }).clientWorkspaceIds
			).toEqual(["client-a", "client-b"])
			expect(
				schema.safeParse({ ...input, clientWorkspaceIds: ["client-a", "client-a"] }).success
			).toBe(false)
			expect(schema.safeParse({ ...input, clientWorkspaceIds: [""] }).success).toBe(false)
		}
	})
	it.each(APP_ROLES)("retains %s on create without accepting the retired userType field", role => {
		for (const schema of [CreateUserDto.schema, CreateUserSchema]) {
			const parsed = schema.parse({
				name: "Example User",
				email: "example@example.test",
				password: "Separate-role-token-762!",
				role,
				userType: "SuperAdmin",
			})
			expect(parsed.role).toBe(role)
			expect(parsed).not.toHaveProperty("userType")
			expect(schema.shape).not.toHaveProperty("userType")
		}
	})

	it.each(APP_ROLES)("retains %s on update without forwarding legacy userType input", role => {
		for (const schema of [UpdateUserDto.schema, UpdateUserSchema]) {
			const parsed = schema.parse({ id: "example-user", role, userType: "SuperAdmin" })
			expect(parsed.role).toBe(role)
			expect(parsed).not.toHaveProperty("userType")
			expect(schema.shape).not.toHaveProperty("userType")
		}
	})

	it.each(APP_ROLES)("returns the %s role and authority flags without userType", role => {
		const controller: any = new UsersController({} as never)
		const user = controller.toContractUser({
			id: "example-user",
			companyId: "example-company",
			name: "Example User",
			email: "example@example.test",
			role,
			isAdmin: role === "super_administrator",
			userType: "SuperAdmin", // A legacy row must not leak the retired field.
			allowedRoutes: ["/dashboard"],
			restrictedRedirectPath: "/dashboard",
			emailVerified: true,
			isSuspended: false,
			failedLoginCount: 0,
			mustChangePassword: false,
			createdAt: new Date("2026-11-05T00:00:00Z"),
			updatedAt: new Date("2026-11-05T00:00:00Z"),
		})
		expect(user).toMatchObject({ role, isAdmin: role === "super_administrator" })
		expect(user).not.toHaveProperty("userType")
		expect(UserSchema.parse(user)).toEqual(user)
		expect(UserSchema.shape).not.toHaveProperty("userType")
	})
})

it("transports nullable single-branch assignments and rejects malformed IDs", () => {
	for (const schema of [
		CreateUserDto.schema,
		CreateUserSchema,
		UpdateUserDto.schema,
		UpdateUserSchema,
	]) {
		const input = {
			id: "staff",
			name: "Staff",
			email: "staff@example.test",
			password: "Separate-role-token-762!",
		}
		expect(schema.parse({ ...input, branchId: 12 }).branchId).toBe(12)
		expect(schema.parse({ ...input, branchId: null }).branchId).toBeNull()
		expect(schema.parse(input)).not.toHaveProperty("branchId")
		for (const branchId of [0, -1, 1.5, "12"])
			expect(schema.safeParse({ ...input, branchId }).success).toBe(false)
	}
	const controller: any = new UsersController({} as never)
	expect(controller.toContractUser({ branchId: 12, role: "accountant" }).branchId).toBe(12)
	expect(controller.toContractUser({ role: "accountant" }).branchId).toBeNull()
})
