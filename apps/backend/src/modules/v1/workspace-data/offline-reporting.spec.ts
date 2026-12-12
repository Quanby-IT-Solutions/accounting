import { execFileSync } from "node:child_process"
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { InvoiceReportsService } from "@/modules/v1/invoice-reports/invoice-reports.service"
import { PaymentsService } from "@/modules/v1/payments/payments.service"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

import { OfflineService } from "./offline"

let mockDb: ReturnType<typeof drizzle>
jest.mock("@repo/db/client", () => ({ createDBClient: () => mockDb }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))

function currentSchema(workspace: string) {
	const directory = mkdtempSync(join(tmpdir(), "quanby-offline-reporting-"))
	try {
		const file = join(directory, "schema.sql")
		const out = openSync(file, "w")
		try {
			execFileSync(
				"pnpm",
				[
					"-s",
					"--filter",
					"@repo/db",
					"exec",
					"drizzle-kit",
					"export",
					"--dialect",
					"postgresql",
					"--schema",
					"src/schema.ts",
				],
				{ cwd: workspace, stdio: ["ignore", out, "pipe"] }
			)
		} finally {
			closeSync(out)
		}
		return readFileSync(file, "utf8")
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}

// PGlite loads its WebAssembly assets using dynamic import inside Jest's VM.
const integration = /(?:^|\s)--experimental-vm-modules(?:\s|$)/.test(process.env.NODE_OPTIONS ?? "")
	? it
	: it.skip

integration(
	"retains a mobile invoice once on reconnect and includes it in sales after posting",
	async () => {
		const postgres = new PGlite()
		try {
			mockDb = drizzle({ client: postgres })
			const workspace = resolve(__dirname, "../../../../../..")
			const numberedInvoices = readFileSync(
				join(
					workspace,
					"packages/db/src/migrations/20261105140000_historical_transaction_capture.sql"
				),
				"utf8"
			)
			const documentNumberFunction = numberedInvoices.match(
				/^CREATE OR REPLACE FUNCTION accounting_document_number_key\(value text\) RETURNS text\s+LANGUAGE sql IMMUTABLE PARALLEL SAFE AS \$\$[\s\S]*?\$\$;/m
			)?.[0]
			if (!documentNumberFunction)
				throw new Error("Missing document number function in invoice migration")
			await postgres.exec(documentNumberFunction)
			await postgres.exec(currentSchema(workspace))
			await postgres.exec(`
			INSERT INTO companies (id, legal_name, trade_name, tin, rdo_code,
				bir_certificate_of_registration_no, business_address, registered_email, registered_phone,
				business_tax_regime, status)
			VALUES ('fixture', 'Offline Fixture Seller', 'Fixture Seller', '000000000', '001',
				'FIXTURE', 'Fixture Address', 'seller@example.test', '0000', 'non_vat', 'active');
			INSERT INTO branches (id, company_id, code, name, address, rdo_code, permit_to_use_no, is_head_office)
			VALUES (1, 'fixture', '000', 'Head Office', 'Fixture Address', '001', 'FIXTURE', true);
			INSERT INTO users (id, company_id, branch_id, email, name)
			VALUES ('fixture-user', 'fixture', 1, 'operator@example.test', 'Fixture Operator');
			INSERT INTO customers (id, company_id, customer_no, name, tin, email, phone, address, ar_status)
			VALUES (1, 'fixture', 'BUYER-1', 'Fixture Buyer', '', '', '', 'Buyer Address', 'good_standing');
			INSERT INTO document_series (company_id, document_type, prefix, end_no, is_vat)
			VALUES ('fixture', 'sales_invoice', '', 1000, false);
			INSERT INTO chart_of_accounts (company_id, account_code, account_name, account_type, normal_balance)
			VALUES ('fixture', '1100', 'Accounts receivable', 'asset', 'debit'),
				('fixture', '4000', 'Sales', 'income', 'credit');
			INSERT INTO tax_configurations (id, company_id, code, name, tax_type)
			VALUES (1, 'fixture', 'NON-VAT', 'Non-VAT', 'non_vat');
			INSERT INTO gl_currencies (currency_code, name, is_base) VALUES ('PHP', 'Philippine peso', true);
		`)
			const archive = new DocumentArchiveService({} as never)
			jest.spyOn(archive, "ensurePostedInvoicePdf").mockResolvedValue(undefined)
			const canonical = new CanonicalPostingService()
			const invoices = new SalesInvoiceOfficialReceiptService(
				canonical,
				new PaymentsService(canonical, archive),
				archive
			)
			const offline = new OfflineService(invoices)
			const reports = new InvoiceReportsService()
			const session = { user: { id: "fixture-user" } }
			const mutationId = "7cae91ef-4ab0-40bb-8796-b47adbdcca14"
			const capturedAt = "2026-07-22T02:30:45.123Z"
			const offlineReference = formatOfflineInvoiceReference(capturedAt, mutationId)
			const operation = {
				companyId: "fixture",
				mutationId,
				kind: "sales-draft",
				createdAt: capturedAt,
				offlineReference,
				payload: {
					companyId: "fixture",
					branchId: 1,
					customerId: 1,
					documentType: "sales_invoice",
					salesType: "credit",
					transactionDate: "2026-07-22",
					lineItems: [
						{ description: "Offline item", quantity: "2", unitPrice: "50", taxConfigId: 1 },
					],
				},
			}
			const actor = {
				id: session.user.id,
				companyId: "fixture",
				name: "Fixture Operator",
				email: "operator@example.test",
				role: "super_administrator" as const,
				isAdmin: true,
				isSuspended: false,
				lockedAt: null,
				mustChangePassword: false,
				workspaceBranchId: 1,
			}
			await runWorkspaceContext(async () => {
				bindWorkspaceActor(actor, actor, "fixture-session")
				const acknowledgement = await offline.sync(session, operation)
				expect(acknowledgement).toMatchObject({
					mutationId,
					offlineReference,
					offlineCreatedAt: capturedAt,
					referenceNo: "000001",
				})
				const replay = new OfflineService(invoices)
				expect(await replay.sync(session, operation)).toEqual(acknowledgement)
				const invoiceId = Number(acknowledgement.recordId)
				const saved = await invoices.get(invoiceId, session.user.id)
				const draftDay = saved.transactionDate
				if (!draftDay) throw new Error("The synced draft did not retain its transaction day")
				expect(saved).toMatchObject({
					status: "draft",
					offlineReference,
					offlineCreatedAt: capturedAt,
				})
				const draft = await reports.overview(
					{ from: draftDay, to: draftDay, branchId: 1 },
					session.user.id
				)
				expect(draft.totals).toMatchObject({
					recordCount: 1,
					draftCount: 1,
					issuedCount: 0,
					netInvoiced: "0.00",
				})
				const issued = await invoices.post(invoiceId, session.user.id)
				await invoices.post(invoiceId, session.user.id)
				expect(await replay.sync(session, operation)).toEqual(acknowledgement)
				const issueDay = issued.transactionDate
				if (!issueDay) throw new Error("The posted invoice did not retain its issuance day")
				const posted = await reports.overview(
					{ from: issueDay, to: issueDay, branchId: 1 },
					session.user.id
				)
				expect(posted.totals).toMatchObject({
					recordCount: 1,
					draftCount: 0,
					issuedCount: 1,
					netInvoiced: "100.00",
				})
				expect(posted.rows[0]).toMatchObject({
					id: invoiceId,
					invoiceNo: "000001",
					includedInTotals: true,
				})
				expect(
					(
						await postgres.query(
							`
					SELECT
						(SELECT count(*)::int FROM gam_page_collections WHERE module_key='offline-sync-receipts') AS receipts,
						(SELECT count(*)::int FROM gl_journal_entries WHERE source_module='sales-invoice') AS journals,
						(SELECT count(*)::int FROM looseleaf_source_documents WHERE journal_kind='sales_book') AS sales_book_rows,
						(SELECT count(*)::int FROM transaction_documents WHERE event='invoice_posted'
							AND snapshot->'receipt'->>'offlineReference' = $1) AS issued_snapshots
				`,
							[offlineReference]
						)
					).rows[0]
				).toEqual({ receipts: 1, journals: 1, sales_book_rows: 1, issued_snapshots: 1 })
			})
		} finally {
			await postgres.close()
		}
	},
	30_000
)
