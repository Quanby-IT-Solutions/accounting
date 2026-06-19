import { z } from "zod"

const DateTimeStringSchema = z.string()
const QueryBooleanSchema = z.preprocess(value => {
	if (value === "true") return true
	if (value === "false") return false
	return value
}, z.boolean())
const QueryPositiveIntSchema = z.coerce.number().int().positive()

export const taskPriorities = ["Low", "Medium", "High", "Critical"] as const
export const TaskPrioritySchema = z.enum(taskPriorities)

export const taskStatuses = [
	"Open",
	"In Progress",
	"Blocked",
	"Done",
	"Cancelled",
	"Archived",
] as const
export const TaskStatusSchema = z.enum(taskStatuses)

export const taskCategories = [
	"Setup Review",
	"Report Filing",
	"Reconciliation Follow-up",
	"Backup Review",
	"Overdue AR",
	"AP Discrepancy",
	"Tax Filing",
	"Budget Review",
	"Financial Report",
	"Approval",
	"Audit",
	"Compliance",
	"Other",
] as const
export const TaskCategorySchema = z.enum(taskCategories)

export const templateStatuses = ["Active", "Inactive"] as const
export const TemplateStatusSchema = z.enum(templateStatuses)

export const TaskChecklistItemSchema = z.object({
	id: z.string(),
	label: z.string(),
	completed: z.boolean(),
	required: z.boolean().optional(),
})

export const TemplateChecklistItemSchema = z.object({
	id: z.string(),
	label: z.string(),
	required: z.boolean().optional(),
})

export const TaskManagerTemplateSchema = z.object({
	id: z.number().int().positive(),
	templateCode: z.string(),
	templateName: z.string(),
	category: TaskCategorySchema,
	defaultPriority: TaskPrioritySchema,
	estimatedDays: z.number().int().positive(),
	description: z.string().nullable(),
	sourceModule: z.string().nullable(),
	requiresDueDate: z.boolean(),
	requiresChecklist: z.boolean(),
	checklistItems: z.array(TemplateChecklistItemSchema),
	status: TemplateStatusSchema,
	createdById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const TaskManagerTaskSchema = z.object({
	id: z.number().int().positive(),
	taskCode: z.string(),
	title: z.string(),
	description: z.string().nullable(),
	category: TaskCategorySchema,
	priority: TaskPrioritySchema,
	status: TaskStatusSchema,
	assigneeId: z.string().nullable(),
	assigneeName: z.string().nullable(),
	assignedById: z.string().nullable(),
	assignedByName: z.string().nullable(),
	dueDate: DateTimeStringSchema.nullable(),
	startDate: DateTimeStringSchema.nullable(),
	completedAt: DateTimeStringSchema.nullable(),
	completedById: z.string().nullable(),
	cancelledAt: DateTimeStringSchema.nullable(),
	archivedAt: DateTimeStringSchema.nullable(),
	templateId: z.number().int().positive().nullable(),
	sourceModule: z.string().nullable(),
	sourceRecordId: z.string().nullable(),
	sourceRecordLabel: z.string().nullable(),
	sourceHref: z.string().nullable(),
	systemEventType: z.string().nullable(),
	checklistItems: z.array(TaskChecklistItemSchema),
	notes: z.string().nullable(),
	commentCount: z.number().int().nonnegative(),
	isOverdue: z.boolean(),
	isDueSoon: z.boolean(),
	createdById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const TaskManagerCommentSchema = z.object({
	id: z.number().int().positive(),
	taskId: z.number().int().positive(),
	authorId: z.string().nullable(),
	authorName: z.string().nullable(),
	comment: z.string(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const TaskManagerAuditEventSchema = z.object({
	id: z.number().int().positive(),
	taskId: z.number().int().positive().nullable(),
	templateId: z.number().int().positive().nullable(),
	action: z.string(),
	actorId: z.string().nullable(),
	actorName: z.string().nullable(),
	payload: z.record(z.string(), z.unknown()).nullable(),
	createdAt: DateTimeStringSchema,
})

export const ListTaskManagerTasksSchema = z.object({
	search: z.string().optional(),
	status: TaskStatusSchema.optional(),
	priority: TaskPrioritySchema.optional(),
	category: TaskCategorySchema.optional(),
	assigneeId: z.string().optional(),
	assigneeName: z.string().optional(),
	sourceModule: z.string().optional(),
	due: z.enum(["overdue", "due-soon"]).optional(),
	includeArchived: QueryBooleanSchema.optional(),
})

export const CreateTaskManagerTaskSchema = z.object({
	title: z.string().min(1, "Task title is required."),
	description: z.string().optional(),
	category: TaskCategorySchema,
	priority: TaskPrioritySchema,
	assigneeId: z.string().optional(),
	assigneeName: z.string().optional(),
	assignedById: z.string().optional(),
	assignedByName: z.string().optional(),
	dueDate: z.string().optional(),
	startDate: z.string().optional(),
	templateId: z.number().int().positive().optional(),
	sourceModule: z.string().optional(),
	sourceRecordId: z.string().optional(),
	sourceRecordLabel: z.string().optional(),
	sourceHref: z.string().optional(),
	systemEventType: z.string().optional(),
	checklistItems: z.array(TaskChecklistItemSchema).optional(),
	notes: z.string().optional(),
})

export const UpdateTaskManagerTaskSchema = CreateTaskManagerTaskSchema.partial().extend({
	id: QueryPositiveIntSchema,
	status: TaskStatusSchema.optional(),
})

export const TaskManagerTaskIdSchema = z.object({
	id: QueryPositiveIntSchema,
})

export const UpdateTaskStatusSchema = z.object({
	id: QueryPositiveIntSchema,
	status: TaskStatusSchema,
	completedById: z.string().optional(),
	comment: z.string().optional(),
})

export const CreateTaskFromTemplateSchema = z.object({
	templateId: z.number().int().positive(),
	title: z.string().optional(),
	assigneeId: z.string().optional(),
	assigneeName: z.string().optional(),
	assignedById: z.string().optional(),
	assignedByName: z.string().optional(),
	dueDate: z.string().optional(),
	sourceModule: z.string().optional(),
	sourceRecordId: z.string().optional(),
	sourceRecordLabel: z.string().optional(),
	sourceHref: z.string().optional(),
	notes: z.string().optional(),
})

export const ListTaskManagerTemplatesSchema = z.object({
	search: z.string().optional(),
	status: TemplateStatusSchema.optional(),
	category: TaskCategorySchema.optional(),
})

export const CreateTaskManagerTemplateSchema = z.object({
	templateCode: z.string().optional(),
	templateName: z.string().min(1, "Template name is required."),
	category: TaskCategorySchema,
	defaultPriority: TaskPrioritySchema,
	estimatedDays: z.number().int().positive(),
	description: z.string().optional(),
	sourceModule: z.string().optional(),
	requiresDueDate: z.boolean().optional(),
	requiresChecklist: z.boolean().optional(),
	checklistItems: z.array(TemplateChecklistItemSchema).optional(),
	status: TemplateStatusSchema.optional(),
})

export const UpdateTaskManagerTemplateSchema = CreateTaskManagerTemplateSchema.partial().extend({
	id: QueryPositiveIntSchema,
})

export const TaskManagerTemplateIdSchema = z.object({
	id: QueryPositiveIntSchema,
})

export const ListTaskManagerCommentsSchema = z.object({
	taskId: QueryPositiveIntSchema,
})

export const CreateTaskManagerCommentSchema = z.object({
	taskId: z.number().int().positive(),
	comment: z.string().min(1, "Comment is required."),
})

export const ListTaskManagerAuditEventsSchema = z.object({
	taskId: QueryPositiveIntSchema.optional(),
	templateId: QueryPositiveIntSchema.optional(),
})

export const TaskManagerDeleteResponseSchema = z.object({
	ok: z.boolean(),
	id: z.number().int().positive(),
})

export type TaskManagerTask = z.infer<typeof TaskManagerTaskSchema>
export type TaskManagerTemplate = z.infer<typeof TaskManagerTemplateSchema>
export type TaskManagerComment = z.infer<typeof TaskManagerCommentSchema>
export type TaskManagerAuditEvent = z.infer<typeof TaskManagerAuditEventSchema>
