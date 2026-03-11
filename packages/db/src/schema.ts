import { defineRelations, sql } from "drizzle-orm"
import { index, pgEnum, primaryKey } from "drizzle-orm/pg-core"

import { createTable } from "./utils/table.js"

// ============================================================================
// ENUMS
// ============================================================================

export const userTypeEnum = pgEnum("user_type", ["SuperAdmin", "Admin", "User", "Head"])

export const userRoleEnum = pgEnum("user_role", [
	"superadmin",
	"accounting",
	"supply",
	"bac",
	"inspection",
	"enduser",
	"president",
	"supplier",
	"asset_manager",
])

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
// USERS / AUTH TABLES
// ============================================================================

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	fullname: t.text("fullname").default(""),
	username: t.text("username").default(""),
	password: t.text("password").default(""),
	position: t.text("position"),
	userType: userTypeEnum("user_type").default("User"),
	role: userRoleEnum("role").default("enduser").notNull(),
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
	userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}))

export const userEsigns = createTable("user_esigns", t => ({
	id: t.serial("id").primaryKey(),
	userId: t.text("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
	esign: t.text("esign").notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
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
		userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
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
	t => [primaryKey({ columns: [t.providerId, t.accountId] }), index("account_user_id_idx").on(t.userId)],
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
	t => [primaryKey({ columns: [t.identifier, t.value] })],
)

export const todos = createTable("todos", t => ({
	id: t.serial("id").primaryKey(),
	title: t.text("title").notNull(),
	completed: t.boolean("completed").notNull().default(false),
	authorId: t.text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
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
		payload: t.jsonb("payload").$type<unknown>().notNull().default(sql`'[]'::jsonb`),
		updatedBy: t.text("updated_by").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		primaryKey({ columns: [t.moduleKey, t.collectionKey] }),
		index("gam_page_collections_module_idx").on(t.moduleKey),
		index("gam_page_collections_updated_idx").on(t.updatedAt),
	],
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
		metadata: t.jsonb("metadata").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gam_activity_logs_module_idx").on(t.moduleKey, t.collectionKey),
		index("gam_activity_logs_created_idx").on(t.createdAt),
	],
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
	],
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
	],
)

export const approvalWorkflowSteps = createTable(
	"approval_workflow_steps",
	t => ({
		id: t.serial("id").primaryKey(),
		workflowId: t.integer("workflow_id").notNull().references(() => approvalWorkflows.id, { onDelete: "cascade" }),
		sequenceNo: t.integer("sequence_no").notNull(),
		approverRole: userRoleEnum("approver_role"),
		approverUserId: t.text("approver_user_id").references(() => users.id, { onDelete: "set null" }),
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
	],
)

export const documentApprovals = createTable(
	"document_approvals",
	t => ({
		id: t.serial("id").primaryKey(),
		documentType: t.text("document_type").notNull(),
		documentNo: t.text("document_no").notNull(),
		documentPk: t.text("document_pk").notNull(),
		workflowId: t.integer("workflow_id").references(() => approvalWorkflows.id, { onDelete: "set null" }),
		currentSequenceNo: t.integer("current_sequence_no").notNull().default(1),
		status: t.text("status").notNull().default("Draft"), // Draft | Submitted | InReview | Approved | Returned | Rejected | Cancelled
		submittedById: t.text("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
		submittedAt: t.timestamp("submitted_at", { mode: "date" }),
		finalApprovedById: t.text("final_approved_by_id").references(() => users.id, { onDelete: "set null" }),
		finalApprovedAt: t.timestamp("final_approved_at", { mode: "date" }),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("document_approvals_type_docno_idx").on(t.documentType, t.documentNo),
		index("document_approvals_status_idx").on(t.status),
	],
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
		approverRole: userRoleEnum("approver_role"),
		approverUserId: t.text("approver_user_id").references(() => users.id, { onDelete: "set null" }),
		status: t.text("status").notNull().default("Pending"), // Pending | Approved | Returned | Rejected | Skipped
		actionAt: t.timestamp("action_at", { mode: "date" }),
		actionRemarks: t.text("action_remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("document_approval_steps_doc_idx").on(t.documentApprovalId),
		index("document_approval_steps_sequence_idx").on(t.documentApprovalId, t.sequenceNo),
	],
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
	items: t.jsonb("items").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const requisitionAndIssueSlips = createTable("requisition_and_issue_slips", t => ({
	id: t.serial("id").primaryKey(),
	risNo: t.text("ris_no").notNull().unique(),
	requestRef: t.text("request_ref"),
	itemName: t.text("item_name").notNull(),
	stockOnHand: t.numeric("stock_on_hand", { precision: 14, scale: 2 }).notNull().default("0"),
	quantityIssued: t.numeric("quantity_issued", { precision: 14, scale: 2 }).notNull().default("0"),
	requisitioner: t.text("requisitioner").notNull(),
	approver: t.text("approver"),
	issueDate: t.timestamp("issue_date", { mode: "date" }),
	status: t.text("status").notNull().default("Draft"),
	officeId: t.text("office_id").references(() => offices.id, { onDelete: "set null" }),
	processedById: t.text("processed_by_id").references(() => users.id, { onDelete: "set null" }),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const stockCards = createTable("stock_cards", t => ({
	id: t.serial("id").primaryKey(),
	stockCardNo: t.text("stock_card_no").notNull().unique(),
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

export const inspectionAndAcceptanceReports = createTable("inspection_and_acceptance_reports", t => ({
	id: t.serial("id").primaryKey(),
	iarNo: t.text("iar_no").notNull().unique(),
	poNo: t.text("po_no").notNull(),
	supplier: t.text("supplier").notNull(),
	deliveryDate: t.timestamp("delivery_date", { mode: "date" }),
	itemName: t.text("item_name").notNull(),
	acceptedQty: t.numeric("accepted_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	rejectedQty: t.numeric("rejected_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	inspectionRemarks: t.text("inspection_remarks"),
	status: t.text("status").notNull().default("Draft"),
	inspectedById: t.text("inspected_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const inventoryCustodianSlips = createTable("inventory_custodian_slips", t => ({
	id: t.serial("id").primaryKey(),
	icsNo: t.text("ics_no").notNull().unique(),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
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

export const propertyAcknowledgementReceipts = createTable("property_acknowledgement_receipts", t => ({
	id: t.serial("id").primaryKey(),
	parNo: t.text("par_no").notNull().unique(),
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
}))

export const reportOfSuppliesAndMaterialsIssued = createTable("report_of_supplies_and_materials_issued", t => ({
	id: t.serial("id").primaryKey(),
	rsmiNo: t.text("rsmi_no").notNull().unique(),
	period: t.text("period").notNull(),
	office: t.text("office").notNull(),
	itemCategory: t.text("item_category").notNull(),
	totalIssuedQty: t.numeric("total_issued_qty", { precision: 14, scale: 2 }).notNull().default("0"),
	totalIssuedValue: t.numeric("total_issued_value", { precision: 14, scale: 2 }).notNull().default("0"),
	fundCluster: t.text("fund_cluster"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const wasteMaterialReports = createTable("waste_material_reports", t => ({
	id: t.serial("id").primaryKey(),
	wmrNo: t.text("wmr_no").notNull().unique(),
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

export const rlsddpReports = createTable("rlsddp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rlsddpNo: t.text("rlsddp_no").notNull().unique(),
	incidentType: t.text("incident_type").notNull(),
	propertyNo: t.text("property_no").notNull(),
	propertyName: t.text("property_name").notNull(),
	incidentDate: t.timestamp("incident_date", { mode: "date" }),
	location: t.text("location").notNull(),
	accountableOfficer: t.text("accountable_officer").notNull(),
	narrative: t.text("narrative").notNull(),
	attachments: t.jsonb("attachments").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
	flaggedProperty: t.boolean("flagged_property").notNull().default(false),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const propertyTransferReports = createTable("property_transfer_reports", t => ({
	id: t.serial("id").primaryKey(),
	ptrNo: t.text("ptr_no").notNull().unique(),
	propertyNo: t.text("property_no").notNull(),
	fromOfficer: t.text("from_officer").notNull(),
	toOfficer: t.text("to_officer").notNull(),
	transferDate: t.timestamp("transfer_date", { mode: "date" }),
	reason: t.text("reason").notNull(),
	sourceDoc: t.text("source_doc"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const iirupReports = createTable("iirup_reports", t => ({
	id: t.serial("id").primaryKey(),
	iirupNo: t.text("iirup_no").notNull().unique(),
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

export const ppelcReports = createTable("ppelc_reports", t => ({
	id: t.serial("id").primaryKey(),
	ppelcNo: t.text("ppelc_no").notNull().unique(),
	period: t.text("period").notNull(),
	assetClass: t.text("asset_class").notNull(),
	beginningBalance: t.numeric("beginning_balance", { precision: 16, scale: 2 }).notNull().default("0"),
	additions: t.numeric("additions", { precision: 16, scale: 2 }).notNull().default("0"),
	deductions: t.numeric("deductions", { precision: 16, scale: 2 }).notNull().default("0"),
	endingBalance: t.numeric("ending_balance", { precision: 16, scale: 2 }).notNull().default("0"),
	status: t.text("status").notNull().default("Draft"),
	preparedById: t.text("prepared_by_id").references(() => users.id, { onDelete: "set null" }),
	certifiedById: t.text("certified_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rpcppeReports = createTable("rpcppe_reports", t => ({
	id: t.serial("id").primaryKey(),
	rpcppeNo: t.text("rpcppe_no").notNull().unique(),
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

export const spcReports = createTable("spc_reports", t => ({
	id: t.serial("id").primaryKey(),
	spcNo: t.text("spc_no").notNull().unique(),
	itemCode: t.text("item_code").notNull(),
	itemName: t.text("item_name").notNull(),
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

export const splcReports = createTable("splc_reports", t => ({
	id: t.serial("id").primaryKey(),
	splcNo: t.text("splc_no").notNull().unique(),
	propertyNo: t.text("property_no").notNull(),
	description: t.text("description").notNull(),
	location: t.text("location").notNull(),
	custodian: t.text("custodian").notNull(),
	acquisitionCost: t.numeric("acquisition_cost", { precision: 16, scale: 2 }).notNull().default("0"),
	accumulatedDepreciation: t.numeric("accumulated_depreciation", { precision: 16, scale: 2 }).notNull().default("0"),
	bookValue: t.numeric("book_value", { precision: 16, scale: 2 }).notNull().default("0"),
	status: t.text("status").notNull().default("Draft"),
	createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const regSpiReports = createTable("reg_spi_reports", t => ({
	id: t.serial("id").primaryKey(),
	regSpiNo: t.text("reg_spi_no").notNull().unique(),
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

export const itrReports = createTable("itr_reports", t => ({
	id: t.serial("id").primaryKey(),
	itrNo: t.text("itr_no").notNull().unique(),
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

export const rrspReports = createTable("rrsp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rrspNo: t.text("rrsp_no").notNull().unique(),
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

export const rspiReports = createTable("rspi_reports", t => ({
	id: t.serial("id").primaryKey(),
	rspiNo: t.text("rspi_no").notNull().unique(),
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

export const rpcspReports = createTable("rpcsp_reports", t => ({
	id: t.serial("id").primaryKey(),
	rpcspNo: t.text("rpcsp_no").notNull().unique(),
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

export const iiruspReports = createTable("iirusp_reports", t => ({
	id: t.serial("id").primaryKey(),
	iiruspNo: t.text("iirusp_no").notNull().unique(),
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
	}),
)

// ============================================================================
// SCHEMA
// ============================================================================

export const schema = Object.assign(
	{
		userTypeEnum,
		userRoleEnum,
		departments,
		buildings,
		offices,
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
		purchaseRequests,
		requisitionAndIssueSlips,
		stockCards,
		propertyCards,
		inspectionAndAcceptanceReports,
		inventoryCustodianSlips,
		propertyAcknowledgementReceipts,
		reportOfSuppliesAndMaterialsIssued,
		wasteMaterialReports,
		rlsddpReports,
		propertyTransferReports,
		iirupReports,
		ppelcReports,
		rpcppeReports,
		spcReports,
		splcReports,
		regSpiReports,
		itrReports,
		rrspReports,
		rspiReports,
		rpcspReports,
		iiruspReports,
		gamFieldRegistry,
	},
	relations,
)
