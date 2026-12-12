import { ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { branches, salesInvoices, salesReturns, users } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import { SalesReturnsService } from "./sales-returns.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("No DB in register tests")
	}),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))

function fixture(isAdmin = false, selected?: number | null) {
	const user = {
		id: "reader",
		companyId: "company-a",
		branchId: isAdmin ? null : 2,
		isAdmin,
		role: "accountant",
		workspaceBranchId: selected,
	}
	jest.mocked(requireCompanyActor).mockResolvedValue(user as never)
	const statements: Array<{ table: unknown; sql: string; params: unknown[] }> = []
	const state = { invoiceAvailable: true }
	const db = {
		execute: jest.fn(async () => [{ id: selected ?? 2 }]),
		select: () => {
			let table: unknown
			const query = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: (condition: unknown) => {
					statements.push({ table, ...new PgDialect().sqlToQuery(condition as never) })
					return query
				},
				innerJoin: () => query,
				limit: () => query,
				orderBy: () => query,
				then: (resolve: (rows: unknown[]) => unknown) =>
					Promise.resolve(
						table === users
							? [{ branchId: user.branchId, isAdmin, role: "accountant" }]
							: table === branches
								? [{ id: selected ?? 2 }]
								: table === salesInvoices && state.invoiceAvailable
									? [{ id: 7, companyId: "company-a", branchId: selected ?? 2 }]
									: []
					).then(resolve),
			}
			return query
		},
	}
	const service = Object.create(SalesReturnsService.prototype) as SalesReturnsService
	Object.defineProperty(service, "db", { value: db })
	return { service, statements, state }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
})

it.each([
	{ admin: false, selected: undefined },
	{ admin: true, selected: 2 },
])(
	"restricts cross-invoice register reads to the verified branch %j",
	async ({ admin, selected }) => {
		const f = fixture(admin, selected)
		expect(await f.service.list({}, "reader")).toEqual([])
		const list = f.statements.find(statement => statement.table === salesReturns)!
		expect(list.sql).toContain('"sales_invoice"."company_id"')
		expect(list.sql).toContain('"sales_invoice"."branch_id"')
		expect(list.params).toEqual(["company-a", 2])
		expect(assertActionPageAccess).toHaveBeenCalledWith(
			expect.anything(),
			{ routes: ["/accounting/sales-invoice"] },
			{}
		)
	}
)

it("allows admin All to read only the current company's credit memo register", async () => {
	const f = fixture(true, null)
	expect(await f.service.list({}, "reader")).toEqual([])
	const list = f.statements.find(statement => statement.table === salesReturns)!
	expect(list.params).toEqual(["company-a"])
	expect(list.sql).not.toContain('"branch_id"')
})

it("does not let a supplied branch filter widen a staff register scope", async () => {
	const f = fixture()
	await f.service.list({ branchId: 4 }, "reader")
	expect(f.statements.find(statement => statement.table === salesReturns)!.params).toEqual([
		"company-a",
		2,
	])
})

it("preserves invoice-specific reads and checks that invoice in the same scope first", async () => {
	const f = fixture()
	await f.service.list({ salesInvoiceId: 7 }, "reader")
	expect(f.statements.find(statement => statement.table === salesInvoices)!.params).toEqual([
		7,
		"company-a",
		2,
	])
	expect(f.statements.find(statement => statement.table === salesReturns)!.params).toEqual([
		"company-a",
		2,
		7,
	])
})

it("does not query credit memo records for an unavailable invoice", async () => {
	const f = fixture()
	f.state.invoiceAvailable = false
	await expect(f.service.list({ salesInvoiceId: 7 }, "reader")).rejects.toMatchObject({
		status: 404,
	})
	expect(f.statements.some(statement => statement.table === salesReturns)).toBe(false)
})

it("requires the invoice page grant before the register is read", async () => {
	const f = fixture()
	jest
		.mocked(assertActionPageAccess)
		.mockRejectedValueOnce(new ForbiddenException("Invoice permission required"))
	await expect(f.service.list({}, "reader")).rejects.toMatchObject({ status: 403 })
	expect(f.statements.some(statement => statement.table === salesReturns)).toBe(false)
})
