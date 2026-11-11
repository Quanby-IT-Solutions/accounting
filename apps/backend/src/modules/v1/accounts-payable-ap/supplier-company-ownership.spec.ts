import { getTableName, type SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { AccountsPayableService } from "./accounts-payable-ap.service"

type Supplier = { id: number; companyId: string | null; name: string; tin: string }

function fixture(supplierRows: Supplier[]) {
	const predicates: Array<{ sql: string; params: unknown[] }> = []
	const writes: Record<string, unknown>[] = []
	const db = {
		transaction: jest.fn(),
		select: () => ({
			from: (table: Parameters<typeof getTableName>[0]) => {
				let rows = getTableName(table) === "suppliers" ? supplierRows : []
				const query = {
					where(condition: SQL) {
						if (getTableName(table) === "suppliers") {
							const compiled = new PgDialect().sqlToQuery(condition)
							predicates.push(compiled)
							// Each supplier reference must pair its ID with its source company's ID.
							rows = rows.filter(row =>
								compiled.params.some(
									(value, index) =>
										index % 2 === 0 &&
										value === row.id &&
										compiled.params[index + 1] === row.companyId
								)
							)
						}
						return query
					},
					limit: async () => rows.slice(0, 1),
					orderBy: async () => rows,
					then: (resolve: (value: Supplier[]) => unknown) => Promise.resolve(rows).then(resolve),
				}
				return query
			},
		}),
		insert: () => ({
			values: async (value: Record<string, unknown>) => {
				writes.push(value)
			},
		}),
	}
	const service: any = Object.create(AccountsPayableService.prototype)
	service.db = db
	service.resolveUserWorkspace = jest
		.fn()
		.mockResolvedValue({ companyId: "company-a", branchId: null })
	return { service, db, predicates, writes }
}

const suppliers: Supplier[] = [
	{ id: 1, companyId: "company-a", name: "Company A supplier", tin: "TIN-A" },
	{ id: 2, companyId: "company-b", name: "Company B supplier", tin: "TIN-B" },
	{ id: 3, companyId: null, name: "Unassigned supplier", tin: "TIN-LEGACY" },
]

describe("AP supplier company ownership", () => {
	it("loads suppliers by both ID and company and hides foreign or unassigned records", async () => {
		const { service, predicates } = fixture(suppliers)
		await expect(service.getSupplier(1, "company-a")).resolves.toMatchObject({ id: 1 })
		await expect(service.getSupplier(2, "company-a")).rejects.toThrow("Supplier #2 not found")
		await expect(service.getSupplier(3, "company-a")).rejects.toThrow("Supplier #3 not found")
		for (const predicate of predicates) {
			expect(predicate.sql).toContain('"suppliers"."id" =')
			expect(predicate.sql).toContain('"suppliers"."company_id" =')
			expect(predicate.params[1]).toBe("company-a")
		}
	})

	it.each(["createPurchaseOrder", "createInvoice"])(
		"%s rejects a foreign supplier before starting a transaction",
		async operation => {
			const { service, db } = fixture(suppliers)
			await expect(
				service[operation](
					{
						supplierId: 2,
						invoiceNo: "FOREIGN",
						lines: [{ description: "Source", quantity: 1, unitCost: 1 }],
						cashDisbursement: { paymentMethod: "cash" },
					},
					"actor-a"
				)
			).rejects.toThrow("Supplier #2 not found")
			expect(db.transaction).not.toHaveBeenCalled()
		}
	)

	it("hydrates supplier names only for their matching source company", async () => {
		const { service, predicates } = fixture(suppliers)
		const map = await service.supplierMap([
			{ supplierId: 1, companyId: "company-a" },
			{ supplierId: 1, companyId: "company-a" },
			{ supplierId: 2, companyId: "company-a" },
			{ supplierId: 3, companyId: "company-a" },
			{ supplierId: 2, companyId: "company-b" },
			{ supplierId: 2, companyId: "company-b" },
			{ supplierId: 3, companyId: null },
		])
		expect([...map.keys()]).toEqual(["company-a:1", "company-b:2"])
		expect(map.get("company-a:2")).toBeUndefined()
		expect(predicates[0]?.params).toEqual([
			1,
			"company-a",
			2,
			"company-a",
			3,
			"company-a",
			2,
			"company-b",
		])
	})

	it("does not copy another company's supplier details into a cash disbursement book", async () => {
		const { service, db, predicates, writes } = fixture(suppliers)
		await service.createCashDisbursementRecord(db, {
			invoice: { supplierId: 2, companyId: "company-a", grossAmount: "100", taxAmount: "0" },
			voucherId: 7,
			amount: 100,
			createdById: "actor-a",
			canonicalJournalEntryId: 10,
		})
		expect(predicates[0]?.params).toEqual([2, "company-a"])
		expect(writes[0]).toMatchObject({ partyName: "Supplier", partyTin: null, partyAddress: null })
	})
})
