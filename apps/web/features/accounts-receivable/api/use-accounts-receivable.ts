"use client"

import { useQuery } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ArInvoice = V1Outputs["arInvoices"]["list"][number]
export type ArInvoiceLine = ArInvoice["lineItems"][number]
export type ArPayment = ArInvoice["payments"][number]
export type ArInvoiceListInput = NonNullable<V1Inputs["arInvoices"]["list"]>
export type ArAgingSummaryRow = V1Outputs["arInvoices"]["agingSummary"][number]
export type ArAgingBucket = ArInvoice["agingBucket"]
export type ArReceivableStatus = ArInvoice["receivableStatus"]

export function useArInvoicesQuery(input?: ArInvoiceListInput, enabled = true) {
	return useQuery(
		orpc.arInvoices.list.queryOptions({ input: input ?? {}, staleTime: 30_000, enabled })
	)
}

/** The identifier is always a canonical sales invoice, never a legacy AR record. */
export function useArInvoiceQuery(salesInvoiceId: number | null, enabled = true) {
	return useQuery({
		...orpc.arInvoices.get.queryOptions({ input: { salesInvoiceId: salesInvoiceId ?? 0 } }),
		enabled: enabled && typeof salesInvoiceId === "number" && salesInvoiceId > 0,
		staleTime: 30_000,
	})
}

export function useArAgingSummaryQuery(input?: ArInvoiceListInput, enabled = true) {
	return useQuery(
		orpc.arInvoices.agingSummary.queryOptions({ input: input ?? {}, staleTime: 30_000, enabled })
	)
}
