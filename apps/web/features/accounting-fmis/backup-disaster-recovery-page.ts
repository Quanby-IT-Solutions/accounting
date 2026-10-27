import "server-only"

import type {
	AccountingModuleColumn,
	AccountingModuleDefinition,
	AccountingModuleField,
	AccountingModuleMetric,
	AccountingModulePreviewSection,
	AccountingModuleStatusTab,
} from "./accounting-modules"

function makeTabs(statuses: readonly string[]): AccountingModuleStatusTab[] {
	return statuses.map(status => ({ value: status, label: status, matches: [status] }))
}

function field(
	key: string,
	label: string,
	options: Partial<AccountingModuleField> = {}
): AccountingModuleField {
	return { key, label, type: "text", ...options }
}

function column(
	key: string,
	label: string,
	options: Partial<AccountingModuleColumn> = {}
): AccountingModuleColumn {
	return { key, label, format: "text", ...options }
}

function section(title: string, fields: readonly string[]): AccountingModulePreviewSection {
	return { title, fields }
}

function defaultMetrics(primaryStatus: string, sumField?: string): AccountingModuleMetric[] {
	const metrics: AccountingModuleMetric[] = [
		{ label: "Records", kind: "count", format: "number" },
		{ label: primaryStatus, kind: "status", statuses: [primaryStatus], format: "number" },
	]

	if (sumField) {
		metrics.push({ label: "Amount", kind: "sum", field: sumField, format: "currency" })
	}

	metrics.push({
		label: "Review Items",
		kind: "status",
		statuses: ["For Review", "Reviewed"],
		format: "number",
	})
	return metrics
}

const COMPLIANCE_STATUSES = ["Scheduled", "Completed", "Failed", "Reviewed"] as const

const COMPLIANCE_TABS = makeTabs(COMPLIANCE_STATUSES)

const backupFields = [
	field("jobNo", "Job No.", { required: true }),
	field("backupType", "Backup Type"),
	field("storageTarget", "Storage Target"),
	field("rpoRto", "RPO / RTO"),
	field("started", "Started"),
	field("completed", "Completed"),
	field("restoreResult", "Restore Result"),
	field("notes", "Notes", { type: "textarea" }),
]

export const BACKUP_DISASTER_RECOVERY_PAGE: AccountingModuleDefinition = {
	slug: "backup-disaster-recovery",
	title: "Backup and Disaster Recovery",
	shortTitle: "Backup and DR",
	prefix: "BDR",
	category: "Audit and Compliance",
	description:
		"Manage backup jobs, restore tests, recovery objectives, disaster recovery procedures, and compliance evidence.",
	coverage: "new",
	accessCapability: "compliance.backup_dr",
	capabilities: ["Backup procedure", "Restore test", "DR evidence"],
	linkedPages: [],
	columns: [
		column("jobNo", "Job", { subKey: "backupType" }),
		column("storageTarget", "Storage"),
		column("rpoRto", "RPO / RTO"),
		column("started", "Started"),
		column("completed", "Completed"),
		column("restoreResult", "Restore Result"),
	],
	formFields: backupFields,
	statusTabs: COMPLIANCE_TABS,
	statusOptions: COMPLIANCE_STATUSES,
	metrics: defaultMetrics("Completed"),
	previewSections: [
		section("Backup Job", ["jobNo", "backupType", "storageTarget", "rpoRto"]),
		section("Execution Evidence", ["started", "completed", "restoreResult", "notes"]),
	],
}
