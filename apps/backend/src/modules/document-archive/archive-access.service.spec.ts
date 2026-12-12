import { ForbiddenException, NotFoundException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireCompanyActor,
} from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"

import { ArchiveAccessService } from "./archive-access.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Archive access tests must not connect to a database")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

const documentId = "c4c1bd33-5fd6-456b-bfe1-4f2d532fb8b0"
const actor = {
	id: "actor",
	companyId: "company-a",
	isAdmin: true,
	role: "administrator",
	branchId: 999,
}
function fixture() {
	const home = { isAdmin: false, role: "accountant", branchId: 2 }
	const source = { id: 15, companyId: "company-a", branchId: 2 }
	const document = {
		id: documentId,
		companyId: "company-a",
		invoiceId: 15,
		paymentId: 8 as number | null,
		sourceIdentity: { companyId: "company-a", invoiceId: 15, branchId: 2, paymentId: 8 } as unknown,
		legacyReceipt: { companyId: "company-a", branchId: "00002" } as unknown,
	}
	const state = {
		user: home as typeof home | null,
		source: source as typeof source | null,
		paymentInvoice: 15 as number | null,
		documents: [document],
		issuedRecord: { documentNumber: "INV-15", snapshot: { version: 1 } },
		branchExists: true,
	}
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("FROM users")) {
			// Catch the fresh-DB 42703 regression before a saved-document read.
			expect(query.sql).toContain('"users"."isAdmin" AS "isAdmin"')
			return { rows: state.user ? [state.user] : [] }
		}
		if (query.sql.includes("FROM branches")) return { rows: state.branchExists ? [{ id: 2 }] : [] }
		if (query.sql.includes('d.document_number AS "documentNumber",d.snapshot'))
			return { rows: [state.issuedRecord] }
		if (query.sql.includes("FROM transaction_documents")) return { rows: state.documents }
		if (query.sql.includes("FROM sales_payments"))
			return { rows: state.paymentInvoice === null ? [] : [{ invoiceId: state.paymentInvoice }] }
		if (query.sql.includes("FROM sales_invoice"))
			return { rows: state.source ? [state.source] : [] }
		throw new Error("Unexpected archive authorization query")
	})
	const access = Object.create(ArchiveAccessService.prototype) as ArchiveAccessService
	Object.defineProperty(access, "db", { value: { execute } })
	return { access, home, source, document, state, queries, execute }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(isPlatformAdministrator).mockReturnValue(false)
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
	jest
		.mocked(canWriteCompanyAccounting)
		.mockImplementation(value =>
			Boolean(value.companyId && (value.isAdmin || value.role === "accountant"))
		)
})

it("uses the fresh home branch and page grant rather than stale actor hints", async () => {
	const f = fixture()
	const scope = await f.access.authorizeList("actor", { invoiceId: 15, paymentId: 8 })
	expect(scope).toMatchObject({
		companyId: "company-a",
		branchId: 2,
		actor: { isAdmin: false, role: "accountant", branchId: 2 },
	})
	expect(assertActionPageAccess).toHaveBeenCalledWith(
		expect.objectContaining({ isAdmin: false, branchId: 2 }),
		expect.objectContaining({ routes: expect.arrayContaining(["/accounting/sales-invoice"]) }),
		{}
	)
	for (const query of f.queries) expect(query.sql).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i)
	const metadata = f.queries.find(query => query.sql.includes("FROM transaction_documents"))!
	expect(metadata.params).toEqual(["company-a", 15, 8])
	expect(metadata.sql).toContain("snapshot->'sourceIdentity'")
	expect(metadata.sql).not.toContain("SELECT snapshot")
	expect(metadata.sql).not.toContain("pdf_bytes")
})

it("denies a live cross-branch invoice before reading archive metadata", async () => {
	const f = fixture()
	f.source.branchId = 3
	await expect(f.access.authorizeList("actor", { invoiceId: 15 })).rejects.toBeInstanceOf(
		NotFoundException
	)
	expect(f.queries.some(query => query.sql.includes("FROM transaction_documents"))).toBe(false)
})

it("audits a payment-only metadata lookup against its authorized invoice", async () => {
	const f = fixture()
	const scope = await f.access.authorizeList("actor", { paymentId: 8 })
	jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(1)
	await f.access.recordArchiveLookup(scope, 1)
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId: "company-a",
			branchId: 2,
			userId: "actor",
			action: "read",
			entityName: "sales_invoice",
			entityId: "15",
			newValues: {
				accessMethod: "archive-metadata",
				invoiceId: 15,
				paymentId: 8,
				documentCount: 1,
			},
		})
	)
})

it("checks the fresh branch and requires an exact-byte audit for rendered invoice PDFs", async () => {
	const f = fixture()
	const bytes = Buffer.from("private invoice PDF")
	await expect(
		f.access.recordRenderedInvoicePdf("actor", { ...f.source, branchId: 3 }, bytes)
	).rejects.toBeInstanceOf(NotFoundException)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(null)
	await expect(f.access.recordRenderedInvoicePdf("actor", f.source, bytes)).rejects.toMatchObject({
		status: 503,
	})
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId: "company-a",
			branchId: 2,
			userId: "actor",
			entityId: "15",
			newValues: {
				accessMethod: "invoice-pdf-render",
				invoiceId: 15,
				format: "pdf",
				byteSize: bytes.length,
				sha256: createHash("sha256").update(bytes).digest("hex"),
			},
		})
	)
	expect(JSON.stringify(jest.mocked(recordWorkspaceAudit).mock.calls)).not.toContain(
		bytes.toString()
	)
})

it("reads the earliest saved issued invoice under the authorized company and branch", async () => {
	const f = fixture()
	f.document.paymentId = null
	f.document.sourceIdentity = { ...f.source, invoiceId: 15, paymentId: null }
	await expect(f.access.readIssuedInvoice("actor", 15)).resolves.toMatchObject({
		companyId: "company-a",
		...f.state.issuedRecord,
		auditAccess: { companyId: "company-a", documentId, invoiceId: 15, archivedBranchId: 2 },
	})
	const [metadata, content] = f.queries.filter(query =>
		query.sql.includes("FROM transaction_documents")
	)
	expect(metadata?.sql).toContain("ORDER BY d.created_at ASC,d.id ASC LIMIT 1")
	expect(content?.params).toEqual([documentId, "company-a", 15])
	for (const query of [metadata, content]) {
		expect(query?.sql).toContain(
			"d.kind='invoice' AND d.event='invoice_posted' AND d.payment_id IS NULL"
		)
		expect(query?.sql).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i)
	}
})

it("rejects a cross-branch saved invoice before reading any snapshot content", async () => {
	const f = fixture()
	f.document.paymentId = null
	f.document.sourceIdentity = { ...f.source, invoiceId: 15, branchId: 3, paymentId: null }
	await expect(f.access.readIssuedInvoice("actor", 15)).rejects.toBeInstanceOf(ForbiddenException)
	expect(
		f.queries.some(query => query.sql.includes('d.document_number AS "documentNumber",d.snapshot'))
	).toBe(false)
})

it("denies an issued archive whose captured company does not match the authorized workspace", async () => {
	const f = fixture()
	f.document.paymentId = null
	f.document.sourceIdentity = {
		...f.source,
		companyId: "other-company",
		invoiceId: 15,
		paymentId: null,
	}
	await expect(f.access.readIssuedInvoice("actor", 15)).rejects.toBeInstanceOf(NotFoundException)
	expect(
		f.queries.some(query => query.sql.includes('d.document_number AS "documentNumber",d.snapshot'))
	).toBe(false)
})

it("returns not found if an invoice has no issued archive", async () => {
	const f = fixture()
	f.state.documents.length = 0
	await expect(f.access.readIssuedInvoice("actor", 15)).rejects.toBeInstanceOf(NotFoundException)
	expect(
		f.queries.some(query => query.sql.includes('d.document_number AS "documentNumber",d.snapshot'))
	).toBe(false)
})

it("denies a known document UUID belonging to another live branch", async () => {
	const f = fixture()
	f.source.branchId = 3
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
		NotFoundException
	)
})

it("normalizes a valid uppercase UUID before querying and comparing its stored identity", async () => {
	const f = fixture()
	await expect(
		f.access.authorizeDocument("actor", documentId.toUpperCase())
	).resolves.toMatchObject({ companyId: "company-a", branchId: 2 })
	expect(f.queries.find(query => query.sql.includes("FROM transaction_documents"))!.params).toEqual(
		[documentId, "company-a"]
	)
})

it("denies source reads when fresh home assignment or page permission is unavailable", async () => {
	const f = fixture()
	f.state.user = null
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
		ForbiddenException
	)
	expect(f.queries).toHaveLength(1)
	f.state.user = f.home
	jest.mocked(assertActionPageAccess).mockRejectedValue(new ForbiddenException())
	await expect(f.access.authorizeList("actor", { invoiceId: 15 })).rejects.toBeInstanceOf(
		ForbiddenException
	)
	expect(f.queries).toHaveLength(2)
})

it("denies a branch assignment outside the selected company before source reads", async () => {
	const f = fixture()
	f.state.branchExists = false
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
		ForbiddenException
	)
	expect(f.queries).toHaveLength(2)
	expect(f.queries[1]!.params).toEqual([2, "company-a"])
})

it("validates a requested payment belongs to the requested invoice", async () => {
	const f = fixture()
	f.state.paymentInvoice = 16
	await expect(
		f.access.authorizeList("actor", { invoiceId: 15, paymentId: 8 })
	).rejects.toBeInstanceOf(NotFoundException)
	expect(f.queries.some(query => query.sql.includes("FROM transaction_documents"))).toBe(false)
})

it("denies receipt content when the live payment points to a different invoice", async () => {
	const f = fixture()
	f.state.paymentInvoice = 16
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
		NotFoundException
	)
})

it("denies document metadata from another company despite a known UUID", async () => {
	const f = fixture()
	f.document.companyId = "foreign"
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
		NotFoundException
	)
	expect(f.queries.find(query => query.sql.includes("FROM transaction_documents"))!.params).toEqual(
		[documentId, "company-a"]
	)
})

it("allows retained orphan content using strict frozen internal branch provenance without expiry", async () => {
	const f = fixture()
	f.state.source = null
	f.state.paymentInvoice = null
	expect(await f.access.authorizeDocument("actor", documentId)).toMatchObject({
		companyId: "company-a",
		branchId: 2,
	})
	expect(f.queries.map(query => query.sql).join(" ")).not.toMatch(
		/created_at|expires_at|accepted_at|ready_at|now\(/i
	)
})

it.each([
	["pdf", "read", undefined],
	["zip", "export", "bir-cas-v2.2-files-preview"],
] as const)(
	"records the authenticated %s checksum and retired source branch without storing file contents",
	async (format, action, profile) => {
		const f = fixture()
		f.home.isAdmin = true
		f.state.source = null
		f.state.paymentInvoice = null
		const scope = await f.access.authorizeDocument("actor", documentId)
		const bytes = Buffer.from("test private file contents")
		jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(1)
		await f.access.recordDocumentDelivery(scope, format, bytes, profile)
		expect(recordWorkspaceAudit).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				companyId: "company-a",
				branchId: null,
				userId: "actor",
				action,
				module: "sales-invoice",
				entityName: "transaction_documents",
				entityId: documentId,
				newValues: {
					invoiceId: 15,
					archiveBranchId: 2,
					format,
					...(profile ? { profile } : {}),
					byteSize: bytes.length,
					sha256: createHash("sha256").update(bytes).digest("hex"),
				},
			})
		)
		expect(JSON.stringify(jest.mocked(recordWorkspaceAudit).mock.calls)).not.toContain(
			"private file contents"
		)
	}
)

it.each(["2", "00002", null])(
	"does not infer an orphan's internal branch from legacy value %s",
	async branchId => {
		const f = fixture()
		f.state.source = null
		f.state.paymentInvoice = null
		f.document.sourceIdentity = null
		f.document.legacyReceipt = { companyId: "company-a", branchId }
		await expect(f.access.authorizeDocument("actor", documentId)).rejects.toThrow(
			"company-wide authorized review"
		)
	}
)

it("allows a verified numeric legacy internal branch fallback for a retained orphan", async () => {
	const f = fixture()
	f.state.source = null
	f.state.paymentInvoice = null
	f.document.sourceIdentity = null
	f.document.legacyReceipt = { companyId: "company-a", branchId: 2 }
	await expect(f.access.authorizeDocument("actor", documentId)).resolves.toMatchObject({
		branchId: 2,
	})
})

it("allows a live invoice to establish scope when legacy display-code provenance is unknown", async () => {
	const f = fixture()
	f.document.sourceIdentity = null
	await expect(f.access.authorizeDocument("actor", documentId)).resolves.toMatchObject({
		branchId: 2,
	})
})

it("requires review for a branch-restricted caller when live and frozen branches conflict", async () => {
	const f = fixture()
	f.document.sourceIdentity = { companyId: "company-a", invoiceId: 15, branchId: 3, paymentId: 8 }
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toThrow(
		"company-wide authorized review"
	)
	f.home.isAdmin = true
	await expect(f.access.authorizeDocument("actor", documentId)).resolves.toMatchObject({
		branchId: null,
	})
})

it("retains company-wide authorized access to owned legacy orphans with unknown branches", async () => {
	const f = fixture()
	f.home.isAdmin = true
	f.state.source = null
	f.state.paymentInvoice = null
	f.document.sourceIdentity = null
	f.document.legacyReceipt = { companyId: "company-a", branchId: "00002" }
	await expect(f.access.authorizeDocument("actor", documentId)).resolves.toMatchObject({
		companyId: "company-a",
		branchId: null,
	})
})

it.each([
	{ companyId: "foreign", invoiceId: 15, branchId: 2, paymentId: 8 },
	{ companyId: "company-a", invoiceId: 99, branchId: 2, paymentId: 8 },
	{ companyId: "company-a", invoiceId: 15, branchId: "00002", paymentId: 8 },
	{ companyId: "company-a", invoiceId: 15, branchId: 2, paymentId: 99 },
])(
	"denies inconsistent captured identity even for company administrators: %j",
	async sourceIdentity => {
		const f = fixture()
		f.home.isAdmin = true
		f.document.sourceIdentity = sourceIdentity
		await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
			NotFoundException
		)
	}
)

it("denies a contradictory legacy receipt company even with valid new identity", async () => {
	const f = fixture()
	f.home.isAdmin = true
	f.document.legacyReceipt = { companyId: "foreign", branchId: 2 }
	await expect(f.access.authorizeDocument("actor", documentId)).rejects.toBeInstanceOf(
		NotFoundException
	)
})

it("keeps read-only content access while rejecting retry before document metadata reads", async () => {
	const f = fixture()
	jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, workspaceRole: "viewer" } as never)
	await expect(f.access.authorizeDocument("actor", documentId)).resolves.toMatchObject({
		companyId: "company-a",
	})
	f.queries.splice(0)
	await expect(
		f.access.authorizeDocument("actor", documentId, { write: true })
	).rejects.toBeInstanceOf(ForbiddenException)
	expect(f.queries).toHaveLength(1)
	f.home.role = "user"
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	await expect(
		f.access.authorizeDocument("actor", documentId, { write: true })
	).rejects.toBeInstanceOf(ForbiddenException)
})

it("rechecks the invoice reached through a retained payment archive before listing", async () => {
	const f = fixture()
	f.state.paymentInvoice = null
	f.source.branchId = 3
	await expect(f.access.authorizeList("actor", { paymentId: 8 })).rejects.toBeInstanceOf(
		NotFoundException
	)
})

it("does not list multiple invoice relationships for one payment archive", async () => {
	const f = fixture()
	f.state.paymentInvoice = null
	f.state.documents.push({ ...f.document, invoiceId: 16 })
	await expect(f.access.authorizeList("actor", { paymentId: 8 })).rejects.toBeInstanceOf(
		NotFoundException
	)
})

it("keeps explicitly authorized platform support workspace authority while rereading its home user", async () => {
	jest.mocked(isPlatformAdministrator).mockReturnValue(true)
	const f = fixture()
	const selected = {
		...actor,
		companyId: "client-company",
		homeCompanyId: "home-company",
		isClientWorkspace: true,
		isAdmin: false,
		role: "accountant",
		workspaceRole: "viewer",
	}
	jest.mocked(requireCompanyActor).mockResolvedValue(selected as never)
	f.source.companyId = "client-company"
	f.document.companyId = "client-company"
	f.document.sourceIdentity = {
		companyId: "client-company",
		invoiceId: 15,
		branchId: 2,
		paymentId: 8,
	}
	f.document.legacyReceipt = { companyId: "client-company", branchId: "00002" }
	await runWorkspaceContext(async () => {
		bindWorkspaceActor(selected as never, actor as never, "session")
		await expect(f.access.authorizeDocument("actor", documentId)).resolves.toMatchObject({
			companyId: "client-company",
			branchId: null,
		})
	})
	expect(f.queries[0]!.params).toEqual(["actor", "home-company"])
	expect(f.queries.some(query => query.sql.includes("FROM branches"))).toBe(false)
	expect(
		f.queries.find(query => query.sql.includes("FROM transaction_documents"))!.params
	).toContain("client-company")
})

it("returns an empty permitted list for a live source with no archives, but not for an unknown source", async () => {
	const f = fixture()
	f.state.documents = []
	await expect(f.access.authorizeList("actor", { invoiceId: 15 })).resolves.toMatchObject({
		companyId: "company-a",
	})
	f.state.source = null
	await expect(f.access.authorizeList("actor", { invoiceId: 15 })).rejects.toBeInstanceOf(
		NotFoundException
	)
})
