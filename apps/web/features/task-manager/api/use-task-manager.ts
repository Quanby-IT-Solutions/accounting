"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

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

const TASK_MANAGER_CACHE_TIME = 30 * 60 * 1000

async function parseApiResponse<T>(response: Response, fallback: string): Promise<T> {
	const body = (await response.json().catch(() => null)) as unknown
	if (!response.ok) {
		const errorBody = body && typeof body === "object" ? body : null
		const message =
			errorBody && "message" in errorBody && typeof errorBody.message === "string"
				? errorBody.message
				: errorBody && "error" in errorBody && typeof errorBody.error === "string"
					? errorBody.error
					: fallback
		throw new Error(message)
	}
	if (body && typeof body === "object" && "data" in body && body.data !== undefined) {
		return body.data as T
	}
	return body as T
}

async function patchTaskManagerTask(input: UpdateTaskManagerTaskInput): Promise<TaskManagerTask> {
	const { id, ...body } = input
	const response = await fetch(`/api/v1/task-manager/tasks/${id}`, {
		method: "PATCH",
		credentials: "include",
		headers: {
			"Content-Type": "application/json",
			"Accept": "application/json",
		},
		body: JSON.stringify(body),
	})
	return parseApiResponse<TaskManagerTask>(response, "Failed to update task.")
}

async function patchTaskManagerTaskStatus(
	input: UpdateTaskManagerTaskStatusInput
): Promise<TaskManagerTask> {
	const { id, ...body } = input
	const response = await fetch(`/api/v1/task-manager/tasks/${id}/status`, {
		method: "PATCH",
		credentials: "include",
		headers: {
			"Content-Type": "application/json",
			"Accept": "application/json",
		},
		body: JSON.stringify(body),
	})
	return parseApiResponse<TaskManagerTask>(response, "Failed to update task status.")
}

async function patchTaskManagerTemplate(
	input: UpdateTaskManagerTemplateInput
): Promise<TaskManagerTemplate> {
	const { id, ...body } = input
	const response = await fetch(`/api/v1/task-manager/templates/${id}`, {
		method: "PATCH",
		credentials: "include",
		headers: {
			"Content-Type": "application/json",
			"Accept": "application/json",
		},
		body: JSON.stringify(body),
	})
	return parseApiResponse<TaskManagerTemplate>(response, "Failed to update workflow template.")
}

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
			staleTime: TASK_MANAGER_CACHE_TIME,
			gcTime: TASK_MANAGER_CACHE_TIME,
			refetchOnMount: false,
			refetchOnWindowFocus: false,
			refetchOnReconnect: true,
			placeholderData: keepPreviousData,
			retry: 1,
			enabled,
		})
	)
}

export function useTaskManagerTemplatesQuery(input?: TaskManagerTemplateListInput, enabled = true) {
	return useQuery(
		orpc.taskManagerTemplates.list.queryOptions({
			input: input ?? {},
			staleTime: TASK_MANAGER_CACHE_TIME,
			gcTime: TASK_MANAGER_CACHE_TIME,
			refetchOnMount: false,
			refetchOnWindowFocus: false,
			refetchOnReconnect: true,
			placeholderData: keepPreviousData,
			retry: 1,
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
	return useMutation({
		mutationFn: patchTaskManagerTask,
		onSuccess: async () => invalidateTaskManagerQueries(queryClient),
	})
}

export function useUpdateTaskManagerTaskStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: patchTaskManagerTaskStatus,
		onSuccess: async () => invalidateTaskManagerQueries(queryClient),
	})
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
	return useMutation({
		mutationFn: patchTaskManagerTemplate,
		onSuccess: async () => invalidateTaskManagerQueries(queryClient),
	})
}

export function useDeleteTaskManagerTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taskManagerTemplates.delete.mutationOptions({
			onSuccess: async () => invalidateTaskManagerQueries(queryClient),
		})
	)
}
