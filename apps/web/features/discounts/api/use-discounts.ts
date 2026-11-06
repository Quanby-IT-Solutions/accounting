"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type Discount = V1Outputs["discounts"]["list"][number]
export type DiscountListInput = V1Inputs["discounts"]["list"]
export type CreateDiscountInput = V1Inputs["discounts"]["create"]
export type UpdateDiscountInput = V1Inputs["discounts"]["update"]
export type ApproveDiscountInput = V1Inputs["discounts"]["approve"]
export type RejectDiscountInput = V1Inputs["discounts"]["reject"]
export type ReverseDiscountInput = V1Inputs["discounts"]["reverse"]

async function invalidateDiscountQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.discounts.key() })
	await invalidateAccountingPostingQueries(queryClient)
}

export function useDiscountsQuery(input?: DiscountListInput, enabled = true) {
	return useQuery(
		orpc.discounts.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useDiscountQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.discounts.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useCreateDiscountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.discounts.create.mutationOptions({
			onSuccess: async () => invalidateDiscountQueries(queryClient),
		})
	)
}

export function useUpdateDiscountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.discounts.update.mutationOptions({
			onSuccess: async () => invalidateDiscountQueries(queryClient),
		})
	)
}

export function useApproveDiscountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.discounts.approve.mutationOptions({
			onSuccess: async () => invalidateDiscountQueries(queryClient),
		})
	)
}

export function useRejectDiscountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.discounts.reject.mutationOptions({
			onSuccess: async () => invalidateDiscountQueries(queryClient),
		})
	)
}

export function useReverseDiscountMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.discounts.reverse.mutationOptions({
			onSuccess: async () => invalidateDiscountQueries(queryClient),
		})
	)
}
