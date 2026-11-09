"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type SecurityEventsFilter = V1Inputs["securityEvents"]["list"]
type SecurityReportsFilter = V1Inputs["securityEvents"]["securityReports"]

/**
 * Query hook for fetching all users.
 */
export function useUsersQuery(role?: string) {
	return useQuery(
		orpc.users.list.queryOptions({
			input: role ? { role: role as any } : {},
			staleTime: 0,
			refetchOnMount: "always",
			refetchOnWindowFocus: "always",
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
			staleTime: 60 * 1000,
		})
	)
}

export function useUserEsignQuery(id: string) {
	return useQuery(
		orpc.users.getEsign.queryOptions({
			input: { id },
			enabled: !!id,
			staleTime: 60 * 1000,
		})
	)
}

export function useSecurityEventsQuery(filters: SecurityEventsFilter) {
	return useQuery(
		orpc.securityEvents.list.queryOptions({
			input: filters,
			staleTime: 30 * 1000,
		})
	)
}

export function useSecurityReportsQuery(filters: SecurityReportsFilter) {
	return useQuery(
		orpc.securityEvents.securityReports.queryOptions({
			input: filters,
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
			onSuccess: async created => {
				queryClient.setQueryData(orpc.users.list.queryOptions({ input: {} }).queryKey, current => {
					// A workspace switch can finish before this create request returns.
					if (!created.companyId || !current?.some(user => user.companyId === created.companyId))
						return current
					return [created, ...current.filter(user => user.id !== created.id)]
				})
				// The account is already committed; a refresh error belongs to the list query.
				await Promise.allSettled([
					queryClient.invalidateQueries({ queryKey: orpc.users.key() }),
					queryClient.invalidateQueries({ queryKey: ["client-workspaces"] }),
					queryClient.invalidateQueries({ queryKey: ["client-workspace-members"] }),
				])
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
				queryClient.invalidateQueries({ queryKey: ["client-workspaces"] })
				queryClient.invalidateQueries({ queryKey: ["client-workspace-members"] })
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
