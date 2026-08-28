"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type NotificationRole = V1Inputs["notifications"]["markRead"]["role"]

export function useNotificationsQuery(role?: NotificationRole) {
	return useQuery(
		orpc.notifications.list.queryOptions({
			input: role ? { role } : {},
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
