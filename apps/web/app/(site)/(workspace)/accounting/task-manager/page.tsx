"use client"

import { useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { Calendar03Icon, CheckListIcon, WorkflowSquare01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"
import { toast } from "sonner"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import { Input } from "@/core/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useArchiveTaskManagerTaskMutation,
	useCreateTaskManagerTaskMutation,
	useCreateTaskManagerTemplateMutation,
	useDeleteTaskManagerTemplateMutation,
	useTaskManagerTasksQuery,
	useTaskManagerTemplatesQuery,
	useUpdateTaskManagerTaskMutation,
	useUpdateTaskManagerTaskStatusMutation,
	useUpdateTaskManagerTemplateMutation,
	type TaskManagerTask,
	type TaskManagerTemplate,
} from "@/features/task-manager/api/use-task-manager"

// ─── Types ────────────────────────────────────────────────────────────────────

export type TaskPriority = "Low" | "Medium" | "High" | "Critical"

export type TaskStatus = "Open" | "In Progress" | "Blocked" | "Done" | "Cancelled" | "Archived"

export type TaskCategory =
	| "Setup Review"
	| "Report Filing"
	| "Reconciliation Follow-up"
	| "Backup Review"
	| "Overdue AR"
	| "AP Discrepancy"
	| "Tax Filing"
	| "Budget Review"
	| "Financial Report"
	| "Approval"
	| "Audit"
	| "Compliance"
	| "Other"

export type WorkflowTask = {
	id: number
	taskCode: string
	title: string
	category: TaskCategory
	assignedTo: string
	assignedBy: string
	priority: TaskPriority
	status: TaskStatus
	deadline: string
	startDate: string
	completedDate: string
	description: string
	relatedModule: string
	notes: string
	sourceModule: string
	sourceRecordId: string
	sourceRecordLabel: string
	sourceHref: string
	checklistItems: TaskManagerTask["checklistItems"]
	commentCount: number
	isDueSoon: boolean
}

export type WorkflowTemplate = {
	id: number
	templateCode: string
	templateName: string
	category: TaskCategory
	defaultPriority: TaskPriority
	estimatedDays: number
	description: string
	status: "Active" | "Inactive"
}

type TaskStatusFilter = "All" | TaskStatus | "Overdue" | "Due Soon"

type ActiveTab = "tasks" | "templates"

type TaskDraft = {
	title: string
	category: TaskCategory
	assignedTo: string
	assignedBy: string
	priority: TaskPriority
	deadline: string
	startDate: string
	description: string
	relatedModule: string
	notes: string
}

type TemplateDraft = {
	templateCode: string
	templateName: string
	category: TaskCategory
	defaultPriority: TaskPriority
	estimatedDays: string
	description: string
	status: "Active" | "Inactive"
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TASK_CATEGORIES: TaskCategory[] = [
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
]

const TASK_PRIORITIES: TaskPriority[] = ["Low", "Medium", "High", "Critical"]

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isOverdue(task: WorkflowTask): boolean {
	if (
		!task.deadline ||
		task.status === "Done" ||
		task.status === "Cancelled" ||
		task.status === "Archived"
	)
		return false
	const due = new Date(task.deadline)
	return due < new Date()
}

function getStatusChipClass(status: TaskStatus | string) {
	switch (status) {
		case "Completed":
		case "Done":
			return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
		case "In Progress":
			return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
		case "Blocked":
			return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
		case "Open":
			return "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300"
		case "Cancelled":
			return "bg-slate-200 dark:bg-muted text-slate-500 dark:text-slate-400 line-through"
		case "Archived":
			return "bg-zinc-100 dark:bg-muted/65 text-zinc-500 dark:text-slate-400"
		default:
			return "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300"
	}
}

function getPriorityChipClass(priority: TaskPriority) {
	switch (priority) {
		case "Critical":
			return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
		case "High":
			return "bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300"
		case "Medium":
			return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
		case "Low":
			return "bg-green-100 dark:bg-green-950/40 text-green-600 dark:text-green-400"
	}
}

function matchesFilter(task: WorkflowTask, filter: TaskStatusFilter): boolean {
	if (filter === "All") return true
	if (filter === "Overdue") return isOverdue(task)
	if (filter === "Due Soon") return task.isDueSoon
	return task.status === filter
}

function getFilterCount(tasks: WorkflowTask[], filter: TaskStatusFilter): number {
	return tasks.filter(t => matchesFilter(t, filter)).length
}

function createEmptyTaskDraft(): TaskDraft {
	return {
		title: "",
		category: "Budget Review",
		assignedTo: "",
		assignedBy: "",
		priority: "Medium",
		deadline: "",
		startDate: "",
		description: "",
		relatedModule: "",
		notes: "",
	}
}

function createEmptyTemplateDraft(): TemplateDraft {
	return {
		templateCode: "",
		templateName: "",
		category: "Budget Review",
		defaultPriority: "Medium",
		estimatedDays: "",
		description: "",
		status: "Active",
	}
}

function formatBackendDate(value: string | null | undefined): string {
	if (!value) return ""
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? "" : format(date, "MM/dd/yyyy")
}

function getErrorMessage(error: unknown, fallback: string) {
	if (typeof error === "string" && error.trim()) return error
	return getApiErrorMessage(error, fallback)
}

function toWorkflowTask(task: TaskManagerTask): WorkflowTask {
	const relatedModule = [task.sourceModule, task.sourceRecordLabel ?? task.sourceRecordId]
		.filter(Boolean)
		.join(" - ")
	return {
		id: task.id,
		taskCode: task.taskCode,
		title: task.title,
		category: task.category,
		assignedTo: task.assigneeName ?? task.assigneeId ?? "",
		assignedBy: task.assignedByName ?? task.assignedById ?? "",
		priority: task.priority,
		status: task.status,
		deadline: formatBackendDate(task.dueDate),
		startDate: formatBackendDate(task.startDate),
		completedDate: formatBackendDate(task.completedAt),
		description: task.description ?? "",
		relatedModule,
		notes: task.notes ?? "",
		sourceModule: task.sourceModule ?? "",
		sourceRecordId: task.sourceRecordId ?? "",
		sourceRecordLabel: task.sourceRecordLabel ?? "",
		sourceHref: task.sourceHref ?? "",
		checklistItems: task.checklistItems,
		commentCount: task.commentCount,
		isDueSoon: task.isDueSoon,
	}
}

function toWorkflowTemplate(template: TaskManagerTemplate): WorkflowTemplate {
	return {
		id: template.id,
		templateCode: template.templateCode,
		templateName: template.templateName,
		category: template.category,
		defaultPriority: template.defaultPriority,
		estimatedDays: template.estimatedDays,
		description: template.description ?? "",
		status: template.status,
	}
}

// ─── DatePicker ───────────────────────────────────────────────────────────────

function DatePicker({
	value,
	onChange,
	placeholder = "Pick a date",
}: {
	value: string
	onChange: (value: string) => void
	placeholder?: string
}) {
	const [open, setOpen] = useState(false)
	const selected = value ? new Date(value) : undefined

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<button
						type="button"
						className="border-input bg-background hover:bg-accent hover:text-foreground-foreground inline-flex h-10 w-full cursor-pointer items-center rounded-md border px-3 text-sm font-normal"
					/>
				}
			>
				<HugeiconsIcon icon={Calendar03Icon} className="mr-2 size-4 shrink-0 opacity-50" />
				{selected ? (
					format(selected, "MM/dd/yyyy")
				) : (
					<span className="text-muted-foreground">{placeholder}</span>
				)}
			</PopoverTrigger>
			<PopoverContent className="w-auto p-0" align="start">
				<Calendar
					mode="single"
					selected={selected}
					onSelect={day => {
						onChange(day ? format(day, "MM/dd/yyyy") : "")
						setOpen(false)
					}}
					initialFocus
				/>
			</PopoverContent>
		</Popover>
	)
}

// ─── TaskForm ─────────────────────────────────────────────────────────────────

function TaskForm({
	draft,
	setDraft,
	templates,
}: {
	draft: TaskDraft
	setDraft: React.Dispatch<React.SetStateAction<TaskDraft>>
	templates: WorkflowTemplate[]
}) {
	const activeTemplates = templates.filter(t => t.status === "Active")

	function applyTemplate(templateId: string) {
		const tpl = templates.find(t => t.id === Number(templateId))
		if (!tpl) return
		setDraft(prev => ({
			...prev,
			category: tpl.category,
			priority: tpl.defaultPriority,
			description: tpl.description,
		}))
	}

	return (
		<div className="space-y-4">
			{/* Template quick-apply */}
			{activeTemplates.length > 0 && (
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Apply Workflow Template</label>
					<select
						defaultValue=""
						onChange={e => applyTemplate(e.target.value)}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						<option value="" disabled>
							— Select a template to auto-fill category, priority &amp; description —
						</option>
						{activeTemplates.map(t => (
							<option key={t.id} value={t.id}>
								{t.templateCode} · {t.templateName} ({t.estimatedDays}d)
							</option>
						))}
					</select>
				</div>
			)}

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Task Title</label>
				<Input
					value={draft.title}
					onChange={e => setDraft(prev => ({ ...prev, title: e.target.value }))}
					placeholder="e.g. April 2026 Budget Variance Review"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Category</label>
					<select
						value={draft.category}
						onChange={e =>
							setDraft(prev => ({ ...prev, category: e.target.value as TaskCategory }))
						}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TASK_CATEGORIES.map(c => (
							<option key={c}>{c}</option>
						))}
					</select>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Priority</label>
					<select
						value={draft.priority}
						onChange={e =>
							setDraft(prev => ({ ...prev, priority: e.target.value as TaskPriority }))
						}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TASK_PRIORITIES.map(p => (
							<option key={p}>{p}</option>
						))}
					</select>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Assigned To</label>
					<Input
						value={draft.assignedTo}
						onChange={e => setDraft(prev => ({ ...prev, assignedTo: e.target.value }))}
						placeholder="e.g. Maria Santos"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Assigned By</label>
					<Input
						value={draft.assignedBy}
						onChange={e => setDraft(prev => ({ ...prev, assignedBy: e.target.value }))}
						placeholder="e.g. Budget Officer"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Start Date</label>
					<DatePicker
						value={draft.startDate}
						onChange={v => setDraft(prev => ({ ...prev, startDate: v }))}
						placeholder="Select start date"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Deadline</label>
					<DatePicker
						value={draft.deadline}
						onChange={v => setDraft(prev => ({ ...prev, deadline: v }))}
						placeholder="Select deadline"
					/>
				</div>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">
					Related Module <span className="text-muted-foreground font-normal">(optional)</span>
				</label>
				<Input
					value={draft.relatedModule}
					onChange={e => setDraft(prev => ({ ...prev, relatedModule: e.target.value }))}
					placeholder="e.g. General Ledger, Tax Management, Payroll"
				/>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Description</label>
				<Textarea
					value={draft.description}
					onChange={e => setDraft(prev => ({ ...prev, description: e.target.value }))}
					rows={3}
					placeholder="Describe what this task involves and its expected output."
				/>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Notes / Remarks</label>
				<Textarea
					value={draft.notes}
					onChange={e => setDraft(prev => ({ ...prev, notes: e.target.value }))}
					rows={2}
					placeholder="Optional notes, dependencies, or escalation remarks."
				/>
			</div>
		</div>
	)
}

// ─── TaskPreview ──────────────────────────────────────────────────────────────

function TaskPreview({ draft }: { draft: TaskDraft }) {
	return (
		<div className="space-y-4 text-sm">
			<div className="bg-background rounded-md border p-4">
				<h3 className="mb-3 text-xs font-semibold tracking-widest text-sky-700 uppercase dark:text-sky-300">
					Task Preview
				</h3>
				<dl className="space-y-2">
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Title</dt>
						<dd className="max-w-[55%] text-right font-medium">{draft.title || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Category</dt>
						<dd className="font-medium">{draft.category || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Priority</dt>
						<dd>
							{draft.priority ? (
								<span
									className={`rounded px-2 py-0.5 text-xs font-semibold ${getPriorityChipClass(draft.priority)}`}
								>
									{draft.priority}
								</span>
							) : (
								"—"
							)}
						</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Assigned To</dt>
						<dd className="font-medium">{draft.assignedTo || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Assigned By</dt>
						<dd className="font-medium">{draft.assignedBy || "—"}</dd>
					</div>
					<div className="flex justify-between border-t pt-2">
						<dt className="text-muted-foreground">Start Date</dt>
						<dd className="font-medium">{draft.startDate || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Deadline</dt>
						<dd className="font-medium">{draft.deadline || "—"}</dd>
					</div>
					{draft.relatedModule && (
						<div className="flex justify-between border-t pt-2">
							<dt className="text-muted-foreground">Related Module</dt>
							<dd className="font-medium">{draft.relatedModule}</dd>
						</div>
					)}
					{draft.description && (
						<div className="border-t pt-2">
							<dt className="text-muted-foreground mb-1">Description</dt>
							<dd className="text-foreground leading-snug">{draft.description}</dd>
						</div>
					)}
					{draft.notes && (
						<div className="border-t pt-2">
							<dt className="text-muted-foreground mb-1">Notes</dt>
							<dd className="text-muted-foreground leading-snug italic">{draft.notes}</dd>
						</div>
					)}
				</dl>
			</div>
		</div>
	)
}

// ─── TemplateForm ─────────────────────────────────────────────────────────────

function TemplateForm({
	draft,
	setDraft,
}: {
	draft: TemplateDraft
	setDraft: React.Dispatch<React.SetStateAction<TemplateDraft>>
}) {
	return (
		<div className="space-y-4">
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Template Code</label>
					<Input
						value={draft.templateCode}
						onChange={e => setDraft(prev => ({ ...prev, templateCode: e.target.value }))}
						placeholder="e.g. WTPL-BUDGET-02"
					/>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Template Name</label>
					<Input
						value={draft.templateName}
						onChange={e => setDraft(prev => ({ ...prev, templateName: e.target.value }))}
						placeholder="e.g. Semi-Annual Budget Review"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Category</label>
					<select
						value={draft.category}
						onChange={e =>
							setDraft(prev => ({ ...prev, category: e.target.value as TaskCategory }))
						}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TASK_CATEGORIES.map(c => (
							<option key={c}>{c}</option>
						))}
					</select>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Default Priority</label>
					<select
						value={draft.defaultPriority}
						onChange={e =>
							setDraft(prev => ({ ...prev, defaultPriority: e.target.value as TaskPriority }))
						}
						className="bg-background h-9 w-full rounded-md border px-2 text-sm"
					>
						{TASK_PRIORITIES.map(p => (
							<option key={p}>{p}</option>
						))}
					</select>
				</div>
				<div className="space-y-1.5">
					<label className="text-sm font-medium">Estimated Days</label>
					<Input
						type="number"
						min="1"
						value={draft.estimatedDays}
						onChange={e => setDraft(prev => ({ ...prev, estimatedDays: e.target.value }))}
						placeholder="e.g. 5"
					/>
				</div>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Description</label>
				<Textarea
					value={draft.description}
					onChange={e => setDraft(prev => ({ ...prev, description: e.target.value }))}
					rows={3}
					placeholder="Describe what this workflow template covers and when to use it."
				/>
			</div>

			<div className="space-y-1.5">
				<label className="text-sm font-medium">Status</label>
				<select
					value={draft.status}
					onChange={e =>
						setDraft(prev => ({ ...prev, status: e.target.value as "Active" | "Inactive" }))
					}
					className="bg-background h-9 w-full rounded-md border px-2 text-sm"
				>
					<option value="Active">Active</option>
					<option value="Inactive">Inactive</option>
				</select>
			</div>
		</div>
	)
}

// ─── TemplatePreview ──────────────────────────────────────────────────────────

function TemplatePreview({ draft }: { draft: TemplateDraft }) {
	return (
		<div className="space-y-4 text-sm">
			<div className="bg-background rounded-md border p-4">
				<h3 className="mb-3 text-xs font-semibold tracking-widest text-violet-700 uppercase dark:text-violet-300">
					Template Preview
				</h3>
				<dl className="space-y-2">
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Code</dt>
						<dd className="font-mono text-xs font-medium">{draft.templateCode || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Name</dt>
						<dd className="max-w-[55%] text-right font-medium">{draft.templateName || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Category</dt>
						<dd className="font-medium">{draft.category || "—"}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Default Priority</dt>
						<dd>
							{draft.defaultPriority ? (
								<span
									className={`rounded px-2 py-0.5 text-xs font-semibold ${getPriorityChipClass(draft.defaultPriority)}`}
								>
									{draft.defaultPriority}
								</span>
							) : (
								"—"
							)}
						</dd>
					</div>
					<div className="flex justify-between border-t pt-2">
						<dt className="text-muted-foreground">Est. Days</dt>
						<dd className="font-medium">
							{draft.estimatedDays ? `${draft.estimatedDays} days` : "—"}
						</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-muted-foreground">Status</dt>
						<dd>
							<span
								className={`rounded px-2 py-0.5 text-xs font-semibold ${
									draft.status === "Active"
										? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
										: "dark:bg-muted/65 bg-slate-100 text-slate-500 dark:text-slate-400"
								}`}
							>
								{draft.status}
							</span>
						</dd>
					</div>
					{draft.description && (
						<div className="border-t pt-2">
							<dt className="text-muted-foreground mb-1">Description</dt>
							<dd className="text-foreground leading-snug">{draft.description}</dd>
						</div>
					)}
				</dl>
			</div>
		</div>
	)
}

// ─── Main Workbench ───────────────────────────────────────────────────────────

export default function TaskManagerPage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const role = extractAppRoleOrDefault(session?.user)
	const isEnabled = !isSessionLoading && Boolean(session?.user)
	const tasksQuery = useTaskManagerTasksQuery(undefined, isEnabled)
	const templatesQuery = useTaskManagerTemplatesQuery(undefined, isEnabled)
	const createTaskMutation = useCreateTaskManagerTaskMutation()
	const updateTaskMutation = useUpdateTaskManagerTaskMutation()
	const updateTaskStatusMutation = useUpdateTaskManagerTaskStatusMutation()
	const archiveTaskMutation = useArchiveTaskManagerTaskMutation()
	const createTemplateMutation = useCreateTaskManagerTemplateMutation()
	const updateTemplateMutation = useUpdateTaskManagerTemplateMutation()
	const deleteTemplateMutation = useDeleteTaskManagerTemplateMutation()

	const tasks = useMemo(() => (tasksQuery.data ?? []).map(toWorkflowTask), [tasksQuery.data])
	const templates = useMemo(
		() => (templatesQuery.data ?? []).map(toWorkflowTemplate),
		[templatesQuery.data]
	)

	// ── Task modal state
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [draft, setDraft] = useState<TaskDraft>(createEmptyTaskDraft)
	const [editDraft, setEditDraft] = useState<TaskDraft>(createEmptyTaskDraft)
	const [editingTaskId, setEditingTaskId] = useState<number | null>(null)
	const [formError, setFormError] = useState<string | null>(null)

	// ── Template modal state
	const [isCreateTemplateOpen, setIsCreateTemplateOpen] = useState(false)
	const [isEditTemplateOpen, setIsEditTemplateOpen] = useState(false)
	const [templateDraft, setTemplateDraft] = useState<TemplateDraft>(createEmptyTemplateDraft)
	const [editTemplateDraft, setEditTemplateDraft] =
		useState<TemplateDraft>(createEmptyTemplateDraft)
	const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null)
	const [templateFormError, setTemplateFormError] = useState<string | null>(null)

	// ── Tab & filter state
	const [activeTab, setActiveTab] = useState<ActiveTab>("tasks")
	const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>("All")
	const [currentPage, setCurrentPage] = useState(1)
	const [templatePage, setTemplatePage] = useState(1)
	const PAGE_SIZE = 10

	const isLoading = isSessionLoading || tasksQuery.isLoading || templatesQuery.isLoading
	const pageError = tasksQuery.error ?? templatesQuery.error

	// ── Seed defaults on first load (backend has no data yet)
	// ── Access check
	if (!canAccessAnyCapability(role, ["workspace.accounting" as AppCapability])) {
		return (
			<div className="flex h-full items-center justify-center p-8 text-center">
				<p className="text-muted-foreground text-sm">
					You do not have access to the Task Manager module.
				</p>
			</div>
		)
	}

	if (isLoading) return <ModuleLoadingSkeleton contentOnly={false} />

	if (pageError) {
		return (
			<PsmsModulePage
				title="Task Manager"
				description="Assign accounting work, track deadlines, and manage workflow templates."
			>
				<Alert variant="destructive">
					<AlertTitle>Failed to load Task Manager data.</AlertTitle>
					<AlertDescription>
						{getErrorMessage(pageError, "Unable to load workflow tasks and templates.")}
					</AlertDescription>
				</Alert>
				<div className="mt-4 flex gap-2">
					<Button
						variant="outline"
						onClick={() => {
							void tasksQuery.refetch()
							void templatesQuery.refetch()
						}}
					>
						Retry
					</Button>
				</div>
			</PsmsModulePage>
		)
	}

	// ── Metrics
	const totalTasks = tasks.length
	const inProgressCount = tasks.filter(t => t.status === "In Progress").length
	const overdueCount = tasks.filter(t => isOverdue(t)).length
	const completedCount = tasks.filter(t => t.status === "Done").length

	// ── Filtered tasks
	const filteredTasks = tasks.filter(t => matchesFilter(t, statusFilter))
	const paginatedTasks = filteredTasks.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

	// ── Paginated templates
	const paginatedTemplates = templates.slice(
		(templatePage - 1) * PAGE_SIZE,
		templatePage * PAGE_SIZE
	)

	// ── Task handlers
	async function handleCreate() {
		if (!draft.title.trim()) {
			setFormError("Task title is required.")
			return
		}
		try {
			await createTaskMutation.mutateAsync({
				title: draft.title.trim(),
				category: draft.category,
				assigneeName: draft.assignedTo.trim() || undefined,
				assignedByName: draft.assignedBy.trim() || undefined,
				priority: draft.priority,
				dueDate: draft.deadline || undefined,
				startDate: draft.startDate || undefined,
				description: draft.description.trim() || undefined,
				sourceModule: draft.relatedModule.trim() || undefined,
				notes: draft.notes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setDraft(createEmptyTaskDraft())
			setFormError(null)
			toast.success("Task created.")
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create task.")
		}
	}

	function openEdit(task: WorkflowTask) {
		setEditDraft({
			title: task.title,
			category: task.category,
			assignedTo: task.assignedTo,
			assignedBy: task.assignedBy,
			priority: task.priority,
			deadline: task.deadline,
			startDate: task.startDate,
			description: task.description,
			relatedModule: task.relatedModule,
			notes: task.notes,
		})
		setEditingTaskId(task.id)
		setIsEditOpen(true)
	}

	async function handleEdit() {
		if (!editDraft.title.trim()) {
			setFormError("Task title is required.")
			return
		}
		if (!editingTaskId) return
		try {
			await updateTaskMutation.mutateAsync({
				id: editingTaskId,
				title: editDraft.title.trim(),
				category: editDraft.category,
				assigneeName: editDraft.assignedTo.trim(),
				assignedByName: editDraft.assignedBy.trim(),
				priority: editDraft.priority,
				dueDate: editDraft.deadline,
				startDate: editDraft.startDate,
				description: editDraft.description.trim(),
				sourceModule: editDraft.relatedModule.trim(),
				notes: editDraft.notes.trim(),
			})
			setIsEditOpen(false)
			setEditingTaskId(null)
			setFormError(null)
			toast.success("Task updated.")
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to update task.")
		}
	}

	async function handleDelete(task: WorkflowTask) {
		try {
			await archiveTaskMutation.mutateAsync({ id: task.id })
			toast.success("Task archived.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to archive task.")
		}
	}

	async function handleAdvanceStatus(task: WorkflowTask) {
		const next: Record<string, TaskStatus> = {
			"Open": "In Progress",
			"In Progress": "Done",
			"Blocked": "In Progress",
		}
		const nextStatus = next[task.status]
		if (!nextStatus) return
		try {
			await updateTaskStatusMutation.mutateAsync({ id: task.id, status: nextStatus })
			toast.success(`Task moved to ${nextStatus}.`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to update task status.")
		}
	}

	async function handleCancelTask(task: WorkflowTask) {
		try {
			await updateTaskStatusMutation.mutateAsync({ id: task.id, status: "Cancelled" })
			toast.success("Task cancelled.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to cancel task.")
		}
	}

	async function handleBlockTask(task: WorkflowTask) {
		try {
			await updateTaskStatusMutation.mutateAsync({ id: task.id, status: "Blocked" })
			toast.success("Task marked as blocked.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to block task.")
		}
	}

	// ── Template handlers
	async function handleCreateTemplate() {
		if (!templateDraft.templateName.trim()) {
			setTemplateFormError("Template name is required.")
			return
		}
		try {
			await createTemplateMutation.mutateAsync({
				templateCode: templateDraft.templateCode.trim() || undefined,
				templateName: templateDraft.templateName.trim(),
				category: templateDraft.category,
				defaultPriority: templateDraft.defaultPriority,
				estimatedDays: parseInt(templateDraft.estimatedDays) || 1,
				description: templateDraft.description.trim() || undefined,
				status: templateDraft.status,
			})
			setIsCreateTemplateOpen(false)
			setTemplateDraft(createEmptyTemplateDraft())
			setTemplateFormError(null)
			toast.success("Workflow template created.")
		} catch (error) {
			setTemplateFormError(error instanceof Error ? error.message : "Failed to create template.")
		}
	}

	function openEditTemplate(tpl: WorkflowTemplate) {
		setEditTemplateDraft({
			templateCode: tpl.templateCode,
			templateName: tpl.templateName,
			category: tpl.category,
			defaultPriority: tpl.defaultPriority,
			estimatedDays: String(tpl.estimatedDays),
			description: tpl.description,
			status: tpl.status,
		})
		setEditingTemplateId(tpl.id)
		setIsEditTemplateOpen(true)
	}

	async function handleEditTemplate() {
		if (!editTemplateDraft.templateName.trim()) {
			setTemplateFormError("Template name is required.")
			return
		}
		if (!editingTemplateId) return
		try {
			await updateTemplateMutation.mutateAsync({
				id: editingTemplateId,
				templateCode: editTemplateDraft.templateCode.trim() || undefined,
				templateName: editTemplateDraft.templateName.trim(),
				category: editTemplateDraft.category,
				defaultPriority: editTemplateDraft.defaultPriority,
				estimatedDays: parseInt(editTemplateDraft.estimatedDays) || 1,
				description: editTemplateDraft.description.trim(),
				status: editTemplateDraft.status,
			})
			setIsEditTemplateOpen(false)
			setEditingTemplateId(null)
			setTemplateFormError(null)
			toast.success("Workflow template updated.")
		} catch (error) {
			setTemplateFormError(error instanceof Error ? error.message : "Failed to update template.")
		}
	}

	async function handleDeleteTemplate(tpl: WorkflowTemplate) {
		try {
			await deleteTemplateMutation.mutateAsync({ id: tpl.id })
			toast.success("Workflow template deactivated.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to deactivate template.")
		}
	}

	// ─── Status filter tabs ────────────────────────────────────────────────────
	const STATUS_FILTERS: TaskStatusFilter[] = [
		"All",
		"Open",
		"In Progress",
		"Blocked",
		"Done",
		"Cancelled",
		"Archived",
		"Overdue",
		"Due Soon",
	]

	return (
		<PsmsModulePage
			title="Task Manager"
			description="Assign accounting work, track deadlines, and manage workflow templates."
			headerChildren={
				<Button
					type="button"
					onClick={() => {
						setDraft(createEmptyTaskDraft())
						setFormError(null)
						setIsCreateOpen(true)
					}}
				>
					New Task
				</Button>
			}
		>
			<FinanceSummaryStrip
				items={[
					{ label: "Tasks", value: totalTasks },
					{ label: "In progress", value: inProgressCount },
					{ label: "Overdue", value: overdueCount },
					{ label: "Completed", value: completedCount },
				]}
			/>

			{/* ── Tab Switcher ── */}
			<div className="mt-4 flex gap-2 border-b pb-0">
				<button
					type="button"
					onClick={() => setActiveTab("tasks")}
					className={`px-4 py-2 text-sm font-medium transition-colors ${
						activeTab === "tasks"
							? "border-b-2 border-sky-600 text-sky-700 dark:text-sky-300"
							: "text-muted-foreground hover:text-foreground"
					}`}
				>
					<span className="flex items-center gap-1.5">
						<HugeiconsIcon icon={CheckListIcon} className="size-4" />
						Tasks
					</span>
				</button>
				<button
					type="button"
					onClick={() => setActiveTab("templates")}
					className={`px-4 py-2 text-sm font-medium transition-colors ${
						activeTab === "templates"
							? "border-b-2 border-violet-600 text-violet-700 dark:text-violet-300"
							: "text-muted-foreground hover:text-foreground"
					}`}
				>
					<span className="flex items-center gap-1.5">
						<HugeiconsIcon icon={WorkflowSquare01Icon} className="size-4" />
						Workflow Templates
					</span>
				</button>
			</div>

			{/* ── Tasks Tab ── */}
			{activeTab === "tasks" && (
				<div className="mt-4 space-y-3">
					{/* Status filter */}
					<StepperTabs
						items={STATUS_FILTERS.map(f => ({
							value: f,
							label: f,
							count: getFilterCount(tasks, f),
						}))}
						value={statusFilter}
						onValueChange={tab => {
							setStatusFilter(tab as TaskStatusFilter)
							setCurrentPage(1)
						}}
					/>

					{/* Tasks table */}
					<RecordTableViewport className="rounded-md border">
						<table className="w-full text-sm">
							<thead className="bg-muted/50 text-muted-foreground text-xs tracking-wide uppercase">
								<tr>
									<th className="px-4 py-2.5 text-left">Task Code</th>
									<th className="px-4 py-2.5 text-left">Title</th>
									<th className="px-4 py-2.5 text-left">Category</th>
									<th className="px-4 py-2.5 text-left">Assigned To</th>
									<th className="px-4 py-2.5 text-left">Priority</th>
									<th className="px-4 py-2.5 text-left">Deadline</th>
									<th className="px-4 py-2.5 text-left">Status</th>
									<th className="px-4 py-2.5 text-right">Actions</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{paginatedTasks.length === 0 ? (
									<tr>
										<td colSpan={8} className="text-muted-foreground py-10 text-center text-sm">
											No tasks found for the selected filter.
										</td>
									</tr>
								) : (
									paginatedTasks.map(task => {
										const overdue = isOverdue(task)
										return (
											<tr
												key={task.id}
												className={`hover:bg-muted/30 transition-colors ${overdue ? "bg-rose-50/40 dark:bg-rose-950/40" : ""}`}
											>
												<td className="px-4 py-3">
													<span className="font-mono text-xs">{task.taskCode}</span>
												</td>
												<td className="px-4 py-3">
													<div className="flex items-start gap-1.5">
														<span className="leading-snug font-medium">{task.title}</span>
														{overdue && (
															<span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 uppercase dark:bg-rose-950/40 dark:text-rose-300">
																Overdue
															</span>
														)}
														{task.isDueSoon && !overdue && (
															<span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 uppercase dark:bg-amber-950/40 dark:text-amber-300">
																Due Soon
															</span>
														)}
													</div>
													{task.relatedModule &&
														(task.sourceHref ? (
															<Link
																href={task.sourceHref as Route}
																className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
															>
																{task.relatedModule}
															</Link>
														) : (
															<span className="text-muted-foreground text-xs">
																{task.relatedModule}
															</span>
														))}
													{task.commentCount > 0 && (
														<div className="text-muted-foreground text-[11px]">
															{task.commentCount} comment{task.commentCount === 1 ? "" : "s"}
														</div>
													)}
												</td>
												<td className="px-4 py-3">
													<span className="text-muted-foreground text-xs">{task.category}</span>
												</td>
												<td className="px-4 py-3">
													<div className="text-xs">
														<div className="font-medium">{task.assignedTo}</div>
														{task.assignedBy && (
															<div className="text-muted-foreground">by {task.assignedBy}</div>
														)}
													</div>
												</td>
												<td className="px-4 py-3">
													<span
														className={`rounded px-2 py-0.5 text-xs font-semibold ${getPriorityChipClass(task.priority)}`}
													>
														{task.priority}
													</span>
												</td>
												<td className="px-4 py-3">
													<span
														className={`text-xs ${overdue ? "font-semibold text-rose-700 dark:text-rose-300" : "text-muted-foreground"}`}
													>
														{task.deadline || "—"}
													</span>
												</td>
												<td className="px-4 py-3">
													<span
														className={`rounded px-2 py-0.5 text-xs font-semibold ${getStatusChipClass(task.status)}`}
													>
														{task.status}
													</span>
												</td>
												<td className="px-4 py-3 text-right">
													<DataTableRowActions
														row={task}
														onEdit={() => openEdit(task)}
														onDelete={() => handleDelete(task)}
														customActions={[
															...(!["Done", "Cancelled", "Archived"].includes(task.status)
																? [
																		{
																			label: `Move to ${
																				task.status === "Open"
																					? "In Progress"
																					: task.status === "Blocked"
																						? "In Progress"
																						: "Done"
																			}`,
																			onClick: () => handleAdvanceStatus(task),
																		},
																	]
																: []),
															...(!["Done", "Cancelled", "Archived"].includes(task.status)
																? [
																		{
																			label: "Cancel Task",
																			onClick: () => handleCancelTask(task),
																		},
																	]
																: []),
															...(task.status === "Open" || task.status === "In Progress"
																? [
																		{
																			label: "Mark Blocked",
																			onClick: () => handleBlockTask(task),
																		},
																	]
																: []),
														]}
													/>
												</td>
											</tr>
										)
									})
								)}
							</tbody>
						</table>
					</RecordTableViewport>

					<ModulePagination
						page={currentPage}
						totalPages={Math.ceil(filteredTasks.length / PAGE_SIZE)}
						onPageChange={setCurrentPage}
						pageSize={PAGE_SIZE}
					/>
				</div>
			)}

			{/* ── Templates Tab ── */}
			{activeTab === "templates" && (
				<div className="mt-4 space-y-3">
					<div className="flex items-center justify-between">
						<p className="text-muted-foreground text-sm">
							Reusable workflow templates that pre-fill category, priority, and description when
							creating a new task.
						</p>
						<Button
							size="sm"
							onClick={() => {
								setTemplateDraft(createEmptyTemplateDraft())
								setTemplateFormError(null)
								setIsCreateTemplateOpen(true)
							}}
						>
							+ New Template
						</Button>
					</div>

					<RecordTableViewport className="rounded-md border">
						<table className="w-full text-sm">
							<thead className="bg-muted/50 text-muted-foreground text-xs tracking-wide uppercase">
								<tr>
									<th className="px-4 py-2.5 text-left">Code</th>
									<th className="px-4 py-2.5 text-left">Template Name</th>
									<th className="px-4 py-2.5 text-left">Category</th>
									<th className="px-4 py-2.5 text-left">Default Priority</th>
									<th className="px-4 py-2.5 text-left">Est. Days</th>
									<th className="px-4 py-2.5 text-left">Status</th>
									<th className="px-4 py-2.5 text-right">Actions</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{paginatedTemplates.length === 0 ? (
									<tr>
										<td colSpan={7} className="text-muted-foreground py-10 text-center text-sm">
											No workflow templates defined.
										</td>
									</tr>
								) : (
									paginatedTemplates.map(tpl => (
										<tr key={tpl.id} className="hover:bg-muted/30 transition-colors">
											<td className="px-4 py-3">
												<span className="font-mono text-xs">{tpl.templateCode}</span>
											</td>
											<td className="px-4 py-3">
												<div className="font-medium">{tpl.templateName}</div>
												{tpl.description && (
													<div className="text-muted-foreground mt-0.5 max-w-xs truncate text-xs">
														{tpl.description}
													</div>
												)}
											</td>
											<td className="px-4 py-3">
												<span className="text-muted-foreground text-xs">{tpl.category}</span>
											</td>
											<td className="px-4 py-3">
												<span
													className={`rounded px-2 py-0.5 text-xs font-semibold ${getPriorityChipClass(tpl.defaultPriority)}`}
												>
													{tpl.defaultPriority}
												</span>
											</td>
											<td className="px-4 py-3">
												<span className="text-muted-foreground text-xs">{tpl.estimatedDays}d</span>
											</td>
											<td className="px-4 py-3">
												<span
													className={`rounded px-2 py-0.5 text-xs font-semibold ${
														tpl.status === "Active"
															? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
															: "dark:bg-muted/65 bg-slate-100 text-slate-500 dark:text-slate-400"
													}`}
												>
													{tpl.status}
												</span>
											</td>
											<td className="px-4 py-3 text-right">
												<DataTableRowActions
													row={tpl}
													onEdit={() => openEditTemplate(tpl)}
													onDelete={() => handleDeleteTemplate(tpl)}
												/>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</RecordTableViewport>

					<ModulePagination
						page={templatePage}
						totalPages={Math.ceil(templates.length / PAGE_SIZE)}
						onPageChange={setTemplatePage}
						pageSize={PAGE_SIZE}
					/>
				</div>
			)}

			{/* ── Modals ── */}
			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="New Task"
				description="Create a new workflow task. Optionally apply a workflow template to pre-fill category, priority, and description."
				createLabel="Create Task"
				form={<TaskForm draft={draft} setDraft={setDraft} templates={templates} />}
				preview={<TaskPreview draft={draft} />}
				onCreate={handleCreate}
				error={formError}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title="Edit Task"
				description="Update task details. Status can be advanced using the row action menu."
				createLabel="Save Changes"
				form={<TaskForm draft={editDraft} setDraft={setEditDraft} templates={templates} />}
				preview={<TaskPreview draft={editDraft} />}
				onCreate={handleEdit}
				error={formError}
			/>

			<CreateRecordModal
				open={isCreateTemplateOpen}
				onOpenChange={setIsCreateTemplateOpen}
				title="New Workflow Template"
				description="Define a reusable workflow template. It will appear as a quick-apply option when creating new tasks."
				createLabel="Save Template"
				form={<TemplateForm draft={templateDraft} setDraft={setTemplateDraft} />}
				preview={<TemplatePreview draft={templateDraft} />}
				onCreate={handleCreateTemplate}
				error={templateFormError}
			/>

			<CreateRecordModal
				open={isEditTemplateOpen}
				onOpenChange={setIsEditTemplateOpen}
				title="Edit Workflow Template"
				description="Update this workflow template. Changes apply the next time it is used on a task."
				createLabel="Save Changes"
				form={<TemplateForm draft={editTemplateDraft} setDraft={setEditTemplateDraft} />}
				preview={<TemplatePreview draft={editTemplateDraft} />}
				onCreate={handleEditTemplate}
				error={templateFormError}
			/>
		</PsmsModulePage>
	)
}
