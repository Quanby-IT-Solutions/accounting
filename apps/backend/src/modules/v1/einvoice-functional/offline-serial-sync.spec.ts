import { PgDialect } from "drizzle-orm/pg-core"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { OfflineSerialService } from "./offline-serial.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("The sync regression tests must never connect to a database.")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({
		SalesInvoiceOfficialReceiptService: class {},
	})
)

const key = "e4f156d2-657c-4b01-80a9-b49a8d0a1320"
const capturedAt = "2026-12-01T15:30:45.123Z"
const request = {
	idempotencyKey: key,
	provisionalNumber: 999,
	deviceId: "device-original",
	createdAt: capturedAt,
	lastCommonNumber: 0,
	offlineReference: formatOfflineInvoiceReference(capturedAt, key),
	payload: {
		companyId: "company-a",
		branchId: 1,
		customerId: 10,
		transactionDate: "2026-12-01",
		documentType: "sales_invoice",
		salesType: "credit",
		lineItems: [{ description: "Original offline sale", quantity: "1", unitPrice: "112.00" }],
	},
}

type Row = Record<string, any>
function fixture() {
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "actor-a",
		companyId: "company-a",
		isAdmin: true,
		role: "accountant",
	} as never)
	const rows = new Map<number, Row>([
		[2, { id: 2, companyId: "company-a", invoiceNo: "000001", status: "posted", branchId: 0 }],
		[3, { id: 3, companyId: "company-a", invoiceNo: "BR002-000001", status: "draft", branchId: 2 }],
	])
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	let nextNumber = 5
	let failMetadata = false
	async function execute(statement: Parameters<PgDialect["sqlToQuery"]>[0]) {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("FROM branches")) return { rows: [{ id: 1 }] }
		if (query.sql.includes("WHERE transaction_no =")) {
			const [transactionNo, companyId, idempotencyKey] = query.params
			return {
				rows: [...rows.values()]
					.filter(
						row =>
							row.transactionNo === transactionNo ||
							(row.companyId === companyId && row.idempotencyKey === idempotencyKey)
					)
					.slice(0, 2)
					.map(row => ({ id: row.id })),
			}
		}
		if (query.sql.includes("FROM sales_invoice WHERE id =")) {
			const row = rows.get(Number(query.params[0]))
			return { rows: row?.companyId === query.params[1] ? [structuredClone(row)] : [] }
		}
		if (query.sql.includes("UPDATE sales_invoice SET")) {
			if (failMetadata) {
				failMetadata = false
				throw new Error("Metadata temporarily unavailable")
			}
			const [
				provisional,
				deviceId,
				deviceCreatedAt,
				idempotencyKey,
				offlineReference,
				offlineCreatedAt,
				finalNumber,
				id,
				companyId,
			] = query.params
			const row = rows.get(Number(id))!
			expect(row.companyId).toBe(companyId)
			Object.assign(row, {
				provisional,
				deviceId,
				deviceCreatedAt,
				idempotencyKey,
				offlineReference,
				offlineCreatedAt,
				finalNumber,
				serverReceivedAt: row.serverReceivedAt ?? "2026-12-02T01:00:00.000Z",
			})
			return { rows: [{ serverReceivedAt: row.serverReceivedAt }] }
		}
		throw new Error(`Unexpected database operation: ${query.sql}`)
	}
	const database = {
		execute,
		transaction: jest.fn(async operation => {
			const before = structuredClone(rows)
			try {
				return await operation({ execute })
			} catch (error) {
				rows.clear()
				for (const [id, row] of before) rows.set(id, row)
				throw error
			}
		}),
	}
	const create = jest.fn(async (payload, options, actorId) => {
		const invoiceNo = `BR001-${String(nextNumber++).padStart(8, "0")}`
		rows.set(44, {
			id: 44,
			companyId: payload.companyId,
			cashierId: actorId,
			branchId: payload.branchId,
			transactionNo: options.transactionNo,
			requestHash: options.qlegalRequestHash,
			documentType: payload.documentType,
			invoiceNo,
			receiptNo: invoiceNo,
			finalNumber: null,
			recordOrigin: "system_issued",
			status: "draft",
			provisional: null,
			deviceId: null,
			deviceCreatedAt: null,
			serverReceivedAt: null,
			idempotencyKey: null,
			offlineReference: null,
			offlineCreatedAt: null,
			lockedAt: null,
			zReadingId: null,
		})
		return { id: 44, invoiceNo }
	})
	const service = Object.create(OfflineSerialService.prototype) as OfflineSerialService
	Object.defineProperty(service, "db", { value: database })
	Object.defineProperty(service, "invoices", { value: { create } })
	jest.spyOn(service, "ready").mockResolvedValue(true)
	return {
		service,
		rows,
		queries,
		create,
		failNextMetadata: () => {
			failMetadata = true
		},
		counter: () => nextNumber,
	}
}

beforeEach(() => jest.clearAllMocks())

describe("immutable offline synchronization acknowledgments", () => {
	it("keeps the allocator's exact prefixed number and never renumbers peers or updates a series", async () => {
		const f = fixture()
		const peers = structuredClone([...f.rows.entries()])
		const ack = await f.service.sync(request as never, "actor-a")
		expect(ack).toMatchObject({
			id: 44,
			recordId: "44",
			mutationId: key,
			invoiceNo: "BR001-00000005",
			referenceNo: "BR001-00000005",
			finalNumber: "BR001-00000005",
			provisionalNumber: "999",
			renumbered: false,
			adjustmentDocumentNo: null,
			adjustmentDocumentName: null,
			offlineCreatedAt: capturedAt,
			offlineReference: request.offlineReference,
		})
		expect(peers.map(([id]) => [id, f.rows.get(id)])).toEqual(peers)
		expect(f.counter()).toBe(6)
		expect(f.queries.filter(query => query.sql.includes("FOR UPDATE"))).toHaveLength(1)
		for (const query of f.queries) {
			expect(query.sql).not.toMatch(/(?:invoice_no|receipt_no)\s*=/)
			expect(query.sql).not.toMatch(
				/(?:document_series|branch_document_series|offline_sync_adjustment_notices)/
			)
		}
	})

	it("returns the same saved acknowledgement after posting, irrespective of the client watermark", async () => {
		const f = fixture()
		const first = await f.service.sync(request as never, "actor-a")
		Object.assign(f.rows.get(44)!, {
			status: "paid",
			lockedAt: "2026-12-02T02:00:00Z",
			zReadingId: 9,
			canonicalJournalEntryId: 77,
			pdfStorageKey: "issued.pdf",
		})
		const before = structuredClone(f.rows)
		f.queries.length = 0
		for (const lastCommonNumber of [0, 999999999])
			expect(await f.service.sync({ ...request, lastCommonNumber } as never, "actor-a")).toEqual(
				first
			)
		expect(f.rows).toEqual(before)
		expect(f.create).toHaveBeenCalledTimes(1)
		expect(f.queries.some(query => /^\s*UPDATE\b/.test(query.sql))).toBe(false)
	})

	it("acknowledges one invoice when concurrent creates race on the unique transaction reference", async () => {
		const f = fixture()
		const create = f.create.getMockImplementation()!
		f.create.mockImplementation(async (...args) => {
			if (f.rows.has(44)) throw new Error("Duplicate transaction reference")
			return create(...args)
		})
		const [first, second] = await Promise.all([
			f.service.sync(request as never, "actor-a"),
			f.service.sync(request as never, "actor-a"),
		])
		expect(first).toEqual(second)
		expect(f.counter()).toBe(6)
		expect(f.rows.get(44)?.invoiceNo).toBe("BR001-00000005")
	})

	it("recovers the create-to-acknowledgement gap without issuing a second invoice", async () => {
		const f = fixture()
		f.failNextMetadata()
		await expect(f.service.sync(request as never, "actor-a")).rejects.toThrow(
			"temporarily unavailable"
		)
		expect(f.rows.get(44)?.finalNumber).toBeNull()
		expect(await f.service.sync(request as never, "actor-a")).toMatchObject({
			finalNumber: "BR001-00000005",
		})
		expect(f.create).toHaveBeenCalledTimes(1)
		expect(f.counter()).toBe(6)
	})

	it.each(["device", "actor", "company", "branch", "payload", "stored-key", "final"])(
		"rejects a mismatched %s binding without changing saved records",
		async mismatch => {
			const f = fixture()
			await f.service.sync(request as never, "actor-a")
			const retry = structuredClone(request)
			if (mismatch === "device") retry.deviceId = "device-other"
			if (mismatch === "actor")
				jest
					.mocked(requireCompanyActor)
					.mockResolvedValue({ id: "other", companyId: "company-a" } as never)
			if (mismatch === "company") retry.payload.companyId = "company-other"
			if (mismatch === "branch") retry.payload.branchId = 2
			if (mismatch === "payload") retry.payload.lineItems[0]!.unitPrice = "999.00"
			if (mismatch === "stored-key") f.rows.get(44)!.idempotencyKey = "another-key"
			if (mismatch === "final") f.rows.get(44)!.finalNumber = "CHANGED-0001"
			const before = structuredClone(f.rows)
			await expect(f.service.sync(retry as never, "actor-a")).rejects.toThrow()
			expect(f.rows).toEqual(before)
			expect(f.create).toHaveBeenCalledTimes(1)
		}
	)

	it("does not attach a new identity to an unverified legacy row or an already issued partial acknowledgement", async () => {
		const f = fixture()
		await f.service.sync(request as never, "actor-a")
		f.rows.get(44)!.requestHash = null
		await expect(f.service.sync(request as never, "actor-a")).rejects.toThrow(
			"original request cannot be verified"
		)
	})

	it.each([
		{ createdAt: "2026-02-30T15:30:45.123Z" },
		{ offlineReference: request.offlineReference.replace("20261201", "20261202") },
		{ idempotencyKey: "72b87c58-2be6-4fcf-bba8-8cb14c005270" },
	])("rejects invalid capture provenance before creation: %j", async patch => {
		const f = fixture()
		await expect(f.service.sync({ ...request, ...patch } as never, "actor-a")).rejects.toThrow()
		expect(f.create).not.toHaveBeenCalled()
		expect(f.rows.has(44)).toBe(false)
	})
})
