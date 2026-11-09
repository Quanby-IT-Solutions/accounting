import "server-only"

import type { AppCapability } from "@repo/contracts"
import { accountingScheduleTypes } from "@repo/contracts/accounting-schedule-types"

import type {
	AccountingColumnFormat,
	AccountingFieldType,
	AccountingModuleDefinition,
	AccountingModuleField,
	AccountingModuleMetric,
	AccountingModulePreviewSection,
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
	linkedPages: [
		{ label: "Accounts Receivable", href: "/accounting/accounts-receivable" },
		{ label: "Accounts Payable", href: "/accounting/accounts-payable" },
		{ label: "Reconciliation", href: "/accounting/reconciliation" },
		{ label: "Trial Balance", href: "/accounting/trial-balance" },
		{ label: "Financial Statements", href: "/accounting/financial-statements" },
		{ label: "Tax Management", href: "/accounting/tax-management" },
	],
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
			type: "select",
			required: true,
			options: accountingScheduleTypes,
		}),
		field("period", "Reporting Period", { required: true, placeholder: "Reporting period" }),
		field("dueDate", "Due Date", { type: "date" }),
		field("owner", "Owner", { required: true, placeholder: "Assigned owner" }),
		field("notes", "Notes", { type: "textarea" }),
	],
	statusTabs: tabs(scheduleStatuses),
	statusOptions: scheduleStatuses,
	metrics: [
		{ label: "Records", kind: "count", format: "number" },
		{ label: "Scheduled", kind: "status", statuses: ["Scheduled"], format: "number" },
		{ label: "Completed", kind: "status", statuses: ["Completed"], format: "number" },
		{ label: "Filed", kind: "status", statuses: ["Filed"], format: "number" },
	],
	previewSections: [
		section("Schedule Details", ["scheduleType", "period", "dueDate", "owner"]),
		section("Review", ["status", "notes"]),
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
}
