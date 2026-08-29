"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useNotificationsQuery() {
	return useQuery(
		orpc.notifications.list.queryOptions({
			input: {},
			refetchInterval: 10_000,
		})
	)
}

export function useMarkNotificationReadMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.notifications.markRead.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() })
			},
		})
	)
}

export function useMarkAllNotificationsReadMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.notifications.markAllRead.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() })
			},
		})
	)
}
