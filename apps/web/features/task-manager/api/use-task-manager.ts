"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type TaskManagerTask = V1Outputs["taskManagerTasks"]["list"][number]
export type TaskManagerTemplate = V1Outputs["taskManagerTemplates"]["list"][number]
export type TaskManagerComment = V1Outputs["taskManagerComments"]["list"][number]
export type TaskManagerAuditEvent = V1Outputs["taskManagerAuditEvents"]["list"][number]

export type TaskManagerTaskListInput = V1Inputs["taskManagerTasks"]["list"]
export type CreateTaskManagerTaskInput = V1Inputs["taskManagerTasks"]["create"]
export type UpdateTaskManagerTaskInput = V1Inputs["taskManagerTasks"]["update"]
export type UpdateTaskManagerTaskStatusInput = V1Inputs["taskManagerTasks"]["updateStatus"]
export type TaskManagerTemplateListInput = V1Inputs["taskManagerTemplates"]["list"]
export type CreateTaskManagerTemplateInput = V1Inputs["taskManagerTemplates"]["create"]
export type UpdateTaskManagerTemplateInput = V1Inputs["taskManagerTemplates"]["update"]

async function invalidateTaskManagerQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.taskManagerTasks.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.taskManagerTemplates.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.taskManagerComments.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.taskManagerAuditEvents.key() }),
	])
}

export function useTaskManagerTasksQuery(input?: TaskManagerTaskListInput, enabled = true) {
	return useQuery(
		orpc.taskManagerTasks.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useTaskManagerTemplatesQuery(input?: TaskManagerTemplateListInput, enabled = true) {
	return useQuery(
		orpc.taskManagerTemplates.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateTaskManagerTaskMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTasks.create.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}

export function useUpdateTaskManagerTaskMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTasks.update.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}

export function useUpdateTaskManagerTaskStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTasks.updateStatus.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}

export function useArchiveTaskManagerTaskMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTasks.delete.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}

export function useCreateTaskManagerTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTemplates.create.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}

export function useUpdateTaskManagerTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTemplates.update.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}

export function useDeleteTaskManagerTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTemplates.delete.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}
