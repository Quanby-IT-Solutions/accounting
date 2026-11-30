import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"

function adaptInvoiceTableSql(source: string) {
	return source
		.replace(/\bsales_invoices\b/g, "sales_invoice")
		.replace(/\bsales_invoice_lines\b/g, "sales_invoice_line")
}

const BASE = readFileSync(join(__dirname, "../schema-capability.pglite.sql"), "utf8").replace(
	"'voided', 'refunded', 'cancelled'",
	"'voided', 'cancelled'"
)

function install(require: NodeRequire, specifier: string, exports: object) {
	const filename = require.resolve(specifier)
	require.cache[filename] = { id: filename, filename, loaded: true, exports } as NodeModule
}

async function main() {
	const { PGlite } = await import("@electric-sql/pglite")
	const client = new PGlite()
	await client.exec(BASE)
	const migrationsDir = join(__dirname, "../../../../../../packages/db/src/migrations")
	const applied: string[] = []
	const skipped: string[] = []
	for (const file of readdirSync(migrationsDir)
		.filter(name => name.endsWith(".sql"))
		.sort()) {
		if (file < "202608" || file.includes("retire_legacy_user_type")) continue
		if (file.startsWith("20261130223000")) {
			await client.exec(`
				CREATE TABLE IF NOT EXISTS branches (
					id serial PRIMARY KEY,
					company_id text NOT NULL,
					code text NOT NULL,
					name text NOT NULL,
					address text NOT NULL DEFAULT '',
					rdo_code text NOT NULL DEFAULT '',
					permit_to_use_no text NOT NULL DEFAULT '',
					is_head_office boolean NOT NULL DEFAULT false,
					is_active boolean NOT NULL DEFAULT true,
					status text NOT NULL DEFAULT 'active'
				);
				CREATE TABLE IF NOT EXISTS document_series (
					id serial PRIMARY KEY,
					company_id text NOT NULL,
					document_type text NOT NULL,
					prefix text NOT NULL DEFAULT '',
					start_no bigint NOT NULL DEFAULT 1,
					next_no bigint NOT NULL DEFAULT 1,
					end_no bigint NOT NULL DEFAULT 999999999,
					is_primary boolean NOT NULL DEFAULT true,
					is_active boolean NOT NULL DEFAULT true,
					updated_at timestamp NOT NULL DEFAULT now()
				);
				CREATE TABLE IF NOT EXISTS branch_document_series (id serial PRIMARY KEY);
				CREATE TABLE IF NOT EXISTS offline_number_blocks (id serial PRIMARY KEY);
			`)
		}
		try {
			await client.exec("BEGIN")
			await client.exec(adaptInvoiceTableSql(readFileSync(join(migrationsDir, file), "utf8")))
			await client.exec("COMMIT")
			applied.push(file)
		} catch (error) {
			await client.exec("ROLLBACK")
			const message = error instanceof Error ? error.message.split("\n")[0] : String(error)
			skipped.push(`${file}: ${message}`)
		}
	}

	let enumError = ""
	try {
		await client.query(
			"SELECT id FROM sales_invoice WHERE status IN ('posted', 'paid', 'partially_paid', 'refunded', 'voided')"
		)
	} catch (error) {
		enumError = error instanceof Error ? error.message : String(error)
	}
	assert.match(enumError, /invalid input value for enum transaction_status: "refunded"/)
	const seriesColumn = await client.query(
		"SELECT column_name FROM information_schema.columns WHERE table_name = 'sales_invoice' AND column_name = 'series_branch_code'"
	)
	assert.equal(seriesColumn.rows.length, 1)

	await client.exec(`
		INSERT INTO companies (id, legal_name, trade_name, tin)
		VALUES ('company-a', 'Quanby Solutions Inc.', 'Quanby', '123-456-789-00052');
		INSERT INTO customers (company_id, name, tin)
		VALUES ('company-a', 'Walk-in', '000-000-000-00000');
		INSERT INTO sales_invoice (
			company_id, customer_id, invoice_no, receipt_no, transaction_no, transaction_date, status,
			gross_amount, vatable_amount, vat_exempt_amount, output_vat_amount, net_amount,
			sc_pwd_discount, beneficiary_id_type, beneficiary_id_no, discount_beneficiary_name,
			statutory_discount_breakdown
		) VALUES
			('company-a', 1, '000000000052', '000000000052', 'T52', '2026-12-01', 'posted', 1120, 0, 1000, 0, 800, 200, 'senior_citizen', 'OSCA-52', 'SC', NULL),
			('company-a', 1, '000000000053', '000000000053', 'T53', '2026-12-01', 'posted', 1120, 0, 1000, 0, 800, 0, NULL, NULL, 'PWD', '[{"beneficiaryType":"pwd","discountAmount":"200.00"}]'),
			('company-a', 1, '000000000054', '000000000054', 'T54', '2026-12-01', 'posted', 1120, 1000, 0, 120, 920, 200, 'national_athlete_coach', 'PSC-54', 'NAAC', NULL),
			('company-a', 1, '000000000055', '000000000055', 'T55', '2026-12-01', 'posted', 1120, 0, 1000, 0, 900, 100, 'solo_parent', 'SP-55', 'SP', NULL),
			('company-a', 1, '000000000056', '000000000056', 'T56', '2026-12-01', 'posted', 1120, 0, 1000, 0, 800, 200, 'medal_of_valor_awardee', 'MOV-56', 'MOV', NULL);
		CREATE TABLE IF NOT EXISTS sales_discounts (
			id serial PRIMARY KEY,
			sales_invoice_id integer NOT NULL,
			discount_type text NOT NULL,
			amount numeric(16,2) NOT NULL DEFAULT 0
		);
	`)

	const db = drizzle({
		client: {
			query: async (input: unknown, params?: unknown[]) => {
				const query =
					typeof input === "string"
						? { text: input, values: params }
						: (input as {
								text: string
								values?: unknown[]
								rowMode?: string
							})
				const result = await client.query(query.text, (query.values ?? params) as never[])
				const rows = (Array.isArray(result) ? result : (result.rows ?? [])) as Array<
					Record<string, unknown>
				>
				return {
					rows: query.rowMode === "array" ? rows.map(row => Object.values(row)) : rows,
				}
			},
		},
	} as never)
	const require = createRequire(__filename)
	install(require, "@repo/db/client", { createDBClient: () => db })
	install(require, "@/common/security/actor-policy", {
		requireCompanyActor: async () => ({
			id: "user-a",
			companyId: "company-a",
			workspaceRole: "administrator",
		}),
		canWriteCompanyAccounting: () => true,
	})
	const { SalesSummaryService } = require("./sales-summary.service.ts") as {
		SalesSummaryService: new () => {
			statutoryBook: (
				actorId: string,
				input: { book: string; from?: string; to?: string }
			) => Promise<Array<{ invoiceNo: string }>>
			salesSummary: (
				actorId: string,
				input: { from: string; to: string },
				mode: "read" | "write"
			) => Promise<{
				beginningSiNo: string | null
				endingSiNo: string | null
				transactionCount: number
				seniorCitizenDiscount: string
				pwdDiscount: string
				naacDiscount: string
				soloParentDiscount: string
				movDiscount: string
				companyName: string
			}>
		}
	}
	const service = new SalesSummaryService()
	const day = { from: "2026-12-01", to: "2026-12-01" }
	for (const book of ["senior_citizen", "pwd", "national_athlete_coach", "solo_parent", "mov"]) {
		const rows = await service.statutoryBook("user-a", { book, ...day })
		assert.deepEqual(
			rows.map(row => row.invoiceNo),
			[
				book === "senior_citizen"
					? "000000000052"
					: book === "pwd"
						? "000000000053"
						: book === "national_athlete_coach"
							? "000000000054"
							: book === "solo_parent"
								? "000000000055"
								: "000000000056",
			],
			book
		)
	}
	const reading = await service.salesSummary("user-a", day, "read")
	assert.equal(reading.companyName, "Quanby Solutions Inc.")
	assert.equal(reading.beginningSiNo, "000000000052")
	assert.equal(reading.endingSiNo, "000000000056")
	assert.equal(reading.transactionCount, 5)
	assert.equal(reading.seniorCitizenDiscount, "200.00")
	assert.equal(reading.pwdDiscount, "200.00")
	assert.equal(reading.naacDiscount, "200.00")
	assert.equal(reading.soloParentDiscount, "100.00")
	assert.equal(reading.movDiscount, "200.00")
	console.log(
		`applied ${applied.length} migrations; ${skipped.length} could not run on this fixture`
	)
	console.log("books ok")
	await client.close()
}

main().catch(error => {
	console.error(error)
	process.exit(1)
})
