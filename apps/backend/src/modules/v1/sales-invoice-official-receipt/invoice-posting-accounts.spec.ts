import { PgDialect } from "drizzle-orm/pg-core"

import { chartOfAccounts } from "@repo/db/schema"

import { ensureInvoicePostingAccount } from "./invoice-posting-accounts"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))
jest.mock("@/modules/v1/users/email.service", () => ({ EmailService: class {} }))

type Account = {
	id: number
	companyId: string
	accountCode: string
	accountType: string
	normalBalance: string
	isActive: boolean
	isPostingAccount: boolean
	status: string | null
	[key: string]: unknown
}

function fixture(
	initial: Account[] = [],
	competing?: Partial<Account>,
	configuredDiscountAccountId: number | null = null
) {
	const rows = initial.map(row => ({ ...row }))
	const filters: unknown[] = []
	const updateFilters: unknown[] = []
	const conflict = jest.fn(async (options: unknown) => options)
	const values = jest.fn((value: Record<string, unknown>) => ({
		onConflictDoNothing: async (options: unknown) => {
			await conflict(options)
			if (
				!rows.some(
					row => row.companyId === value.companyId && row.accountCode === value.accountCode
				)
			)
				rows.push({ id: rows.length + 100, ...value, ...competing } as Account)
		},
	}))
	const updateValues = jest.fn((value: Record<string, unknown>) => ({
		where: async (filter: unknown) => {
			updateFilters.push(filter)
			const query = new PgDialect().sqlToQuery(filter as any)
			const [id, companyId, code, isPostingAccount, accountType, normalBalance] = query.params
			for (const row of rows) {
				if (
					row.id === id &&
					row.companyId === companyId &&
					row.accountCode === code &&
					row.isPostingAccount === isPostingAccount &&
					row.accountType === accountType &&
					row.normalBalance === normalBalance
				)
					Object.assign(row, value)
			}
		},
	}))
	const db = {
		execute: jest.fn(async (statement: unknown) => {
			const query = new PgDialect().sqlToQuery(statement as any)
			if (query.sql.includes("statutory_discount_account_id"))
				return [{ accountId: configuredDiscountAccountId }]
			throw new Error(`Unexpected posting statement: ${query.sql}`)
		}),
		select: jest.fn(() => ({
			from: jest.fn(() => ({
				where: (filter: unknown) => {
					filters.push(filter)
					const query = new PgDialect().sqlToQuery(filter as any)
					const fields: Record<string, keyof Account> = {
						id: "id",
						company_id: "companyId",
						account_code: "accountCode",
						account_type: "accountType",
						normal_balance: "normalBalance",
						is_active: "isActive",
						is_posting_account: "isPostingAccount",
					}
					const conditions = [...query.sql.matchAll(/"chart_of_accounts"\."([^"]+)" = \$(\d+)/g)]
					return {
						limit: async () =>
							rows
								.filter(row =>
									conditions.every(
										match => row[fields[match[1]!]!] === query.params[Number(match[2]) - 1]
									)
								)
								.slice(0, 1),
					}
				},
			})),
		})),
		insert: jest.fn(() => ({ values })),
		update: jest.fn(() => ({ set: updateValues })),
	}
	return { db, rows, filters, values, conflict, updateValues, updateFilters }
}

const active = (overrides: Partial<Account> = {}): Account => ({
	id: 7,
	companyId: "company-a",
	accountCode: "1100",
	accountType: "asset",
	normalBalance: "debit",
	isActive: true,
	isPostingAccount: true,
	status: "active",
	...overrides,
})

describe("invoice posting accounts", () => {
	it("uses the company's existing mapping without changing its customized details", async () => {
		const custom = active({ accountName: "Trade receivables" })
		const { db, rows, filters } = fixture([custom, active({ id: 8, companyId: "company-b" })])
		await expect(ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")).resolves.toBe(
			7
		)
		expect(rows[0]).toEqual(custom)
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
		expect(new PgDialect().sqlToQuery(filters[0] as any).params).toEqual(["company-a", "1100"])
	})

	it.each([
		["1010", "asset", "debit"],
		["1100", "asset", "debit"],
		["1150", "asset", "debit"],
		["1300", "asset", "debit"],
		["2100", "liability", "credit"],
		["4000", "income", "credit"],
		["4010", "income", "credit"],
		["4030", "contra_income", "debit"],
		["5000", "expense", "debit"],
	])(
		"creates only the missing standard %s with its accounting classification",
		async (code, accountType, normalBalance) => {
			const { db, rows, values, conflict } = fixture([
				active({ id: 8, companyId: "company-b", accountCode: code }),
			])
			const id = await ensureInvoicePostingAccount(db, "company-a", code, "invoice posting")
			expect(rows.find(row => row.id === id)).toMatchObject({
				companyId: "company-a",
				accountCode: code,
				accountType,
				normalBalance,
				isActive: true,
				isPostingAccount: true,
				status: "active",
			})
			expect(conflict).toHaveBeenCalledWith({
				target: [chartOfAccounts.companyId, chartOfAccounts.accountCode],
			})
			await expect(
				ensureInvoicePostingAccount(db, "company-a", code, "invoice posting")
			).resolves.toBe(id)
			expect(values).toHaveBeenCalledTimes(1)
		}
	)

	it.each([
		{ isActive: false, status: "active" },
		{ isActive: false, status: "draft" },
		{ isActive: true, status: "for_review" },
		{ isActive: false, status: "archived" },
	])("restores only valid standard account workflow availability: %j", async unavailable => {
		const account = active({ ...unavailable, accountName: "Custom receivable name" })
		const foreign = active({ id: 8, companyId: "company-b", ...unavailable })
		const { db, rows, updateValues, updateFilters } = fixture([account, foreign])
		await expect(ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")).resolves.toBe(
			7
		)
		expect(rows[0]).toMatchObject({ ...account, isActive: true, status: "active" })
		expect(rows[1]).toEqual(foreign)
		expect(updateValues).toHaveBeenCalledWith({
			isActive: true,
			status: "active",
			updatedAt: expect.any(Date),
		})
		expect(new PgDialect().sqlToQuery(updateFilters[0] as any).params).toEqual([
			7,
			"company-a",
			"1100",
			true,
			"asset",
			"debit",
		])
		expect(db.update).toHaveBeenCalledWith(chartOfAccounts)
		expect(db.insert).not.toHaveBeenCalled()
	})

	it.each([
		{ isPostingAccount: false },
		{ isActive: false, isPostingAccount: false },
		{ accountType: "liability" },
		{ isActive: false, accountType: "income", status: "archived" },
		{ normalBalance: "credit" },
		{ isActive: false, normalBalance: "credit", status: "draft" },
	])("rejects invalid standard classifications or nonposting accounts: %j", async invalid => {
		const account = active(invalid)
		const { db, rows } = fixture([account])
		await expect(
			ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")
		).rejects.toThrow("active company posting account")
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
		expect(rows).toEqual([account])
	})

	it("restores an existing required cash account without replacing its customized details", async () => {
		const account = active({
			accountCode: "1010",
			accountName: "Cash on Hands",
			isActive: false,
			status: "draft",
		})
		const { db, rows } = fixture([account])
		await expect(ensureInvoicePostingAccount(db, "company-a", "1010", "cash")).resolves.toBe(7)
		expect(rows[0]).toMatchObject({ ...account, isActive: true, status: "active" })
		expect(db.insert).not.toHaveBeenCalled()
	})

	it("uses the caller's transaction so a later posting failure rolls restoration back", async () => {
		const account = active({ isActive: false, status: "archived" })
		const { db, rows, updateValues } = fixture([account])
		const postTransaction = async () => {
			const snapshot = rows.map(row => ({ ...row }))
			try {
				await ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")
				expect(rows[0]).toMatchObject({ isActive: true, status: "active" })
				throw new Error("Later invoice posting failed")
			} catch (error) {
				rows.splice(0, rows.length, ...snapshot)
				throw error
			}
		}
		await expect(postTransaction()).rejects.toThrow("Later invoice posting failed")
		expect(updateValues).toHaveBeenCalledTimes(1)
		expect(rows).toEqual([account])
	})

	it("accepts an active legacy account with no workflow status", async () => {
		const { db } = fixture([active({ status: null })])
		await expect(ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")).resolves.toBe(
			7
		)
	})

	it("honors an existing custom account code but never invents an unknown code", async () => {
		const { db } = fixture([active({ accountCode: "CUSTOM-AR" })])
		await expect(
			ensureInvoicePostingAccount(db, "company-a", "CUSTOM-AR", "receivables")
		).resolves.toBe(7)
		await expect(
			ensureInvoicePostingAccount(db, "company-a", "UNKNOWN", "receivables")
		).rejects.toThrow("active account UNKNOWN is required")
		await expect(
			ensureInvoicePostingAccount(db, "company-a", "__proto__", "receivables")
		).rejects.toThrow("active account __proto__ is required")
		expect(db.insert).not.toHaveBeenCalled()
	})

	it("never restores an unavailable custom account code", async () => {
		const account = active({ accountCode: "CUSTOM-AR", isActive: false, status: "archived" })
		const { db, rows } = fixture([account])
		await expect(
			ensureInvoicePostingAccount(db, "company-a", "CUSTOM-AR", "receivables")
		).rejects.toThrow("active company posting account")
		expect(db.update).not.toHaveBeenCalled()
		expect(db.insert).not.toHaveBeenCalled()
		expect(rows).toEqual([account])
	})

	it("re-reads and validates the winner of a concurrent creation", async () => {
		const { db } = fixture([], { id: 999, accountName: "Already created" })
		await expect(ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")).resolves.toBe(
			999
		)
		expect(db.select).toHaveBeenCalledTimes(2)
	})

	it("restores a correctly classified inactive concurrent winner", async () => {
		const { db, rows } = fixture([], { id: 999, isActive: false, status: "archived" })
		await expect(ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")).resolves.toBe(
			999
		)
		expect(rows[0]).toMatchObject({ id: 999, isActive: true, status: "active" })
		expect(db.update).toHaveBeenCalledTimes(1)
	})

	it("rejects an incorrectly classified concurrent winner", async () => {
		const { db } = fixture([], { isActive: false, accountType: "income" })
		await expect(
			ensureInvoicePostingAccount(db, "company-a", "1100", "receivables")
		).rejects.toThrow("active company posting account")
		expect(db.update).not.toHaveBeenCalled()
	})

	it("builds a balanced statutory-discount invoice with no existing discount account", async () => {
		const foreign = active({
			companyId: "company-b",
			accountCode: "4030",
			accountName: "Other company discounts",
			accountType: "contra_income",
		})
		const { db, rows } = fixture([foreign])
		const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
		service.db = {
			select: () => {
				throw new Error("Posting must use the supplied invoice transaction")
			},
		}
		const posting = await service.buildPostingAggregates(
			"company-a",
			{
				netAmount: "80.00",
				statutoryDiscountAmount: "20.00",
				lines: [
					{
						salesAccountId: null,
						taxConfigId: null,
						revenueAmount: "80.00",
						outputVatAmount: "0.00",
						cogsAmount: "0.00",
						inventoryReduction: "0.00",
					},
				],
			},
			"sales_invoice",
			db
		)
		const accountId = (code: string) =>
			rows.find(row => row.companyId === "company-a" && row.accountCode === code)!.id
		expect(posting).toEqual([
			{ accountId: accountId("1100"), debit: 80, credit: 0 },
			{ accountId: accountId("4000"), debit: 0, credit: 100 },
			{ accountId: accountId("4030"), debit: 20, credit: 0 },
		])
		expect(rows.find(row => row.id === accountId("4030"))).toMatchObject({
			accountName: "Sales Discounts",
			accountType: "contra_income",
			normalBalance: "debit",
			isActive: true,
			isPostingAccount: true,
		})
		expect(rows[0]).toEqual(foreign)
		expect(db.update).not.toHaveBeenCalled()
	})

	it("retains an existing customized discount account and ID without rewriting it", async () => {
		const account = active({
			id: 403,
			accountCode: "4030",
			accountName: "SC and PWD Discounts",
			accountType: "contra_income",
		})
		const { db, rows } = fixture([account])
		const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
		await expect(service.resolveStatutoryDiscountAccount(db, "company-a")).resolves.toBe(403)
		expect(rows).toEqual([account])
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
	})

	it.each([
		{ accountType: "income" },
		{ normalBalance: "credit" },
		{ isActive: false, status: "draft" },
		{ isPostingAccount: false },
	])("never overwrites or activates an invalid existing discount account: %j", async invalid => {
		const account = active({
			accountCode: "4030",
			accountName: "Existing Discounts",
			accountType: "contra_income",
			...invalid,
		})
		const { db, rows } = fixture([account])
		const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
		await expect(service.resolveStatutoryDiscountAccount(db, "company-a")).rejects.toThrow(
			"active company posting account"
		)
		expect(rows).toEqual([account])
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
	})

	it("honors the configured company discount mapping without creating standard4030", async () => {
		const account = active({
			id: 777,
			accountCode: "DISCOUNT-CUSTOM",
			accountName: "Benefits",
			accountType: "contra_income",
		})
		const { db, rows } = fixture([account], undefined, account.id)
		const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
		await expect(service.resolveStatutoryDiscountAccount(db, "company-a")).resolves.toBe(777)
		expect(rows).toEqual([account])
		expect(db.insert).not.toHaveBeenCalled()
		expect(db.update).not.toHaveBeenCalled()
	})
})
