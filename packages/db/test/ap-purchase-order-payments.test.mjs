import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import pg from "pg"

test(
	"AP purchase-order payment migration is repeatable, preserves old vouchers and enforces one real source",
	{ skip: !process.env.AP_PURCHASE_TEST_POSTGRES_BIN },
	async () => {
		const bin = process.env.AP_PURCHASE_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(realpathSync(tmpdir()), "ap-order-migration-"))
		let client,
			started = false
		const run = (command, args) => {
			const result = spawnSync(join(bin, command), args, { encoding: "utf8" })
			assert.equal(result.status, 0, result.stderr || result.stdout)
		}
		try {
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
			client = new pg.Client({ host: directory, user: "postgres", database: "postgres" })
			await client.connect()
			await client.query(`CREATE TYPE ap_invoice_payment_status AS ENUM ('for_payment','paid');
		CREATE TABLE chart_of_accounts(id integer PRIMARY KEY);
		CREATE TABLE ap_purchase_orders(id integer PRIMARY KEY,total_amount numeric(16,2) NOT NULL);
		CREATE TABLE ap_purchase_order_lines(id integer PRIMARY KEY);
		CREATE TABLE ap_vouchers(id serial PRIMARY KEY,supplier_invoice_id integer NOT NULL,amount numeric(16,2));
		INSERT INTO chart_of_accounts VALUES(12);
		INSERT INTO ap_purchase_orders VALUES(1,1120);
		INSERT INTO ap_vouchers(supplier_invoice_id,amount) VALUES(7,100);`)
			const migration = readFileSync(
				new URL("../src/migrations/20261111120000_ap_purchase_order_payments.sql", import.meta.url),
				"utf8"
			)
			await client.query(migration)
			const order = (await client.query("SELECT * FROM ap_purchase_orders WHERE id=1")).rows[0]
			assert.equal(order.balance_due, "1120.00")
			assert.equal(order.amount_paid, "0.00")
			assert.equal(order.payment_status, "for_payment")
			assert.equal(
				(await client.query("SELECT supplier_invoice_id FROM ap_vouchers WHERE id=1")).rows[0]
					.supplier_invoice_id,
				7
			)
			await client.query(
				"UPDATE ap_purchase_orders SET amount_paid=100,balance_due=1020 WHERE id=1"
			)
			await client.query(
				"INSERT INTO ap_vouchers(purchase_order_id,supplier_advance_account_id,amount) VALUES(1,12,100)"
			)
			await client.query(migration)
			assert.equal(
				(await client.query("SELECT balance_due FROM ap_purchase_orders WHERE id=1")).rows[0]
					.balance_due,
				"1020.00"
			)
			assert.equal((await client.query("SELECT count(*)::int AS n FROM ap_vouchers")).rows[0].n, 2)
			await assert.rejects(client.query("INSERT INTO ap_vouchers(amount) VALUES(1)"), {
				code: "23514",
			})
			await assert.rejects(
				client.query(
					"INSERT INTO ap_vouchers(supplier_invoice_id,purchase_order_id,amount) VALUES(7,1,1)"
				),
				{ code: "23514" }
			)
			await assert.rejects(
				client.query("INSERT INTO ap_vouchers(purchase_order_id,amount) VALUES(99,1)"),
				{ code: "23503" }
			)
			await assert.rejects(client.query("DELETE FROM ap_purchase_orders WHERE id=1"), {
				code: "23503",
			})
			await assert.rejects(client.query("DELETE FROM chart_of_accounts WHERE id=12"), {
				code: "23503",
			})
			const indexes = (
				await client.query("SELECT indexname FROM pg_indexes WHERE tablename='ap_vouchers'")
			).rows.map(row => row.indexname)
			assert.ok(indexes.includes("ap_vouchers_purchase_order_idx"))
			assert.ok(indexes.includes("ap_vouchers_supplier_advance_account_idx"))
		} finally {
			await client?.end()
			if (started) run("pg_ctl", ["-D", join(directory, "data"), "-m", "immediate", "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
