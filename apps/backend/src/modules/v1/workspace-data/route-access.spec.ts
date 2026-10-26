import { createDBClient } from "@repo/db/client"

import { requireCurrentActor } from "@/common/security/actor-policy"

import { GET } from "./route-access"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	APP_ROUTE_PATHS: [
		"/dashboard",
		"/accounting/sales-invoice",
		"/accounting/accounts-receivable",
		"/accounting/user-management",
		"/accounting/company-profile",
		"/accounting/branch-setup",
		"/superadmin/audit-trails",
	],
	CORE_APP_ROUTE_PATHS: ["/dashboard", "/accounting/sales-invoice", "/accounting/user-management"],
	COMPANY_ADMIN_APP_ROUTE_PATHS: [
		"/dashboard",
		"/accounting/sales-invoice",
		"/accounting/accounts-receivable",
		"/accounting/user-management",
		"/accounting/company-profile",
		"/accounting/branch-setup",
	],
	ACCOUNTANT_APP_ROUTE_PATHS: [
		"/dashboard",
		"/accounting/sales-invoice",
		"/accounting/accounts-receivable",
	],
	DASHBOARD_ROUTE: "/dashboard",
	normalizeAllowedRoutes: (routes: string[]) => Array.from(new Set(["/dashboard", ...routes])),
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCurrentActor: jest.fn(),
}))

const admin = { id: "admin-a", companyId: "company-a", isAdmin: true, role: "super_administrator" }
function fixture(actor: object, routes: string[] = []) {
	jest.mocked(requireCurrentActor).mockResolvedValue(actor as never)
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: () => ({ where: async () => routes.map(routePath => ({ routePath })) }),
		}),
	} as never)
}
afterEach(() => {
	delete process.env.PLATFORM_ADMIN_USER_IDS
})

describe("fresh company route grants", () => {
	it("gives a company Admin company tools while retaining explicit platform boundaries", async () => {
		fixture(admin)
		const output = (await (await GET({ user: { id: admin.id } } as never)).json()) as {
			allowedRoutes: string[]
		}
		expect(output.allowedRoutes).toContain("/accounting/user-management")
		expect(output.allowedRoutes).toContain("/accounting/accounts-receivable")
		expect(output.allowedRoutes).not.toContain("/superadmin/audit-trails")
	})
	it("allows an unassigned Admin to open onboarding even with only old dashboard grants", async () => {
		fixture({ ...admin, companyId: null }, ["/dashboard"])
		const output = (await (await GET({ user: { id: admin.id } } as never)).json()) as {
			allowedRoutes: string[]
		}
		expect(output.allowedRoutes).toContain("/accounting/company-profile")
		expect(output.allowedRoutes).toContain("/accounting/user-management")
		expect(output.allowedRoutes).not.toContain("/superadmin/audit-trails")
	})
	it("retains Accountant financial grants but strips injected user and platform administration", async () => {
		fixture({ ...admin, role: "accountant", isAdmin: false }, [
			"/accounting/accounts-receivable",
			"/accounting/user-management",
			"/accounting/company-profile",
			"/accounting/branch-setup",
			"/superadmin/audit-trails",
		])
		const output = (await (await GET({ user: { id: admin.id } } as never)).json()) as {
			allowedRoutes: string[]
		}
		expect(output.allowedRoutes).toEqual(["/dashboard", "/accounting/accounts-receivable"])
	})
	it("does not widen legacy read-only page grants because of the legacy administrator role label", async () => {
		fixture({ ...admin, isAdmin: false }, ["/accounting/sales-invoice"])
		const output = (await (await GET({ user: { id: admin.id } } as never)).json()) as {
			allowedRoutes: string[]
		}
		expect(output.allowedRoutes).toEqual(["/dashboard", "/accounting/sales-invoice"])
	})
	it("requires the deployment allowlist to return platform pages", async () => {
		process.env.PLATFORM_ADMIN_USER_IDS = admin.id
		fixture(admin)
		const output = (await (await GET({ user: { id: admin.id } } as never)).json()) as {
			allowedRoutes: string[]
		}
		expect(output.allowedRoutes).toContain("/superadmin/audit-trails")
	})
})
