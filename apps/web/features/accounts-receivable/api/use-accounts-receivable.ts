"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ArInvoice = V1Outputs["arInvoices"]["list"][number]
export type ArInvoiceLine = ArInvoice["lineItems"][number]
export type ArPayment = ArInvoice["payments"][number]
export type ArInvoiceListInput = V1Inputs["arInvoices"]["list"]
export type ArInvoiceCreateInput = V1Inputs["arInvoices"]["create"]
export type ArInvoiceUpdateInput = V1Inputs["arInvoices"]["update"]
export type ArInvoiceSetStatusInput = V1Inputs["arInvoices"]["setStatus"]
export type ArInvoiceRecordPaymentInput = V1Inputs["arInvoices"]["recordPayment"]
export type ArCreditMemo = V1Outputs["arInvoices"]["listCreditMemos"][number]
export type ArAgingSummaryRow = V1Outputs["arInvoices"]["agingSummary"][number]
export type ArCreditMemoListInput = V1Inputs["arInvoices"]["listCreditMemos"]
export type ArCreditMemoCreateInput = V1Inputs["arInvoices"]["createCreditMemo"]
export type ArInvoiceStatus = ArInvoice["status"]
export type ArPaymentMethod = ArInvoiceRecordPaymentInput["paymentMethod"]
export type ArAgingBucket = ArInvoice["agingBucket"]

async function invalidateAccountsReceivableQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.arInvoices.key() })
}

export function useArInvoicesQuery(input?: ArInvoiceListInput, enabled = true) {
	return useQuery(
		orpc.arInvoices.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useArInvoiceQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.arInvoices.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateArInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.arInvoices.create.mutationOptions({
			onSuccess: async () => invalidateAccountsReceivableQueries(queryClient),
		})
	)
}

export function useUpdateArInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.arInvoices.update.mutationOptions({
			onSuccess: async () => invalidateAccountsReceivableQueries(queryClient),
		})
	)
}

export function useSetArInvoiceStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.arInvoices.setStatus.mutationOptions({
			onSuccess: async () => invalidateAccountsReceivableQueries(queryClient),
		})
	)
}

export function useRecordArPaymentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.arInvoices.recordPayment.mutationOptions({
			onSuccess: async () => invalidateAccountsReceivableQueries(queryClient),
		})
	)
}

export function useDeleteArInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.arInvoices.delete.mutationOptions({
			onSuccess: async () => invalidateAccountsReceivableQueries(queryClient),
		})
	)
}

export function useArCreditMemosQuery(input?: ArCreditMemoListInput, enabled = true) {
	return useQuery(
		orpc.arInvoices.listCreditMemos.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateArCreditMemoMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.arInvoices.createCreditMemo.mutationOptions({
			onSuccess: async () => invalidateAccountsReceivableQueries(queryClient),
		})
	)
}

export function useArAgingSummaryQuery(enabled = true) {
	return useQuery(
		orpc.arInvoices.agingSummary.queryOptions({
			input: {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}
