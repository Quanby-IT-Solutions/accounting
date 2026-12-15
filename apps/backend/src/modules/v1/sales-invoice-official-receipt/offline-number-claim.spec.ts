import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	DEFAULT_OFFLINE_CREATED_AT_MAX_SKEW_HOURS,
	offlineCreatedAtMaxSkewMs,
	offlineNumberClaim,
	recordOfflineNumberChange,
	resolveOfflineNumberClaim,
} from "./offline-number-claim"

/** RON-355 / RON-356: the earliest-created invoice keeps the number. */
const HOUR = 60 * 60 * 1000
const dialect = new PgDialect()
const received = new Date("2026-12-15T01:40:00.000Z")

function fakeTx(holder: Record<string, unknown> | null) {
	const statements: string[] = []
	const params: unknown[][] = []
	return {
		statements,
		params,
		tx: {
			execute: jest.fn(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
				const compiled = dialect.sqlToQuery(query)
				statements.push(compiled.sql)
				params.push(compiled.params)
				return { rows: statements.length === 1 && holder ? [holder] : [] }
			}),
		} as never,
	}
}

const allocated = { invoiceNo: "0000011", seriesNumber: 11 }
const claimAt = (claimedCreatedAt: string) =>
	offlineNumberClaim({ claimedCreatedAt, receivedAt: received, deviceId: "phone-7" })!
const holder = (overrides: Record<string, unknown> = {}) => ({
	id: "70",
	invoiceNo: "0000010",
	receiptNo: "0000010",
	seriesNumber: "10",
	renumberable: true,
	effectiveCreatedAt: "2026-12-15T01:31:00.000Z",
	...overrides,
})
const resolve = (tx: never, claim = claimAt("2026-12-15T01:30:00.000Z")) =>
	resolveOfflineNumberClaim(tx, {
		companyId: "company-a",
		branchId: 3,
		userId: "staff-1",
		seriesCode: "001",
		documentType: "sales_invoice",
		allocated,
		claim,
		now: received,
	})

describe("the phone's creation time (P06)", () => {
	it("defaults the limit to 24 hours; a valid key changes it; anything else counts as unset", () => {
		expect(DEFAULT_OFFLINE_CREATED_AT_MAX_SKEW_HOURS).toBe(24)
		expect(offlineCreatedAtMaxSkewMs({})).toBe(24 * HOUR)
		expect(offlineCreatedAtMaxSkewMs({ OFFLINE_CREATED_AT_MAX_SKEW_HOURS: "2" })).toBe(2 * HOUR)
		for (const value of ["", "0", "-3", "abc", "1e3"])
			expect(offlineCreatedAtMaxSkewMs({ OFFLINE_CREATED_AT_MAX_SKEW_HOURS: value })).toBe(
				24 * HOUR
			)
	})

	it("counts a claim within the limit as the creation time", () => {
		expect(claimAt("2026-12-15T01:30:00.000Z")).toEqual({
			claimedCreatedAt: "2026-12-15T01:30:00.000Z",
			receivedAt: received.toISOString(),
			effectiveCreatedAt: "2026-12-15T01:30:00.000Z",
			clockSkewIgnored: false,
			maxSkewMs: 24 * HOUR,
			deviceId: "phone-7",
		})
	})

	it("ignores a claim beyond the limit, either way: the draft counts as created when received", () => {
		for (const claimed of ["2026-12-13T01:39:59.999Z", "2026-12-16T01:40:00.001Z"]) {
			const claim = claimAt(claimed)
			expect(claim.clockSkewIgnored).toBe(true)
			expect(claim.effectiveCreatedAt).toBe(received.toISOString())
			expect(claim.claimedCreatedAt).toBe(claimed)
		}
		expect(claimAt("2026-12-14T01:40:00.000Z").clockSkewIgnored).toBe(false)
	})

	it("makes no claim without capture provenance (today's behaviour)", () => {
		expect(offlineNumberClaim({ receivedAt: received })).toBeNull()
		expect(offlineNumberClaim({ claimedCreatedAt: "not a time", receivedAt: received })).toBeNull()
	})
})

describe("settling the number inside the creation transaction", () => {
	it("earlier keeps the number: the later draft moves to the next free number", async () => {
		const { tx, statements, params } = fakeTx(holder())
		const result = await resolve(tx)
		expect(result).toMatchObject({ invoiceNo: "0000010", seriesNumber: 10 })
		expect(result.pending).toMatchObject({
			reason: "created_later",
			offlineWon: true,
			otherInvoiceId: 70,
			oldNumber: "0000010",
			newNumber: "0000011",
			winnerCreatedAt: "2026-12-15T01:30:00.000Z",
			loserCreatedAt: "2026-12-15T01:31:00.000Z",
			deviceId: "phone-7",
		})
		expect(statements).toHaveLength(2)
		expect(statements[0]).toMatch(/FOR UPDATE/)
		expect(statements[0]).toMatch(/series_number </)
		expect(statements[1]).toMatch(/UPDATE sales_invoice/)
		// Only a draft is rewritten.
		expect(statements[1]).toMatch(/status::text = 'draft'/)
		expect(params[1]).toEqual(expect.arrayContaining(["0000011", 11, 70, "company-a"]))
	})

	it("a posted later invoice is left unchanged; the offline draft takes the next free number", async () => {
		const { tx, statements } = fakeTx(holder({ renumberable: false }))
		const result = await resolve(tx)
		expect(result).toMatchObject({ invoiceNo: "0000011", seriesNumber: 11 })
		expect(result.pending).toMatchObject({
			reason: "posted_kept",
			offlineWon: false,
			otherInvoiceId: 70,
			oldNumber: "0000010",
			newNumber: "0000011",
			winnerCreatedAt: "2026-12-15T01:31:00.000Z",
			loserCreatedAt: "2026-12-15T01:30:00.000Z",
		})
		expect(statements).toHaveLength(1)
		expect(statements.join("\n")).not.toMatch(/UPDATE sales_invoice/)
	})

	it("a skewed claim moves nothing, but the set-aside claim is recorded", async () => {
		const claim = claimAt("2026-12-10T00:00:00.000Z")
		const { tx, statements, params } = fakeTx(holder())
		const result = await resolve(tx, claim)
		expect(result).toMatchObject({ invoiceNo: "0000011", seriesNumber: 11 })
		expect(result.pending).toMatchObject({
			reason: "clock_skew_ignored",
			offlineWon: false,
			loserCreatedAt: received.toISOString(),
			claimedCreatedAt: "2026-12-10T00:00:00.000Z",
		})
		expect(statements).toHaveLength(1)
		expect(params[0]).toContain("2026-12-10T00:00:00.000Z")
	})

	it("no later invoice: the allocated number, no change and no audit", async () => {
		const { tx, statements } = fakeTx(null)
		expect(await resolve(tx)).toEqual({ invoiceNo: "0000011", seriesNumber: 11, pending: null })
		expect(statements).toHaveLength(1)
	})

	it("writes one audit row naming the renumbered invoice", async () => {
		const rows: Array<Record<string, any>> = []
		const audit = {
			insert: () => ({ values: (row: Record<string, any>) => (rows.push(row), Promise.resolve()) }),
		} as never
		const { tx } = fakeTx(holder())
		const { pending } = await resolve(tx)
		await recordOfflineNumberChange(audit, pending!, 71)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ entityId: "70", entityName: "Invoice number change" })
		expect(rows[0]!.newValues).toMatchObject({ winnerInvoiceId: 71, loserInvoiceId: 70 })
	})
})

it("no duplicate and no gap: the 9/10/11 example, posted kept and skew on a PGlite harness", () => {
	const runner = join(__dirname, "offline-number-claim.pglite.run.ts")
	const result = spawnSync(
		process.execPath,
		[
			require.resolve("tsx/cli"),
			"--tsconfig",
			join(__dirname, "../../../../tsconfig.json"),
			runner,
		],
		{
			encoding: "utf8",
			env: { ...process.env, DATABASE_URL: "postgres://ci:ci@127.0.0.1:1/ci_unreachable" },
			timeout: 170_000,
		}
	)
	if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error))
	expect(result.stdout).toContain("RON-355 pglite ok")
}, 180_000)
