import { execFileSync } from "node:child_process"
import { PgDialect } from "drizzle-orm/pg-core"

import { birMonitoringReportQuery } from "./bir-monitoring.query"

it("reads local VAT from the original issued archive for the same taxpayer and branch", () => {
	const query = new PgDialect().sqlToQuery(
		birMonitoringReportQuery({ companyId: "seller", year: 2026, kind: "invoices", page: 1 })
	)
	const localVat = {
		remittance: "buyer_withholding",
		taxableSales: "100.00",
		vatAmount: "12.00",
		grossTransactionValue: "112.00",
		amountDueToSeller: "98.00",
	}
	const results = execFileSync(
		process.execPath,
		[
			"--input-type=module",
			"--eval",
			`
				import { readFileSync } from "node:fs"
				import { PGlite } from "@electric-sql/pglite"
				const { query, localVat } = JSON.parse(readFileSync(0, "utf8"))
				const db = new PGlite()
				try {
					await db.exec(\`
						CREATE TABLE sales_invoice (
							id int, company_id text, branch_id int, transaction_date timestamp,
							invoice_no text, receipt_no text, status text, document_type text,
							net_amount numeric, gross_amount numeric, discount_amount numeric,
							vatable_amount numeric, vat_exempt_amount numeric, zero_rated_amount numeric,
							output_vat_amount numeric, withholding_tax numeric, record_origin text
						);
						CREATE TABLE transaction_documents (
							id int, document_number text, status text, storage_key text, byte_size int,
							pdf_sha256 text, snapshot jsonb, company_id text, invoice_id int, kind text,
							event text, payment_id int, created_at timestamp
						);
						INSERT INTO sales_invoice VALUES
							(1, 'seller', 2, '2026-12-01', 'VAT-LOCAL', 'VAT-LOCAL', 'posted', 'sales_invoice',
							 100.00, 100.00, 0.00, 100.00, 0.00, 0.00, 0.00, 2.00, 'system_issued'),
							(2, 'seller', 2, '2026-12-02', 'VAT-ORDINARY', 'VAT-ORDINARY', 'posted', 'sales_invoice',
							 112.00, 100.00, 0.00, 100.00, 0.00, 0.00, 12.00, 0.00, 'system_issued');
					\`)
					const archive = (documentNo, invoiceId, branchId, vatOnLocalSales) => ({
						version: 1, receipt: { companyId: "seller", documentNo, vatOnLocalSales },
						sourceIdentity: { companyId: "seller", invoiceId, branchId },
					})
					for (const [id, number, invoice, branch, evidence] of [
						[1, "VAT-LOCAL", 1, 2, localVat],
						[2, "VAT-ORDINARY", 2, 9, localVat],
					]) {
						await db.query(
							"INSERT INTO transaction_documents VALUES ($1, $2, 'pending', null, null, null, $3, 'seller', $4, 'invoice', 'invoice_posted', null, '2026-12-02')",
							[id, number, JSON.stringify(archive(number, invoice, branch, evidence)), invoice]
						)
					}
					const { rows } = await db.query(query.sql, query.params)
					process.stdout.write(JSON.stringify(rows))
				} finally {
					await db.close()
				}
			`,
		],
		{ input: JSON.stringify({ query, localVat }), encoding: "utf8" }
	)
	const rows = JSON.parse(results)
	expect(rows).toEqual([
		expect.objectContaining({
			id: "2",
			salesData: expect.objectContaining({ grossAmount: "100.00", outputVat: "12.00" }),
		}),
		expect.objectContaining({
			id: "1",
			salesData: expect.objectContaining({
				grossAmount: "100.00",
				outputVat: "0.00",
				vatOnLocalSales: localVat,
			}),
		}),
	])
	expect(rows[0].salesData).not.toHaveProperty("vatOnLocalSales")
})
