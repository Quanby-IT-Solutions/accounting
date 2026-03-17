import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRpcppeReportsQuery() {
	return useQuery(orpc.rpcppeReports.list.queryOptions())
}

export function useCreateRpcppeReportMutation() {
	const qc = useQueryClient()
	return useMutation({
		...orpc.rpcppeReports.create.mutationOptions(),
		onSuccess: () => {
			void qc.invalidateQueries(orpc.rpcppeReports.list.queryOptions())
		},
	})
}

export function useUpdateRpcppeReportMutation() {
	const qc = useQueryClient()
	return useMutation({
		...orpc.rpcppeReports.update.mutationOptions(),
		onSuccess: () => {
			void qc.invalidateQueries(orpc.rpcppeReports.list.queryOptions())
		},
	})
}

export function useDeleteRpcppeReportMutation() {
	const qc = useQueryClient()
	return useMutation({
		...orpc.rpcppeReports.delete.mutationOptions(),
		onSuccess: () => {
			void qc.invalidateQueries(orpc.rpcppeReports.list.queryOptions())
		},
	})
}

