import { BadRequestException, ConflictException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { BirEisReconciliationInputSchema } from "@repo/contracts/src/modules/v1/bir-eis/bir-eis.schema"

import type { CompanyBranchScope } from "@/common/security/company-branch-scope"

import { eisPayloadHash, type EisExecutor } from "./eis-repository"
import { EIS_STATUSES } from "./eis-types"

type Row = Record<string, unknown>
const object = (value: unknown): Row | null =>
	value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Row) : null
const records = (value: unknown): Row[] =>
	Array.isArray(value) ? value.map(object).filter((row): row is Row => row !== null) : []
const positiveId = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value > 0

/** Accept recorded decimal strings and exact JSON decimal numbers; never round invalid samples. */
function cents(value: unknown): bigint | null {
	if (typeof value !== "string" && typeof value !== "number") return null
	if (typeof value === "number" && !Number.isFinite(value)) return null
	const text = String(value)
	if (text.length > 32 || !/^\d+(?:\.\d{1,2})?$/.test(text)) return null
	const [whole, fraction = ""] = text.split(".")
	const result = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
	return typeof value === "number" && result > BigInt(Number.MAX_SAFE_INTEGER) ? null : result
}

export type LocalArchiveIssue =
	| "LOCAL_ARCHIVE_MISSING"
	| "LOCAL_ARCHIVE_INVALID"
	| "LOCAL_ARCHIVE_NUMBER_MISMATCH"
	| "LOCAL_ARCHIVE_AMOUNT_MISMATCH"
	| "LOCAL_ARCHIVE_INCOMPLETE"

/**
 * The checks of a live invoice against its own saved archive. They read no
 * EIS fact, so `GET /einvoice/local-archive-checks` (RON-365) shares them.
 */
export function localArchiveIssues(row: Row, companyId: string): LocalArchiveIssue[] {
	const issues: LocalArchiveIssue[] = []
	const archive = object(row.archive),
		receipt = object(archive?.receipt)
	const invoiceNo = typeof row.invoiceNo === "string" ? row.invoiceNo : null
	if (!archive && row.archiveExpected !== false) issues.push("LOCAL_ARCHIVE_MISSING")
	else if (archive) {
		const identity = object(archive.sourceIdentity)
		const amount = cents(receipt?.netAmount),
			vat = cents(receipt?.outputVat)
		if (
			!receipt ||
			receipt.companyId !== companyId ||
			receipt.isDraft === true ||
			amount === null ||
			vat === null ||
			(identity &&
				(identity.companyId !== companyId ||
					identity.invoiceId !== row.invoiceId ||
					(row.branchId !== undefined && identity.branchId !== row.branchId)))
		)
			issues.push("LOCAL_ARCHIVE_INVALID")
		else {
			if (archive.documentNumber !== invoiceNo || receipt.documentNo !== archive.documentNumber)
				issues.push("LOCAL_ARCHIVE_NUMBER_MISMATCH")
			if (amount !== cents(row.netAmount) || vat !== cents(row.outputVat))
				issues.push("LOCAL_ARCHIVE_AMOUNT_MISMATCH")
		}
		if (archive.status !== "ready") issues.push("LOCAL_ARCHIVE_INCOMPLETE")
	}
	return issues
}

export function diagnoseInvoiceEvidence(row: Row, companyId: string) {
	if (!positiveId(row.invoiceId))
		throw new ConflictException("A reconciliation source ID needs review.")
	const issues = new Set<string>()
	const archive = object(row.archive)
	const live = typeof row.invoiceStatus === "string"
	const invoiceNo = typeof row.invoiceNo === "string" ? row.invoiceNo : null
	if (!live) issues.add("LOCAL_INVOICE_MISSING")
	else for (const issue of localArchiveIssues(row, companyId)) issues.add(issue)
	const submissions = records(row.submissions)
	const count = Number(row.submissionCount ?? 0)
	if (!Number.isSafeInteger(count) || count < 0 || submissions.length !== Math.min(count, 2))
		issues.add("RETAINED_SOURCE_INVALID")
	if (count > 1) issues.add("RETAINED_DUPLICATE")
	const statuses = new Set<string>()
	for (const submission of submissions) {
		if (row.archiveExpected === false) issues.add("RETAINED_SOURCE_MISMATCH")
		const status = String(submission.status)
		statuses.add(EIS_STATUSES.includes(status as never) ? status : "unknown")
		if (status === "rejected") issues.add("RETAINED_REJECTED")
		else if (status !== "accepted") issues.add("RETAINED_INCOMPLETE")
		if (status === "accepted" && (!submission.acceptedAt || !submission.submitId))
			issues.add("RETAINED_INCOMPLETE")
		const snapshot = object(submission.snapshot)
		const isCasArchive = snapshot?.version === 2 && snapshot.profile === "cas-v2.2"
		const isLegacy = snapshot?.version === 1 && snapshot.profile === "cas-v2.1"
		const archiveSource = isCasArchive ? object(snapshot.archive) : null
		const sourceReceipt = object(archiveSource?.receipt)
		const eisSource = object(archiveSource?.eisSource)
		const invoice = object(isCasArchive ? eisSource?.invoice : snapshot?.invoice)
		if (
			!snapshot ||
			(!isLegacy && !isCasArchive) ||
			(isCasArchive &&
				(typeof snapshot.archiveDocumentId !== "string" ||
					!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(snapshot.archiveDocumentId) ||
					archiveSource?.version !== 1 ||
					sourceReceipt?.isDraft !== false ||
					sourceReceipt.isElectronicInvoice !== true ||
					eisSource?.version !== 1 ||
					eisSource.profile !== "issued-invoice-sales-reporting-v1")) ||
			!invoice ||
			cents(invoice.netAmount) === null ||
			cents(invoice.outputVatAmount) === null
		)
			issues.add("RETAINED_SOURCE_INVALID")
		else {
			if (
				submission.companyId !== companyId ||
				submission.invoiceId !== row.invoiceId ||
				invoice.companyId !== companyId ||
				invoice.id !== row.invoiceId ||
				invoice.documentNo !== submission.documentNo ||
				(isCasArchive &&
					(sourceReceipt?.companyId !== companyId ||
						sourceReceipt.documentNo !== submission.documentNo ||
						(archive && snapshot.archiveDocumentId !== archive.documentId))) ||
				(live &&
					(submission.documentNo !== invoiceNo ||
						cents(invoice.netAmount) !== cents(row.netAmount) ||
						cents(invoice.outputVatAmount) !== cents(row.outputVat)))
			)
				issues.add("RETAINED_SOURCE_MISMATCH")
			try {
				if (
					Buffer.byteLength(JSON.stringify(snapshot)) > 1024 * 1024 ||
					eisPayloadHash(snapshot) !== submission.payloadHash
				)
					issues.add("RETAINED_HASH_MISMATCH")
			} catch {
				issues.add("RETAINED_SOURCE_INVALID")
			}
		}
		const results = records(submission.results)
		if (results.some(result => result.status === "rejected")) issues.add("RETAINED_REJECTED")
		if (status === "accepted" && results.length === 0) issues.add("RETAINED_INCOMPLETE")
		if (
			(submission.results !== null &&
				submission.results !== undefined &&
				(!Array.isArray(submission.results) || results.length !== submission.results.length)) ||
			new Set(results.map(result => result.invoiceUid)).size !== results.length ||
			results.some(
				result =>
					typeof result.invoiceUid !== "string" ||
					!/^[A-Za-z0-9]{24}$/.test(result.invoiceUid) ||
					!(result.status === "accepted"
						? result.code === "SUC001"
						: typeof result.code === "string" && /^(?:SYN|ERR)[0-9]{3}$/.test(result.code)) ||
					!["accepted", "rejected"].includes(String(result.status)) ||
					(status === "accepted" && result.status === "rejected") ||
					(status === "rejected" && result.status === "accepted")
			)
		)
			issues.add("RETAINED_RESULT_INCONSISTENT")
	}
	return {
		invoiceId: row.invoiceId,
		invoiceNo,
		invoiceStatus: live ? String(row.invoiceStatus) : null,
		evidenceScope: count > 0 ? ("retained_certification" as const) : ("local_only" as const),
		retainedSubmissionCount: Number.isSafeInteger(count) && count >= 0 ? count : 0,
		retainedStatuses: [...statuses],
		issues: [...issues],
	}
}

/** An issued electronic invoice `i`, which should have a saved archive. */
export const archiveExpectedSql = () =>
	sql`(i.record_origin='system_issued' AND coalesce(to_jsonb(i)->>'manual_serial','')=''
		AND (i.status IN ('posted','paid','partially_paid') OR i.posted_at IS NOT NULL
			OR i.canonical_journal_entry_id IS NOT NULL OR EXISTS (SELECT 1 FROM transaction_documents original
				WHERE original.company_id=i.company_id AND original.invoice_id=i.id AND original.kind='invoice'
				AND original.event IN ('invoice_posted','current_record_preserved'))))`

/** The issuance archive of page row `p`, with only the facts the checks compare. */
export const localArchiveSql = (companyId: string) =>
	sql`SELECT jsonb_build_object('documentId',d.id,'documentNumber',d.document_number,'status',d.status,
				'sourceIdentity',d.snapshot->'sourceIdentity','receipt',jsonb_build_object(
				'companyId',d.snapshot->'receipt'->'companyId','documentNo',d.snapshot->'receipt'->'documentNo',
				'isDraft',d.snapshot->'receipt'->'isDraft','netAmount',d.snapshot->'receipt'->'netAmount',
				'outputVat',d.snapshot->'receipt'->'outputVat')) AS archive
			FROM transaction_documents d WHERE d.company_id=${companyId} AND d.invoice_id=p.id
				AND d.kind='invoice' AND d.event IN ('invoice_posted','current_record_preserved')
			ORDER BY (d.event='invoice_posted') DESC,d.created_at,d.id LIMIT 1`

/** Read-only, bounded source checks. Gated capture is never inferred to be a missing transmission. */
export async function loadInvoiceReconciliation(
	db: EisExecutor,
	scope: Pick<CompanyBranchScope, "companyId" | "branchId">,
	rawInput: unknown
) {
	const parsed = BirEisReconciliationInputSchema.safeParse(rawInput ?? {})
	if (!parsed.success)
		throw new BadRequestException("Use a valid reconciliation page of at most 50 invoices.")
	const { limit, afterInvoiceId = 0 } = parsed.data
	const branch = scope.branchId === null ? sql`` : sql`AND i.branch_id = ${scope.branchId}`
	const archiveExpected = archiveExpectedSql()
	const result = await db.execute(sql`
		WITH candidate AS (
			SELECT i.id FROM sales_invoice i WHERE i.company_id=${scope.companyId} ${branch}
				AND ${archiveExpected}
				AND i.status IN ('posted','paid','partially_paid','voided','refunded','cancelled')
			UNION
			SELECT s.invoice_id FROM public.eis_submissions s
			LEFT JOIN sales_invoice i ON i.id=s.invoice_id AND i.company_id=s.company_id
			WHERE s.company_id=${scope.companyId} AND s.environment='certification'
				AND s.event_type='invoice_posted'
				AND ((i.id IS NOT NULL ${branch}) OR (i.id IS NULL AND ${scope.branchId === null}))
		), page AS (SELECT id FROM candidate WHERE id>${afterInvoiceId} ORDER BY id LIMIT ${limit + 1})
		SELECT p.id AS "invoiceId", i.branch_id AS "branchId", i.invoice_no AS "invoiceNo", i.status::text AS "invoiceStatus",
			${archiveExpected} AS "archiveExpected",
			i.net_amount::text AS "netAmount", i.output_vat_amount::text AS "outputVat", a.archive,
			COALESCE(s.count,0)::int AS "submissionCount", COALESCE(s.submissions,'[]'::jsonb) AS submissions
		FROM page p LEFT JOIN sales_invoice i ON i.id=p.id AND i.company_id=${scope.companyId}
		LEFT JOIN LATERAL (
			${localArchiveSql(scope.companyId)}
		) a ON true
		LEFT JOIN LATERAL (
			SELECT max(v.count) AS count,jsonb_agg(jsonb_build_object(
				'id',v.id,'companyId',v.company_id,'invoiceId',v.invoice_id,'documentNo',v.document_no,
				'status',v.status,'submitId',v.submit_id,'acceptedAt',v.accepted_at,'attemptCount',v.attempt_count,
				'snapshot',v.snapshot,'payloadHash',v.payload_hash,'results',(
					SELECT t.document_results FROM public.eis_submission_attempts t WHERE t.company_id=v.company_id
						AND t.submission_id=v.id AND t.status<>'started'
					ORDER BY t.attempt_no DESC,t.completed_at DESC NULLS LAST,t.id DESC LIMIT 1))) AS submissions
			FROM (SELECT e.*,count(*) OVER() AS count FROM public.eis_submissions e
				WHERE e.company_id=${scope.companyId} AND e.invoice_id=p.id
					AND e.environment='certification' AND e.event_type='invoice_posted'
				ORDER BY e.created_at,e.id LIMIT 2) v
		) s ON true ORDER BY p.id
	`)
	const found = Array.isArray(result) ? result : ((result as { rows?: Row[] })?.rows ?? [])
	const page = found.slice(0, limit).map(row => diagnoseInvoiceEvidence(row, scope.companyId))
	return {
		generatedAt: new Date().toISOString(),
		integrationStatus: "gated" as const,
		captureExpected: false as const,
		rows: page,
		hasMore: found.length > limit,
		nextAfterInvoiceId: found.length > limit ? (page.at(-1)?.invoiceId ?? null) : null,
	}
}
