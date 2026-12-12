import { PgDialect } from "drizzle-orm/pg-core"

import { diagnoseInvoiceEvidence, loadInvoiceReconciliation } from "./eis-reconciliation"
import { eisPayloadHash } from "./eis-repository"

function facts() {
	const snapshot = {
		version: 1,
		profile: "cas-v2.1",
		invoice: {
			id: 7,
			companyId: "company-a",
			documentNo: "BR-007",
			netAmount: "112.00",
			outputVatAmount: "12.00",
		},
	}
	return {
		invoiceId: 7,
		invoiceNo: "BR-007",
		invoiceStatus: "posted",
		netAmount: "112.00",
		outputVat: "12.00",
		archive: {
			documentNumber: "BR-007",
			status: "ready",
			receipt: { companyId: "company-a", documentNo: "BR-007", netAmount: 112, outputVat: 12 },
			sourceIdentity: { companyId: "company-a", invoiceId: 7, branchId: 3 },
		},
		submissionCount: 1,
		submissions: [
			{
				id: "retained-a",
				companyId: "company-a",
				invoiceId: 7,
				documentNo: "BR-007",
				status: "accepted",
				submitId: "20146IT4-20261201-aabbccddeeff",
				acceptedAt: "2026-12-01T00:00:00Z",
				attemptCount: 1,
				snapshot,
				payloadHash: eisPayloadHash(snapshot),
				results: [{ invoiceUid: "2026120120146IT40000000S", status: "accepted", code: "SUC001" }],
			},
		],
	}
}

it("does not call a gated new invoice a missing transmission", () => {
	const row = facts()
	row.submissionCount = 0
	row.submissions = []
	expect(diagnoseInvoiceEvidence(row, "company-a")).toMatchObject({
		evidenceScope: "local_only",
		issues: [],
	})
})

it("flags missing expected local archives and duplicate retained captures without repairing them", () => {
	const row = facts()
	row.archive = null as never
	row.submissionCount = 2
	const before = structuredClone(row)
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toEqual(
		expect.arrayContaining(["LOCAL_ARCHIVE_MISSING", "RETAINED_DUPLICATE"])
	)
	expect(row).toEqual(before)
})

it("flags rejected and incomplete retained evidence while leaving the status as recorded", () => {
	const row = facts()
	row.submissions[0]!.status = "rejected"
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toContain("RETAINED_REJECTED")
	row.submissions[0]!.status = "awaiting_result"
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toContain("RETAINED_INCOMPLETE")
})

it("compares exact decimal strings and saved numeric receipt values without rounding corrupt samples", () => {
	const valid = facts()
	expect(diagnoseInvoiceEvidence(valid, "company-a").issues).toEqual([])
	for (const bad of ["112oops", "1e2", -1, Number.NaN, 112.001, "9007199254740992.001"]) {
		const row = facts()
		row.archive.receipt.netAmount = bad as never
		expect(diagnoseInvoiceEvidence(row, "company-a").issues).toContain("LOCAL_ARCHIVE_INVALID")
	}
	valid.archive.receipt.netAmount = "111.99" as never
	expect(diagnoseInvoiceEvidence(valid, "company-a").issues).toContain(
		"LOCAL_ARCHIVE_AMOUNT_MISMATCH"
	)
})

it("matches a v2.2 archive-backed submission with more than one accepted tax-class result", () => {
	const row = facts()
	const archiveDocumentId = "d082aec3-b2a0-48c1-aad5-70cf0b5de4d8"
	const original = row.submissions[0]!
	const snapshot = {
		version: 2,
		profile: "cas-v2.2",
		archiveDocumentId,
		archive: {
			version: 1,
			receipt: {
				companyId: "company-a",
				documentNo: "BR-007",
				isDraft: false,
				isElectronicInvoice: true,
			},
			eisSource: {
				version: 1,
				profile: "issued-invoice-sales-reporting-v1",
				invoice: original.snapshot.invoice,
			},
		},
	}
	const evidence = {
		...row,
		archive: { ...row.archive, documentId: archiveDocumentId },
		submissions: [
			{
				...original,
				snapshot,
				payloadHash: eisPayloadHash(snapshot),
				results: [
					...original.results,
					{ invoiceUid: "2026120120146IT40000000T", status: "accepted", code: "SUC001" },
				],
			},
		],
	}
	expect(diagnoseInvoiceEvidence(evidence, "company-a").issues).toEqual([])
	evidence.archive.documentId = "8cd2a46d-9057-49b9-a298-447cf77721c2"
	expect(diagnoseInvoiceEvidence(evidence, "company-a").issues).toContain(
		"RETAINED_SOURCE_MISMATCH"
	)
})

it("does not accept mismatched company/source hashes or contradictory mixed results as confirmed matches", () => {
	const row = facts()
	row.submissions[0]!.snapshot.invoice.companyId = "company-b"
	row.submissions[0]!.results = [
		{ invoiceUid: "2026120120146IT40000000S", status: "rejected", code: "ERR001" },
	] as never
	const result = diagnoseInvoiceEvidence(row, "company-a")
	expect(result.issues).toEqual(
		expect.arrayContaining([
			"RETAINED_SOURCE_MISMATCH",
			"RETAINED_HASH_MISMATCH",
			"RETAINED_RESULT_INCONSISTENT",
		])
	)
})

it("flags retained orphan invoice references without inventing a live invoice", () => {
	const row = facts()
	row.invoiceStatus = null as never
	row.invoiceNo = null as never
	row.archive = null as never
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toContain("LOCAL_INVOICE_MISSING")
})

it("does not invent an issued archive requirement for an unissued cancelled draft", () => {
	const row = {
		...facts(),
		invoiceStatus: "cancelled",
		archiveExpected: false,
		archive: null,
		submissionCount: 0,
		submissions: [],
	}
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toEqual([])
})

it("identifies rejected results in a mixed needs-review record and malformed count evidence", () => {
	const row = facts()
	row.submissions[0]!.status = "needs_review"
	row.submissions[0]!.results.push({
		invoiceUid: "2026120120146IT40000000T",
		status: "rejected",
		code: "ERR001",
	})
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toEqual(
		expect.arrayContaining(["RETAINED_REJECTED", "RETAINED_INCOMPLETE"])
	)
	row.submissionCount = 0
	expect(diagnoseInvoiceEvidence(row, "company-a").issues).toContain("RETAINED_SOURCE_INVALID")
})

it("bounds keyset pages and company/branch predicates before reading frozen facts", async () => {
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		return { rows: [facts(), { ...facts(), invoiceId: 8 }] }
	})
	const result = await loadInvoiceReconciliation(
		{ execute },
		{ companyId: "company-a", branchId: 3 },
		{ limit: 1, afterInvoiceId: 6 }
	)
	expect(result.rows).toHaveLength(1)
	expect(result).toMatchObject({
		hasMore: true,
		nextAfterInvoiceId: 7,
		integrationStatus: "gated",
		captureExpected: false,
	})
	expect(queries[0]!.params).toEqual(expect.arrayContaining(["company-a", 3, 6, 2]))
	expect(queries[0]!.sql).toContain("i.branch_id")
	expect(queries[0]!.sql).toContain("LIMIT")
	expect(queries[0]!.sql).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/)
	await expect(
		loadInvoiceReconciliation({ execute }, { companyId: "company-a", branchId: 3 }, { limit: 51 })
	).rejects.toThrow()
	expect(execute).toHaveBeenCalledTimes(1)
})
