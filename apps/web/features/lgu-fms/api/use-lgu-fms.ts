"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type LguFmsListInput = V1Inputs["lguFms"]["list"]

export function useLguFmsRecordsQuery(input?: LguFmsListInput) {
	return useQuery(
		orpc.lguFms.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
		}),
	)
}

export function useLguFmsRecordQuery(id: string) {
	return useQuery(
		orpc.lguFms.get.queryOptions({
			input: { id },
			enabled: !!id,
			staleTime: 60 * 1000,
		}),
	)
}

export function useCreateLguFmsRecordMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.lguFms.create.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.lguFms.key() })
			},
		}),
	)
}

export function useUpdateLguFmsRecordMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.lguFms.update.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.lguFms.key() })
			},
		}),
	)
}

export function useSetLguFmsStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.lguFms.setStatus.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.lguFms.key() })
			},
		}),
	)
}

export function useDeleteLguFmsRecordMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.lguFms.delete.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.lguFms.key() })
			},
		}),
	)
}
