"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ApInvoice = V1Outputs["apInvoices"]["list"][number]
export type ApInvoiceLine = ApInvoice["lineItems"][number]
export type ApPayment = ApInvoice["payments"][number]
export type ApInvoiceListInput = V1Inputs["apInvoices"]["list"]
export type ApInvoiceCreateInput = V1Inputs["apInvoices"]["create"]
export type ApInvoiceUpdateInput = V1Inputs["apInvoices"]["update"]
export type ApInvoiceSetStatusInput = V1Inputs["apInvoices"]["setStatus"]
export type ApInvoiceRecordPaymentInput = V1Inputs["apInvoices"]["recordPayment"]
export type ApInvoiceStatus = ApInvoice["status"]
export type ApPaymentMethod = ApInvoiceRecordPaymentInput["paymentMethod"]

async function invalidateAccountsPayableQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.apInvoices.key() })
}

export function useApInvoicesQuery(input?: ApInvoiceListInput, enabled = true) {
	return useQuery(
		orpc.apInvoices.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useApInvoiceQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.apInvoices.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateApInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.apInvoices.create.mutationOptions({
			onSuccess: async () => invalidateAccountsPayableQueries(queryClient),
		})
	)
}

export function useUpdateApInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.apInvoices.update.mutationOptions({
			onSuccess: async () => invalidateAccountsPayableQueries(queryClient),
		})
	)
}

export function useSetApInvoiceStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.apInvoices.setStatus.mutationOptions({
			onSuccess: async () => invalidateAccountsPayableQueries(queryClient),
		})
	)
}

export function useRecordApPaymentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.apInvoices.recordPayment.mutationOptions({
			onSuccess: async () => invalidateAccountsPayableQueries(queryClient),
		})
	)
}

export function useDeleteApInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.apInvoices.delete.mutationOptions({
			onSuccess: async () => invalidateAccountsPayableQueries(queryClient),
		})
	)
}
