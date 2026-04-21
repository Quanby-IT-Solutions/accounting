import type { AppCapability } from "@repo/contracts"

export type AccountingModuleCategory =
	| "Core Accounting"
	| "Treasury, Tax, and Collections"
	| "Reporting and Analytics"
	| "Governance and Controls"
	| "Procurement and Assets"

export type AccountingModuleRecord = {
	id: string
	referenceNo: string
	workItem: string
	owner: string
	period: string
	status: string
	impact: string
	notes: string
}

export type AccountingModuleLink = {
	label: string
	href: string
	note?: string
}

export type AccountingModuleDefinition = {
	slug: string
	title: string
	shortTitle: string
	prefix: string
	category: AccountingModuleCategory
	description: string
	coverage: "new" | "hybrid" | "linked"
	capabilities: string[]
	accessCapability?: AppCapability
	linkedPages: AccountingModuleLink[]
	defaultRows: AccountingModuleRecord[]
}

function makeRows(rows: Array<Omit<AccountingModuleRecord, "id">>): AccountingModuleRecord[] {
	return rows.map((row, index) => ({
		id: `${row.referenceNo}-${index + 1}`,
		...row,
	}))
}

export const ACCOUNTING_MODULES: AccountingModuleDefinition[] = [
	{
		slug: "general-ledger",
		title: "General Ledger Module",
		shortTitle: "General Ledger",
		prefix: "GL",
		category: "Core Accounting",
		description:
			"Manage chart-of-accounts posting cycles, month-end close packs, and journal review queues for the FMIS core ledger.",
		coverage: "new",
		capabilities: [
			"Journal entry control register",
			"Posting and close readiness tracking",
			"Ledger exception notes",
		],
		linkedPages: [],
		defaultRows: makeRows([
			{
				referenceNo: "GL-2026-0001",
				workItem: "April month-end journal posting batch",
				owner: "Accounting Division",
				period: "Apr 2026",
				status: "Pending Review",
				impact: "PHP 1.28M",
				notes: "Awaiting accrual validation before final posting.",
			},
			{
				referenceNo: "GL-2026-0002",
				workItem: "Chart of accounts realignment for expense buckets",
				owner: "Budget and Accounting",
				period: "Q2 2026",
				status: "In Progress",
				impact: "18 codes",
				notes: "New mapping for procurement-to-ledger references.",
			},
		]),
	},
	{
		slug: "accounts-payable",
		title: "Accounts Payable Module",
		shortTitle: "Accounts Payable",
		prefix: "AP",
		category: "Core Accounting",
		description:
			"Track invoice matching, payable approvals, due dates, and payment release readiness for supplier obligations.",
		coverage: "hybrid",
		capabilities: [
			"Invoice and obligation register",
			"Approval staging",
			"Payment due-date monitoring",
		],
		linkedPages: [
			{
				label: "Supply Purchase Orders",
				href: "/supply/purchase-order",
				note: "Procurement source documents",
			},
			{
				label: "Delivery Receipts",
				href: "/supply/delivery-receipts",
				note: "Receiving confirmation",
			},
			{
				label: "Inspection Purchase Orders",
				href: "/inspection/purchase-order",
				note: "Inspection alignment",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "AP-2026-0001",
				workItem: "Office supplies invoice matching",
				owner: "Disbursement Unit",
				period: "Apr 2026",
				status: "For Approval",
				impact: "PHP 245,000",
				notes: "Matched against PO and DR; awaiting final sign-off.",
			},
			{
				referenceNo: "AP-2026-0002",
				workItem: "IT equipment payables aging review",
				owner: "Accounting Supervisor",
				period: "Q2 2026",
				status: "Open",
				impact: "7 invoices",
				notes: "Two vendor claims exceed target payment window.",
			},
		]),
	},
	{
		slug: "accounts-receivable",
		title: "Accounts Receivable Module",
		shortTitle: "Accounts Receivable",
		prefix: "AR",
		category: "Core Accounting",
		description:
			"Monitor receivables, collection aging, and member or client billing follow-through with accountable owners.",
		coverage: "hybrid",
		capabilities: [
			"Receivable aging register",
			"Billing follow-up queue",
			"Collection status visibility",
		],
		linkedPages: [
			{
				label: "Revenue Collections",
				href: "/lgu/fms/revenue-collections",
				note: "Collection-side monitoring",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "AR-2026-0001",
				workItem: "Delinquent membership receivable follow-up",
				owner: "Collections Team",
				period: "Apr 2026",
				status: "Open",
				impact: "PHP 910,000",
				notes: "Top 20 overdue accounts routed for reminder dispatch.",
			},
			{
				referenceNo: "AR-2026-0002",
				workItem: "Digital invoice release batch",
				owner: "AR Operations",
				period: "Week 16",
				status: "Completed",
				impact: "132 invoices",
				notes: "Portal notifications sent to all registered contacts.",
			},
		]),
	},
	{
		slug: "treasury",
		title: "Treasury Module",
		shortTitle: "Treasury",
		prefix: "FIN",
		category: "Treasury, Tax, and Collections",
		description:
			"Provide treasury visibility over cash position, bank balances, fund releases, and short-term financing actions.",
		coverage: "hybrid",
		accessCapability: "module.accounting.finance",
		capabilities: [
			"Cash position monitoring",
			"Fund release watchlist",
			"Bank account oversight log",
		],
		linkedPages: [
			{
				label: "Fund Releases",
				href: "/lgu/fms/fund-releases",
				note: "Release records and status flow",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "FIN-2026-0001",
				workItem: "Daily treasury position refresh",
				owner: "Treasury Section",
				period: "15 Apr 2026",
				status: "Completed",
				impact: "8 accounts",
				notes: "Main operating and trust balances reconciled before noon cut-off.",
			},
			{
				referenceNo: "FIN-2026-0002",
				workItem: "Fund release utilization variance review",
				owner: "Finance Controller",
				period: "Q2 2026",
				status: "In Progress",
				impact: "PHP 3.4M",
				notes: "Variance driven by delayed project disbursements.",
			},
		]),
	},
	{
		slug: "asset-management",
		title: "Asset Management Module",
		shortTitle: "Asset Management",
		prefix: "AM",
		category: "Procurement and Assets",
		description:
			"Coordinate acquisition, classification, accountability, and depreciation monitoring for capital assets and controlled property.",
		coverage: "linked",
		capabilities: [
			"Asset register consolidation",
			"Depreciation and lifecycle visibility",
			"Cross-links to property accountability pages",
		],
		linkedPages: [
			{ label: "Asset Property", href: "/asset/asset-property", note: "Core property register" },
			{
				label: "Depreciation Tracking",
				href: "/asset/depreciation-tracking",
				note: "Depreciation schedules",
			},
			{ label: "Manage Asset", href: "/superadmin/manage-asset", note: "Governance and setup" },
		],
		defaultRows: makeRows([
			{
				referenceNo: "AM-2026-0001",
				workItem: "Laptop capitalization and assignment review",
				owner: "Property Officer",
				period: "Apr 2026",
				status: "In Progress",
				impact: "24 units",
				notes: "Serial tagging completed; awaiting custodian acknowledgement.",
			},
			{
				referenceNo: "AM-2026-0002",
				workItem: "Depreciation schedule validation",
				owner: "Accounting Assets Team",
				period: "Q2 2026",
				status: "Open",
				impact: "PHP 12.6M",
				notes: "Useful-life exceptions identified for selected ICT assets.",
			},
		]),
	},
	{
		slug: "budgeting-and-forecasting",
		title: "Budgeting and Forecasting Module",
		shortTitle: "Budgeting and Forecasting",
		prefix: "BUD",
		category: "Treasury, Tax, and Collections",
		description:
			"Drive annual and rolling budget planning, submissions, revisions, and consumption monitoring against approved ceilings.",
		coverage: "linked",
		capabilities: [
			"Budget cycle governance",
			"Forecast revision tracking",
			"Links to proposal and allocation pages",
		],
		linkedPages: [
			{ label: "Budget Proposals", href: "/lgu/fms/budget-proposals", note: "Proposal records" },
			{
				label: "Budget Allocations",
				href: "/lgu/fms/budget-allocations",
				note: "Allocation approvals",
			},
			{ label: "PPMP", href: "/enduser/ppmp", note: "Department planning input" },
			{ label: "APP", href: "/enduser/app", note: "Annual procurement plan alignment" },
		],
		defaultRows: makeRows([
			{
				referenceNo: "BUD-2026-0001",
				workItem: "FY 2027 baseline budget call",
				owner: "Budget Office",
				period: "Planning Cycle 2027",
				status: "Open",
				impact: "11 departments",
				notes: "Submission templates released for departmental upload.",
			},
			{
				referenceNo: "BUD-2026-0002",
				workItem: "Midyear forecast variance pack",
				owner: "Financial Planning",
				period: "H1 2026",
				status: "Pending Review",
				impact: "PHP 2.1M",
				notes: "Fuel and maintenance assumptions updated from actuals.",
			},
		]),
	},
	{
		slug: "tax-management",
		title: "Tax Management Module",
		shortTitle: "Tax Management",
		prefix: "TAX",
		category: "Treasury, Tax, and Collections",
		description:
			"Manage withholding, tax template application, compliance schedules, and accounting-to-payroll tax coordination.",
		coverage: "new",
		capabilities: [
			"Tax calendar register",
			"Withholding batch tracking",
			"Template and exception notes",
		],
		linkedPages: [],
		defaultRows: makeRows([
			{
				referenceNo: "TAX-2026-0001",
				workItem: "Expanded withholding tax remittance batch",
				owner: "Tax Compliance Desk",
				period: "Apr 2026",
				status: "Pending Review",
				impact: "PHP 188,000",
				notes: "Vendor classification exceptions need validation.",
			},
			{
				referenceNo: "TAX-2026-0002",
				workItem: "Payroll tax template refresh",
				owner: "Payroll and Tax",
				period: "Q2 2026",
				status: "In Progress",
				impact: "4 templates",
				notes: "Updated rates staged for next payroll cycle.",
			},
		]),
	},
	{
		slug: "reconciliation",
		title: "Reconciliation Module",
		shortTitle: "Reconciliation",
		prefix: "REC",
		category: "Treasury, Tax, and Collections",
		description:
			"Import and compare bank, billing, and ledger datasets to identify unmatched items and drive resolution workflows.",
		coverage: "new",
		capabilities: ["Recon item queue", "Exception ownership", "Resolution aging overview"],
		linkedPages: [],
		defaultRows: makeRows([
			{
				referenceNo: "REC-2026-0001",
				workItem: "Bank-to-ledger reconciliation for operating account",
				owner: "Treasury Recon Team",
				period: "Mar 2026",
				status: "Open",
				impact: "17 exceptions",
				notes: "Three duplicate deposits pending source confirmation.",
			},
			{
				referenceNo: "REC-2026-0002",
				workItem: "Collections feed mapping review",
				owner: "Systems Accounting",
				period: "Week 15",
				status: "In Progress",
				impact: "2 interfaces",
				notes: "AR settlement codes need updated transformation rules.",
			},
		]),
	},
	{
		slug: "bi-analytics",
		title: "Business Intelligence and Analytics Module",
		shortTitle: "BI and Analytics",
		prefix: "BI",
		category: "Reporting and Analytics",
		description:
			"Deliver executive dashboards, financial insights, forecast indicators, and analytics packs for decision-makers.",
		coverage: "hybrid",
		accessCapability: "module.accounting.business-intelligence-and-analytics",
		capabilities: [
			"Dashboard publishing register",
			"Analytics backlog",
			"Predictive insight handoff notes",
		],
		linkedPages: [
			{ label: "Dashboard", href: "/dashboard", note: "Operational summary pages" },
			{
				label: "Superadmin Dashboard",
				href: "/superadmin/dashboard",
				note: "Administrative snapshot",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "BI-2026-0001",
				workItem: "Liquidity watch dashboard refresh",
				owner: "BI Team",
				period: "Week 16",
				status: "Completed",
				impact: "6 widgets",
				notes: "Cash-position summary published to executives.",
			},
			{
				referenceNo: "BI-2026-0002",
				workItem: "Receivables aging prediction model review",
				owner: "Planning Analytics",
				period: "Q2 2026",
				status: "Open",
				impact: "1 model",
				notes: "Need additional historical data for collection behavior.",
			},
		]),
	},
	{
		slug: "financial-reporting-other-reports-generation",
		title: "Financial Reporting and Other Reports Generation Module",
		shortTitle: "Financial Reporting",
		prefix: "FR",
		category: "Reporting and Analytics",
		description:
			"Coordinate statutory statements, management reports, schedules, and packaged report outputs across the FMIS reporting layer.",
		coverage: "linked",
		capabilities: [
			"Statement preparation queue",
			"Report package checklist",
			"Cross-links to operational report workbenches",
		],
		linkedPages: [
			{
				label: "Compile Reports",
				href: "/reports/compile-reports",
				note: "Current report packaging",
			},
			{ label: "RSMI", href: "/reports/rsmi", note: "Supply and materials issued" },
			{ label: "IAR", href: "/reports/iar", note: "Inspection and acceptance reporting" },
		],
		defaultRows: makeRows([
			{
				referenceNo: "FR-2026-0001",
				workItem: "Quarterly financial statements package",
				owner: "Reporting Team",
				period: "Q1 2026",
				status: "Pending Review",
				impact: "9 reports",
				notes: "Balance sheet narrative still awaiting CFO comment.",
			},
			{
				referenceNo: "FR-2026-0002",
				workItem: "Monthly management pack generation",
				owner: "Management Reporting",
				period: "Apr 2026",
				status: "Open",
				impact: "12 sections",
				notes: "Variance charts queued after reconciliation lock.",
			},
		]),
	},
	{
		slug: "workflow-task-management",
		title: "Workflow and Task Management Module",
		shortTitle: "Workflow and Task Management",
		prefix: "WF",
		category: "Governance and Controls",
		description:
			"Automate finance task routing, monitor pending actions, and enforce approval steps across accounting operations.",
		coverage: "linked",
		capabilities: ["Approval workflow linkage", "Task aging register", "Escalation watchlist"],
		linkedPages: [
			{
				label: "Approval Sequence",
				href: "/superadmin/approval-sequence",
				note: "Workflow definitions",
			},
			{ label: "Manage Task", href: "/superadmin/manage-task", note: "Operational task board" },
		],
		defaultRows: makeRows([
			{
				referenceNo: "WF-2026-0001",
				workItem: "AP approval queue aging review",
				owner: "Workflow Admin",
				period: "Week 16",
				status: "Open",
				impact: "14 tasks",
				notes: "Two approvals have exceeded SLA by more than 48 hours.",
			},
			{
				referenceNo: "WF-2026-0002",
				workItem: "Month-end close checklist orchestration",
				owner: "Accounting Lead",
				period: "Apr 2026",
				status: "In Progress",
				impact: "23 steps",
				notes: "Ledger, recon, and report package tasks aligned.",
			},
		]),
	},
	{
		slug: "user-access-and-management",
		title: "User Access and Management Module",
		shortTitle: "User Access and Management",
		prefix: "UAM",
		category: "Governance and Controls",
		description:
			"Handle finance user provisioning, role assignments, permission reviews, and controlled access to sensitive modules.",
		coverage: "linked",
		capabilities: ["Access request register", "Role review tracker", "Privilege change notes"],
		linkedPages: [
			{
				label: "User Management",
				href: "/superadmin/user-management",
				note: "Current identity controls",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "UAM-2026-0001",
				workItem: "Quarterly finance role recertification",
				owner: "Security Admin",
				period: "Q2 2026",
				status: "Open",
				impact: "32 users",
				notes: "Privilege validation underway for accounting and treasury roles.",
			},
			{
				referenceNo: "UAM-2026-0002",
				workItem: "New analyst onboarding access bundle",
				owner: "IAM Coordinator",
				period: "15 Apr 2026",
				status: "Completed",
				impact: "1 user",
				notes: "Provisioned with reporting and AR access only.",
			},
		]),
	},
	{
		slug: "system-configurability",
		title: "System Configurability Module",
		shortTitle: "System Configurability",
		prefix: "CFG",
		category: "Governance and Controls",
		accessCapability: "module.accounting.system-configurability",
		description:
			"Maintain organization structures, parameters, lookups, and configurable behaviors without bespoke code changes.",
		coverage: "linked",
		capabilities: [
			"Configuration change log",
			"Lookup maintenance watchlist",
			"Environment readiness notes",
		],
		linkedPages: [
			{ label: "Settings", href: "/settings", note: "Shared platform settings" },
			{ label: "Department", href: "/superadmin/department", note: "Department master data" },
			{ label: "Product Type", href: "/superadmin/product-type", note: "Reference setup" },
			{ label: "Property Type", href: "/superadmin/property-type", note: "Asset reference setup" },
		],
		defaultRows: makeRows([
			{
				referenceNo: "CFG-2026-0001",
				workItem: "Fund-source reference table update",
				owner: "System Administrator",
				period: "Apr 2026",
				status: "Pending Review",
				impact: "9 values",
				notes: "New external grant codes staged for validation.",
			},
			{
				referenceNo: "CFG-2026-0002",
				workItem: "Accounting dashboard preference rollout",
				owner: "Platform Team",
				period: "Sprint 16",
				status: "In Progress",
				impact: "1 release",
				notes: "User-level filter presets included in rollout package.",
			},
		]),
	},
	{
		slug: "integration-capabilities",
		title: "Integration Capabilities Module",
		shortTitle: "Integration Capabilities",
		prefix: "INT",
		category: "Governance and Controls",
		accessCapability: "module.accounting.integration-capabilities",
		description:
			"Track interface readiness, payload mapping, and exception handling for FMIS integrations with ERP, HR, banking, or payroll systems.",
		coverage: "new",
		capabilities: [
			"Interface inventory",
			"Mapping and exception queue",
			"Integration readiness register",
		],
		linkedPages: [
			{
				label: "Settings",
				href: "/settings",
				note: "Connector registry, auth config, and API log monitoring",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "INT-2026-0001",
				workItem: "Payroll-to-tax data handoff mapping",
				owner: "Integration Team",
				period: "Sprint 15",
				status: "In Progress",
				impact: "1 connector",
				notes: "Template payload now includes withholding breakdown.",
			},
			{
				referenceNo: "INT-2026-0002",
				workItem: "Bank statement import specification",
				owner: "Treasury Systems",
				period: "Q2 2026",
				status: "Open",
				impact: "3 banks",
				notes: "Awaiting final file layout from partner institutions.",
			},
		]),
	},
	{
		slug: "security-and-audit-trail",
		title: "Security and Audit Trail Module",
		shortTitle: "Security and Audit Trail",
		prefix: "SEC",
		category: "Governance and Controls",
		description:
			"Maintain auditability, sensitive-event visibility, and security control checkpoints across the FMIS transaction landscape.",
		coverage: "linked",
		capabilities: [
			"Security event oversight",
			"Audit trail cross-reference",
			"Control review checkpoints",
		],
		linkedPages: [
			{
				label: "Superadmin Audit Trails",
				href: "/superadmin/audit-trails",
				note: "System-wide traceability",
			},
			{
				label: "Supply Audit Trails",
				href: "/supply/audit-trails",
				note: "Operational event logs",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "SEC-2026-0001",
				workItem: "Privilege escalation review",
				owner: "Information Security",
				period: "Apr 2026",
				status: "Open",
				impact: "5 events",
				notes: "Temporary elevated access must be revoked after close cycle.",
			},
			{
				referenceNo: "SEC-2026-0002",
				workItem: "Audit trail completeness check",
				owner: "Internal Audit",
				period: "Q2 2026",
				status: "Completed",
				impact: "18 modules",
				notes: "Sampled pages now writing create/update/delete activity records.",
			},
		]),
	},
	{
		slug: "accounts-maintenance",
		title: "Accounts Maintenance Module",
		shortTitle: "Accounts Maintenance",
		prefix: "ACM",
		category: "Core Accounting",
		accessCapability: "module.accounting.accounts-maintenance",
		description:
			"Maintain the chart of accounts, account attributes, validity windows, and ledger code governance for downstream posting.",
		coverage: "new",
		capabilities: [
			"Account-code stewardship register",
			"Change impact notes",
			"Posting readiness controls",
		],
		linkedPages: [
			{
				label: "Accounts Maintenance",
				href: "/superadmin/accounts-maintenance",
				note: "Govern chart accounts, cost centers, fiscal years, and fund sources",
			},
			{
				label: "Chart of Accounts",
				href: "/accounting/chart-of-accounts",
				note: "General Ledger-facing account master view",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "ACM-2026-0001",
				workItem: "Create new expense code for fleet telematics",
				owner: "General Ledger Admin",
				period: "Apr 2026",
				status: "Pending Review",
				impact: "1 account",
				notes: "Requires approval before vehicle analytics project launch.",
			},
			{
				referenceNo: "ACM-2026-0002",
				workItem: "Deactivate legacy revenue sub-account",
				owner: "Chart of Accounts Custodian",
				period: "Q2 2026",
				status: "Open",
				impact: "1 account",
				notes: "Pending confirmation that no open documents reference the code.",
			},
		]),
	},
	{
		slug: "project-procurement-management",
		title: "Project Procurement Management Module",
		shortTitle: "Project Procurement Management",
		prefix: "PPM",
		category: "Procurement and Assets",
		description:
			"Track project procurement planning, requisitions, vendor engagement, purchase documents, and contract execution links.",
		coverage: "linked",
		capabilities: [
			"Procurement package oversight",
			"Vendor and document chain visibility",
			"Cross-links to PR, PPMP, APP, and PO flows",
		],
		linkedPages: [
			{ label: "PPMP", href: "/enduser/ppmp", note: "Department procurement planning" },
			{ label: "APP", href: "/enduser/app", note: "Annual procurement planning" },
			{ label: "Purchase Request", href: "/reports/pr", note: "Requisition source" },
			{
				label: "Supply Purchase Order",
				href: "/supply/purchase-order",
				note: "Operational PO page",
			},
			{ label: "Suppliers Directory", href: "/shared/suppliers-directory", note: "Vendor list" },
		],
		defaultRows: makeRows([
			{
				referenceNo: "PPM-2026-0001",
				workItem: "ICT modernization procurement package",
				owner: "Procurement Unit",
				period: "Q2 2026",
				status: "In Progress",
				impact: "PHP 4.8M",
				notes: "Vendor shortlist completed; PO package in preparation.",
			},
			{
				referenceNo: "PPM-2026-0002",
				workItem: "Office supplies annual contract renewal",
				owner: "BAC Secretariat",
				period: "FY 2026",
				status: "Open",
				impact: "2 vendors",
				notes: "Market canvass and pricing validation still underway.",
			},
		]),
	},
	{
		slug: "billing-collections",
		title: "Billing and Collections Module",
		shortTitle: "Billing and Collections",
		prefix: "BC",
		category: "Treasury, Tax, and Collections",
		accessCapability: "module.accounting.billing-and-collections",
		description:
			"Manage billing cycles, collection queues, receipt follow-through, and customer payment visibility for receivables operations.",
		coverage: "hybrid",
		capabilities: [
			"Billing release register",
			"Collection performance queue",
			"Receipt and collection follow-up",
		],
		linkedPages: [
			{
				label: "Revenue Collections",
				href: "/lgu/fms/revenue-collections",
				note: "Collection-side register",
			},
		],
		defaultRows: makeRows([
			{
				referenceNo: "BC-2026-0001",
				workItem: "April receivable billing release",
				owner: "Billing Team",
				period: "Apr 2026",
				status: "Completed",
				impact: "420 billings",
				notes: "Portal and email invoice release completed on schedule.",
			},
			{
				referenceNo: "BC-2026-0002",
				workItem: "High-value collection escalation",
				owner: "Collections Supervisor",
				period: "Week 16",
				status: "Open",
				impact: "PHP 1.7M",
				notes: "Escalation list prepared for accounts beyond 60 days.",
			},
		]),
	},
]

export const ACCOUNTING_MODULES_BY_SLUG = new Map(
	ACCOUNTING_MODULES.map(module => [module.slug, module])
)

export function getAccountingModuleBySlug(slug: string) {
	return ACCOUNTING_MODULES_BY_SLUG.get(slug)
}

export function getAccountingModulesByCategory() {
	return Object.entries(
		ACCOUNTING_MODULES.reduce<Record<AccountingModuleCategory, AccountingModuleDefinition[]>>(
			(accumulator, module) => {
				accumulator[module.category] ??= []
				accumulator[module.category].push(module)
				return accumulator
			},
			{
				"Core Accounting": [],
				"Treasury, Tax, and Collections": [],
				"Reporting and Analytics": [],
				"Governance and Controls": [],
				"Procurement and Assets": [],
			}
		)
	) as Array<[AccountingModuleCategory, AccountingModuleDefinition[]]>
}
