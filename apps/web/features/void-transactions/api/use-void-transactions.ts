"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type VoidTransaction = V1Outputs["voidTransactions"]["list"][number]
export type VoidTransactionListInput = V1Inputs["voidTransactions"]["list"]
export type RequestVoidInput = V1Inputs["voidTransactions"]["request"]
export type UpdateVoidInput = V1Inputs["voidTransactions"]["update"]
export type ApproveVoidInput = V1Inputs["voidTransactions"]["approve"]
export type RejectVoidInput = V1Inputs["voidTransactions"]["reject"]
export type PostVoidInput = V1Inputs["voidTransactions"]["post"]

async function invalidateVoidQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.voidTransactions.key() })
	await invalidateAccountingPostingQueries(queryClient)
}

export function useVoidTransactionsQuery(input?: VoidTransactionListInput, enabled = true) {
	return useQuery(
		orpc.voidTransactions.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useVoidTransactionQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.voidTransactions.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useRequestVoidTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.voidTransactions.request.mutationOptions({
			onSuccess: async () => invalidateVoidQueries(queryClient),
		})
	)
}

export function useUpdateVoidTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.voidTransactions.update.mutationOptions({
			onSuccess: async () => invalidateVoidQueries(queryClient),
		})
	)
}

export function useApproveVoidTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.voidTransactions.approve.mutationOptions({
			onSuccess: async () => invalidateVoidQueries(queryClient),
		})
	)
}

export function useRejectVoidTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.voidTransactions.reject.mutationOptions({
			onSuccess: async () => invalidateVoidQueries(queryClient),
		})
	)
}

export function usePostVoidTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.voidTransactions.post.mutationOptions({
			onSuccess: async () => invalidateVoidQueries(queryClient),
		})
	)
}
