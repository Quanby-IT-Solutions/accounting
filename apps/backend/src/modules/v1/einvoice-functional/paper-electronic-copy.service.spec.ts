import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
	UnauthorizedException,
} from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { resolveCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"

import { renderPaperElectronicCopy } from "./paper-electronic-copy.render"
import {
	PAPER_COPY_REPORT_PAGES,
	PaperElectronicCopyService,
} from "./paper-electronic-copy.service"
import { PAPER_PROTOCOL, paperHash, type PaperFacts } from "./paper-registration-source"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("No database connection in copy tests")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/common/security/company-branch-scope", () => ({
	resolveCompanyBranchScope: jest.fn(),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("./paper-electronic-copy.render", () => ({
	renderPaperElectronicCopy: jest.fn(async () => Buffer.from("%PDF-copy")),
}))

function fixture() {
	const facts: PaperFacts = {
		companyId: "company-a",
		bookletSerial: "PAPER-0042",
		sourceDatePrecision: "date",
		sourceIssueDate: "2026-11-28",
		issuedAt: "2026-11-27T16:00:00.000Z",
		deviceId: "saved-device",
		customerName: "Saved Buyer",
		customerTin: "123456789",
		humanDetails: "Original registered notes",
		vatable: "100.00",
		vat: "12.00",
		exempt: "0.00",
		zeroRated: "0.00",
		total: "112.00",
	}
	const row: Record<string, unknown> = {
		id: 42,
		company_id: facts.companyId,
		booklet_serial: facts.bookletSerial,
		issued_at: facts.issuedAt,
		device_id: facts.deviceId,
		customer_name: facts.customerName,
		customer_tin: facts.customerTin,
		vatable_amount: facts.vatable,
		vat_amount: facts.vat,
		exempt_amount: facts.exempt,
		zero_rated_amount: facts.zeroRated,
		total_amount: facts.total,
		user_id: "original-recorder",
		user_name: "Saved Recorder",
		created_at: "2026-12-02T01:00:00.000Z",
		details: JSON.stringify({
			protocol: PAPER_PROTOCOL,
			version: 1,
			requestHash: paperHash(facts),
			facts,
			recordedBy: { userId: "original-recorder", userName: "Saved Recorder" },
		}),
	}
	const execute = jest.fn(async () => ({ rows: [{ paper: row }] }))
	const service = Object.create(PaperElectronicCopyService.prototype) as PaperElectronicCopyService
	Object.defineProperty(service, "db", { value: { execute } })
	return { service, execute, row, facts }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "viewer", companyId: "company-a", workspaceRole: "viewer" } as never)
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
	jest
		.mocked(resolveCompanyBranchScope)
		.mockResolvedValue({ companyId: "company-a", branchId: null } as never)
})

it.each([false, true])(
	"denies branch-scoped paper copies without inferring legacy provenance (admin %s)",
	async isAdmin => {
		const f = fixture()
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "user", companyId: "company-a", isAdmin, branchId: 3 } as never)
		jest
			.mocked(resolveCompanyBranchScope)
			.mockResolvedValue({ companyId: "company-a", branchId: 3 } as never)
		await expect(f.service.getCopy(42, "user")).rejects.toThrow(/no verified branch attribution/)
		expect(f.execute).not.toHaveBeenCalled()
		expect(renderPaperElectronicCopy).not.toHaveBeenCalled()
	}
)

it("reads only the authenticated company's saved paper facts with the register page permission", async () => {
	const f = fixture()
	const original = JSON.stringify(f.row)
	const output = await f.service.getCopy(42, "viewer")
	expect(output).toEqual({
		bytes: Buffer.from("%PDF-copy"),
		filename: "paper-source-record-42.pdf",
	})
	expect(requireCompanyActor).toHaveBeenCalledWith("viewer")
	expect(assertActionPageAccess).toHaveBeenCalledWith(
		expect.objectContaining({ companyId: "company-a" }),
		{ routes: PAPER_COPY_REPORT_PAGES },
		{}
	)
	const query = new PgDialect().sqlToQuery((f.execute as jest.Mock).mock.calls[0]![0])
	expect(query.params).toEqual([42, "company-a"])
	expect(query.sql).toContain("p.id=")
	expect(query.sql).toContain("p.company_id=")
	expect(query.sql).not.toMatch(
		/\b(?:INSERT|UPDATE|DELETE|sales_invoice|companies|customers|users|document_series|stock|payments|transaction_documents|buyer_invoice_links)\b/i
	)
	expect(renderPaperElectronicCopy).toHaveBeenCalledWith(
		expect.objectContaining({
			id: 42,
			bookletSerial: "PAPER-0042",
			sourceDatePrecision: "date",
			sourceIssueDate: "2026-11-28",
			customerName: "Saved Buyer",
			total: "112.00",
			humanDetails: "Original registered notes",
			recordedBy: { userId: "original-recorder", userName: "Saved Recorder" },
			sourceHash: paperHash(f.facts),
		})
	)
	expect(JSON.stringify(f.row)).toBe(original)
})

it("keeps repeated reads non-posting and the authenticated record URL identity stable", async () => {
	const f = fixture()
	const first = await f.service.getCopy(42, "viewer")
	const second = await f.service.getCopy(42, "viewer")
	expect(first.filename).toBe(second.filename)
	expect(f.execute).toHaveBeenCalledTimes(2)
	for (const call of (f.execute as jest.Mock).mock.calls) {
		const query = new PgDialect().sqlToQuery(call[0])
		expect(query.sql.trim()).toMatch(/^SELECT /)
	}
})

it("keeps legacy source precision and missing seller facts honest", async () => {
	const f = fixture()
	f.row.details = "Legacy notes from the paper register"
	f.row.user_name = null
	await f.service.getCopy(42, "viewer")
	expect(renderPaperElectronicCopy).toHaveBeenCalledWith(
		expect.objectContaining({
			sourceDatePrecision: "legacy_unknown",
			sourceIssueDate: null,
			sourceHash: null,
			evidence: "legacy_record",
			humanDetails: "Legacy notes from the paper register",
			recordedBy: { userId: "original-recorder", userName: null },
		})
	)
	expect(jest.mocked(renderPaperElectronicCopy).mock.calls[0]![0]).not.toHaveProperty("seller")
})

it("denies missing page permission before any source query or rendering", async () => {
	const f = fixture()
	jest.mocked(assertActionPageAccess).mockRejectedValue(new ForbiddenException())
	await expect(f.service.getCopy(42, "viewer")).rejects.toBeInstanceOf(ForbiddenException)
	expect(f.execute).not.toHaveBeenCalled()
	expect(renderPaperElectronicCopy).not.toHaveBeenCalled()
})

it("requires an authenticated account instead of a public buyer token", async () => {
	const f = fixture()
	jest.mocked(requireCompanyActor).mockRejectedValue(new UnauthorizedException())
	await expect(f.service.getCopy(42, undefined)).rejects.toBeInstanceOf(UnauthorizedException)
	expect(f.execute).not.toHaveBeenCalled()
})

it.each([0, -1, 1.5, 2_147_483_648, Number.MAX_SAFE_INTEGER + 1])(
	"rejects invalid record ID %s before source SQL",
	async id => {
		const f = fixture()
		await expect(f.service.getCopy(id, "viewer")).rejects.toBeInstanceOf(BadRequestException)
		expect(f.execute).not.toHaveBeenCalled()
	}
)

it("returns the same not-found response for a missing or foreign-company source", async () => {
	const f = fixture()
	f.execute.mockResolvedValueOnce({ rows: [] })
	await expect(f.service.getCopy(42, "viewer")).rejects.toBeInstanceOf(NotFoundException)
	f.row.company_id = "other-company"
	await expect(f.service.getCopy(42, "viewer")).rejects.toBeInstanceOf(NotFoundException)
	expect(renderPaperElectronicCopy).not.toHaveBeenCalled()
})

it.each(["total_amount", "customer_name", "user_name", "issued_at"])(
	"rejects altered immutable %s evidence without rendering or writes",
	async field => {
		const f = fixture()
		f.row[field] = field === "total_amount" ? "999.00" : "altered"
		await expect(f.service.getCopy(42, "viewer")).rejects.toBeInstanceOf(ConflictException)
		expect(renderPaperElectronicCopy).not.toHaveBeenCalled()
		expect(f.execute).toHaveBeenCalledTimes(1)
	}
)

it("rejects a malformed server envelope instead of treating it as ordinary legacy notes", async () => {
	const f = fixture()
	f.row.details = '{"protocol":"paper-downtime-registration-v1","facts":'
	await expect(f.service.getCopy(42, "viewer")).rejects.toBeInstanceOf(ConflictException)
	expect(renderPaperElectronicCopy).not.toHaveBeenCalled()
})
