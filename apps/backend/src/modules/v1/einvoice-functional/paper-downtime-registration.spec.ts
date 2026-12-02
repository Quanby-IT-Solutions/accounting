import { PgDialect } from "drizzle-orm/pg-core"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import { OfflineSerialService } from "./offline-serial.service"
import { paperHash, savedPaperSource } from "./paper-registration-source"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Paper registration tests must not connect to a database.")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
}))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({ SalesInvoiceOfficialReceiptService: class {} })
)

type Row = Record<string, any>
const request = {
	bookletSerial: "PAPER-0042",
	issuedDate: "2026-11-30",
	deviceId: "paper-book",
	customerName: "Original buyer",
	customerTin: "123456789",
	details: "Original source details",
	vatable: "100",
	vat: "12",
	exempt: "5",
	zeroRated: "1",
}
const timestampRequest = { ...request, issuedDate: undefined, issuedAt: "2026-11-30T07:15:23.12Z" }
function fixture() {
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "actor-a",
		name: "Original recorder",
		companyId: "company-a",
		workspaceRole: "admin",
	} as never)
	jest.mocked(canWriteCompanyAccounting).mockReturnValue(true)
	let saved: Row | null = null
	let manual = false
	let reportManual = false
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const db = {
		execute: jest.fn(async (statement: any) => {
			const query = new PgDialect().sqlToQuery(statement)
			queries.push(query)
			if (query.sql.includes("SELECT i.id FROM sales_invoice")) return manual ? [{ id: 99 }] : []
			if (query.sql.includes("INSERT INTO downtime_paper_invoices")) {
				if (saved) return []
				const [
					company_id,
					booklet_serial,
					issued_at,
					device_id,
					user_id,
					user_name,
					customer_name,
					customer_tin,
					details,
					vatable_amount,
					vat_amount,
					exempt_amount,
					zero_rated_amount,
					total_amount,
				] = query.params
				saved = {
					id: 7,
					company_id,
					booklet_serial,
					issued_at,
					device_id,
					user_id,
					user_name,
					customer_name,
					customer_tin,
					details,
					vatable_amount,
					vat_amount,
					exempt_amount,
					zero_rated_amount,
					total_amount,
					status: "recorded",
					created_at: "2026-12-02T01:00:00.000Z",
				}
				return [{ paper: structuredClone(saved) }]
			}
			if (query.sql.includes("SELECT to_jsonb(p) AS paper"))
				return saved ? [{ paper: structuredClone(saved) }] : []
			if (query.sql.includes("i.offline_provisional_number AS provisional")) return []
			if (query.sql.includes("booklet_serial AS provisional"))
				return saved
					? [
							{
								id: saved.id,
								provisional: saved.booklet_serial,
								created: saved.issued_at,
								details: saved.details,
								total: saved.total_amount,
								vatable: saved.vatable_amount,
								vat: saved.vat_amount,
								exempt: saved.exempt_amount,
								zeroRated: saved.zero_rated_amount,
								status: saved.status,
								sourceKind: "paper_register",
							},
						]
					: []
			if (query.sql.includes("i.manual_serial AS provisional"))
				return reportManual
					? [
							{
								id: 7,
								provisional: "LEGACY-PAPER-7",
								created: "2026-11-30T00:00:00Z",
								total: "100.00",
								status: "posted",
								sourceKind: "manual_invoice",
							},
						]
					: []
			throw new Error(`Unexpected statement ${query.sql}`)
		}),
	}
	const service = Object.create(OfflineSerialService.prototype) as OfflineSerialService
	Object.assign(service, {
		db,
		assertReady: jest.fn(async () => undefined),
		ready: jest.fn(async () => true),
		companyHeader: jest.fn(async () => ({
			name: "Seller",
			tin: "123456789",
			address: "Registered address",
		})),
	})
	return {
		service,
		db,
		queries,
		get saved() {
			return saved!
		},
		set saved(value: Row) {
			saved = value
		},
		setManual() {
			manual = true
		},
		setReportManual() {
			reportManual = true
		},
	}
}
beforeEach(() => jest.clearAllMocks())

it("records original paper facts only, with source date precision and no financial or invoice-number writes", async () => {
	const f = fixture()
	await expect(f.service.recordPaper(request, "actor-a")).resolves.toEqual({
		id: 7,
		bookletSerial: "PAPER-0042",
		total: "118.00",
	})
	expect(f.saved.issued_at).toBe("2026-11-29T16:00:00.000Z")
	const envelope = JSON.parse(f.saved.details)
	expect(envelope).toMatchObject({
		protocol: "paper-downtime-registration-v1",
		version: 1,
		facts: {
			sourceDatePrecision: "date",
			sourceIssueDate: "2026-11-30",
			customerName: "Original buyer",
			vatable: "100.00",
			vat: "12.00",
			total: "118.00",
			humanDetails: "Original source details",
		},
		recordedBy: { userId: "actor-a", userName: "Original recorder" },
	})
	expect(envelope.requestHash).toMatch(/^[a-f0-9]{64}$/)
	expect(f.queries).toHaveLength(2)
	expect(f.queries.every(query => query.params.includes("company-a"))).toBe(true)
	expect(
		f.queries.every(
			query =>
				!/(?:UPDATE|DELETE|INSERT INTO (?:sales_invoice|gl_|offline_number|document_series|sales_payment))/i.test(
					query.sql
				)
		)
	).toBe(true)
})

it("returns saved original facts for identical retries, including another authorized recorder", async () => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	const before = structuredClone(f.saved)
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "actor-b",
		name: "Different recorder",
		companyId: "company-a",
	} as never)
	await expect(
		f.service.recordPaper({ ...request, vatable: "100.00", total: "118.0" }, "actor-b")
	).resolves.toEqual({ id: 7, bookletSerial: "PAPER-0042", total: "118.00" })
	expect(f.saved).toEqual(before)
})

it("handles concurrent identical inserts using the original company/serial identity", async () => {
	const f = fixture()
	const values = await Promise.all([
		f.service.recordPaper(request, "actor-a"),
		f.service.recordPaper(request, "actor-a"),
	])
	expect(values[0]).toEqual(values[1])
	expect(f.saved.id).toBe(7)
})

it("does not overwrite an original when concurrent requests disagree", async () => {
	const f = fixture()
	const results = await Promise.allSettled([
		f.service.recordPaper(request, "actor-a"),
		f.service.recordPaper({ ...request, customerName: "Different buyer" }, "actor-a"),
	])
	expect(results.map(result => result.status)).toEqual(["fulfilled", "rejected"])
	expect(f.saved.customer_name).toBe("Original buyer")
})

it("accepts an identical retry with no optional source details", async () => {
	const f = fixture()
	const minimal = {
		bookletSerial: "PAPER-0042",
		issuedDate: "2026-11-30",
		exempt: "100.00",
		total: "100.00",
	}
	await f.service.recordPaper(minimal, "actor-a")
	await expect(f.service.recordPaper(minimal, "actor-a")).resolves.toMatchObject({
		total: "100.00",
	})
	expect(JSON.parse(f.saved.details).facts.humanDetails).toBeNull()
})

it.each([
	{ issuedDate: "2026-11-29" },
	{ deviceId: "another" },
	{ customerName: "Changed" },
	{ customerTin: "987654321" },
	{ details: "Changed" },
	{ vatable: "99" },
	{ vat: "11" },
	{ exempt: "4" },
	{ zeroRated: "0" },
	{ total: "200", exempt: "87" },
])("rejects conflicting duplicate facts %j without overwriting the original", async changed => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	const before = structuredClone(f.saved)
	await expect(f.service.recordPaper({ ...request, ...changed }, "actor-a")).rejects.toMatchObject({
		status: 409,
	})
	expect(f.saved).toEqual(before)
})

it("preserves an explicitly supplied original timestamp rather than assigning a receipt time", async () => {
	const f = fixture()
	await f.service.recordPaper(timestampRequest, "actor-a")
	expect(f.saved.issued_at).toBe("2026-11-30T07:15:23.120Z")
	expect(JSON.parse(f.saved.details).facts.sourceDatePrecision).toBe("timestamp")
})

it("compares a legacy plain-text record honestly and does not backfill its details", async () => {
	const f = fixture()
	await f.service.recordPaper(timestampRequest, "actor-a")
	f.saved.details = "Original source details"
	const before = structuredClone(f.saved)
	await expect(f.service.recordPaper(timestampRequest, "actor-a")).resolves.toMatchObject({
		id: 7,
		total: "118.00",
	})
	expect(f.saved).toEqual(before)
	await expect(f.service.recordPaper(request, "actor-a")).rejects.toThrow(
		"no recorded date precision"
	)
})

it("does not invent time precision or accept corrupt evidence", async () => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	await expect(
		f.service.recordPaper(
			{ ...request, issuedDate: undefined, issuedAt: f.saved.issued_at },
			"actor-a"
		)
	).rejects.toMatchObject({ status: 409 })
	const envelope = JSON.parse(f.saved.details)
	envelope.facts.customerName = "Tampered"
	f.saved.details = JSON.stringify(envelope)
	await expect(f.service.recordPaper(request, "actor-a")).rejects.toThrow("needs review")
})

it("rejects a serial already recorded in a legacy manual invoice before registering it twice", async () => {
	const f = fixture()
	f.setManual()
	await expect(f.service.recordPaper(request, "actor-a")).rejects.toThrow("legacy invoice record")
	expect(f.queries).toHaveLength(1)
})

it.each([
	{ issuedDate: "2026-02-30" },
	{ issuedDate: "2999-01-01" },
	{ issuedDate: undefined },
	{ issuedAt: "2026-11-30T00:00:00Z" },
	{ issuedDate: undefined, issuedAt: "2026-02-30T00:00:00Z" },
	{ issuedDate: undefined, issuedAt: "2999-01-01T00:00:00Z" },
	{ vat: "-1" },
	{ vat: "NaN" },
	{ vat: "1.001" },
	{ vat: "100000000000000" },
])("rejects invalid paper dates or amounts %j before SQL", async changed => {
	const f = fixture()
	await expect(f.service.recordPaper({ ...request, ...changed }, "actor-a")).rejects.toBeDefined()
	expect(f.queries).toEqual([])
})

it("rejects a supplied total that does not reconcile with its recorded tax buckets before any SQL", async () => {
	const f = fixture()
	await expect(f.service.recordPaper({ ...request, total: "119.00" }, "actor-a")).rejects.toThrow(
		"total must equal VATable amount plus VAT, exempt and zero-rated amounts"
	)
	expect(f.db.execute).not.toHaveBeenCalled()
	expect(f.queries).toEqual([])
})

it.each(["viewer", "not-writer"])(
	"checks server write authority for %s before any database read",
	async mode => {
		const f = fixture()
		if (mode === "viewer")
			jest.mocked(requireCompanyActor).mockResolvedValue({
				id: "actor-a",
				companyId: "company-a",
				workspaceRole: "viewer",
			} as never)
		else jest.mocked(canWriteCompanyAccounting).mockReturnValue(false)
		await expect(f.service.recordPaper(request, "actor-a")).rejects.toMatchObject({ status: 403 })
		expect(f.queries).toEqual([])
	}
)

it("keeps a date-only source date plain in the report and retains exact timestamp precision", async () => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	const report = await f.service.downtimeReport({ from: "2026-11-30", to: "2026-11-30" }, "actor-a")
	expect(report.rows[0]!.offlineCreatedAt).toBe("2026-11-30")
	const g = fixture()
	await g.service.recordPaper(timestampRequest, "actor-a")
	const timestampReport = await g.service.downtimeReport(
		{ from: "2026-11-30", to: "2026-11-30" },
		"actor-a"
	)
	expect(timestampReport.rows[0]!.offlineCreatedAt).toBe("2026-11-30T07:15:23.120Z")
})

it("offers copies only for the actual paper register, with distinct legacy manual row keys", async () => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	f.setReportManual()
	const report = await f.service.downtimeReport({ from: "2026-11-30", to: "2026-11-30" }, "actor-a")
	const registered = report.rows.find(row => row.provisionalNumber === request.bookletSerial)
	const manual = report.rows.find(row => row.provisionalNumber === "LEGACY-PAPER-7")
	expect(registered).toMatchObject({ id: "paper:7", paperRecordId: 7 })
	expect(manual).toMatchObject({ id: "manual-paper:7", source: "paper" })
	expect(manual).not.toHaveProperty("paperRecordId")
})

it("resolves the exact captured paper facts and actor for a copy without inventing seller identity", async () => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	const before = structuredClone(f.saved)
	const source = savedPaperSource(f.saved)
	expect(source).toMatchObject({
		id: 7,
		companyId: "company-a",
		bookletSerial: request.bookletSerial,
		sourceDatePrecision: "date",
		sourceIssueDate: "2026-11-30",
		issuedAt: "2026-11-29T16:00:00.000Z",
		recordedBy: { userId: "actor-a", userName: "Original recorder" },
		recordedAt: "2026-12-02T01:00:00.000Z",
		evidence: "verified_server_envelope",
		total: "118.00",
	})
	expect(source.sourceHash).toMatch(/^[a-f0-9]{64}$/)
	expect(source).not.toHaveProperty("sellerName")
	expect(f.saved).toEqual(before)
})

it("preserves a known original timestamp and marks legacy source precision unknown", async () => {
	const f = fixture()
	await f.service.recordPaper(timestampRequest, "actor-a")
	expect(savedPaperSource(f.saved)).toMatchObject({
		sourceDatePrecision: "timestamp",
		sourceIssueDate: "2026-11-30",
		issuedAt: "2026-11-30T07:15:23.120Z",
	})
	f.saved.details = "Legacy handwritten details"
	f.saved.user_id = null
	f.saved.user_name = null
	f.saved.created_at = null
	expect(savedPaperSource(f.saved)).toMatchObject({
		sourceDatePrecision: "legacy_unknown",
		sourceIssueDate: null,
		sourceHash: null,
		evidence: "legacy_record",
		humanDetails: "Legacy handwritten details",
		recordedBy: { userId: null, userName: null },
		recordedAt: null,
		issuedAt: "2026-11-30T07:15:23.120Z",
	})
})

it.each([
	{ company_id: "company-other" },
	{ booklet_serial: "CHANGED" },
	{ issued_at: "2026-11-30T00:00:00Z" },
	{ device_id: "changed" },
	{ customer_name: "changed" },
	{ customer_tin: "changed" },
	{ vatable_amount: "99.00" },
	{ vat_amount: "11.00" },
	{ exempt_amount: "4.00" },
	{ zero_rated_amount: "0.00" },
	{ total_amount: "117.00" },
	{ user_id: "actor-other" },
	{ user_name: "Current profile name" },
])(
	"rejects stored paper facts/recorder drift %j before returning source evidence",
	async changed => {
		const f = fixture()
		await f.service.recordPaper(request, "actor-a")
		expect(() => savedPaperSource({ ...f.saved, ...changed })).toThrow(/need(?:s)? review/)
	}
)

it("rejects unknown/malformed envelopes and falsely declared date precision without backfilling facts", async () => {
	const f = fixture()
	await f.service.recordPaper(request, "actor-a")
	for (const details of [
		'{"protocol":"paper-downtime-registration-v1",',
		'{"protocol":"paper-downtime-registration-v2"}',
	])
		expect(() => savedPaperSource({ ...f.saved, details })).toThrow("needs review")
	const envelope = JSON.parse(f.saved.details)
	envelope.facts.issuedAt = "2026-11-30T12:00:00.000Z"
	envelope.requestHash = paperHash(envelope.facts)
	expect(() =>
		savedPaperSource({
			...f.saved,
			issued_at: envelope.facts.issuedAt,
			details: JSON.stringify(envelope),
		})
	).toThrow("source date needs review")
})
