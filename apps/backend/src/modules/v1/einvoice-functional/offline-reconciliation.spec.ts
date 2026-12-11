import { ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { OfflineSerialService } from "./offline-serial.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: () => {
		throw new Error("Reconciliation tests must never connect to a database")
	},
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({ SalesInvoiceOfficialReceiptService: class {} })
)

const capture = "2026-12-01T10:00:00.000Z"
const acknowledgment = "2026-12-02T01:00:00.000Z"
function fixture({ admin = false, selected = 3 as number | null, ready = true } = {}) {
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "staff-a",
		companyId: "company-a",
		homeCompanyId: "company-a",
		isAdmin: admin,
		branchId: admin ? null : 3,
		workspaceBranchId: selected,
		role: "accountant",
	} as never)
	const invoice = {
		id: 10,
		companyId: "company-a",
		branchId: 3,
		invoiceNo: "CEBU-000010",
		provisional: null,
		offlineReference: "OFF-20261201-REFERENCE",
		finalNumber: "CEBU-000010",
		createdAt: capture,
		receivedAt: acknowledgment,
		deviceId: null,
		status: "draft",
		renumberedAt: null,
		reason: null,
	}
	const invoices = [
		invoice,
		{ ...invoice, id: 11, branchId: 4 },
		{ ...invoice, id: 12, companyId: "company-b" },
	]
	const notices = [
		{ id: 1, companyId: "company-a", branchId: 3, salesInvoiceId: 10 },
		{ id: 2, companyId: "company-a", branchId: 4, salesInvoiceId: 11 },
		{ id: 3, companyId: "company-a", branchId: null, salesInvoiceId: null },
		{ id: 4, companyId: "company-b", branchId: 3, salesInvoiceId: 12 },
	]
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("FROM branches")) return { rows: [{ id: 3 }, { id: 4 }] }
		const branchScoped = /i\.branch_id\s*=/.test(query.sql)
		if (query.sql.includes("FROM offline_sync_adjustment_notices"))
			return {
				rows: notices.filter(
					row => row.companyId === "company-a" && (!branchScoped || row.branchId === selected)
				),
			}
		if (query.sql.includes("FROM sales_invoice"))
			return {
				rows: invoices.filter(
					row => row.companyId === "company-a" && (!branchScoped || row.branchId === selected)
				),
			}
		throw new Error("Unexpected reconciliation operation")
	})
	const service = Object.create(OfflineSerialService.prototype) as OfflineSerialService
	Object.defineProperty(service, "db", { value: { execute } })
	const readiness = jest.spyOn(service, "ready").mockResolvedValue(ready)
	return { service, invoice, queries, execute, readiness }
}

beforeEach(() => jest.clearAllMocks())

it("limits assigned staff to their branch before hydrating ACKs and historical notices", async () => {
	const f = fixture()
	const result = await f.service.reconciliation("staff-a")
	expect(result.invoices.map(row => row.id)).toEqual([10])
	expect(result.notices.map(row => row.id)).toEqual([1])
	for (const query of f.queries.filter(row => !row.sql.includes("FROM branches"))) {
		expect(query.params).toContain("company-a")
		expect(query.params).toContain(3)
		expect(query.sql).toMatch(/i\.branch_id\s*=/)
		expect(query.sql).not.toMatch(/\b(?:UPDATE|INSERT|DELETE)\b/)
	}
})

it("honors a concrete admin branch while Admin All can review retained company orphan notices", async () => {
	const selected = fixture({ admin: true })
	expect((await selected.service.reconciliation("staff-a")).notices.map(row => row.id)).toEqual([1])
	const all = fixture({ admin: true, selected: null })
	const result = await all.service.reconciliation("staff-a")
	expect(result.invoices.map(row => row.id)).toEqual([10, 11])
	expect(result.notices.map(row => row.id)).toEqual([1, 2, 3])
})

it("rejects forged staff branch context before reading reconciliation records", async () => {
	const f = fixture({ selected: 4 })
	await expect(f.service.reconciliation("staff-a")).rejects.toThrow(ForbiddenException)
	expect(f.execute).not.toHaveBeenCalled()
})

it("does not report an empty all-clear when reconciliation storage is unavailable", async () => {
	const f = fixture({ ready: false })
	await expect(f.service.reconciliation("staff-a")).rejects.toThrow()
})

it("includes modern reference records and reads their bound saved ACK without allocating numbers", async () => {
	const f = fixture()
	const result = await f.service.reconciliation("staff-a")
	expect(result.invoices[0]).toMatchObject({
		offlineReference: f.invoice.offlineReference,
		invoiceNo: "CEBU-000010",
		finalNumber: "CEBU-000010",
		syncedAt: acknowledgment,
		reviewReasons: [],
	})
	const query = f.queries.find(row => row.sql.includes("FROM sales_invoice"))!
	expect(query.sql).toContain("i.offline_reference IS NOT NULL")
	expect(query.sql).toContain("gam_page_collections")
	expect(query.sql).toContain("i.qlegal_request_hash")
	expect(query.sql).toContain("i.cashier_id")
})

it("flags incomplete ACK evidence for human review without repairing it", async () => {
	const f = fixture()
	f.invoice.receivedAt = null as never
	f.invoice.createdAt = null as never
	f.invoice.invoiceNo = ""
	const result = await f.service.reconciliation("staff-a")
	expect(result.invoices[0]?.reviewReasons).toEqual(
		expect.arrayContaining([
			"Server invoice number is missing.",
			"Device capture time is missing or invalid.",
			"Synchronization acknowledgment time is missing or invalid.",
		])
	)
	expect(f.queries.every(query => !/\b(?:UPDATE|INSERT|DELETE)\b/.test(query.sql))).toBe(true)
})

it("flags a recorded final-number disagreement without replacing either value", async () => {
	const f = fixture()
	f.invoice.finalNumber = "OLD-000010"
	const result = await f.service.reconciliation("staff-a")
	expect(result.invoices[0]).toMatchObject({
		invoiceNo: "CEBU-000010",
		finalNumber: "OLD-000010",
		reviewReasons: ["Saved acknowledgment number differs from the server invoice number."],
	})
})
