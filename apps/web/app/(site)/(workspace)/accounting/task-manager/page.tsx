"use client"

import { useEffect, useRef, useState } from "react"
import {
	Calendar03Icon,
	CheckListIcon,
	Task01Icon,
	TaskAdd01Icon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
	WorkflowSquare01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import { Input } from "@/core/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

// ─── Types ────────────────────────────────────────────────────────────────────

export type TaskPriority = "Low" | "Medium" | "High" | "Critical"

export type TaskStatus = "Pending" | "In Progress" | "For Review" | "Completed" | "Cancelled"

export type TaskCategory =
	| "Budget Review"
	| "Financial Report"
	| "Approval"
	| "Audit"
	| "Reconciliation"
	| "Compliance"
	| "Other"

export type WorkflowTask = {
	id: string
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
}

export type WorkflowTemplate = {
	id: string
	templateCode: string
	templateName: string
	category: TaskCategory
	defaultPriority: TaskPriority
	estimatedDays: number
	description: string
	status: "Active" | "Inactive"
}

type TaskStatusFilter = "All" | TaskStatus | "Overdue"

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
	"Budget Review",
	"Financial Report",
	"Approval",
	"Audit",
	"Reconciliation",
	"Compliance",
	"Other",
]

const TASK_PRIORITIES: TaskPriority[] = ["Low", "Medium", "High", "Critical"]

// ─── Default Data ─────────────────────────────────────────────────────────────

export const DEFAULT_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
	{
		id: "wtpl-001",
		templateCode: "WTPL-BUDGET-01",
		templateName: "Monthly Budget Review",
		category: "Budget Review",
		defaultPriority: "High",
		estimatedDays: 5,
		description:
			"Standard template for monthly budget review cycle. Includes variance analysis and department sign-off.",
		status: "Active",
	},
	{
		id: "wtpl-002",
		templateCode: "WTPL-AUDIT-01",
		templateName: "Quarterly Internal Audit",
		category: "Audit",
		defaultPriority: "Critical",
		estimatedDays: 10,
		description:
			"Template for quarterly internal audit tasks. Covers ledger checks, compliance review, and audit report preparation.",
		status: "Active",
	},
	{
		id: "wtpl-003",
		templateCode: "WTPL-REPORT-01",
		templateName: "Financial Statement Preparation",
		category: "Financial Report",
		defaultPriority: "High",
		estimatedDays: 7,
		description:
			"End-of-period financial statement preparation workflow — trial balance, adjustments, and final statements.",
		status: "Active",
	},
	{
		id: "wtpl-004",
		templateCode: "WTPL-RECON-01",
		templateName: "Bank Reconciliation",
		category: "Reconciliation",
		defaultPriority: "Medium",
		estimatedDays: 3,
		description:
			"Monthly bank reconciliation task template. Covers GL-to-bank matching and exception clearance.",
		status: "Active",
	},
	{
		id: "wtpl-005",
		templateCode: "WTPL-COMPLY-01",
		templateName: "Regulatory Compliance Check",
		category: "Compliance",
		defaultPriority: "High",
		estimatedDays: 4,
		description: "Periodic compliance checklist for BIR, COA, and other regulatory submissions.",
		status: "Active",
	},
]

export const DEFAULT_WORKFLOW_TASKS: WorkflowTask[] = [
	{
		id: "task-001",
		taskCode: "TASK-2026-0001",
		title: "April 2026 Budget Variance Review",
		category: "Budget Review",
		assignedTo: "Maria Santos",
		assignedBy: "Budget Officer",
		priority: "High",
		status: "In Progress",
		deadline: "04/20/2026",
		startDate: "04/15/2026",
		completedDate: "",
		description:
			"Review April 2026 budget vs actual expenditures. Identify variances exceeding 10% and prepare exception report.",
		relatedModule: "General Ledger · GL-2026-0001 to GL-2026-0006",
		notes:
			"Verify GL-2026-0001 (Initial Investment), GL-2026-0005 (Service Rendered), and GL-2026-0006 (Cash from Client) for revenue performance. Coordinate with department heads for variance explanations.",
	},
	{
		id: "task-002",
		taskCode: "TASK-2026-0002",
		title: "Q1 2026 Internal Audit — GL Accounts",
		category: "Audit",
		assignedTo: "Jose Reyes",
		assignedBy: "Internal Auditor",
		priority: "Critical",
		status: "For Review",
		deadline: "04/25/2026",
		startDate: "04/10/2026",
		completedDate: "",
		description:
			"Conduct Q1 internal audit of general ledger accounts. Verify postings, check for anomalies, and prepare audit findings report.",
		relatedModule: "General Journal · JE-2026-0001 to JE-2026-0005",
		notes:
			"Audit trail: JE-2026-0001 (Initial Investment), JE-2026-0002 (Furniture), JE-2026-0003 (Rent), JE-2026-0004 (Revenue AR), JE-2026-0005 (Cash Collection). Focus on GL-1000 to GL-2999 account range.",
	},
	{
		id: "task-003",
		taskCode: "TASK-2026-0003",
		title: "March 2026 Bank Reconciliation",
		category: "Reconciliation",
		assignedTo: "Ana Lim",
		assignedBy: "Accounting Officer",
		priority: "Medium",
		status: "Completed",
		deadline: "04/10/2026",
		startDate: "04/03/2026",
		completedDate: "04/09/2026",
		description:
			"Reconcile March 2026 bank statements against GL cash accounts. Clear all outstanding checks and deposits in transit.",
		relatedModule: "General Ledger · GL-2026-0001, GL-2026-0006",
		notes:
			"Reconciled GL-2026-0001 (Cash opening, account 1000) and GL-2026-0006 (Cash Received from Client). 3 uncleared checks from February — already escalated to Treasury.",
	},
	{
		id: "task-004",
		taskCode: "TASK-2026-0004",
		title: "BIR Q1 2026 Compliance Filing",
		category: "Compliance",
		assignedTo: "Carlos Dela Cruz",
		assignedBy: "Tax Management Officer",
		priority: "Critical",
		status: "Pending",
		deadline: "04/30/2026",
		startDate: "",
		completedDate: "",
		description:
			"Prepare and file BIR Q1 2026 tax returns including ITR, VAT returns, and EWT remittance certificates.",
		relatedModule: "Tax Management · TAX-2026-0001 to TAX-2026-0005",
		notes:
			"Ensure TAX-2026-0001 (EWT Apex, JE-2026-0002), TAX-2026-0004 (VAT TechCore, GL-2026-0004) are validated before filing. TAX-2026-0005 has an error flag — correct before submission.",
	},
	{
		id: "task-005",
		taskCode: "TASK-2026-0005",
		title: "Annual Financial Statement — FY 2025",
		category: "Financial Report",
		assignedTo: "Maria Santos",
		assignedBy: "Chief Accountant",
		priority: "Critical",
		status: "Cancelled",
		deadline: "03/31/2026",
		startDate: "03/01/2026",
		completedDate: "",
		description: "Prepare FY 2025 audited financial statements for submission to COA.",
		relatedModule: "General Ledger · GL-2026-0001 to GL-2026-0006",
		notes: "Cancelled — deferred pending external auditor schedule confirmation.",
	},
	{
		id: "task-006",
		taskCode: "TASK-2026-0006",
		title: "Accounts Payable Aging Review — March 2026",
		category: "Reconciliation",
		assignedTo: "Ana Lim",
		assignedBy: "Accounting Officer",
		priority: "High",
		status: "Completed",
		deadline: "04/05/2026",
		startDate: "04/01/2026",
		completedDate: "04/04/2026",
		description:
			"Review AP aging schedule for March 2026. Identify invoices overdue beyond 30/60/90 days and escalate to Treasury for payment priority.",
		relatedModule: "General Ledger · GL-2026-0004",
		notes:
			"GL-2026-0004 (Payment to Supplier — account 2000). 12 invoices flagged as overdue beyond 60 days. Escalation memo sent to Treasury on 04/04.",
	},
	{
		id: "task-007",
		taskCode: "TASK-2026-0007",
		title: "COA Account Code Master Cleanup",
		category: "Compliance",
		assignedTo: "Jose Reyes",
		assignedBy: "Chief Accountant",
		priority: "Low",
		status: "Pending",
		deadline: "04/28/2026",
		startDate: "",
		completedDate: "",
		description:
			"Review Chart of Accounts for duplicate or inactive account codes. Deactivate obsolete accounts and update descriptions for consistency with COA 2025 guidelines.",
		relatedModule: "Chart of Accounts · Accounts 1000–5020",
		notes:
			"Review accounts: 1000 (Cash), 1010 (AR), 1500 (PPE), 2000 (AP), 3000 (Govt Equity), 4000–4020 (Revenue), 5000–5020 (Expenses). Coordinate with GL team before deactivating any account with a balance.",
	},
	{
		id: "task-008",
		taskCode: "TASK-2026-0008",
		title: "Q1 2026 Financial Performance Report",
		category: "Financial Report",
		assignedTo: "Maria Santos",
		assignedBy: "Budget Officer",
		priority: "High",
		status: "In Progress",
		deadline: "04/22/2026",
		startDate: "04/14/2026",
		completedDate: "",
		description:
			"Compile Q1 2026 financial performance report covering revenue vs budget, expenditure analysis, and fund utilization rate by department.",
		relatedModule: "General Ledger · GL-2026-0003, GL-2026-0005",
		notes:
			"GL-2026-0003 (Rent/Operations PHP 1,000), GL-2026-0005 (Service Revenue PHP 2,000). Draft submitted to Budget Officer on 04/16 for review. Awaiting comments.",
	},
	{
		id: "task-009",
		taskCode: "TASK-2026-0009",
		title: "EWT Certificate Preparation — March 2026",
		category: "Compliance",
		assignedTo: "Carlos Dela Cruz",
		assignedBy: "Tax Management Officer",
		priority: "High",
		status: "Completed",
		deadline: "04/10/2026",
		startDate: "04/07/2026",
		completedDate: "04/10/2026",
		description:
			"Prepare and distribute BIR Form 2307 (Certificate of Creditable Tax Withheld) for all Expanded Withholding Tax deductions made in March 2026.",
		relatedModule: "Tax Management · TAX-2026-0001, TAX-2026-0002",
		notes:
			"TAX-2026-0001 (EWT 2% — Apex Office Solutions via JE-2026-0002), TAX-2026-0002 (EWT 15% — Reyes & Associates via JE-2026-0004). 18 certificates prepared and distributed to suppliers and service providers.",
	},
	{
		id: "task-010",
		taskCode: "TASK-2026-0010",
		title: "Internal Approval — Capital Expenditure Request #CE-2026-004",
		category: "Approval",
		assignedTo: "Rosa Mendoza",
		assignedBy: "Finance Director",
		priority: "Medium",
		status: "For Review",
		deadline: "04/18/2026",
		startDate: "04/16/2026",
		completedDate: "",
		description:
			"Review and approve capital expenditure request CE-2026-004 for purchase of server equipment worth PHP 1,850,000. Validate budget availability and DBM compliance.",
		relatedModule: "Chart of Accounts · Account 1500 (PPE)",
		notes:
			"Maps to COA account 1500 (Property, Plant & Equipment — normal balance Debit). Budget ceiling for ICT equipment verified. Awaiting technical evaluation from MIS.",
	},
	{
		id: "task-011",
		taskCode: "TASK-2026-0011",
		title: "Payroll Journal Entry — April 15 Run",
		category: "Reconciliation",
		assignedTo: "Ana Lim",
		assignedBy: "Accounting Officer",
		priority: "High",
		status: "Completed",
		deadline: "04/16/2026",
		startDate: "04/15/2026",
		completedDate: "04/15/2026",
		description:
			"Post April 15 payroll run to the General Journal. Record gross pay, tax withholding, GSIS, PhilHealth, and Pag-IBIG deductions. Ensure GL balances.",
		relatedModule: "General Journal · JE-2026-0003 / Tax Management · TAX-2026-0003",
		notes:
			"JE-2026-0003 (Maintenance & Operations payment) is the closest GJ entry. TAX-2026-0003 covers WH tax on Employee Services Fund payroll. Net payroll disbursement: PHP 6,240,500.00.",
	},
	{
		id: "task-012",
		taskCode: "TASK-2026-0012",
		title: "COA Compliance Checklist — Q1 2026",
		category: "Audit",
		assignedTo: "Jose Reyes",
		assignedBy: "Internal Auditor",
		priority: "Critical",
		status: "Pending",
		deadline: "04/29/2026",
		startDate: "",
		completedDate: "",
		description:
			"Complete COA compliance checklist for Q1 2026 covering procurement, disbursements, collections, and financial reports. Prepare response to COA audit observations.",
		relatedModule: "General Ledger · GL-2026-0001 to GL-2026-0006",
		notes:
			"All 6 GL entries (GL-2026-0001 to 0006) must be auditable. COA audit team visit scheduled April 28–30. All documents must be ready by April 27.",
	},
	{
		id: "task-013",
		taskCode: "TASK-2026-0013",
		title: "Budget Re-alignment — IT Infrastructure",
		category: "Budget Review",
		assignedTo: "Rosa Mendoza",
		assignedBy: "Finance Director",
		priority: "Medium",
		status: "In Progress",
		deadline: "04/24/2026",
		startDate: "04/17/2026",
		completedDate: "",
		description:
			"Process budget re-alignment request from MIS department — transfer PHP 500,000 from training allocation to ICT infrastructure line item. Prepare SAAODB and supporting documents.",
		relatedModule: "Chart of Accounts · Accounts 5010, 1500",
		notes:
			"Re-alignment from account 5010 (Maintenance & Operations) to 1500 (PPE/ICT). MIS submitted justification memo on 04/16. DBM approval may be required if re-alignment exceeds 20% of line item.",
	},
	{
		id: "task-014",
		taskCode: "TASK-2026-0014",
		title: "February 2026 Bank Reconciliation (BDO)",
		category: "Reconciliation",
		assignedTo: "Ana Lim",
		assignedBy: "Accounting Officer",
		priority: "Medium",
		status: "Completed",
		deadline: "03/15/2026",
		startDate: "03/10/2026",
		completedDate: "03/14/2026",
		description:
			"Reconcile February 2026 BDO bank statement against GL Account 1-01-01-010 (Cash in Bank). Identify outstanding checks and unrecorded credits.",
		relatedModule: "General Ledger · GL-2026-0001, GL-2026-0006",
		notes:
			"Reconciled against GL-2026-0001 (Cash $10,000 debit) and GL-2026-0006 (Cash Received from Client $2,000). PHP 2,140.50 timing difference — deposit in transit cleared by 03/13.",
	},
	{
		id: "task-015",
		taskCode: "TASK-2026-0015",
		title: "VAT Return Filing — March 2026 (BIR Form 2550M)",
		category: "Compliance",
		assignedTo: "Carlos Dela Cruz",
		assignedBy: "Tax Management Officer",
		priority: "Critical",
		status: "Completed",
		deadline: "04/20/2026",
		startDate: "04/14/2026",
		completedDate: "04/17/2026",
		description:
			"Prepare and e-file BIR Form 2550M (Monthly VAT Return) for March 2026. Compute input vs output VAT and remit VAT due via eFPS.",
		relatedModule: "Tax Management · TAX-2026-0004",
		notes:
			"TAX-2026-0004 (VAT 12% — TechCore Systems, GL-2026-0004, PHP 24,000.00). VAT due remitted on 04/17 via eFPS. Confirmation: EFPS-2026-04-0091782.",
	},
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isOverdue(task: WorkflowTask): boolean {
	if (!task.deadline || task.status === "Completed" || task.status === "Cancelled") return false
	const due = new Date(task.deadline)
	return due < new Date()
}

function createTaskCode(tasks: WorkflowTask[]): string {
	const highest = tasks.reduce((max, t) => {
		const match = t.taskCode.match(/TASK-\d{4}-(\d+)/)
		const n = match && match[1] ? parseInt(match[1], 10) : 0
		return Math.max(max, n)
	}, 0)
	return `TASK-2026-${String(highest + 1).padStart(4, "0")}`
}

function createTplCode(templates: WorkflowTemplate[]): string {
	const highest = templates.reduce((max, t) => {
		const match = t.templateCode.match(/WTPL-\w+-(\d+)/)
		const n = match && match[1] ? parseInt(match[1], 10) : 0
		return Math.max(max, n)
	}, 0)
	return `WTPL-NEW-${String(highest + 1).padStart(2, "0")}`
}

function getStatusChipClass(status: TaskStatus | string) {
	switch (status) {
		case "Completed":
			return "bg-emerald-100 text-emerald-700"
		case "In Progress":
			return "bg-sky-100 text-sky-700"
		case "For Review":
			return "bg-amber-100 text-amber-700"
		case "Pending":
			return "bg-slate-100 text-slate-600"
		case "Cancelled":
			return "bg-slate-200 text-slate-500 line-through"
		default:
			return "bg-slate-100 text-slate-600"
	}
}

function getPriorityChipClass(priority: TaskPriority) {
	switch (priority) {
		case "Critical":
			return "bg-rose-100 text-rose-700"
		case "High":
			return "bg-orange-100 text-orange-700"
		case "Medium":
			return "bg-amber-100 text-amber-700"
		case "Low":
			return "bg-green-100 text-green-600"
	}
}

function matchesFilter(task: WorkflowTask, filter: TaskStatusFilter): boolean {
	if (filter === "All") return true
	if (filter === "Overdue") return isOverdue(task)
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
						className="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-10 w-full cursor-pointer items-center rounded-md border px-3 text-sm font-normal"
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
		const tpl = templates.find(t => t.id === templateId)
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
			<div className="rounded-md border bg-white p-4">
				<h3 className="mb-3 text-xs font-semibold tracking-widest text-sky-700 uppercase">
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
			<div className="rounded-md border bg-white p-4">
				<h3 className="mb-3 text-xs font-semibold tracking-widest text-violet-700 uppercase">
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
										? "bg-emerald-100 text-emerald-700"
										: "bg-slate-100 text-slate-500"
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
	const { data: session } = authClient.useSession()
	const role = extractAppRoleOrDefault(session?.user)

	const {
		value: tasks,
		setValue: setTasks,
		isHydrating: tasksLoading,
	} = useGamCollectionState<WorkflowTask[]>({
		moduleKey: "accounting-task-manager",
		collectionKey: "tasks",
		initialValue: DEFAULT_WORKFLOW_TASKS,
	})

	const {
		value: templates,
		setValue: setTemplates,
		isHydrating: templatesLoading,
	} = useGamCollectionState<WorkflowTemplate[]>({
		moduleKey: "accounting-task-manager",
		collectionKey: "templates",
		initialValue: DEFAULT_WORKFLOW_TEMPLATES,
	})

	// ── Task modal state
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [draft, setDraft] = useState<TaskDraft>(createEmptyTaskDraft)
	const [editDraft, setEditDraft] = useState<TaskDraft>(createEmptyTaskDraft)
	const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
	const [formError, setFormError] = useState<string | null>(null)

	// ── Template modal state
	const [isCreateTemplateOpen, setIsCreateTemplateOpen] = useState(false)
	const [isEditTemplateOpen, setIsEditTemplateOpen] = useState(false)
	const [templateDraft, setTemplateDraft] = useState<TemplateDraft>(createEmptyTemplateDraft)
	const [editTemplateDraft, setEditTemplateDraft] =
		useState<TemplateDraft>(createEmptyTemplateDraft)
	const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null)
	const [templateFormError, setTemplateFormError] = useState<string | null>(null)

	// ── Tab & filter state
	const [activeTab, setActiveTab] = useState<ActiveTab>("tasks")
	const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>("All")
	const [currentPage, setCurrentPage] = useState(1)
	const [templatePage, setTemplatePage] = useState(1)
	const PAGE_SIZE = 10

	const isLoading = tasksLoading || templatesLoading

	const hasSeededTasks = useRef(false)
	const hasSeededTemplates = useRef(false)

	// ── Seed defaults on first load (backend has no data yet)
	useEffect(() => {
		if (hasSeededTasks.current || tasksLoading || tasks.length > 0) return
		hasSeededTasks.current = true
		setTasks(DEFAULT_WORKFLOW_TASKS)
	}, [tasksLoading, tasks.length, setTasks])

	useEffect(() => {
		if (hasSeededTemplates.current || templatesLoading || templates.length > 0) return
		hasSeededTemplates.current = true
		setTemplates(DEFAULT_WORKFLOW_TEMPLATES)
	}, [templatesLoading, templates.length, setTemplates])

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

	if (isLoading) return <ModuleLoadingSkeleton />

	// ── Metrics
	const totalTasks = tasks.length
	const inProgressCount = tasks.filter(t => t.status === "In Progress").length
	const overdueCount = tasks.filter(t => isOverdue(t)).length
	const completedCount = tasks.filter(t => t.status === "Completed").length

	// ── Filtered tasks
	const filteredTasks = tasks.filter(t => matchesFilter(t, statusFilter))
	const paginatedTasks = filteredTasks.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

	// ── Paginated templates
	const paginatedTemplates = templates.slice(
		(templatePage - 1) * PAGE_SIZE,
		templatePage * PAGE_SIZE
	)

	// ── Task handlers
	function handleCreate() {
		if (!draft.title.trim()) {
			setFormError("Task title is required.")
			return
		}
		if (!draft.assignedTo.trim()) {
			setFormError("Assigned To is required.")
			return
		}
		const newTask: WorkflowTask = {
			id: `task-${Date.now()}`,
			taskCode: createTaskCode(tasks),
			title: draft.title.trim(),
			category: draft.category,
			assignedTo: draft.assignedTo.trim(),
			assignedBy: draft.assignedBy.trim(),
			priority: draft.priority,
			status: "Pending",
			deadline: draft.deadline,
			startDate: draft.startDate,
			completedDate: "",
			description: draft.description.trim(),
			relatedModule: draft.relatedModule.trim(),
			notes: draft.notes.trim(),
		}
		setTasks([...tasks, newTask])
		setIsCreateOpen(false)
		setDraft(createEmptyTaskDraft())
		setFormError(null)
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

	function handleEdit() {
		if (!editDraft.title.trim()) {
			setFormError("Task title is required.")
			return
		}
		setTasks(
			tasks.map(t =>
				t.id === editingTaskId
					? {
							...t,
							title: editDraft.title.trim(),
							category: editDraft.category,
							assignedTo: editDraft.assignedTo.trim(),
							assignedBy: editDraft.assignedBy.trim(),
							priority: editDraft.priority,
							deadline: editDraft.deadline,
							startDate: editDraft.startDate,
							description: editDraft.description.trim(),
							relatedModule: editDraft.relatedModule.trim(),
							notes: editDraft.notes.trim(),
						}
					: t
			)
		)
		setIsEditOpen(false)
		setEditingTaskId(null)
		setFormError(null)
	}

	function handleDelete(task: WorkflowTask) {
		setTasks(tasks.filter(t => t.id !== task.id))
	}

	function handleAdvanceStatus(task: WorkflowTask) {
		const next: Record<string, TaskStatus> = {
			"Pending": "In Progress",
			"In Progress": "For Review",
			"For Review": "Completed",
		}
		const nextStatus = next[task.status]
		if (!nextStatus) return
		setTasks(
			tasks.map(t =>
				t.id === task.id
					? {
							...t,
							status: nextStatus,
							completedDate:
								nextStatus === "Completed" ? format(new Date(), "MM/dd/yyyy") : t.completedDate,
						}
					: t
			)
		)
	}

	function handleCancelTask(task: WorkflowTask) {
		setTasks(tasks.map(t => (t.id === task.id ? { ...t, status: "Cancelled" } : t)))
	}

	// ── Template handlers
	function handleCreateTemplate() {
		if (!templateDraft.templateName.trim()) {
			setTemplateFormError("Template name is required.")
			return
		}
		const newTemplate: WorkflowTemplate = {
			id: `wtpl-${Date.now()}`,
			templateCode: templateDraft.templateCode.trim() || createTplCode(templates),
			templateName: templateDraft.templateName.trim(),
			category: templateDraft.category,
			defaultPriority: templateDraft.defaultPriority,
			estimatedDays: parseInt(templateDraft.estimatedDays) || 1,
			description: templateDraft.description.trim(),
			status: templateDraft.status,
		}
		setTemplates([...templates, newTemplate])
		setIsCreateTemplateOpen(false)
		setTemplateDraft(createEmptyTemplateDraft())
		setTemplateFormError(null)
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

	function handleEditTemplate() {
		if (!editTemplateDraft.templateName.trim()) {
			setTemplateFormError("Template name is required.")
			return
		}
		setTemplates(
			templates.map(t =>
				t.id === editingTemplateId
					? {
							...t,
							templateCode: editTemplateDraft.templateCode.trim() || t.templateCode,
							templateName: editTemplateDraft.templateName.trim(),
							category: editTemplateDraft.category,
							defaultPriority: editTemplateDraft.defaultPriority,
							estimatedDays: parseInt(editTemplateDraft.estimatedDays) || t.estimatedDays,
							description: editTemplateDraft.description.trim(),
							status: editTemplateDraft.status,
						}
					: t
			)
		)
		setIsEditTemplateOpen(false)
		setEditingTemplateId(null)
		setTemplateFormError(null)
	}

	function handleDeleteTemplate(tpl: WorkflowTemplate) {
		setTemplates(templates.filter(t => t.id !== tpl.id))
	}

	// ─── Status filter tabs ────────────────────────────────────────────────────
	const STATUS_FILTERS: TaskStatusFilter[] = [
		"All",
		"Pending",
		"In Progress",
		"For Review",
		"Completed",
		"Cancelled",
		"Overdue",
	]

	return (
		<PsmsModulePage
			title="Task Manager"
			description="Workflow and task management for financial operations. Assign tasks, set deadlines, and track completion across all accounting processes."
			headerChildren={
				<ModuleHeaderActions
					createLabel="New Task"
					onCreate={() => {
						setDraft(createEmptyTaskDraft())
						setFormError(null)
						setIsCreateOpen(true)
					}}
					storyTitle="Task Manager User Stories"
					story="As a finance manager, I want to create and assign tasks to team members so that financial operations are tracked and completed on schedule."
					regulatoryBasis="Financial TOR — Task management ensures accountability in financial workflows."
					schemaReference="gam_page_collections (accounting-task-manager / tasks)"
					schemaColumns={[
						"id",
						"taskCode",
						"title",
						"category",
						"assignedTo",
						"priority",
						"deadline",
						"status",
					]}
					acceptanceChecks={[
						"Tasks can be created, edited, and deleted.",
						"Status can be advanced through workflow states.",
						"Tasks can be marked as completed or cancelled.",
						"Template-based task creation is supported.",
					]}
				/>
			}
		>
			{/* ── Metrics ── */}
			<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
				<ModuleMetricCard
					label="Total Tasks"
					value={totalTasks}
					icon={<HugeiconsIcon icon={Task01Icon} className="size-5 text-sky-600" />}
				/>
				<ModuleMetricCard
					label="In Progress"
					value={inProgressCount}
					icon={<HugeiconsIcon icon={TaskAdd01Icon} className="size-5 text-amber-600" />}
				/>
				<ModuleMetricCard
					label="Overdue"
					value={overdueCount}
					icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5 text-rose-600" />}
				/>
				<ModuleMetricCard
					label="Completed"
					value={completedCount}
					icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5 text-emerald-600" />}
				/>
			</div>

			{/* ── Tab Switcher ── */}
			<div className="mt-4 flex gap-2 border-b pb-0">
				<button
					type="button"
					onClick={() => setActiveTab("tasks")}
					className={`px-4 py-2 text-sm font-medium transition-colors ${
						activeTab === "tasks"
							? "border-b-2 border-sky-600 text-sky-700"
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
							? "border-b-2 border-violet-600 text-violet-700"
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
					<div className="overflow-x-auto rounded-md border">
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
												className={`hover:bg-muted/30 transition-colors ${overdue ? "bg-rose-50/40" : ""}`}
											>
												<td className="px-4 py-3">
													<span className="font-mono text-xs">{task.taskCode}</span>
												</td>
												<td className="px-4 py-3">
													<div className="flex items-start gap-1.5">
														<span className="leading-snug font-medium">{task.title}</span>
														{overdue && (
															<span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 uppercase">
																Overdue
															</span>
														)}
													</div>
													{task.relatedModule && (
														<span className="text-muted-foreground text-xs">
															{task.relatedModule}
														</span>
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
														className={`text-xs ${overdue ? "font-semibold text-rose-700" : "text-muted-foreground"}`}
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
															...(task.status !== "Completed" && task.status !== "Cancelled"
																? [
																		{
																			label: `Move to ${
																				task.status === "Pending"
																					? "In Progress"
																					: task.status === "In Progress"
																						? "For Review"
																						: "Completed"
																			}`,
																			onClick: () => handleAdvanceStatus(task),
																		},
																	]
																: []),
															...(task.status !== "Completed" && task.status !== "Cancelled"
																? [
																		{
																			label: "Cancel Task",
																			onClick: () => handleCancelTask(task),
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
					</div>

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

					<div className="overflow-x-auto rounded-md border">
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
															? "bg-emerald-100 text-emerald-700"
															: "bg-slate-100 text-slate-500"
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
					</div>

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
