/**
 * RON-355 / RON-356: the number claim's SQL on an in-memory PGlite harness.
 * Run by offline-number-claim.spec.ts in a child process (tsx). It never
 * connects to a configured database. `save` follows the order of
 * SalesInvoiceOfficialReceiptService.createInvoiceRecord: lock the series
 * counter, take the next number, settle the offline claim, insert, audit.
 */
import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/pglite"

import {
	offlineNumberClaim,
	recordOfflineNumberChange,
	resolveOfflineNumberClaim,
} from "./offline-number-claim"

const SCHEMA = `
	CREATE TABLE branch_document_series (id serial PRIMARY KEY, company_id text NOT NULL,
		branch_code text NOT NULL, document_type text NOT NULL, next_no bigint NOT NULL, end_no bigint NOT NULL);
	CREATE TABLE audit_logs (id serial PRIMARY KEY, company_id text, branch_id integer, user_id text,
		user_name text, action text NOT NULL, module text NOT NULL, entity_name text NOT NULL,
		entity_id text, activity text NOT NULL, old_values jsonb, new_values jsonb, ip_address text,
		user_agent text, terminal_id integer, created_at timestamp NOT NULL DEFAULT now());
	CREATE TABLE sales_invoice (id serial PRIMARY KEY, company_id text NOT NULL,
		record_origin text NOT NULL DEFAULT 'system_issued', document_type text NOT NULL DEFAULT 'sales_invoice',
		series_branch_code text, series_number bigint, invoice_no text, receipt_no text NOT NULL,
		status text NOT NULL DEFAULT 'draft', posted_at timestamp, locked_at timestamp, z_reading_id integer,
		offline_block_id integer, offline_created_at timestamptz, created_at timestamp NOT NULL,
		updated_at timestamp NOT NULL DEFAULT now(), UNIQUE (company_id, receipt_no));
	CREATE UNIQUE INDEX series_number_uidx ON sales_invoice (company_id, series_branch_code, document_type, series_number)
		WHERE series_number IS NOT NULL;
	INSERT INTO branch_document_series (company_id, branch_code, document_type, next_no, end_no) VALUES
		('company-a', '001', 'sales_invoice', 10, 9999999),
		('company-a', '002', 'sales_invoice', 10, 9999999);
`

const COMPANY = "company-a"

async function main() {
	const client = new PGlite()
	await client.exec(SCHEMA)
	const db = drizzle({ client })
	const rows = async <T>(text: string, values: unknown[] = []) =>
		(await client.query<T>(text, values)).rows

	/** One saved invoice: an online one (posted or draft) or a synced offline draft. */
	async function save(input: {
		seriesCode?: string
		at: string
		status?: "draft" | "posted"
		offline?: { claimedCreatedAt: string; deviceId?: string }
	}) {
		const seriesCode = input.seriesCode ?? "001"
		const receivedAt = new Date(input.at)
		return db.transaction(async tx => {
			const [counter] = (
				(await tx.execute(
					sql.raw(`SELECT id, next_no FROM branch_document_series WHERE company_id = '${COMPANY}'
					 AND branch_code = '${seriesCode}' FOR UPDATE`)
				)) as unknown as { rows: Array<{ id: number; next_no: string }> }
			).rows
			const next = Number(counter!.next_no)
			await tx.execute(
				sql.raw(`UPDATE branch_document_series SET next_no = ${next + 1} WHERE id = ${counter!.id}`)
			)
			// A second branch series carries a prefix, as real branch series do.
			let invoiceNo = `${seriesCode === "002" ? "B" : ""}${String(next).padStart(7, "0")}`
			let seriesNumber = next
			const claim = input.offline
				? offlineNumberClaim({
						claimedCreatedAt: input.offline.claimedCreatedAt,
						receivedAt,
						deviceId: input.offline.deviceId,
					})
				: null
			let pending = null
			if (claim) {
				const resolved = await resolveOfflineNumberClaim(tx, {
					companyId: COMPANY,
					branchId: 1,
					userId: "staff-1",
					seriesCode,
					documentType: "sales_invoice",
					allocated: { invoiceNo, seriesNumber },
					claim,
					now: receivedAt,
				})
				invoiceNo = resolved.invoiceNo
				seriesNumber = resolved.seriesNumber
				pending = resolved.pending
			}
			const inserted = (await tx.execute(
				sql.raw(`INSERT INTO sales_invoice (company_id, series_branch_code, series_number, invoice_no, receipt_no,
					status, posted_at, offline_created_at, created_at)
				 VALUES ('${COMPANY}', '${seriesCode}', ${seriesNumber}, '${invoiceNo}', '${invoiceNo}',
					'${input.status ?? "draft"}', ${input.status === "posted" ? `'${input.at}'` : "NULL"},
					${claim ? `'${claim.claimedCreatedAt}'` : "NULL"}, '${receivedAt.toISOString()}')
				 RETURNING id`)
			)) as unknown as { rows: Array<{ id: number }> }
			const id = Number(inserted.rows[0]!.id)
			if (pending) await recordOfflineNumberChange(tx, pending, id)
			return { id, invoiceNo }
		})
	}
	const numberOf = async (id: number) =>
		(
			await rows<{ invoice_no: string }>("SELECT invoice_no FROM sales_invoice WHERE id = $1", [id])
		)[0]!.invoice_no
	const audits = () =>
		rows<{
			entity_id: string
			module: string
			entity_name: string
			activity: string
			new_values: any
		}>("SELECT entity_id, module, entity_name, activity, new_values FROM audit_logs ORDER BY id")

	// 1. The owner's example: last number 9; an offline draft created 9:30; an
	//    online draft created 9:31 got 10 and synced first. The offline draft
	//    keeps 10 and the online draft becomes 11. Another branch's series is untouched.
	const online = await save({ at: "2026-12-15T01:31:00.000Z" })
	assert.equal(online.invoiceNo, "0000010")
	const otherBranch = await save({ seriesCode: "002", at: "2026-12-15T01:32:00.000Z" })
	assert.equal(otherBranch.invoiceNo, "B0000010")
	const offline = await save({
		at: "2026-12-15T01:40:00.000Z",
		offline: { claimedCreatedAt: "2026-12-15T01:30:00.000Z", deviceId: "phone-7" },
	})
	assert.equal(offline.invoiceNo, "0000010")
	assert.equal(await numberOf(online.id), "0000011")
	assert.equal(await numberOf(otherBranch.id), "B0000010")
	let rowsNow = await audits()
	assert.equal(rowsNow.length, 1)
	assert.equal(rowsNow[0]!.module, "sales-invoice")
	assert.equal(rowsNow[0]!.entity_name, "Invoice number change")
	assert.equal(rowsNow[0]!.entity_id, String(online.id))
	assert.equal(
		rowsNow[0]!.activity,
		"Invoice number changed from 0000010 to 0000011 (another invoice was created earlier)"
	)
	assert.deepEqual(
		{
			oldNumber: rowsNow[0]!.new_values.oldNumber,
			newNumber: rowsNow[0]!.new_values.newNumber,
			reason: rowsNow[0]!.new_values.reason,
			winnerInvoiceId: rowsNow[0]!.new_values.winnerInvoiceId,
			loserInvoiceId: rowsNow[0]!.new_values.loserInvoiceId,
			winnerCreatedAt: rowsNow[0]!.new_values.winnerCreatedAt,
			loserCreatedAt: rowsNow[0]!.new_values.loserCreatedAt,
			deviceId: rowsNow[0]!.new_values.deviceId,
		},
		{
			oldNumber: "0000010",
			newNumber: "0000011",
			reason: "created_later",
			winnerInvoiceId: offline.id,
			loserInvoiceId: online.id,
			winnerCreatedAt: "2026-12-15T01:30:00.000Z",
			loserCreatedAt: "2026-12-15T01:31:00.000Z",
			deviceId: "phone-7",
		}
	)

	// 2. A posted later invoice is never rewritten: the offline draft takes the next free number.
	const posted = await save({ at: "2026-12-15T02:01:00.000Z", status: "posted" })
	assert.equal(posted.invoiceNo, "0000012")
	const late = await save({
		at: "2026-12-15T02:05:00.000Z",
		offline: { claimedCreatedAt: "2026-12-15T02:00:00.000Z" },
	})
	assert.equal(late.invoiceNo, "0000013")
	assert.equal(await numberOf(posted.id), "0000012")
	rowsNow = await audits()
	assert.equal(rowsNow.length, 2)
	assert.equal(rowsNow[1]!.entity_id, String(late.id))
	assert.equal(rowsNow[1]!.new_values.reason, "posted_kept")
	assert.equal(rowsNow[1]!.new_values.winnerInvoiceId, posted.id)
	assert.equal(rowsNow[1]!.new_values.deviceId, null)

	// 3. A phone clock two days behind is ignored: nothing moves, the claim is flagged.
	const skewed = await save({
		at: "2026-12-15T03:00:00.000Z",
		offline: { claimedCreatedAt: "2026-12-13T01:00:00.000Z" },
	})
	assert.equal(skewed.invoiceNo, "0000014")
	assert.equal(await numberOf(online.id), "0000011")
	rowsNow = await audits()
	assert.equal(rowsNow.length, 3)
	assert.equal(rowsNow[2]!.new_values.reason, "clock_skew_ignored")
	assert.equal(rowsNow[2]!.new_values.claimedCreatedAt, "2026-12-13T01:00:00.000Z")
	assert.equal(rowsNow[2]!.new_values.loserCreatedAt, "2026-12-15T03:00:00.000Z")

	// 4. Created after everything: the next number, no audit row.
	const newest = await save({
		at: "2026-12-15T04:00:00.000Z",
		offline: { claimedCreatedAt: "2026-12-15T03:59:00.000Z" },
	})
	assert.equal(newest.invoiceNo, "0000015")
	assert.equal((await audits()).length, 3)

	// 5. Another offline draft that synced earlier is also a later-created draft.
	const synced = await save({
		at: "2026-12-15T05:10:00.000Z",
		offline: { claimedCreatedAt: "2026-12-15T05:02:00.000Z" },
	})
	const earlier = await save({
		at: "2026-12-15T05:20:00.000Z",
		offline: { claimedCreatedAt: "2026-12-15T05:01:00.000Z" },
	})
	assert.equal(earlier.invoiceNo, "0000016")
	assert.equal(await numberOf(synced.id), "0000017")
	assert.equal((await audits()).length, 4)

	// No duplicate, no gap: one counter step per invoice.
	const series = await rows<{ series_number: string; invoice_no: string; receipt_no: string }>(
		`SELECT series_number, invoice_no, receipt_no FROM sales_invoice
		 WHERE series_branch_code = '001' ORDER BY series_number`
	)
	assert.deepEqual(
		series.map(row => Number(row.series_number)),
		[10, 11, 12, 13, 14, 15, 16, 17]
	)
	for (const row of series) {
		assert.equal(row.invoice_no, String(row.series_number).padStart(7, "0"))
		assert.equal(row.receipt_no, row.invoice_no)
	}
	const [counter] = await rows<{ next_no: string }>(
		"SELECT next_no FROM branch_document_series WHERE branch_code = '001'"
	)
	assert.equal(Number(counter!.next_no), 18)

	await client.close()
	console.log("RON-355 pglite ok")
}

main().catch(error => {
	console.error(error)
	process.exit(1)
})
