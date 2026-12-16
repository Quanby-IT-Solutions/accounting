import { PgDialect } from "drizzle-orm/pg-core"

import { DocumentArchiveService } from "./document-archive.service"
import { approvedSeriesRange, invoiceSeriesCode, selectIssuingSeries } from "./issuing-series"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

const companySeries = (fields: Record<string, unknown> = {}) => ({
	id: 1,
	document_type: "sales_invoice",
	prefix: "IGNORED",
	start_no: 1,
	next_no: 5,
	end_no: 500,
	is_primary: true,
	is_active: true,
	status: "active",
	loose_leaf_permit_no: "LL-1",
	loose_leaf_permit_issued_at: "2026-01-05",
	loose_leaf_permit_valid_until: "2031-01-04",
	...fields,
})
const branchSeries = (fields: Record<string, unknown> = {}) => ({
	id: 9,
	branch_code: "00001",
	document_type: "sales_invoice",
	prefix: "BR1-",
	start_no: 1,
	next_no: 4,
	end_no: 900,
	is_active: true,
	ptu_no: "BRANCH-PTU",
	...fields,
})

const DRAFT = { status: "draft", invoice_no: null, receipt_no: "DRAFT-1", transaction_no: "TXN-1" }

function source(
	invoice: Record<string, unknown>,
	branch: Record<string, unknown> | null,
	series: Record<string, unknown>[] = [companySeries()]
) {
	return {
		invoice: {
			id: 45,
			company_id: "company-a",
			branch_id: branch ? 7 : null,
			document_type: "sales_invoice",
			record_origin: "system_issued",
			status: "posted",
			transaction_date: "2026-12-17T00:00:00Z",
			net_amount: "0.00",
			balance_due: "0.00",
			...invoice,
		},
		company: {
			id: "company-a",
			legal_name: "Seller",
			tin: "123456789",
			business_address: "Registered address",
			invoice_number_digits: 8,
			e_invoice_permit_no: "EI-77",
			e_invoice_permit_issued_at: "2026-02-03",
			e_invoice_permit_valid_until: "2031-02-02",
		},
		branch: branch && {
			id: 7,
			company_id: "company-a",
			code: "001",
			series_code: "001",
			tin_branch_suffix: "00001",
			address: "Branch address",
			is_head_office: false,
			...branch,
		},
		lines: [],
		companySeries: series,
	}
}

async function capture(row: ReturnType<typeof source>, branchRows = [branchSeries()]) {
	const queries: { sql: string; params: unknown[] }[] = []
	const execute = jest.fn(async query => {
		const compiled = new PgDialect().sqlToQuery(query)
		queries.push(compiled)
		if (compiled.sql.includes("INSERT INTO transaction_documents")) return [{ id: "document" }]
		if (compiled.sql.includes("FROM branch_document_series"))
			return branchRows.map(series => ({ series }))
		return [row]
	})
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await service.captureInvoice({ execute }, 45, "invoice_posted", "actor")
	const insert = queries.find(query => query.sql.includes("INSERT INTO transaction_documents"))!
	const raw = insert.params.find(
		value => typeof value === "string" && value.startsWith('{"version":1')
	) as string
	return { receipt: JSON.parse(raw).receipt, queries }
}

describe("RON-421: the saved invoice PDF shows its permits and approved series", () => {
	const environment = process.env.FRONTEND_URL
	beforeEach(() => {
		process.env.FRONTEND_URL = "https://app.example.test"
	})
	afterEach(() => {
		if (environment === undefined) delete process.env.FRONTEND_URL
		else process.env.FRONTEND_URL = environment
	})

	it.each([
		["posted", { invoice_no: "00000004" }],
		["draft", DRAFT],
	])("a %s head-office invoice prints the company permits and range", async (_label, invoice) => {
		const { receipt, queries } = await capture(source(invoice, null))
		expect(receipt).toMatchObject({
			eInvoicePermitNo: "EI-77",
			eInvoicePermitIssuedAt: "2026-02-03",
			eInvoicePermitValidUntil: "2031-02-02",
			looseLeafPermitNo: "LL-1",
			looseLeafPermitIssuedAt: "2026-01-05",
			looseLeafPermitValidUntil: "2031-01-04",
			approvedInclusiveSeries: "00000001 to 00000500",
		})
		expect(Boolean(receipt.invoiceQrUrl)).toBe(invoice !== DRAFT)
		expect(queries.some(query => query.sql.includes("branch_document_series"))).toBe(false)
	})

	it.each([
		["posted", { invoice_no: "BR1-00000003", series_branch_code: "001" }],
		["draft", DRAFT],
	])("a %s branch invoice prints its branch's own range", async (_label, invoice) => {
		const { receipt, queries } = await capture(source(invoice, {}))
		expect(receipt).toMatchObject({
			approvedInclusiveSeries: "BR1-00000001 to BR1-00000900",
			ptuNo: "BRANCH-PTU",
			eInvoicePermitNo: "EI-77",
			eInvoicePermitIssuedAt: "2026-02-03",
			// The head office's loose-leaf permit is never printed for a branch.
			looseLeafPermitNo: "",
			looseLeafPermitIssuedAt: "",
		})
		const lookup = queries.find(query => query.sql.includes("FROM branch_document_series"))!
		expect(lookup.params).toEqual(["company-a", "001", "00001", "sales_invoice"])
	})

	it("never lends the head office range to a branch number without a prefix", async () => {
		const { receipt } = await capture(
			source({ invoice_no: "00000003", series_branch_code: "001" }, {}),
			[]
		)
		expect(receipt).toMatchObject({ approvedInclusiveSeries: "", looseLeafPermitNo: "" })
	})

	it("leaves every permit date blank when the company entered no permit", async () => {
		const row = source({ invoice_no: "00000004" }, null, [
			companySeries({
				loose_leaf_permit_no: null,
				loose_leaf_permit_issued_at: null,
				loose_leaf_permit_valid_until: null,
			}),
		])
		Object.assign(row.company, {
			e_invoice_permit_no: null,
			e_invoice_permit_issued_at: null,
			e_invoice_permit_valid_until: null,
		})
		expect((await capture(row)).receipt).toMatchObject({
			eInvoicePermitNo: "",
			eInvoicePermitIssuedAt: "",
			looseLeafPermitIssuedAt: "",
			approvedInclusiveSeries: "00000001 to 00000500",
		})
	})
})

describe("selectIssuingSeries", () => {
	const facts = (row: ReturnType<typeof companySeries>) => ({
		documentType: String(row.document_type),
		startNo: row.start_no,
		nextNo: row.next_no,
		endNo: row.end_no,
		isActive: row.is_active,
		status: row.status,
	})
	const pick = (rows: ReturnType<typeof companySeries>[], number = "") =>
		selectIssuingSeries(rows, facts, { documentType: "sales_invoice", number })?.id

	it("a draft uses the active series of its own type, else the general one", () => {
		const general = companySeries({ id: 2, document_type: "invoice" })
		expect(pick([general, companySeries()])).toBe(1)
		expect(pick([general])).toBe(2)
		expect(pick([companySeries({ document_type: "service_invoice" })])).toBeUndefined()
	})
	it("a draft gets no series that posting would refuse", () => {
		expect(pick([companySeries({ next_no: 501 })])).toBeUndefined()
		expect(pick([companySeries({ is_active: false })])).toBeUndefined()
		expect(pick([companySeries({ status: "exhausted" })])).toBeUndefined()
		// Posting takes the exact type first, even when it is used up.
		expect(
			pick([companySeries({ next_no: 501 }), companySeries({ id: 2, document_type: "invoice" })])
		).toBeUndefined()
	})
	it("a number keeps the retired range it came from, and an ambiguous one gets none", () => {
		const retired = companySeries({ id: 3, is_active: false, status: "exhausted" })
		expect(pick([retired, companySeries({ start_no: 501, end_no: 900 })], "00000020")).toBe(3)
		expect(pick([retired, companySeries()], "00000020")).toBeUndefined()
	})
})

describe("invoiceSeriesCode", () => {
	const branch = { code: "002", series_code: "001", is_head_office: false }
	it.each([
		["no branch", { branch: null }, "000"],
		["the head office branch", { branch: { ...branch, is_head_office: true } }, "000"],
		["a branch", { branch }, "001"],
		["a branch with only a code", { branch: { code: "00002" } }, "002"],
		["the code saved with the number", { branch, savedCode: "000", number: "000004" }, "000"],
		["a draft whose saved code is old", { branch, savedCode: "000", number: "" }, "001"],
		["a branch with no usable code", { branch: { code: "MAIN" } }, null],
		["a branch with a blank code", { branch: { code: " " } }, null],
	])("reads %s", (_label, input, expected) => {
		expect(invoiceSeriesCode({ savedCode: null, number: "", ...input })).toBe(expected)
	})
})

it("prints a saved number's own width, and the company's width for a draft", () => {
	const range = { startNo: 1, endNo: 100 }
	expect(approvedSeriesRange(range, { number: "BR1-000004", prefix: "BR1-", digits: 8 })).toBe(
		"BR1-000001 to BR1-000100"
	)
	expect(approvedSeriesRange(range, { number: "", digits: 8 })).toBe("00000001 to 00000100")
})
