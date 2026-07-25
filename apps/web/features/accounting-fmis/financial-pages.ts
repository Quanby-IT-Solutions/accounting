import type { AppCapability } from "@repo/contracts"

import type {
	AccountingColumnFormat,
	AccountingFieldType,
	AccountingModuleDefinition,
	AccountingModuleField,
	AccountingModuleMetric,
	AccountingModulePreviewSection,
	AccountingModuleRecord,
} from "./accounting-modules"

function field(
	key: string,
	label: string,
	options: {
		type?: AccountingFieldType
		required?: boolean
		placeholder?: string
		defaultValue?: string
		options?: readonly string[]
	} = {}
): AccountingModuleField {
	return { key, label, type: "text", ...options }
}

function column(key: string, label: string, format: AccountingColumnFormat = "text") {
	return { key, label, format }
}

function row(
	referenceNo: string,
	status: string,
	data: Omit<AccountingModuleRecord, "id" | "referenceNo" | "status">
): AccountingModuleRecord {
	return {
		id: `${referenceNo}-${status}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
		referenceNo,
		status,
		...data,
	}
}

function tabs(statuses: readonly string[]) {
	return statuses.map(status => ({ value: status, label: status, matches: [status] }))
}

function section(title: string, fields: readonly string[]): AccountingModulePreviewSection {
	return { title, fields }
}

function metrics(
	statusA: string,
	statusB: string,
	sumField: string,
	sumLabel: string
): AccountingModuleMetric[] {
	return [
		{ label: "Records", kind: "count", format: "number" },
		{ label: statusA, kind: "status", statuses: [statusA], format: "number" },
		{ label: statusB, kind: "status", statuses: [statusB], format: "number" },
		{ label: sumLabel, kind: "sum", field: sumField, format: "number" },
	]
}

const timeSheetStatuses = ["Draft", "Submitted", "Approved", "Rejected"] as const
const scheduleStatuses = ["Draft", "Scheduled", "Completed", "Filed"] as const
const payrollStatuses = ["Draft", "For Review", "Approved", "Posted"] as const

export const TIME_SHEETS_PAGE: AccountingModuleDefinition = {
	slug: "time-sheets",
	title: "Time Sheets",
	shortTitle: "Time Sheets",
	prefix: "TS",
	category: "Audit and Compliance",
	description: "Capture employee hours, overtime, and approval status for payroll preparation.",
	coverage: "new",
	capabilities: ["Time tracking", "Overtime review", "Payroll preparation"],
	accessCapability: "module.accounting.workflow-task-management" as AppCapability,
	linkedPages: [],
	columns: [
		column("referenceNo", "Time Sheet No."),
		column("employee", "Employee"),
		column("period", "Period"),
		column("regularHours", "Regular Hours", "number"),
		column("overtimeHours", "Overtime Hours", "number"),
		column("status", "Status"),
	],
	formFields: [
		field("employee", "Employee", { required: true, placeholder: "Employee name" }),
		field("period", "Pay Period", { required: true, placeholder: "2026-07-01 to 2026-07-15" }),
		field("regularHours", "Regular Hours", { type: "number", defaultValue: "0" }),
		field("overtimeHours", "Overtime Hours", { type: "number", defaultValue: "0" }),
		field("notes", "Notes", { type: "textarea" }),
	],
	statusTabs: tabs(timeSheetStatuses),
	statusOptions: timeSheetStatuses,
	metrics: metrics("Submitted", "Approved", "regularHours", "Regular Hours"),
	previewSections: [
		section("Time Sheet Details", ["employee", "period", "regularHours", "overtimeHours"]),
		section("Review", ["status", "notes"]),
	],
	defaultRows: [
		row("TS-2026-0001", "Submitted", {
			employee: "Maria Santos",
			period: "Jul 01–15, 2026",
			regularHours: "80",
			overtimeHours: "6",
			notes: "Submitted for supervisor review.",
		}),
		row("TS-2026-0002", "Approved", {
			employee: "Jose Reyes",
			period: "Jul 01–15, 2026",
			regularHours: "80",
			overtimeHours: "2",
			notes: "Approved by department head.",
		}),
	],
}

export const SCHEDULES_PAGE: AccountingModuleDefinition = {
	slug: "schedules",
	title: "Schedules",
	shortTitle: "Schedules",
	prefix: "SCH",
	category: "Reports",
	description: "Maintain recurring financial, compliance, and supporting schedules for reporting.",
	coverage: "new",
	capabilities: ["Supporting schedules", "Report preparation", "Due-date tracking"],
	accessCapability: "accounting.financial_statements" as AppCapability,
	linkedPages: [],
	columns: [
		column("referenceNo", "Schedule No."),
		column("scheduleType", "Schedule Type"),
		column("period", "Period"),
		column("dueDate", "Due Date"),
		column("owner", "Owner"),
		column("status", "Status"),
	],
	formFields: [
		field("scheduleType", "Schedule Type", {
			required: true,
			placeholder: "Accounts Receivable Aging",
		}),
		field("period", "Reporting Period", { required: true, placeholder: "July 2026" }),
		field("dueDate", "Due Date", { type: "date" }),
		field("owner", "Owner", { required: true, placeholder: "Accounting team" }),
		field("notes", "Notes", { type: "textarea" }),
	],
	statusTabs: tabs(scheduleStatuses),
	statusOptions: scheduleStatuses,
	metrics: metrics("Scheduled", "Completed", "scheduleCount", "Schedules"),
	previewSections: [
		section("Schedule Details", ["scheduleType", "period", "dueDate", "owner"]),
		section("Review", ["status", "notes"]),
	],
	defaultRows: [
		row("SCH-2026-0001", "Scheduled", {
			scheduleType: "Accounts Receivable Aging",
			period: "June 2026",
			dueDate: "2026-07-31",
			owner: "Accounting Team",
			scheduleCount: "1",
			notes: "Attach the aging detail to the month-end close pack.",
		}),
		row("SCH-2026-0002", "Completed", {
			scheduleType: "Fixed Asset Rollforward",
			period: "Q2 2026",
			dueDate: "2026-07-15",
			owner: "Asset Accountant",
			scheduleCount: "1",
			notes: "Reviewed against the asset register.",
		}),
	],
}

export const PAYROLL_PAGE: AccountingModuleDefinition = {
	slug: "payroll",
	title: "Payroll",
	shortTitle: "Payroll",
	prefix: "PAY",
	category: "Reports",
	description: "Prepare payroll runs, review deductions, and track posting readiness.",
	coverage: "new",
	capabilities: ["Payroll runs", "Deductions review", "Posting readiness"],
	accessCapability: "module.accounting.treasury" as AppCapability,
	linkedPages: [],
	columns: [
		column("referenceNo", "Payroll No."),
		column("payrollPeriod", "Pay Period"),
		column("employees", "Employees", "number"),
		column("grossPayroll", "Gross Payroll", "currency"),
		column("netPayroll", "Net Payroll", "currency"),
		column("status", "Status"),
	],
	formFields: [
		field("payrollPeriod", "Pay Period", { required: true, placeholder: "Jul 01–15, 2026" }),
		field("employees", "Employees", { type: "number", defaultValue: "0" }),
		field("grossPayroll", "Gross Payroll", { type: "number", defaultValue: "0" }),
		field("deductions", "Deductions", { type: "number", defaultValue: "0" }),
		field("netPayroll", "Net Payroll", { type: "number", defaultValue: "0" }),
		field("payDate", "Pay Date", { type: "date" }),
		field("notes", "Notes", { type: "textarea" }),
	],
	statusTabs: tabs(payrollStatuses),
	statusOptions: payrollStatuses,
	metrics: [
		{ label: "Payroll Runs", kind: "count", format: "number" },
		{ label: "For Review", kind: "status", statuses: ["For Review"], format: "number" },
		{ label: "Posted", kind: "status", statuses: ["Posted"], format: "number" },
		{ label: "Net Payroll", kind: "sum", field: "netPayroll", format: "currency" },
	],
	previewSections: [
		section("Payroll Run", ["payrollPeriod", "employees", "payDate"]),
		section("Amounts", ["grossPayroll", "deductions", "netPayroll"]),
		section("Review", ["status", "notes"]),
	],
	defaultRows: [
		row("PAY-2026-0001", "For Review", {
			payrollPeriod: "Jul 01–15, 2026",
			employees: "24",
			grossPayroll: "6240500",
			deductions: "1124000",
			netPayroll: "5116500",
			payDate: "2026-07-15",
			notes: "Review statutory deductions before posting.",
		}),
		row("PAY-2026-0002", "Posted", {
			payrollPeriod: "Jun 16–30, 2026",
			employees: "24",
			grossPayroll: "6180000",
			deductions: "1098500",
			netPayroll: "5081500",
			payDate: "2026-06-30",
			notes: "Posted to the General Journal.",
		}),
	],
}
