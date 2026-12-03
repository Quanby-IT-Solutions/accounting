import { PgDialect } from "drizzle-orm/pg-core"

import { branches } from "@repo/db/schema"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("@/common/security/actor-policy", () => ({
	isPlatformAdministrator: (id: string) => id === "platform",
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

function fixture(rows: unknown[] = []) {
	const query: any = { then: (resolve: any) => Promise.resolve(rows).then(resolve) }
	for (const name of ["from", "where", "for", "limit"]) query[name] = jest.fn(() => query)
	return {
		service: Object.create(UsersService.prototype) as any,
		tx: { select: jest.fn(() => query) },
		query,
	}
}

describe("company staff branch assignment", () => {
	it("requires exactly one branch for company staff", async () => {
		const { service, tx } = fixture()
		await expect(
			service.resolveUserBranch(tx, {
				companyId: "own",
				role: "accountant",
				isAdmin: false,
				branchId: null,
			})
		).rejects.toThrow("active branch")
		expect(tx.select).not.toHaveBeenCalled()
	})
	it("validates active branch ownership under a transaction share lock", async () => {
		const { service, tx, query } = fixture([{ id: 12 }])
		await expect(
			service.resolveUserBranch(tx, {
				companyId: "own",
				role: "accountant",
				isAdmin: false,
				branchId: 12,
			})
		).resolves.toBe(12)
		expect(query.from).toHaveBeenCalledWith(branches)
		expect(query.for).toHaveBeenCalledWith("share")
		const sql = new PgDialect().sqlToQuery(query.where.mock.calls[0][0])
		expect(sql.params).toEqual([12, "own", true, "active"])
	})
	it("rejects foreign, missing and inactive branches", async () => {
		const { service, tx } = fixture()
		await expect(
			service.resolveUserBranch(tx, {
				companyId: "own",
				role: "accountant",
				isAdmin: false,
				branchId: 99,
			})
		).rejects.toThrow("active branch in this company")
	})
	it("company administrators use all company branches without an assignment", async () => {
		const { service, tx } = fixture()
		await expect(
			service.resolveUserBranch(tx, {
				companyId: "own",
				role: "super_administrator",
				isAdmin: true,
				branchId: null,
			})
		).resolves.toBeNull()
		expect(tx.select).not.toHaveBeenCalled()
		await expect(
			service.resolveUserBranch(tx, {
				companyId: "own",
				role: "super_administrator",
				isAdmin: true,
				branchId: 12,
			})
		).rejects.toThrow("all company branches")
	})
	it("ordinary company administrators cannot use legacy client assignment writes", async () => {
		const { service, tx } = fixture()
		await expect(
			service.clientAssignmentFirm(tx, { id: "client-admin", companyId: "own", isAdmin: true })
		).rejects.toThrow("platform")
		expect(tx.select).not.toHaveBeenCalled()
	})
})

it("revalidates a platform manager against its stored home instead of the selected client", async () => {
	const { service, tx, query } = fixture([{ id: "platform" }])
	await service.assertUserManager(tx, {
		id: "platform",
		companyId: "selected-client",
		homeCompanyId: "platform-home",
	})
	const sql = new PgDialect().sqlToQuery(query.where.mock.calls[0][0])
	expect(sql.params).toContain("platform-home")
	expect(sql.params).not.toContain("selected-client")
	expect(query.for).toHaveBeenCalledWith("share")
})
