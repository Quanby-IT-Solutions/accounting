import { PgDialect } from "drizzle-orm/pg-core"

import {
	createInvoiceQrBulkRepository,
	InvoiceQrBulkError,
	parseInvoiceQrBulkArguments,
	refreshCompanyInvoiceQr,
	type InvoiceQrBulkRepository,
} from "./invoice-qr-refresh"
import { INVOICE_QR_RENDITION_EVENT, InvoiceQrSourceReviewError } from "./invoice-qr-rendition"

const args = [
	"--expected-database",
	"test_invoice_documents",
	"--company-id",
	"company-a",
	"--actor-id",
	"operator:qr-refresh",
]
const options = (apply = false) => parseInvoiceQrBulkArguments(apply ? [...args, "--apply"] : args)
function repository() {
	return {
		databaseName: jest.fn(async () => "test_invoice_documents"),
		compatibleSchema: jest.fn(async (): Promise<boolean> => true),
		inventory: jest.fn(async () => ({
			issuedInvoices: 3,
			withStoredSource: 2,
			missingStoredSource: 1,
		})),
		candidates: jest.fn(async (_companyId: string, _afterId: number): Promise<number[]> => []),
		refresh: jest.fn(async (_companyId: string, invoiceId: number, _actorId: string) => ({
			id: "saved",
			invoiceId,
			documentNumber: "000042",
			event: INVOICE_QR_RENDITION_EVENT,
			status: "ready" as "ready" | "pending",
			created: true,
		})),
	} satisfies InvoiceQrBulkRepository
}

describe("explicit company QR bulk refresh", () => {
	it("defaults to aggregate preview with no capture, render or mutation", async () => {
		const r = repository()
		await expect(refreshCompanyInvoiceQr(options(), r)).resolves.toMatchObject({
			mode: "preview",
			issuedInvoices: 3,
			withStoredSource: 2,
			missingStoredSource: 1,
			created: 0,
			existing: 0,
			ready: 0,
			pending: 0,
			needsReview: 0,
		})
		expect(r.inventory).toHaveBeenCalledWith("company-a")
		expect(r.candidates).not.toHaveBeenCalled()
		expect(r.refresh).not.toHaveBeenCalled()
	})
	it.each(
		[
			[],
			["--apply"],
			args.slice(0, 2),
			[...args, "--all-companies"],
			[...args, "--apply", "--apply"],
			[...args, "--company-id", "other"],
			["--expected-database", "bad/db", ...args.slice(2)],
		].map(input => ({ input }))
	)("rejects incomplete or ambiguous arguments $input", ({ input }) => {
		expect(() => parseInvoiceQrBulkArguments(input)).toThrow(InvoiceQrBulkError)
	})
	it("refuses the wrong database before inspecting company data or running writes", async () => {
		const r = repository()
		r.databaseName.mockResolvedValue("production_other")
		await expect(refreshCompanyInvoiceQr(options(true), r)).rejects.toMatchObject({
			code: "INVOICE_QR_UNEXPECTED_DATABASE",
		})
		expect(r.compatibleSchema).not.toHaveBeenCalled()
		expect(r.inventory).not.toHaveBeenCalled()
		expect(r.refresh).not.toHaveBeenCalled()
	})
	it("requires the existing compatible archive schema without creating or modifying it", async () => {
		const r = repository()
		r.compatibleSchema.mockResolvedValue(false)
		await expect(refreshCompanyInvoiceQr(options(true), r)).rejects.toMatchObject({
			code: "INVOICE_QR_ARCHIVE_SCHEMA_REQUIRED",
		})
		expect(r.inventory).not.toHaveBeenCalled()
		expect(r.refresh).not.toHaveBeenCalled()
	})
	it("uses keyset batches within exactly one company and reports ready, pending and source review separately", async () => {
		const r = repository()
		r.candidates
			.mockResolvedValueOnce([2, 5])
			.mockResolvedValueOnce([8, 9])
			.mockResolvedValueOnce([])
		r.refresh
			.mockResolvedValueOnce({
				id: "one",
				invoiceId: 2,
				documentNumber: "000002",
				event: INVOICE_QR_RENDITION_EVENT,
				status: "ready",
				created: true,
			})
			.mockResolvedValueOnce({
				id: "two",
				invoiceId: 5,
				documentNumber: "000005",
				event: INVOICE_QR_RENDITION_EVENT,
				status: "pending",
				created: false,
			})
			.mockRejectedValueOnce(new InvoiceQrSourceReviewError())
		await expect(refreshCompanyInvoiceQr(options(true), r)).resolves.toMatchObject({
			mode: "apply",
			created: 2,
			existing: 1,
			ready: 2,
			pending: 1,
			needsReview: 1,
		})
		expect(r.candidates.mock.calls).toEqual([
			["company-a", 0],
			["company-a", 5],
			["company-a", 9],
		])
		expect(r.refresh.mock.calls.map(call => [call[0], call[2]])).toEqual(
			Array(4).fill(["company-a", "operator:qr-refresh"])
		)
	})
	it("stops a failed run with safe completed counts and never retries financial work", async () => {
		const r = repository()
		r.candidates.mockResolvedValueOnce([2, 5])
		r.refresh
			.mockResolvedValueOnce({
				id: "one",
				invoiceId: 2,
				documentNumber: "000002",
				event: INVOICE_QR_RENDITION_EVENT,
				status: "ready",
				created: true,
			})
			.mockRejectedValueOnce(new Error("private credentials"))
		await expect(refreshCompanyInvoiceQr(options(true), r)).rejects.toMatchObject({
			code: "INVOICE_QR_APPLY_STOPPED",
			progress: { ready: 1, created: 1 },
		})
		expect(r.refresh).toHaveBeenCalledTimes(2)
	})
	it("refuses repeated candidate IDs rather than creating an unbounded loop", async () => {
		const r = repository()
		r.candidates.mockResolvedValueOnce([2, 2])
		await expect(refreshCompanyInvoiceQr(options(true), r)).rejects.toMatchObject({
			code: "INVOICE_QR_APPLY_STOPPED",
		})
		expect(r.refresh).toHaveBeenCalledTimes(1)
	})
	it("binds aggregate and paginated queries to the exact company and excludes paper/history/drafts", async () => {
		const execute = jest
			.fn()
			.mockResolvedValueOnce([{ issued: 81, archived: 80 }])
			.mockResolvedValueOnce([{ id: 42 }])
		const r = createInvoiceQrBulkRepository({ execute } as never, jest.fn(), jest.fn())
		await expect(r.inventory("company-a")).resolves.toEqual({
			issuedInvoices: 81,
			withStoredSource: 80,
			missingStoredSource: 1,
		})
		await expect(r.candidates("company-a", 20)).resolves.toEqual([42])
		const queries = execute.mock.calls.map(call => new PgDialect().sqlToQuery(call[0]))
		expect(queries[0]!.params).toEqual(["company-a"])
		expect(queries[1]!.params).toEqual(["company-a", 20])
		for (const query of queries) {
			expect(query.sql).toContain("record_origin<>'historical'")
			expect(query.sql).toContain("nullif(btrim(i.manual_serial),'') IS NULL")
			expect(query.sql).not.toMatch(/UPDATE |INSERT |DELETE |CREATE |ALTER /)
		}
		expect(queries[1]!.sql).toContain("ORDER BY i.id LIMIT 100")
	})
})
