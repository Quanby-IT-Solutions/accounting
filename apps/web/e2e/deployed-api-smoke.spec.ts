import { expect, test, type APIRequestContext } from "@playwright/test"
import { z } from "zod"

import {
	BirFormRecordSchema,
	BirReportRunSchema,
} from "../../../packages/contracts/src/modules/v1/bir-compliance/bir-compliance.schema"
import { FinancialStatementRunSummarySchema } from "../../../packages/contracts/src/modules/v1/financial-statements/financial-statements.schema"
import {
	GlChartAccountSchema,
	GlCurrencySchema,
	GlJournalEntrySchema,
	GlPeriodSchema,
} from "../../../packages/contracts/src/modules/v1/general-ledger/general-ledger.schema"
import { LooseleafBookPayloadSchema } from "../../../packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.schema"
import {
	ReceiptTemplateSchema,
	SalesInvoiceReceiptPreviewSchema,
	SalesInvoiceSchema,
} from "../../../packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { TrialBalanceRunSummarySchema } from "../../../packages/contracts/src/modules/v1/trial-balance/trial-balance.schema"

// Read-only smoke checks for a local or deployed web origin. The only POST is
// the public Complete demo sign-in; no financial records are created or changed.
// From apps/web: PLAYWRIGHT_BASE_URL=https://qaccounting.quanbyit.com pnpm exec playwright test e2e/deployed-api-smoke.spec.ts
// This test-runner target is independent of the deployed application's environment.
// eslint-disable-next-line no-restricted-properties
const smokeBaseUrl = process.env.PLAYWRIGHT_BASE_URL
if (smokeBaseUrl) test.use({ baseURL: smokeBaseUrl })
const demoEmail = "admin@quanby.com"
const record = z.object({ id: z.string().min(1), referenceNo: z.string(), status: z.string() })
const setupState = z.object({
	companyId: z.string().min(1),
	isComplete: z.boolean(),
	requirements: z.record(z.string(), z.boolean()),
})
const companyRecord = record.extend({ legalName: z.string().min(1), tin: z.string() })
const chartRecord = record.extend({ accountCode: z.string(), accountName: z.string() })
const taxRecord = record.extend({ code: z.string(), name: z.string(), rate: z.string() })
const issuingScope = z.object({
	companyId: z.string().min(1),
	companyName: z.string().min(1),
	issuingScope: z.enum(["goods_only", "services_only", "goods_and_services"]),
	documentTitle: z.string().min(1),
	templateTitle: z.string().min(1),
})
const invoiceCatalog = z.object({
	records: z.array(
		record.extend({
			sku: z.string(),
			name: z.string(),
			type: z.string(),
			unitPrice: z.string(),
		})
	),
	taxOptions: z.array(
		z.object({
			id: z.string().min(1),
			code: z.string(),
			name: z.string(),
			rate: z.string(),
			taxType: z.enum(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"]),
		})
	),
	accounts: z.array(z.string()),
	allowedItemTypes: z.array(z.string()),
})
const invoicePath = "/api/v1/sales-invoice-official-receipt/invoices"

let api: APIRequestContext
let companyId: string
let userId: string

async function read<T extends z.ZodType>(path: string, schema: T): Promise<z.output<T>> {
	const response = await api.get(path)
	expect(response.status(), `GET ${path}`).toBe(200)
	expect(response.headers()["content-type"], `GET ${path} must return JSON`).toContain(
		"application/json"
	)
	const body: unknown = await response.json()
	// Contract-based APIs can be enveloped; custom workspace/setup APIs are plain JSON.
	const payload = body && typeof body === "object" && "data" in body ? body.data : body
	const result = schema.safeParse(payload)
	expect(
		result.success,
		`GET ${path} response contract: ${
			result.success
				? "valid"
				: result.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ")
		}`
	).toBe(true)
	if (!result.success) throw new Error(`Invalid response contract for ${path}`)
	return result.data
}

test.beforeAll(async ({ playwright, baseURL }) => {
	expect(baseURL, "A local or deployed web baseURL is required").toBeTruthy()
	api = await playwright.request.newContext({ baseURL })
	const response = await api.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: new URL(baseURL!).origin },
		data: { email: demoEmail, password: "password123" },
	})
	expect(response.status(), "Complete demo sign-in").toBe(200)
	const login = z
		.object({ user: z.object({ id: z.string().min(1), email: z.literal(demoEmail) }) })
		.parse(await response.json())
	userId = login.user.id
	companyId = (await read("/api/v1/setup/state", setupState)).companyId
})

test.afterAll(async () => {
	await api?.dispose()
})

test("Complete demo session and company context agree across setup and issuing scope", async () => {
	const session = await read(
		"/api/v1/auth/get-session",
		z.object({ user: z.object({ id: z.string(), email: z.string(), role: z.string() }) })
	)
	expect(session.user).toMatchObject({ id: userId, email: demoEmail, role: "super_administrator" })
	const state = await read("/api/v1/setup/state", setupState)
	expect(state.isComplete).toBe(true)
	const scope = await read("/api/v1/workspace-data/issuing-scope", issuingScope)
	const profile = await read(
		"/api/v1/setup/module-records?module=company-profile",
		z.object({ records: z.array(companyRecord) })
	)
	expect(profile.records).toHaveLength(1)
	expect(profile.records[0]!.id).toBe(companyId)
	expect(scope.companyId).toBe(companyId)
	expect(scope.companyName).toBe(profile.records[0]!.legalName)
})

for (const [module, schema] of [
	["company-profile", companyRecord],
	["chart-of-accounts", chartRecord],
	["tax-configuration", taxRecord],
] as const) {
	test(`saved setup ${module} returns persisted records`, async () => {
		const payload = await read(
			`/api/v1/setup/module-records?module=${module}`,
			z.object({ records: z.array(schema) })
		)
		expect(payload.records.length, `Complete demo ${module} records`).toBeGreaterThan(0)
	})
}

test("dashboard returns company totals and the six-month chart", async () => {
	const dashboard = await read(
		"/api/v1/workspace-data/dashboard",
		z.object({
			companyId: z.string(),
			totalSales: z.number(),
			outstandingBalance: z.number(),
			activeClients: z.number().int().nonnegative(),
			newClients: z.number().int().nonnegative(),
			clientsWithBalance: z.number().int().nonnegative(),
			hasTemplate: z.boolean(),
			chart: z.array(z.object({ month: z.string(), sales: z.number(), collections: z.number() })),
			recentSales: z.array(z.object({ id: z.number(), customer: z.string(), amount: z.number() })),
			outstandingInvoices: z.array(
				z.object({ id: z.number(), customer: z.string(), balance: z.number() })
			),
			generatedAt: z.string(),
		})
	)
	expect(dashboard.companyId).toBe(companyId)
	expect(dashboard.chart).toHaveLength(6)
})

test("route access belongs to the authenticated user and includes core module routes", async () => {
	const access = await read(
		"/api/v1/workspace-data/route-access",
		z.object({
			userId: z.string(),
			allowedRoutes: z.array(z.string()),
			restrictedRedirectPath: z.string(),
		})
	)
	expect(access.userId).toBe(userId)
	expect(access.allowedRoutes).toEqual(
		expect.arrayContaining(["/dashboard", "/accounting/sales-invoice", "/accounting/bir-forms"])
	)
})

test("setup checklist returns typed steps and completion flags", async () => {
	await read(
		"/api/v1/workspace-data/checklist",
		z.object({
			steps: z.array(z.object({ id: z.string(), complete: z.boolean(), href: z.string() })),
			isAllComplete: z.boolean(),
			requiredComplete: z.boolean(),
			nextHref: z.string().nullable(),
		})
	)
})

test("products and their tax/account options agree with saved company setup", async () => {
	const products = await read("/api/v1/workspace-data/products-services", invoiceCatalog)
	const chart = await read(
		"/api/v1/setup/module-records?module=chart-of-accounts",
		z.object({ records: z.array(chartRecord) })
	)
	const taxes = await read(
		"/api/v1/setup/module-records?module=tax-configuration",
		z.object({ records: z.array(taxRecord) })
	)
	for (const account of products.accounts)
		expect(chart.records.map(item => `${item.accountCode} - ${item.accountName}`)).toContain(
			account
		)
	for (const { code, name, rate } of products.taxOptions)
		expect(taxes.records).toEqual(
			expect.arrayContaining([expect.objectContaining({ code, name, rate })])
		)
})

test("the invoice form's browser catalog alias loads products and explicit tax treatments", async () => {
	await read("/api/v1/products-services", invoiceCatalog)
})

test("the invoice form's browser issuing-scope alias uses the selected company", async () => {
	const scope = await read("/api/setup/issuing-scope", issuingScope)
	expect(scope.companyId).toBe(companyId)
})

test("the invoice page lists company-scoped saved invoices", async () => {
	const invoices = await read(invoicePath, z.array(SalesInvoiceSchema))
	for (const invoice of invoices) expect(invoice.companyId).toBe(companyId)
})

async function savedInvoiceForDetailCheck() {
	const invoices = await read(invoicePath, z.array(SalesInvoiceSchema))
	expect(
		invoices.length,
		"The Complete demo needs a saved invoice to exercise detail routes"
	).toBeGreaterThan(0)
	return invoices[0]!
}

test("the invoice page opens a saved invoice using the shared response contract", async () => {
	const selected = await savedInvoiceForDetailCheck()
	const invoice = await read(`${invoicePath}/${selected.id}`, SalesInvoiceSchema)
	expect(invoice).toMatchObject({ id: selected.id, companyId })
})

test("the invoice page loads a saved invoice's actual preview payload", async () => {
	const selected = await savedInvoiceForDetailCheck()
	const preview = await read(
		`${invoicePath}/${selected.id}/preview`,
		SalesInvoiceReceiptPreviewSchema
	)
	expect(preview.invoiceId).toBe(selected.id)
})

test("the invoice editor loads template settings for the selected company", async () => {
	const template = await read(
		`/api/v1/sales-invoice-official-receipt/receipt-template/${encodeURIComponent(companyId)}?templateType=vat_invoice`,
		ReceiptTemplateSchema
	)
	expect(template.companyId).toBe(companyId)
})

for (const [module, schema] of [
	[
		"customers",
		record.extend({ customerNo: z.string(), name: z.string(), creditLimit: z.string() }),
	],
	[
		"branches",
		record.extend({
			code: z.string(),
			name: z.string(),
			// PostgreSQL COUNT is bigint: drivers return a number or decimal string.
			linkedTerminals: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)]),
		}),
	],
	[
		"pos-terminals",
		record.extend({ terminalCode: z.string(), branch: z.string(), onlineStatus: z.string() }),
	],
] as const) {
	test(`${module} returns typed company records`, async () => {
		await read(`/api/v1/workspace-data/${module}`, z.object({ records: z.array(schema) }))
	})
	test(`the invoice form's browser ${module} alias returns typed company records`, async () => {
		await read(`/api/v1/${module}`, z.object({ records: z.array(schema) }))
	})
}

test("inventory listing returns the current company and reconciliation totals", async () => {
	const inventory = await read(
		"/api/v1/workspace-data/products-services/inventory-listing",
		z.object({
			company: z.object({ id: z.string(), name: z.string(), tin: z.string() }),
			asOf: z.string(),
			currency: z.literal("PHP"),
			summary: z.object({
				productCount: z.number().int(),
				knownInventoryValue: z.number(),
				variance: z.number().nullable(),
			}),
			items: z.array(z.object({ id: z.number(), name: z.string() })),
			reconciliation: z.array(z.object({ accountCode: z.string(), status: z.string() })),
			notes: z.array(z.string()),
		})
	)
	expect(inventory.company.id).toBe(companyId)
	expect(inventory.summary.productCount).toBe(inventory.items.length)
})

test("opening trial balance returns posting accounts and saved balances", async () => {
	await read(
		"/api/v1/accounting/opening-trial-balance",
		z.object({
			accounts: z.array(
				z.object({ id: z.string(), accountCode: z.string(), accountName: z.string() })
			),
			rows: z.array(z.object({ accountCode: z.string(), debit: z.string(), credit: z.string() })),
			savedAt: z.string().nullable(),
		})
	)
})

for (const registerModule of ["schedules", "backup-disaster-recovery"] as const) {
	test(`${registerModule} evidence register loads saved records`, async () => {
		const register = await read(
			`/api/v1/accounting-records/${registerModule}`,
			z.object({
				module: z.literal(registerModule),
				records: z.array(record.extend({ createdAt: z.string(), updatedAt: z.string() })),
			})
		)
		expect(register.module).toBe(registerModule)
	})
}

for (const [documentType, journalKind] of [
	["sale", "sales_book"],
	["sale", "cash_receipts"],
	["purchase", "purchases_book"],
	["purchase", "cash_disbursements"],
] as const) {
	test(`${journalKind} book returns company-scoped source documents`, async () => {
		const query = new URLSearchParams({ companyId, documentType, journalKind })
		const book = await read(
			`/api/v1/looseleaf-books/source-documents?${query}`,
			LooseleafBookPayloadSchema
		)
		expect(book.company.id).toBe(companyId)
		for (const source of book.records)
			expect(source).toMatchObject({ companyId, documentType, journalKind })
	})
}

for (const [path, schema] of [
	["general-ledger/chart-accounts", GlChartAccountSchema],
	["general-ledger/journal-entries", GlJournalEntrySchema],
	["general-ledger/periods", GlPeriodSchema],
	["general-ledger/currencies", GlCurrencySchema],
	["trial-balance/runs", TrialBalanceRunSummarySchema],
	["financial-statements/runs", FinancialStatementRunSummarySchema],
	["bir-reports", BirReportRunSchema],
	["bir-forms", BirFormRecordSchema],
] as const) {
	test(`${path} saved list satisfies its shared API contract`, async () => {
		const records = await read(`/api/v1/${path}`, z.array(schema))
		for (const item of records) if ("companyId" in item) expect(item.companyId).toBe(companyId)
	})
}
