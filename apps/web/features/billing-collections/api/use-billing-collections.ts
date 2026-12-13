"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type BillingRecord = V1Outputs["billingRecords"]["list"][number]
export type BillingRecordLine = BillingRecord["lineItems"][number]
export type BillingRecordCollectionEntry = BillingRecord["collections"][number]
export type BillingCollection = V1Outputs["billingCollections"]["list"][number]

export type BillingRecordListInput = V1Inputs["billingRecords"]["list"]
export type BillingRecordCreateInput = V1Inputs["billingRecords"]["create"]
export type BillingRecordUpdateInput = V1Inputs["billingRecords"]["update"]
export type BillingRecordSetStatusInput = V1Inputs["billingRecords"]["setStatus"]
export type BillingCollectionListInput = V1Inputs["billingCollections"]["list"]
export type BillingCollectionCreateInput = V1Inputs["billingCollections"]["create"]

export type BillingRecordStatus = BillingRecord["status"]
export type BillingCollectionPaymentMethod = BillingCollectionCreateInput["paymentMethod"]

async function invalidateBillingCollectionsQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.billingRecords.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.billingCollections.key() }),
	])
}

export function useBillingRecordsQuery(input?: BillingRecordListInput, enabled = true) {
	return useQuery(
		orpc.billingRecords.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useBillingRecordQuery(id: number) {
	return useQuery(orpc.billingRecords.get.queryOptions({ input: { id } }))
}

export function useCreateBillingRecordMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.billingRecords.create.mutationOptions({
			onSuccess: async () => invalidateBillingCollectionsQueries(queryClient),
		})
	)
}

export function useUpdateBillingRecordMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.billingRecords.update.mutationOptions({
			onSuccess: async () => invalidateBillingCollectionsQueries(queryClient),
		})
	)
}

export function useSetBillingRecordStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.billingRecords.setStatus.mutationOptions({
			onSuccess: async () => invalidateBillingCollectionsQueries(queryClient),
		})
	)
}

export function useBillingCollectionsQuery(input?: BillingCollectionListInput, enabled = true) {
	return useQuery(
		orpc.billingCollections.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateBillingCollectionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.billingCollections.create.mutationOptions({
			onSuccess: async () => invalidateBillingCollectionsQueries(queryClient),
		})
	)
}
