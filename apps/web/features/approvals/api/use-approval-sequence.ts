"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type ApprovalDocumentType = V1Inputs["approvalSequence"]["upsert"]["documentType"]

export function useApprovalSequencesQuery(documentType?: ApprovalDocumentType) {
	return useQuery(
		orpc.approvalSequence.list.queryOptions({
			input: documentType ? { documentType } : {},
		}),
	)
}

export function useUpsertApprovalSequenceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.approvalSequence.upsert.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.approvalSequence.key() })
			},
		}),
	)
}

export function useActivateApprovalSequenceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.approvalSequence.activate.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.approvalSequence.key() })
			},
		}),
	)
}
