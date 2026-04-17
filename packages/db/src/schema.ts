import { defineRelations, sql } from "drizzle-orm"
import { index, pgEnum, primaryKey } from "drizzle-orm/pg-core"

import { createTable } from "./utils/table.js"
import { create } from "node:domain"

// ============================================================================
// ENUMS
// ============================================================================

export const userTypeEnum = pgEnum("user_type", ["SuperAdmin", "Admin", "User", "Head"])

export const userRoleEnum = pgEnum("user_role", [
	"system_admin",
	"department_user",
	"budget_officer",
	"accounting_officer",
	"treasury_collections_officer",
	"procurement_bac_officer",
	"supply_property_officer",
	"inspection_officer",
	"internal_auditor",
])

export const itemCategoryEnum = pgEnum("item_category", ["Supplies", "Semi-Expendable", "PPE"])
export const lguFmsRecordTypeEnum = pgEnum("lgu_fms_record_type", [
	"Budget Proposal",
	"Budget Allocation",
	"Fund Release",
	"Revenue Collection",
	"Expenditure Report",
	"Audit Report",
])
export const lguFmsStatusEnum = pgEnum("lgu_fms_status", [
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
])
export const lguFmsQuarterEnum = pgEnum("lgu_fms_quarter", ["Q1", "Q2", "Q3", "Q4", "Full Year"])

function createFinanceRecordTable(tableName: string) {
	return createTable(
		tableName,
		t => ({
			id: t.serial("id").primaryKey(),
			referenceNo: t.text("reference_no").notNull().unique(),
			title: t.text("title").notNull(),
			departmentId: t.text("department_id").references(() => departments.id, { onDelete: "set null" }),
			departmentName: t.text("department_name").notNull(),
			fiscalYear: t.text("fiscal_year").notNull(),
			preparedBy: t.text("prepared_by").notNull(),
			preparedByDesignation: t.text("prepared_by_designation"),
			reviewedBy: t.text("reviewed_by"),
			reviewedByDesignation: t.text("reviewed_by_designation"),
			approvedBy: t.text("approved_by"),
			approvedByDesignation: t.text("approved_by_designation"),
			sourceDocumentType: t.text("source_document_type"),
			sourceDocumentNo: t.text("source_document_no"),
			status: lguFmsStatusEnum("status").notNull().default("Draft"),
			totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
			remarks: t.text("remarks"),
			submittedAt: t.timestamp("submitted_at", { mode: "date" }),
			approvedAt: t.timestamp("approved_at", { mode: "date" }),
			releasedAt: t.timestamp("released_at", { mode: "date" }),
			auditedAt: t.timestamp("audited_at", { mode: "date" }),
			createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
			updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
			createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
			updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
		}),
		t => [
			index(`${tableName}_status_idx`).on(t.status),
			index(`${tableName}_fiscal_year_idx`).on(t.fiscalYear),
			index(`${tableName}_department_idx`).on(t.departmentName),
			index(`${tableName}_source_doc_idx`).on(t.sourceDocumentType, t.sourceDocumentNo),
		],
	)
}

function createFinanceLineItemsTable(
	tableName: string,
	recordsTable: {
		id: unknown
	},
) {
	return createTable(
		tableName,
		t => ({
			id: t.serial("id").primaryKey(),
			recordId: t
				.integer("record_id")
				.notNull()
				.references(() => recordsTable.id as never, { onDelete: "cascade" }),
			lineNo: t.integer("line_no").notNull().default(1),
			accountCode: t.text("account_code"),
			particulars: t.text("particulars").notNull(),
			amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
			quarter: lguFmsQuarterEnum("quarter").notNull().default("Full Year"),
			fundSource: t.text("fund_source").notNull(),
			remarks: t.text("remarks"),
			createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
			updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
		}),
		t => [
			index(`${tableName}_record_idx`).on(t.recordId),
			index(`${tableName}_record_line_idx`).on(t.recordId, t.lineNo),
			index(`${tableName}_account_idx`).on(t.accountCode),
		],
	)
}

// ============================================================================
// CORE REFERENCE TABLES
// ============================================================================

export const departments = createTable("departments", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	deptCode: t.text("dept_code"),
}))

export const buildings = createTable("buildings", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	address: t.text("address"),
	numberOfFloors: t.integer("numberOfFloors"),
	dateConstructed: t.timestamp("dateConstructed", { mode: "date" }),
}))

export const offices = createTable("offices", t => ({
	id: t.text("id").primaryKey(),
	departmentId: t.text("department_id").references(() => departments.id),
	buildingId: t.text("building_id").references(() => buildings.id),
	name: t.text("name").notNull(),
	roomNumber: t.text("roomNumber"),
}))

// ============================================================================
// CENTRALIZED ITEM CATALOG & INVENTORY TRACKING
// ============================================================================

export const items = createTable("items", t => ({
	id: t.serial("id").primaryKey(),
	stockNo: t.text("stock_no").notNull().unique(),
	description: t.text("description").notNull(),
	unit: t.text("unit").notNull(),
	category: itemCategoryEnum("category").notNull(),
	estimatedUsefulLifeMonths: t.integer("estimated_useful_life_months"),
	pickingCriteria: t.text("picking_criteria"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const inventoryBatches = createTable("inventory_batches", t => ({
	id: t.serial("id").primaryKey(),
	itemId: t
		.integer("item_id")
		.notNull()
		.references(() => items.id, { onDelete: "cascade" }),
	iarId: t.integer("iar_id"),

	// Requirement 2.8: Batch & Expiry Monitoring
	batchNo: t.text("batch_no"),
	manufacturingDate: t.timestamp("manufacturing_date", { mode: "date" }),
	expiryDate: t.timestamp("expiry_date", { mode: "date" }),

	// Requirement 2.9: Picking Quantities (FIFO, LIFO, FEFO)
	initialQty: t.numeric("initial_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	availableQty: t.numeric("available_qty", { precision: 14, scale: 2 }).notNull().default("0"),

	// Requirement 2.10: Financials & Automated Depreciation
	unitCost: t.numeric("unit_cost", { precision: 16, scale: 2 }).notNull().default("0"),
	acquisitionDate: t.timestamp("acquisition_date", { mode: "date" }),
	accumulatedDepreciation: t
		.numeric("accumulated_depreciation", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	bookValue: t.numeric("book_value", { precision: 16, scale: 2 }).notNull().default("0"),

	warehouseLocation: t.text("warehouse_location"),
	status: t.text("status").notNull().default("Available"),

	// Requirement 2.10: Monthly depreciation audit trail
	// JSON array of { period, runDate, monthlyDepreciation, accumulatedToDate, bookValue, postedBy }
	depreciationTrail: t.jsonb("depreciation_trail").$type<Array<{
		period: string
		runDate: string
		monthlyDepreciation: number
		accumulatedToDate: number
		bookValue: number
		postedBy: string
	}>>().default([]),

	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

// ============================================================================
// USERS / AUTH TABLES
// ============================================================================

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	fullname: t.text("fullname").default(""),
	username: t.text("username").default(""),
	password: t.text("password").default(""),
	position: t.text("position"),
	userType: userTypeEnum("user_type").default("User"),
	role: userRoleEnum("role").default("department_user").notNull(),
	isAdmin: t.boolean("isAdmin"),
	profile: t.text("profile").default(""),
	officeId: t.text("officeId").references(() => offices.id),
	email: t.text("email").unique().notNull(),
	name: t.text("name").notNull(),
	firstname: t.text("firstname"),
	lastname: t.text("lastname"),
	image: t.text("image"),
	phoneNumber: t.text("phone_number"),
	address: t.text("address"),
	nationality: t.text("nationality"),
	birthdate: t.text("birthdate"),
	gender: t.text("gender"),
	emailVerified: t.boolean("email_verified").default(false).notNull(),
	twoFactorEnabled: t.boolean("two_factor_enabled").default(false).notNull(),
	lastSeen: t.timestamp("last_seen", { mode: "date" }),
	isSuspended: t.boolean("is_suspended").default(false).notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const twoFactors = createTable("two_factors", t => ({
	id: t.serial("id").primaryKey(),
	secret: t.text("secret").notNull(),
	backupCodes: t.text("backup_codes").notNull(),
	userId: t
		.text("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
}))

export const userEsigns = createTable("user_esigns", t => ({
	id: t.serial("id").primaryKey(),
	userId: t
		.text("user_id")
		.notNull()
		.unique()
		.references(() => users.id, { onDelete: "cascade" }),
	esign: t.text("esign").notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t
		.text("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	expiresAt: t.timestamp("expires_at", { mode: "date" }).notNull(),
	ipAddress: t.text("ip_address"),
	userAgent: t.text("user_agent"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const accounts = createTable(
	"accounts",
	t => ({
		id: t.text("id"),
		accountId: t.text("account_id").notNull(),
		providerId: t.text("provider_id").notNull(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		accessToken: t.text("access_token"),
		refreshToken: t.text("refresh_token"),
		idToken: t.text("id_token"),
		accessTokenExpiresAt: t.timestamp("access_token_expires_at", { mode: "date" }),
		refreshTokenExpiresAt: t.timestamp("refresh_token_expires_at", { mode: "date" }),
		scope: t.text("scope"),
		password: t.text("password"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		primaryKey({ columns: [t.providerId, t.accountId] }),
		index("account_user_id_idx").on(t.userId),
	]
)

export const clients = createTable(
	"clients", t => ({
	id: t.text("id").primaryKey(),
	business_permit_id: t.text("business_permit_id").notNull(),
	business_name: t.text("business_name").notNull(),
	business_category: t.text("business_category").notNull(),	
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	})

)

export const verifications = createTable(
	"verifications",
	t => ({
		id: t.text("id"),
		identifier: t.text("identifier").notNull(),
		value: t.text("value").notNull(),
		expiresAt: t.timestamp("expires_at", { mode: "date" }).notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow(),
	}),
	t => [primaryKey({ columns: [t.identifier, t.value] })]
)

export const todos = createTable("todos", t => ({
	id: t.serial("id").primaryKey(),
	title: t.text("title").notNull(),
	completed: t.boolean("completed").notNull().default(false),
	authorId: t
		.text("author_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

// ============================================================================
// GAM APP TABLES (NEW, SHARED BY ALL GAM PAGES)
// ============================================================================

export const gamPageCollections = createTable(
	"gam_page_collections",
	t => ({
		moduleKey: t.text("module_key").notNull(),
		collectionKey: t.text("collection_key").notNull(),
		payload: t
			.jsonb("payload")
			.$type<unknown>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		updatedBy: t.text("updated_by").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		primaryKey({ columns: [t.moduleKey, t.collectionKey] }),
		index("gam_page_collections_module_idx").on(t.moduleKey),
		index("gam_page_collections_updated_idx").on(t.updatedAt),
	]
)

export const gamActivityLogs = createTable(
	"gam_activity_logs",
	t => ({
		id: t.serial("id").primaryKey(),
		moduleKey: t.text("module_key").notNull(),
		collectionKey: t.text("collection_key").notNull(),
		action: t.text("action").notNull(),
		description: t.text("description"),
		actorId: t.text("actor_id").references(() => users.id, { onDelete: "set null" }),
		metadata: t
			.jsonb("metadata")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gam_activity_logs_module_idx").on(t.moduleKey, t.collectionKey),
		index("gam_activity_logs_created_idx").on(t.createdAt),
	]
)

export const gamFieldRegistry = createTable(
	"gam_field_registry",
	t => ({
		id: t.serial("id").primaryKey(),
		moduleKey: t.text("module_key").notNull(),
		sectionKey: t.text("section_key").notNull(), // filters | table | form | metrics | preview
		fieldKey: t.text("field_key").notNull(),
		label: t.text("label").notNull(),
		dataType: t.text("data_type").notNull(), // text | number | date | status | json | action
		required: t.boolean("required").default(false).notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gam_field_registry_module_idx").on(t.moduleKey, t.sectionKey),
		index("gam_field_registry_field_idx").on(t.fieldKey),
	]
)

export const approvalWorkflows = createTable(
	"approval_workflows",
	t => ({
		id: t.serial("id").primaryKey(),
		documentType: t.text("document_type").notNull(),
		name: t.text("name").notNull(),
		description: t.text("description"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("approval_workflows_document_idx").on(t.documentType),
		index("approval_workflows_active_idx").on(t.isActive),
	]
)

export const approvalWorkflowSteps = createTable(
	"approval_workflow_steps",
	t => ({
		id: t.serial("id").primaryKey(),
		workflowId: t
			.integer("workflow_id")
			.notNull()
			.references(() => approvalWorkflows.id, { onDelete: "cascade" }),
		sequenceNo: t.integer("sequence_no").notNull(),
		assigneeRole: userRoleEnum("approver_role"),
		assigneeUserId: t.text("approver_user_id").references(() => users.id, { onDelete: "set null" }),
		designationLabel: t.text("designation_label"),
		minApprovalsRequired: t.integer("min_approvals_required").notNull().default(1),
		isRequired: t.boolean("is_required").notNull().default(true),
		canReturn: t.boolean("can_return").notNull().default(true),
		canReject: t.boolean("can_reject").notNull().default(true),
		slaHours: t.integer("sla_hours"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("approval_workflow_steps_workflow_idx").on(t.workflowId),
		index("approval_workflow_steps_sequence_idx").on(t.workflowId, t.sequenceNo),
	]
)

export const documentApprovals = createTable(
	"document_approvals",
	t => ({
		id: t.serial("id").primaryKey(),
		documentType: t.text("document_type").notNull(),
		documentNo: t.text("document_no").notNull(),
		documentPk: t.text("document_pk").notNull(),
		workflowId: t
			.integer("workflow_id")
			.references(() => approvalWorkflows.id, { onDelete: "set null" }),
		currentSequenceNo: t.integer("current_sequence_no").notNull().default(1),
		status: t.text("status").notNull().default("Draft"), // Draft | Submitted | InReview | Approved | Returned | Rejected | Cancelled
		submittedById: t.text("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
		submittedAt: t.timestamp("submitted_at", { mode: "date" }),
		finalApprovedById: t
			.text("final_approved_by_id")
			.references(() => users.id, { onDelete: "set null" }),
		finalApprovedAt: t.timestamp("final_approved_at", { mode: "date" }),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("document_approvals_type_docno_idx").on(t.documentType, t.documentNo),
		index("document_approvals_status_idx").on(t.status),
	]
)

export const documentApprovalSteps = createTable(
	"document_approval_steps",
	t => ({
		id: t.serial("id").primaryKey(),
		documentApprovalId: t
			.integer("document_approval_id")
			.notNull()
			.references(() => documentApprovals.id, { onDelete: "cascade" }),
		sequenceNo: t.integer("sequence_no").notNull(),
		assigneeRole: userRoleEnum("approver_role"),
		assigneeUserId: t.text("approver_user_id").references(() => users.id, { onDelete: "set null" }),
		designationLabel: t.text("designation_label"),
		status: t.text("status").notNull().default("Pending"), // Pending | Approved | Returned | Rejected | Skipped
		actionAt: t.timestamp("action_at", { mode: "date" }),
		actionRemarks: t.text("action_remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("document_approval_steps_doc_idx").on(t.documentApprovalId),
		index("document_approval_steps_sequence_idx").on(t.documentApprovalId, t.sequenceNo),
	]
)

// ============================================================================
// LGU FINANCIAL MANAGEMENT
// ============================================================================

export const financeFiscalYears = createTable("finance_fiscal_years", t => ({
	year: t.text("year").primaryKey(),
	label: t.text("label").notNull(),
	isActive: t.boolean("is_active").notNull().default(true),
	sortOrder: t.integer("sort_order").notNull().default(0),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const financeFundSources = createTable(
	"finance_fund_sources",
	t => ({
		id: t.serial("id").primaryKey(),
		code: t.text("code").notNull().unique(),
		name: t.text("name").notNull(),
		description: t.text("description"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("finance_fund_sources_name_idx").on(t.name)],
)

export const financeChartAccounts = createTable(
	"finance_chart_accounts",
	t => ({
		id: t.serial("id").primaryKey(),
		accountCode: t.text("account_code").notNull().unique(),
		title: t.text("title").notNull(),
		classification: t.text("classification"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("finance_chart_accounts_title_idx").on(t.title)],
)

export const budgetProposalRecords = createFinanceRecordTable("budget_proposal_records")
export const budgetProposalLineItems = createFinanceLineItemsTable(
	"budget_proposal_line_items",
	budgetProposalRecords,
)

export const budgetAllocationRecords = createFinanceRecordTable("budget_allocation_records")
export const budgetAllocationLineItems = createFinanceLineItemsTable(
	"budget_allocation_line_items",
	budgetAllocationRecords,
)

export const fundReleaseRecords = createFinanceRecordTable("fund_release_records")
export const fundReleaseLineItems = createFinanceLineItemsTable(
	"fund_release_line_items",
	fundReleaseRecords,
)

export const revenueCollectionRecords = createFinanceRecordTable("revenue_collection_records")
export const revenueCollectionLineItems = createFinanceLineItemsTable(
	"revenue_collection_line_items",
	revenueCollectionRecords,
)

export const expenditureReportRecords = createFinanceRecordTable("expenditure_report_records")
export const expenditureReportLineItems = createFinanceLineItemsTable(
	"expenditure_report_line_items",
	expenditureReportRecords,
)

export const auditReportRecords = createFinanceRecordTable("audit_report_records")
export const auditReportLineItems = createFinanceLineItemsTable(
	"audit_report_line_items",
	auditReportRecords,
)

export const lguFmsRecords = createTable(
	"lgu_fms_records",
	t => ({
		id: t.serial("id").primaryKey(),
		referenceNo: t.text("reference_no").notNull().unique(),
		recordType: lguFmsRecordTypeEnum("record_type").notNull(),
		title: t.text("title").notNull(),
		departmentName: t.text("department_name").notNull(),
		fiscalYear: t.text("fiscal_year").notNull(),
		preparedBy: t.text("prepared_by").notNull(),
		preparedByDesignation: t.text("prepared_by_designation"),
		reviewedBy: t.text("reviewed_by"),
		reviewedByDesignation: t.text("reviewed_by_designation"),
		approvedBy: t.text("approved_by"),
		approvedByDesignation: t.text("approved_by_designation"),
		status: lguFmsStatusEnum("status").notNull().default("Draft"),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		submittedAt: t.timestamp("submitted_at", { mode: "date" }),
		approvedAt: t.timestamp("approved_at", { mode: "date" }),
		releasedAt: t.timestamp("released_at", { mode: "date" }),
		auditedAt: t.timestamp("audited_at", { mode: "date" }),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("lgu_fms_records_type_idx").on(t.recordType),
		index("lgu_fms_records_status_idx").on(t.status),
		index("lgu_fms_records_fiscal_year_idx").on(t.fiscalYear),
		index("lgu_fms_records_department_idx").on(t.departmentName),
	]
)

export const lguFmsLineItems = createTable(
	"lgu_fms_line_items",
	t => ({
		id: t.serial("id").primaryKey(),
		recordId: t
			.integer("record_id")
			.notNull()
			.references(() => lguFmsRecords.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		accountCode: t.text("account_code"),
		particulars: t.text("particulars").notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		quarter: lguFmsQuarterEnum("quarter").notNull().default("Full Year"),
		fundSource: t.text("fund_source").notNull(),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("lgu_fms_line_items_record_idx").on(t.recordId),
		index("lgu_fms_line_items_record_line_idx").on(t.recordId, t.lineNo),
	]
)

// ============================================================================
// GAM DOCUMENT TABLES
// ============================================================================

export const purchaseRequests = createTable("purchase_requests", t => ({
	id: t.serial("id").primaryKey(),
	prNo: t.text("pr_no").notNull().unique(),
	projectTitle: t.text("project_title").notNull(),
	purpose: t.text("purpose").notNull(),
	entityName: t.text("entity_name").notNull(),
	fundCluster: t.text("fund_cluster").notNull(),
	fundSource: t.text("fund_source").notNull(),
	fundType: t.text("fund_type").notNull(),
	officeSection: t.text("office_section").notNull(),
	responsibilityCenterCode: t.text("responsibility_center_code"),
	status: t.text("status").notNull().default("Draft"),
	requestedById: t.text("requested_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	officeId: t.text("office_id").references(() => offices.id, { onDelete: "set null" }),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const purchaseRequestItems = createTable(
	"purchase_request_items",
	t => ({
		id: t.serial("id").primaryKey(),
		purchaseRequestId: t
			.integer("purchase_request_id")
			.notNull()
			.references(() => purchaseRequests.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),

		// Option 1: Select from Item Catalog (Dropdown)
		itemId: t.integer("item_id").references(() => items.id, { onDelete: "set null" }),

		// Option 2: Manual Entry (If itemId is null, use these fields)
		stockNo: t.text("stock_no"),
		unit: t.text("unit"),
		itemDescription: t.text("item_description"),

		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("purchase_request_items_pr_idx").on(t.purchaseRequestId),
		index("purchase_request_items_line_idx").on(t.purchaseRequestId, t.lineNo),
		index("purchase_request_items_item_idx").on(t.itemId),
	]
)

export const requisitionAndIssueSlips = createTable("requisition_and_issue_slips", t => ({
	id: t.serial("id").primaryKey(),
	risNo: t.text("ris_no").notNull().unique(),
	risDate: t.timestamp("ris_date", { mode: "date" }),
	purchaseRequestRef: t.text("purchase_request_ref"),
	pickingStrategy: t.text("picking_strategy"),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	division: t.text("division"),
	officeName: t.text("office_name"),
	responsibilityCenterCode: t.text("responsibility_center_code"),
	purpose: t.text("purpose"),
	status: t.text("status").notNull().default("Draft"),
	officeId: t.text("office_id").references(() => offices.id, { onDelete: "set null" }),
	processedById: t.text("processed_by_id").references(() => users.id, { onDelete: "set null" }),
	remarks: t.text("remarks"),
	requestedByName: t.text("requested_by_name"),
	requestedByDesignation: t.text("requested_by_designation"),
	requestedByDate: t.timestamp("requested_by_date", { mode: "date" }),
	approvedByName: t.text("approved_by_name"),
	approvedByDesignation: t.text("approved_by_designation"),
	approvedByDate: t.timestamp("approved_by_date", { mode: "date" }),
	issuedByName: t.text("issued_by_name"),
	issuedByDesignation: t.text("issued_by_designation"),
	issuedByDate: t.timestamp("issued_by_date", { mode: "date" }),
	receivedByName: t.text("received_by_name"),
	receivedByDesignation: t.text("received_by_designation"),
	receivedByDate: t.timestamp("received_by_date", { mode: "date" }),
	issueDate: t.timestamp("issue_date", { mode: "date" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const requisitionAndIssueSlipItems = createTable(
	"requisition_and_issue_slip_items",
	t => ({
		id: t.serial("id").primaryKey(),
		requisitionAndIssueSlipId: t
			.integer("requisition_and_issue_slip_id")
			.notNull()
			.references(() => requisitionAndIssueSlips.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		stockNo: t.text("stock_no"),
		unit: t.text("unit"),
		description: t.text("description").notNull(),
		quantityRequested: t
			.numeric("quantity_requested", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		stockAvailable: t.boolean("stock_available").notNull().default(false),
		quantityIssued: t
			.numeric("quantity_issued", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ris_items_slip_idx").on(t.requisitionAndIssueSlipId),
		index("ris_items_line_idx").on(t.requisitionAndIssueSlipId, t.lineNo),
	]
)

export const stockCards = createTable("stock_cards", t => ({
	id: t.serial("id").primaryKey(),
	stockCardNo: t.text("stock_card_no").notNull().unique(),
	inventoryItemId: t
		.integer("inventory_item_id")
		.references(() => items.id, { onDelete: "set null" }),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	warehouse: t.text("warehouse").notNull(),
	receiptQty: t.numeric("receipt_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	issueQty: t.numeric("issue_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	balanceQty: t.numeric("balance_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	referenceDoc: t.text("reference_doc"),
	transactionDate: t.timestamp("transaction_date", { mode: "date" }),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const propertyCards = createTable("property_cards", t => ({
	id: t.serial("id").primaryKey(),
	propertyCardNo: t.text("property_card_no").notNull().unique(),
	inventoryItemId: t
		.integer("inventory_item_id")
		.references(() => items.id, { onDelete: "set null" }),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	propertyPlantEquipment: t.text("property_plant_equipment"),
	propertyNumber: t.text("property_number"),
	propertyNo: t.text("property_no").notNull(),
	description: t.text("description").notNull(),
	custodian: t.text("custodian").notNull(),
	location: t.text("location").notNull(),
	actionType: t.text("action_type").notNull(),
	referenceDoc: t.text("reference_doc"),
	actionDate: t.timestamp("action_date", { mode: "date" }),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const propertyCardEntries = createTable(
	"property_card_entries",
	t => ({
		propertyCardId: t
			.integer("property_card_id")
			.notNull()
			.references(() => propertyCards.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull(),
		entryDate: t.timestamp("entry_date", { mode: "date" }),
		referenceParNo: t.text("reference_par_no"),
		receiptQty: t.numeric("receipt_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		issueTransferDisposalQty: t
			.numeric("issue_transfer_disposal_qty", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		issueTransferDisposalOfficeOfficer: t.text("issue_transfer_disposal_office_officer"),
		balanceQty: t.numeric("balance_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [primaryKey({ columns: [t.propertyCardId, t.lineNo] })]
)

export const inspectionAndAcceptanceReports = createTable(
	"inspection_and_acceptance_reports",
	t => ({
		id: t.serial("id").primaryKey(),
		iarNo: t.text("iar_no").notNull().unique(),
		purchaseRequestId: t
			.integer("purchase_request_id")
			.references(() => purchaseRequests.id, { onDelete: "set null" }),
		purchaseRequestRef: t.text("purchase_request_ref"),
		poNo: t.text("po_no").notNull(),
		supplier: t.text("supplier").notNull(),
		entityName: t.text("entity_name"),
		fundCluster: t.text("fund_cluster"),
		invoiceNo: t.text("invoice_no"),
		iarDate: t.timestamp("iar_date", { mode: "date" }),
		deliveryDate: t.timestamp("delivery_date", { mode: "date" }),
		responsibilityCenterCode: t.text("responsibility_center_code"),
		dateReceived: t.timestamp("date_received", { mode: "date" }),
		isComplete: t.boolean("is_complete").default(true),
		remarks: t.text("remarks"),
		status: t.text("status").notNull().default("Draft"),
		inspectedById: t.text("inspected_by_id").references(() => users.id, { onDelete: "set null" }),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	})
)

export const inspectionAndAcceptanceReportItems = createTable(
	"inspection_and_acceptance_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		inspectionAndAcceptanceReportId: t
			.integer("inspection_and_acceptance_report_id")
			.notNull()
			.references(() => inspectionAndAcceptanceReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		itemId: t.integer("item_id").references(() => items.id, { onDelete: "set null" }),
		stockNo: t.text("stock_no"),
		description: t.text("description").notNull(),
		unit: t.text("unit"),
		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		receivedQty: t.numeric("received_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		rejectedQty: t.numeric("rejected_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		batchNo: t.text("batch_no"),
		manufacturingDate: t.timestamp("manufacturing_date", { mode: "date" }),
		expiryDate: t.timestamp("expiry_date", { mode: "date" }),
		warehouseLocation: t.text("warehouse_location"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("iar_items_iar_idx").on(t.inspectionAndAcceptanceReportId),
		index("iar_items_line_idx").on(t.inspectionAndAcceptanceReportId, t.lineNo),
	]
)

export const inventoryCustodianSlips = createTable("inventory_custodian_slips", t => ({
	id: t.serial("id").primaryKey(),
	icsNo: t.text("ics_no").notNull().unique(),
	purchaseRequestRef: t.text("purchase_request_ref"),
	pickingStrategy: t.text("picking_strategy"),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	unit: t.text("unit"),
	amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
	totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
	description: t.text("description"),
	inventoryItemNo: t.text("inventory_item_no"),
	estimatedUsefulLife: t.text("estimated_useful_life"),
	custodian: t.text("custodian").notNull(),
	office: t.text("office").notNull(),
	quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
	unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
	custodyDate: t.timestamp("custody_date", { mode: "date" }),
	classification: t.text("classification"),
	sourceAcquisition: t.text("source_acquisition"),
	registryRef: t.text("registry_ref"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const propertyAcknowledgementReceipts = createTable(
	"property_acknowledgement_receipts",
	t => ({
		id: t.serial("id").primaryKey(),
		parNo: t.text("par_no").notNull().unique(),
		purchaseRequestRef: t.text("purchase_request_ref"),
		pickingStrategy: t.text("picking_strategy"),
		entityName: t.text("entity_name"),
		fundCluster: t.text("fund_cluster"),
		unit: t.text("unit"),
		dateApproved: t.timestamp("date_approved", { mode: "date" }),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		propertyNo: t.text("property_no").notNull(),
		description: t.text("description").notNull(),
		accountableOfficer: t.text("accountable_officer").notNull(),
		issuingOffice: t.text("issuing_office").notNull(),
		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		availableQty: t.numeric("available_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		issuedDate: t.timestamp("issued_date", { mode: "date" }),
		sourceDoc: t.text("source_doc"),
		status: t.text("status").notNull().default("Draft"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	})
)

export const propertyAcknowledgementReceiptItems = createTable(
	"property_acknowledgement_receipt_items",
	t => ({
		id: t.serial("id").primaryKey(),
		parId: t
			.integer("par_id")
			.notNull()
			.references(() => propertyAcknowledgementReceipts.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		unit: t.text("unit"),
		description: t.text("description").notNull(),
		propertyNumber: t.text("property_number"),
		dateApproved: t.timestamp("date_approved", { mode: "date" }),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("par_items_par_idx").on(t.parId), index("par_items_line_idx").on(t.parId, t.lineNo)]
)

export const reportOfSuppliesAndMaterialsIssued = createTable(
	"report_of_supplies_and_materials_issued",
	t => ({
		id: t.serial("id").primaryKey(),
		rsmiNo: t.text("rsmi_no").notNull().unique(),
		entityName: t.text("entity_name"),
		serialNo: t.text("serial_no"),
		reportDate: t.timestamp("report_date", { mode: "date" }),
		period: t.text("period").notNull(),
		office: t.text("office").notNull(),
		itemCategory: t.text("item_category").notNull(),
		totalIssuedQty: t
			.numeric("total_issued_qty", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		totalIssuedValue: t
			.numeric("total_issued_value", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		fundCluster: t.text("fund_cluster"),
		status: t.text("status").notNull().default("Draft"),
		supplyCustodianName: t.text("supply_custodian_name"),
		accountingStaffName: t.text("accounting_staff_name"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	})
)

export const rsmiLines = createTable(
	"rsmi_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		rsmiId: t
			.integer("rsmi_id")
			.notNull()
			.references(() => reportOfSuppliesAndMaterialsIssued.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		risNo: t.text("ris_no"),
		responsibilityCenterCode: t.text("responsibility_center_code"),
		stockNo: t.text("stock_no"),
		item: t.text("item"),
		unit: t.text("unit"),
		quantityIssued: t
			.numeric("quantity_issued", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rsmi_lines_rsmi_idx").on(t.rsmiId),
		index("rsmi_lines_line_idx").on(t.rsmiId, t.lineNo),
	]
)

export const rsmiRecapitulationSupplyRows = createTable(
	"rsmi_recapitulation_supply_rows",
	t => ({
		id: t.serial("id").primaryKey(),
		rsmiId: t
			.integer("rsmi_id")
			.notNull()
			.references(() => reportOfSuppliesAndMaterialsIssued.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		stockNo: t.text("stock_no"),
		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rsmi_recap_supply_rsmi_idx").on(t.rsmiId),
		index("rsmi_recap_supply_line_idx").on(t.rsmiId, t.lineNo),
	]
)

export const rsmiRecapitulationAccountingRows = createTable(
	"rsmi_recapitulation_accounting_rows",
	t => ({
		id: t.serial("id").primaryKey(),
		rsmiId: t
			.integer("rsmi_id")
			.notNull()
			.references(() => reportOfSuppliesAndMaterialsIssued.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		uacsObjectCode: t.text("uacs_object_code"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rsmi_recap_accounting_rsmi_idx").on(t.rsmiId),
		index("rsmi_recap_accounting_line_idx").on(t.rsmiId, t.lineNo),
	]
)

export const wasteMaterialReports = createTable("waste_material_reports", t => ({
	id: t.serial("id").primaryKey(),
	wmrNo: t.text("wmr_no").notNull().unique(),
	schoolStorageName: t.text("school_storage_name"),
	reportDate: t.timestamp("report_date", { mode: "date" }),
	sourceProcess: t.text("source_process").notNull(),
	wasteType: t.text("waste_type").notNull(),
	quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
	assessedValue: t.numeric("assessed_value", { precision: 14, scale: 2 }).notNull().default("0"),
	disposition: t.text("disposition").notNull(),
	referenceDoc: t.text("reference_doc"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const wasteMaterialReportItems = createTable(
	"waste_material_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		wasteMaterialReportId: t
			.integer("waste_material_report_id")
			.notNull()
			.references(() => wasteMaterialReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		item: t.text("item").notNull(),
		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		description: t.text("description"),
		recordOfSales: t.text("record_of_sales"),
		officialReceiptNo: t.text("official_receipt_no"),
		saleDate: t.timestamp("sale_date", { mode: "date" }),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("wmr_items_report_idx").on(t.wasteMaterialReportId),
		index("wmr_items_line_idx").on(t.wasteMaterialReportId, t.lineNo),
	]
)

export const rlsddpReports = createTable("rlsddp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rlsddpNo: t.text("rlsddp_no").notNull().unique(),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	departmentOffice: t.text("department_office"),
	designation: t.text("designation"),
	policeNotified: t.text("police_notified"),
	policeNotifiedDate: t.timestamp("police_notified_date", { mode: "date" }),
	rlsddpDate: t.timestamp("rlsddp_date", { mode: "date" }),
	parNo: t.text("par_no"),
	parDate: t.timestamp("par_date", { mode: "date" }),
	statusOfProperty: t.text("status_of_property"),
	circumstance: t.text("circumstance"),
	accountableOfficerSignature: t.text("accountable_officer_signature"),
	governmentIssuedId: t.text("government_issued_id"),
	idNo: t.text("id_no"),
	dateIssued: t.timestamp("date_issued", { mode: "date" }),
	immediateSupervisorSignature: t.text("immediate_supervisor_signature"),
	immediateSupervisorDate: t.timestamp("immediate_supervisor_date", { mode: "date" }),
	docNo: t.text("doc_no"),
	pageNo: t.text("page_no"),
	bookNo: t.text("book_no"),
	notaryPublic: t.text("notary_public"),
	incidentType: t.text("incident_type").notNull(),
	propertyNo: t.text("property_no").notNull(),
	propertyName: t.text("property_name").notNull(),
	description: t.text("description"),
	acquisitionCost: t
		.numeric("acquisition_cost", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	incidentDate: t.timestamp("incident_date", { mode: "date" }),
	location: t.text("location").notNull(),
	accountableOfficer: t.text("accountable_officer").notNull(),
	narrative: t.text("narrative").notNull(),
	flaggedProperty: t.boolean("flagged_property").notNull().default(false),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rlsddpAttachments = createTable(
	"rlsddp_attachments",
	t => ({
		id: t.serial("id").primaryKey(),
		rlsddpReportId: t
			.integer("rlsddp_report_id")
			.notNull()
			.references(() => rlsddpReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		fileName: t.text("file_name").notNull(),
		fileUrl: t.text("file_url"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rlsddp_attachments_report_idx").on(t.rlsddpReportId),
		index("rlsddp_attachments_line_idx").on(t.rlsddpReportId, t.lineNo),
	]
)

export const rlsddspReports = createTable("rlsddsp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rlsddspNo: t.text("rlsddsp_no").notNull().unique(),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	departmentOffice: t.text("department_office"),
	accountableOfficer: t.text("accountable_officer"),
	designation: t.text("designation"),
	policeNotified: t.text("police_notified"),
	policeStation: t.text("police_station"),
	policeNotifiedDate: t.timestamp("police_notified_date", { mode: "date" }),
	rlsddspDate: t.timestamp("rlsddsp_date", { mode: "date" }),
	icsNo: t.text("ics_no"),
	icsDate: t.timestamp("ics_date", { mode: "date" }),
	statusOfProperty: t.text("status_of_property"),
	propertyNo: t.text("property_no"),
	description: t.text("description"),
	acquisitionCost: t
		.numeric("acquisition_cost", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	circumstances: t.text("circumstances"),
	accountableOfficerSignature: t.text("accountable_officer_signature"),
	accountableOfficerDate: t.timestamp("accountable_officer_date", { mode: "date" }),
	governmentIssuedId: t.text("government_issued_id"),
	idNo: t.text("id_no"),
	idDateIssued: t.timestamp("id_date_issued", { mode: "date" }),
	immediateSupervisorSignature: t.text("immediate_supervisor_signature"),
	immediateSupervisorDate: t.timestamp("immediate_supervisor_date", { mode: "date" }),
	swornDate: t.timestamp("sworn_date", { mode: "date" }),
	docNo: t.text("doc_no"),
	pageNo: t.text("page_no"),
	bookNo: t.text("book_no"),

	seriesOf: t.text("series_of"),
	notaryPublic: t.text("notary_public"),
	incidentType: t.text("incident_type").notNull(),
	incidentDate: t.timestamp("incident_date", { mode: "date" }),
	custodian: t.text("custodian").notNull(),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name"),
	quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
	narrative: t.text("narrative").notNull(),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rlsddspAttachments = createTable(
	"rlsddsp_attachments",
	t => ({
		id: t.serial("id").primaryKey(),
		rlsddspReportId: t
			.integer("rlsddsp_report_id")
			.notNull()
			.references(() => rlsddspReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		fileName: t.text("file_name").notNull(),
		fileUrl: t.text("file_url"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rlsddsp_attachments_report_idx").on(t.rlsddspReportId),
		index("rlsddsp_attachments_line_idx").on(t.rlsddspReportId, t.lineNo),
	]
)

export const propertyTransferReports = createTable("property_transfer_reports", t => ({
	id: t.serial("id").primaryKey(),
	ptrNo: t.text("ptr_no").notNull().unique(),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	fromAccountableOfficerAgencyFundCluster: t.text("from_accountable_officer_agency_fund_cluster"),
	toAccountableOfficerAgencyFundCluster: t.text("to_accountable_officer_agency_fund_cluster"),
	ptrDate: t.timestamp("ptr_date", { mode: "date" }),
	transferType: t.text("transfer_type"),
	othersSpecify: t.text("others_specify"),
	reasonForTransfer: t.text("reason_for_transfer"),
	approvedBySig: t.text("approved_by_sig"),
	approvedByName: t.text("approved_by_name"),
	approvedByDesignation: t.text("approved_by_designation"),
	approvedByDate: t.timestamp("approved_by_date", { mode: "date" }),
	releasedIssuedBySig: t.text("released_issued_by_sig"),
	releasedIssuedByName: t.text("released_issued_by_name"),
	releasedIssuedByDesignation: t.text("released_issued_by_designation"),
	releasedIssuedByDate: t.timestamp("released_issued_by_date", { mode: "date" }),
	receivedBySig: t.text("received_by_sig"),
	receivedByName: t.text("received_by_name"),
	receivedByDesignation: t.text("received_by_designation"),
	receivedByDate: t.timestamp("received_by_date", { mode: "date" }),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const propertyTransferReportItems = createTable(
	"property_transfer_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		ptrId: t
			.integer("ptr_id")
			.notNull()
			.references(() => propertyTransferReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		dateAcquired: t.timestamp("date_acquired", { mode: "date" }),
		propertyNo: t.text("property_no"),
		description: t.text("description"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		conditionOfPpe: t.text("condition_of_ppe"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("ptr_items_ptr_idx").on(t.ptrId), index("ptr_items_line_idx").on(t.ptrId, t.lineNo)]
)

export const rpciReports = createTable("rpci_reports", t => ({
	id: t.serial("id").primaryKey(),
	rpciNo: t.text("rpci_no").notNull().unique(),
	asAtDate: t.timestamp("as_at_date", { mode: "date" }),
	nameOfSchool: t.text("name_of_school"),
	schoolIdNo: t.text("school_id_no"),
	nameOfAccountableOfficer: t.text("name_of_accountable_officer"),
	officialDesignation: t.text("official_designation"),
	entityName: t.text("entity_name"),
	uacsObjectCode: t.text("uacs_object_code"),
	typeOfInventory: t.text("type_of_inventory"),
	stockNo: t.text("stock_no"),
	unitOfMeasure: t.text("unit_of_measure"),
	balancePerCard: t.numeric("balance_per_card", { precision: 14, scale: 2 }).notNull().default("0"),
	unitValue: t.numeric("unit_value", { precision: 14, scale: 2 }).notNull().default("0"),
	onHandPerCount: t
		.numeric("on_hand_per_count", { precision: 14, scale: 2 })
		.notNull()
		.default("0"),
	shortageOverage: t
		.numeric("shortage_overage", { precision: 14, scale: 2 })
		.notNull()
		.default("0"),
	remarks: t.text("remarks"),
	period: t.text("period").notNull(),
	fundCluster: t.text("fund_cluster").notNull(),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	warehouse: t.text("warehouse").notNull(),
	cardQty: t.numeric("card_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	physicalQty: t.numeric("physical_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	explanation: t.text("explanation"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rpciReportLines = createTable(
	"rpci_report_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		rpciReportId: t
			.integer("rpci_report_id")
			.notNull()
			.references(() => rpciReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		article: t.text("article"),
		description: t.text("description"),
		stockNo: t.text("stock_no"),
		unitOfMeasure: t.text("unit_of_measure"),
		balancePerCard: t
			.numeric("balance_per_card", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		unitValue: t.numeric("unit_value", { precision: 14, scale: 2 }).notNull().default("0"),
		onHandPerCount: t
			.numeric("on_hand_per_count", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		shortageOverage: t
			.numeric("shortage_overage", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rpci_lines_report_idx").on(t.rpciReportId),
		index("rpci_lines_line_idx").on(t.rpciReportId, t.lineNo),
	]
)

export const iirupReports = createTable("iirup_reports", t => ({
	id: t.serial("id").primaryKey(),
	iirupNo: t.text("iirup_no").notNull().unique(),
	asAt: t.timestamp("as_at", { mode: "date" }),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	nameOfAccountableOfficer: t.text("name_of_accountable_officer"),
	designation: t.text("designation"),
	station: t.text("station"),
	disposal: t.text("disposal"),
	sale: t.text("sale"),
	transfer: t.text("transfer"),
	destruction: t.text("destruction"),
	othersSpecify: t.text("others_specify"),
	total: t.numeric("total", { precision: 16, scale: 2 }).notNull().default("0"),
	appraisedValue: t.numeric("appraised_value", { precision: 16, scale: 2 }).notNull().default("0"),
	recordOfSalesOrNo: t.text("record_of_sales_or_no"),
	recordOfSalesAmount: t
		.numeric("record_of_sales_amount", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	accountableOfficerSignatory: t.text("accountable_officer_signatory"),
	authorizedOfficialSignatory: t.text("authorized_official_signatory"),
	accountableOfficerDesignationFooter: t.text("accountable_officer_designation_footer"),
	authorizedOfficialDesignation: t.text("authorized_official_designation"),
	inspectionOfficerSignatory: t.text("inspection_officer_signatory"),
	witnessSignatory: t.text("witness_signatory"),
	witnessDispositionDay: t.text("witness_disposition_day"),
	witnessDispositionMonth: t.text("witness_disposition_month"),
	propertyNo: t.text("property_no").notNull(),
	description: t.text("description").notNull(),
	condition: t.text("condition").notNull(),
	recommendedDisposition: t.text("recommended_disposition").notNull(),
	inspectionDate: t.timestamp("inspection_date", { mode: "date" }),
	committeeLead: t.text("committee_lead").notNull(),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const iirupReportItems = createTable(
	"iirup_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		iirupReportId: t
			.integer("iirup_report_id")
			.notNull()
			.references(() => iirupReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		inventory: t.text("inventory"),
		dateAcquired: t.timestamp("date_acquired", { mode: "date" }),
		particularsArticles: t.text("particulars_articles"),
		propertyNo: t.text("property_no"),
		qty: t.numeric("qty", { precision: 14, scale: 2 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		accumulatedDepreciation: t
			.numeric("accumulated_depreciation", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		carryingAmount: t
			.numeric("carrying_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("iirup_items_report_idx").on(t.iirupReportId),
		index("iirup_items_line_idx").on(t.iirupReportId, t.lineNo),
	]
)

export const compileReports = createTable("compile_reports", t => ({
	id: t.serial("id").primaryKey(),
	compileNo: t.text("compile_no").notNull().unique(),
	period: t.text("period").notNull(),
	fundCluster: t.text("fund_cluster").notNull(),
	packageName: t.text("package_name").notNull(),
	requiredReportsApproved: t.integer("required_reports_approved").notNull().default(0),
	packageReadiness: t.text("package_readiness").notNull().default("Draft"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const ppelcReports = createTable("ppelc_reports", t => ({
	id: t.serial("id").primaryKey(),
	ppelcNo: t.text("ppelc_no").notNull().unique(),
	inventoryItemId: t
		.integer("inventory_item_id")
		.references(() => items.id, { onDelete: "set null" }),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	propertyPlantEquipment: t.text("property_plant_equipment"),
	description: t.text("description"),
	objectAccountCode: t.text("object_account_code"),
	estimatedUsefulLife: t.text("estimated_useful_life"),
	rateOfDepreciation: t.text("rate_of_depreciation"),
	period: t.text("period").notNull(),
	assetClass: t.text("asset_class").notNull(),
	beginningBalance: t
		.numeric("beginning_balance", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	additions: t.numeric("additions", { precision: 16, scale: 2 }).notNull().default("0"),
	deductions: t.numeric("deductions", { precision: 16, scale: 2 }).notNull().default("0"),
	endingBalance: t.numeric("ending_balance", { precision: 16, scale: 2 }).notNull().default("0"),
	status: t.text("status").notNull().default("Draft"),
	preparedById: t.text("prepared_by_id").references(() => users.id, { onDelete: "set null" }),
	certifiedById: t.text("certified_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const ppelcEntries = createTable(
	"ppelc_entries",
	t => ({
		id: t.serial("id").primaryKey(),
		ppelcId: t
			.integer("ppelc_id")
			.notNull()
			.references(() => ppelcReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		entryDate: t.timestamp("entry_date", { mode: "date" }),
		reference: t.text("reference"),
		qty: t.numeric("qty", { precision: 14, scale: 2 }).notNull().default("0"),
		receiptQty: t.numeric("receipt_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		accumulatedDepreciation: t
			.numeric("accumulated_depreciation", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		accumulatedImpairmentLosses: t
			.numeric("accumulated_impairment_losses", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		adjustmentsIssuesTransfer: t.text("adjustments_issues_transfer"),
		adjustedCost: t.numeric("adjusted_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		repairHistory: t.text("repair_history"),
		natureOfRepair: t.text("nature_of_repair"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ppelc_entries_report_idx").on(t.ppelcId),
		index("ppelc_entries_line_idx").on(t.ppelcId, t.lineNo),
	]
)

export const rpcppeReports = createTable("rpcppe_reports", t => ({
	id: t.serial("id").primaryKey(),
	rpcppeNo: t.text("rpcppe_no").notNull().unique(),
	typeOfPropertyPlantEquipment: t.text("type_of_property_plant_equipment"),
	fundCluster: t.text("fund_cluster"),
	nameOfAccountableOfficer: t.text("name_of_accountable_officer"),
	officialDesignation: t.text("official_designation"),
	entityName: t.text("entity_name"),
	dateOfAssumption: t.timestamp("date_of_assumption", { mode: "date" }),
	inventoryCommitteeSignature: t.text("inventory_committee_signature"),
	headOfAgencySignature: t.text("head_of_agency_signature"),
	coaRepresentativeSignature: t.text("coa_representative_signature"),
	year: t.text("year").notNull(),
	propertyNo: t.text("property_no").notNull(),
	assetName: t.text("asset_name").notNull(),
	propertyType: t.text("property_type").notNull(),
	custodian: t.text("custodian").notNull(),
	recordQty: t.numeric("record_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	physicalQty: t.numeric("physical_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	condition: t.text("condition").notNull(),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rpcppeLines = createTable(
	"rpcppe_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		rpcppeId: t
			.integer("rpcppe_id")
			.notNull()
			.references(() => rpcppeReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		article: t.text("article"),
		description: t.text("description"),
		propertyNumber: t.text("property_number"),
		unitOfMeasure: t.text("unit_of_measure"),
		unitValue: t.numeric("unit_value", { precision: 14, scale: 2 }).notNull().default("0"),
		quantityPerPropertyCard: t
			.numeric("quantity_per_property_card", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		quantityPerPhysicalCount: t
			.numeric("quantity_per_physical_count", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		shortageOverageQuantity: t
			.numeric("shortage_overage_quantity", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		shortageOverageValue: t
			.numeric("shortage_overage_value", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rpcppe_lines_report_idx").on(t.rpcppeId),
		index("rpcppe_lines_line_idx").on(t.rpcppeId, t.lineNo),
	]
)

export const spcReports = createTable("spc_reports", t => ({
	id: t.serial("id").primaryKey(),
	spcNo: t.text("spc_no").notNull().unique(),
	inventoryItemId: t
		.integer("inventory_item_id")
		.references(() => items.id, { onDelete: "set null" }),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	semiExpendableProperty: t.text("semi_expendable_property"),
	semiExpendablePropertyNumber: t.text("semi_expendable_property_number"),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	description: t.text("description"),
	warehouse: t.text("warehouse").notNull(),
	stockNo: t.text("stock_no"),
	unit: t.text("unit"),
	unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
	onHandQty: t.numeric("on_hand_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const spcEntries = createTable(
	"spc_entries",
	t => ({
		id: t.serial("id").primaryKey(),
		spcId: t
			.integer("spc_id")
			.notNull()
			.references(() => spcReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		entryDate: t.timestamp("entry_date", { mode: "date" }),
		reference: t.text("reference"),
		receiptQty: t.numeric("receipt_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		receiptUnitCost: t
			.numeric("receipt_unit_cost", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		receiptTotalCost: t
			.numeric("receipt_total_cost", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		itemNo: t.text("item_no"),
		issueTransferDisposalQty: t
			.numeric("issue_transfer_disposal_qty", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		issueTransferDisposalOfficeOfficer: t.text("issue_transfer_disposal_office_officer"),
		balanceQty: t.numeric("balance_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("spc_entries_report_idx").on(t.spcId),
		index("spc_entries_line_idx").on(t.spcId, t.lineNo),
	]
)

export const splcReports = createTable("splc_reports", t => ({
	id: t.serial("id").primaryKey(),
	splcNo: t.text("splc_no").notNull().unique(),
	inventoryItemId: t
		.integer("inventory_item_id")
		.references(() => items.id, { onDelete: "set null" }),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	semiExpendableProperty: t.text("semi_expendable_property"),
	uacsObjectCode: t.text("uacs_object_code"),
	repairHistory: t.text("repair_history"),
	propertyNo: t.text("property_no").notNull(),
	description: t.text("description").notNull(),
	location: t.text("location").notNull(),
	custodian: t.text("custodian").notNull(),
	acquisitionCost: t
		.numeric("acquisition_cost", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	accumulatedDepreciation: t
		.numeric("accumulated_depreciation", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	bookValue: t.numeric("book_value", { precision: 16, scale: 2 }).notNull().default("0"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const splcEntries = createTable(
	"splc_entries",
	t => ({
		id: t.serial("id").primaryKey(),
		splcId: t
			.integer("splc_id")
			.notNull()
			.references(() => splcReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		entryDate: t.timestamp("entry_date", { mode: "date" }),
		reference: t.text("reference"),
		receiptQty: t.numeric("receipt_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		issuesTransfersAdjustments: t.text("issues_transfers_adjustments"),
		accumulatedImpairmentLosses: t
			.numeric("accumulated_impairment_losses", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		adjustedCost: t.numeric("adjusted_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		natureOfRepair: t.text("nature_of_repair"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("splc_entries_report_idx").on(t.splcId),
		index("splc_entries_line_idx").on(t.splcId, t.lineNo),
	]
)

export const regSpiReports = createTable("reg_spi_reports", t => ({
	id: t.serial("id").primaryKey(),
	regSpiNo: t.text("reg_spi_no").notNull().unique(),
	entityName: t.text("entity_name"),
	semiExpendableProperty: t.text("semi_expendable_property"),
	fundCluster: t.text("fund_cluster"),
	sheetNumber: t.text("sheet_number"),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	stockNo: t.text("stock_no"),
	unit: t.text("unit"),
	quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
	unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
	totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const regSpiEntries = createTable(
	"reg_spi_entries",
	t => ({
		id: t.serial("id").primaryKey(),
		regSpiId: t
			.integer("reg_spi_id")
			.notNull()
			.references(() => regSpiReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		entryDate: t.timestamp("entry_date", { mode: "date" }),
		reference: t.text("reference"),
		iicRrspNo: t.text("iic_rrsp_no"),
		semiExpendablePropertyNo: t.text("semi_expendable_property_no"),
		itemDescription: t.text("item_description"),
		estimatedUsefulLife: t.text("estimated_useful_life"),
		issuedQty: t.numeric("issued_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		issuedOfficeOfficer: t.text("issued_office_officer"),
		returnedQty: t.numeric("returned_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		returnedOfficeOfficer: t.text("returned_office_officer"),
		reissuedQty: t.numeric("reissued_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		reissuedOfficeOfficer: t.text("reissued_office_officer"),
		disposedQty: t.numeric("disposed_qty", { precision: 14, scale: 2 }).notNull().default("0"),
		balance: t.numeric("balance", { precision: 14, scale: 2 }).notNull().default("0"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("regspi_entries_report_idx").on(t.regSpiId),
		index("regspi_entries_line_idx").on(t.regSpiId, t.lineNo),
	]
)

export const itrReports = createTable("itr_reports", t => ({
	id: t.serial("id").primaryKey(),
	itrNo: t.text("itr_no").notNull().unique(),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	fromAccountableOfficerAgencyFundCluster: t.text("from_accountable_officer_agency_fund_cluster"),
	toAccountableOfficerAgencyFundCluster: t.text("to_accountable_officer_agency_fund_cluster"),
	transferType: t.text("transfer_type"),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	fromLocation: t.text("from_location").notNull(),
	toLocation: t.text("to_location").notNull(),
	transferQty: t.numeric("transfer_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	transferDate: t.timestamp("transfer_date", { mode: "date" }),
	reason: t.text("reason"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const itrReportItems = createTable(
	"itr_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		itrReportId: t
			.integer("itr_report_id")
			.notNull()
			.references(() => itrReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		dateAcquired: t.timestamp("date_acquired", { mode: "date" }),
		itemNo: t.text("item_no"),
		icsNo: t.text("ics_no"),
		icsDate: t.timestamp("ics_date", { mode: "date" }),
		description: t.text("description"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		conditionOfInventory: t.text("condition_of_inventory"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("itr_items_report_idx").on(t.itrReportId),
		index("itr_items_line_idx").on(t.itrReportId, t.lineNo),
	]
)

export const rrspReports = createTable("rrsp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rrspNo: t.text("rrsp_no").notNull().unique(),
	entityName: t.text("entity_name"),
	reportDate: t.timestamp("report_date", { mode: "date" }),
	returnedBy: t.text("returned_by"),
	returnedDate: t.timestamp("returned_date", { mode: "date" }),
	receivedBy: t.text("received_by"),
	receivedDate: t.timestamp("received_date", { mode: "date" }),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	receivedQty: t.numeric("received_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	inspectedQty: t.numeric("inspected_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	acceptedQty: t.numeric("accepted_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	rejectedQty: t.numeric("rejected_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	inspectionDate: t.timestamp("inspection_date", { mode: "date" }),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rrspReportItems = createTable(
	"rrsp_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		rrspReportId: t
			.integer("rrsp_report_id")
			.notNull()
			.references(() => rrspReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		itemDescription: t.text("item_description"),
		quantity: t.numeric("quantity", { precision: 14, scale: 2 }).notNull().default("0"),
		icsNo: t.text("ics_no"),
		endUser: t.text("end_user"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rrsp_items_report_idx").on(t.rrspReportId),
		index("rrsp_items_line_idx").on(t.rrspReportId, t.lineNo),
	]
)

export const rspiReports = createTable("rspi_reports", t => ({
	id: t.serial("id").primaryKey(),
	rspiNo: t.text("rspi_no").notNull().unique(),
	entityName: t.text("entity_name"),
	fundCluster: t.text("fund_cluster"),
	serialNo: t.text("serial_no"),
	reportDate: t.timestamp("report_date", { mode: "date" }),
	certifiedBy: t.text("certified_by"),
	postedBy: t.text("posted_by"),
	certificationDate: t.timestamp("certification_date", { mode: "date" }),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	beginningQty: t.numeric("beginning_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	receivedQty: t.numeric("received_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	issuedQty: t.numeric("issued_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	endingQty: t.numeric("ending_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	period: t.text("period").notNull(),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rspiLines = createTable(
	"rspi_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		rspiId: t
			.integer("rspi_id")
			.notNull()
			.references(() => rspiReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		icsNo: t.text("ics_no"),
		responsibilityCenterCode: t.text("responsibility_center_code"),
		semiExpendablePropertyNo: t.text("semi_expendable_property_no"),
		itemDescription: t.text("item_description"),
		unit: t.text("unit"),
		quantityIssued: t
			.numeric("quantity_issued", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rspi_lines_report_idx").on(t.rspiId),
		index("rspi_lines_line_idx").on(t.rspiId, t.lineNo),
	]
)

export const rpcspReports = createTable("rpcsp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rpcspNo: t.text("rpcsp_no").notNull().unique(),
	forWhich: t.text("for_which"),
	nameOfAccountableOfficer: t.text("name_of_accountable_officer"),
	officialDesignation: t.text("official_designation"),
	entityName: t.text("entity_name"),
	dateOfAssumption: t.timestamp("date_of_assumption", { mode: "date" }),
	certifiedCorrectBy: t.text("certified_correct_by"),
	approvedBy: t.text("approved_by"),
	verifiedBy: t.text("verified_by"),
	period: t.text("period").notNull(),
	fundCluster: t.text("fund_cluster").notNull(),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
	cardQty: t.numeric("card_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	physicalQty: t.numeric("physical_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	explanation: t.text("explanation"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rpcspLines = createTable(
	"rpcsp_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		rpcspId: t
			.integer("rpcsp_id")
			.notNull()
			.references(() => rpcspReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		article: t.text("article"),
		description: t.text("description"),
		semiExpendablePropertyNo: t.text("semi_expendable_property_no"),
		unitOfMeasure: t.text("unit_of_measure"),
		unitValue: t.numeric("unit_value", { precision: 14, scale: 2 }).notNull().default("0"),
		balancePerCardQty: t
			.numeric("balance_per_card_qty", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		onHandPerCardQty: t
			.numeric("on_hand_per_card_qty", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		shortageOverageQty: t
			.numeric("shortage_overage_qty", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		shortageOverageValue: t
			.numeric("shortage_overage_value", { precision: 14, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("rpcsp_lines_report_idx").on(t.rpcspId),
		index("rpcsp_lines_line_idx").on(t.rpcspId, t.lineNo),
	]
)

export const iiruspReports = createTable("iirusp_reports", t => ({
	id: t.serial("id").primaryKey(),
	iiruspNo: t.text("iirusp_no").notNull().unique(),
	entityName: t.text("entity_name"),
	nameOfAccountableOfficer: t.text("name_of_accountable_officer"),
	designation: t.text("designation"),
	station: t.text("station"),
	fundCluster: t.text("fund_cluster"),
	disposal: t.text("disposal"),
	sale: t.text("sale"),
	transfer: t.text("transfer"),
	destruction: t.text("destruction"),
	others: t.text("others"),
	total: t.numeric("total", { precision: 16, scale: 2 }).notNull().default("0"),
	appraisedValue: t.numeric("appraised_value", { precision: 16, scale: 2 }).notNull().default("0"),
	recordOfSalesOrNo: t.text("record_of_sales_or_no"),
	recordOfSalesAmount: t
		.numeric("record_of_sales_amount", { precision: 16, scale: 2 })
		.notNull()
		.default("0"),
	propertyNo: t.text("property_no").notNull(),
	description: t.text("description").notNull(),
	condition: t.text("condition").notNull(),
	recommendedDisposition: t.text("recommended_disposition").notNull(),
	inspectionDate: t.timestamp("inspection_date", { mode: "date" }),
	committeeLead: t.text("committee_lead").notNull(),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const iiruspReportItems = createTable(
	"iirusp_report_items",
	t => ({
		id: t.serial("id").primaryKey(),
		iiruspReportId: t
			.integer("iirusp_report_id")
			.notNull()
			.references(() => iiruspReports.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		inventory: t.text("inventory"),
		dateAcquired: t.timestamp("date_acquired", { mode: "date" }),
		particularsArticles: t.text("particulars_articles"),
		propertyNo: t.text("property_no"),
		qty: t.numeric("qty", { precision: 14, scale: 2 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
		totalCost: t.numeric("total_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		accumulatedDepreciation: t
			.numeric("accumulated_depreciation", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		accumulatedImpairmentLosses: t
			.numeric("accumulated_impairment_losses", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		carryingAmount: t
			.numeric("carrying_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("iirusp_items_report_idx").on(t.iiruspReportId),
		index("iirusp_items_line_idx").on(t.iiruspReportId, t.lineNo),
	]
)

// ============================================================================
// SUPPLIERS DIRECTORY
// ============================================================================

export const suppliers = createTable("suppliers", t => ({
	id: t.serial("id").primaryKey(),
	name: t.text("name").notNull(),
	tin: t.text("tin"),
	philgepsNo: t.text("philgeps_no"),
	address: t.text("address"),
	contactPerson: t.text("contact_person"),
	contactNo: t.text("contact_no"),
	email: t.text("email"),
	category: t.text("category"),
	status: t.text("status").notNull().default("Active"),
	notes: t.text("notes"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

// ============================================================================
// RELATIONS
// ============================================================================

export const relations = defineRelations(
	{
		departments,
		buildings,
		offices,
		users,
		userEsigns,
		sessions,
		accounts,
		todos,
		twoFactors,
		gamPageCollections,
		gamActivityLogs,
	},
	r => ({
		departments: {
			offices: r.many.offices(),
		},
		buildings: {
			offices: r.many.offices(),
		},
		offices: {
			department: r.one.departments({ from: r.offices.departmentId, to: r.departments.id }),
			building: r.one.buildings({ from: r.offices.buildingId, to: r.buildings.id }),
			users: r.many.users(),
		},
		users: {
			office: r.one.offices({ from: r.users.officeId, to: r.offices.id }),
			esign: r.one.userEsigns({ from: r.users.id, to: r.userEsigns.userId }),
			sessions: r.many.sessions(),
			accounts: r.many.accounts(),
			twoFactors: r.many.twoFactors(),
			todos: r.many.todos(),
			gamCollections: r.many.gamPageCollections(),
			gamActivities: r.many.gamActivityLogs(),
		},
		userEsigns: {
			user: r.one.users({ from: r.userEsigns.userId, to: r.users.id }),
		},
		sessions: {
			user: r.one.users({ from: r.sessions.userId, to: r.users.id }),
		},
		accounts: {
			user: r.one.users({ from: r.accounts.userId, to: r.users.id }),
		},
		twoFactors: {
			user: r.one.users({ from: r.twoFactors.userId, to: r.users.id }),
		},
		todos: {
			author: r.one.users({ from: r.todos.authorId, to: r.users.id }),
		},
		gamPageCollections: {
			updater: r.one.users({ from: r.gamPageCollections.updatedBy, to: r.users.id }),
		},
		gamActivityLogs: {
			actor: r.one.users({ from: r.gamActivityLogs.actorId, to: r.users.id }),
		},
	})
)

// ============================================================================
// SCHEMA
// ============================================================================

export const schema = Object.assign(
	{
		userTypeEnum,
		userRoleEnum,
		itemCategoryEnum,
		lguFmsRecordTypeEnum,
		lguFmsStatusEnum,
		lguFmsQuarterEnum,
		departments,
		buildings,
		offices,
		items,
		inventoryBatches,
		users,
		twoFactors,
		userEsigns,
		sessions,
		accounts,
		verifications,
		todos,
		gamPageCollections,
		gamActivityLogs,
		approvalWorkflows,
		approvalWorkflowSteps,
		documentApprovals,
		documentApprovalSteps,
		financeFiscalYears,
		financeFundSources,
		financeChartAccounts,
		budgetProposalRecords,
		budgetProposalLineItems,
		budgetAllocationRecords,
		budgetAllocationLineItems,
		fundReleaseRecords,
		fundReleaseLineItems,
		revenueCollectionRecords,
		revenueCollectionLineItems,
		expenditureReportRecords,
		expenditureReportLineItems,
		auditReportRecords,
		auditReportLineItems,
		lguFmsRecords,
		lguFmsLineItems,
		purchaseRequests,
		purchaseRequestItems,
		requisitionAndIssueSlips,
		requisitionAndIssueSlipItems,
		stockCards,
		propertyCards,
		propertyCardEntries,
		inspectionAndAcceptanceReports,
		inspectionAndAcceptanceReportItems,
		inventoryCustodianSlips,
		propertyAcknowledgementReceipts,
		propertyAcknowledgementReceiptItems,
		reportOfSuppliesAndMaterialsIssued,
		rsmiLines,
		rsmiRecapitulationSupplyRows,
		rsmiRecapitulationAccountingRows,
		wasteMaterialReports,
		wasteMaterialReportItems,
		rlsddpReports,
		rlsddpAttachments,
		rlsddspReports,
		rlsddspAttachments,
		propertyTransferReports,
		propertyTransferReportItems,
		rpciReports,
		rpciReportLines,
		iirupReports,
		iirupReportItems,
		compileReports,
		ppelcReports,
		ppelcEntries,
		rpcppeReports,
		rpcppeLines,
		spcReports,
		spcEntries,
		splcReports,
		splcEntries,
		regSpiReports,
		regSpiEntries,
		itrReports,
		itrReportItems,
		rrspReports,
		rrspReportItems,
		rspiReports,
		rspiLines,
		rpcspReports,
		rpcspLines,
		iiruspReports,
		iiruspReportItems,
		gamFieldRegistry,
		suppliers,
	},
	relations
)
