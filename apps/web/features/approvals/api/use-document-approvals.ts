"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type ApprovalRole = V1Inputs["documentApprovals"]["inbox"]["role"]

export function useDocumentApprovalInboxQuery(role: ApprovalRole, enabled = true) {
	return useQuery({
		...orpc.documentApprovals.inbox.queryOptions({
			input: { role },
		}),
		enabled,
	})
}

export function useSubmitDocumentApprovalMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.documentApprovals.submit.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.documentApprovals.key() })
			},
		}),
	)
}

export function useActOnDocumentApprovalMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.documentApprovals.act.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.documentApprovals.key() })
			},
		}),
	)
}
