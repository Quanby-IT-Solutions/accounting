"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type AssetRecord = V1Outputs["assets"]["list"][number]
export type AssetReferences = V1Outputs["assets"]["references"]
export type AssetLifecycleEvent = V1Outputs["assetLifecycleEvents"]["list"][number]
export type AssetDisposal = V1Outputs["assetDisposals"]["list"][number]
export type AssetAuditTrailEntry = V1Outputs["assetAuditTrail"]["list"][number]

export type AssetListInput = V1Inputs["assets"]["list"]
export type CreateAssetInput = V1Inputs["assets"]["create"]
export type AssetLifecycleEventListInput = V1Inputs["assetLifecycleEvents"]["list"]
export type CreateAssetLifecycleEventInput = V1Inputs["assetLifecycleEvents"]["create"]
export type AssetDisposalListInput = V1Inputs["assetDisposals"]["list"]
export type CreateAssetDisposalInput = V1Inputs["assetDisposals"]["create"]
export type AssetAuditTrailListInput = V1Inputs["assetAuditTrail"]["list"]

async function invalidateAssetQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.assets.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.assetLifecycleEvents.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.assetDisposals.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.assetAuditTrail.key() }),
	])
}

export function useAssetsQuery(input?: AssetListInput, enabled = true) {
	return useQuery(
		orpc.assets.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useAssetQuery(id: string, enabled = true) {
	return useQuery({
		...orpc.assets.get.queryOptions({ input: { id } }),
		enabled: enabled && id.trim().length > 0,
		staleTime: 30 * 1000,
	})
}

export function useAssetReferencesQuery(enabled = true) {
	return useQuery(
		orpc.assets.references.queryOptions({
			staleTime: 5 * 60 * 1000,
			enabled,
		})
	)
}

export function useCreateAssetMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.assets.create.mutationOptions({
			onSuccess: async () => invalidateAssetQueries(queryClient),
		})
	)
}

export function useAssetLifecycleEventsQuery(input?: AssetLifecycleEventListInput, enabled = true) {
	return useQuery(
		orpc.assetLifecycleEvents.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateAssetLifecycleEventMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.assetLifecycleEvents.create.mutationOptions({
			onSuccess: async () => invalidateAssetQueries(queryClient),
		})
	)
}

export function useAssetDisposalsQuery(input?: AssetDisposalListInput, enabled = true) {
	return useQuery(
		orpc.assetDisposals.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateAssetDisposalMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.assetDisposals.create.mutationOptions({
			onSuccess: async () => invalidateAssetQueries(queryClient),
		})
	)
}

export function useAssetAuditTrailQuery(input?: AssetAuditTrailListInput, enabled = true) {
	return useQuery(
		orpc.assetAuditTrail.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}
