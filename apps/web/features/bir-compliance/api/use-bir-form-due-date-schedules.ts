"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

export type BirFormDueDateSchedule = {
	id: number
	companyId: string
	formType: string
	periodKey: string
	periodStart: string
	periodEnd: string
	scheduledDueDate: string
	createdById: string | null
	updatedById: string | null
	createdAt: string
	updatedAt: string
}

export type CreateScheduleInput = {
	formType: string
	periodKey: string
	periodStart: string
	periodEnd: string
	scheduledDueDate: string
}

export function useBirFormDueDateSchedulesQuery(enabled = true) {
	return useQuery({
		queryKey: ["bir-filing", "due-date-schedules"],
		enabled,
		staleTime: 60_000,
		queryFn: async (): Promise<BirFormDueDateSchedule[]> => {
			const response = await fetch("/api/v1/bir-filing/due-date-schedules", {
				cache: "no-store",
			})
			if (!response.ok) throw new Error("Unable to load due-date schedules.")
			return (await response.json()) as BirFormDueDateSchedule[]
		},
	})
}

export function useCreateScheduleMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: CreateScheduleInput) => {
			const response = await fetch("/api/v1/bir-filing/due-date-schedules", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			})
			if (!response.ok) {
				const body = await response.json().catch(() => ({}))
				throw new Error(body?.message ?? "Unable to create schedule.")
			}
			return (await response.json()) as { id: number }
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["bir-filing", "due-date-schedules"] })
		},
	})
}

export function useUpdateScheduleMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({ id, scheduledDueDate }: { id: number; scheduledDueDate: string }) => {
			const response = await fetch(`/api/v1/bir-filing/due-date-schedules/${id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ scheduledDueDate }),
			})
			if (!response.ok) {
				const body = await response.json().catch(() => ({}))
				throw new Error(body?.message ?? "Unable to update schedule.")
			}
			return (await response.json()) as { ok: boolean }
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["bir-filing", "due-date-schedules"] })
		},
	})
}

export function useDeleteScheduleMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (id: number) => {
			const response = await fetch(`/api/v1/bir-filing/due-date-schedules/${id}`, {
				method: "DELETE",
			})
			if (!response.ok) {
				const body = await response.json().catch(() => ({}))
				throw new Error(body?.message ?? "Unable to delete schedule.")
			}
			return (await response.json()) as { ok: boolean }
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["bir-filing", "due-date-schedules"] })
		},
	})
}
