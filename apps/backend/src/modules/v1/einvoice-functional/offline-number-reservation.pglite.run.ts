/**
 * RON-340: database checks for offline number reservation on an in-memory
 * PGlite harness. Run by offline-number-reservation.spec.ts in a child process
 * (tsx). It never connects to a configured database.
 */
import type * as NestCommon from "@nestjs/common"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

import type * as Policy from "@/modules/v1/sales-controls/offline-number-reservation-policy"

import type * as Functional from "./einvoice-functional.service"
import type * as Reservation from "./offline-number-reservation.service"

const FLAG = "OFFLINE_NUMBER_RESERVATION_ENABLED"
const REQUEST_A = "3f2b8f0e-8c1d-4a51-9a4e-7d2f6b0c1a11"
const REQUEST_B = "9b0c3d2e-1f4a-4b5c-8d6e-0a1b2c3d4e5f"
const REQUEST_C = "0d6c1a6e-5b2f-4f4e-9a10-2c3b4d5e6f70"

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
	const { ForbiddenException } = require("@nestjs/common") as typeof NestCommon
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
	const { firstUnreservedNumber } =
		require("@/modules/v1/sales-controls/offline-number-reservation-policy") as typeof Policy

	async function fresh() {
		const client = new PGlite()
		await client.exec(SCHEMA)
		db = drizzle({ client })
		current = { userId: "user-a", branchId: 2 }
		const service = new OfflineNumberReservationService(new EinvoiceFunctionalService({} as never))
		const reserve = (requestId: string, deviceId = "phone-1") =>
			service.reserve({ requestId, deviceId, documentType: "sales_invoice" }, current.userId)
		const one = async <T>(text: string) => (await client.query<T>(text)).rows[0] as T
		return { client, service, reserve, one }
	}
	const rejects = async (promise: Promise<unknown>, expected: Record<string, unknown>) => {
		await assert.rejects(
			promise,
			(error: { getStatus?: () => number; getResponse?: () => unknown }) => {
				const response = (error.getResponse?.() ?? {}) as Record<string, unknown>
				for (const [key, value] of Object.entries(expected)) {
					if (key === "status") assert.equal(error.getStatus?.(), value)
					else assert.deepEqual(response[key], value)
				}
				return true
			}
		)
	}

	// 1. A branch reservation: 20 numbers from the counter tip, counter moved, audited binding.
	{
		const { client, reserve, one } = await fresh()
		const block = await reserve(REQUEST_A)
		assert.equal(block.requestId, REQUEST_A)
		assert.equal(block.deviceId, "phone-1")
		assert.equal(block.branchId, 2)
		assert.equal(block.branchCode, "00001")
		assert.equal(block.seriesCode, "001")
		assert.equal(block.startNo, 3)
		assert.equal(block.endNo, 22)
		assert.equal(block.size, 20)
		assert.equal(block.unused, 20)
		assert.equal(block.replayed, false)
		assert.equal(block.numbers.length, 20)
		assert.deepEqual(block.numbers[0], {
			seriesNumber: 3,
			invoiceNo: "B000003",
			status: "unused",
			salesInvoiceId: null,
		})
		assert.equal(block.numbers.at(-1)?.invoiceNo, "B000022")
		const counter = await one<{ next_no: string }>("SELECT next_no FROM branch_document_series")
		assert.equal(Number(counter.next_no), 23)
		const stored = await one<{ counter_scope: string; device_id: string }>(
			"SELECT counter_scope, device_id FROM offline_number_blocks"
		)
		assert.deepEqual(stored, { counter_scope: "branch", device_id: "phone-1" })
		const audits = await client.query<{
			user_id: string
			branch_id: number
			entity_id: string
			module: string
			new_values: Record<string, unknown>
		}>("SELECT user_id, branch_id, entity_id, module, new_values FROM audit_logs")
		assert.equal(audits.rows.length, 1)
		const audit = audits.rows[0]!
		assert.equal(audit.user_id, "user-a")
		assert.equal(audit.branch_id, 2)
		assert.equal(audit.entity_id, String(block.id))
		assert.equal(audit.module, "offline-numbers")
		assert.equal(audit.new_values.requestId, REQUEST_A)
		assert.equal(audit.new_values.deviceId, "phone-1")
		assert.equal(audit.new_values.branchId, 2)
		assert.equal(audit.new_values.startNo, 3)
		assert.equal(audit.new_values.endNo, 22)
		await client.close()
	}

	// 2. The same request UUID replays the same block, also when sent twice at once.
	{
		const { client, reserve, one } = await fresh()
		const [first, second] = await Promise.all([reserve(REQUEST_A), reserve(REQUEST_A)])
		assert.deepEqual([first.replayed, second.replayed].sort(), [false, true])
		assert.equal(second.id, first.id)
		const replay = await reserve(REQUEST_A)
		assert.equal(replay.replayed, true)
		assert.deepEqual({ ...replay, replayed: false }, { ...first, replayed: false })
		const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM offline_number_blocks")
		assert.equal(count.n, 1)
		const counter = await one<{ next_no: string }>("SELECT next_no FROM branch_document_series")
		assert.equal(Number(counter.next_no), 23)
		// Reused by another device or user: refused.
		await rejects(reserve(REQUEST_A, "phone-2"), { status: 409, reason: "REQUEST_ID_REUSED" })
		current = { userId: "user-b", branchId: 2 }
		await rejects(reserve(REQUEST_A), { status: 409, reason: "REQUEST_ID_REUSED" })
		await client.close()
	}

	// 3. One open block per device; other phones get later numbers; used blocks stay listed.
	{
		const { client, service, reserve } = await fresh()
		const first = await reserve(REQUEST_A)
		await rejects(reserve(REQUEST_B), {
			status: 409,
			reason: "BLOCK_STILL_OPEN",
			blockId: first.id,
		})
		const other = await reserve(REQUEST_B, "phone-2")
		assert.equal(other.startNo, first.endNo + 1)
		await client.exec(
			`UPDATE offline_number_usage SET status = 'used' WHERE block_id = ${first.id}`
		)
		const next = await reserve(REQUEST_C)
		assert.equal(next.startNo, other.endNo + 1)
		const listed = await service.list({ deviceId: "phone-1" }, "user-a")
		assert.deepEqual(
			listed.map(block => [block.id, block.unused]),
			[
				[first.id, 0],
				[next.id, 20],
			]
		)
		// Another user, another branch: nothing listed. All branches: the user's own blocks.
		current = { userId: "user-b", branchId: 2 }
		assert.deepEqual(await service.list({ deviceId: "phone-1" }, "user-b"), [])
		current = { userId: "user-a", branchId: 1 }
		assert.deepEqual(await service.list({ deviceId: "phone-1" }, "user-a"), [])
		current = { userId: "user-a", branchId: null }
		assert.equal((await service.list({ deviceId: "phone-1" }, "user-a")).length, 2)
		// All branches cannot reserve.
		await assert.rejects(reserve("6a1f0b9e-2c3d-4e5f-8a9b-0c1d2e3f4a5b"), ForbiddenException)
		await client.close()
	}

	// 4. The head office reserves from the company counter online numbering uses.
	{
		const { client, reserve, one } = await fresh()
		current = { userId: "user-a", branchId: 1 }
		const block = await reserve(REQUEST_A)
		assert.equal(block.branchCode, "00000")
		assert.equal(block.seriesCode, "000")
		assert.equal(block.startNo, 5)
		assert.equal(block.endNo, 24)
		assert.equal(block.numbers[0]?.invoiceNo, "000005")
		const counter = await one<{ next_no: string }>("SELECT next_no FROM document_series")
		assert.equal(Number(counter.next_no), 25)
		const stored = await one<{ counter_scope: string }>(
			"SELECT counter_scope FROM offline_number_blocks"
		)
		assert.equal(stored.counter_scope, "company")
		await client.close()
	}

	// 5. A series that cannot hold a whole block: refused, nothing written.
	{
		const { client, reserve, one } = await fresh()
		await client.exec("UPDATE branch_document_series SET next_no = 60")
		await rejects(reserve(REQUEST_A), { status: 409, reason: "SERIES_EXHAUSTED" })
		const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM offline_number_blocks")
		assert.equal(count.n, 0)
		const counter = await one<{ next_no: string }>("SELECT next_no FROM branch_document_series")
		assert.equal(Number(counter.next_no), 60)
		await client.close()
	}

	// 6. Online numbering skips a reserved block even if the counter was moved back into it,
	//    and a new reservation never overlaps an existing block.
	{
		const { client, reserve, one } = await fresh()
		const block = await reserve(REQUEST_A)
		const branchSkip = {
			companyId: "company-a",
			documentTypes: ["sales_invoice"],
			scope: "branch" as const,
			branchCodes: ["001", "00001"],
			hasCounterScope: true,
		}
		assert.equal(
			await firstUnreservedNumber(db, { ...branchSkip, candidate: block.startNo + 4 }),
			block.endNo + 1
		)
		assert.equal(await firstUnreservedNumber(db, { ...branchSkip, candidate: 1 }), 1)
		// The company counter ignores branch-counter blocks.
		assert.equal(
			await firstUnreservedNumber(db, {
				companyId: "company-a",
				documentTypes: ["sales_invoice", "invoice"],
				scope: "company",
				hasCounterScope: true,
				candidate: block.startNo,
			}),
			block.startNo
		)
		await client.exec(`UPDATE branch_document_series SET next_no = ${block.startNo + 2}`)
		const second = await reserve(REQUEST_B, "phone-2")
		assert.equal(second.startNo, block.endNo + 1)
		const counter = await one<{ next_no: string }>("SELECT next_no FROM branch_document_series")
		assert.equal(Number(counter.next_no), second.endNo + 1)
		await client.close()
	}

	console.log("RON-340 pglite ok")
}

main().catch(error => {
	console.error(error)
	process.exit(1)
})
