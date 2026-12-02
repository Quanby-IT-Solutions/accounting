import { PgDialect } from "drizzle-orm/pg-core"

import { APP_ROUTE_PATHS } from "@repo/contracts"
import { userPageAccess } from "@repo/db/schema"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("@/common/security/actor-policy", () => ({
	isPlatformAdministrator: () => false,
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const invoiceRoute = "/accounting/sales-invoice"
const retiredRoute = "/accounting/payroll"
const otherApplicationRoute = "/other-application/workspace"

function serviceFixture() {
	return Object.create(UsersService.prototype) as any
}

function selection(rows: unknown[]) {
	const query: any = {
		then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const method of ["from", "innerJoin", "where"]) query[method] = () => query
	return query
}

describe("invoice application grants in the shared database", () => {
	it.each(["accountant", "super_administrator"])(
		"reads mixed stored %s grants without exposing inactive modules or rewriting history",
		async role => {
			const service = serviceFixture()
			const user = {
				id: "existing-user",
				companyId: "same-company",
				role,
				isAdmin: false,
				restrictedRedirectPath: retiredRoute,
			}
			const grants = [
				{ userId: user.id, routePath: invoiceRoute },
				{ userId: user.id, routePath: retiredRoute },
				{ userId: user.id, routePath: otherApplicationRoute },
			]
			const original = structuredClone({ user, grants })
			service.db = {
				select: jest.fn().mockReturnValueOnce(selection(grants)).mockReturnValueOnce(selection([])),
				delete: jest.fn(),
				insert: jest.fn(),
				update: jest.fn(),
			}
			const [result] = await service.hydratePageAccess([user])
			expect(result.allowedRoutes).toEqual(["/dashboard", invoiceRoute])
			expect(result.restrictedRedirectPath).toBe("/dashboard")
			expect({ user, grants }).toEqual(original)
			expect(service.db.delete).not.toHaveBeenCalled()
			expect(service.db.insert).not.toHaveBeenCalled()
			expect(service.db.update).not.toHaveBeenCalled()
		}
	)

	it("falls back to the dashboard when all stored grants and the redirect belong to inactive modules", async () => {
		const service = serviceFixture()
		const user = {
			id: "legacy-user",
			companyId: null,
			role: "accountant",
			isAdmin: false,
			restrictedRedirectPath: otherApplicationRoute,
		}
		service.db = {
			select: jest.fn(() => selection([{ userId: user.id, routePath: otherApplicationRoute }])),
		}
		await expect(service.hydratePageAccess([user])).resolves.toMatchObject([
			{ allowedRoutes: ["/dashboard"], restrictedRedirectPath: "/dashboard" },
		])
	})

	it.each([retiredRoute, otherApplicationRoute])(
		"still rejects inactive routes in new grants and redirect edits: %s",
		routePath => {
			const service = serviceFixture()
			expect(() => service.normalizeRouteAccess([invoiceRoute, routePath])).toThrow(
				"Unknown route path"
			)
			expect(() => service.normalizeRestrictedRedirectPath(routePath, [invoiceRoute])).toThrow(
				"Unknown route path"
			)
		}
	)

	it.each([{ allowedRoutes: [] }, { allowedRoutes: ["/dashboard", invoiceRoute] }])(
		"replaces active grants with $allowedRoutes while preserving other applications and users",
		async ({ allowedRoutes }) => {
			const service = serviceFixture()
			const untouched = [
				{ userId: "target-user", routePath: retiredRoute, grantedById: "original-admin" },
				{ userId: "target-user", routePath: otherApplicationRoute, grantedById: "other-admin" },
				{ userId: "different-user", routePath: invoiceRoute, grantedById: "different-admin" },
			]
			let grants = [
				...structuredClone(untouched),
				{ userId: "target-user", routePath: invoiceRoute, grantedById: "previous-admin" },
				{
					userId: "target-user",
					routePath: "/accounting/customers",
					grantedById: "previous-admin",
				},
			]
			let deletion: ReturnType<PgDialect["sqlToQuery"]> | undefined
			const tx = {
				delete: jest.fn((table: unknown) => {
					expect(table).toBe(userPageAccess)
					return {
						where: async (condition: never) => {
							deletion = new PgDialect().sqlToQuery(condition)
							const userMatch = deletion.sql.match(/"user_id" = \$(\d+)/)
							const routesMatch = deletion.sql.match(/"route_path" in \(([^)]+)\)/)
							expect(userMatch).not.toBeNull()
							const userId = deletion.params[Number(userMatch![1]) - 1]
							const scopedRoutes = routesMatch
								? [...routesMatch[1]!.matchAll(/\$(\d+)/g)].map(
										match => deletion!.params[Number(match[1]) - 1]
									)
								: null
							grants = grants.filter(
								grant =>
									grant.userId !== userId ||
									(scopedRoutes !== null && !scopedRoutes.includes(grant.routePath))
							)
						},
					}
				}),
				insert: jest.fn((table: unknown) => {
					expect(table).toBe(userPageAccess)
					return {
						values: async (rows: typeof grants) => {
							grants.push(...rows)
						},
					}
				}),
			}
			await service.replacePageAccess(tx, "target-user", allowedRoutes, "invoice-admin")
			expect(grants.slice(0, untouched.length)).toEqual(untouched)
			expect(grants.slice(untouched.length)).toEqual(
				allowedRoutes.map(routePath => ({
					userId: "target-user",
					routePath,
					grantedById: "invoice-admin",
					createdAt: expect.any(Date),
					updatedAt: expect.any(Date),
				}))
			)
			expect(deletion!.params).toEqual(["target-user", ...APP_ROUTE_PATHS])
			expect(deletion!.params).not.toContain(retiredRoute)
			expect(deletion!.params).not.toContain(otherApplicationRoute)
			expect(tx.insert).toHaveBeenCalledTimes(allowedRoutes.length ? 1 : 0)
		}
	)
})
