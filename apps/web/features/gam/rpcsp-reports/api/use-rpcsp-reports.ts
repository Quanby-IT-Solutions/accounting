"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRpcspReportsQuery() {
	return useQuery(orpc.rpcspReports.list.queryOptions())
}

export function useCreateRpcspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rpcspReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rpcspReports.key() })
			},
		}),
	)
}

export function useUpdateRpcspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rpcspReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rpcspReports.key() })
			},
		}),
	)
}

export function useDeleteRpcspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rpcspReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rpcspReports.key() })
			},
		}),
	)
}
