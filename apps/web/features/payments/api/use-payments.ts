"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type Payment = V1Outputs["payments"]["list"][number]
export type PaymentListInput = V1Inputs["payments"]["list"]
export type CreatePaymentInput = V1Inputs["payments"]["create"]
export type RecordQlegalPaymentInput = V1Inputs["payments"]["recordQlegalPayment"]
export type ReversePaymentInput = V1Inputs["payments"]["reverse"]
export type UpdateReconciliationInput = V1Inputs["payments"]["updateReconciliation"]

async function invalidatePaymentQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await invalidateAccountingPostingQueries(queryClient)
}

export function usePaymentsQuery(input?: PaymentListInput, enabled = true) {
	return useQuery(
		orpc.payments.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function usePaymentQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.payments.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useCreateAcknowledgementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.payments.acknowledge.mutationOptions({
			onSuccess: async () => invalidatePaymentQueries(queryClient),
		})
	)
}

export function useCreatePaymentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.payments.create.mutationOptions({
			onSuccess: async () => invalidatePaymentQueries(queryClient),
		})
	)
}

export function useRecordQlegalPaymentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.payments.recordQlegalPayment.mutationOptions({
			onSuccess: async () => invalidatePaymentQueries(queryClient),
		})
	)
}

export function useReversePaymentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.payments.reverse.mutationOptions({
			onSuccess: async () => invalidatePaymentQueries(queryClient),
		})
	)
}

export function useUpdateReconciliationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.payments.updateReconciliation.mutationOptions({
			onSuccess: async () => invalidatePaymentQueries(queryClient),
		})
	)
}
