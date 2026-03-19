"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useItemsQuery(search?: string) {
	return useQuery(
		orpc.items.list.queryOptions({
			input: search ? { search } : {},
			staleTime: 60 * 1000,
		}),
	)
}

export function useItemQuery(id: number) {
	return useQuery(
		orpc.items.get.queryOptions({
			input: { id },
			enabled: Number.isFinite(id) && id > 0,
			staleTime: 60 * 1000,
		}),
	)
}

export function useCreateItemMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.items.create.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.items.key() })
			},
		}),
	)
}

export function useUpdateItemMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.items.update.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.items.key() })
			},
		}),
	)
}

export function useDeleteItemMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.items.delete.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.items.key() })
			},
		}),
	)
}

