import { sql } from "drizzle-orm"

import type { DocumentSnapshot } from "@/modules/document-archive/archive-types"

import { isEisSubmissionInReportingScope, loadEisReportingScope } from "./eis-reporting-scope"
import { enqueueEisSubmission, type EisExecutor } from "./eis-repository"
import { isStandaloneEisAuthorized } from "./eis-standalone-policy"

type IssuedCapture = {
	companyId: string
	branchId: number | null
	documentNo: string
	ownBilling: boolean
	version: DocumentSnapshot["version"]
	identity: DocumentSnapshot["sourceIdentity"]
	receipt: Pick<
		DocumentSnapshot["receipt"],
		"companyId" | "documentNo" | "isDraft" | "isElectronicInvoice"
	>
	hasGroupDiscount: boolean
	eisSource: DocumentSnapshot["eisSource"]
}

/** Reuse the immutable issuance facts rather than fetching current buyer, seller or tax settings. */
export async function capturePostedInvoiceForEis(
	tx: EisExecutor,
	invoiceId: number,
	archiveDocumentId: string | null
) {
	if (!isStandaloneEisAuthorized()) return null
	const reportingScope = loadEisReportingScope()
	if (!reportingScope) return null
	if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0 || !archiveDocumentId)
		throw new Error("EIS_POSTED_SOURCE_MISSING")
	const result = (await tx.execute(sql`
		SELECT d.company_id AS "companyId", i.branch_id AS "branchId", d.document_number AS "documentNo",
			i.own_billing AS "ownBilling",
			d.snapshot->'version' AS version, d.snapshot->'sourceIdentity' AS identity,
			jsonb_build_object('companyId',d.snapshot->'receipt'->'companyId',
				'documentNo',d.snapshot->'receipt'->'documentNo','isDraft',d.snapshot->'receipt'->'isDraft',
				'isElectronicInvoice',d.snapshot->'receipt'->'isElectronicInvoice') AS receipt,
			COALESCE(d.snapshot->'receipt'->'groupDiscountAllocation'<>'null'::jsonb,false) AS "hasGroupDiscount",
			d.snapshot->'eisSource' AS "eisSource"
		FROM transaction_documents d
		JOIN sales_invoice i ON i.id=d.invoice_id AND i.company_id=d.company_id AND i.invoice_no=d.document_number
		WHERE d.id=${archiveDocumentId}::uuid AND i.id=${invoiceId} AND d.kind='invoice' AND d.event='invoice_posted'
			AND d.payment_id IS NULL AND i.record_origin='system_issued' AND i.status IN('posted','paid','partially_paid')
	`)) as IssuedCapture[] | { rows?: IssuedCapture[] } | null
	const issued = (Array.isArray(result) ? result : result?.rows)?.[0]
	if (!issued) throw new Error("EIS_POSTED_SOURCE_MISSING")
	if (!isEisSubmissionInReportingScope(reportingScope, issued.companyId, issued)) return null
	const { companyId, documentNo, identity, receipt, eisSource } = issued
	if (
		issued.version !== 1 ||
		identity?.companyId !== companyId ||
		identity.invoiceId !== invoiceId ||
		identity.branchId !== issued.branchId ||
		identity.paymentId !== null ||
		receipt?.companyId !== companyId ||
		receipt.documentNo !== documentNo ||
		receipt.isDraft !== false ||
		receipt.isElectronicInvoice !== true ||
		eisSource?.version !== 1 ||
		eisSource.profile !== "issued-invoice-sales-reporting-v1" ||
		eisSource.invoice?.id !== invoiceId ||
		eisSource.invoice.companyId !== companyId ||
		eisSource.invoice.documentNo !== documentNo
	)
		throw new Error("EIS_POSTED_SOURCE_MISMATCH")
	return enqueueEisSubmission(tx, {
		companyId,
		invoiceId,
		documentNo,
		snapshot: {
			version: 2,
			profile: "cas-v2.2",
			archiveDocumentId,
			ownBilling: issued.ownBilling === true,
			archive: {
				version: 1,
				receipt: {
					companyId,
					documentNo,
					isDraft: false,
					isElectronicInvoice: true,
					// The mapper needs the restriction, never the beneficiaries' details.
					...(issued.hasGroupDiscount ? { groupDiscountAllocation: true } : {}),
				},
				eisSource,
			},
		},
	})
}
