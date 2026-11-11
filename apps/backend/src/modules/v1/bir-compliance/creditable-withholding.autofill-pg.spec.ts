import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import {
	apSupplierInvoiceLines,
	apSupplierInvoices,
	salesInvoiceLines,
	salesInvoices,
	taxTypes,
} from "@repo/db/schema"

import { CreditableWithholdingService } from "./creditable-withholding.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
}))

// Opt-in disposable Unix-socket PostgreSQL only; no application database URL is read.
const postgresBin = process.env.CWT_AUTOFILL_TEST_POSTGRES_BIN
const integration = postgresBin ? describe : describe.skip
const tables = [
	taxTypes,
	salesInvoices,
	salesInvoiceLines,
	apSupplierInvoices,
	apSupplierInvoiceLines,
]
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`

integration("2307 automatic source classifications against PostgreSQL", () => {
	let directory: string, pool: Pool, target: any
	let started = false
	const run = (command: string, args: string[]) => {
		const result = spawnSync(join(postgresBin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
	}
	beforeAll(async () => {
		directory = mkdtempSync(join(realpathSync(tmpdir()), "cwt-autofill-"))
		run("initdb", ["-D", join(directory, "data"), "-A", "trust", "--no-locale", "-U", "postgres"])
		run("pg_ctl", [
			"-D",
			join(directory, "data"),
			"-l",
			join(directory, "postgres.log"),
			"-o",
			`-F -k ${directory} -c listen_addresses=''`,
			"-w",
			"start",
		])
		started = true
		pool = new Pool({ host: directory, user: "postgres", database: "postgres" })
		for (const table of tables) {
			const config = getTableConfig(table as PgTable)
			await pool.query(
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(column => `${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		target = Object.create(CreditableWithholdingService.prototype)
		target.db = drizzle({ client: pool })
		await pool.query(
			"INSERT INTO tax_types(id,code,name,rate) VALUES (1,'WI010','Recorded EWT',99),(2,'VAT','Ordinary VAT',12),(3,'WV010','Recorded creditable VAT withholding',99)"
		)
	}, 30000)
	afterAll(async () => {
		try {
			await pool?.end()
		} finally {
			try {
				if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
			} finally {
				if (directory) rmSync(directory, { recursive: true, force: true })
			}
		}
	}, 30000)
	it("reads only owned explicit sales tax classifications and exact VAT-exclusive source bases", async () => {
		await pool.query(
			"INSERT INTO sales_invoice(id,company_id) VALUES (1,'company-a'),(2,'company-b')"
		)
		await pool.query(`INSERT INTO sales_invoice_line(id,sales_invoice_id,line_no,filing_tax_type_id,description,net_amount,vat_inclusive,output_vat_amount)
		 VALUES (1,1,1,1,'VAT-inclusive income',1120,true,120),(2,1,2,1,'VAT-exclusive income',1000,false,120),(3,1,3,2,'Ordinary VAT classification',1120,true,120),(4,2,1,1,'Foreign source',9999,true,0)`)
		const rows = await target.sourceTaxMappings("company-a", { direction: "sales" }, [
			{ id: 1 },
			{ id: 2 },
		])
		expect(rows).toEqual([
			{ sourceId: 1, atc: "WI010", taxBase: "1000.00", incomePayment: "VAT-inclusive income" },
			{ sourceId: 1, atc: "WI010", taxBase: "1000.00", incomePayment: "VAT-exclusive income" },
			{ sourceId: 1, atc: "VAT", taxBase: "1000.00", incomePayment: "Ordinary VAT classification" },
		])
	})
	it("uses purchase line/header recorded ATCs and leaves actual withholding absent without consulting rates", async () => {
		await pool.query(
			"INSERT INTO purchase_invoice(id,company_id,atc) VALUES (11,'company-a','WC010'),(12,'company-b','WI010'),(13,'company-a',NULL)"
		)
		await pool.query(`INSERT INTO purchase_invoice_line(id,supplier_invoice_id,line_no,atc,filing_tax_type_id,description,line_total,tax_amount)
		 VALUES (11,11,1,'WI010',2,'Explicit line ATC',1120,120),(12,11,2,NULL,NULL,'Legacy header ATC',2240,240),(13,12,1,'WI010',NULL,'Foreign source',9999,0),(14,13,1,NULL,3,'Explicit filing classification',1120,120)`)
		expect(
			await target.sourceTaxMappings("company-a", { direction: "purchases" }, [
				{ id: 11 },
				{ id: 12 },
				{ id: 13 },
			])
		).toEqual([
			{ sourceId: 11, atc: "WI010", taxBase: "1000.00", incomePayment: "Explicit line ATC" },
			{ sourceId: 11, atc: "WC010", taxBase: "2000.00", incomePayment: "Legacy header ATC" },
			{
				sourceId: 13,
				atc: "WV010",
				taxBase: "1000.00",
				incomePayment: "Explicit filing classification",
			},
		])
	})
})
