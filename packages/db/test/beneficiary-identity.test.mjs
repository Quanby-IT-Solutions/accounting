import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import net from "node:net"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"
import { sql } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"
import pg from "pg"
import ts from "typescript"

const prefix = "beneficiary-identity-postgres-"
const bin =
	process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : "/usr/lib/postgresql/18/bin"
const binary = name => join(bin, `${name}${process.platform === "win32" ? ".exe" : ""}`)
const available = ["initdb", "pg_ctl"].every(name => existsSync(binary(name)))
const categories = [
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
	"medal_of_valor_awardee",
	"medal_of_valor_dependent",
]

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
	"beneficiary identity migration is repeatable and validates pairs in private PostgreSQL",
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
				// PostgreSQL descendants must not keep Node's stdout/stderr pipes open on Windows.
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
			// A partly completed startup must also be stopped before deleting its files.
			if (started || existsSync(join(data, "postmaster.pid"))) {
				await run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "-t", "30", "stop"])
			}
			assert.ok(!existsSync(join(data, "postmaster.pid")), "private PostgreSQL must be stopped")
			assertPrivateDirectory()
			await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
			assert.ok(!existsSync(directory), "private test directory must be removed")
		})

		// No application initialization, build output, dotenv files or connection URLs are loaded.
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
			`-h 127.0.0.1 -p ${port} -F -c max_connections=10`,
		])
		started = true
		const connection = {
			host: "127.0.0.1",
			port,
			database: "postgres",
			user: "postgres",
			password: "",
			ssl: false,
			options: "-c search_path=public",
			application_name: "beneficiary-identity-private-test",
			connectionTimeoutMillis: 10_000,
			query_timeout: 10_000,
		}
		client = new pg.Client(connection)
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
		company_id text,
		transaction_date timestamp NOT NULL DEFAULT '2026-11-28 00:00:00',
		status text NOT NULL DEFAULT 'draft',
		osca_pwd_id_no text,
		net_amount numeric(16,2) NOT NULL DEFAULT 0,
		notes text
	)`)
		await client.query(
			"INSERT INTO public.sales_invoice(osca_pwd_id_no,net_amount,notes) VALUES($1,$2,$3)",
			["LEGACY-000042", "1120.00", "Keep original invoice facts"]
		)
		const legacyQuery =
			"SELECT id,osca_pwd_id_no,net_amount,notes,xmin::text AS xmin,ctid::text AS ctid FROM public.sales_invoice WHERE id=1"
		const before = (await client.query(legacyQuery)).rows[0]
		const migration = await readFile(
			new URL("../src/migrations/20261128120000_invoice_beneficiary_identity.sql", import.meta.url),
			"utf8"
		)
		await client.query(migration)
		await client.query(migration)

		await t.test(
			"applying twice preserves legacy data and physical row identity; new columns stay nullable",
			async () => {
				assert.deepEqual((await client.query(legacyQuery)).rows[0], before)
				assert.deepEqual(
					(
						await client.query(
							"SELECT beneficiary_id_type,beneficiary_id_no FROM public.sales_invoice WHERE id=1"
						)
					).rows[0],
					{ beneficiary_id_type: null, beneficiary_id_no: null }
				)
				const columns = (
					await client.query(
						"SELECT column_name,is_nullable,column_default,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='sales_invoice' AND column_name IN ('beneficiary_id_type','beneficiary_id_no') ORDER BY column_name"
					)
				).rows
				assert.equal(columns.length, 2)
				assert.ok(
					columns.every(
						column =>
							column.is_nullable === "YES" &&
							column.column_default === null &&
							column.data_type === "text"
					)
				)
				assert.equal(
					(
						await client.query(
							"SELECT count(*)::int AS count FROM pg_constraint WHERE conrelid='public.sales_invoice'::regclass AND conname='sales_invoice_beneficiary_id_pair_valid'"
						)
					).rows[0].count,
					1
				)
			}
		)

		for (const [index, category] of categories.entries()) {
			await t.test(`accepts ${category} without losing leading ID zeros`, async () => {
				const id = `000000${index}`
				const row = (
					await client.query(
						"INSERT INTO public.sales_invoice(beneficiary_id_type,beneficiary_id_no) VALUES($1,$2) RETURNING beneficiary_id_type,beneficiary_id_no",
						[category, id]
					)
				).rows[0]
				assert.deepEqual(row, { beneficiary_id_type: category, beneficiary_id_no: id })
			})
		}
		await t.test("accepts a complete NULL pair and permits clearing a new pair", async () => {
			const inserted = (
				await client.query(
					"INSERT INTO public.sales_invoice(beneficiary_id_type,beneficiary_id_no) VALUES('pwd','000001') RETURNING id"
				)
			).rows[0]
			const row = (
				await client.query(
					"UPDATE public.sales_invoice SET beneficiary_id_type=NULL,beneficiary_id_no=NULL WHERE id=$1 RETURNING beneficiary_id_type,beneficiary_id_no",
					[inserted.id]
				)
			).rows[0]
			assert.deepEqual(row, { beneficiary_id_type: null, beneficiary_id_no: null })
		})
		for (const id of ["0".repeat(120), "00 A / 12-XY_9", "00 A\t12 XY"]) {
			await t.test(`preserves a valid ${id.length}-character opaque ID`, async () => {
				const row = (
					await client.query(
						"INSERT INTO public.sales_invoice(beneficiary_id_type,beneficiary_id_no) VALUES('pwd',$1) RETURNING beneficiary_id_no",
						[id]
					)
				).rows[0]
				assert.equal(row.beneficiary_id_no, id)
			})
		}
		const invalid = [
			["missing ID", "pwd", null],
			["missing category", null, "0001"],
			["empty ID", "pwd", ""],
			["space-only ID", "pwd", "   "],
			["tab-only ID", "pwd", "\t"],
			["newline-only ID", "pwd", "\n"],
			["CRLF-only ID", "pwd", "\r\n"],
			["leading space", "pwd", " 0001"],
			["trailing space", "pwd", "0001 "],
			["leading tab", "pwd", "\t0001"],
			["trailing tab", "pwd", "0001\t"],
			["leading newline", "pwd", "\n0001"],
			["trailing newline", "pwd", "0001\n"],
			["ID above 120 characters", "pwd", "0".repeat(121)],
			["unknown category", "medal_of_valor", "0001"],
			["empty category", "", "0001"],
		]
		for (const [label, category, id] of invalid) {
			await t.test(`rejects ${label}`, async () => {
				await assert.rejects(
					client.query(
						"INSERT INTO public.sales_invoice(beneficiary_id_type,beneficiary_id_no) VALUES($1,$2)",
						[category, id]
					),
					error => {
						assert.equal(error.code, "23514")
						assert.equal(error.constraint, "sales_invoice_beneficiary_id_pair_valid")
						return true
					}
				)
			})
		}

		const breakdownMigration = await readFile(
			new URL(
				"../src/migrations/20261128123000_invoice_statutory_discount_breakdown.sql",
				import.meta.url
			),
			"utf8"
		)
		await client.query(breakdownMigration)
		await client.query(breakdownMigration)
		await t.test(
			"statutory JSON migration is repeatable, nullable and leaves the legacy row untouched",
			async () => {
				assert.deepEqual((await client.query(legacyQuery)).rows[0], before)
				assert.equal(
					(
						await client.query(
							"SELECT statutory_discount_breakdown FROM public.sales_invoice WHERE id=1"
						)
					).rows[0].statutory_discount_breakdown,
					null
				)
				assert.deepEqual(
					(
						await client.query(
							"SELECT is_nullable,column_default,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='sales_invoice' AND column_name='statutory_discount_breakdown'"
						)
					).rows,
					[{ is_nullable: "YES", column_default: null, data_type: "jsonb" }]
				)
				assert.equal(
					(
						await client.query(
							"SELECT count(*)::int AS count FROM pg_constraint WHERE conrelid='public.sales_invoice'::regclass AND conname='sales_invoice_statutory_discount_breakdown_array'"
						)
					).rows[0].count,
					1
				)
			}
		)
		await t.test(
			"round trips the original decimal rate/base/amount strings without alteration",
			async () => {
				const rows = [
					{
						lineNo: 1,
						description: "Saved eligible item",
						discountRate: "0.20",
						discountBase: "1000.00",
						discountAmount: "200.00",
						vatExemptionRate: "0.12",
						vatExemptionAmount: "120.00",
					},
				]
				const saved = (
					await client.query(
						"INSERT INTO public.sales_invoice(statutory_discount_breakdown) VALUES($1::jsonb) RETURNING statutory_discount_breakdown",
						[JSON.stringify(rows)]
					)
				).rows[0]
				assert.deepEqual(saved.statutory_discount_breakdown, rows)
			}
		)
		await t.test(
			"accepts an explicit empty array and SQL NULL for unavailable original evidence",
			async () => {
				for (const value of ["[]", null]) {
					const saved = (
						await client.query(
							"INSERT INTO public.sales_invoice(statutory_discount_breakdown) VALUES($1::jsonb) RETURNING statutory_discount_breakdown",
							[value]
						)
					).rows[0]
					assert.deepEqual(saved.statutory_discount_breakdown, value === null ? null : [])
				}
			}
		)
		for (const value of ["{}", '"text"', "12", "true", "null"]) {
			await t.test(`rejects non-array JSON evidence ${value}`, async () => {
				await assert.rejects(
					client.query(
						"INSERT INTO public.sales_invoice(statutory_discount_breakdown) VALUES($1::jsonb)",
						[value]
					),
					error => {
						assert.equal(error.code, "23514")
						assert.equal(error.constraint, "sales_invoice_statutory_discount_breakdown_array")
						return true
					}
				)
			})
		}

		await client.query(
			"CREATE TABLE products_services(id serial PRIMARY KEY,name text,unit_price numeric(16,2)); INSERT INTO products_services(name,unit_price) VALUES('Unclassified legacy item',1120.00)"
		)
		await client.query(
			"CREATE TABLE sales_invoice_line(id serial PRIMARY KEY,invoice_id integer REFERENCES sales_invoice(id),description text,net_amount numeric(16,2)); INSERT INTO sales_invoice_line(invoice_id,description,net_amount) VALUES(1,'Original financial line',1120.00)"
		)
		const productQuery =
			"SELECT id,name,unit_price,xmin::text AS xmin,ctid::text AS ctid FROM products_services WHERE id=1"
		const lineQuery =
			"SELECT id,invoice_id,description,net_amount,xmin::text AS xmin,ctid::text AS ctid FROM sales_invoice_line WHERE id=1"
		const oldProduct = (await client.query(productQuery)).rows[0]
		const oldLine = (await client.query(lineQuery)).rows[0]
		const classificationMigration = await readFile(
			new URL(
				"../src/migrations/20261128130000_statutory_benefit_classifications.sql",
				import.meta.url
			),
			"utf8"
		)
		await client.query(classificationMigration)
		await client.query(classificationMigration)
		await t.test(
			"classification migration twice preserves original catalogue/invoice/line facts and physical rows",
			async () => {
				assert.deepEqual((await client.query(legacyQuery)).rows[0], before)
				assert.deepEqual((await client.query(productQuery)).rows[0], oldProduct)
				assert.deepEqual((await client.query(lineQuery)).rows[0], oldLine)
				assert.equal(
					(
						await client.query(
							"SELECT statutory_discount_classification FROM products_services WHERE id=1"
						)
					).rows[0].statutory_discount_classification,
					null
				)
				assert.equal(
					(
						await client.query(
							"SELECT statutory_benefit_verification FROM sales_invoice WHERE id=1"
						)
					).rows[0].statutory_benefit_verification,
					null
				)
				assert.equal(
					(
						await client.query(
							"SELECT exclude_from_statutory_benefit FROM sales_invoice_line WHERE id=1"
						)
					).rows[0].exclude_from_statutory_benefit,
					false
				)
				assert.equal(
					(
						await client.query(
							"SELECT count(*)::int AS count FROM pg_constraint WHERE conname IN ('products_services_statutory_classification_object','sales_invoice_statutory_verification_object')"
						)
					).rows[0].count,
					2
				)
			}
		)
		await t.test(
			"reviewed classification and verified evidence objects round trip; companion-line exclusion persists",
			async () => {
				const classification = {
					version: 1,
					categoryCodes: ["bnpc_general_5"],
					evidence: "Synthetic reviewed whitelist",
					reviewedById: "reviewer",
					reviewedAt: "2026-11-28T00:00:00Z",
				}
				assert.deepEqual(
					(
						await client.query(
							"INSERT INTO products_services(statutory_discount_classification) VALUES($1::jsonb) RETURNING statutory_discount_classification",
							[JSON.stringify(classification)]
						)
					).rows[0].statutory_discount_classification,
					classification
				)
				const verification = {
					identityVerified: true,
					personalUseVerified: true,
					evidenceReference: "Synthetic booklet",
				}
				assert.deepEqual(
					(
						await client.query(
							"INSERT INTO sales_invoice(statutory_benefit_verification) VALUES($1::jsonb) RETURNING statutory_benefit_verification",
							[JSON.stringify(verification)]
						)
					).rows[0].statutory_benefit_verification,
					verification
				)
				const inserted = (
					await client.query(
						"INSERT INTO sales_invoice_line(invoice_id,exclude_from_statutory_benefit) VALUES(1,true) RETURNING id"
					)
				).rows[0]
				assert.equal(
					(
						await client.query(
							"SELECT exclude_from_statutory_benefit FROM sales_invoice_line WHERE id=$1",
							[inserted.id]
						)
					).rows[0].exclude_from_statutory_benefit,
					true
				)
			}
		)
		for (const [table, column, constraint] of [
			[
				"products_services",
				"statutory_discount_classification",
				"products_services_statutory_classification_object",
			],
			[
				"sales_invoice",
				"statutory_benefit_verification",
				"sales_invoice_statutory_verification_object",
			],
		]) {
			for (const value of ["[]", '"text"', "12", "true", "null"]) {
				await t.test(`${column} rejects non-object JSON ${value}`, async () => {
					await assert.rejects(
						client.query(`INSERT INTO ${table}(${column}) VALUES($1::jsonb)`, [value]),
						error => {
							assert.equal(error.code, "23514")
							assert.equal(error.constraint, constraint)
							return true
						}
					)
				})
			}
		}

		// Load only the pure resolver and actual transaction helper with explicit
		// dependencies. Nest application startup/configuration is never imported.
		const loadSource = async (relativePath, dependencies = {}) => {
			const module = { exports: {} }
			const source = await readFile(new URL(relativePath, import.meta.url), "utf8")
			vm.runInNewContext(
				ts.transpileModule(source, {
					compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
				}).outputText,
				{
					module,
					exports: module.exports,
					require(name) {
						if (Object.hasOwn(dependencies, name)) return dependencies[name]
						throw new Error(`Unexpected isolated test dependency: ${name}`)
					},
				}
			)
			return module.exports
		}
		const benefits = await loadSource("../../contracts/src/statutory-benefits.ts")
		const { lockAndLoadStatutoryBenefitVerification } = await loadSource(
			"../../../apps/backend/src/modules/v1/sales-invoice-official-receipt/invoice-statutory-benefits.ts",
			{
				"@nestjs/common": { BadRequestException: class extends Error {} },
				"drizzle-orm": { sql },
				"@repo/contracts/statutory-benefits": benefits,
			}
		)
		const txFor = connection => ({
			execute(statement) {
				const query = new PgDialect().sqlToQuery(statement)
				return connection.query(query.sql, query.params)
			},
		})
		const args = () => ({
			companyId: "usage-company",
			beneficiaryType: "pwd",
			beneficiaryIdNo: "000042",
			transactionDate: "2026-11-28",
			verification: {
				identityVerified: true,
				personalUseVerified: true,
				evidenceReference: "Synthetic booklet",
				bnpc: {
					bookletVerified: true,
					requirementsVerified: true,
					remainingWeeklyAmount: "2500.00",
					lpgNoPreviousPurchase: true,
					keroseneRemainingLitres: "2",
				},
			},
		})
		const capProof = (amount, discountAmount) =>
			JSON.stringify([
				{
					policyCode: "bnpc_general_5",
					policyVersion: "2026-11-28",
					capEligibleAmount: amount,
					discountAmount,
				},
			])
		let reservationId
		await t.test(
			"actual advisory-lock SQL serializes two concurrent full-week reservations",
			async () => {
				const first = new pg.Client(connection),
					second = new pg.Client(connection)
				let waiting
				try {
					await first.connect()
					await second.connect()
					await first.query("BEGIN")
					await second.query("BEGIN")
					const secondPid = (await second.query("SELECT pg_backend_pid() AS pid")).rows[0].pid
					const approved = await lockAndLoadStatutoryBenefitVerification(txFor(first), args())
					assert.equal(approved.bnpc.remainingWeeklyAmount, "2500.00")
					assert.equal(approved.bnpc.remainingWeeklyDiscountAmount, "125.00")
					reservationId = (
						await first.query(
							"INSERT INTO sales_invoice(company_id,beneficiary_id_type,beneficiary_id_no,transaction_date,status,statutory_discount_breakdown) VALUES('usage-company','pwd','000042','2026-11-28','draft',$1::jsonb) RETURNING id",
							[capProof("2500.00", "125.00")]
						)
					).rows[0].id
					waiting = lockAndLoadStatutoryBenefitVerification(txFor(second), args())
					let blocked = false
					for (let attempt = 0; attempt < 100; attempt++) {
						const activity = (
							await client.query(
								"SELECT wait_event_type,wait_event FROM pg_stat_activity WHERE pid=$1",
								[secondPid]
							)
						).rows[0]
						if (activity?.wait_event_type === "Lock" && activity.wait_event === "advisory") {
							blocked = true
							break
						}
						await new Promise(resolve => setTimeout(resolve, 10))
					}
					assert.equal(
						blocked,
						true,
						"second transaction must wait for the actual PostgreSQL advisory lock"
					)
					await first.query("COMMIT")
					const rejected = await waiting
					assert.equal(rejected.bnpc.remainingWeeklyAmount, "0.00")
					assert.equal(rejected.bnpc.remainingWeeklyDiscountAmount, "0.00")
					await second.query("COMMIT")
				} finally {
					await first.query("ROLLBACK").catch(() => {})
					if (waiting) await waiting.catch(() => {})
					await second.query("ROLLBACK").catch(() => {})
					await first.end()
					await second.end()
				}
			}
		)
		await t.test(
			"actual SQL serializes the independent discount limit while purchase capacity remains",
			async () => {
				const first = new pg.Client(connection),
					second = new pg.Client(connection)
				const request = { ...args(), beneficiaryIdNo: "000044" }
				let waiting
				try {
					await first.connect()
					await second.connect()
					await first.query("BEGIN")
					await second.query("BEGIN")
					const secondPid = (await second.query("SELECT pg_backend_pid() AS pid")).rows[0].pid
					const approved = await lockAndLoadStatutoryBenefitVerification(txFor(first), request)
					assert.equal(approved.bnpc.remainingWeeklyDiscountAmount, "125.00")
					// Each ten-cent line rounds its 5% reduction to one cent. The actual
					// discount reaches 125.00 while eligible purchases total only 1,250.00.
					const roundingProof = Array.from({ length: 12_500 }, (_, index) => ({
						lineNo: index + 1,
						policyCode: "bnpc_general_5",
						policyVersion: "2026-11-28",
						capEligibleAmount: "0.10",
						discountAmount: "0.01",
					}))
					await first.query(
						"INSERT INTO sales_invoice(company_id,beneficiary_id_type,beneficiary_id_no,transaction_date,status,statutory_discount_breakdown) VALUES('usage-company','pwd','000044','2026-11-28','draft',$1::jsonb)",
						[JSON.stringify(roundingProof)]
					)
					waiting = lockAndLoadStatutoryBenefitVerification(txFor(second), request)
					let blocked = false
					for (let attempt = 0; attempt < 100; attempt++) {
						const activity = (
							await client.query(
								"SELECT wait_event_type,wait_event FROM pg_stat_activity WHERE pid=$1",
								[secondPid]
							)
						).rows[0]
						if (activity?.wait_event_type === "Lock" && activity.wait_event === "advisory") {
							blocked = true
							break
						}
						await new Promise(resolve => setTimeout(resolve, 10))
					}
					assert.equal(
						blocked,
						true,
						"the second actual-discount reservation must await the beneficiary lock"
					)
					await first.query("COMMIT")
					const adjusted = await waiting
					assert.equal(adjusted.bnpc.remainingWeeklyAmount, "1250.00")
					assert.equal(adjusted.bnpc.remainingWeeklyDiscountAmount, "0.00")
					const state = benefits.createStatutoryBenefitState({ ...request, verification: adjusted })
					assert.equal(state.remainingWeeklyDiscountCents, 0n)
					await second.query("COMMIT")
				} finally {
					await first.query("ROLLBACK").catch(() => {})
					if (waiting) await waiting.catch(() => {})
					await second.query("ROLLBACK").catch(() => {})
					await first.end()
					await second.end()
				}
			}
		)
		await t.test(
			"actual usage query respects company/identity scope and the current invoice exclusion",
			async () => {
				for (const changed of [
					{ companyId: "another-company" },
					{ beneficiaryIdNo: "000043" },
					{ beneficiaryType: "senior_citizen" },
					{ excludeInvoiceId: reservationId },
				]) {
					const adjusted = await lockAndLoadStatutoryBenefitVerification(txFor(client), {
						...args(),
						...changed,
					})
					assert.equal(adjusted.bnpc.remainingWeeklyAmount, "2500.00")
					assert.equal(adjusted.bnpc.remainingWeeklyDiscountAmount, "125.00")
				}
			}
		)
		await t.test(
			"actual usage query takes the booklet minimum once and releases cancelled reservations",
			async () => {
				await client.query(
					"UPDATE sales_invoice SET statutory_discount_breakdown=$1::jsonb WHERE id=$2",
					[capProof("1000.00", "50.00"), reservationId]
				)
				const declared = args()
				declared.verification.bnpc.remainingWeeklyAmount = "1000.00"
				assert.equal(
					(await lockAndLoadStatutoryBenefitVerification(txFor(client), declared)).bnpc
						.remainingWeeklyAmount,
					"1000.00"
				)
				await client.query("UPDATE sales_invoice SET status='cancelled' WHERE id=$1", [
					reservationId,
				])
				assert.equal(
					(await lockAndLoadStatutoryBenefitVerification(txFor(client), args())).bnpc
						.remainingWeeklyAmount,
					"2500.00"
				)
			}
		)
	}
)
