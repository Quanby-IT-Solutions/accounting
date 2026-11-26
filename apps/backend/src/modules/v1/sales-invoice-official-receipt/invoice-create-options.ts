import type { OfflineMutationIdentity } from "../workspace-data/offline.model"

/** Internal service options. These are deliberately absent from API input schemas. */
export type CreateInvoiceOptions = {
	transactionNo?: string
	qlegalRequestHash?: string
	draftOnly?: boolean
	offlineReceipt?: OfflineMutationIdentity
}

export function shouldAutoPostInvoice(options: CreateInvoiceOptions) {
	return !options.draftOnly
}
