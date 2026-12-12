"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ReconciliationSession = V1Outputs["reconciliationSessions"]["list"][number]
export type ReconciliationItem = V1Outputs["reconciliationItems"]["list"][number]
export type ReconciliationAuditEvent =
	V1Outputs["reconciliationSessions"]["listAuditEvents"][number]

export type ReconciliationSessionListInput = V1Inputs["reconciliationSessions"]["list"]
export type CreateReconciliationSessionInput = V1Inputs["reconciliationSessions"]["create"]
export type ImportReconciliationStatementInput =
	V1Inputs["reconciliationSessions"]["importStatement"]
export type AutoMatchReconciliationInput = V1Inputs["reconciliationSessions"]["autoMatch"]
export type CompleteReconciliationSessionInput = V1Inputs["reconciliationSessions"]["complete"]
export type ReopenReconciliationSessionInput = V1Inputs["reconciliationSessions"]["reopen"]
export type ReconciliationItemListInput = V1Inputs["reconciliationItems"]["list"]
export type ManualMatchReconciliationItemsInput = V1Inputs["reconciliationItems"]["manualMatch"]
export type UnmatchReconciliationItemInput = V1Inputs["reconciliationItems"]["unmatch"]
export type ResolveReconciliationExceptionInput =
	V1Inputs["reconciliationItems"]["resolveException"]

async function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.reconciliationSessions.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.reconciliationItems.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.treasuryBankTransactions.key() }),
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

export function useReconciliationItemsQuery(input?: ReconciliationItemListInput, enabled = true) {
	return useQuery(
		orpc.reconciliationItems.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useReconciliationAuditQuery(sessionId: number | null, enabled = true) {
	return useQuery(
		orpc.reconciliationSessions.listAuditEvents.queryOptions({
			input: { sessionId: sessionId ?? 0 },
			staleTime: 30 * 1000,
			enabled: enabled && Boolean(sessionId),
		})
	)
}

export function useCreateReconciliationSessionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.create.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useImportReconciliationStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.importStatement.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useAutoMatchReconciliationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.autoMatch.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useCompleteReconciliationSessionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.complete.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useExportReconciliationSessionMutation() {
	return useMutation(orpc.reconciliationSessions.exportCsv.mutationOptions())
}

export function useReopenReconciliationSessionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationSessions.reopen.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useManualMatchReconciliationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationItems.manualMatch.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useUnmatchReconciliationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationItems.unmatch.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useResolveReconciliationExceptionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.reconciliationItems.resolveException.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}
