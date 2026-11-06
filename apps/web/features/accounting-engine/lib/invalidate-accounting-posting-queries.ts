import type { QueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

/** Refresh the source records and every live view of their accounting postings. */
export async function invalidateAccountingPostingQueries(queryClient: QueryClient) {
	await Promise.all(
		[
			orpc.salesInvoices.key(),
			orpc.payments.key(),
			orpc.accountsPayable.key(),
			orpc.arInvoices.key(),
			orpc.taxManagement.key(),
			orpc.looseleafBooks.key(),
			orpc.glJournalEntries.key(),
			orpc.glAccountBalances.key(),
			orpc.glPeriods.key(),
			orpc.accountingEngine.key(),
			orpc.eJournal.key(),
		].map(queryKey => queryClient.invalidateQueries({ queryKey }))
	)
}
