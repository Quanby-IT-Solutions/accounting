import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export const inventoryBatchKeys = {
	all: ["inventory-batches"] as const,
	lists: () => [...inventoryBatchKeys.all, "list"] as const,
	list: (categories?: string, depreciableOnly?: boolean) =>
		[...inventoryBatchKeys.lists(), { categories, depreciableOnly }] as const,
}

export function useInventoryBatchesQuery() {
	return useQuery({
		...orpc.inventoryBatches.list.queryOptions({ input: {} }),
		staleTime: 1000 * 60 * 5,
	})
}

/**
 * Query hook: Fetch inventory batches with item info for depreciation tracking
 * Filters to Semi-Expendable and PPE categories with useful life data
 */
export function useDepreciableBatchesQuery() {
	return useQuery({
		...orpc.inventoryBatches.list.queryOptions({
			input: { categories: "Semi-Expendable,PPE", depreciableOnly: "true" },
		}),
		staleTime: 1000 * 60 * 5, // 5 minutes
	})
}

/**
 * Mutation hook: Bulk update accumulated depreciation and book value
 * Called on page load to persist auto-calculated depreciation values
 */
export function useBulkUpdateDepreciationMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		...orpc.inventoryBatches.bulkUpdateDepreciation.mutationOptions(),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: inventoryBatchKeys.lists() })
		},
	})
}

/**
 * Mutation hook: Update a single batch's depreciation values
 */
export function useUpdateBatchDepreciationMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		...orpc.inventoryBatches.updateDepreciation.mutationOptions(),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: inventoryBatchKeys.lists() })
		},
	})
}

/**
 * Query hook: Look up inventory batches by scanned barcode / stock no. / batch no.
 * Enabled only when a non-empty code is provided.
 */
export function useBatchByCodeQuery(code: string) {
	return useQuery({
		...orpc.inventoryBatches.lookupByCode.queryOptions({ input: { code } }),
		enabled: code.trim().length > 0,
		staleTime: 0,
	})
}
