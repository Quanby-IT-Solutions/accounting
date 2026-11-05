import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

type StoredRow = Record<string, unknown>

function fixture(businessTaxRegime = "vat") {
	const service = new SetupService()
	const dialect = new PgDialect()
	const accounts: StoredRow[] = []
	const taxes: StoredRow[] = []
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	let nextId = 1
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = dialect.sqlToQuery(statement)
		queries.push(query)
		const text = query.sql.replace(/"/g, "").replace(/\s+/g, " ").trim()
		if (text.includes("FROM companies") && text.startsWith("SELECT"))
			return { rows: [{ id: query.params[0], businessTaxRegime }] }
		if (text.startsWith("UPDATE companies")) return { rows: [] }
		if (text.startsWith("INSERT INTO")) {
			const match = text.match(/INSERT INTO (\w+)\s*\((.*?)\)\s*VALUES\s*\((.*)\)\s*ON CONFLICT/)
			if (!match) throw new Error(`Unhandled insert: ${text}`)
			const target = match[1] === "chart_of_accounts" ? accounts : taxes
			const row: StoredRow = { id: nextId++ }
			const values = match[3]!.split(",")
			match[2]!.split(",").forEach((column, index) => {
				const value = values[index]!.trim()
				const parameter = value.match(/^\$(\d+)/)
				row[column.trim()] = parameter
					? query.params[Number(parameter[1]) - 1]
					: value === "true"
						? true
						: value === "false"
							? false
							: value.replace(/^'|'$/g, "")
			})
			const code = target === accounts ? "account_code" : "code"
			if (target.some(item => item.company_id === row.company_id && item[code] === row[code])) {
				expect(text).toContain("DO NOTHING")
				return { rows: [] }
			}
			target.push(row)
			return { rows: [{ id: row.id }] }
		}
		if (text.includes("FROM chart_of_accounts")) {
			const code = query.params[1] ?? (text.includes("account_code = '2100'") ? "2100" : undefined)
			return {
				rows: accounts
					.filter(row => row.company_id === query.params[0] && (!code || row.account_code === code))
					.map(row => ({
						...row,
						isActive: row.is_active,
						isPosting: row.is_posting_account,
					})),
			}
		}
		if (text.includes("FROM tax_configurations"))
			return {
				rows: taxes.filter(
					row =>
						row.company_id === query.params[0] &&
						(!text.includes("is_default = true") ||
							(row.is_default === true && row.is_active === true))
				),
			}
		throw new Error(`Unhandled query: ${text}`)
	})
	const transaction = async (work: (tx: { execute: typeof execute }) => Promise<unknown>) => {
		const before = structuredClone({ accounts, taxes })
		try {
			return await work({ execute })
		} catch (error) {
			accounts.splice(0, accounts.length, ...before.accounts)
			taxes.splice(0, taxes.length, ...before.taxes)
			throw error
		}
	}
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	jest
		.spyOn(service as any, "ensureCompanyForUser")
		.mockImplementation(async (userId: unknown) => `${userId}-company`)
	jest
		.spyOn(service as any, "getUserCompanyId")
		.mockImplementation(async (userId: unknown) => `${userId}-company`)
	return { service, accounts, taxes, queries, execute }
}

describe("explicit company setup presets", () => {
	it.each(["accounts", "tax"])(
		"requires explicit tax registration before applying %s preset",
		async module => {
			const { service, accounts, taxes } = fixture("unconfigured")
			await expect(service.initializeRecords(module, "a")).rejects.toThrow(
				"Choose Business Tax Registration"
			)
			expect(accounts).toHaveLength(0)
			expect(taxes).toHaveLength(0)
		}
	)
	it("includes Input VAT only when the VAT accounts preset is explicitly applied", async () => {
		const { service, accounts } = fixture("vat")
		expect(accounts).toEqual([])
		await service.initializeRecords("accounts", "a")
		expect(accounts.find(row => row.account_code === "1310")).toMatchObject({
			account_name: "Input VAT",
			account_type: "asset",
			normal_balance: "debit",
			is_posting_account: true,
		})
		await expect(service.initializeRecords("accounts", "a")).resolves.toMatchObject({ added: 0 })
	})

	it("uses a NON-VAT chart without an output VAT account and keeps percentage tax accounts optional", async () => {
		const { service, accounts } = fixture("non_vat")
		await expect(service.initializeRecords("accounts", "a")).resolves.toMatchObject({ added: 13 })
		expect(accounts.some(row => ["1310", "2100"].includes(String(row.account_code)))).toBe(false)
		expect(accounts.filter(row => ["2190", "5100"].includes(String(row.account_code)))).toEqual([
			expect.objectContaining({
				account_code: "2190",
				account_name: "Percentage Tax Payable",
				is_system_required: false,
			}),
			expect.objectContaining({
				account_code: "5100",
				account_name: "Percentage Tax Expense",
				is_system_required: false,
			}),
		])
		await expect(service.initializeRecords("accounts", "a")).resolves.toMatchObject({ added: 0 })
	})

	it("adds zero-tax NON-VAT classifications without creating VAT accounts or changing historical VAT codes", async () => {
		const { service, accounts, taxes } = fixture("non_vat")
		taxes.push({
			id: 90,
			company_id: "a-company",
			code: "VAT12",
			is_active: false,
			status: "archived",
		})
		const previous = structuredClone(taxes[0])
		await expect(service.initializeRecords("tax", "a")).resolves.toMatchObject({ added: 3 })
		expect(accounts).toHaveLength(0)
		expect(taxes[0]).toEqual(previous)
		expect(taxes.slice(1).map(row => row.code)).toEqual(["NONVAT", "VATEX", "OOS"])
		expect(
			taxes.slice(1).every(row => row.rate === "0.0000" && row.output_vat_account_id === null)
		).toBe(true)
		expect(taxes.find(row => row.code === "NONVAT")?.is_default).toBe(true)
		await expect(service.initializeRecords("tax", "a")).resolves.toMatchObject({ added: 0 })
	})

	it.each(["VATable", "Zero Rated"])(
		"rejects %s custom rules for NON-VAT companies",
		async taxType => {
			const { service, taxes } = fixture("non_vat")
			await expect(
				(service as any).ensureTaxConfigurations("a-company", {
					code: "INVALID",
					name: "Invalid",
					taxType,
					rate: "0",
					outputVatAccount: "2100",
					isDefault: "No",
					effectiveFrom: "2026-11-05",
				})
			).rejects.toThrow("NON-VAT companies cannot configure")
			expect(taxes).toHaveLength(0)
		}
	)

	it("saves a NON-VAT classification without VAT mapping and rejects percentage tax as an invoice rate", async () => {
		const { service, accounts, taxes } = fixture("non_vat")
		const draft = {
			code: "CUSTOM",
			name: "Non-VAT",
			taxType: "Non-VAT",
			rate: "0",
			isDefault: "Yes",
			effectiveFrom: "2026-11-05",
		}
		await (service as any).ensureTaxConfigurations("a-company", draft)
		expect(accounts).toHaveLength(0)
		expect(taxes[0]?.output_vat_account_id).toBeNull()
		await expect(
			(service as any).ensureTaxConfigurations("a-company", { ...draft, code: "PT3", rate: "3" })
		).rejects.toThrow("seller's liability")
		expect(taxes).toHaveLength(1)
	})

	it("creates exactly one custom account in an empty company without any defaults", async () => {
		const { service, accounts, taxes, queries } = fixture()
		await (service as any).ensureRequiredAccounts("a-company", {
			accountCode: "CUSTOM",
			accountName: "Custom account",
			accountType: "Asset",
			normalBalance: "Debit",
			status: "Active",
		})
		expect(accounts).toHaveLength(1)
		expect(accounts[0]).toEqual(
			expect.objectContaining({ company_id: "a-company", account_code: "CUSTOM" })
		)
		expect(taxes).toHaveLength(0)
		expect(queries).toHaveLength(1)
	})

	it("creates exactly one custom tax code and never initializes a chart", async () => {
		const { service, accounts, taxes } = fixture()
		accounts.push({
			id: 93,
			company_id: "a-company",
			account_code: "CUSTOM-VAT",
			is_active: true,
			is_posting_account: true,
		})
		await (service as any).ensureTaxConfigurations("a-company", {
			code: "SPECIAL",
			name: "Custom tax",
			taxType: "VATable",
			rate: "12",
			isDefault: "No",
			effectiveFrom: "2026-10-26",
			outputVatAccount: "CUSTOM-VAT - Custom VAT",
			status: "Active",
		})
		expect(accounts).toHaveLength(1)
		expect(taxes).toHaveLength(1)
		expect(taxes[0]).toEqual(
			expect.objectContaining({
				company_id: "a-company",
				code: "SPECIAL",
				output_vat_account_id: 93,
			})
		)
	})

	it("reads an empty chart and tax page without writing or seeding", async () => {
		const { service, queries } = fixture()
		await expect(service.listModuleRecords("a", "chart-of-accounts")).resolves.toEqual({
			records: [],
		})
		await expect(service.listModuleRecords("a", "tax-configuration")).resolves.toEqual({
			records: [],
		})
		expect(queries.every(query => /^\s*SELECT/.test(query.sql))).toBe(true)
	})

	it("applies account presets explicitly, preserving custom and archived rows across repeated requests", async () => {
		const { service, accounts, taxes } = fixture()
		accounts.push({
			id: 70,
			company_id: "a-company",
			account_code: "1010",
			account_name: "Archived customized cash",
			is_active: false,
			status: "archived",
		})
		accounts.push({
			id: 71,
			company_id: "a-company",
			account_code: "CUSTOM",
			account_name: "Custom",
		})
		accounts.push({
			id: 72,
			company_id: "b-company",
			account_code: "1010",
			account_name: "Other company cash",
		})
		const preserved = structuredClone(accounts)
		await expect(service.initializeRecords("accounts", "a")).resolves.toEqual({
			ok: true,
			companyId: "a-company",
			added: 12,
		})
		expect(accounts).toHaveLength(15)
		await expect(service.initializeRecords("accounts", "a")).resolves.toEqual({
			ok: true,
			companyId: "a-company",
			added: 0,
		})
		expect(accounts).toHaveLength(15)
		expect(accounts.slice(0, 3)).toEqual(preserved)
		expect(taxes).toHaveLength(0)
	})

	it("tax presets use only the actor's company account and preserve existing defaults and archived tax codes", async () => {
		const { service, accounts, taxes } = fixture()
		accounts.push({
			id: 99,
			company_id: "b-company",
			account_code: "2100",
			is_active: true,
			is_posting_account: true,
		})
		taxes.push({
			id: 88,
			company_id: "a-company",
			code: "CUSTOM",
			is_default: true,
			is_active: true,
		})
		taxes.push({
			id: 89,
			company_id: "a-company",
			code: "VATEX",
			name: "Archived customized rule",
			is_default: false,
			is_active: false,
			status: "archived",
		})
		const preserved = structuredClone(taxes)
		await expect(service.initializeRecords("tax", "a")).resolves.toEqual({
			ok: true,
			companyId: "a-company",
			added: 4,
		})
		expect(accounts).toHaveLength(2)
		const ownAccount = accounts.find(row => row.company_id === "a-company")!
		expect(ownAccount.account_code).toBe("2100")
		expect(taxes.slice(0, 2)).toEqual(preserved)
		expect(
			taxes
				.slice(2)
				.every(
					row =>
						row.company_id === "a-company" &&
						row.output_vat_account_id === ownAccount.id &&
						row.is_default === false
				)
		).toBe(true)
		await expect(service.initializeRecords("tax", "a")).resolves.toEqual({
			ok: true,
			companyId: "a-company",
			added: 0,
		})
		expect(taxes).toHaveLength(6)
	})

	it("does not reactivate an archived output account while applying tax presets", async () => {
		const { service, accounts, taxes } = fixture()
		accounts.push({
			id: 77,
			company_id: "a-company",
			account_code: "2100",
			is_active: false,
			is_posting_account: true,
		})
		const before = structuredClone(accounts)
		await expect(service.initializeRecords("tax", "a")).rejects.toThrow(
			"active posting account in your company"
		)
		expect(accounts).toEqual(before)
		expect(taxes).toHaveLength(0)
	})

	it("rejects a duplicate custom create without replacing an existing record", async () => {
		const { service, accounts } = fixture()
		accounts.push({
			id: 1,
			company_id: "a-company",
			account_code: "CUSTOM",
			account_name: "Keep me",
			status: "archived",
			is_active: false,
		})
		const before = structuredClone(accounts)
		await expect(
			(service as any).ensureRequiredAccounts("a-company", {
				accountCode: "CUSTOM",
				accountName: "Replace me",
			})
		).rejects.toThrow("already exists")
		expect(accounts).toEqual(before)
	})

	it("rejects an invalid module before creating a company or applying records", async () => {
		const { service, execute } = fixture()
		await expect(service.initializeRecords("users", "a")).rejects.toThrow("Invalid setup module")
		expect(execute).not.toHaveBeenCalled()
	})
})
