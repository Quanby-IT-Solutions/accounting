"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type TreasuryBankAccount = V1Outputs["treasuryBankAccounts"]["list"][number]
export type TreasuryBankTransaction = V1Outputs["treasuryBankTransactions"]["list"][number]
export type TreasuryStatementImportResult = V1Outputs["treasuryBankTransactions"]["importStatement"]
export type TreasuryCashPosition = V1Outputs["treasuryCashPosition"]["get"]
export type TreasuryReleaseUtilization = V1Outputs["treasuryReleaseUtilization"]["list"][number]

export type TreasuryBankAccountListInput = V1Inputs["treasuryBankAccounts"]["list"]
export type TreasuryBankAccountCreateInput = V1Inputs["treasuryBankAccounts"]["create"]
export type TreasuryBankAccountUpdateInput = V1Inputs["treasuryBankAccounts"]["update"]

export type TreasuryBankTransactionListInput = V1Inputs["treasuryBankTransactions"]["list"]
export type TreasuryBankTransactionCreateInput = V1Inputs["treasuryBankTransactions"]["create"]
export type TreasuryStatementImportInput = V1Inputs["treasuryBankTransactions"]["importStatement"]
export type TreasuryTransferInput = V1Inputs["treasuryBankTransactions"]["createTransfer"]
export type TreasuryReverseTransactionInput = V1Inputs["treasuryBankTransactions"]["reverse"]
export type TreasuryTransactionType = TreasuryBankTransaction["transactionType"]

export type TreasuryCashPositionInput = V1Inputs["treasuryCashPosition"]["get"]
export type TreasuryReleaseUtilizationListInput = V1Inputs["treasuryReleaseUtilization"]["list"]

async function invalidateTreasuryQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.treasuryBankAccounts.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.treasuryBankTransactions.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.treasuryCashPosition.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.treasuryReleaseUtilization.key() }),
	])
}

export function useTreasuryBankAccountsQuery(input?: TreasuryBankAccountListInput, enabled = true) {
	return useQuery(
		orpc.treasuryBankAccounts.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateTreasuryBankAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankAccounts.create.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useUpdateTreasuryBankAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankAccounts.update.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useDeactivateTreasuryBankAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankAccounts.deactivate.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useTreasuryBankTransactionsQuery(
	input?: TreasuryBankTransactionListInput,
	enabled = true
) {
	return useQuery(
		orpc.treasuryBankTransactions.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateTreasuryBankTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankTransactions.create.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useImportTreasuryStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankTransactions.importStatement.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useCreateTreasuryTransferMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankTransactions.createTransfer.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useReverseTreasuryTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankTransactions.reverse.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useDeleteTreasuryTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.treasuryBankTransactions.delete.mutationOptions({
			onSuccess: async () => invalidateTreasuryQueries(queryClient),
		})
	)
}

export function useTreasuryCashPositionQuery(input?: TreasuryCashPositionInput, enabled = true) {
	return useQuery(
		orpc.treasuryCashPosition.get.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useTreasuryReleaseUtilizationQuery(
	input?: TreasuryReleaseUtilizationListInput,
	enabled = true
) {
	return useQuery(
		orpc.treasuryReleaseUtilization.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}
