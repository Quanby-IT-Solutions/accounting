import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { drizzle } from "drizzle-orm/node-postgres"

import { salesInvoices, salesPayments } from "@repo/db/schema"

const BASE = readFileSync(join(__dirname, "schema-capability.pglite.sql"), "utf8")

function install(require: NodeRequire, specifier: string, exports: object) {
	const filename = require.resolve(specifier)
	require.cache[filename] = { id: filename, filename, loaded: true, exports } as NodeModule
}

async function main() {
	const pgliteModule = process.env.WORKSPACE_TEST_PGLITE_MODULE
	if (!pgliteModule) {
		console.log("skipped")
		return
	}
	const { PGlite } = await import(pathToFileURL(pgliteModule).href)
	const client = new PGlite()
	await client.exec(BASE)
	await client.exec(`
		INSERT INTO system_provider_profile (id, software_name, software_version) VALUES ('quanby', 'Quanby', '1.0.0');
		INSERT INTO users VALUES ('user-a', 'company-a', true, 'owner@example.com');
		INSERT INTO companies (id, legal_name, trade_name, tin, branch_code, business_address, registered_email, registered_phone, status)
		VALUES ('company-a', 'Existing Co', 'Existing Co', '123-456-789-00000', '00000', 'Pasig', 'owner@example.com', '09170000000', 'active');
		INSERT INTO document_series (company_id, document_type, prefix, start_no, next_no, end_no)
		VALUES ('company-a', 'sales_invoice', '', 1, 1, 100);
	`)
	const db = drizzle({
		client: {
			query: async (input: unknown, params?: unknown[]) => {
				const text = typeof input === "string" ? input : (input as { text: string }).text
				const values =
					typeof input === "string" ? params : ((input as { values?: unknown[] }).values ?? params)
				const result = await client.query(text, values as never[])
				const rows = Array.isArray(result) ? result : (result.rows ?? [])
				return { rows }
			},
		},
	} as never)
	const require = createRequire(__filename)
	install(require, "@repo/db/client", { createDBClient: () => db })
	install(require, "@/common/audit/record-workspace-audit", {
		recordWorkspaceAudit: async () => undefined,
	})
	install(require, "@/common/security/workspace-context", { getWorkspaceActor: () => null })
	install(require, "@/common/security/page-access", {
		assertActionPageAccess: async () => undefined,
	})
	install(require, "@/common/security/actor-policy", {
		requireCompanyActor: async () => ({ companyId: "company-a", id: "user-a", isAdmin: true }),
		canWriteCompanyAccounting: () => true,
		requireCurrentActor: async () => ({ id: "user-a", companyId: "company-a" }),
	})

	const { schemaCapability, forgetSchemaCapability } = require("@repo/db/schema-capability") as {
		schemaCapability: (db: object) => Promise<{
			birFunctional: boolean
			unappliedReceipts: boolean
			commercialInvoice: boolean
		}>
		forgetSchemaCapability: (db: object) => void
	}
	const ready = await schemaCapability(db)
	assert.deepEqual(ready, {
		birFunctional: false,
		unappliedReceipts: false,
		commercialInvoice: false,
		branchSeries: false,
	})

	const { SetupService } = require("./setup/setup.service.ts") as {
		SetupService: new () => {
			listModuleRecords: (
				user: string,
				module: string
			) => Promise<{ records: Record<string, unknown>[] }>
			ensureCompanyForUser: (user: string, draft: Record<string, unknown>) => Promise<string>
		}
	}
	const setup = new SetupService()
	const loaded = await setup.listModuleRecords("user-a", "company-profile")
	assert.equal(loaded.records[0]?.legalName, "Existing Co")
	assert.match(String(loaded.records[0]?.databaseUpdateNotice), /database update/)
	await setup.ensureCompanyForUser("user-a", {
		legalName: "Existing Co Updated",
		tradeName: "Existing Co",
		tin: "123-456-789-00000",
		branchCode: "00000",
		businessAddress: "Pasig",
		registeredEmail: "owner@example.com",
		registeredPhone: "09170000000",
		status: "Active",
		eInvoicePermitNo: "",
	})
	const saved = await setup.listModuleRecords("user-a", "company-profile")
	assert.equal(saved.records[0]?.legalName, "Existing Co Updated")

	const { SalesInvoiceOfficialReceiptService } =
		require("./sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts") as {
			SalesInvoiceOfficialReceiptService: new (...args: unknown[]) => {
				create: (
					input: Record<string, unknown>,
					options: object,
					actor: string
				) => Promise<{
					primaryDocumentNo: string
				}>
				computeTotals: (...args: unknown[]) => Promise<unknown>
				assertCreateUpdatePreconditions: () => Promise<void>
				prepareStatutoryBenefitContext: () => Promise<void>
				get: (id: number) => Promise<Record<string, unknown>>
			}
		}
	const invoices = new SalesInvoiceOfficialReceiptService(
		{},
		{},
		{ captureInvoice: async () => undefined }
	)
	invoices.computeTotals = async () => ({
		lines: [
			{
				lineNo: 1,
				excludeFromStatutoryBenefit: false,
				productServiceId: null,
				unit: "unit",
				description: "Goods",
				quantity: "1",
				unitPrice: "100.00",
				discountAmount: "0.00",
				taxConfigId: null,
				taxType: "vat_exempt",
				vatInclusive: true,
				vatAmount: "0.00",
				netAmount: "100.00",
				grossAmount: "100.00",
			},
		],
		sellerVatRegistrationType: "non_vat",
		grossAmount: "100.00",
		discountAmount: "0.00",
		vatableAmount: "0.00",
		vatExemptAmount: "100.00",
		zeroRatedAmount: "0.00",
		outputVatAmount: "0.00",
		netAmount: "100.00",
		statutoryDiscountAmount: "0.00",
		statutoryDiscountBreakdown: null,
	})
	invoices.assertCreateUpdatePreconditions = async () => undefined
	invoices.prepareStatutoryBenefitContext = async () => undefined
	invoices.get = async (id: number) => ({
		id,
		postingStatus: "not_posted",
		sendToBuyerOnPost: false,
		primaryDocumentNo: "000001",
	})
	const created = await invoices.create(
		{
			companyId: "company-a",
			transactionDate: "2026-11-30",
			documentType: "sales_invoice",
			salesType: "cash",
			lineItems: [{ description: "Goods", quantity: "1", unitPrice: "100.00", vatInclusive: true }],
		},
		{ draftOnly: true },
		"user-a"
	)
	assert.equal(created.primaryDocumentNo, "000001")
	await client.exec("UPDATE sales_invoice SET status = 'posted' WHERE company_id = 'company-a'")
	const posted = (await client.query("SELECT id, status FROM sales_invoice")).rows[0] as {
		id: number
		status: string
	}
	assert.equal(posted.status, "posted")
	await db.insert(salesPayments).values({
		salesInvoiceId: posted.id,
		paymentMethod: "cash",
		amount: "100.00",
	})

	const { PaymentsService } = require("./payments/payments.service.ts") as {
		PaymentsService: new (...args: unknown[]) => {
			list: (input: object, actor: string) => Promise<unknown[]>
			resolveUserCompanyId: (actor: string) => Promise<string>
		}
	}
	const payments = new PaymentsService({}, {})
	payments.resolveUserCompanyId = async () => "company-a"
	const paymentCount = await client.query("SELECT count(*)::int AS n FROM sales_payments")
	assert.equal(Number(paymentCount.rows[0]?.n), 1)
	await payments.list({}, "user-a")

	const { EinvoiceFunctionalService } =
		require("./einvoice-functional/einvoice-functional.service.ts") as {
			EinvoiceFunctionalService: new (invoices: object) => {
				statutoryBook: (input: object, actor: string) => Promise<unknown[]>
			}
		}
	const books = new EinvoiceFunctionalService(invoices)
	assert.deepEqual(
		await books.statutoryBook(
			{ book: "senior_citizen", from: "2026-11-01", to: "2026-11-30" },
			"user-a"
		),
		[]
	)
	await assert.rejects(
		() =>
			invoices.create(
				{
					companyId: "company-a",
					transactionDate: "2026-11-30",
					documentType: "commercial_invoice",
					salesType: "cash",
					lineItems: [
						{ description: "Goods", quantity: "1", unitPrice: "100.00", vatInclusive: true },
					],
				},
				{ draftOnly: true },
				"user-a"
			),
		/database update/
	)

	for (const file of [
		"20261130120000_add_commercial_invoice_document_type.sql",
		"20261130140000_unapplied_receipts.sql",
		"20261130160000_bir_functional_requirements.sql",
	]) {
		await client.exec(
			readFileSync(
				join(__dirname, "../../../../../packages/db/src/migrations", file),
				"utf8"
			).replaceAll("sales_invoices", "sales_invoice")
		)
	}
	forgetSchemaCapability(db)
	const migrated = await schemaCapability(db)
	assert.equal(migrated.birFunctional, true)
	assert.equal(migrated.unappliedReceipts, true)
	assert.equal(migrated.commercialInvoice, true)
	await setup.ensureCompanyForUser("user-a", {
		legalName: "Existing Co Updated",
		eInvoicePermitNo: "EI-9",
		eInvoicePermitIssuedAt: "2026-01-01",
		eInvoicePermitValidUntil: "2027-01-01",
	})
	const withPermit = await setup.listModuleRecords("user-a", "company-profile")
	assert.equal(withPermit.records[0]?.eInvoicePermitNo, "EI-9")
	assert.equal(withPermit.records[0]?.databaseUpdateNotice, "")
	await client.close()
	console.log("ok")
}

main().catch(error => {
	console.error(error)
	process.exit(1)
})
