import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"
import { getTableConfig } from "drizzle-orm/pg-core"

import { birFormRecords } from "../dist/schema.js"

const migration = readFileSync(
	new URL("../src/migrations/20261109090000_bir_2307_certificates.sql", import.meta.url),
	"utf8"
)

test("2307 listing and reference constraints remain managed by the application schema", () => {
	const names = getTableConfig(birFormRecords).indexes.map(index => index.config.name)
	assert.ok(names.includes("bir_2307_direction_period_idx"))
	assert.ok(names.includes("bir_2307_reference_identity_idx"))
})

test(
	"2307 certificate identity separates tenants, directions, periods, and corrected documents",
	{
		skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE,
	},
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`CREATE TABLE bir_form_records (
		id serial PRIMARY KEY, company_id text NOT NULL, form_type text NOT NULL,
		filing_year integer NOT NULL, period_start timestamp, period_end timestamp,
		status text NOT NULL DEFAULT 'draft', form_data jsonb NOT NULL
	);`)
		await db.exec(migration)
		await db.exec(migration)
		async function insert(overrides = {}) {
			const row = {
				company: "client-a",
				direction: "sales",
				reference: "CERT-42",
				payeeTin: "123-456-789",
				payorTin: "987-654-321",
				from: "2026-07-01",
				to: "2026-09-30",
				status: "draft",
				version: 1,
				...overrides,
			}
			return db.query(
				`INSERT INTO bir_form_records
			(company_id, form_type, filing_year, period_start, period_end, status, form_data)
			VALUES ($1,'2307',2026,$2,$3,$4,$5::jsonb) RETURNING id`,
				[
					row.company,
					row.from,
					row.to,
					row.status,
					JSON.stringify({
						cwtVersion: row.version,
						direction: row.direction,
						certificateReference: row.reference,
						payeeTin: row.payeeTin,
						payorTin: row.payorTin,
					}),
				]
			)
		}
		await insert()
		await assert.rejects(insert({ reference: " cert-42 ", payeeTin: "123456789" }), {
			code: "23505",
		})
		await insert({ company: "client-b" })
		await insert({ direction: "purchases" })
		await insert({ from: "2026-10-01", to: "2026-12-31" })
		await insert({ reference: "" })
		await insert({ reference: " " })
		await insert({ version: 0 })
		await db.exec("UPDATE bir_form_records SET status='voided' WHERE id=1")
		await insert()
		assert.equal(
			(await db.query("SELECT count(*)::int AS count FROM bir_form_records")).rows[0].count,
			8
		)
	}
)
