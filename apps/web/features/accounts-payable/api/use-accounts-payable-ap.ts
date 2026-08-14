"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ApPurchaseOrder = V1Outputs["accountsPayable"]["listPurchaseOrders"][number]
export type ApSupplierInvoice = V1Outputs["accountsPayable"]["listInvoices"][number]
export type ApVoucher = V1Outputs["accountsPayable"]["listVouchers"][number]
export type CreateApPoInput = V1Inputs["accountsPayable"]["createPurchaseOrder"]
export type CreateApInvoiceInput = V1Inputs["accountsPayable"]["createInvoice"]
export type CreateApVoucherInput = V1Inputs["accountsPayable"]["createVoucher"]

async function invalidateAp(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.accountsPayable.key() })
	// Purchase payments create the Cash Disbursements Journal projection.
	// Invalidate it so the new disbursement appears without a page reload.
	await queryClient.invalidateQueries({ queryKey: orpc.looseleafBooks.key() })
}

export function useApPurchaseOrdersQuery(
	input?: V1Inputs["accountsPayable"]["listPurchaseOrders"]
) {
	return useQuery(
		orpc.accountsPayable.listPurchaseOrders.queryOptions({ input: input ?? {}, staleTime: 30_000 })
	)
}

export function useApSupplierInvoicesQuery(input?: V1Inputs["accountsPayable"]["listInvoices"]) {
	return useQuery(
		orpc.accountsPayable.listInvoices.queryOptions({ input: input ?? {}, staleTime: 30_000 })
	)
}

export function useApVouchersQuery(input?: V1Inputs["accountsPayable"]["listVouchers"]) {
	return useQuery(
		orpc.accountsPayable.listVouchers.queryOptions({ input: input ?? {}, staleTime: 30_000 })
	)
}

export function useCreateApPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.createPurchaseOrder.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function useCreateApSupplierInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.createInvoice.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function useApproveApSupplierInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.approveInvoice.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function usePostApSupplierInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.postInvoice.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function useCancelApSupplierInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.cancelInvoice.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function useCreateApVoucherMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.createVoucher.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function useReverseApVoucherMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.reverseVoucher.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}
