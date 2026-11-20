import { is, type SQL } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig, PgDialect, PgTable } from "drizzle-orm/pg-core"
import { Pool } from "pg"

import { createDBClient } from "@repo/db/client"
import * as schema from "@repo/db/schema"

import { AccountingOverrideDeleteService } from "./accounting-override-delete.service"
import { DELETE_TABLES, type OverrideDeleteInput } from "./override-delete-graph"
import { assertOverrideDeleteActor, type OverrideDeleteActor } from "./override-delete.auth"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(),
	databaseConnectionOptions: jest.fn(),
}))
jest.mock("./override-delete.auth", () => ({ assertOverrideDeleteActor: jest.fn() }))
// Explicit opt-in, fixed loopback container port, newly-created synthetic database only.
// No DATABASE_URL or project .env is ever read by this test.
const enabled = process.env.OVERRIDE_DELETE_TEST_PORT === "57781"
const integration = enabled ? describe : describe.skip
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
const names = [
	...new Set([
		...DELETE_TABLES,
		"companies",
		"audit_logs",
		"adjustment_documents",
		"final_withholding_events",
		"final_withholding_remittances",
		"tax_computation_records",
		"treasury_bank_transactions",
		"ewt_return_details",
		"bir_report_lines",
		"bir_form_records",
		"transaction_documents",
		"bir_report_runs",
		"ewt_returns",
	]),
]
const tables = (Object.values(schema) as unknown[])
	.filter((value): value is PgTable => is(value, PgTable))
	.filter(table => names.includes(getTableConfig(table).name as (typeof names)[number]))
const actor = {
	id: "synthetic-admin",
	companyId: "synthetic-company",
	sessionId: "synthetic-session",
	name: "Synthetic Admin",
	email: "admin@example.invalid",
	role: "super_administrator",
	isAdmin: true,
} as OverrideDeleteActor
integration("override deletion with real synthetic PostgreSQL", () => {
	let admin: Pool, pool: Pool, service: AccountingOverrideDeleteService, database: string
	beforeAll(async () => {
		admin = new Pool({ host: "127.0.0.1", port: 57781, user: "postgres", database: "postgres" })
		database = `override_delete_engine_${process.pid}_${Date.now()}`
		await admin.query(`CREATE DATABASE ${quote(database)}`)
		pool = new Pool({ host: "127.0.0.1", port: 57781, user: "postgres", database, max: 4 })
		for (const table of tables) {
			const config = getTableConfig(table)
			await pool.query(
				`CREATE TABLE ${quote(config.name)} (${config.columns.map(column => `${quote(column.name)} ${column.enumValues ? "text" : column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}`).join(",")})`
			)
		}
		expect(tables).toHaveLength(names.length)
		for (const table of tables) {
			const config = getTableConfig(table)
			for (const foreign of config.foreignKeys) {
				const ref = foreign.reference(),
					target = getTableConfig(ref.foreignTable).name
				if (!names.includes(target as (typeof names)[number])) continue
				if (
					config.name === "transaction_documents" &&
					ref.columns.some(column => ["invoice_id", "payment_id"].includes(column.name))
				)
					continue
				await pool.query(
					`ALTER TABLE ${quote(config.name)} ADD CONSTRAINT ${quote(foreign.getName())} FOREIGN KEY (${ref.columns.map(column => quote(column.name)).join(",")}) REFERENCES ${quote(target)} (${ref.foreignColumns.map(column => quote(column.name)).join(",")}) ON DELETE ${foreign.onDelete ?? "NO ACTION"}`
				)
			}
		}
		await pool.query(
			`CREATE FUNCTION retain_archive() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'archive immutable'; END $$;CREATE TRIGGER synthetic_archive_guard BEFORE DELETE OR UPDATE ON transaction_documents FOR EACH ROW EXECUTE FUNCTION retain_archive()`
		)
		jest.mocked(createDBClient).mockReturnValue(drizzle({ client: pool }) as never)
		jest.mocked(assertOverrideDeleteActor).mockResolvedValue(actor)
		service = new AccountingOverrideDeleteService()
	}, 20000)
	afterAll(async () => {
		await pool?.end()
		if (database) await admin.query(`DROP DATABASE ${quote(database)}`)
		await admin?.end()
	}, 20000)
	beforeEach(async () => {
		await pool.query(`TRUNCATE ${names.map(quote).join(",")} RESTART IDENTITY CASCADE`)
		await pool.query(
			`INSERT INTO companies(id,legal_name) VALUES ('synthetic-company','Synthetic Company'),('foreign-company','Other Company');INSERT INTO sales_invoice(id,company_id,transaction_no,receipt_no,net_amount,amount_paid,balance_due,status,canonical_journal_entry_id) VALUES (1,'synthetic-company','INV-001','INV-001',100,40,60,'partially_paid',10);INSERT INTO gl_journal_entries(id,company_id,source_module,source_document_type,source_document_id,reference_no) VALUES (10,'synthetic-company','sales-invoice','sales_invoice',1,'INV-001'),(11,'synthetic-company','payments','sales_payment',2,'RC-002');INSERT INTO sales_invoice_line(id,sales_invoice_id,description) VALUES (100,1,'Synthetic service');INSERT INTO sales_payments(id,sales_invoice_id,reference_no,amount,status,canonical_journal_entry_id) VALUES (2,1,'RC-002',40,'posted',11);INSERT INTO gl_journal_entry_lines(id,entry_id,debit_amount,credit_amount) VALUES(20,10,100,0),(21,11,0,40);INSERT INTO looseleaf_source_documents(id,company_id,source_module,source_record_id,journal_kind,canonical_journal_entry_id) VALUES (30,'synthetic-company','sales-invoice','1','sales_book',10),(31,'synthetic-company','payments','2','cash_receipts',11);INSERT INTO journal_batches(id,company_id,source_module,source_document_type,source_record_id,journal_entry_id) VALUES (40,'synthetic-company','sales-invoice','sales_invoice','1',10);INSERT INTO journal_batch_lines(id,batch_id) VALUES(41,40);INSERT INTO journal_batch_audit_events(id,batch_id,action) VALUES(42,40,'synthetic-before-image')`
		)
	})
	const preview = (input: OverrideDeleteInput = { kind: "sales-invoice", id: 1 }) =>
		service.preview(input, actor)
	const execute = async (input: OverrideDeleteInput = { kind: "sales-invoice", id: 1 }) => {
		const result = await preview(input)
		return service.execute(
			{
				...input,
				token: result.token,
				confirmation: result.reference,
				reason: "Mistaken synthetic test record",
			},
			actor
		)
	}
	const count = async (table: string) =>
		Number((await pool.query(`SELECT count(*) FROM ${quote(table)}`)).rows[0].count)
	it("deletes the exact generated chain and audits complete batch history", async () => {
		await pool.query(
			`INSERT INTO sales_invoice(id,company_id,transaction_no) VALUES(9,'foreign-company','FOREIGN-009')`
		)
		await execute()
		for (const table of [
			"sales_invoice_line",
			"sales_payments",
			"gl_journal_entries",
			"gl_journal_entry_lines",
			"looseleaf_source_documents",
			"journal_batches",
			"journal_batch_lines",
			"journal_batch_audit_events",
		])
			expect(await count(table)).toBe(0)
		expect((await pool.query("SELECT id FROM sales_invoice")).rows).toEqual([{ id: 9 }])
		const audit = (await pool.query("SELECT old_values,new_values FROM audit_logs")).rows[0]
		expect(audit.old_values.rows.journal_batch_audit_events[0].action).toBe(
			"synthetic-before-image"
		)
		expect(audit.new_values.reason).toBe("Mistaken synthetic test record")
	})
	it("retains immutable PDF snapshot rows, source identity and bytes after source removal", async () => {
		await pool.query(
			`INSERT INTO transaction_documents(id,company_id,invoice_id,kind,snapshot,storage_key,pdf_bytes) VALUES ('00000000-0000-4000-8000-000000000001','synthetic-company',1,'sales_invoice','{"reference":"INV-001"}','retained.pdf',decode('25504446','hex'))`
		)
		const before = (await pool.query("SELECT * FROM transaction_documents")).rows
		await execute()
		expect((await pool.query("SELECT * FROM transaction_documents")).rows).toEqual(before)
		expect(await count("sales_invoice")).toBe(0)
	})
	it("receipt deletion recalculates surviving invoice and preserves unrelated receipt", async () => {
		await pool.query(
			`INSERT INTO sales_payments(id,sales_invoice_id,reference_no,amount,status) VALUES(3,1,'RC-003',0.01,'posted');UPDATE sales_invoice SET amount_paid=40.01,balance_due=59.99 WHERE id=1`
		)
		await execute({ kind: "receipt", id: 2 })
		expect(
			(await pool.query("SELECT amount_paid,balance_due,status FROM sales_invoice WHERE id=1"))
				.rows[0]
		).toEqual({ amount_paid: "0.01", balance_due: "99.99", status: "partially_paid" })
		expect((await pool.query("SELECT id FROM sales_payments")).rows).toEqual([{ id: 3 }])
		expect((await pool.query("SELECT id FROM gl_journal_entries")).rows).toEqual([{ id: 10 }])
	})
	it("payment deletion reopens only surviving purchase invoice, retaining other voucher and PO", async () => {
		await pool.query(
			`INSERT INTO ap_purchase_orders(id,company_id,po_no,total_amount,amount_paid) VALUES (9,'synthetic-company','PO-009',100,0);INSERT INTO purchase_invoice(id,company_id,invoice_no,purchase_order_id,total_amount,amount_paid,balance_due) VALUES (5,'synthetic-company','PI-005',9,100,60,40);INSERT INTO ap_vouchers(id,company_id,supplier_invoice_id,voucher_no,amount,status) VALUES(6,'synthetic-company',5,'PV-006',40,'paid'),(7,'synthetic-company',5,'PV-007',20,'paid')`
		)
		await execute({ kind: "payment", id: 6 })
		expect(
			(
				await pool.query(
					"SELECT amount_paid,balance_due,payment_status FROM purchase_invoice WHERE id=5"
				)
			).rows[0]
		).toEqual({ amount_paid: "20.00", balance_due: "80.00", payment_status: "for_payment" })
		expect((await pool.query("SELECT id FROM ap_vouchers")).rows).toEqual([{ id: 7 }])
		expect(await count("ap_purchase_orders")).toBe(1)
	})
	it("echoes book request identity but requires the authoritative source reference", async () => {
		const result = await preview({ kind: "book-entry", id: 30 })
		expect(result).toMatchObject({ kind: "book-entry", id: 30, reference: "INV-001" })
		await expect(
			service.execute(
				{
					kind: "book-entry",
					id: 30,
					token: result.token,
					confirmation: "book-entry #30",
					reason: "Synthetic mistaken entry",
				},
				actor
			)
		).rejects.toThrow(/exact record reference/)
		expect(await count("audit_logs")).toBe(0)
	})
	it("rejects a stale preview without deleting or auditing anything", async () => {
		const result = await preview()
		await pool.query("UPDATE sales_invoice_line SET description='changed' WHERE id=100")
		await expect(
			service.execute(
				{
					kind: "sales-invoice",
					id: 1,
					token: result.token,
					confirmation: result.reference,
					reason: "Synthetic mistaken record",
				},
				actor
			)
		).rejects.toThrow(/changed/)
		expect(await count("sales_invoice")).toBe(1)
		expect(await count("audit_logs")).toBe(0)
	})
	it("blocks a foreign-company dependent in a known CASCADE child table", async () => {
		await pool.query(
			`INSERT INTO purchase_invoice(id,company_id,invoice_no) VALUES(5,'synthetic-company','PI-005');INSERT INTO ap_vouchers(id,company_id,supplier_invoice_id,amount,status) VALUES(6,'foreign-company',5,10,'paid')`
		)
		await expect(preview({ kind: "purchase-invoice", id: 5 })).rejects.toThrow(
			/outside the confirmed/
		)
		expect(await count("ap_vouchers")).toBe(1)
		expect(await count("audit_logs")).toBe(0)
	})
	it("blocks foreign-company generated provenance without any source back-pointer", async () => {
		await pool.query(
			`INSERT INTO gl_journal_entries(id,company_id,source_module,source_document_type,source_document_id) VALUES(90,'foreign-company','sales-invoice','sales_invoice',1)`
		)
		await expect(preview()).rejects.toThrow(
			/Generated accounting outside the confirmed deletion graph/
		)
		expect(await count("gl_journal_entries")).toBe(3)
	})
	it.each(["gl_journal_entries", "journal_batches"])(
		"blocks unknown source types in %s rather than leaving generated accounting",
		async table => {
			const column = table === "gl_journal_entries" ? "source_document_id" : "source_record_id"
			await pool.query(
				`INSERT INTO ${quote(table)}(id,company_id,source_module,source_document_type,${quote(column)}) VALUES(90,'synthetic-company','sales-invoice','unreviewed-source-type','1')`
			)
			await expect(preview()).rejects.toThrow(
				/Generated accounting outside the confirmed deletion graph/
			)
			expect(await count("audit_logs")).toBe(0)
		}
	)
	it.each(["sales_returns", "void_transactions"])(
		"blocks foreign original-journal pointer in %s",
		async table => {
			await pool.query(
				`INSERT INTO sales_invoice(id,company_id,transaction_no) VALUES(9,'foreign-company','FOREIGN-009');INSERT INTO ${quote(table)}(id,sales_invoice_id,original_journal_entry_id) VALUES(90,9,10)`
			)
			await expect(preview()).rejects.toThrow(/outside the confirmed deletion graph/)
		}
	)
	it("retains and protects immutable adjustment canonical journal links globally", async () => {
		await pool.query(
			`INSERT INTO sales_invoice(id,company_id,transaction_no) VALUES(9,'foreign-company','FOREIGN-009');INSERT INTO adjustment_documents(id,company_id,original_sales_invoice_id,canonical_journal_entry_id) VALUES(99,'foreign-company',9,10)`
		)
		await expect(preview()).rejects.toThrow(/outside the confirmed deletion graph/)
	})

	it("blocks a foreign report line claiming the selected book without a physical FK", async () => {
		await pool.query(
			`INSERT INTO bir_report_runs(id,company_id) VALUES(90,'foreign-company');INSERT INTO bir_report_lines(id,report_run_id,source_book_record_id) VALUES(91,90,30)`
		)
		await expect(preview()).rejects.toThrow(/outside the confirmed deletion graph/)
	})
	it("blocks a foreign active certificate JSON claim and retains voided history", async () => {
		await pool.query(
			`INSERT INTO bir_form_records(id,company_id,form_type,status,form_data) VALUES(90,'foreign-company','2307','draft','{"direction":"sales","sourceIds":[1]}')`
		)
		await expect(preview()).rejects.toThrow(/2307/)
		await pool.query("UPDATE bir_form_records SET status='voided' WHERE id=90")
		await execute()
		expect(await count("bir_form_records")).toBe(1)
	})

	it("includes queued exception batches by their exact source ownership", async () => {
		await pool.query(
			`INSERT INTO journal_batches(id,company_id,source_module,source_document_type,source_record_id,status) VALUES(45,'synthetic-company','sales-invoice','sales_invoice','1','exception');INSERT INTO journal_batch_audit_events(id,batch_id,action) VALUES(46,45,'synthetic-exception')`
		)
		await execute()
		expect(await count("journal_batches")).toBe(0)
		expect(
			(await pool.query("SELECT old_values FROM audit_logs")).rows[0].old_values.rows
				.journal_batch_audit_events
		).toHaveLength(2)
	})
	it("blocks a foreign legacy canonical pointer even without a physical FK", async () => {
		await pool.query(
			`INSERT INTO sales_invoice(id,company_id,transaction_no,canonical_journal_entry_id) VALUES(9,'foreign-company','FOREIGN-009',10)`
		)
		await expect(preview()).rejects.toThrow(/outside the confirmed deletion graph/)
		expect(await count("sales_invoice")).toBe(2)
	})
	it("blocks a custom UPDATE trigger on a child due for deletion", async () => {
		await pool.query(
			`INSERT INTO sales_returns(id,sales_invoice_id,sales_invoice_line_id) VALUES(80,1,100);CREATE FUNCTION synthetic_child_extension() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN OLD; END $$;CREATE TRIGGER synthetic_child_extension BEFORE UPDATE ON sales_returns FOR EACH ROW EXECUTE FUNCTION synthetic_child_extension()`
		)
		try {
			await expect(preview()).rejects.toThrow(/custom deletion or balance-update trigger/)
			expect(await count("audit_logs")).toBe(0)
		} finally {
			await pool.query(
				"DROP TRIGGER synthetic_child_extension ON sales_returns;DROP FUNCTION synthetic_child_extension()"
			)
		}
	})
	it("blocks unknown FK shapes even when placed in a known child table", async () => {
		await pool.query(
			`ALTER TABLE sales_payments ADD COLUMN synthetic_link integer REFERENCES sales_invoice(id) ON DELETE SET NULL`
		)
		try {
			await expect(preview()).rejects.toThrow(/unsupported database relation/)
		} finally {
			await pool.query("ALTER TABLE sales_payments DROP COLUMN synthetic_link")
		}
		expect(await count("audit_logs")).toBe(0)
	})
	it("rejects old archive source constraints with actionable migration instructions", async () => {
		await pool.query(
			`ALTER TABLE transaction_documents ADD CONSTRAINT synthetic_old_archive_source FOREIGN KEY(invoice_id) REFERENCES sales_invoice(id) ON DELETE RESTRICT;INSERT INTO transaction_documents(id,company_id,invoice_id,kind,snapshot) VALUES('00000000-0000-4000-8000-000000000001','synthetic-company',1,'sales_invoice','{}')`
		)
		try {
			await expect(preview()).rejects.toThrow(/archive-retention migration/)
		} finally {
			await pool.query(
				"ALTER TABLE transaction_documents DROP CONSTRAINT synthetic_old_archive_source"
			)
		}
		expect(await count("transaction_documents")).toBe(1)
	})
	it("rolls back all deleted postings and audit if the final surviving-balance update fails", async () => {
		await pool.query(
			`ALTER TABLE sales_invoice ADD CONSTRAINT synthetic_no_reopen CHECK(status<>'posted')`
		)
		try {
			await expect(execute({ kind: "receipt", id: 2 })).rejects.toThrow(/no records were removed/)
			expect(await count("sales_payments")).toBe(1)
			expect(await count("gl_journal_entries")).toBe(2)
			expect(await count("looseleaf_source_documents")).toBe(2)
			expect(await count("audit_logs")).toBe(0)
		} finally {
			await pool.query("ALTER TABLE sales_invoice DROP CONSTRAINT synthetic_no_reopen")
		}
	})
	it.each(["UPDATE", "DELETE"])(
		"blocks a custom %s trigger before executing any mutation",
		async event => {
			await pool.query(
				`CREATE FUNCTION synthetic_extension() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN OLD; END $$;CREATE TRIGGER synthetic_extension BEFORE ${event} ON sales_invoice FOR EACH ROW EXECUTE FUNCTION synthetic_extension()`
			)
			try {
				await expect(
					preview(
						event === "UPDATE" ? { kind: "receipt", id: 2 } : { kind: "sales-invoice", id: 1 }
					)
				).rejects.toThrow(/custom deletion or balance-update trigger/)
				expect(await count("audit_logs")).toBe(0)
			} finally {
				await pool.query(
					"DROP TRIGGER synthetic_extension ON sales_invoice;DROP FUNCTION synthetic_extension()"
				)
			}
		}
	)
	it("fails immediately while an ordinary financial writer holds the table", async () => {
		const result = await preview()
		const other = await pool.connect()
		await other.query("BEGIN")
		await other.query("UPDATE sales_invoice SET balance_due=balance_due WHERE id=1")
		try {
			await expect(
				service.execute(
					{
						kind: "sales-invoice",
						id: 1,
						token: result.token,
						confirmation: result.reference,
						reason: "Synthetic mistaken record",
					},
					actor
				)
			).rejects.toThrow(/being changed/)
			expect(await count("audit_logs")).toBe(0)
		} finally {
			await other.query("ROLLBACK")
			other.release()
		}
	})
	it("bounds compressed JSON before transferring it to the application", async () => {
		await pool.query(
			`INSERT INTO bir_form_records(id,company_id,form_type,status,form_data) VALUES(90,'synthetic-company','2307','voided',jsonb_build_object('compressed',repeat('a',9*1024*1024)))`
		)
		await expect(preview()).rejects.toThrow(/bounded deletion scan/)
		expect(await count("audit_logs")).toBe(0)
	})
	it("rolls back the audit and first deletion if the total transaction deadline expires", async () => {
		const result = await preview()
		const real = drizzle({ client: pool })
		let now = Date.now()
		const clock = jest.spyOn(Date, "now").mockImplementation(() => now)
		const adapter = {
			transaction: (callback: (tx: unknown) => Promise<unknown>) =>
				real.transaction(async tx =>
					callback({
						execute: async (statement: SQL) => {
							const value = await tx.execute(statement)
							if (new PgDialect().sqlToQuery(statement).sql.startsWith("DELETE FROM")) now += 10001
							return value
						},
						insert: tx.insert.bind(tx),
					})
				),
		}
		jest.mocked(createDBClient).mockReturnValue(adapter as never)
		const boundedService = new AccountingOverrideDeleteService()
		try {
			await expect(
				boundedService.execute(
					{
						kind: "sales-invoice",
						id: 1,
						token: result.token,
						confirmation: result.reference,
						reason: "Synthetic mistaken record",
					},
					actor
				)
			).rejects.toThrow(/short transaction budget/)
			expect(await count("sales_invoice_line")).toBe(1)
			expect(await count("sales_payments")).toBe(1)
			expect(await count("audit_logs")).toBe(0)
		} finally {
			clock.mockRestore()
			jest.mocked(createDBClient).mockReturnValue(real as never)
		}
	})
	it("rechecks live authorization inside both preview and execution transactions", async () => {
		const result = await preview()
		jest.mocked(assertOverrideDeleteActor).mockRejectedValueOnce(new Error("Access revoked"))
		await expect(
			service.execute(
				{
					kind: "sales-invoice",
					id: 1,
					token: result.token,
					confirmation: result.reference,
					reason: "Synthetic mistaken record",
				},
				actor
			)
		).rejects.toThrow("Access revoked")
		expect(await count("sales_invoice")).toBe(1)
		expect(await count("audit_logs")).toBe(0)
	})
})
