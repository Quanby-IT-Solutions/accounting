/**
 * RON-342: database checks for recording offline-issued invoices on an
 * in-memory PGlite harness. Run by offline-issued-invoice.spec.ts in a child
 * process (tsx). It never connects to a configured database. The invoice
 * service is a stand-in that runs the offline-issue hooks inside a real
 * transaction, as SalesInvoiceOfficialReceiptService.create does.
 */
import type * as NestCommon from "@nestjs/common"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { PGlite } from "@electric-sql/pglite"
import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/pglite"

import type * as CreateOptions from "@/modules/v1/sales-invoice-official-receipt/invoice-create-options"

import type * as Functional from "./einvoice-functional.service"
import type * as Issue from "./offline-issued-invoice.service"
import type * as Reservation from "./offline-number-reservation.service"

const FLAG = "OFFLINE_NUMBER_RESERVATION_ENABLED"
const RESERVE = "3f2b8f0e-8c1d-4a51-9a4e-7d2f6b0c1a11"
const OP_A = "0b5d7a3e-1c2f-4d6e-8f90-1a2b3c4d5e01"
const OP_B = "0b5d7a3e-1c2f-4d6e-8f90-1a2b3c4d5e02"
const OP_C = "0b5d7a3e-1c2f-4d6e-8f90-1a2b3c4d5e03"
const OP_D = "0b5d7a3e-1c2f-4d6e-8f90-1a2b3c4d5e04"

const SCHEMA = `
	CREATE TABLE companies (id text PRIMARY KEY, invoice_number_digits integer);
	CREATE TABLE branches (id integer PRIMARY KEY, company_id text NOT NULL, code text NOT NULL,
		series_code text, is_head_office boolean NOT NULL DEFAULT false);
	CREATE TABLE document_series (id serial PRIMARY KEY, company_id text NOT NULL, document_type text NOT NULL,
		prefix text NOT NULL DEFAULT '', start_no bigint NOT NULL DEFAULT 1, next_no bigint NOT NULL DEFAULT 1,
		end_no bigint NOT NULL, is_primary boolean NOT NULL DEFAULT true, is_active boolean NOT NULL DEFAULT true,
		status text NOT NULL DEFAULT 'active', created_at timestamp NOT NULL DEFAULT now(),
		updated_at timestamp NOT NULL DEFAULT now());
	CREATE TABLE branch_document_series (id serial PRIMARY KEY, company_id text NOT NULL, branch_code text NOT NULL,
		document_type text NOT NULL, prefix text NOT NULL DEFAULT '', start_no bigint NOT NULL,
		next_no bigint NOT NULL, end_no bigint NOT NULL, is_active boolean NOT NULL DEFAULT true,
		atp_no text, ptu_no text, created_at timestamp NOT NULL DEFAULT now(),
		updated_at timestamp NOT NULL DEFAULT now());
	CREATE TABLE offline_number_blocks (id serial PRIMARY KEY, company_id text NOT NULL,
		branch_code text NOT NULL DEFAULT '00000', device_id text NOT NULL, document_type text NOT NULL,
		prefix text NOT NULL DEFAULT '', start_no bigint NOT NULL, end_no bigint NOT NULL,
		next_no bigint NOT NULL, created_at timestamp NOT NULL DEFAULT now(),
		counter_scope text NOT NULL DEFAULT 'company' CHECK (counter_scope IN ('company', 'branch')));
	CREATE TABLE offline_number_usage (id serial PRIMARY KEY, block_id integer NOT NULL,
		number_value bigint NOT NULL, status text NOT NULL, sales_invoice_id integer,
		UNIQUE (block_id, number_value));
	CREATE TABLE audit_logs (id serial PRIMARY KEY, company_id text, branch_id integer, user_id text,
		user_name text, action text NOT NULL, module text NOT NULL, entity_name text NOT NULL,
		entity_id text, activity text NOT NULL, old_values jsonb, new_values jsonb, ip_address text,
		user_agent text, terminal_id integer, created_at timestamp NOT NULL DEFAULT now());
	CREATE TABLE sales_invoice (id serial PRIMARY KEY, company_id text NOT NULL, branch_id integer,
		cashier_id text, status text NOT NULL DEFAULT 'draft', invoice_no text, transaction_no text NOT NULL UNIQUE,
		transaction_date date, qlegal_request_hash text, canonical_journal_entry_id integer, offline_block_id integer,
		offline_provisional_number text, client_device_id text, offline_device_created_at timestamptz,
		server_received_at timestamptz, offline_idempotency_key text, final_number text);

	INSERT INTO companies VALUES ('company-a', 6);
	INSERT INTO branches VALUES (1, 'company-a', '000', '000', true), (2, 'company-a', '001', '001', false);
	INSERT INTO document_series (company_id, document_type, next_no, end_no)
	VALUES ('company-a', 'sales_invoice', 5, 1000);
	INSERT INTO branch_document_series (company_id, branch_code, document_type, prefix, start_no, next_no, end_no)
	VALUES ('company-a', '00001', 'sales_invoice', 'B', 1, 3, 70);
`

function install(require: NodeRequire, specifier: string, exports: object) {
	const filename = require.resolve(specifier)
	require.cache[filename] = { id: filename, filename, loaded: true, exports } as NodeModule
}

type Scope = { userId: string; branchId: number | null }
let current: Scope = { userId: "user-a", branchId: 2 }
let db: ReturnType<typeof drizzle>

/** Server totals of one VAT-inclusive 112.00 line: 100.00 VATable, 12.00 VAT. */
function totals(net = "112.00") {
	return {
		preview: true as const,
		transactionDate: "2026-12-14",
		sellerVatRegistrationType: "vat" as const,
		grossAmount: net,
		discountAmount: "0.00",
		vatableAmount: "100.00",
		vatExemptAmount: "0.00",
		zeroRatedAmount: "0.00",
		outputVatAmount: "12.00",
		netAmount: net,
		statutoryDiscountAmount: "0.00",
		withholdingTax: "0.00",
		amountDue: net,
		lines: [
			{
				lineNo: 1,
				productServiceId: null,
				unit: "EA",
				description: "Service",
				quantity: "1",
				unitPrice: net,
				discountAmount: "0.00",
				taxConfigId: null,
				taxType: "vatable" as const,
				vatInclusive: true,
				vatAmount: "12.00",
				netAmount: net,
				grossAmount: net,
			},
		],
	}
}

const printed = {
	grossAmount: "112.00",
	discountAmount: "0.00",
	vatableAmount: "100.00",
	vatExemptAmount: "0.00",
	zeroRatedAmount: "0.00",
	outputVatAmount: "12.00",
	netAmount: "112.00",
	statutoryDiscountAmount: "0.00",
	withholdingTax: "0.00",
	amountDue: "112.00",
	lines: [
		{
			lineNo: 1,
			grossAmount: "112.00",
			discountAmount: "0.00",
			vatAmount: "12.00",
			netAmount: "112.00",
		},
	],
}

async function main() {
	process.env[FLAG] = "true"
	const require = createRequire(__filename)
	install(require, "@repo/db/client", { createDBClient: () => db })
	const capability = require("@repo/db/schema-capability") as object
	install(require, "@repo/db/schema-capability", {
		...capability,
		schemaCapability: async () => ({
			birFunctional: true,
			branchSeries: true,
			unappliedReceipts: true,
			commercialInvoice: true,
		}),
	})
	const { BadRequestException, ForbiddenException } = require("@nestjs/common") as typeof NestCommon
	const scopeModule = require("@/common/security/company-branch-scope") as object
	install(require, "@/common/security/company-branch-scope", {
		...scopeModule,
		requireCompanyBranchScope: async (
			actorId: string,
			options: { requireConcrete?: boolean } = {}
		) => {
			if (actorId !== current.userId) throw new ForbiddenException("Unknown actor.")
			if (options.requireConcrete && current.branchId === null)
				throw new ForbiddenException("Select an issuing branch before creating an invoice.")
			return { actor: {}, companyId: "company-a", branchId: current.branchId }
		},
	})
	const { OfflineNumberReservationService } =
		require("./offline-number-reservation.service.ts") as typeof Reservation
	const { EinvoiceFunctionalService } =
		require("./einvoice-functional.service.ts") as typeof Functional
	const { OfflineIssuedInvoiceService } =
		require("./offline-issued-invoice.service.ts") as typeof Issue

	type Options = CreateOptions.CreateInvoiceOptions
	const fail = { create: null as string | null, post: null as string | null, net: "112.00" }
	const invoices = {
		creates: 0,
		posts: 0,
		async create(
			payload: { documentType: string; branchId?: number; transactionDate: string },
			options: Options,
			actorId: string
		) {
			invoices.creates += 1
			return db.transaction(async tx => {
				const hooks = options.offlineIssue!
				const claimed = await hooks.claim(tx as never, {
					documentType: payload.documentType,
					issuingBranchId: payload.branchId,
				})
				if (fail.create) throw new BadRequestException(fail.create)
				const inserted = (await tx.execute(sql`
					INSERT INTO sales_invoice (company_id, branch_id, cashier_id, invoice_no, transaction_no,
						transaction_date, qlegal_request_hash, offline_block_id)
					VALUES ('company-a', ${payload.branchId}, ${actorId}, ${claimed.invoiceNo},
						${options.transactionNo}, ${payload.transactionDate}::date, ${options.qlegalRequestHash},
						${claimed.blockId})
					RETURNING id
				`)) as unknown as { rows: Array<{ id: number }> }
				const id = inserted.rows[0]!.id
				await hooks.recorded(tx as never, { invoiceId: id, totals: totals(fail.net) })
				return { id }
			})
		},
		async post(id: number) {
			invoices.posts += 1
			if (fail.post) throw new BadRequestException(fail.post)
			await db.execute(
				sql`UPDATE sales_invoice SET status = 'posted', canonical_journal_entry_id = 1 WHERE id = ${id}`
			)
			return { status: "posted" }
		},
	}

	async function fresh() {
		const client = new PGlite()
		await client.exec(SCHEMA)
		db = drizzle({ client })
		current = { userId: "user-a", branchId: 2 }
		Object.assign(fail, { create: null, post: null, net: "112.00" })
		invoices.creates = 0
		invoices.posts = 0
		const reservations = new OfflineNumberReservationService(
			new EinvoiceFunctionalService({} as never)
		)
		const block = await reservations.reserve(
			{ requestId: RESERVE, deviceId: "phone-1", documentType: "sales_invoice" },
			"user-a"
		)
		const service = new OfflineIssuedInvoiceService(
			invoices as never,
			{ ready: async () => true } as never
		)
		const send = (operationId: string, serial: number, extra: Record<string, unknown> = {}) =>
			service.sync(
				{
					operationId,
					deviceId: "phone-1",
					reservationId: block.id,
					seriesNumber: serial,
					invoiceNo: `B${String(serial).padStart(6, "0")}`,
					issuedDate: "2026-12-14",
					deviceIssuedAt: "2026-12-14T02:30:00.000Z",
					printedTotals: printed,
					payload: {
						customerId: 1,
						documentType: "sales_invoice",
						salesType: "credit",
						lineItems: [{ description: "Service", quantity: "1", unitPrice: "112.00" }],
					},
					...extra,
				} as never,
				current.userId
			)
		const all = async <T>(text: string) => (await client.query<T>(text)).rows
		const one = async <T>(text: string) => (await all<T>(text))[0] as T
		return { client, block, reservations, service, send, all, one }
	}
	const rejects = async (promise: Promise<unknown>, expected: Record<string, unknown>) => {
		await assert.rejects(
			promise,
			(error: { getStatus?: () => number; getResponse?: () => unknown; message?: string }) => {
				const response = (error.getResponse?.() ?? {}) as Record<string, unknown>
				for (const [key, value] of Object.entries(expected)) {
					if (key === "status") assert.equal(error.getStatus?.(), value)
					else if (key === "message") assert.match(error.message ?? "", value as RegExp)
					else assert.deepEqual(response[key], value)
				}
				return true
			}
		)
	}

	// 1. Recorded as issued with the reserved number and the printed date; audited.
	{
		const { client, block, send, one, all } = await fresh()
		assert.equal(block.startNo, 3)
		const result = await send(OP_A, 3)
		assert.equal(result.invoiceNo, "B000003")
		assert.equal(result.issued, true)
		assert.equal(result.status, "posted")
		assert.equal(result.totalsMatch, true)
		assert.deepEqual(result.mismatches, [])
		assert.equal(result.reviewRequired, false)
		assert.equal(result.issuedDate, "2026-12-14")
		assert.equal(result.replayed, false)
		const invoice = await one<Record<string, unknown>>(
			`SELECT * FROM sales_invoice WHERE id = ${result.invoiceId}`
		)
		assert.equal(invoice.transaction_no, `OFFLINE-ISSUE-${OP_A}`)
		assert.equal(invoice.invoice_no, "B000003")
		assert.equal(invoice.offline_provisional_number, "B000003")
		assert.equal(invoice.final_number, "B000003")
		assert.equal(invoice.client_device_id, "phone-1")
		assert.equal(invoice.offline_idempotency_key, OP_A)
		assert.equal(
			new Date(invoice.offline_device_created_at as string).toISOString(),
			"2026-12-14T02:30:00.000Z"
		)
		const usage = await one<{ status: string; sales_invoice_id: number }>(
			`SELECT status, sales_invoice_id FROM offline_number_usage WHERE block_id = ${block.id} AND number_value = 3`
		)
		assert.deepEqual(usage, { status: "used", sales_invoice_id: result.invoiceId })
		const audits = await all<{
			entity_name: string
			module: string
			new_values: Record<string, any>
		}>(
			"SELECT entity_name, module, new_values FROM audit_logs WHERE entity_name LIKE 'Offline issued%'"
		)
		assert.equal(audits.length, 1)
		assert.equal(audits[0]!.module, "offline-numbers")
		assert.deepEqual(audits[0]!.new_values.deviceClock, {
			issuedAt: "2026-12-14T02:30:00.000Z",
			manilaDate: "2026-12-14",
			source: "device_clock",
			trusted: false,
		})
		await client.close()
	}

	// 2. The same operation is recorded once; a changed body under it is refused.
	{
		const { client, send, one } = await fresh()
		const first = await send(OP_A, 3)
		const again = await send(OP_A, 3)
		assert.equal(again.replayed, true)
		assert.deepEqual({ ...again, replayed: false }, first)
		const [a, b] = await Promise.all([send(OP_B, 4), send(OP_B, 4)])
		assert.equal(a.invoiceId, b.invoiceId)
		assert.deepEqual([a.replayed, b.replayed].sort(), [false, true])
		const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM sales_invoice")
		assert.equal(count.n, 2)
		const audits = await one<{ n: number }>(
			"SELECT count(*)::int AS n FROM audit_logs WHERE entity_name = 'Offline issued invoice'"
		)
		assert.equal(audits.n, 2)
		await rejects(send(OP_A, 3, { issuedDate: "2026-12-13" }), {
			status: 409,
			reason: "OPERATION_REUSED",
		})
		await client.close()
	}

	// 3. Only the user's own reservation on this device and branch; the number as printed.
	{
		const { client, send, block, one } = await fresh()
		current = { userId: "user-b", branchId: 2 }
		await rejects(send(OP_A, 3), { status: 403, reason: "NOT_YOUR_RESERVATION" })
		current = { userId: "user-a", branchId: 1 }
		await rejects(send(OP_A, 3), { status: 403, reason: "NOT_YOUR_RESERVATION" })
		current = { userId: "user-a", branchId: 2 }
		await rejects(send(OP_A, 3, { deviceId: "phone-2" }), {
			status: 403,
			reason: "NOT_YOUR_RESERVATION",
		})
		await rejects(send(OP_A, 3, { invoiceNo: "000003" }), {
			status: 409,
			reason: "NUMBER_NOT_IN_RESERVATION",
		})
		await rejects(send(OP_A, block.endNo + 1), { status: 409, reason: "NUMBER_NOT_IN_RESERVATION" })
		current = { userId: "user-a", branchId: null }
		await assert.rejects(send(OP_A, 3), ForbiddenException)
		current = { userId: "user-a", branchId: 2 }
		await rejects(send(OP_A, 3, { issuedDate: "2999-01-01" }), { status: 400 })
		await send(OP_A, 3)
		await rejects(send(OP_B, 3), { status: 409, reason: "NUMBER_ALREADY_USED" })
		const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM sales_invoice")
		assert.equal(count.n, 1)
		await client.close()
	}

	// 4. Out of order: a skipped number stays listed as unused and is never reissued online.
	{
		const { client, send, reservations, one } = await fresh()
		await send(OP_A, 5)
		const [listed] = await reservations.list({ deviceId: "phone-1" }, "user-a")
		assert.deepEqual(
			listed!.numbers.slice(0, 3).map(row => [row.seriesNumber, row.status]),
			[
				[3, "unused"],
				[4, "unused"],
				[5, "used"],
			]
		)
		const block = await one<{ next_no: string }>("SELECT next_no FROM offline_number_blocks")
		assert.equal(Number(block.next_no), 6)
		await send(OP_B, 3)
		await client.close()
	}

	// 5. Printed figures that differ are flagged for review; the number does not change.
	{
		const { client, send, all } = await fresh()
		fail.net = "112.01"
		const result = await send(OP_A, 3, { deviceIssuedAt: "2026-12-13T17:00:00.000Z" })
		assert.equal(result.issued, true)
		assert.equal(result.invoiceNo, "B000003")
		assert.equal(result.totalsMatch, false)
		assert.deepEqual(result.reviewReasons, ["totals_mismatch"])
		assert.deepEqual(
			result.mismatches.map(row => [row.field, row.lineNo, row.printed, row.server]),
			[
				["grossAmount", null, "112.00", "112.01"],
				["netAmount", null, "112.00", "112.01"],
				["amountDue", null, "112.00", "112.01"],
				["lines.grossAmount", 1, "112.00", "112.01"],
				["lines.netAmount", 1, "112.00", "112.01"],
			]
		)
		assert.equal(result.serverTotals.netAmount, "112.01")
		const reviews = await all<{ action: string }>(
			"SELECT action FROM audit_logs WHERE entity_name = 'Offline issued invoice review'"
		)
		assert.deepEqual(reviews, [{ action: "update" }])
		// A device clock on another Manila day than the printed date is flagged too.
		fail.net = "112.00"
		const late = await send(OP_B, 4, { deviceIssuedAt: "2026-12-14T16:30:00.000Z" })
		assert.deepEqual(late.reviewReasons, ["device_date_mismatch"])
		await client.close()
	}

	// 6. A refused sync binds the printed number to its operation: never reused for other facts.
	{
		const { client, send, one } = await fresh()
		fail.create = "The customer is not in this company."
		await rejects(send(OP_A, 3), { status: 400 })
		const usage = await one<{ status: string }>(
			"SELECT status FROM offline_number_usage WHERE number_value = 3"
		)
		assert.equal(usage.status, "unused")
		const refused = await one<{
			action: string
			entity_id: string
			new_values: Record<string, unknown>
		}>(
			"SELECT action, entity_id, new_values FROM audit_logs WHERE entity_name = 'Offline issued number refused'"
		)
		assert.equal(refused.action, "void")
		assert.equal(refused.new_values.operationId, OP_A)
		fail.create = null
		await rejects(send(OP_C, 3), { status: 409, reason: "NUMBER_BOUND_TO_OTHER_OPERATION" })
		const retried = await send(OP_A, 3)
		assert.equal(retried.issued, true)
		await client.close()
	}

	// 7. A refused posting keeps the numbered record for review; the same operation retries it.
	{
		const { client, send, one } = await fresh()
		fail.post = "The accounting period for 2026-12-14 is closed."
		const held = await send(OP_A, 3)
		assert.equal(held.issued, false)
		assert.equal(held.status, "draft")
		assert.equal(held.invoiceNo, "B000003")
		assert.deepEqual(held.reviewReasons, ["posting_failed"])
		assert.match(held.postingError ?? "", /closed/)
		const usage = await one<{ status: string; sales_invoice_id: number }>(
			"SELECT status, sales_invoice_id FROM offline_number_usage WHERE number_value = 3"
		)
		assert.deepEqual(usage, { status: "used", sales_invoice_id: held.invoiceId })
		const again = await send(OP_A, 3)
		assert.equal(again.issued, false)
		assert.match(again.postingError ?? "", /closed/)
		fail.post = null
		const posted = await send(OP_A, 3)
		assert.equal(posted.issued, true)
		assert.equal(posted.invoiceId, held.invoiceId)
		assert.deepEqual(posted.reviewReasons, [])
		await rejects(send(OP_D, 3), { status: 409, reason: "NUMBER_ALREADY_USED" })
		await client.close()
	}

	// 8. Flag unset: the unchanged gate, before any read or write.
	{
		const { client, send, one } = await fresh()
		delete process.env[FLAG]
		await rejects(send(OP_A, 3), {
			status: 409,
			message: /Offline final invoice issuance is gated/,
		})
		process.env[FLAG] = "true"
		const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM sales_invoice")
		assert.equal(count.n, 0)
		await client.close()
	}

	console.log("RON-342 pglite ok")
}

main().catch(error => {
	console.error(error)
	process.exit(1)
})
