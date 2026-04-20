"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ReconciliationSession = V1Outputs["reconciliationSessions"]["list"][number]
export type ReconciliationItem = V1Outputs["reconciliationItems"]["list"][number]

export type ReconciliationSessionListInput = V1Inputs["reconciliationSessions"]["list"]
export type CreateReconciliationSessionInput = V1Inputs["reconciliationSessions"]["create"]
export type CompleteReconciliationSessionInput = V1Inputs["reconciliationSessions"]["complete"]
export type ReconciliationItemListInput = V1Inputs["reconciliationItems"]["list"]
export type UpdateReconciliationItemMatchStatusInput =
	V1Inputs["reconciliationItems"]["updateMatchStatus"]

async function invalidateReconciliationQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.reconciliationSessions.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.reconciliationItems.key() }),
	])
}

export function useReconciliationSessionsQuery(
	input?: ReconciliationSessionListInput,
	enabled = true
) {
	return useQuery(
		orpc.reconciliationSessions.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateReconciliationSessionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.create.mutationOptions({
			onSuccess: async () => invalidateReconciliationQueries(queryClient),
		})
	)
}

export function useCompleteReconciliationSessionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.complete.mutationOptions({
			onSuccess: async () => invalidateReconciliationQueries(queryClient),
		})
	)
}

export function useReconciliationItemsQuery(input?: ReconciliationItemListInput, enabled = true) {
	return useQuery(
		orpc.reconciliationItems.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useUpdateReconciliationItemMatchStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationItems.updateMatchStatus.mutationOptions({
			onSuccess: async () => invalidateReconciliationQueries(queryClient),
		})
	)
}
