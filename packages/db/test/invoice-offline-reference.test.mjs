import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import net from "node:net"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path"
import test from "node:test"
import pg from "pg"

const prefix = "invoice-offline-reference-postgres-"
const bin =
	process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : "/usr/lib/postgresql/18/bin"
const binary = name => join(bin, `${name}${process.platform === "win32" ? ".exe" : ""}`)
const available = ["initdb", "pg_ctl"].every(name => existsSync(binary(name)))

async function unusedLoopbackPort() {
	const server = net.createServer()
	await new Promise((resolve, reject) => {
		server.once("error", reject)
		server.listen({ host: "127.0.0.1", port: 0 }, resolve)
	})
	const address = server.address()
	assert.ok(address && typeof address !== "string")
	const port = address.port
	await new Promise((resolve, reject) => server.close(error => (error ? reject(error) : resolve())))
	return port
}

test(
	"offline-reference migration preserves legacy invoices and validates provenance in private PostgreSQL",
	{
		skip: available ? false : "PostgreSQL 18 native test binaries are unavailable",
		timeout: 120_000,
	},
	async t => {
		const temporaryRoot = realpathSync(tmpdir())
		const directory = realpathSync(await mkdtemp(join(temporaryRoot, prefix)))
		const data = join(directory, "data")
		const log = join(directory, "postgres.log")
		const port = await unusedLoopbackPort()
		let client
		let started = false
		const run = (name, args) =>
			new Promise((resolve, reject) => {
				// Server descendants must never inherit pipes that can keep Node alive on Windows.
				const child = spawn(binary(name), args, { windowsHide: true, stdio: "ignore" })
				const timeout = setTimeout(() => {
					child.kill()
					reject(new Error(`${name} timed out`))
				}, 45_000)
				child.once("error", error => {
					clearTimeout(timeout)
					reject(error)
				})
				child.once("exit", code => {
					clearTimeout(timeout)
					if (code === 0) resolve()
					else reject(new Error(`${name} exited with code ${code}; private log: ${log}`))
				})
			})
		const assertPrivateDirectory = () => {
			const target = realpathSync(directory)
			const inside = relative(temporaryRoot, target)
			assert.equal(target, directory)
			assert.equal(dirname(target), temporaryRoot)
			assert.ok(inside && !isAbsolute(inside) && !inside.startsWith(".."))
			assert.ok(basename(target).startsWith(prefix))
			assert.equal(resolve(data), join(target, "data"))
		}
		t.after(async () => {
			if (client) await client.end()
			assertPrivateDirectory()
			if (started || existsSync(join(data, "postmaster.pid"))) {
				await run("pg_ctl", ["-D", data, "-m", "fast", "-w", "-t", "30", "stop"])
			}
			assert.ok(
				!existsSync(join(data, "postmaster.pid")),
				"owned private PostgreSQL must be stopped"
			)
			assertPrivateDirectory()
			await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
			assert.ok(!existsSync(directory), "owned private cluster directory must be removed")
		})
		// No application modules, dotenv files, build output or application DB URLs are loaded.
		await run("initdb", ["-D", data, "-A", "trust", "--no-locale", "-E", "UTF8", "-U", "postgres"])
		await run("pg_ctl", [
			"-D",
			data,
			"-l",
			log,
			"-w",
			"-t",
			"30",
			"start",
			"-o",
			`-h 127.0.0.1 -p ${port} -F -c max_connections=5`,
		])
		started = true
		client = new pg.Client({
			host: "127.0.0.1",
			port,
			database: "postgres",
			user: "postgres",
			password: "",
			ssl: false,
			options: "-c search_path=public -c timezone=UTC",
			application_name: "invoice-offline-reference-private-test",
			connectionTimeoutMillis: 10_000,
			query_timeout: 10_000,
		})
		await client.connect()
		const identity = (
			await client.query(
				"SELECT current_setting('data_directory') AS directory, host(inet_server_addr()) AS host, inet_server_port() AS port"
			)
		).rows[0]
		assert.equal(realpathSync(identity.directory), realpathSync(data))
		assert.equal(identity.host, "127.0.0.1")
		assert.equal(identity.port, port)
		await client.query(`CREATE TABLE public.sales_invoice (
		id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
		company_id text NOT NULL,
		invoice_no text,
		net_amount numeric(16,2) NOT NULL DEFAULT 0,
		created_at timestamptz NOT NULL DEFAULT '2026-11-28T00:00:00Z'
	)`)
		await client.query(
			"INSERT INTO sales_invoice(company_id,invoice_no,net_amount) VALUES('company-a','000042',1120.00)"
		)
		const legacyQuery =
			"SELECT id,company_id,invoice_no,net_amount,created_at::text,xmin::text,ctid::text FROM sales_invoice WHERE id=1"
		const before = (await client.query(legacyQuery)).rows[0]
		const migration = await readFile(
			new URL("../src/migrations/20261128140000_invoice_offline_reference.sql", import.meta.url),
			"utf8"
		)
		await client.query(migration)
		await client.query(migration)
		await t.test(
			"applies twice without rewriting existing rows, invoice numbers, money or server creation time",
			async () => {
				assert.deepEqual((await client.query(legacyQuery)).rows[0], before)
				assert.deepEqual(
					(
						await client.query(
							"SELECT offline_reference,offline_created_at FROM sales_invoice WHERE id=1"
						)
					).rows[0],
					{ offline_reference: null, offline_created_at: null }
				)
			}
		)
		await t.test(
			"adds nullable fields without defaults and keeps the reference separate from official invoice numbers",
			async () => {
				const columns = (
					await client.query(
						"SELECT column_name,is_nullable,column_default,udt_name FROM information_schema.columns WHERE table_schema='public' AND table_name='sales_invoice' AND column_name IN ('offline_reference','offline_created_at') ORDER BY column_name"
					)
				).rows
				assert.deepEqual(columns, [
					{
						column_name: "offline_created_at",
						is_nullable: "YES",
						column_default: null,
						udt_name: "timestamptz",
					},
					{
						column_name: "offline_reference",
						is_nullable: "YES",
						column_default: null,
						udt_name: "text",
					},
				])
			}
		)
		const ref = suffix =>
			`OFF-20261128-080000123-${suffix.toString(16).toUpperCase().padStart(32, "0")}`
		const stamp = "2026-11-28T00:00:00.123Z"
		const insert = (reference, capturedAt, companyId = "company-a") =>
			client.query(
				"INSERT INTO sales_invoice(company_id,invoice_no,net_amount,offline_reference,offline_created_at) VALUES($1,'000099',1120,$2,$3) RETURNING id,offline_reference,offline_created_at,invoice_no",
				[companyId, reference, capturedAt]
			)
		await t.test(
			"permits multiple legacy/online invoices with both provenance fields NULL",
			async () => {
				await insert(null, null)
				await insert(null, null)
			}
		)
		await t.test(
			"preserves the complete 55-character reference and canonical UTC milliseconds",
			async () => {
				const result = (await insert(ref(1), stamp)).rows[0]
				assert.equal(result.offline_reference, ref(1))
				assert.equal(result.offline_reference.length, 55)
				assert.equal(result.offline_created_at.toISOString(), stamp)
				assert.equal(result.invoice_no, "000099")
			}
		)
		await t.test(
			"round-trips a timestamp supplied with a Manila offset as canonical UTC",
			async () => {
				const result = (await insert(ref(2), "2026-11-28T08:00:00.123+08:00")).rows[0]
				assert.equal(result.offline_created_at.toISOString(), stamp)
			}
		)
		const invalid = [
			["reference without timestamp", ref(3), null, "23514"],
			["timestamp without reference", null, stamp, "23514"],
			["empty reference", "", stamp, "23514"],
			["whitespace-only reference", " \t\n", stamp, "23514"],
			["leading whitespace", ` ${ref(3)}`, stamp, "23514"],
			["trailing whitespace", `${ref(3)} `, stamp, "23514"],
			["leading tab", `\t${ref(3)}`, stamp, "23514"],
			["trailing newline", `${ref(3)}\n`, stamp, "23514"],
			["oversized reference", `${ref(3)}A`, stamp, "23514"],
			["truncated UUID", ref(3).slice(0, -1), stamp, "23514"],
			["lowercase prefix", ref(3).replace("OFF", "off"), stamp, "23514"],
			["lowercase hexadecimal", ref(10).replace(/A$/, "a"), stamp, "23514"],
			["timestamp alone as an official-looking reference", "20261128080000123", stamp, "23514"],
			["positive infinity date", ref(3), "infinity", "23514"],
			["negative infinity date", ref(3), "-infinity", "23514"],
			["invalid date text", ref(3), "not-a-date", "22007"],
			["NaN date", ref(3), "NaN", "22007"],
		]
		for (const [label, reference, capturedAt, expectedCode] of invalid) {
			await t.test(`rejects ${label}`, async () => {
				await assert.rejects(insert(reference, capturedAt), error => error.code === expectedCode)
			})
		}
		await t.test("rejects duplicate references within a company", async () => {
			await assert.rejects(insert(ref(1), stamp), error => error.code === "23505")
		})
		await t.test("permits the same reference in a different company", async () => {
			const result = (await insert(ref(1), stamp, "company-b")).rows[0]
			assert.equal(result.offline_reference, ref(1))
		})
		await t.test(
			"legacy physical row and original facts remain unchanged after all validation checks",
			async () => {
				assert.deepEqual((await client.query(legacyQuery)).rows[0], before)
			}
		)
	}
)
