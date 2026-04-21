"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type SystemConfigEntry = V1Outputs["systemConfigEntries"]["list"][number]
export type ReferenceTableEntry = V1Outputs["referenceTableEntries"]["list"][number]

export type SystemConfigEntryListInput = V1Inputs["systemConfigEntries"]["list"]
export type SystemConfigEntryCreateInput = V1Inputs["systemConfigEntries"]["create"]
export type SystemConfigEntryUpdateInput = V1Inputs["systemConfigEntries"]["update"]

export type ReferenceTableEntryListInput = V1Inputs["referenceTableEntries"]["list"]
export type ReferenceTableEntryCreateInput = V1Inputs["referenceTableEntries"]["create"]
export type ReferenceTableEntryUpdateInput = V1Inputs["referenceTableEntries"]["update"]

async function invalidateSystemConfigurabilityQueries(
	queryClient: ReturnType<typeof useQueryClient>
) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.systemConfigEntries.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.referenceTableEntries.key() }),
	])
}

export function useSystemConfigEntriesQuery(input?: SystemConfigEntryListInput, enabled = true) {
	return useQuery(
		orpc.systemConfigEntries.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateSystemConfigEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.systemConfigEntries.create.mutationOptions({
			onSuccess: async () => invalidateSystemConfigurabilityQueries(queryClient),
		})
	)
}

export function useUpdateSystemConfigEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.systemConfigEntries.update.mutationOptions({
			onSuccess: async () => invalidateSystemConfigurabilityQueries(queryClient),
		})
	)
}

export function useDeleteSystemConfigEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.systemConfigEntries.delete.mutationOptions({
			onSuccess: async () => invalidateSystemConfigurabilityQueries(queryClient),
		})
	)
}

export function useReferenceTableEntriesQuery(
	input?: ReferenceTableEntryListInput,
	enabled = true
) {
	return useQuery(
		orpc.referenceTableEntries.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateReferenceTableEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.referenceTableEntries.create.mutationOptions({
			onSuccess: async () => invalidateSystemConfigurabilityQueries(queryClient),
		})
	)
}

export function useUpdateReferenceTableEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.referenceTableEntries.update.mutationOptions({
			onSuccess: async () => invalidateSystemConfigurabilityQueries(queryClient),
		})
	)
}

export function useDeactivateReferenceTableEntryMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.referenceTableEntries.deactivate.mutationOptions({
			onSuccess: async () => invalidateSystemConfigurabilityQueries(queryClient),
		})
	)
}
