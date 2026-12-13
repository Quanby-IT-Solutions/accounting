"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type ApPurchaseOrder = V1Outputs["accountsPayable"]["listPurchaseOrders"][number]
export type ApSupplierInvoice = V1Outputs["accountsPayable"]["listInvoices"][number]
export type ApVoucher = V1Outputs["accountsPayable"]["listVouchers"][number]
export type CreateApPoInput = V1Inputs["accountsPayable"]["createPurchaseOrder"]
export type CreateApInvoiceInput = V1Inputs["accountsPayable"]["createInvoice"]
export type CreateApVoucherInput = V1Inputs["accountsPayable"]["createVoucher"]

async function invalidateAp(queryClient: ReturnType<typeof useQueryClient>) {
	await invalidateAccountingPostingQueries(queryClient)
}

export function useApPostingAccountsQuery(enabled = true) {
	return useQuery(
		orpc.accountsPayable.postingAccounts.queryOptions({
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useApPurchaseOrdersQuery(
	input?: V1Inputs["accountsPayable"]["listPurchaseOrders"],
	enabled = true
) {
	return useQuery(
		orpc.accountsPayable.listPurchaseOrders.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useApPurchaseOrderQuery(id: number | null, enabled = true) {
	return useQuery(
		orpc.accountsPayable.getPurchaseOrder.queryOptions({
			input: { id: id ?? 0 },
			enabled: enabled && typeof id === "number" && Number.isSafeInteger(id) && id > 0,
			staleTime: 0,
		})
	)
}

export function useApSupplierInvoicesQuery(
	input?: V1Inputs["accountsPayable"]["listInvoices"],
	enabled = true
) {
	return useQuery(
		orpc.accountsPayable.listInvoices.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useApExpensesQuery(input: V1Inputs["accountsPayable"]["listExpenses"], enabled = true) {
	return useQuery(orpc.accountsPayable.listExpenses.queryOptions({ input, enabled, staleTime: 30_000 }))
}

export function useApSupplierInvoiceQuery(id: number | null, enabled = true) {
	return useQuery(
		orpc.accountsPayable.getInvoice.queryOptions({
			input: { id: id ?? 0 },
			enabled: enabled && typeof id === "number" && Number.isSafeInteger(id) && id > 0,
			staleTime: 0,
		})
	)
}

export function useApVouchersQuery(
	input?: V1Inputs["accountsPayable"]["listVouchers"],
	enabled = true
) {
	return useQuery(
		orpc.accountsPayable.listVouchers.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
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

export function useApproveApVoucherMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.approveVoucher.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}

export function usePayApVoucherMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsPayable.payVoucher.mutationOptions({
			onSuccess: async () => invalidateAp(queryClient),
		})
	)
}
