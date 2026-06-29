import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	taskManagerAuditEvents,
	taskManagerComments,
	taskManagerTasks,
	taskManagerTemplates,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type TaskOutput = V1Outputs["taskManagerTasks"]["list"][number]
type TemplateOutput = V1Outputs["taskManagerTemplates"]["list"][number]
type CommentOutput = V1Outputs["taskManagerComments"]["list"][number]
type AuditEventOutput = V1Outputs["taskManagerAuditEvents"]["list"][number]

type ListTasksInput = NonNullable<V1Inputs["taskManagerTasks"]["list"]>
type CreateTaskInput = V1Inputs["taskManagerTasks"]["create"]
type CreateTaskFromTemplateInput = V1Inputs["taskManagerTasks"]["createFromTemplate"]
type UpdateTaskInput = V1Inputs["taskManagerTasks"]["update"]
type UpdateTaskStatusInput = V1Inputs["taskManagerTasks"]["updateStatus"]
type ListTemplatesInput = NonNullable<V1Inputs["taskManagerTemplates"]["list"]>
type CreateTemplateInput = V1Inputs["taskManagerTemplates"]["create"]
type UpdateTemplateInput = V1Inputs["taskManagerTemplates"]["update"]
type ListCommentsInput = V1Inputs["taskManagerComments"]["list"]
type CreateCommentInput = V1Inputs["taskManagerComments"]["create"]
type ListAuditInput = NonNullable<V1Inputs["taskManagerAuditEvents"]["list"]>

type TaskRow = typeof taskManagerTasks.$inferSelect
type TemplateRow = typeof taskManagerTemplates.$inferSelect
type CommentRow = typeof taskManagerComments.$inferSelect
type AuditRow = typeof taskManagerAuditEvents.$inferSelect
type TaskStatus = TaskOutput["status"]
type TaskCategory = TaskOutput["category"]
type TemplateStatus = TemplateOutput["status"]
type TaskChecklistItem = TaskOutput["checklistItems"][number]
type TemplateChecklistItem = TemplateOutput["checklistItems"][number]

type Actor = {
	id: string | null
	name?: string | null
}

type DefaultTaskSeed = CreateTaskInput & {
	taskCode: string
	status: TaskStatus
}

const CLOSED_STATUSES: TaskStatus[] = ["Done", "Cancelled", "Archived"]
const DUE_SOON_DAYS = 7

const DEFAULT_TEMPLATES: Array<{
	templateCode: string
	templateName: string
	category: TemplateOutput["category"]
	defaultPriority: TemplateOutput["defaultPriority"]
	estimatedDays: number
	description: string
	sourceModule: string
	requiresDueDate: boolean
	requiresChecklist: boolean
	checklistItems: TemplateChecklistItem[]
}> = [
	{
		templateCode: "WTPL-SETUP-01",
		templateName: "Setup Review",
		category: "Setup Review",
		defaultPriority: "High",
		estimatedDays: 2,
		description: "Review setup records and complete missing company, branch, POS, product, and tax configuration.",
		sourceModule: "Company Profile",
		requiresDueDate: true,
		requiresChecklist: true,
		checklistItems: [
			{ id: "setup-company", label: "Company profile reviewed", required: true },
			{ id: "setup-tax", label: "Tax and POS setup validated", required: true },
		],
	},
	{
		templateCode: "WTPL-REPORT-01",
		templateName: "Report Filing",
		category: "Report Filing",
		defaultPriority: "Critical",
		estimatedDays: 3,
		description: "Prepare, review, and file required accounting or BIR reports.",
		sourceModule: "Tax Management",
		requiresDueDate: true,
		requiresChecklist: true,
		checklistItems: [
			{ id: "report-source", label: "Source records reconciled", required: true },
			{ id: "report-filed", label: "Report filed and confirmation attached", required: true },
		],
	},
	{
		templateCode: "WTPL-RECON-01",
		templateName: "Reconciliation Follow-up",
		category: "Reconciliation Follow-up",
		defaultPriority: "High",
		estimatedDays: 2,
		description: "Follow up unresolved reconciliation exceptions and close matching gaps.",
		sourceModule: "Reconciliation",
		requiresDueDate: true,
		requiresChecklist: true,
		checklistItems: [
			{ id: "recon-exceptions", label: "Exceptions reviewed", required: true },
			{ id: "recon-evidence", label: "Evidence attached to source session", required: true },
		],
	},
	{
		templateCode: "WTPL-BACKUP-01",
		templateName: "Backup Review",
		category: "Backup Review",
		defaultPriority: "Medium",
		estimatedDays: 1,
		description: "Review failed backup jobs and verify restore-readiness follow-up.",
		sourceModule: "Backup & Disaster Recovery",
		requiresDueDate: false,
		requiresChecklist: false,
		checklistItems: [],
	},
	{
		templateCode: "WTPL-AR-01",
		templateName: "Overdue AR",
		category: "Overdue AR",
		defaultPriority: "High",
		estimatedDays: 3,
		description: "Follow up overdue receivables and record collection action.",
		sourceModule: "Accounts Receivable",
		requiresDueDate: true,
		requiresChecklist: false,
		checklistItems: [],
	},
	{
		templateCode: "WTPL-AP-01",
		templateName: "AP Discrepancy",
		category: "AP Discrepancy",
		defaultPriority: "High",
		estimatedDays: 2,
		description: "Investigate accounts payable discrepancy and document correction or escalation.",
		sourceModule: "Accounts Payable",
		requiresDueDate: true,
		requiresChecklist: false,
		checklistItems: [],
	},
	{
		templateCode: "WTPL-TAX-01",
		templateName: "Tax Filing",
		category: "Tax Filing",
		defaultPriority: "Critical",
		estimatedDays: 4,
		description: "Prepare tax filing, validate source ledgers, and record submission confirmation.",
		sourceModule: "Tax Management",
		requiresDueDate: true,
		requiresChecklist: true,
		checklistItems: [
			{ id: "tax-ledger", label: "Tax ledger balances reviewed", required: true },
			{ id: "tax-submit", label: "Submission confirmation recorded", required: true },
		],
	},
]

const DEFAULT_TASKS: DefaultTaskSeed[] = [
	{
		taskCode: "TASK-2026-0001",
		title: "Close April reconciliation exceptions",
		category: "Reconciliation Follow-up",
		priority: "High",
		status: "In Progress",
		assigneeName: "Ana Lim",
		assignedByName: "Accounting Officer",
		startDate: "2026-04-15",
		dueDate: "2026-04-20",
		sourceModule: "Reconciliation",
		sourceRecordId: "RECON-2026-04",
		sourceRecordLabel: "April 2026 bank reconciliation",
		sourceHref: "/accounting/reconciliation",
		description: "Clear unmatched statement items and document timing differences.",
		notes: "Two exceptions remain for deposit timing and bank fee classification.",
		checklistItems: [
			{ id: "exceptions", label: "Review open exceptions", completed: true, required: true },
			{ id: "evidence", label: "Attach support to source session", completed: false, required: true },
		],
	},
	{
		taskCode: "TASK-2026-0002",
		title: "File Q1 VAT return",
		category: "Tax Filing",
		priority: "Critical",
		status: "Blocked",
		assigneeName: "Carlos Dela Cruz",
		assignedByName: "Tax Management Officer",
		startDate: "2026-04-10",
		dueDate: "2026-04-15",
		sourceModule: "Tax Management",
		sourceRecordId: "TAX-2026-Q1",
		sourceRecordLabel: "Q1 VAT return",
		sourceHref: "/accounting/tax-management",
		description: "Validate output VAT, input VAT, withholding entries, and filing confirmation.",
		notes: "Blocked pending corrected sales discount classification.",
	},
	{
		taskCode: "TASK-2026-0003",
		title: "Investigate overdue AR exposure",
		category: "Overdue AR",
		priority: "High",
		status: "Open",
		assigneeName: "Maria Santos",
		assignedByName: "Chief Accountant",
		dueDate: "2026-04-22",
		sourceModule: "Accounts Receivable",
		sourceRecordId: "AR-AGING-2026-04",
		sourceRecordLabel: "April AR aging",
		sourceHref: "/accounting/accounts-receivable",
		description: "Follow up overdue balances beyond agreed collection terms.",
		notes: "Prioritize accounts above PHP 100,000.",
	},
	{
		taskCode: "TASK-2026-0004",
		title: "Review failed backup job",
		category: "Backup Review",
		priority: "Medium",
		status: "Done",
		assigneeName: "Jose Reyes",
		assignedByName: "Internal Auditor",
		startDate: "2026-04-12",
		dueDate: "2026-04-13",
		sourceModule: "Backup & Disaster Recovery",
		sourceRecordId: "BACKUP-2026-04-12",
		sourceHref: "/accounting/backup-disaster-recovery",
		description: "Confirm retry and restore-readiness evidence.",
		notes: "Retry completed and evidence attached.",
	},
	{
		taskCode: "TASK-2026-0005",
		title: "Archive superseded AP discrepancy review",
		category: "AP Discrepancy",
		priority: "Low",
		status: "Archived",
		assigneeName: "Ana Lim",
		assignedByName: "Accounting Officer",
		dueDate: "2026-03-31",
		sourceModule: "Accounts Payable",
		sourceRecordId: "AP-OLD-2026-03",
		sourceHref: "/accounting/accounts-payable",
		description: "Archived after source record was voided and replaced.",
		notes: "Retained for audit trail.",
	},
]

function toIso(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function toDate(value: string | null | undefined) {
	if (!value?.trim()) return null
	const trimmed = value.trim()
	const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
	if (isoMatch) {
		const year = isoMatch[1]!
		const month = isoMatch[2]!.padStart(2, "0")
		const day = isoMatch[3]!.padStart(2, "0")
		return new Date(`${year}-${month}-${day}T00:00:00.000Z`)
	}
	const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
	if (slashMatch) {
		const year = slashMatch[3]!
		const month = slashMatch[1]!.padStart(2, "0")
		const day = slashMatch[2]!.padStart(2, "0")
		return new Date(`${year}-${month}-${day}T00:00:00.000Z`)
	}
	const parsed = new Date(trimmed)
	return Number.isNaN(parsed.getTime()) ? null : parsed
}

function normalizeText(value: string | null | undefined) {
	return value?.trim() || null
}

function toPositiveInt(value: unknown, label = "ID") {
	const parsed = typeof value === "number" ? value : Number(value)
	if (!Number.isInteger(parsed) || parsed <= 0) {
		throw new BadRequestException(`${label} must be a positive integer.`)
	}
	return parsed
}

function isClosed(status: TaskStatus) {
	return CLOSED_STATUSES.includes(status)
}

function isOverdue(row: Pick<TaskRow, "dueDate" | "status">) {
	return Boolean(row.dueDate && !isClosed(row.status as TaskStatus) && row.dueDate < new Date())
}

function isDueSoon(row: Pick<TaskRow, "dueDate" | "status">) {
	if (!row.dueDate || isClosed(row.status as TaskStatus)) return false
	const now = new Date()
	const dueSoon = new Date(now)
	dueSoon.setDate(now.getDate() + DUE_SOON_DAYS)
	return row.dueDate >= now && row.dueDate <= dueSoon
}

function validateTaskInput(input: Partial<CreateTaskInput>, template?: TemplateRow | null) {
	if (typeof input.title === "string" && !input.title.trim()) {
		throw new BadRequestException("Task title is required.")
	}
	const category = input.category ?? (template?.category as TaskCategory | undefined)
	const requiresDueDate = template?.requiresDueDate || category === "Compliance" || category === "Tax Filing" || category === "Report Filing"
	if (requiresDueDate && !input.dueDate && !template) {
		throw new BadRequestException("Due date is required for compliance and filing tasks.")
	}
	const hasSourceRecord = Boolean(input.sourceRecordId || input.sourceRecordLabel || input.sourceHref)
	const hasSourceModule = Boolean(input.sourceModule)
	if (hasSourceRecord && !hasSourceModule) {
		throw new BadRequestException("Source module is required when linking a source record.")
	}
}

function normalizeChecklistItems(items: TaskChecklistItem[] | undefined): TaskChecklistItem[] {
	return (items ?? []).map((item, index) => ({
		id: item.id?.trim() || `item-${index + 1}`,
		label: item.label.trim(),
		completed: Boolean(item.completed),
		required: item.required,
	})).filter(item => item.label.length > 0)
}

@Injectable()
export class TaskManagerService {
	private readonly db = createDBClient()

	async listTasks(input: ListTasksInput): Promise<TaskOutput[]> {
		await this.ensureSeedData()
		const rows = await this.db
			.select()
			.from(taskManagerTasks)
			.orderBy(desc(taskManagerTasks.updatedAt), desc(taskManagerTasks.id))

		const commentCounts = await this.getCommentCounts(rows.map(row => row.id))
		const search = input.search?.trim().toLowerCase()
		return rows
			.filter(row => input.includeArchived || row.status !== "Archived")
			.filter(row => !input.status || row.status === input.status)
			.filter(row => !input.priority || row.priority === input.priority)
			.filter(row => !input.category || row.category === input.category)
			.filter(row => !input.assigneeId || row.assigneeId === input.assigneeId)
			.filter(row => !input.assigneeName || row.assigneeName?.toLowerCase().includes(input.assigneeName.toLowerCase()))
			.filter(row => !input.sourceModule || row.sourceModule === input.sourceModule)
			.filter(row => input.due !== "overdue" || isOverdue(row))
			.filter(row => input.due !== "due-soon" || isDueSoon(row))
			.filter(row => {
				if (!search) return true
				return [
					row.taskCode,
					row.title,
					row.category,
					row.priority,
					row.status,
					row.assigneeName ?? "",
					row.sourceModule ?? "",
					row.sourceRecordLabel ?? "",
				].join(" ").toLowerCase().includes(search)
			})
			.map(row => this.mapTaskRow(row, commentCounts.get(row.id) ?? 0))
	}

	async createTask(input: CreateTaskInput, actor: Actor): Promise<TaskOutput> {
		validateTaskInput(input)
		const taskCode = await this.nextTaskCode()
		const [created] = await this.db
			.insert(taskManagerTasks)
			.values({
				taskCode,
				title: input.title.trim(),
				description: normalizeText(input.description),
				category: input.category,
				priority: input.priority,
				status: "Open",
				assigneeId: normalizeText(input.assigneeId),
				assigneeName: normalizeText(input.assigneeName),
				assignedById: normalizeText(input.assignedById) ?? actor.id,
				assignedByName: normalizeText(input.assignedByName) ?? actor.name ?? null,
				dueDate: toDate(input.dueDate),
				startDate: toDate(input.startDate),
				templateId: input.templateId ?? null,
				sourceModule: normalizeText(input.sourceModule),
				sourceRecordId: normalizeText(input.sourceRecordId),
				sourceRecordLabel: normalizeText(input.sourceRecordLabel),
				sourceHref: normalizeText(input.sourceHref),
				systemEventType: normalizeText(input.systemEventType),
				checklistItems: normalizeChecklistItems(input.checklistItems),
				notes: normalizeText(input.notes),
				createdById: actor.id,
			})
			.returning()
		if (!created) throw new BadRequestException("Failed to create task.")
		await this.recordTaskAudit(created.id, null, "create", actor, { title: created.title })
		return this.mapTaskRow(created, 0)
	}

	async createTaskFromTemplate(input: CreateTaskFromTemplateInput, actor: Actor): Promise<TaskOutput> {
		const template = await this.getTemplateRow(input.templateId)
		validateTaskInput(
			{ ...input, category: template.category as TaskCategory, dueDate: input.dueDate },
			template
		)
		const dueDate = toDate(input.dueDate)
		if (template.requiresDueDate && !dueDate) {
			throw new BadRequestException("Due date is required for this template.")
		}
		const task = await this.createTask(
			{
				title: input.title?.trim() || template.templateName,
				description: template.description ?? undefined,
				category: template.category as CreateTaskInput["category"],
				priority: template.defaultPriority as CreateTaskInput["priority"],
				assigneeId: input.assigneeId,
				assigneeName: input.assigneeName,
				assignedById: input.assignedById,
				assignedByName: input.assignedByName,
				dueDate: input.dueDate,
				templateId: template.id,
				sourceModule: input.sourceModule ?? template.sourceModule ?? undefined,
				sourceRecordId: input.sourceRecordId,
				sourceRecordLabel: input.sourceRecordLabel,
				sourceHref: input.sourceHref,
				checklistItems: template.checklistItems.map(item => ({
					id: item.id,
					label: item.label,
					required: item.required,
					completed: false,
				})),
				notes: input.notes,
			},
			actor
		)
		await this.recordTaskAudit(task.id, template.id, "template_create_task", actor, {
			templateCode: template.templateCode,
		})
		return task
	}

	async updateTask(input: UpdateTaskInput, actor: Actor): Promise<TaskOutput> {
		const taskId = toPositiveInt(input.id, "Task ID")
		const existing = await this.getTaskRow(taskId)
		validateTaskInput({
			...input,
			title: input.title ?? existing.title,
			category: input.category ?? (existing.category as CreateTaskInput["category"]),
			dueDate: input.dueDate ?? (existing.dueDate ? existing.dueDate.toISOString().slice(0, 10) : undefined),
			sourceModule: input.sourceModule ?? existing.sourceModule ?? undefined,
			sourceRecordId: input.sourceRecordId ?? existing.sourceRecordId ?? undefined,
			sourceRecordLabel: input.sourceRecordLabel ?? existing.sourceRecordLabel ?? undefined,
			sourceHref: input.sourceHref ?? existing.sourceHref ?? undefined,
		})
		const [updated] = await this.db
			.update(taskManagerTasks)
			.set({
				title: typeof input.title === "string" ? input.title.trim() : existing.title,
				description: typeof input.description === "string" ? normalizeText(input.description) : existing.description,
				category: input.category ?? existing.category,
				priority: input.priority ?? existing.priority,
				status: input.status ?? existing.status,
				assigneeId: typeof input.assigneeId === "string" ? normalizeText(input.assigneeId) : existing.assigneeId,
				assigneeName: typeof input.assigneeName === "string" ? normalizeText(input.assigneeName) : existing.assigneeName,
				assignedById: typeof input.assignedById === "string" ? normalizeText(input.assignedById) : existing.assignedById,
				assignedByName: typeof input.assignedByName === "string" ? normalizeText(input.assignedByName) : existing.assignedByName,
				dueDate: typeof input.dueDate === "string" ? toDate(input.dueDate) : existing.dueDate,
				startDate: typeof input.startDate === "string" ? toDate(input.startDate) : existing.startDate,
				sourceModule: typeof input.sourceModule === "string" ? normalizeText(input.sourceModule) : existing.sourceModule,
				sourceRecordId: typeof input.sourceRecordId === "string" ? normalizeText(input.sourceRecordId) : existing.sourceRecordId,
				sourceRecordLabel: typeof input.sourceRecordLabel === "string" ? normalizeText(input.sourceRecordLabel) : existing.sourceRecordLabel,
				sourceHref: typeof input.sourceHref === "string" ? normalizeText(input.sourceHref) : existing.sourceHref,
				systemEventType: typeof input.systemEventType === "string" ? normalizeText(input.systemEventType) : existing.systemEventType,
				checklistItems: input.checklistItems ? normalizeChecklistItems(input.checklistItems) : existing.checklistItems,
				notes: typeof input.notes === "string" ? normalizeText(input.notes) : existing.notes,
				updatedAt: new Date(),
			})
			.where(eq(taskManagerTasks.id, taskId))
			.returning()
		if (!updated) throw new NotFoundException(`Task #${taskId} not found.`)
		await this.recordTaskAudit(updated.id, updated.templateId, "update", actor, {
			title: updated.title,
			oldAssigneeName: existing.assigneeName,
			assigneeName: updated.assigneeName,
		})
		const commentCounts = await this.getCommentCounts([updated.id])
		return this.mapTaskRow(updated, commentCounts.get(updated.id) ?? 0)
	}

	async updateTaskStatus(input: UpdateTaskStatusInput, actor: Actor): Promise<TaskOutput> {
		const taskId = toPositiveInt(input.id, "Task ID")
		const existing = await this.getTaskRow(taskId)
		const nextStatus = input.status
		this.validateStatusTransition(existing.status as TaskStatus, nextStatus, existing.checklistItems)
		const now = new Date()
		const [updated] = await this.db
			.update(taskManagerTasks)
			.set({
				status: nextStatus,
				completedAt: nextStatus === "Done" ? now : existing.completedAt,
				completedById: nextStatus === "Done" ? (input.completedById ?? actor.id) : existing.completedById,
				cancelledAt: nextStatus === "Cancelled" ? now : existing.cancelledAt,
				archivedAt: nextStatus === "Archived" ? now : existing.archivedAt,
				updatedAt: now,
			})
			.where(eq(taskManagerTasks.id, taskId))
			.returning()
		if (!updated) throw new NotFoundException(`Task #${taskId} not found.`)
		await this.recordTaskAudit(updated.id, updated.templateId, this.statusAction(nextStatus), actor, {
			from: existing.status,
			to: nextStatus,
		})
		if (input.comment?.trim()) {
			await this.createComment({ taskId: updated.id, comment: input.comment }, actor)
		}
		const commentCounts = await this.getCommentCounts([updated.id])
		return this.mapTaskRow(updated, commentCounts.get(updated.id) ?? 0)
	}

	async archiveTask(id: number, actor: Actor) {
		const task = await this.updateTaskStatus({ id, status: "Archived" }, actor)
		return { ok: true, id: task.id }
	}

	async listTemplates(input: ListTemplatesInput): Promise<TemplateOutput[]> {
		await this.ensureSeedData()
		const rows = await this.db
			.select()
			.from(taskManagerTemplates)
			.orderBy(desc(taskManagerTemplates.updatedAt), desc(taskManagerTemplates.id))
		const search = input.search?.trim().toLowerCase()
		return rows
			.filter(row => !input.status || row.status === input.status)
			.filter(row => !input.category || row.category === input.category)
			.filter(row => {
				if (!search) return true
				return [row.templateCode, row.templateName, row.category, row.description ?? "", row.sourceModule ?? ""]
					.join(" ")
					.toLowerCase()
					.includes(search)
			})
			.map(row => this.mapTemplateRow(row))
	}

	async createTemplate(input: CreateTemplateInput, actor: Actor): Promise<TemplateOutput> {
		const [created] = await this.db
			.insert(taskManagerTemplates)
			.values({
				templateCode: input.templateCode?.trim() || await this.nextTemplateCode(),
				templateName: input.templateName.trim(),
				category: input.category,
				defaultPriority: input.defaultPriority,
				estimatedDays: input.estimatedDays,
				description: normalizeText(input.description),
				sourceModule: normalizeText(input.sourceModule),
				requiresDueDate: input.requiresDueDate ?? false,
				requiresChecklist: input.requiresChecklist ?? false,
				checklistItems: input.checklistItems ?? [],
				status: input.status ?? "Active",
				createdById: actor.id,
			})
			.returning()
		if (!created) throw new BadRequestException("Failed to create template.")
		await this.recordTaskAudit(null, created.id, "template_create", actor, {
			templateCode: created.templateCode,
		})
		return this.mapTemplateRow(created)
	}

	async updateTemplate(input: UpdateTemplateInput, actor: Actor): Promise<TemplateOutput> {
		const templateId = toPositiveInt(input.id, "Template ID")
		const existing = await this.getTemplateRow(templateId)
		const [updated] = await this.db
			.update(taskManagerTemplates)
			.set({
				templateCode: typeof input.templateCode === "string" ? input.templateCode.trim() : existing.templateCode,
				templateName: typeof input.templateName === "string" ? input.templateName.trim() : existing.templateName,
				category: input.category ?? existing.category,
				defaultPriority: input.defaultPriority ?? existing.defaultPriority,
				estimatedDays: input.estimatedDays ?? existing.estimatedDays,
				description: typeof input.description === "string" ? normalizeText(input.description) : existing.description,
				sourceModule: typeof input.sourceModule === "string" ? normalizeText(input.sourceModule) : existing.sourceModule,
				requiresDueDate: input.requiresDueDate ?? existing.requiresDueDate,
				requiresChecklist: input.requiresChecklist ?? existing.requiresChecklist,
				checklistItems: input.checklistItems ?? existing.checklistItems,
				status: input.status ?? existing.status,
				updatedAt: new Date(),
			})
			.where(eq(taskManagerTemplates.id, templateId))
			.returning()
		if (!updated) throw new NotFoundException(`Template #${templateId} not found.`)
		await this.recordTaskAudit(null, updated.id, "template_update", actor, {
			templateCode: updated.templateCode,
			status: updated.status,
		})
		return this.mapTemplateRow(updated)
	}

	async deactivateTemplate(id: number, actor: Actor) {
		const template = await this.updateTemplate({ id, status: "Inactive" }, actor)
		return { ok: true, id: template.id }
	}

	async listComments(input: ListCommentsInput): Promise<CommentOutput[]> {
		const taskId = toPositiveInt(input.taskId, "Task ID")
		const rows = await this.db
			.select()
			.from(taskManagerComments)
			.where(eq(taskManagerComments.taskId, taskId))
			.orderBy(desc(taskManagerComments.createdAt), desc(taskManagerComments.id))
		return rows.map(row => this.mapCommentRow(row))
	}

	async createComment(input: CreateCommentInput, actor: Actor): Promise<CommentOutput> {
		await this.getTaskRow(input.taskId)
		const [created] = await this.db
			.insert(taskManagerComments)
			.values({
				taskId: input.taskId,
				authorId: actor.id,
				authorName: actor.name ?? null,
				comment: input.comment.trim(),
			})
			.returning()
		if (!created) throw new BadRequestException("Failed to create comment.")
		await this.recordTaskAudit(input.taskId, null, "comment", actor, {
			commentId: created.id,
		})
		return this.mapCommentRow(created)
	}

	async listAuditEvents(input: ListAuditInput): Promise<AuditEventOutput[]> {
		const taskId = input.taskId ? toPositiveInt(input.taskId, "Task ID") : null
		const templateId = input.templateId ? toPositiveInt(input.templateId, "Template ID") : null
		const filters = [
			taskId ? eq(taskManagerAuditEvents.taskId, taskId) : null,
			templateId ? eq(taskManagerAuditEvents.templateId, templateId) : null,
		].filter((filter): filter is NonNullable<typeof filter> => filter !== null)
		const rows = filters.length
			? await this.db.select().from(taskManagerAuditEvents).where(and(...filters)).orderBy(desc(taskManagerAuditEvents.createdAt))
			: await this.db.select().from(taskManagerAuditEvents).orderBy(desc(taskManagerAuditEvents.createdAt))
		return rows.map(row => this.mapAuditRow(row))
	}

	private validateStatusTransition(current: TaskStatus, next: TaskStatus, checklistItems: TaskChecklistItem[]) {
		const allowedTransitions: Record<TaskStatus, TaskStatus[]> = {
			"Open": ["In Progress", "Blocked", "Cancelled", "Archived"],
			"In Progress": ["Blocked", "Done", "Cancelled", "Archived"],
			"Blocked": ["In Progress", "Cancelled", "Archived"],
			"Done": ["Archived"],
			"Cancelled": ["Archived"],
			"Archived": ["Archived"],
		}
		if (current !== next && !allowedTransitions[current].includes(next)) {
			throw new BadRequestException(`Cannot move task from ${current} to ${next}.`)
		}
		if (next === "Done") {
			const missingRequired = checklistItems.some(item => item.required && !item.completed)
			if (missingRequired) {
				throw new BadRequestException("Required checklist items must be completed before marking done.")
			}
		}
	}

	private statusAction(status: TaskStatus) {
		if (status === "Done") return "complete"
		if (status === "Cancelled") return "cancel"
		if (status === "Archived") return "archive"
		return "status_change"
	}

	private async ensureSeedData() {
		const [templateCountRow] = await this.db.select({ id: taskManagerTemplates.id }).from(taskManagerTemplates).limit(1)
		if (!templateCountRow) {
			await this.db.insert(taskManagerTemplates).values(
				DEFAULT_TEMPLATES.map(template => ({
					...template,
					status: "Active" as TemplateStatus,
				}))
			)
		}

		const [taskCountRow] = await this.db.select({ id: taskManagerTasks.id }).from(taskManagerTasks).limit(1)
		if (!taskCountRow) {
			await this.db.insert(taskManagerTasks).values(
				DEFAULT_TASKS.map(task => ({
					...task,
					description: task.description ?? null,
					assigneeName: task.assigneeName ?? null,
					assignedByName: task.assignedByName ?? null,
					dueDate: toDate(task.dueDate),
					startDate: toDate(task.startDate),
					sourceRecordLabel: task.sourceRecordLabel ?? null,
					sourceHref: task.sourceHref ?? null,
					notes: task.notes ?? null,
					checklistItems: normalizeChecklistItems(task.checklistItems),
				}))
			)
		}
	}

	private async nextTaskCode() {
		const rows = await this.db.select({ taskCode: taskManagerTasks.taskCode }).from(taskManagerTasks)
		const highest = rows.reduce((max, row) => {
			const match = row.taskCode.match(/TASK-\d{4}-(\d+)/)
			return Math.max(max, match?.[1] ? Number(match[1]) : 0)
		}, 0)
		return `TASK-${new Date().getFullYear()}-${String(highest + 1).padStart(4, "0")}`
	}

	private async nextTemplateCode() {
		const rows = await this.db.select({ templateCode: taskManagerTemplates.templateCode }).from(taskManagerTemplates)
		const highest = rows.reduce((max, row) => {
			const match = row.templateCode.match(/WTPL-\w+-(\d+)/)
			return Math.max(max, match?.[1] ? Number(match[1]) : 0)
		}, 0)
		return `WTPL-NEW-${String(highest + 1).padStart(2, "0")}`
	}

	private async getCommentCounts(taskIds: number[]) {
		const counts = new Map<number, number>()
		if (taskIds.length === 0) return counts
		const rows = await this.db
			.select()
			.from(taskManagerComments)
			.where(inArray(taskManagerComments.taskId, taskIds))
		for (const row of rows) {
			counts.set(row.taskId, (counts.get(row.taskId) ?? 0) + 1)
		}
		return counts
	}

	private async getTaskRow(id: number) {
		const [row] = await this.db.select().from(taskManagerTasks).where(eq(taskManagerTasks.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Task #${id} not found.`)
		return row
	}

	private async getTemplateRow(id: number) {
		const [row] = await this.db.select().from(taskManagerTemplates).where(eq(taskManagerTemplates.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Template #${id} not found.`)
		return row
	}

	private async recordTaskAudit(
		taskId: number | null,
		templateId: number | null,
		action: string,
		actor: Actor,
		payload: Record<string, unknown>
	) {
		await this.db.insert(taskManagerAuditEvents).values({
			taskId,
			templateId,
			action,
			actorId: actor.id,
			actorName: actor.name ?? null,
			payload,
		})

		await this.db.insert(auditLogs).values({
			userId: actor.id,
			userName: actor.name ?? null,
			action: action.includes("create") ? "create" : "update",
			module: "task-manager",
			entityName: templateId && !taskId ? "Task Manager Template" : "Task Manager Task",
			entityId: String(taskId ?? templateId ?? ""),
			activity: `Task manager ${action}`,
			newValues: payload,
		})
	}

	private mapTaskRow(row: TaskRow, commentCount: number): TaskOutput {
		return {
			id: row.id,
			taskCode: row.taskCode,
			title: row.title,
			description: row.description,
			category: row.category as TaskOutput["category"],
			priority: row.priority as TaskOutput["priority"],
			status: row.status as TaskOutput["status"],
			assigneeId: row.assigneeId,
			assigneeName: row.assigneeName,
			assignedById: row.assignedById,
			assignedByName: row.assignedByName,
			dueDate: toIso(row.dueDate),
			startDate: toIso(row.startDate),
			completedAt: toIso(row.completedAt),
			completedById: row.completedById,
			cancelledAt: toIso(row.cancelledAt),
			archivedAt: toIso(row.archivedAt),
			templateId: row.templateId,
			sourceModule: row.sourceModule,
			sourceRecordId: row.sourceRecordId,
			sourceRecordLabel: row.sourceRecordLabel,
			sourceHref: row.sourceHref,
			systemEventType: row.systemEventType,
			checklistItems: row.checklistItems,
			notes: row.notes,
			commentCount,
			isOverdue: isOverdue(row),
			isDueSoon: isDueSoon(row),
			createdById: row.createdById,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapTemplateRow(row: TemplateRow): TemplateOutput {
		return {
			id: row.id,
			templateCode: row.templateCode,
			templateName: row.templateName,
			category: row.category as TemplateOutput["category"],
			defaultPriority: row.defaultPriority as TemplateOutput["defaultPriority"],
			estimatedDays: row.estimatedDays,
			description: row.description,
			sourceModule: row.sourceModule,
			requiresDueDate: row.requiresDueDate,
			requiresChecklist: row.requiresChecklist,
			checklistItems: row.checklistItems,
			status: row.status as TemplateOutput["status"],
			createdById: row.createdById,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapCommentRow(row: CommentRow): CommentOutput {
		return {
			id: row.id,
			taskId: row.taskId,
			authorId: row.authorId,
			authorName: row.authorName,
			comment: row.comment,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapAuditRow(row: AuditRow): AuditEventOutput {
		return {
			id: row.id,
			taskId: row.taskId,
			templateId: row.templateId,
			action: row.action,
			actorId: row.actorId,
			actorName: row.actorName,
			payload: row.payload,
			createdAt: row.createdAt.toISOString(),
		}
	}
}
