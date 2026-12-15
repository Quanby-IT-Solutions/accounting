import type { DBClient } from "@repo/db/client"

import type { OfflineMutationIdentity } from "../workspace-data/offline.model"
import type { invoiceTotalsPreview } from "./invoice-totals-preview"
import type { OfflineNumberClaim } from "./offline-number-claim"

/** RON-342: the reserved number claimed for an invoice a phone issued offline. */
export type OfflineIssueClaim = {
	invoiceNo: string
	blockId: number
	seriesCode: string
	seriesNumber: number
}

/**
 * RON-342: hooks the offline-issue sync runs inside the creation transaction:
 * `claim` replaces number allocation, `recorded` runs after the invoice and its
 * lines are written (provenance, totals comparison, audit). Set only by
 * OfflineIssuedInvoiceService, only with OFFLINE_NUMBER_RESERVATION_ENABLED on.
 */
export type OfflineIssueHooks = {
	claim: (
		tx: DBClient,
		context: { documentType: string; issuingBranchId: number | null | undefined }
	) => Promise<OfflineIssueClaim>
	recorded: (
		tx: DBClient,
		record: { invoiceId: number; totals: ReturnType<typeof invoiceTotalsPreview> }
	) => Promise<void>
}

/** Internal service options. These are deliberately absent from API input schemas. */
export type CreateInvoiceOptions = {
	transactionNo?: string
	qlegalRequestHash?: string
	draftOnly?: boolean
	offlineReceipt?: OfflineMutationIdentity
	offlineIssue?: OfflineIssueHooks
	/**
	 * RON-355: an offline draft's creation-time claim. Set only by the offline
	 * sync with `offlineReceipt` provenance; the earliest-created invoice keeps
	 * the number (see offline-number-claim.ts).
	 */
	offlineNumberClaim?: OfflineNumberClaim
}

export function shouldAutoPostInvoice(options: CreateInvoiceOptions) {
	return !options.draftOnly
}
