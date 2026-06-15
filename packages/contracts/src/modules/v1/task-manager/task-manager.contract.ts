import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateTaskFromTemplateSchema,
	CreateTaskManagerCommentSchema,
	CreateTaskManagerTaskSchema,
	CreateTaskManagerTemplateSchema,
	ListTaskManagerAuditEventsSchema,
	ListTaskManagerCommentsSchema,
	ListTaskManagerTasksSchema,
	ListTaskManagerTemplatesSchema,
	TaskManagerAuditEventSchema,
	TaskManagerCommentSchema,
	TaskManagerDeleteResponseSchema,
	TaskManagerTaskIdSchema,
	TaskManagerTaskSchema,
	TaskManagerTemplateIdSchema,
	TaskManagerTemplateSchema,
	UpdateTaskManagerTaskSchema,
	UpdateTaskManagerTemplateSchema,
	UpdateTaskStatusSchema,
} from "./task-manager.schema.js"

const TASK_MANAGER_TAG = "Task Manager"

export const taskManagerTasksContract = {
	list: oc
		.route({
			method: "GET",
			path: "/task-manager/tasks",
			summary: "List workflow tasks",
			tags: [TASK_MANAGER_TAG],
		})
		.input(ListTaskManagerTasksSchema.optional())
		.output(z.array(TaskManagerTaskSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/task-manager/tasks",
			summary: "Create workflow task",
			tags: [TASK_MANAGER_TAG],
		})
		.input(CreateTaskManagerTaskSchema)
		.output(TaskManagerTaskSchema),
	createFromTemplate: oc
		.route({
			method: "POST",
			path: "/task-manager/tasks/from-template",
			summary: "Create workflow task from template",
			tags: [TASK_MANAGER_TAG],
		})
		.input(CreateTaskFromTemplateSchema)
		.output(TaskManagerTaskSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/task-manager/tasks/{id}",
			summary: "Update workflow task",
			tags: [TASK_MANAGER_TAG],
		})
		.input(UpdateTaskManagerTaskSchema)
		.output(TaskManagerTaskSchema),
	updateStatus: oc
		.route({
			method: "PATCH",
			path: "/task-manager/tasks/{id}/status",
			summary: "Update workflow task status",
			tags: [TASK_MANAGER_TAG],
		})
		.input(UpdateTaskStatusSchema)
		.output(TaskManagerTaskSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/task-manager/tasks/{id}",
			summary: "Archive workflow task",
			tags: [TASK_MANAGER_TAG],
		})
		.input(TaskManagerTaskIdSchema)
		.output(TaskManagerDeleteResponseSchema),
} as const

export const taskManagerTemplatesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/task-manager/templates",
			summary: "List workflow task templates",
			tags: [TASK_MANAGER_TAG],
		})
		.input(ListTaskManagerTemplatesSchema.optional())
		.output(z.array(TaskManagerTemplateSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/task-manager/templates",
			summary: "Create workflow task template",
			tags: [TASK_MANAGER_TAG],
		})
		.input(CreateTaskManagerTemplateSchema)
		.output(TaskManagerTemplateSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/task-manager/templates/{id}",
			summary: "Update workflow task template",
			tags: [TASK_MANAGER_TAG],
		})
		.input(UpdateTaskManagerTemplateSchema)
		.output(TaskManagerTemplateSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/task-manager/templates/{id}",
			summary: "Deactivate workflow task template",
			tags: [TASK_MANAGER_TAG],
		})
		.input(TaskManagerTemplateIdSchema)
		.output(TaskManagerDeleteResponseSchema),
} as const

export const taskManagerCommentsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/task-manager/comments",
			summary: "List workflow task comments",
			tags: [TASK_MANAGER_TAG],
		})
		.input(ListTaskManagerCommentsSchema)
		.output(z.array(TaskManagerCommentSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/task-manager/comments",
			summary: "Create workflow task comment",
			tags: [TASK_MANAGER_TAG],
		})
		.input(CreateTaskManagerCommentSchema)
		.output(TaskManagerCommentSchema),
} as const

export const taskManagerAuditEventsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/task-manager/audit-events",
			summary: "List workflow task audit events",
			tags: [TASK_MANAGER_TAG],
		})
		.input(ListTaskManagerAuditEventsSchema.optional())
		.output(z.array(TaskManagerAuditEventSchema)),
} as const
