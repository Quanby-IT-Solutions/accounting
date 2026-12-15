import { BadRequestException, ConflictException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { PgDialect } from "drizzle-orm/pg-core"

import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"
import { isOfflineIssuedInvoice } from "@/modules/v1/sales-controls/offline-number-reservation-policy"
import { OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE } from "@/modules/v1/sales-controls/paper-recovery-policy"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

import {
	canonicalDeviceInstant,
	compareOfflineTotals,
	reservedInvoiceNumber,
} from "./offline-issued-invoice"
import { OfflineIssuedInvoiceService } from "./offline-issued-invoice.service"
import { OfflineNumberReservationController } from "./offline-number-reservation.controller"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => ({
		execute: jest.fn(() => {
			throw new Error("RON-342 unit tests must never reach a database")
		}),
	})),
}))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("@repo/db/schema-capability", () => ({
	...jest.requireActual("@repo/db/schema-capability"),
	schemaCapability: jest.fn(async () => ({
		birFunctional: true,
		branchSeries: true,
		unappliedReceipts: true,
		commercialInvoice: true,
	})),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
// The controller is loaded for its decorators only.
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: (fn: unknown) => fn }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({ v1: { einvoiceFunctional: {} } }))
jest.mock("@/common/security/company-branch-scope", () => ({
	...jest.requireActual("@/common/security/company-branch-scope"),
	requireCompanyBranchScope: jest.fn(),
}))

const FLAG = "OFFLINE_NUMBER_RESERVATION_ENABLED"
const scope = requireCompanyBranchScope as jest.MockedFunction<typeof requireCompanyBranchScope>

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

afterEach(() => {
	delete process.env[FLAG]
	jest.clearAllMocks()
})

describe("RON-342 offline-issued invoices: pure rules", () => {
	it("compares printed and server figures in exact cents, line by line", () => {
		expect(compareOfflineTotals(printed, { ...printed, netAmount: "112.0" })).toEqual([])
		expect(compareOfflineTotals(printed, { ...printed, outputVatAmount: "12.01" })).toEqual([
			{ field: "outputVatAmount", lineNo: null, printed: "12.00", server: "12.01" },
		])
		expect(
			compareOfflineTotals(printed, {
				...printed,
				lines: [...printed.lines, { ...printed.lines[0]!, lineNo: 2 }],
			}).map(row => [row.field, row.lineNo, row.printed])
		).toEqual([
			["lines.grossAmount", 2, null],
			["lines.discountAmount", 2, null],
			["lines.vatAmount", 2, null],
			["lines.netAmount", 2, null],
		])
	})

	it("formats the number with the prefix and digits kept at reservation", () => {
		expect(reservedInvoiceNumber("B", 3, 6)).toBe("B000003")
		expect(reservedInvoiceNumber("", 25, 6)).toBe("000025")
	})

	it("accepts only a real UTC device instant", () => {
		expect(canonicalDeviceInstant("2026-12-14T02:30:00Z")).toBe("2026-12-14T02:30:00.000Z")
		expect(canonicalDeviceInstant("2026-02-30T02:30:00Z")).toBeNull()
	})

	it("opens the posting gate only for the sync's own records with the flag on", () => {
		const record = { transactionNo: "OFFLINE-ISSUE-0b5d7a3e", offlineBlockId: "72" }
		expect(isOfflineIssuedInvoice(record)).toBe(false)
		process.env[FLAG] = "true"
		expect(isOfflineIssuedInvoice(record)).toBe(true)
		expect(isOfflineIssuedInvoice({ ...record, transactionNo: "OFFLINE-0b5d7a3e" })).toBe(false)
		expect(isOfflineIssuedInvoice({ ...record, offlineBlockId: null })).toBe(false)
	})
})

describe("RON-342 offline-issued invoices: flag unset = today", () => {
	it("answers the unchanged offline gate before any read", async () => {
		const service = new OfflineIssuedInvoiceService({} as never, {} as never)
		const sync = service.sync({} as never, "user-a")
		await expect(sync).rejects.toBeInstanceOf(ConflictException)
		await expect(sync).rejects.toThrow(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
		expect(scope).not.toHaveBeenCalled()
	})

	it("uses the invoice page grants and audits page denials", () => {
		const handler = OfflineNumberReservationController.prototype.syncOfflineIssuedInvoice
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
			routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
		})
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler)).toEqual({
			module: "offline-numbers",
			entityName: "Offline issued invoice",
		})
	})
})

describe("RON-342 invoice service hooks", () => {
	const input = {
		companyId: "company-a",
		customerId: 1,
		documentType: "sales_invoice",
		salesType: "credit",
		transactionDate: "2026-12-14",
		lineItems: [{ description: "Service", unit: "EA", quantity: "1", unitPrice: "112.00" }],
	} as const

	function fixture() {
		const invoice = {
			id: 5,
			companyId: "company-a",
			branchId: 2,
			invoiceNo: "B000003",
			receiptNo: "B000003",
			transactionNo: "OFFLINE-ISSUE-0b5d7a3e-1c2f-4d6e-8f90-1a2b3c4d5e01",
			transactionDate: new Date("2026-12-14T00:00:00Z"),
			recordOrigin: "system_issued",
			status: "draft",
			canonicalJournalEntryId: null,
		}
		const metadata = { manualSerial: null, offlineBlockId: "72" }
		const tx = {
			execute: jest.fn(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
				expect(new PgDialect().sqlToQuery(query).sql).toContain("SELECT to_jsonb(invoice)")
				return { rows: [metadata] }
			}),
			select: jest.fn(() => {
				const query = {
					from: () => query,
					where: () => query,
					limit: () => query,
					for: jest.fn(async () => [invoice]),
				}
				return query
			}),
		}
		const transaction = jest.fn()
		const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
		Object.assign(service, {
			db: { transaction },
			assertCompany: jest.fn(),
			assertHistoricalActor: jest.fn(),
			assertCreateUpdatePreconditions: jest.fn(async () => {
				throw new Error("ordinary validation reached")
			}),
			assertInvoiceScope: jest.fn(),
			assertPostingPreconditions: jest.fn(async () => {
				throw new Error("posting preconditions reached")
			}),
		})
		const hooks = { claim: jest.fn(), recorded: jest.fn() }
		const options = {
			draftOnly: true,
			transactionNo: invoice.transactionNo,
			offlineIssue: hooks,
		}
		return { service, invoice, tx, transaction, hooks, options }
	}

	it("keeps creation behind the gate with the flag unset", async () => {
		const f = fixture()
		await expect(f.service.create(input, f.options)).rejects.toThrow(
			OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE
		)
		expect(f.service.assertCreateUpdatePreconditions).not.toHaveBeenCalled()
		expect(f.transaction).not.toHaveBeenCalled()
		expect(f.hooks.claim).not.toHaveBeenCalled()
	})

	it("with the flag on, accepts only a draft-first offline-issue context", async () => {
		process.env[FLAG] = "true"
		const f = fixture()
		await expect(f.service.create(input, f.options)).rejects.toThrow("ordinary validation reached")
		for (const options of [
			{ ...f.options, draftOnly: false },
			{ ...f.options, transactionNo: "TXN-1" },
		])
			await expect(f.service.create(input, options)).rejects.toBeInstanceOf(BadRequestException)
		await expect(
			f.service.create({ ...input, manualSerial: "PAPER-1" }, f.options)
		).rejects.toBeInstanceOf(ConflictException)
		expect(f.transaction).not.toHaveBeenCalled()
	})

	it("posts the sync's own record only with the flag on; other reserved drafts stay gated", async () => {
		const f = fixture()
		await expect(f.service.postWithinTransaction(f.tx, 5)).rejects.toThrow(
			OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE
		)
		process.env[FLAG] = "true"
		await expect(f.service.postWithinTransaction(f.tx, 5)).rejects.toThrow(
			"posting preconditions reached"
		)
		f.invoice.transactionNo = "TXN-legacy"
		await expect(f.service.postWithinTransaction(f.tx, 5)).rejects.toThrow(
			OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE
		)
	})
})

// RON-342: the database checks run on an in-memory PGlite harness in a child
// process (tsx), because PGlite cannot load inside Jest's VM. Never the
// configured database.
it("records, replays, binds and holds offline-issued invoices on a PGlite harness", () => {
	const runner = join(__dirname, "offline-issued-invoice.pglite.run.ts")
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
	expect(result.stdout).toContain("RON-342 pglite ok")
}, 180_000)
