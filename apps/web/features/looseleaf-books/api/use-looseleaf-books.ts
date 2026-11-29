"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type LooseleafBookPayload = V1Outputs["looseleafBooks"]["list"]
export type LooseleafSourceDocument = LooseleafBookPayload["records"][number]
export type LooseleafBooksListInput = NonNullable<V1Inputs["looseleafBooks"]["list"]>
export type LooseleafSourceDocumentCreateInput = V1Inputs["looseleafBooks"]["create"]
export type LooseleafSourceDocumentUpdateInput = V1Inputs["looseleafBooks"]["update"]

async function invalidateLooseleafBooks(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.looseleafBooks.key() })
}

export function useLooseleafBooksQuery(input: LooseleafBooksListInput, enabled = true) {
	return useQuery({
		...orpc.looseleafBooks.list.queryOptions({
			input,
			enabled,
			staleTime: 30_000,
		}),
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useCreateLooseleafSourceDocumentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.looseleafBooks.create.mutationOptions({
			onSuccess: async () => invalidateLooseleafBooks(queryClient),
		})
	)
}

export function useUpdateLooseleafSourceDocumentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.looseleafBooks.update.mutationOptions({
			onSuccess: async () => invalidateLooseleafBooks(queryClient),
		})
	)
}

export function useDeleteLooseleafSourceDocumentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.looseleafBooks.delete.mutationOptions({
			onSuccess: async () => invalidateLooseleafBooks(queryClient),
		})
	)
}
