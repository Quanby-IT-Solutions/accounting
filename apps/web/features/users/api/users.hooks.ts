"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

/**
 * Query hook for fetching all users.
 */
export function useUsersQuery(role?: string) {
	return useQuery(
		orpc.users.list.queryOptions({
			input: role ? { role: role as any } : {},
			staleTime: 30 * 1000, // 30 seconds
		})
	)
}

/**
 * Query hook for fetching a single user by ID.
 */
export function useUserQuery(id: string) {
	return useQuery(
		orpc.users.get.queryOptions({
			input: { id },
			enabled: !!id,
			staleTime: 30 * 1000,
		})
	)
}

export function useUserEsignQuery(id: string) {
	return useQuery(
		orpc.users.getEsign.queryOptions({
			input: { id },
			enabled: !!id,
			staleTime: 30 * 1000,
		})
	)
}

/**
 * Mutation hook for creating a new user.
 */
export function useCreateUserMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.users.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.users.key() })
			},
		})
	)
}

/**
 * Mutation hook for updating a user.
 */
export function useUpdateUserMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.users.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.users.key() })
			},
		})
	)
}

/**
 * Mutation hook for deleting a user.
 */
export function useDeleteUserMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.users.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.users.key() })
			},
		})
	)
}

/**
 * Mutation hook for resetting a user's password.
 */
export function useResetPasswordMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.users.resetPassword.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.users.key() })
			},
		})
	)
}

export function useSetUserEsignMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.users.setEsign.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.users.key() })
			},
		})
	)
}
