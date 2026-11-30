"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type GlChartAccount = V1Outputs["glChartAccounts"]["list"][number]
export type GlJournalEntry = V1Outputs["glJournalEntries"]["list"][number]
export type GlJournalEntryLine = GlJournalEntry["lines"][number]
export type GlPeriod = V1Outputs["glPeriods"]["list"][number]
export type GlCurrency = V1Outputs["glCurrencies"]["list"][number]
export type GlAccountBalanceTrend = V1Outputs["glAccountBalances"]["trend"][number]
export type GlAccountLedger = V1Outputs["glAccountBalances"]["ledger"]
export type GlLedgerLine = GlAccountLedger["lines"][number]
export type GlLedgerExport = V1Outputs["glLedger"]["export"]

export type GlChartAccountListInput = V1Inputs["glChartAccounts"]["list"]
export type GlChartAccountCreateInput = V1Inputs["glChartAccounts"]["create"]
export type GlChartAccountUpdateInput = V1Inputs["glChartAccounts"]["update"]

export type GlJournalEntryListInput = V1Inputs["glJournalEntries"]["list"]
export type GlJournalEntryCreateInput = V1Inputs["glJournalEntries"]["create"]
export type GlJournalEntryUpdateInput = V1Inputs["glJournalEntries"]["update"]
export type GlJournalEntryReverseInput = V1Inputs["glJournalEntries"]["reverse"]

export type GlPeriodListInput = V1Inputs["glPeriods"]["list"]
export type GlPeriodCreateInput = V1Inputs["glPeriods"]["create"]

export type GlCurrencyListInput = V1Inputs["glCurrencies"]["list"]
export type GlCurrencyCreateInput = V1Inputs["glCurrencies"]["create"]
export type GlCurrencyUpdateInput = V1Inputs["glCurrencies"]["update"]

export type GlTrendListInput = V1Inputs["glAccountBalances"]["trend"]
export type GlAccountLedgerInput = V1Inputs["glAccountBalances"]["ledger"]
export type GlLedgerBookSection = V1Outputs["glAccountBalances"]["book"][number]
export type GlLedgerExportInput = V1Inputs["glLedger"]["export"]

const GL_DROPDOWN_CACHE_TIME = 30 * 60 * 1000

async function invalidateGeneralLedgerQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.glChartAccounts.key() }),
		invalidateAccountingPostingQueries(queryClient),
		queryClient.invalidateQueries({ queryKey: orpc.glCurrencies.key() }),
	])
}

export function useGlChartAccountsQuery(input?: GlChartAccountListInput, enabled = true) {
	return useQuery(
		orpc.glChartAccounts.list.queryOptions({
			input: input ?? {},
			staleTime: GL_DROPDOWN_CACHE_TIME,
			gcTime: GL_DROPDOWN_CACHE_TIME,
			refetchOnMount: "always",
			refetchOnWindowFocus: false,
			refetchOnReconnect: true,
			retry: 2,
			enabled,
		})
	)
}

export function useCreateGlChartAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glChartAccounts.create.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useUpdateGlChartAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glChartAccounts.update.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useDeactivateGlChartAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glChartAccounts.deactivate.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useGlJournalEntriesQuery(input?: GlJournalEntryListInput, enabled = true) {
	return useQuery(
		orpc.glJournalEntries.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateGlJournalEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glJournalEntries.create.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useUpdateGlJournalEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glJournalEntries.update.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function usePostGlJournalEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glJournalEntries.post.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useReverseGlJournalEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glJournalEntries.reverse.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useReviewGlJournalEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glJournalEntries.review.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useDeleteGlJournalEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glJournalEntries.delete.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useGlPeriodsQuery(input?: GlPeriodListInput, enabled = true) {
	return useQuery(
		orpc.glPeriods.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateGlPeriodMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glPeriods.create.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useOpenGlPeriodMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glPeriods.open.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useCloseGlPeriodMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glPeriods.close.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useGlCurrenciesQuery(input?: GlCurrencyListInput, enabled = true) {
	return useQuery(
		orpc.glCurrencies.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateGlCurrencyMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glCurrencies.create.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useUpdateGlCurrencyMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glCurrencies.update.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useDeleteGlCurrencyMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.glCurrencies.delete.mutationOptions({
			onSuccess: async () => invalidateGeneralLedgerQueries(queryClient),
		})
	)
}

export function useGlAccountBalanceTrendQuery(input?: GlTrendListInput, enabled = true) {
	return useQuery(
		orpc.glAccountBalances.trend.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useGlLedgerBookQuery(input: V1Inputs["glAccountBalances"]["book"], enabled = true) {
	return useQuery(
		orpc.glAccountBalances.book.queryOptions({
			input,
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useGlAccountLedgerQuery(input: GlAccountLedgerInput | null, enabled = true) {
	return useQuery(
		orpc.glAccountBalances.ledger.queryOptions({
			input: (input ?? { accountId: 0 }) as GlAccountLedgerInput,
			staleTime: 60 * 1000,
			enabled: enabled && input !== null,
		})
	)
}

export function useExportGlLedgerMutation() {
	return useMutation(orpc.glLedger.export.mutationOptions())
}
