"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Outputs } from "@/services/orpc/contract-types"

export type AdjustmentDocument = V1Outputs["adjustmentDocuments"]["get"]

export function useAdjustmentDocumentQuery(id: number | null) {
	return useQuery({
		...orpc.adjustmentDocuments.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useRecordAdjustmentDocumentOutputMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.adjustmentDocuments.recordOutput.mutationOptions({
			onSuccess: async () =>
				queryClient.invalidateQueries({ queryKey: orpc.adjustmentDocuments.key() }),
		})
	)
}
