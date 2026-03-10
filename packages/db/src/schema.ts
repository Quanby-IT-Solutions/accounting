import { defineRelations } from "drizzle-orm"
import { index, pgEnum, primaryKey } from "drizzle-orm/pg-core"

import { createTable } from "./utils/table.js"
import { createSecretKey } from "node:crypto"

// Generated from packages/db/src/Facebook Schema.prisma
// Includes compatibility tables/fields required by the current backend auth flows.

// ============================================================================
// ENUMS
// ============================================================================

export const procurementMethodEnum = pgEnum("procurement_method", ["Public", "Alternative"])
export const budgetTypeEnum = pgEnum("budget_type", ["MOOE", "CO"])
export const projectStatusEnum = pgEnum("project_status", ["DRAFT", "PENDING", "APPROVED", "REJECTED", "COMPLETED"])
export const approvalStatusEnum = pgEnum("approval_status", ["Approved", "Rejected"])
export const entityTypeEnum = pgEnum("entity_type", ["PPMP", "PurchaseRequest", "APP", "ProcurementProcess", "Contract", "InspectionAcceptance", "Payment"])
export const requestStatusEnum = pgEnum("request_status", ["Draft", "Pending", "Approved"])
export const userTypeEnum = pgEnum("user_type", ["SuperAdmin", "Admin", "User", "Head"])
export const userRoleEnum = pgEnum("user_role", ["superadmin", "accounting", "supply", "bac", "inspection", "enduser", "president", "supplier", "asset_manager"])
export const contractStatusEnum = pgEnum("contract_status", ["Active", "Completed", "Terminated"])
export const assetStatusEnum = pgEnum("asset_status", ["PENDING_CLASSIFICATION", "CLASSIFIED", "ACTIVE", "ISSUED", "IN_TRANSIT", "PULLED_OUT", "UNDER_MAINTENANCE", "UNDER_REPAIR", "INACTIVE", "RETURNED", "IN_STORAGE", "FOR_DISPOSAL", "DISPOSAL_PENDING", "DISPOSED", "LOST", "STOLEN", "FULLY_DEPRECIATED"])
export const disposalStatusEnum = pgEnum("disposal_status", ["PENDING", "APPROVED", "COMPLETED", "CANCELLED"])
export const assetConditionEnum = pgEnum("asset_condition", ["EXCELLENT", "GOOD", "FAIR", "POOR", "UNSERVICEABLE"])
export const acquisitionSourceEnum = pgEnum("acquisition_source", ["PURCHASE", "DONATION", "TRANSFER", "FABRICATION", "LEASE"])
export const depreciationMethodEnum = pgEnum("depreciation_method", ["STRAIGHT_LINE", "DECLINING_BALANCE", "SUM_OF_YEARS_DIGITS"])
export const acquisitionStatusEnum = pgEnum("acquisition_status", ["PENDING", "RECEIVED", "VERIFIED", "CANCELLED"])
export const assetIssuanceStatusEnum = pgEnum("asset_issuance_status", ["PENDING", "ISSUED", "RECEIVED", "RETURNED", "CANCELLED"])
export const assetTransferStatusEnum = pgEnum("asset_transfer_status", ["PENDING", "IN_TRANSIT", "COMPLETED", "CANCELLED"])
export const assetReturnStatusEnum = pgEnum("asset_return_status", ["PENDING", "APPROVED", "RETURNED", "COMPLETED", "FOR_DISPOSAL"])
export const assetPulloutStatusEnum = pgEnum("asset_pullout_status", ["PENDING", "APPROVED", "PULLED_OUT", "RETURNED", "OVERDUE", "CANCELLED"])
export const paymentMethodEnum = pgEnum("payment_method", ["Check", "ADA"])
export const auditActionEnum = pgEnum("audit_action", ["Created", "Updated", "Approved", "Rejected", "Deleted", "Cancelled", "Completed", "Confirmed", "Verified", "Returned", "Issued", "Submitted", "Received"])
export const notificationTypeEnum = pgEnum("notification_type", ["info", "success", "warning", "error"])
export const eventModeEnum = pgEnum("event_mode", ["Online", "InPerson", "Hybrid"])
export const eventTypeEnum = pgEnum("event_type", ["PreProcurement", "PreBidding"])
export const completionStatusEnum = pgEnum("completion_status", ["PENDING", "APPROVED", "REJECTED"])
export const vatTypeEnum = pgEnum("vattype", ["VAT", "NON_VAT"])
export const purchaseOrderItemStatusEnum = pgEnum("purchase_order_item_status", ["PENDING", "DELIVERED"])
export const drStatusEnum = pgEnum("drstatus", ["UNVERIFIED", "PROCESSING", "VERIFIED", "COMPLETED"])
export const purchaseOrderStatusEnum = pgEnum("purchase_order_status", ["PENDING", "COMPLETED", "CANCELLED"])

// ============================================================================
// TABLES
// ============================================================================

export const ppmp = createTable("ppmp", t => ({
	id: t.text("id").primaryKey(),
	fiscal_year: t.integer("fiscal_year").notNull(),
	status: projectStatusEnum("status").default("DRAFT").notNull(),
	head_signature: t.text("head_signature"),
	user_signature: t.text("user_signature"),
	prepared_by_id: t.text("prepared_by_id").references(() => users.id).notNull(),
	office_id: t.text("office_id").references(() => offices.id).notNull(),
	approved_by_id: t.text("approved_by_id").references(() => users.id),
	date_submitted: t.timestamp("date_submitted", { mode: "date" }),
	date_approved: t.timestamp("date_approved", { mode: "date" }),
	remarks: t.text("remarks"),
}))

export const ppmpProjects = createTable("ppmp_projects", t => ({
	id: t.text("id").primaryKey(),
	ppmp_id: t.text("ppmp_id").references(() => ppmp.id).notNull(),
	procurement_mode_id: t.text("procurement_mode_id").references(() => procurementModes.id).notNull(),
	project_title: t.text("project_title").notNull(),
	project_code: t.text("project_code"),
	project_description: t.text("project_description").notNull(),
	classifications: t.text("classifications").array().notNull(),
	user_budget_id: t.text("user_budget_id").references(() => userBudgets.id).notNull(),
	abc: t.doublePrecision("abc"),
	contract_scope: t.text("contract_scope"),
	app_id: t.text("app_id"),
	status: projectStatusEnum("status").default("DRAFT").notNull(),
}))

export const procurementProcess = createTable("procurement_process", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	process_order: t.integer("process_order").notNull(),
	procurement_mode_id: procurementMethodEnum("procurement_mode_id").notNull(),
}))

export const procurementModes = createTable("procurement_modes", t => ({
	id: t.text("id").primaryKey(),
	mode_name: t.text("mode_name").notNull(),
	method: procurementMethodEnum("method").notNull(),
}))

export const fundingSources = createTable("funding_sources", t => ({
	id: t.text("id").primaryKey(),
	source_name: t.text("source_name").notNull(),
}))

export const budgets = createTable("budgets", t => ({
	id: t.text("id").primaryKey(),
	office_id: t.text("office_id").references(() => offices.id).notNull(),
	fund_id: t.text("fund_id").references(() => fundingSources.id).notNull(),
	created_by: t.text("created_by").notNull(),
	fiscal_year: t.integer("fiscal_year").notNull(),
	budget_name: t.text("budget_name").notNull(),
	allocated_budget: t.doublePrecision("allocated_budget").notNull(),
	used_amount: t.doublePrecision("used_amount").notNull(),
	date_created: t.timestamp("date_created", { mode: "date" }).notNull(),
	budget_type: budgetTypeEnum("budget_type").notNull(),
}))

export const userBudgets = createTable("user_budgets", t => ({
	id: t.text("id").primaryKey(),
	user_id: t.text("user_id").references(() => users.id).notNull(),
	budget_id: t.text("budget_id").references(() => budgets.id).notNull(),
	allocated_amount: t.doublePrecision("allocated_amount").notNull(),
	used_amount: t.doublePrecision("used_amount").notNull(),
	date_allocated: t.timestamp("date_allocated", { mode: "date" }).notNull(),
}))

export const ppmpItems = createTable("ppmp_items", t => ({
	id: t.text("id").primaryKey(),
	ppmp_project_id: t.text("ppmp_project_id").references(() => ppmpProjects.id).notNull(),
	quantity_required: t.integer("quantity_required").notNull(),
	unit_of_measurement: t.text("unit_of_measurement").notNull(),
	estimated_unit_cost: t.doublePrecision("estimated_unit_cost").notNull(),
	estimated_total_cost: t.doublePrecision("estimated_total_cost").notNull(),
	classification: t.text("classification").notNull(),
	technical_specification: t.text("technical_specification"),
	scope_of_work: t.text("scope_of_work"),
	terms_of_reference: t.text("terms_of_reference"),
}))

export const ppmpSchedules = createTable("ppmp_schedules", t => ({
	id: t.text("id").primaryKey(),
	ppmp_id: t.text("ppmp_id").notNull(),
	milestone: t.text("milestone").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
}))

export const approvals = createTable("approvals", t => ({
	id: t.text("id").primaryKey(),
	approver_id: t.text("approver_id").references(() => approvers.id).notNull(),
	entity_id: t.text("entity_id").notNull(),
	approval_status: approvalStatusEnum("approval_status").notNull(),
	remarks: t.text("remarks"),
	signature: t.text("signature"),
	timestamp: t.timestamp("timestamp", { mode: "date" }).notNull(),
	document_id: t.text("document_id").notNull(),
}))

export const approvers = createTable("approvers", t => ({
	id: t.text("id").primaryKey(),
	user_id: t.text("user_id").references(() => users.id).notNull(),
	entity_id: t.text("entity_id").notNull(),
	name: t.text("name").notNull(),
	approval_order: t.integer("approval_order").notNull(),
	process_id: t.text("process_id"),
}))

export const entities = createTable("entities", t => ({
	id: t.serial("id").primaryKey(),
	name: entityTypeEnum("name").notNull(),
	description: t.text("description"),
}))

export const app = createTable("app", t => ({
	id: t.text("id").primaryKey(),
	fund_source: t.text("fund_source").references(() => fundingSources.id).notNull(),
	prepared_by: t.text("prepared_by").references(() => users.id).notNull(),
	approvals_id: t.text("approvals_id").notNull(),
	fiscal_year: t.integer("fiscal_year").notNull(),
	date_prepared: t.timestamp("date_prepared", { mode: "date" }).notNull(),
	date_approved: t.timestamp("date_approved", { mode: "date" }),
	total_quantity_required: t.integer("total_quantity_required").notNull(),
	total_estimated_cost: t.doublePrecision("total_estimated_cost").notNull(),
}))

export const purchaseRequests = createTable("purchase_requests", t => ({
	id: t.text("id").primaryKey(),
	prNo: t.text("prNo").notNull(),
	user_id: t.text("user_id").references(() => users.id).notNull(),
	office_id: t.text("office_id").references(() => offices.id).notNull(),
	project_id: t.text("project_id").references(() => ppmpProjects.id).unique().notNull(),
	current_approver_level: t.integer("current_approver_level").notNull(),
	current_procurement_level: t.integer("current_procurement_level"),
	request_date: t.timestamp("request_date", { mode: "date" }).notNull(),
	status: requestStatusEnum("status").notNull(),
	signature: t.text("signature"),
}))

export const vendorInfo = createTable("vendor_info", t => ({
	id: t.text("id").primaryKey(),
	companyName: t.text("companyName").notNull(),
	tin: t.text("tin").notNull(),
	address: t.text("address").notNull(),
	telFax: t.text("telFax").notNull(),
	email: t.text("email").notNull(),
}))

export const departments = createTable("departments", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	dept_code: t.text("dept_code").notNull(),

}))

export const buildings = createTable("buildings", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	address: t.text("address").notNull(),
	numberOfFloors: t.integer("numberOfFloors").notNull(),
	dateConstructed: t.timestamp("dateConstructed", { mode: "date" }),
}))

export const offices = createTable("offices", t => ({
	id: t.text("id").primaryKey(),
	department_id: t.text("department_id").references(() => departments.id).notNull(),
	building_id: t.text("building_id").references(() => buildings.id),
	name: t.text("name").notNull(),
	roomNumber: t.text("roomNumber"),
}))



export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	fullname: t.text("fullname").default(""),
	username: t.text("username").default(""),
	password: t.text("password").default(""),
	position: t.text("position"),
	user_type: userTypeEnum("user_type").default("User"),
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

export const contracts = createTable("contracts", t => ({
	id: t.text("id").primaryKey(),
	purchase_request_id: t.text("purchase_request_id").references(() => purchaseRequests.id).notNull(),
	contractor_name: t.text("contractor_name").notNull(),
	contract_amount: t.doublePrecision("contract_amount").notNull(),
	contract_date: t.timestamp("contract_date", { mode: "date" }).notNull(),
	start_date: t.timestamp("start_date", { mode: "date" }).notNull(),
	end_date: t.timestamp("end_date", { mode: "date" }).notNull(),
	status: contractStatusEnum("status").notNull(),
}))

export const inspectionAcceptance = createTable("inspection_acceptance", t => ({
	id: t.text("id").primaryKey(),
	contract_id: t.text("contract_id").references(() => contracts.id).notNull(),
	inspected_by: t.integer("inspected_by").notNull(),
	inspection_date: t.timestamp("inspection_date", { mode: "date" }).notNull(),
	signature: t.text("signature").notNull(),
	remarks: t.text("remarks"),
}))

export const payments = createTable("payments", t => ({
	id: t.text("id").primaryKey(),
	contract_id: t.text("contract_id").references(() => contracts.id).notNull(),
	disbursement_voucher_date: t.timestamp("disbursement_voucher_date", { mode: "date" }).notNull(),
	payment_date: t.timestamp("payment_date", { mode: "date" }).notNull(),
	amount_paid: t.doublePrecision("amount_paid").notNull(),
	payment_method: paymentMethodEnum("payment_method").notNull(),
}))

export const auditTrail = createTable("audit_trail", t => ({
	id: t.text("id").primaryKey(),
	entity_id: t.text("entity_id").notNull(),
	record_id: t.text("record_id").notNull(),
	approvals_id: t.text("approvals_id").notNull(),
	action: auditActionEnum("action").notNull(),
	performed_by: t.text("performed_by").notNull(),
	performed_at: t.timestamp("performed_at", { mode: "date" }).notNull(),
	remarks: t.text("remarks"),
}))

export const notifications = createTable("notifications", t => ({
	id: t.serial("id").primaryKey(),
	message: t.text("message").notNull(),
	type: notificationTypeEnum("type").notNull(),
	created_at: t.timestamp("created_at", { mode: "date" }).notNull(),
	is_read: t.boolean("is_read").notNull(),
	office_id: t.text("office_id"),
	user_id: t.text("user_id"),
	role: userRoleEnum("role"),
}))

export const documents = createTable("documents", t => ({
	id: t.text("id").primaryKey(),
	procurement_process_id: t.text("procurement_process_id").notNull(),
	entity_id: t.integer("entity_id").notNull(),
	record_id: t.integer("record_id").notNull(),
	file_path: t.text("file_path").notNull(),
	uploaded_by: t.integer("uploaded_by").notNull(),
	upload_date: t.timestamp("upload_date", { mode: "date" }).notNull(),
}))

export const conferenceEvents = createTable("conference_events", t => ({
	id: t.text("id").primaryKey(),
	ppmp_id: t.text("ppmp_id").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	event_time: t.timestamp("event_time", { mode: "date" }).notNull(),
	mode: eventModeEnum("mode").notNull(),
	platform: t.text("platform"),
	type: eventTypeEnum("type").notNull(),
	created_by: t.text("created_by").notNull(),
	created_at: t.timestamp("created_at", { mode: "date" }).notNull(),
}))

export const invitations = createTable("invitations", t => ({
	id: t.text("id").primaryKey(),
	event_id: t.text("event_id").references(() => conferenceEvents.id).notNull(),
	ppmp_id: t.text("ppmp_id").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	time: t.timestamp("time", { mode: "date" }).notNull(),
	mode: eventModeEnum("mode").notNull(),
	platform: t.text("platform"),
	participants: t.text("participants").array().notNull(),
	type: eventTypeEnum("type").notNull(),
	sent_by: t.text("sent_by").notNull(),
	sent_at: t.timestamp("sent_at", { mode: "date" }).notNull(),
}))

export const paymentTerms = createTable("payment_terms", t => ({
	id: t.text("id").primaryKey(),
	code: t.text("code").notNull(),
	name: t.text("name").notNull(),
	description: t.text("description").notNull(),
	days: t.integer("days").notNull(),
	percentageRequired: t.doublePrecision("percentageRequired").notNull(),
	isActive: t.boolean("isActive").notNull(),
}))

export const categories = createTable("categories", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	code: t.text("code").notNull(),
	description: t.text("description").notNull(),
	status: t.text("status").default("Active").notNull(),
}))

export const assets = createTable("assets", t => ({
	id: t.text("id").primaryKey(),
	propertyNumber: t.text("propertyNumber").unique().notNull(),
	name: t.text("name").notNull(),
	categoryId: t.text("categoryId").references(() => categories.id),
	propertyTypeId: t.text("propertyTypeId").references(() => propertyTypes.id),
	acquisitionDate: t.timestamp("acquisitionDate", { mode: "date" }).notNull(),
	acquisitionSource: acquisitionSourceEnum("acquisitionSource"),
	acquisitionNo: t.text("acquisitionNo"),
	purchaseCost: t.doublePrecision("purchaseCost").notNull(),
	vendor: t.text("vendor"),
	invoice: t.text("invoice"),
	poNumber: t.text("poNumber"),
	serialNumber: t.text("serialNumber"),
	model: t.text("model"),
	barcode: t.text("barcode"),
	qrCode: t.text("qrCode"),
	image: t.text("image"),
	unitOfMeasure: t.text("unitOfMeasure").default("unit").notNull(),
	quantity: t.integer("quantity").default(1).notNull(),
	fundCluster: t.text("fundCluster").default("01").notNull(),
	entityName: t.text("entityName").default("Local Government Unit").notNull(),
	estimatedUsefulLife: t.integer("estimatedUsefulLife"),
	departmentId: t.text("departmentId").references(() => departments.id),
	locationId: t.text("locationId").references(() => locations.id),
	accountableOfficer: t.text("accountableOfficer"),
	accountableOfficerEmail: t.text("accountableOfficerEmail"),
	designation: t.text("designation"),
	issueDate: t.timestamp("issueDate", { mode: "date" }),
	parNo: t.text("parNo"),
	icsNo: t.text("icsNo"),
	status: assetStatusEnum("status").default("ACTIVE").notNull(),
	condition: assetConditionEnum("condition").default("GOOD"),
	isDepreciable: t.boolean("isDepreciable").default(false).notNull(),
	salvageValue: t.doublePrecision("salvageValue"),
	annualDepreciation: t.doublePrecision("annualDepreciation"),
	accumulatedDepreciation: t.doublePrecision("accumulatedDepreciation").default(0),
	lastDepreciationDate: t.timestamp("lastDepreciationDate", { mode: "date" }),
	depreciationMethod: depreciationMethodEnum("depreciationMethod").default("STRAIGHT_LINE"),
	depreciation: t.doublePrecision("depreciation").default(0).notNull(),
	currentValue: t.doublePrecision("currentValue"),
	bookValue: t.doublePrecision("bookValue"),
	warrantyExpiry: t.timestamp("warrantyExpiry", { mode: "date" }),
	ownershipDetails: t.text("ownershipDetails"),
	notes: t.text("notes"),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetAcquisitions = createTable("asset_acquisitions", t => ({
	id: t.text("id").primaryKey(),
	acquisitionNo: t.text("acquisitionNo").unique().notNull(),
	acquisitionDate: t.timestamp("acquisitionDate", { mode: "date" }).notNull(),
	acquisitionType: t.text("acquisitionType").notNull(),
	source: t.text("source").notNull(),
	supplier: t.text("supplier"),
	poNumber: t.text("poNumber"),
	donorName: t.text("donorName"),
	transferorName: t.text("transferorName"),
	description: t.text("description").notNull(),
	totalValue: t.doublePrecision("totalValue").notNull(),
	itemCount: t.integer("itemCount").notNull(),
	status: acquisitionStatusEnum("status").default("PENDING").notNull(),
	receivedBy: t.text("receivedBy").notNull(),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetAcquisitionItems = createTable("asset_acquisition_items", t => ({
	id: t.text("id").primaryKey(),
	acquisitionId: t.text("acquisitionId").references(() => assetAcquisitions.id, { onDelete: "cascade" }).notNull(),
	propertyNumber: t.text("propertyNumber").notNull(),
	description: t.text("description").notNull(),
	unitOfMeasure: t.text("unitOfMeasure").notNull(),
	quantity: t.integer("quantity").notNull(),
	unitCost: t.doublePrecision("unitCost").notNull(),
	serialNumber: t.text("serialNumber"),
	model: t.text("model"),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const repairHistory = createTable("repair_history", t => ({
	id: t.text("id").primaryKey(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	description: t.text("description").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	cost: t.doublePrecision("cost").notNull(),
}))

export const assetIssuances = createTable("asset_issuances", t => ({
	id: t.text("id").primaryKey(),
	issueNo: t.text("issueNo").unique().notNull(),
	issueDate: t.timestamp("issueDate", { mode: "date" }).defaultNow().notNull(),
	issuedTo: t.text("issuedTo").notNull(),
	designation: t.text("designation").notNull(),
	departmentId: t.text("departmentId"),
	parNo: t.text("parNo"),
	icsNo: t.text("icsNo"),
	purpose: t.text("purpose"),
	duration: t.text("duration"),
	entityName: t.text("entityName"),
	status: assetIssuanceStatusEnum("status").default("PENDING").notNull(),
	remarks: t.text("remarks"),
	issuedBy: t.text("issuedBy").notNull(),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetIssuanceItems = createTable("asset_issuance_items", t => ({
	id: t.text("id").primaryKey(),
	issuanceId: t.text("issuanceId").references(() => assetIssuances.id, { onDelete: "cascade" }).notNull(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	quantity: t.integer("quantity").default(1).notNull(),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetTransfers = createTable("asset_transfers", t => ({
	id: t.text("id").primaryKey(),
	transferNo: t.text("transferNo").unique().notNull(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	transferDate: t.timestamp("transferDate", { mode: "date" }).defaultNow().notNull(),
	fromUser: t.text("fromUser").notNull(),
	fromDepartment: t.text("fromDepartment").notNull(),
	fromDesignation: t.text("fromDesignation").notNull(),
	fromLocation: t.text("fromLocation"),
	toUser: t.text("toUser").notNull(),
	toDepartment: t.text("toDepartment").notNull(),
	toDesignation: t.text("toDesignation").notNull(),
	toLocation: t.text("toLocation"),
	transferType: t.text("transferType").notNull(),
	reason: t.text("reason").notNull(),
	notes: t.text("notes"),
	transferredBy: t.text("transferredBy").notNull(),
	approvedBy: t.text("approvedBy"),
	approvedDate: t.timestamp("approvedDate", { mode: "date" }),
	completedDate: t.timestamp("completedDate", { mode: "date" }),
	status: assetTransferStatusEnum("status").default("PENDING").notNull(),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetReturns = createTable("asset_returns", t => ({
	id: t.text("id").primaryKey(),
	returnNo: t.text("returnNo").unique().notNull(),
	returnDate: t.timestamp("returnDate", { mode: "date" }).defaultNow().notNull(),
	returnedBy: t.text("returnedBy").notNull(),
	returnedFrom: t.text("returnedFrom").notNull(),
	receivedBy: t.text("receivedBy").notNull(),
	reason: t.text("reason").notNull(),
	remarks: t.text("remarks"),
	status: assetReturnStatusEnum("status").default("PENDING").notNull(),
	approvedBy: t.text("approvedBy"),
	approvedDate: t.timestamp("approvedDate", { mode: "date" }),
	nextAction: t.text("nextAction"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetReturnItems = createTable("asset_return_items", t => ({
	id: t.text("id").primaryKey(),
	returnId: t.text("returnId").references(() => assetReturns.id, { onDelete: "cascade" }).notNull(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	quantity: t.integer("quantity").default(1).notNull(),
	condition: t.text("condition").notNull(),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetPullouts = createTable("asset_pullouts", t => ({
	id: t.text("id").primaryKey(),
	pulloutNo: t.text("pulloutNo").unique().notNull(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	pulloutDate: t.timestamp("pulloutDate", { mode: "date" }).defaultNow().notNull(),
	requestedBy: t.text("requestedBy").notNull(),
	department: t.text("department").notNull(),
	type: t.text("type").notNull(),
	reason: t.text("reason").notNull(),
	expectedReturn: t.timestamp("expectedReturn", { mode: "date" }),
	actualReturn: t.timestamp("actualReturn", { mode: "date" }),
	status: assetPulloutStatusEnum("status").default("PENDING").notNull(),
	remarks: t.text("remarks"),
	returnCondition: t.text("returnCondition"),
	returnRemarks: t.text("returnRemarks"),
	approvedBy: t.text("approvedBy"),
	approvedDate: t.timestamp("approvedDate", { mode: "date" }),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetDisposals = createTable("asset_disposals", t => ({
	id: t.text("id").primaryKey(),
	disposalNo: t.text("disposalNo").unique().notNull(),
	disposalType: t.text("disposalType").notNull(),
	disposalMethod: t.text("disposalMethod"),
	reason: t.text("reason").notNull(),
	initiatedBy: t.text("initiatedBy").notNull(),
	initiatedDate: t.timestamp("initiatedDate", { mode: "date" }).defaultNow().notNull(),
	reportType: t.text("reportType"),
	reportDate: t.timestamp("reportDate", { mode: "date" }),
	classification: t.text("classification"),
	findings: t.text("findings"),
	status: disposalStatusEnum("status").default("PENDING").notNull(),
	approvedBy: t.text("approvedBy"),
	approvedDate: t.timestamp("approvedDate", { mode: "date" }),
	completedDate: t.timestamp("completedDate", { mode: "date" }),
	recipientName: t.text("recipientName"),
	recipientType: t.text("recipientType"),
	remarks: t.text("remarks"),
	certificateNo: t.text("certificateNo"),
	totalEstimatedValue: t.doublePrecision("totalEstimatedValue"),
	totalActualValue: t.doublePrecision("totalActualValue"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const assetDisposalItems = createTable("asset_disposal_items", t => ({
	id: t.text("id").primaryKey(),
	disposalId: t.text("disposalId").references(() => assetDisposals.id, { onDelete: "cascade" }).notNull(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	condition: t.text("condition").notNull(),
	acquisitionCost: t.doublePrecision("acquisitionCost"),
	bookValue: t.doublePrecision("bookValue"),
	estimatedValue: t.doublePrecision("estimatedValue"),
	actualValue: t.doublePrecision("actualValue"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updatedAt", { mode: "date" }).notNull(),
}))

export const depreciationRecords = createTable("depreciation_records", t => ({
	id: t.text("id").primaryKey(),
	assetId: t.text("assetId").references(() => assets.id).notNull(),
	periodYear: t.integer("periodYear").notNull(),
	periodMonth: t.integer("periodMonth"),
	calculationDate: t.timestamp("calculationDate", { mode: "date" }).defaultNow().notNull(),
	bookValueBefore: t.doublePrecision("bookValueBefore").notNull(),
	depreciationAmount: t.doublePrecision("depreciationAmount").notNull(),
	bookValueAfter: t.doublePrecision("bookValueAfter").notNull(),
	method: t.text("method").default("Straight Line").notNull(),
	rate: t.doublePrecision("rate"),
	calculatedBy: t.text("calculatedBy"),
	remarks: t.text("remarks"),
	createdAt: t.timestamp("createdAt", { mode: "date" }).defaultNow().notNull(),
}))

export const transfers = createTable("transfers", t => ({
	id: t.text("id").primaryKey(),
	fromWarehouseId: t.text("fromWarehouseId").notNull(),
	toWarehouseId: t.text("toWarehouseId").notNull(),
	noOfProducts: t.integer("noOfProducts").notNull(),
	quantityTransferred: t.integer("quantityTransferred").notNull(),
	refNumber: t.text("refNumber").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
}))

export const items = createTable("items", t => ({
	id: t.text("id").primaryKey(),
	product: t.text("product").notNull(),
	barcode: t.text("barcode").unique().notNull(),
	warehouseId: t.text("warehouseId").references(() => warehouses.id).notNull(),
	category: t.text("category").notNull(),
	quantity: t.integer("quantity").notNull(),
	dateAdded: t.timestamp("dateAdded", { mode: "date" }).notNull(),
	description: t.text("description").notNull(),
	imageFile: t.text("imageFile"),
	imageUrl: t.text("imageUrl"),
	minimumQty: t.integer("minimumQty").notNull(),
	unit: t.text("unit").notNull(),
	status: t.text("status").notNull(),
	brand: t.text("brand"),
	subCategory: t.text("subCategory"),
}))

export const warehouses = createTable("warehouses", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	building: t.text("building").notNull(),
}))

export const locations = createTable("locations", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	address: t.text("address"),
	description: t.text("description"),
	code: t.text("code"),
}))

export const propertyTypes = createTable("property_types", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	description: t.text("description"),
	code: t.text("code"),
}))

export const persons = createTable("persons", t => ({
	id: t.serial("id").primaryKey(),
	name: t.text("name").notNull(),
	image: t.text("image").notNull(),
	position: t.text("position").notNull(),
}))

export const documentCategories = createTable("document_categories", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	key: t.text("key").notNull(),
	checked: t.boolean("checked"),
}))

export const requestItems = createTable("request_items", t => ({
	id: t.text("id").primaryKey(),
	itemcode: t.text("itemcode").notNull(),
	codenumber: t.text("codenumber").notNull(),
	department: t.text("department").notNull(),
	requestedby: t.text("requestedby").notNull(),
	daterequest: t.timestamp("daterequest", { mode: "date" }).notNull(),
	dateapproved: t.timestamp("dateapproved", { mode: "date" }),
	approvedby: t.text("approvedby"),
	approverposition: t.text("approverposition"),
	dateissued: t.timestamp("dateissued", { mode: "date" }),
	issuedby: t.text("issuedby"),
	issuerposition: t.text("issuerposition"),
	datedelivered: t.timestamp("datedelivered", { mode: "date" }),
	status: t.text("status").default("Pending").notNull(),
	purpose: t.text("purpose"),
	remarks: t.text("remarks"),
	deliverylocation: t.text("deliverylocation"),
	isbeingdelivered: t.boolean("isbeingdelivered").default(false).notNull(),
	previousrequestid: t.text("previousrequestid"),
	isresubmission: t.boolean("isresubmission").default(false).notNull(),
	originalreturnremarks: t.text("originalreturnremarks"),
	items: t.jsonb("items"),
	deliverystatus: t.text("deliverystatus"),
	deliveredstockid: t.text("deliveredstockid"),
	deliverycompletedate: t.timestamp("deliverycompletedate", { mode: "date" }),
	deliveryremarks: t.text("deliveryremarks"),
}))

export const requestItemDetails = createTable("request_item_details", t => ({
	id: t.text("id").primaryKey(),
	requestItemId: t.text("requestItemId").notNull(),
	stockNo: t.text("stockNo").notNull(),
	itemName: t.text("itemName").notNull(),
	itemType: t.text("itemType").notNull(),
	unit: t.text("unit").notNull(),
	quantity: t.integer("quantity").notNull(),
	issueQuantity: t.integer("issueQuantity"),
	stockAvailable: t.text("stockAvailable").default("no").notNull(),
	remarks: t.text("remarks"),
	availableQuantity: t.integer("availableQuantity"),
}))

export const deliveryReceipts = createTable("delivery_receipts", t => ({
	id: t.text("id").primaryKey(),
	receipt_number: t.text("receipt_number").notNull(),
	supplier_id: t.text("supplier_id").notNull(),
	department_id: t.text("department_id"),
	department_name: t.text("department_name"),
	supplier_name: t.text("supplier_name").notNull(),
	delivery_date: t.timestamp("delivery_date", { mode: "date" }).notNull(),
	supporting_documents: t.text("supporting_documents").array().notNull(),
	total_amount: t.doublePrecision("total_amount").notNull(),
	notes: t.text("notes"),
	status: drStatusEnum("status").default("UNVERIFIED").notNull(),
	purchase_order: t.text("purchase_order"),
	stocked: t.boolean("stocked").default(false).notNull(),
	receipt_files: t.text("receipt_files").array().notNull(),
	supplier_tin: t.text("supplier_tin").notNull(),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
	hasInvoice: t.boolean("hasInvoice").default(false).notNull(),
	vatType: vatTypeEnum("vatType").default("VAT").notNull(),
}))

export const inventoryLocations = createTable("inventory_locations", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	officeId: t.text("officeId").notNull(),
	capacity: t.integer("capacity").notNull(),
	notes: t.text("notes"),
}))

export const inventory = createTable("inventory", t => ({
	id: t.text("id").primaryKey(),
	itemName: t.text("itemName").notNull(),
	locationId: t.text("locationId").notNull(),
	quantity: t.integer("quantity").notNull(),
	dateAcquired: t.timestamp("dateAcquired", { mode: "date" }),
	notes: t.text("notes"),
}))

export const deliveryReceiptItems = createTable("delivery_receipt_items", t => ({
	id: t.text("id").primaryKey(),
	deliveryReceiptId: t.text("deliveryReceiptId").references(() => deliveryReceipts.id).notNull(),
	stockId: t.text("stockId").notNull(),
	quantity: t.integer("quantity").notNull(),
	unitPrice: t.doublePrecision("unitPrice"),
	totalPrice: t.doublePrecision("totalPrice"),
}))

export const supplierDetails = createTable("supplier_details", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name"),
	User_id: t.text("User_id").references(() => users.id).unique().notNull(),
	contact_person: t.text("contact_person").notNull(),
	contact_number: t.text("contact_number").notNull(),
	email: t.text("email").notNull(),
	address: t.text("address").notNull(),
	tin_number: t.text("tin_number").notNull(),
	sec_number: t.text("sec_number").notNull(),
	dti_number: t.text("dti_number").notNull(),
	mayors_permit: t.text("mayors_permit").notNull(),
}))

export const ics = createTable("ics", t => ({
	ics_no: t.text("ics_no").primaryKey(),
	fund_cluster: t.text("fund_cluster").notNull(),
	entity_name: t.text("entity_name").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	inventory_item_no: t.text("inventory_item_no").notNull(),
	quantity: t.integer("quantity").notNull(),
	unit: t.text("unit").notNull(),
	unit_cost: t.doublePrecision("unit_cost").notNull(),
	description: t.text("description"),
	estimated_useful_life: t.text("estimated_useful_life").notNull(),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
}))

export const iar = createTable("iar", t => ({
	id: t.text("id").primaryKey(),
	iar_no: t.text("iar_no").notNull(),
	po_no: t.text("po_no").notNull(),
	supplier: t.text("supplier").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	invoice_no: t.text("invoice_no").notNull(),
	total_amount: t.doublePrecision("total_amount").notNull(),
	status: t.text("status").notNull(),
	remarks: t.text("remarks"),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rpci = createTable("rpci", t => ({
	id: t.text("id").primaryKey(),
	rpci_no: t.text("rpci_no").notNull(),
	fund_cluster: t.text("fund_cluster").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	department: t.text("department").notNull(),
	accountable_officer: t.text("accountable_officer").notNull(),
	total_value: t.doublePrecision("total_value").notNull(),
	status: t.text("status").notNull(),
	remarks: t.text("remarks").notNull(),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
}))

export const rpcppe = createTable("rpcppe", t => ({
	id: t.text("id").primaryKey(),
	rpcppeNo: t.text("rpcppeNo").notNull(),
	entityName: t.text("entityName").notNull(),
	fundCluster: t.text("fundCluster").notNull(),
	accountableOfficer: t.text("accountableOfficer").notNull(),
	designation: t.text("designation").notNull(),
	accountabilityDate: t.timestamp("accountabilityDate", { mode: "date" }).notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	totalValue: t.doublePrecision("totalValue").notNull(),
	remarks: t.text("remarks").notNull(),
	status: t.text("status").default("draft").notNull(),
}))

export const rpcppeItems = createTable("rpcppe_items", t => ({
	id: t.text("id").primaryKey(),
	rpcppeId: t.text("rpcppeId").references(() => rpcppe.id).notNull(),
	article: t.text("article").notNull(),
	description: t.text("description").notNull(),
	propertyNo: t.text("propertyNo").notNull(),
	quantity: t.integer("quantity").notNull(),
	unitValue: t.doublePrecision("unitValue").notNull(),
	totalValue: t.doublePrecision("totalValue").notNull(),
	shortageQty: t.integer("shortageQty").notNull(),
	shortageValue: t.doublePrecision("shortageValue").notNull(),
	remarks: t.text("remarks").notNull(),
}))

export const iirup = createTable("iirup", t => ({
	id: t.text("id").primaryKey(),
	iirupNo: t.text("iirupNo").notNull(),
	entityName: t.text("entityName").notNull(),
	fundCluster: t.text("fundCluster").notNull(),
	department: t.text("department").notNull(),
	accountableOfficer: t.text("accountableOfficer").notNull(),
	designation: t.text("designation").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	totalValue: t.doublePrecision("totalValue").notNull(),
	disposalType: t.text("disposalType").notNull(),
	remarks: t.text("remarks").notNull(),
	status: t.text("status").default("draft").notNull(),
}))

export const iirupItems = createTable("iirup_items", t => ({
	id: t.text("id").primaryKey(),
	iirupId: t.text("iirupId").references(() => iirup.id).notNull(),
	dateAcquired: t.timestamp("dateAcquired", { mode: "date" }).notNull(),
	article: t.text("article").notNull(),
	propertyNo: t.text("propertyNo").notNull(),
	quantity: t.integer("quantity").notNull(),
	unitCost: t.doublePrecision("unitCost").notNull(),
	totalCost: t.doublePrecision("totalCost").notNull(),
	remarks: t.text("remarks").notNull(),
	disposalType: t.text("disposalType").notNull(),
	appraisedValue: t.doublePrecision("appraisedValue").notNull(),
	salesAmount: t.doublePrecision("salesAmount").notNull(),
}))

export const ptr = createTable("ptr", t => ({
	id: t.text("id").primaryKey(),
	ptrNo: t.text("ptrNo").notNull(),
	entityName: t.text("entityName").notNull(),
	fundCluster: t.text("fundCluster").notNull(),
	fromOfficer: t.text("fromOfficer").notNull(),
	fromDepartment: t.text("fromDepartment").notNull(),
	fromFundCluster: t.text("fromFundCluster").notNull(),
	toOfficer: t.text("toOfficer").notNull(),
	toDepartment: t.text("toDepartment").notNull(),
	toFundCluster: t.text("toFundCluster").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	transferType: t.text("transferType").notNull(),
	otherTransferType: t.text("otherTransferType"),
	totalValue: t.doublePrecision("totalValue").notNull(),
	transferReason: t.text("transferReason").notNull(),
	remarks: t.text("remarks").notNull(),
	status: t.text("status").default("draft").notNull(),
}))

export const ptrItems = createTable("ptr_items", t => ({
	id: t.text("id").primaryKey(),
	ptrId: t.text("ptrId").references(() => ptr.id).notNull(),
	dateAcquired: t.timestamp("dateAcquired", { mode: "date" }).notNull(),
	propertyNo: t.text("propertyNo").notNull(),
	description: t.text("description").notNull(),
	amount: t.doublePrecision("amount").notNull(),
	condition: t.text("condition").notNull(),
}))

export const par = createTable("par", t => ({
	id: t.text("id").primaryKey(),
	parNo: t.text("parNo").notNull(),
	entityName: t.text("entityName").notNull(),
	fundCluster: t.text("fundCluster").notNull(),
	receivedBy: t.text("receivedBy").notNull(),
	receivedFrom: t.text("receivedFrom").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	status: t.text("status").default("draft").notNull(),
}))

export const parItems = createTable("par_items", t => ({
	id: t.text("id").primaryKey(),
	parId: t.text("parId").references(() => par.id).notNull(),
	propertyNo: t.text("propertyNo").notNull(),
	description: t.text("description").notNull(),
	quantity: t.integer("quantity").notNull(),
	unit: t.text("unit").notNull(),
}))

export const rlsddp = createTable("rlsddp", t => ({
	id: t.text("id").primaryKey(),
	rlsddpNo: t.text("rlsddpNo").notNull(),
	entityName: t.text("entityName").notNull(),
	fundCluster: t.text("fundCluster").notNull(),
	department: t.text("department").notNull(),
	accountableOfficer: t.text("accountableOfficer").notNull(),
	designation: t.text("designation").notNull(),
	date: t.timestamp("date", { mode: "date" }).notNull(),
	parNo: t.text("parNo").notNull(),
	policeNotified: t.boolean("policeNotified").default(false).notNull(),
	policeStation: t.text("policeStation"),
	policeNotificationDate: t.timestamp("policeNotificationDate", { mode: "date" }),
	propertyStatus: t.text("propertyStatus").notNull(),
	circumstances: t.text("circumstances").notNull(),
	totalValue: t.doublePrecision("totalValue").notNull(),
	govtIdNo: t.text("govtIdNo"),
	govtIdDateIssued: t.timestamp("govtIdDateIssued", { mode: "date" }),
	status: t.text("status").default("draft").notNull(),
}))

export const rlsddpItems = createTable("rlsddp_items", t => ({
	id: t.text("id").primaryKey(),
	rlsddpId: t.text("rlsddpId").references(() => rlsddp.id).notNull(),
	propertyNo: t.text("propertyNo").notNull(),
	description: t.text("description").notNull(),
	dateAcquired: t.timestamp("dateAcquired", { mode: "date" }).notNull(),
	acquisitionCost: t.doublePrecision("acquisitionCost").notNull(),
	propertyStatus: t.text("propertyStatus").notNull(),
	remarks: t.text("remarks").notNull(),
}))

export const obligationRequests = createTable("obligation_requests", t => ({
	id: t.text("id").primaryKey(),
	serialNo: t.text("serialNo").notNull(),
	entityName: t.text("entityName").notNull(),
	date: t.text("date").notNull(),
	fundSourceId: t.text("fundSourceId").notNull(),
	requestingOffice: t.text("requestingOffice").notNull(),
	payee: t.text("payee").notNull(),
	address: t.text("address").notNull(),
	responsibilityCenter: t.text("responsibilityCenter").notNull(),
	supportingDocs: t.text("supportingDocs").array().notNull(),
	status: t.text("status").default("Pending").notNull(),
	obligationAmount: t.doublePrecision("obligationAmount"),
	payableNotYetDue: t.doublePrecision("payableNotYetDue"),
	payableDue: t.doublePrecision("payableDue").default(0).notNull(),
	paymentAmount: t.doublePrecision("paymentAmount").default(0).notNull(),
	balanceObligation: t.doublePrecision("balanceObligation"),
	balancePayable: t.doublePrecision("balancePayable"),
	requestDate: t.timestamp("requestDate", { mode: "date" }).defaultNow().notNull(),
	accountCode: t.text("accountCode").notNull(),
	contractId: t.text("contractId"),
	totalAmount: t.doublePrecision("totalAmount").default(0).notNull(),
}))

export const stockRequests = createTable("stock_requests", t => ({
	id: t.text("id").primaryKey(),
	requestId: t.text("requestId").notNull(),
	requesterName: t.text("requesterName").notNull(),
	requesterDepartment: t.text("requesterDepartment").notNull(),
	requestDate: t.timestamp("requestDate", { mode: "date" }).notNull(),
	priorityLevel: t.text("priorityLevel").notNull(),
	itemName: t.text("itemName").notNull(),
	itemCode: t.text("itemCode").notNull(),
	quantityRequested: t.integer("quantityRequested").notNull(),
	unitOfMeasurement: t.text("unitOfMeasurement").notNull(),
	reasonForRequest: t.text("reasonForRequest").notNull(),
	approverName: t.text("approverName").notNull(),
	approvalStatus: t.text("approvalStatus").notNull(),
	estimatedDeliveryDate: t.timestamp("estimatedDeliveryDate", { mode: "date" }),
	currentStockAvailability: t.text("currentStockAvailability").notNull(),
	supplierDetails: t.text("supplierDetails").notNull(),
	deliveryLocation: t.text("deliveryLocation").notNull(),
	requestStatus: t.text("requestStatus").notNull(),
	dateAdded: t.timestamp("dateAdded", { mode: "date" }).defaultNow().notNull(),
}))

export const stocks = createTable("stocks", t => ({
	id: t.text("id").primaryKey(),
	dr_id: t.text("dr_id").notNull(),
	storage_id: t.text("storage_id"),
	storage_name: t.text("storage_name"),
	product_id: t.text("product_id"),
	product_name: t.text("product_name"),
	name: t.text("name").notNull(),
	ticker: t.text("ticker").notNull(),
	price: t.doublePrecision("price").notNull(),
	quantity: t.integer("quantity").notNull(),
	dateAdded: t.timestamp("date_added", { mode: "date" }).defaultNow().notNull(),
	description: t.text("description"),
	qrs: t.text("qrs").array().default([]).notNull(),
	status: t.text("status").default("pending"),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
}))

export const stockDetails = createTable("stock_details", t => ({
	id: t.text("id").primaryKey(),
	itemName: t.text("itemName").notNull(),
	category: t.text("category").notNull(),
	quantity: t.integer("quantity").notNull(),
	unit: t.text("unit").notNull(),
	unitPrice: t.doublePrecision("unitPrice"),
	isVerified: t.boolean("isVerified"),
	deliveryStatus: t.text("deliveryStatus"),
	dateReceived: t.timestamp("dateReceived", { mode: "date" }),
	remarks: t.text("remarks"),
	itemCode: t.text("itemCode").notNull(),
	itemType: t.text("itemType").notNull(),
	deliveredQuantity: t.integer("deliveredQuantity"),
}))

export const deliveredStock = createTable("delivered_stock", t => ({
	id: t.text("id").primaryKey(),
	supplier: t.text("supplier").notNull(),
	receiptNo: t.text("receiptno").notNull(),
	requisitionNumber: t.text("requisitionnumber"),
	dateDelivered: t.timestamp("datedelivered", { mode: "date" }).notNull(),
	department: t.text("department").notNull(),
	status: t.text("status").notNull(),
	subStatus: t.text("substatus"),
	statusUpdateTime: t.timestamp("statusupdatetime", { mode: "date" }),
	requestedBy: t.text("requestedby"),
	dateRequested: t.timestamp("daterequested", { mode: "date" }),
	poNumber: t.integer("ponumber"),
	remarks: t.text("remarks"),
	followUpAction: t.text("followupaction"),
	expectedCompletionDate: t.timestamp("expectedcompletiondate", { mode: "date" }),
	deliveryAddress: t.text("deliveryaddress"),
	division: t.text("division"),
	fundCluster: t.text("fundcluster"),
	approvedBy: t.text("approvedby"),
	issuedBy: t.text("issuedby"),
	cancelledBy: t.text("cancelledby"),
	cancellerPosition: t.text("cancellerposition"),
	cancellationDate: t.timestamp("cancellationdate", { mode: "date" }),
	purpose: t.text("purpose"),
	returnedToInventory: t.boolean("returnedtoinventory").default(false),
	returnTime: t.timestamp("returntime", { mode: "date" }),
	details: t.text("details"),
	deliveredItemCount: t.integer("delivereditemcount"),
	totalItemCount: t.integer("totalitemcount"),
	returnDate: t.timestamp("returndate", { mode: "date" }),
	returnedBy: t.text("returnedby"),
	returnReason: t.text("returnreason"),
	receivedByName: t.text("receivedbyname"),
	receivedByPosition: t.text("receivedbyposition"),
	dateReceived: t.timestamp("datereceived", { mode: "date" }),
}))

export const quotationRequests = createTable("quotation_requests", t => ({
	id: t.text("id").primaryKey(),
	supplierId: t.text("supplierId").notNull(),
	requesterId: t.text("requesterId").notNull(),
	subject: t.text("subject").notNull(),
	message: t.text("message").notNull(),
	attachments: t.text("attachments").array().notNull(),
	dateRequested: t.timestamp("dateRequested", { mode: "date" }).defaultNow().notNull(),
	status: t.text("status").default("pending").notNull(),
	supplierName: t.text("supplierName").notNull(),
	supplierContact: t.text("supplierContact").notNull(),
	supplierEmail: t.text("supplierEmail").notNull(),
	responseDate: t.timestamp("responseDate", { mode: "date" }),
	price: t.doublePrecision("price"),
	estimatedDeliveryDate: t.timestamp("estimatedDeliveryDate", { mode: "date" }),
	responseNotes: t.text("responseNotes"),
}))

export const supplierItems = createTable("supplier_items", t => ({
	id: t.text("id").primaryKey(),
	product: t.text("product").notNull(),
	barcode: t.text("barcode").notNull(),
	warehouse: t.text("warehouse").notNull(),
	category: t.text("category").notNull(),
	quantity: t.integer("quantity").notNull(),
	dateAdded: t.timestamp("dateAdded", { mode: "date" }).defaultNow().notNull(),
	description: t.text("description").notNull(),
	imageUrl: t.text("imageUrl"),
	imageFile: t.text("imageFile"),
	minimumQty: t.integer("minimumQty").notNull(),
	unit: t.text("unit").notNull(),
	status: t.text("status").default("Available").notNull(),
	brand: t.text("brand"),
	subCategory: t.text("subCategory"),
}))

export const receiving = createTable("receiving", t => ({
	id: t.text("id").primaryKey(),
	itemName: t.text("itemName").notNull(),
	description: t.text("description").notNull(),
	quantity: t.integer("quantity").notNull(),
	unit: t.text("unit").notNull(),
	condition: t.text("condition").notNull(),
	donor: t.text("donor"),
	receivedDate: t.timestamp("receivedDate", { mode: "date" }).notNull(),
	remarks: t.text("remarks"),
	status: t.text("status").default("pending").notNull(),
	type: t.text("type").notNull(),
	department: t.text("department"),
	receivedBy: t.text("receivedBy"),
	receivedFrom: t.text("receivedFrom"),
	category: t.text("category"),
	supplier: t.text("supplier"),
	expiryDate: t.timestamp("expiryDate", { mode: "date" }),
	storageLocation: t.text("storageLocation"),
	serialNumber: t.text("serialNumber"),
	model: t.text("model"),
	manufacturer: t.text("manufacturer"),
	purchasePrice: t.doublePrecision("purchasePrice"),
	location: t.text("location"),
	purchaseDate: t.timestamp("purchaseDate", { mode: "date" }),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
}))

export const completionCertificates = createTable("completion_certificates", t => ({
	id: t.text("id").primaryKey(),
	referenceNo: t.text("referenceNo").notNull(),
	contractorName: t.text("contractorName").notNull(),
	projectTitle: t.text("projectTitle").notNull(),
	contractAmount: t.doublePrecision("contractAmount").notNull(),
	completionDate: t.timestamp("completionDate", { mode: "date" }).notNull(),
	inspectionDate: t.timestamp("inspectionDate", { mode: "date" }).notNull(),
	status: completionStatusEnum("status").default("PENDING").notNull(),
	inspectionFindings: t.text("inspectionFindings"),
	supportingDocs: t.boolean("supportingDocs").default(false).notNull(),
	remarks: t.text("remarks"),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
}))

export const productTypes = createTable("product_types", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	description: t.text("description"),
	status: t.text("status").default("Active").notNull(),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
}))

export const purchaseOrders = createTable("purchase_orders", t => ({
	id: t.text("id").primaryKey(),
	po_number: t.text("po_number").unique().notNull(),
	requisition_id: t.text("requisition_id"),
	supplier_id: t.text("supplier_id").references(() => supplierDetails.id).notNull(),
	supplier_name: t.text("supplier_name").notNull(),
	total_amount: t.doublePrecision("total_amount").notNull(),
	date_created: t.timestamp("date_created", { mode: "date" }).defaultNow().notNull(),
	status: purchaseOrderStatusEnum("status").default("PENDING").notNull(),
	stocked: t.boolean("stocked").default(false).notNull(),
	receipts: t.text("receipts").array().default([]).notNull(),
	notes: t.text("notes"),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
}))

export const purchaseOrderItems = createTable("purchase_order_items", t => ({
	id: t.text("id").primaryKey(),
	purchase_order_id: t.text("purchase_order_id").references(() => purchaseOrders.id, { onDelete: "cascade" }).notNull(),
	item_name: t.text("item_name").notNull(),
	description: t.text("description"),
	quantity: t.integer("quantity").notNull(),
	unit_price: t.doublePrecision("unit_price").notNull(),
	total_price: t.doublePrecision("total_price").notNull(),
	unit_of_measure: t.text("unit_of_measure"),
	created_at: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updated_at: t.timestamp("updated_at", { mode: "date" }).notNull(),
	status: purchaseOrderItemStatusEnum("status").default("PENDING").notNull(),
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
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
	expiresAt: t.timestamp("expires_at").notNull(),
	ipAddress: t.text("ip_address"),
	userAgent: t.text("user_agent"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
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
		accessTokenExpiresAt: t.timestamp("access_token_expires_at"),
		refreshTokenExpiresAt: t.timestamp("refresh_token_expires_at"),
		scope: t.text("scope"),
		password: t.text("password"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [primaryKey({ columns: [t.providerId, t.accountId] }), index("account_user_id_idx").on(t.userId)]
)

export const verifications = createTable(
	"verifications",
	t => ({
		id: t.text("id"),
		identifier: t.text("identifier").notNull(),
		value: t.text("value").notNull(),
		expiresAt: t.timestamp("expires_at").notNull(),
		createdAt: t.timestamp("created_at").defaultNow(),
		updatedAt: t.timestamp("updated_at").defaultNow(),
	}),
	t => [primaryKey({ columns: [t.identifier, t.value] })]
)

export const todos = createTable("todos", t => ({
	id: t.serial("id").primaryKey(),
	title: t.text("title").notNull(),
	completed: t.boolean("completed").notNull().default(false),
	authorId: t.text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

// ============================================================================
// RELATIONS (AUTH/TODO)
// ============================================================================

export const relations = defineRelations({ users, userEsigns, sessions, accounts, todos }, r => ({
	users: {
		esign: r.one.userEsigns({ from: r.users.id, to: r.userEsigns.userId }),
		sessions: r.many.sessions(),
		accounts: r.many.accounts(),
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
	todos: {
		author: r.one.users({ from: r.todos.authorId, to: r.users.id }),
	},
}))

// ============================================================================
// SCHEMA
// ============================================================================

export const schema = Object.assign({
	procurementMethodEnum,
	budgetTypeEnum,
	projectStatusEnum,
	approvalStatusEnum,
	entityTypeEnum,
	requestStatusEnum,
	userTypeEnum,
	userRoleEnum,
	contractStatusEnum,
	assetStatusEnum,
	disposalStatusEnum,
	assetConditionEnum,
	acquisitionSourceEnum,
	depreciationMethodEnum,
	acquisitionStatusEnum,
	assetIssuanceStatusEnum,
	assetTransferStatusEnum,
	assetReturnStatusEnum,
	assetPulloutStatusEnum,
	paymentMethodEnum,
	auditActionEnum,
	notificationTypeEnum,
	eventModeEnum,
	eventTypeEnum,
	completionStatusEnum,
	vatTypeEnum,
	purchaseOrderItemStatusEnum,
	drStatusEnum,
	purchaseOrderStatusEnum,
	ppmp,
	ppmpProjects,
	procurementProcess,
	procurementModes,
	fundingSources,
	budgets,
	userBudgets,
	ppmpItems,
	ppmpSchedules,
	approvals,
	approvers,
	entities,
	app,
	purchaseRequests,
	vendorInfo,
	departments,
	buildings,
	offices,
	users,
	contracts,
	inspectionAcceptance,
	payments,
	auditTrail,
	notifications,
	documents,
	conferenceEvents,
	invitations,
	paymentTerms,
	categories,
	assets,
	assetAcquisitions,
	assetAcquisitionItems,
	repairHistory,
	assetIssuances,
	assetIssuanceItems,
	assetTransfers,
	assetReturns,
	assetReturnItems,
	assetPullouts,
	assetDisposals,
	assetDisposalItems,
	depreciationRecords,
	transfers,
	items,
	warehouses,
	locations,
	propertyTypes,
	persons,
	documentCategories,
	requestItems,
	requestItemDetails,
	deliveryReceipts,
	inventoryLocations,
	inventory,
	deliveryReceiptItems,
	supplierDetails,
	ics,
	iar,
	rpci,
	rpcppe,
	rpcppeItems,
	iirup,
	iirupItems,
	ptr,
	ptrItems,
	par,
	parItems,
	rlsddp,
	rlsddpItems,
	obligationRequests,
	stockRequests,
	stocks,
	stockDetails,
	deliveredStock,
	quotationRequests,
	supplierItems,
	receiving,
	completionCertificates,
	productTypes,
	purchaseOrders,
	purchaseOrderItems,
	twoFactors,
	userEsigns,
	sessions,
	accounts,
	verifications,
	todos,
}, relations)
