"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type AccountsMaintenanceChartAccount =
	V1Outputs["accountsMaintenanceChartAccounts"]["list"][number]
export type AccountsMaintenanceCostCenter =
	V1Outputs["accountsMaintenanceCostCenters"]["list"][number]
export type AccountsMaintenanceFiscalYear =
	V1Outputs["accountsMaintenanceFiscalYears"]["list"][number]
export type AccountsMaintenanceFundSource =
	V1Outputs["accountsMaintenanceFundSources"]["list"][number]

export type AccountsMaintenanceChartAccountListInput =
	V1Inputs["accountsMaintenanceChartAccounts"]["list"]
export type AccountsMaintenanceChartAccountCreateInput =
	V1Inputs["accountsMaintenanceChartAccounts"]["create"]
export type AccountsMaintenanceChartAccountUpdateInput =
	V1Inputs["accountsMaintenanceChartAccounts"]["update"]

export type AccountsMaintenanceCostCenterListInput =
	V1Inputs["accountsMaintenanceCostCenters"]["list"]
export type AccountsMaintenanceCostCenterCreateInput =
	V1Inputs["accountsMaintenanceCostCenters"]["create"]
export type AccountsMaintenanceCostCenterUpdateInput =
	V1Inputs["accountsMaintenanceCostCenters"]["update"]

export type AccountsMaintenanceFiscalYearListInput =
	V1Inputs["accountsMaintenanceFiscalYears"]["list"]
export type AccountsMaintenanceFiscalYearCreateInput =
	V1Inputs["accountsMaintenanceFiscalYears"]["create"]
export type AccountsMaintenanceFiscalYearUpdateInput =
	V1Inputs["accountsMaintenanceFiscalYears"]["update"]

export type AccountsMaintenanceFundSourceListInput =
	V1Inputs["accountsMaintenanceFundSources"]["list"]
export type AccountsMaintenanceFundSourceCreateInput =
	V1Inputs["accountsMaintenanceFundSources"]["create"]
export type AccountsMaintenanceFundSourceUpdateInput =
	V1Inputs["accountsMaintenanceFundSources"]["update"]

async function invalidateAccountsMaintenanceQueries(
	queryClient: ReturnType<typeof useQueryClient>
) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.accountsMaintenanceChartAccounts.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.accountsMaintenanceCostCenters.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.accountsMaintenanceFiscalYears.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.accountsMaintenanceFundSources.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.glChartAccounts.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.departments.key() }),
	])
}

export function useAccountsMaintenanceChartAccountsQuery(
	input?: AccountsMaintenanceChartAccountListInput,
	enabled = true
) {
	return useQuery(
		orpc.accountsMaintenanceChartAccounts.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateAccountsMaintenanceChartAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceChartAccounts.create.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useUpdateAccountsMaintenanceChartAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceChartAccounts.update.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useDeactivateAccountsMaintenanceChartAccountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceChartAccounts.deactivate.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useAccountsMaintenanceCostCentersQuery(
	input?: AccountsMaintenanceCostCenterListInput,
	enabled = true
) {
	return useQuery(
		orpc.accountsMaintenanceCostCenters.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateAccountsMaintenanceCostCenterMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceCostCenters.create.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useUpdateAccountsMaintenanceCostCenterMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceCostCenters.update.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useDeleteAccountsMaintenanceCostCenterMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceCostCenters.delete.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useAccountsMaintenanceFiscalYearsQuery(
	input?: AccountsMaintenanceFiscalYearListInput,
	enabled = true
) {
	return useQuery(
		orpc.accountsMaintenanceFiscalYears.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateAccountsMaintenanceFiscalYearMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceFiscalYears.create.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useUpdateAccountsMaintenanceFiscalYearMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceFiscalYears.update.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useDeactivateAccountsMaintenanceFiscalYearMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceFiscalYears.deactivate.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useAccountsMaintenanceFundSourcesQuery(
	input?: AccountsMaintenanceFundSourceListInput,
	enabled = true
) {
	return useQuery(
		orpc.accountsMaintenanceFundSources.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateAccountsMaintenanceFundSourceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceFundSources.create.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useUpdateAccountsMaintenanceFundSourceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceFundSources.update.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}

export function useDeactivateAccountsMaintenanceFundSourceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountsMaintenanceFundSources.deactivate.mutationOptions({
			onSuccess: async () => invalidateAccountsMaintenanceQueries(queryClient),
		})
	)
}
