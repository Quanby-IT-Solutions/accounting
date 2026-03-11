/**
 * Complete database seed (5 rows per table in current schema)
 * Run with: pnpm --filter @repo/db seed
 */

import { config } from "dotenv"
import { randomBytes, randomUUID, scrypt as scryptCallback, type ScryptOptions } from "node:crypto"
import { and, eq, inArray, like } from "drizzle-orm"

config()

import { createDBClient } from "./client.js"
import {
	accounts,
	approvalWorkflowSteps,
	approvalWorkflows,
	buildings,
	documentApprovalSteps,
	documentApprovals,
	departments,
	gamActivityLogs,
	gamFieldRegistry,
	gamPageCollections,
	iirupReports,
	iiruspReports,
	inspectionAndAcceptanceReports,
	inventoryCustodianSlips,
	itrReports,
	offices,
	purchaseRequests,
	propertyAcknowledgementReceipts,
	propertyCards,
	propertyTransferReports,
	ppelcReports,
	requisitionAndIssueSlips,
	regSpiReports,
	reportOfSuppliesAndMaterialsIssued,
	rpcppeReports,
	rpcspReports,
	rrspReports,
	rspiReports,
	rlsddpReports,
	sessions,
	spcReports,
	splcReports,
	stockCards,
	todos,
	twoFactors,
	userEsigns,
	users,
	verifications,
	wasteMaterialReports,
} from "./schema.js"

const db = createDBClient()

const SEED_PREFIX = "seed"
const PASSWORD = "password123"

const now = new Date()
const plusDays = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

const departmentRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${SEED_PREFIX}-dept-${i + 1}`,
	name: `Seed Department ${i + 1}`,
	deptCode: `SD-${String(i + 1).padStart(2, "0")}`,
}))

const buildingRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${SEED_PREFIX}-bldg-${i + 1}`,
	name: `Seed Building ${i + 1}`,
	address: `Seed Campus Block ${i + 1}`,
	numberOfFloors: 2 + i,
	dateConstructed: plusDays(-(365 * (10 - i))),
}))

const officeRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${SEED_PREFIX}-office-${i + 1}`,
	departmentId: departmentRows[i]?.id ?? null,
	buildingId: buildingRows[i]?.id ?? null,
	name: `Seed Office ${i + 1}`,
	roomNumber: `R-${100 + i}`,
}))

const userRows = [
	{
		id: `${SEED_PREFIX}-user-1`,
		email: "seed.superadmin@gmail.com",
		name: "Seed Super Admin",
		firstname: "Seed",
		lastname: "Superadmin",
		role: "superadmin" as const,
		phoneNumber: "+639170000001",
		address: "Seed Address 1",
		nationality: "Filipino",
		birthdate: "1990-01-01",
		gender: "Male",
		position: "System Administrator",
		userType: "SuperAdmin" as const,
		isAdmin: true,
		officeId: officeRows[0]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-2`,
		email: "seed.supply@gmail.com",
		name: "Seed Supply Officer",
		firstname: "Seed",
		lastname: "Supply",
		role: "supply" as const,
		phoneNumber: "+639170000002",
		address: "Seed Address 2",
		nationality: "Filipino",
		birthdate: "1991-02-02",
		gender: "Female",
		position: "Supply Officer",
		userType: "Admin" as const,
		isAdmin: false,
		officeId: officeRows[1]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-3`,
		email: "seed.inspection@gmail.com",
		name: "Seed Inspection Officer",
		firstname: "Seed",
		lastname: "Inspection",
		role: "inspection" as const,
		phoneNumber: "+639170000003",
		address: "Seed Address 3",
		nationality: "Filipino",
		birthdate: "1992-03-03",
		gender: "Male",
		position: "Inspection Officer",
		userType: "User" as const,
		isAdmin: false,
		officeId: officeRows[2]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-4`,
		email: "seed.enduser@gmail.com",
		name: "Seed End User",
		firstname: "Seed",
		lastname: "Enduser",
		role: "enduser" as const,
		phoneNumber: "+639170000004",
		address: "Seed Address 4",
		nationality: "Filipino",
		birthdate: "1993-04-04",
		gender: "Female",
		position: "Administrative Aide",
		userType: "User" as const,
		isAdmin: false,
		officeId: officeRows[3]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-5`,
		email: "seed.accounting@gmail.com",
		name: "Seed Accounting Officer",
		firstname: "Seed",
		lastname: "Accounting",
		role: "accounting" as const,
		phoneNumber: "+639170000005",
		address: "Seed Address 5",
		nationality: "Filipino",
		birthdate: "1994-05-05",
		gender: "Male",
		position: "Accounting Officer",
		userType: "Head" as const,
		isAdmin: false,
		officeId: officeRows[4]?.id ?? null,
	},
]

type FieldSpec = {
	key: string
	label: string
	dataType: string
	required?: boolean
}

const pageModuleKeys = [
	"reports-pr",
	"reports-ris",
	"reports-stock-card",
	"reports-property-card",
	"reports-iar",
	"reports-rsmi",
	"reports-wmr",
	"reports-ptr",
	"reports-iirup",
	"reports-ppelc",
	"reports-spc",
	"reports-splc",
	"reports-regspi",
	"reports-itr",
	"reports-rrsp",
	"reports-rspi",
	"reports-rpcsp",
	"reports-rlsddsp",
	"reports-iirusp",
	"reports-ics",
	"reports-par",
	"reports-rpci",
	"reports-rpcppe",
	"reports-rlsddp",
	"reports-compile-reports",
	"supply-inventory-item",
	"supply-batch-expiry-monitoring",
	"supply-picking-criteria",
	"inventory-barcode-operations",
	"asset-asset-property",
	"asset-depreciation-tracking",
	"supply-request-item",
	"enduser-request-item",
	"enduser-inventory-items",
]

function standardWorkbenchFieldSpecs(): FieldSpec[] {
	return [
		{ key: "search", label: "Search", dataType: "text" },
		{ key: "status_filter", label: "Status Filter", dataType: "select" },
		{ key: "action_reason", label: "Action Reason", dataType: "text" },
		{ key: "record_no", label: "Record No", dataType: "text" },
		{ key: "primary_detail", label: "Primary Detail", dataType: "text" },
		{ key: "secondary_detail", label: "Secondary Detail", dataType: "text" },
		{ key: "status", label: "Status", dataType: "status" },
		{ key: "trail", label: "Trail", dataType: "text" },
		{ key: "actions", label: "Actions", dataType: "action" },
		{ key: "total", label: "Total", dataType: "number" },
		{ key: "draft", label: "Draft", dataType: "number" },
		{ key: "submitted", label: "Submitted", dataType: "number" },
		{ key: "approved", label: "Approved", dataType: "number" },
		{ key: "closed", label: "Closed", dataType: "number" },
	]
}

const customFieldCatalog: Record<string, FieldSpec[]> = {
	"reports-pr": [
		{ key: "pr_no", label: "PR No.", dataType: "text", required: true },
		{ key: "project_title", label: "Project Title", dataType: "text", required: true },
		{ key: "purpose", label: "Purpose", dataType: "text", required: true },
		{ key: "entity_name", label: "Entity Name", dataType: "text", required: true },
		{ key: "fund_cluster", label: "Fund Cluster", dataType: "text", required: true },
		{ key: "fund_source", label: "Fund Source", dataType: "text", required: true },
		{ key: "fund_type", label: "Fund Type", dataType: "text", required: true },
		{ key: "office_section", label: "Office/Section", dataType: "text", required: true },
		{ key: "responsibility_center_code", label: "Responsibility Center Code", dataType: "text", required: true },
		{ key: "requested_by", label: "Requested By", dataType: "text" },
		{ key: "approved_by", label: "Approved By", dataType: "text" },
		{ key: "items", label: "Items", dataType: "json", required: true },
	],
	"reports-ics": [
		{ key: "item_code", label: "Item Code", dataType: "text", required: true },
		{ key: "item_name", label: "Item Name", dataType: "text", required: true },
		{ key: "custodian", label: "Custodian", dataType: "text", required: true },
		{ key: "office", label: "Office", dataType: "text", required: true },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "unit_cost", label: "Unit Cost", dataType: "number", required: true },
		{ key: "custody_date", label: "Custody Date", dataType: "date", required: true },
		{ key: "classification", label: "Classification", dataType: "text", required: true },
		{ key: "source_acquisition", label: "Source Acquisition", dataType: "text", required: true },
		{ key: "registry_ref", label: "Registry Ref", dataType: "text", required: true },
	],
	"reports-par": [
		{ key: "property_no", label: "Property No.", dataType: "text", required: true },
		{ key: "description", label: "Description", dataType: "text", required: true },
		{ key: "accountable_officer", label: "Accountable Officer", dataType: "text", required: true },
		{ key: "issuing_office", label: "Issuing Office", dataType: "text", required: true },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "available_qty", label: "Available Qty", dataType: "number" },
		{ key: "issued_date", label: "Issued Date", dataType: "date", required: true },
		{ key: "source_doc", label: "Source Document", dataType: "text", required: true },
	],
	"reports-rlsddp": [
		{ key: "incident_type", label: "Incident Type", dataType: "text", required: true },
		{ key: "property_no", label: "Property No.", dataType: "text", required: true },
		{ key: "property_name", label: "Property Name", dataType: "text", required: true },
		{ key: "incident_date", label: "Incident Date", dataType: "date", required: true },
		{ key: "location", label: "Location", dataType: "text", required: true },
		{ key: "accountable_officer", label: "Accountable Officer", dataType: "text", required: true },
		{ key: "narrative", label: "Narrative", dataType: "text", required: true },
		{ key: "attachments", label: "Attachments", dataType: "json" },
		{ key: "flagged_property", label: "Flagged Property", dataType: "boolean" },
	],
	"reports-rpci": [
		{ key: "period", label: "Period", dataType: "text", required: true },
		{ key: "fund_cluster", label: "Fund Cluster", dataType: "text", required: true },
		{ key: "item_code", label: "Item Code", dataType: "text", required: true },
		{ key: "item_name", label: "Item Name", dataType: "text", required: true },
		{ key: "warehouse", label: "Warehouse", dataType: "text", required: true },
		{ key: "card_qty", label: "Card Qty", dataType: "number", required: true },
		{ key: "physical_qty", label: "Physical Qty", dataType: "number", required: true },
		{ key: "explanation", label: "Explanation", dataType: "text" },
	],
	"reports-rpcppe": [
		{ key: "year", label: "Year", dataType: "text", required: true },
		{ key: "property_no", label: "Property No.", dataType: "text", required: true },
		{ key: "asset_name", label: "Asset Name", dataType: "text", required: true },
		{ key: "property_type", label: "Property Type", dataType: "text", required: true },
		{ key: "custodian", label: "Custodian", dataType: "text", required: true },
		{ key: "record_qty", label: "Record Qty", dataType: "number", required: true },
		{ key: "physical_qty", label: "Physical Qty", dataType: "number", required: true },
		{ key: "condition", label: "Condition", dataType: "text", required: true },
	],
	"reports-compile-reports": [
		{ key: "period", label: "Period", dataType: "text", required: true },
		{ key: "fund_cluster", label: "Fund Cluster", dataType: "text", required: true },
		{ key: "package_name", label: "Package Name", dataType: "text", required: true },
		{ key: "required_reports_approved", label: "Required Reports Approved", dataType: "number" },
		{ key: "package_readiness", label: "Package Readiness", dataType: "status" },
	],
	"supply-inventory-item": [
		{ key: "item_code", label: "Item Code", dataType: "text", required: true },
		{ key: "product", label: "Product", dataType: "text", required: true },
		{ key: "category", label: "Category", dataType: "text", required: true },
		{ key: "uom", label: "UOM", dataType: "text", required: true },
		{ key: "warehouse", label: "Warehouse", dataType: "text", required: true },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "min_stock", label: "Min Stock", dataType: "number", required: true },
		{ key: "transaction_type", label: "Transaction Type", dataType: "text", required: true },
		{ key: "reference_doc", label: "Reference Document", dataType: "text", required: true },
	],
	"supply-batch-expiry-monitoring": [
		{ key: "item_code", label: "Item Code", dataType: "text", required: true },
		{ key: "item_name", label: "Item Name", dataType: "text", required: true },
		{ key: "batch_no", label: "Batch No", dataType: "text", required: true },
		{ key: "mfg_date", label: "Manufacturing Date", dataType: "date", required: true },
		{ key: "expiry_date", label: "Expiry Date", dataType: "date", required: true },
		{ key: "on_hand", label: "On Hand", dataType: "number", required: true },
		{ key: "status", label: "Batch Status", dataType: "status", required: true },
	],
	"supply-picking-criteria": [
		{ key: "category", label: "Category", dataType: "text", required: true },
		{ key: "warehouse", label: "Warehouse", dataType: "text", required: true },
		{ key: "policy", label: "Policy", dataType: "text", required: true },
		{ key: "effective_date", label: "Effective Date", dataType: "date", required: true },
		{ key: "version", label: "Version", dataType: "number", required: true },
		{ key: "override_reason", label: "Override Reason", dataType: "text" },
	],
	"inventory-barcode-operations": [
		{ key: "item_code", label: "Item Code", dataType: "text", required: true },
		{ key: "serial", label: "Serial", dataType: "text", required: true },
		{ key: "barcode", label: "Barcode", dataType: "text", required: true },
		{ key: "mode", label: "Scan Mode", dataType: "text", required: true },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "reference_doc", label: "Reference Document", dataType: "text", required: true },
		{ key: "session", label: "Session", dataType: "text", required: true },
	],
	"asset-asset-property": [
		{ key: "property_no", label: "Property No.", dataType: "text", required: true },
		{ key: "asset_name", label: "Asset Name", dataType: "text", required: true },
		{ key: "asset_class", label: "Asset Class", dataType: "text", required: true },
		{ key: "acquired_on", label: "Acquired On", dataType: "date", required: true },
		{ key: "acquisition_cost", label: "Acquisition Cost", dataType: "number", required: true },
		{ key: "custodian", label: "Custodian", dataType: "text", required: true },
		{ key: "location", label: "Location", dataType: "text", required: true },
		{ key: "status", label: "Asset Status", dataType: "status", required: true },
	],
	"asset-depreciation-tracking": [
		{ key: "property_no", label: "Property No.", dataType: "text", required: true },
		{ key: "asset_name", label: "Asset Name", dataType: "text", required: true },
		{ key: "method", label: "Method", dataType: "text", required: true },
		{ key: "useful_life_years", label: "Useful Life (Years)", dataType: "number", required: true },
		{ key: "acquisition_cost", label: "Acquisition Cost", dataType: "number", required: true },
		{ key: "residual_value", label: "Residual Value", dataType: "number", required: true },
		{ key: "accumulated_depreciation", label: "Accumulated Depreciation", dataType: "number", required: true },
		{ key: "book_value", label: "Book Value", dataType: "number", required: true },
	],
	"supply-request-item": [
		{ key: "department", label: "Department", dataType: "text", required: true },
		{ key: "requested_by", label: "Requested By", dataType: "text", required: true },
		{ key: "item_description", label: "Item Description", dataType: "text", required: true },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "required_date", label: "Required Date", dataType: "date", required: true },
		{ key: "status", label: "Status", dataType: "status", required: true },
	],
	"enduser-request-item": [
		{ key: "department", label: "Department", dataType: "text", required: true },
		{ key: "requested_by", label: "Requested By", dataType: "text", required: true },
		{ key: "item_description", label: "Item Description", dataType: "text", required: true },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "required_date", label: "Required Date", dataType: "date", required: true },
		{ key: "status", label: "Status", dataType: "status", required: true },
	],
	"enduser-inventory-items": [
		{ key: "product", label: "Product", dataType: "text", required: true },
		{ key: "property_code", label: "Property Code", dataType: "text" },
		{ key: "category", label: "Category", dataType: "text" },
		{ key: "warehouse", label: "Warehouse", dataType: "text" },
		{ key: "quantity", label: "Quantity", dataType: "number", required: true },
		{ key: "status", label: "Status", dataType: "status", required: true },
		{ key: "date_added", label: "Date Added", dataType: "text" },
	],
}

const gamFieldRegistryRows = pageModuleKeys.flatMap((moduleKey, moduleIndex) => {
	const specs = customFieldCatalog[moduleKey] ?? standardWorkbenchFieldSpecs()
	return specs.map((spec, index) => ({
		moduleKey,
		sectionKey: index < 3 ? "filters" : index < 9 ? "table" : "metrics",
		fieldKey: spec.key,
		label: spec.label,
		dataType: spec.dataType,
		required: spec.required ?? false,
		createdAt: plusDays(-(moduleIndex + 1)),
		updatedAt: plusDays(-(moduleIndex + 1)),
	}))
})

const workbenchModuleKeys = [
	"reports-ris",
	"reports-stock-card",
	"reports-property-card",
	"reports-iar",
	"reports-rsmi",
	"reports-wmr",
	"reports-ptr",
	"reports-iirup",
	"reports-ppelc",
	"reports-spc",
	"reports-splc",
	"reports-regspi",
	"reports-itr",
	"reports-rrsp",
	"reports-rspi",
	"reports-rpcsp",
	"reports-rlsddsp",
	"reports-iirusp",
]

function createWorkbenchRows(moduleKey: string, index: number) {
	return Array.from({ length: 5 }, (_, rowIndex) => ({
		id: `${moduleKey.toUpperCase()}-${String(index * 5 + rowIndex + 1).padStart(4, "0")}`,
		values: {
			primary: `${moduleKey} primary detail ${rowIndex + 1}`,
			secondary: `${moduleKey} secondary detail ${rowIndex + 1}`,
			date: plusDays(-(index + rowIndex + 1)).toISOString().slice(0, 10),
		},
		status: rowIndex % 3 === 0 ? "Approved" : rowIndex % 2 === 0 ? "Submitted" : "Draft",
		note: "Seeded from database",
		updatedAt: plusDays(-(index + rowIndex + 1)).toISOString(),
		updatedBy: "reports.user",
	}))
}

function ensureMinimumCollectionRows(payload: unknown, moduleKey: string, collectionKey: string) {
	if (!Array.isArray(payload) || payload.length >= 5) return payload

	const seed = payload[0]
	if (seed === undefined) return payload

	const clones = Array.from({ length: 5 - payload.length }, (_, idx) => {
		if (typeof seed === "string") return `${seed}-${idx + 2}`
		if (typeof seed === "number") return seed + idx + 1
		if (typeof seed === "boolean") return seed
		if (seed && typeof seed === "object") {
			const copy = { ...(seed as Record<string, unknown>) }
			if ("id" in copy) {
				copy.id = `${String(copy.id)}-${idx + 2}`
			} else {
				copy.id = `${moduleKey}-${collectionKey}-${idx + 2}`
			}
			return copy
		}
		return seed
	})

	return [...payload, ...clones]
}

const firstSeedUserId = userRows[0]?.id ?? `${SEED_PREFIX}-user-1`
const seedOfficeName = officeRows[0]?.name ?? "Seed Office 1"
const seedApproverId = userRows[1]?.id ?? firstSeedUserId
const seedPreparerId = userRows[4]?.id ?? firstSeedUserId

const purchaseRequestRows = Array.from({ length: 5 }, (_, i) => ({
	prNo: `SEED-PR-2026-${String(i + 1).padStart(4, "0")}`,
	projectTitle: `Seed Procurement Project ${i + 1}`,
	purpose: `Seed purpose ${i + 1}`,
	entityName: "PCIC Asset",
	fundCluster: `FC-${i + 1}`,
	fundSource: "General Fund",
	fundType: "MOOE",
	officeSection: seedOfficeName,
	responsibilityCenterCode: `RCC-${i + 1}`,
	status: i % 2 === 0 ? "Submitted" : "Draft",
	requestedById: userRows[3]?.id ?? firstSeedUserId,
	approvedById: seedApproverId,
	officeId: officeRows[i]?.id ?? officeRows[0]?.id ?? null,
	items: [{ description: `Seed Item ${i + 1}`, quantity: i + 1, unitCost: 100 * (i + 1) }],
	remarks: "Seed PR row",
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const requisitionAndIssueSlipRows = Array.from({ length: 5 }, (_, i) => ({
	risNo: `SEED-RIS-2026-${String(i + 1).padStart(4, "0")}`,
	requestRef: purchaseRequestRows[i]?.prNo ?? purchaseRequestRows[0]?.prNo ?? null,
	itemName: `Seed RIS Item ${i + 1}`,
	stockOnHand: String(100 + i * 10),
	quantityIssued: String(5 + i),
	requisitioner: userRows[3]?.name ?? "Seed Requisitioner",
	approver: userRows[1]?.name ?? "Seed Approver",
	issueDate: plusDays(-(i + 1)),
	status: i % 2 === 0 ? "Approved" : "Submitted",
	officeId: officeRows[i]?.id ?? officeRows[0]?.id ?? null,
	processedById: userRows[1]?.id ?? firstSeedUserId,
	remarks: "Seed RIS row",
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const stockCardRows = Array.from({ length: 5 }, (_, i) => ({
	stockCardNo: `SEED-SC-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-ITM-${i + 1}`,
	itemName: `Seed Stock Item ${i + 1}`,
	warehouse: `WH-${i + 1}`,
	receiptQty: String(20 + i),
	issueQty: String(5 + i),
	balanceQty: String(15 + i),
	referenceDoc: requisitionAndIssueSlipRows[i]?.risNo ?? null,
	transactionDate: plusDays(-(i + 1)),
	status: "Approved",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const propertyCardRows = Array.from({ length: 5 }, (_, i) => ({
	propertyCardNo: `SEED-PC-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `SEED-PROP-${i + 1}`,
	description: `Seed property description ${i + 1}`,
	custodian: userRows[3]?.name ?? "Seed Custodian",
	location: `Seed Room ${100 + i}`,
	actionType: i % 2 === 0 ? "Issue" : "Transfer",
	referenceDoc: `SEED-REF-${i + 1}`,
	actionDate: plusDays(-(i + 1)),
	status: "Submitted",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const iarRows = Array.from({ length: 5 }, (_, i) => ({
	iarNo: `SEED-IAR-2026-${String(i + 1).padStart(4, "0")}`,
	poNo: `SEED-PO-2026-${String(i + 1).padStart(4, "0")}`,
	supplier: `Seed Supplier ${i + 1}`,
	deliveryDate: plusDays(-(i + 1)),
	itemName: `Seed Delivery Item ${i + 1}`,
	acceptedQty: String(10 + i),
	rejectedQty: String(i % 2),
	inspectionRemarks: "Seed inspection remarks",
	status: "Approved",
	inspectedById: userRows[2]?.id ?? firstSeedUserId,
	approvedById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const icsRows = Array.from({ length: 5 }, (_, i) => ({
	icsNo: `SEED-ICS-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-ICS-ITM-${i + 1}`,
	itemName: `Seed ICS Item ${i + 1}`,
	custodian: userRows[3]?.name ?? "Seed Custodian",
	office: seedOfficeName,
	quantity: String(i + 1),
	unitCost: String(1500 + i * 100),
	custodyDate: plusDays(-(i + 1)),
	classification: "Semi-Expendable",
	sourceAcquisition: "Procurement",
	registryRef: iarRows[i]?.iarNo ?? null,
	status: "Approved",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const parRows = Array.from({ length: 5 }, (_, i) => ({
	parNo: `SEED-PAR-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `SEED-PPE-${i + 1}`,
	description: `Seed PAR Property ${i + 1}`,
	accountableOfficer: userRows[3]?.name ?? "Seed Officer",
	issuingOffice: seedOfficeName,
	quantity: "1",
	availableQty: "1",
	issuedDate: plusDays(-(i + 1)),
	sourceDoc: icsRows[i]?.icsNo ?? null,
	status: "Approved",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rsmiRows = Array.from({ length: 5 }, (_, i) => ({
	rsmiNo: `SEED-RSMI-2026-${String(i + 1).padStart(4, "0")}`,
	period: `2026-0${i + 1}`,
	office: seedOfficeName,
	itemCategory: "Office Supplies",
	totalIssuedQty: String(20 + i * 2),
	totalIssuedValue: String(5000 + i * 500),
	fundCluster: `FC-${i + 1}`,
	status: "Approved",
	createdById: seedPreparerId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const wmrRows = Array.from({ length: 5 }, (_, i) => ({
	wmrNo: `SEED-WMR-2026-${String(i + 1).padStart(4, "0")}`,
	sourceProcess: "Warehouse Cleanup",
	wasteType: i % 2 === 0 ? "Damaged Packaging" : "Defective Item",
	quantity: String(3 + i),
	assessedValue: String(300 + i * 50),
	disposition: "For disposal",
	referenceDoc: `SEED-WMR-REF-${i + 1}`,
	status: "Submitted",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rlsddpRows = Array.from({ length: 5 }, (_, i) => ({
	rlsddpNo: `SEED-RLSDDP-2026-${String(i + 1).padStart(4, "0")}`,
	incidentType: i % 2 === 0 ? "Loss" : "Damage",
	propertyNo: `SEED-PROP-${i + 1}`,
	propertyName: `Seed Property ${i + 1}`,
	incidentDate: plusDays(-(i + 1)),
	location: `Seed Site ${i + 1}`,
	accountableOfficer: userRows[3]?.name ?? "Seed Officer",
	narrative: `Seed narrative ${i + 1}`,
	attachments: [`seed-attachment-${i + 1}.pdf`],
	flaggedProperty: i % 2 === 0,
	status: "Submitted",
	createdById: userRows[2]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const ptrRows = Array.from({ length: 5 }, (_, i) => ({
	ptrNo: `SEED-PTR-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `SEED-PROP-${i + 1}`,
	fromOfficer: userRows[3]?.name ?? "Seed From",
	toOfficer: userRows[4]?.name ?? "Seed To",
	transferDate: plusDays(-(i + 1)),
	reason: `Seed transfer reason ${i + 1}`,
	sourceDoc: parRows[i]?.parNo ?? null,
	status: "Approved",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	approvedById: seedApproverId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const iirupRows = Array.from({ length: 5 }, (_, i) => ({
	iirupNo: `SEED-IIRUP-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `SEED-PROP-${i + 1}`,
	description: `Seed Unserviceable ${i + 1}`,
	condition: "Unserviceable",
	recommendedDisposition: "Auction",
	inspectionDate: plusDays(-(i + 1)),
	committeeLead: userRows[2]?.name ?? "Seed Committee",
	status: "Submitted",
	createdById: userRows[2]?.id ?? firstSeedUserId,
	approvedById: seedApproverId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const ppelcRows = Array.from({ length: 5 }, (_, i) => ({
	ppelcNo: `SEED-PPELC-2026-${String(i + 1).padStart(4, "0")}`,
	period: `2026-0${i + 1}`,
	assetClass: "Machinery and Equipment",
	beginningBalance: String(100000 + i * 1000),
	additions: String(5000 + i * 500),
	deductions: String(1000 + i * 100),
	endingBalance: String(104000 + i * 1400),
	status: "Approved",
	preparedById: seedPreparerId,
	certifiedById: seedApproverId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rpcppeRows = Array.from({ length: 5 }, (_, i) => ({
	rpcppeNo: `SEED-RPCPPE-2026-${String(i + 1).padStart(4, "0")}`,
	year: "2026",
	propertyNo: `SEED-PPE-${i + 1}`,
	assetName: `Seed Asset ${i + 1}`,
	propertyType: "PPE",
	custodian: userRows[3]?.name ?? "Seed Custodian",
	recordQty: "1",
	physicalQty: i % 2 === 0 ? "1" : "0",
	condition: i % 2 === 0 ? "Good" : "Missing",
	status: "Submitted",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const spcRows = Array.from({ length: 5 }, (_, i) => ({
	spcNo: `SEED-SPC-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-SPC-ITM-${i + 1}`,
	itemName: `Seed SPC Item ${i + 1}`,
	warehouse: `WH-${i + 1}`,
	stockNo: `STK-${i + 1}`,
	unit: "pcs",
	unitCost: String(100 + i * 10),
	onHandQty: String(50 + i),
	status: "Approved",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const splcRows = Array.from({ length: 5 }, (_, i) => ({
	splcNo: `SEED-SPLC-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `SEED-PPE-${i + 1}`,
	description: `Seed SPLC Property ${i + 1}`,
	location: `Seed Building ${i + 1}`,
	custodian: userRows[3]?.name ?? "Seed Custodian",
	acquisitionCost: String(15000 + i * 1000),
	accumulatedDepreciation: String(2000 + i * 200),
	bookValue: String(13000 + i * 800),
	status: "Approved",
	createdById: seedPreparerId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const regSpiRows = Array.from({ length: 5 }, (_, i) => ({
	regSpiNo: `SEED-REGSPI-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-REGSPI-ITM-${i + 1}`,
	itemName: `Seed RegSPI Item ${i + 1}`,
	stockNo: `RS-${i + 1}`,
	unit: "pcs",
	quantity: String(30 + i),
	unitCost: String(120 + i * 10),
	totalCost: String((30 + i) * (120 + i * 10)),
	status: "Approved",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const itrRows = Array.from({ length: 5 }, (_, i) => ({
	itrNo: `SEED-ITR-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-ITR-ITM-${i + 1}`,
	itemName: `Seed ITR Item ${i + 1}`,
	fromLocation: `WH-${i + 1}`,
	toLocation: `OFF-${i + 1}`,
	transferQty: String(2 + i),
	transferDate: plusDays(-(i + 1)),
	reason: `Seed transfer reason ${i + 1}`,
	status: "Submitted",
	createdById: userRows[1]?.id ?? firstSeedUserId,
	approvedById: seedApproverId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rrspRows = Array.from({ length: 5 }, (_, i) => ({
	rrspNo: `SEED-RRSP-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-RRSP-ITM-${i + 1}`,
	itemName: `Seed RRSP Item ${i + 1}`,
	receivedQty: String(10 + i),
	inspectedQty: String(10 + i),
	acceptedQty: String(9 + i),
	rejectedQty: "1",
	inspectionDate: plusDays(-(i + 1)),
	status: "Approved",
	createdById: userRows[2]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rspiRows = Array.from({ length: 5 }, (_, i) => ({
	rspiNo: `SEED-RSPI-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode: `SEED-RSPI-ITM-${i + 1}`,
	itemName: `Seed RSPI Item ${i + 1}`,
	beginningQty: String(100 + i),
	receivedQty: String(20 + i),
	issuedQty: String(10 + i),
	endingQty: String(110 + i),
	period: `2026-0${i + 1}`,
	status: "Approved",
	createdById: userRows[4]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rpcspRows = Array.from({ length: 5 }, (_, i) => ({
	rpcspNo: `SEED-RPCSP-2026-${String(i + 1).padStart(4, "0")}`,
	period: `2026-0${i + 1}`,
	fundCluster: `FC-${i + 1}`,
	itemCode: `SEED-RPCSP-ITM-${i + 1}`,
	itemName: `Seed RPCSP Item ${i + 1}`,
	cardQty: String(50 + i),
	physicalQty: String(49 + i),
	explanation: "Minor variance due to pending posting",
	status: "Submitted",
	createdById: seedPreparerId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const iiruspRows = Array.from({ length: 5 }, (_, i) => ({
	iiruspNo: `SEED-IIRUSP-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `SEED-LOWVAL-${i + 1}`,
	description: `Seed low-value unserviceable ${i + 1}`,
	condition: "Unserviceable",
	recommendedDisposition: "Discard",
	inspectionDate: plusDays(-(i + 1)),
	committeeLead: userRows[2]?.name ?? "Seed Committee",
	status: "Submitted",
	createdById: userRows[2]?.id ?? firstSeedUserId,
	approvedById: seedApproverId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const approvalWorkflowRows = Array.from({ length: 5 }, (_, i) => ({
	documentType: ["purchase_request", "ris", "iar", "par", "rpcppe"][i] ?? "purchase_request",
	name: `Seed Workflow ${i + 1}`,
	description: `Seed approval workflow for module ${i + 1}`,
	isActive: true,
	createdById: userRows[0]?.id ?? firstSeedUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const gamCollectionRows = [
	...workbenchModuleKeys.flatMap((moduleKey, i) => [
		{
			moduleKey,
			collectionKey: "rows",
			payload: createWorkbenchRows(moduleKey, i),
			updatedBy: userRows[i % userRows.length]?.id ?? null,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		},
		{
			moduleKey,
			collectionKey: "export-logs",
			payload: [
				{
					id: `EXP-${String(i + 1).padStart(4, "0")}`,
					format: "PDF",
					edAt: plusDays(-(i + 1)).toISOString(),
					filter: "seed",
				},
			],
			updatedBy: userRows[i % userRows.length]?.id ?? null,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		},
	]),
	{
		moduleKey: "reports-pr",
		collectionKey: "records",
		payload: purchaseRequestRows.map((row, i) => ({
			id: String(i + 1),
			prNo: row.prNo,
			projectTitle: row.projectTitle,
			purpose: row.purpose,
			entityName: row.entityName,
			fundCluster: row.fundCluster,
			fundSource: row.fundSource,
			fundType: row.fundType,
			officeSection: row.officeSection,
			responsibilityCenterCode: row.responsibilityCenterCode ?? "",
			requestedBy: userRows[3]?.name ?? "Seed End User",
			designation: "Admin Aide II",
			approvedBy: userRows[1]?.name ?? "Seed Supply Officer",
			items: (row.items as Array<{ description: string; quantity: number; unitCost: number }>).map((item, itemIdx) => ({
				id: `ITEM-${i + 1}-${itemIdx + 1}`,
				stockNo: `STK-${i + 1}-${itemIdx + 1}`,
				unit: "pcs",
				description: item.description,
				quantity: item.quantity,
				unitCost: item.unitCost,
			})),
			status: row.status === "Submitted" ? "Submitted" : "Draft",
			createdAt: row.createdAt.toISOString(),
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "reports-par",
		collectionKey: "records",
		payload: parRows.map((row, i) => ({
			id: `PAR-2026-${String(i + 1).padStart(4, "0")}`,
			propertyNo: row.propertyNo,
			description: row.description,
			accountableOfficer: row.accountableOfficer,
			issuingOffice: row.issuingOffice,
			quantity: Number(row.quantity),
			availableQty: Number(row.availableQty),
			issuedDate: row.issuedDate?.toISOString().slice(0, 10) ?? "",
			sourceDoc: row.sourceDoc ?? "",
			status: row.status === "Approved" ? "Approved" : "Submitted",
			updatedAt: row.updatedAt.toISOString(),
			updatedBy: "property.custodian",
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
	},
	{
		moduleKey: "reports-ics",
		collectionKey: "records",
		payload: icsRows.map((row, i) => ({
			id: `ICS-2026-${String(i + 1).padStart(4, "0")}`,
			itemCode: row.itemCode,
			itemName: row.itemName,
			custodian: row.custodian,
			office: row.office,
			quantity: Number(row.quantity),
			unitCost: Number(row.unitCost),
			custodyDate: row.custodyDate?.toISOString().slice(0, 10) ?? "",
			classification: "Semi-Expendable",
			sourceAcquisition: row.sourceAcquisition ?? "",
			registryRef: row.registryRef ?? "",
			status: "Approved",
			updatedAt: row.updatedAt.toISOString(),
			updatedBy: "supply.officer",
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-3),
		updatedAt: plusDays(-3),
	},
	{
		moduleKey: "reports-rpci",
		collectionKey: "rows",
		payload: rpcspRows.map((row, i) => ({
			id: String(i + 1),
			itemCode: row.itemCode,
			itemName: row.itemName,
			warehouse: `WH-${i + 1}`,
			cardQty: Number(row.cardQty),
			physicalQty: Number(row.physicalQty),
			explanation: row.explanation ?? "",
		})),
		updatedBy: userRows[4]?.id ?? null,
		createdAt: plusDays(-4),
		updatedAt: plusDays(-4),
	},
	{
		moduleKey: "reports-rpcppe",
		collectionKey: "rows",
		payload: rpcppeRows.map((row, i) => ({
			id: String(i + 1),
			propertyNo: row.propertyNo,
			assetName: row.assetName,
			propertyType: row.propertyType,
			custodian: row.custodian,
			recordQty: Number(row.recordQty),
			physicalQty: Number(row.physicalQty),
			condition: row.condition,
		})),
		updatedBy: userRows[4]?.id ?? null,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-5),
	},
	{
		moduleKey: "reports-rlsddp",
		collectionKey: "records",
		payload: rlsddpRows.map((row, i) => ({
			id: `RLSDDP-2026-${String(i + 1).padStart(4, "0")}`,
			incidentType: row.incidentType === "Damage" ? "Damaged" : "Lost",
			propertyNo: row.propertyNo,
			propertyName: row.propertyName,
			incidentDate: row.incidentDate?.toISOString().slice(0, 10) ?? "",
			location: row.location,
			accountableOfficer: row.accountableOfficer,
			narrative: row.narrative,
			attachments: row.attachments ?? [],
			status: "Filed",
			flaggedProperty: row.flaggedProperty,
			updatedAt: row.updatedAt.toISOString(),
			updatedBy: "accountable.officer",
		})),
		updatedBy: userRows[2]?.id ?? null,
		createdAt: plusDays(-6),
		updatedAt: plusDays(-6),
	},
	{
		moduleKey: "reports-compile-reports",
		collectionKey: "reports",
		payload: [
			{ key: "ICS", name: "Inventory Custodian Slip", required: true, status: "Approved", lastUpdated: plusDays(-1).toISOString() },
			{ key: "PAR", name: "Property Acknowledgement Receipt", required: true, status: "Approved", lastUpdated: plusDays(-1).toISOString() },
			{ key: "RLSDDP", name: "RLSDDP", required: true, status: "Approved", lastUpdated: plusDays(-1).toISOString() },
			{ key: "RPCI", name: "RPCI", required: true, status: "Approved", lastUpdated: plusDays(-1).toISOString() },
			{ key: "RPCPPE", name: "RPCPPE", required: true, status: "Approved", lastUpdated: plusDays(-1).toISOString() },
		],
		updatedBy: userRows[4]?.id ?? null,
		createdAt: plusDays(-7),
		updatedAt: plusDays(-7),
	},
	{
		moduleKey: "reports-compile-reports",
		collectionKey: "packages",
		payload: [
			{
				id: "GAM-PKG-0001",
				name: "Seed GAM Package",
				period: "2026-06",
				fundCluster: "Regular Agency Fund",
				version: 1,
				checksum: "PKG-0000SEED",
				status: "Draft",
				reportsIncluded: ["ICS", "PAR", "RLSDDP", "RPCI", "RPCPPE"],
				createdAt: plusDays(-7).toISOString(),
				updatedAt: plusDays(-7).toISOString(),
				updatedBy: "reports.coordinator",
			},
		],
		updatedBy: userRows[4]?.id ?? null,
		createdAt: plusDays(-7),
		updatedAt: plusDays(-7),
	},
	{
		moduleKey: "supply-inventory-item",
		collectionKey: "items",
		payload: stockCardRows.map((row, i) => ({
			id: `INV-${i + 1}`,
			itemCode: row.itemCode,
			product: row.itemName,
			category: "Office Supplies",
			uom: "pcs",
			warehouse: row.warehouse,
			quantity: Number(row.balanceQty),
			minStock: 10,
			status: Number(row.balanceQty) <= 0 ? "Out of Stock" : Number(row.balanceQty) <= 10 ? "Low Stock" : "In Stock",
			updatedAt: row.updatedAt.toISOString(),
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-8),
		updatedAt: plusDays(-8),
	},
	{
		moduleKey: "supply-inventory-item",
		collectionKey: "transactions",
		payload: requisitionAndIssueSlipRows.map((row, i) => ({
			id: `TXN-${String(i + 1).padStart(4, "0")}`,
			date: row.issueDate?.toISOString().slice(0, 10) ?? "",
			itemCode: stockCardRows[i]?.itemCode ?? `SEED-ITM-${i + 1}`,
			transactionType: "Issue",
			quantity: Number(row.quantityIssued),
			referenceDoc: row.risNo,
			enteredBy: "warehouse.staff",
			resultingQty: Number(stockCardRows[i]?.balanceQty ?? "0"),
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-8),
		updatedAt: plusDays(-8),
	},
	{
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		payload: stockCardRows.map((row, i) => ({
			id: `B-${String(i + 1).padStart(4, "0")}`,
			itemCode: row.itemCode,
			itemName: row.itemName,
			batchNo: `BTCH-${i + 1}`,
			mfgDate: plusDays(-(60 + i)).toISOString().slice(0, 10),
			expiryDate: plusDays(40 + i * 20).toISOString().slice(0, 10),
			onHand: Number(row.balanceQty),
			warehouse: row.warehouse,
			status: i % 3 === 0 ? "Near Expiry" : "Healthy",
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-9),
		updatedAt: plusDays(-9),
	},
	{
		moduleKey: "supply-picking-criteria",
		collectionKey: "rules",
		payload: [
			{
				id: "RULE-0001",
				category: "Office Supplies",
				warehouse: "WH-A",
				policy: "FIFO",
				effectiveDate: plusDays(-30).toISOString().slice(0, 10),
				version: 1,
				updatedBy: "supply.supervisor",
				updatedAt: plusDays(-5).toISOString(),
			},
		],
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-10),
		updatedAt: plusDays(-10),
	},
	{
		moduleKey: "inventory-barcode-operations",
		collectionKey: "labels",
		payload: stockCardRows.map((row, i) => ({
			id: `LBL-${String(i + 1).padStart(4, "0")}`,
			itemCode: row.itemCode,
			serial: `SERIAL-${i + 1}`,
			barcode: `BCODE-${i + 1}`,
			qrData: `QR:${row.itemCode}:${i + 1}`,
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-11),
		updatedAt: plusDays(-11),
	},
	{
		moduleKey: "asset-asset-property",
		collectionKey: "assets",
		payload: rpcppeRows.map((row, i) => ({
			id: String(i + 1),
			propertyNo: row.propertyNo,
			assetName: row.assetName,
			assetClass: row.propertyType,
			acquiredOn: plusDays(-(365 + i)).toISOString().slice(0, 10),
			acquisitionCost: 15000 + i * 1000,
			custodian: row.custodian,
			location: `Seed Office ${i + 1}`,
			status: "Active",
			sourceDoc: row.rpcppeNo,
			attachments: [`seed-${i + 1}.pdf`],
			updatedAt: plusDays(-(i + 1)).toISOString(),
			updatedBy: "property.custodian",
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-12),
		updatedAt: plusDays(-12),
	},
	{
		moduleKey: "asset-depreciation-tracking",
		collectionKey: "assets",
		payload: splcRows.map((row, i) => ({
			id: String(i + 1),
			propertyNo: row.propertyNo,
			assetName: row.description,
			category: "Office Equipment",
			method: "Straight Line",
			usefulLifeYears: 5,
			acquisitionCost: Number(row.acquisitionCost),
			residualValue: 1000,
			startDate: plusDays(-(365 + i)).toISOString().slice(0, 10),
			accumulatedDepreciation: Number(row.accumulatedDepreciation),
			bookValue: Number(row.bookValue),
			status: "Active",
		})),
		updatedBy: userRows[4]?.id ?? null,
		createdAt: plusDays(-13),
		updatedAt: plusDays(-13),
	},
	{
		moduleKey: "supply-request-item",
		collectionKey: "rows",
		payload: requisitionAndIssueSlipRows.map((row, i) => ({
			id: row.risNo,
			department: `Seed Department ${i + 1}`,
			requestedBy: userRows[3]?.name ?? "Seed End User",
			itemDescription: row.itemName,
			quantity: Number(row.quantityIssued),
			requiredDate: plusDays(2 + i).toISOString().slice(0, 10),
			status: "Submitted",
			createdAt: row.createdAt.toISOString(),
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-14),
		updatedAt: plusDays(-14),
	},
	{
		moduleKey: "enduser-request-item",
		collectionKey: "rows",
		payload: requisitionAndIssueSlipRows.map((row, i) => ({
			id: `ERIS-2026-${String(i + 1).padStart(4, "0")}`,
			department: `Seed Department ${i + 1}`,
			requestedBy: userRows[3]?.name ?? "Seed End User",
			itemDescription: row.itemName,
			quantity: Number(row.quantityIssued),
			requiredDate: plusDays(3 + i).toISOString().slice(0, 10),
			status: "Draft",
			createdAt: row.createdAt.toISOString(),
		})),
		updatedBy: userRows[3]?.id ?? null,
		createdAt: plusDays(-15),
		updatedAt: plusDays(-15),
	},
	{
		moduleKey: "enduser-inventory-items",
		collectionKey: "rows",
		payload: stockCardRows.map((row, i) => ({
			id: `EINV-${i + 1}`,
			product: row.itemName,
			propertyCode: row.itemCode,
			category: "Office Supplies",
			warehouse: row.warehouse,
			quantity: Number(row.balanceQty),
			status: Number(row.balanceQty) <= 0 ? "Out of Stock" : "In Stock",
			dateAdded: plusDays(-(i + 1)).toISOString(),
		})),
		updatedBy: userRows[3]?.id ?? null,
		createdAt: plusDays(-16),
		updatedAt: plusDays(-16),
	},
]

const gamCollectionModuleKeys = [...new Set(gamCollectionRows.map(row => row.moduleKey))]

async function hashPasswordForBetterAuth(password: string): Promise<string> {
	const scryptOptions: ScryptOptions = {
		N: 16384,
		r: 16,
		p: 1,
		maxmem: 128 * 16384 * 16 * 2,
	}
	const salt = randomBytes(16).toString("hex")
	const key = await new Promise<Buffer>((resolve, reject) => {
		scryptCallback(password.normalize("NFKC"), salt, 64, scryptOptions, (error, derivedKey) => {
			if (error) {
				reject(error)
				return
			}
			resolve(derivedKey as Buffer)
		})
	})
	return `${salt}:${key.toString("hex")}`
}

async function cleanup() {
	const seedUserIds = userRows.map(user => user.id)
	const seedDeptIds = departmentRows.map(row => row.id)
	const seedBuildingIds = buildingRows.map(row => row.id)
	const seedOfficeIds = officeRows.map(row => row.id)

	await db.delete(documentApprovalSteps).where(like(documentApprovalSteps.actionRemarks, "Seed%"))
	await db.delete(documentApprovals).where(like(documentApprovals.documentNo, "SEED-%"))
	await db.delete(approvalWorkflows).where(like(approvalWorkflows.name, "Seed Workflow%"))
	await db.delete(iiruspReports).where(like(iiruspReports.iiruspNo, "SEED-%"))
	await db.delete(rpcspReports).where(like(rpcspReports.rpcspNo, "SEED-%"))
	await db.delete(rspiReports).where(like(rspiReports.rspiNo, "SEED-%"))
	await db.delete(rrspReports).where(like(rrspReports.rrspNo, "SEED-%"))
	await db.delete(itrReports).where(like(itrReports.itrNo, "SEED-%"))
	await db.delete(regSpiReports).where(like(regSpiReports.regSpiNo, "SEED-%"))
	await db.delete(splcReports).where(like(splcReports.splcNo, "SEED-%"))
	await db.delete(spcReports).where(like(spcReports.spcNo, "SEED-%"))
	await db.delete(rpcppeReports).where(like(rpcppeReports.rpcppeNo, "SEED-%"))
	await db.delete(ppelcReports).where(like(ppelcReports.ppelcNo, "SEED-%"))
	await db.delete(iirupReports).where(like(iirupReports.iirupNo, "SEED-%"))
	await db.delete(propertyTransferReports).where(like(propertyTransferReports.ptrNo, "SEED-%"))
	await db.delete(rlsddpReports).where(like(rlsddpReports.rlsddpNo, "SEED-%"))
	await db.delete(wasteMaterialReports).where(like(wasteMaterialReports.wmrNo, "SEED-%"))
	await db.delete(reportOfSuppliesAndMaterialsIssued).where(like(reportOfSuppliesAndMaterialsIssued.rsmiNo, "SEED-%"))
	await db.delete(propertyAcknowledgementReceipts).where(like(propertyAcknowledgementReceipts.parNo, "SEED-%"))
	await db.delete(inventoryCustodianSlips).where(like(inventoryCustodianSlips.icsNo, "SEED-%"))
	await db.delete(inspectionAndAcceptanceReports).where(like(inspectionAndAcceptanceReports.iarNo, "SEED-%"))
	await db.delete(propertyCards).where(like(propertyCards.propertyCardNo, "SEED-%"))
	await db.delete(stockCards).where(like(stockCards.stockCardNo, "SEED-%"))
	await db.delete(requisitionAndIssueSlips).where(like(requisitionAndIssueSlips.risNo, "SEED-%"))
	await db.delete(purchaseRequests).where(like(purchaseRequests.prNo, "SEED-%"))

	await db.delete(gamActivityLogs).where(inArray(gamActivityLogs.moduleKey, gamCollectionModuleKeys))
	await db.delete(gamPageCollections).where(inArray(gamPageCollections.moduleKey, gamCollectionModuleKeys))
	await db.delete(gamFieldRegistry).where(inArray(gamFieldRegistry.moduleKey, pageModuleKeys))
	await db.delete(todos).where(inArray(todos.authorId, seedUserIds))
	await db.delete(verifications).where(like(verifications.identifier, `${SEED_PREFIX}:%`))
	await db.delete(sessions).where(inArray(sessions.userId, seedUserIds))
	await db.delete(twoFactors).where(inArray(twoFactors.userId, seedUserIds))
	await db.delete(userEsigns).where(inArray(userEsigns.userId, seedUserIds))

	for (const userId of seedUserIds) {
		await db
			.delete(accounts)
			.where(and(eq(accounts.providerId, "credential"), eq(accounts.accountId, userId)))
	}

	await db.delete(users).where(inArray(users.id, seedUserIds))
	await db.delete(offices).where(inArray(offices.id, seedOfficeIds))
	await db.delete(buildings).where(inArray(buildings.id, seedBuildingIds))
	await db.delete(departments).where(inArray(departments.id, seedDeptIds))
}

async function seed() {
	console.log("🌱 Running complete seed (5 rows per table)...")

	await cleanup()

	await db.insert(departments).values(departmentRows)
	await db.insert(buildings).values(buildingRows)
	await db.insert(offices).values(officeRows)

	const hashedPassword = await hashPasswordForBetterAuth(PASSWORD)

	await db.insert(users).values(
		userRows.map((user, i) => ({
			id: user.id,
			email: user.email,
			name: user.name,
			fullname: user.name,
			username: user.email.split("@")[0] ?? user.id,
			position: user.position,
			userType: user.userType,
			role: user.role,
			isAdmin: user.isAdmin,
			profile: `Seed profile ${i + 1}`,
			officeId: user.officeId,
			firstname: user.firstname,
			lastname: user.lastname,
			image: `https://picsum.photos/seed/${user.id}/200/200`,
			phoneNumber: user.phoneNumber,
			address: user.address,
			nationality: user.nationality,
			birthdate: user.birthdate,
			gender: user.gender,
			emailVerified: true,
			twoFactorEnabled: i % 2 === 0,
			lastSeen: plusDays(-i),
			isSuspended: false,
			createdAt: plusDays(-(30 + i)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(accounts).values(
		userRows.map((user, i) => ({
			id: `${SEED_PREFIX}-acct-${i + 1}`,
			accountId: user.id,
			providerId: "credential",
			userId: user.id,
			password: hashedPassword,
			scope: "seed:full",
			createdAt: plusDays(-(30 + i)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(sessions).values(
		userRows.map((user, i) => ({
			id: `${SEED_PREFIX}-session-${i + 1}`,
			token: `${SEED_PREFIX}-token-${i + 1}-${randomUUID()}`,
			userId: user.id,
			expiresAt: plusDays(7 + i),
			ipAddress: `10.0.0.${10 + i}`,
			userAgent: "Seed Agent/1.0",
			createdAt: plusDays(-i),
			updatedAt: plusDays(-i),
		})),
	)

	await db.insert(verifications).values(
		Array.from({ length: 5 }, (_, i) => ({
			id: `${SEED_PREFIX}-verify-${i + 1}`,
			identifier: `${SEED_PREFIX}:verify:${i + 1}`,
			value: `${SEED_PREFIX}-value-${i + 1}`,
			expiresAt: plusDays(2 + i),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(twoFactors).values(
		userRows.map((user, i) => ({
			secret: randomBytes(16).toString("hex"),
			backupCodes: JSON.stringify(Array.from({ length: 5 }, (_, idx) => `${SEED_PREFIX}-${i + 1}-code-${idx + 1}`)),
			userId: user.id,
		})),
	)

	await db.insert(userEsigns).values(
		userRows.map((user, i) => ({
			userId: user.id,
			esign: `https://picsum.photos/seed/esign-${i + 1}/300/120`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(todos).values(
		Array.from({ length: 5 }, (_, i) => ({
			title: `Seed Todo ${i + 1}`,
			completed: i % 2 === 0,
			authorId: userRows[i % userRows.length]?.id ?? firstSeedUserId,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(purchaseRequests).values(purchaseRequestRows)
	await db.insert(requisitionAndIssueSlips).values(requisitionAndIssueSlipRows)
	await db.insert(stockCards).values(stockCardRows)
	await db.insert(propertyCards).values(propertyCardRows)
	await db.insert(inspectionAndAcceptanceReports).values(iarRows)
	await db.insert(inventoryCustodianSlips).values(icsRows)
	await db.insert(propertyAcknowledgementReceipts).values(parRows)
	await db.insert(reportOfSuppliesAndMaterialsIssued).values(rsmiRows)
	await db.insert(wasteMaterialReports).values(wmrRows)
	await db.insert(rlsddpReports).values(rlsddpRows)
	await db.insert(propertyTransferReports).values(ptrRows)
	await db.insert(iirupReports).values(iirupRows)
	await db.insert(ppelcReports).values(ppelcRows)
	await db.insert(rpcppeReports).values(rpcppeRows)
	await db.insert(spcReports).values(spcRows)
	await db.insert(splcReports).values(splcRows)
	await db.insert(regSpiReports).values(regSpiRows)
	await db.insert(itrReports).values(itrRows)
	await db.insert(rrspReports).values(rrspRows)
	await db.insert(rspiReports).values(rspiRows)
	await db.insert(rpcspReports).values(rpcspRows)
	await db.insert(iiruspReports).values(iiruspRows)

	const insertedWorkflows = await db
		.insert(approvalWorkflows)
		.values(approvalWorkflowRows)
		.returning({ id: approvalWorkflows.id, documentType: approvalWorkflows.documentType })

	await db.insert(approvalWorkflowSteps).values(
		insertedWorkflows.map((workflow, i) => ({
			workflowId: workflow.id,
			sequenceNo: 1,
			approverRole: i % 2 === 0 ? ("supply" as const) : ("accounting" as const),
			approverUserId: seedApproverId,
			minApprovalsRequired: 1,
			isRequired: true,
			canReturn: true,
			canReject: true,
			slaHours: 24,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	const insertedApprovals = await db
		.insert(documentApprovals)
		.values(
			insertedWorkflows.map((workflow, i) => ({
				documentType: workflow.documentType,
				documentNo: `SEED-APPROVAL-${String(i + 1).padStart(4, "0")}`,
				documentPk: `seed-doc-${i + 1}`,
				workflowId: workflow.id,
				currentSequenceNo: 1,
				status: i % 2 === 0 ? "InReview" : "Submitted",
				submittedById: firstSeedUserId,
				submittedAt: plusDays(-(i + 1)),
				finalApprovedById: i % 2 === 0 ? seedApproverId : null,
				finalApprovedAt: i % 2 === 0 ? plusDays(-i) : null,
				remarks: `Seed document approval ${i + 1}`,
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			})),
		)
		.returning({ id: documentApprovals.id })

	await db.insert(documentApprovalSteps).values(
		insertedApprovals.map((approval, i) => ({
			documentApprovalId: approval.id,
			sequenceNo: 1,
			approverRole: i % 2 === 0 ? ("supply" as const) : ("accounting" as const),
			approverUserId: seedApproverId,
			status: i % 2 === 0 ? "Approved" : "Pending",
			actionAt: i % 2 === 0 ? plusDays(-i) : null,
			actionRemarks: `Seed document approval step ${i + 1}`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(gamFieldRegistry).values(gamFieldRegistryRows)

	await db.insert(gamPageCollections).values(
		gamCollectionRows.map(row => ({
			...row,
			payload: ensureMinimumCollectionRows(row.payload, row.moduleKey, row.collectionKey),
		})),
	)

	await db.insert(gamActivityLogs).values(
		Array.from({ length: 5 }, (_, i) => ({
			moduleKey: gamCollectionRows[i]?.moduleKey ?? `${SEED_PREFIX}-module-${i + 1}`,
			collectionKey: "rows",
			action: "seed-init",
			description: `Seeded module payload ${i + 1}`,
			actorId: userRows[i]?.id ?? null,
			metadata: {
				seedRun: true,
				index: i + 1,
			},
			createdAt: plusDays(-(i + 1)),
		})),
	)

	console.log("✅ Seed completed.")
	console.log("\nSeeded base tables (5 rows each):")
	console.log("- departments")
	console.log("- buildings")
	console.log("- offices")
	console.log("- users")
	console.log("- accounts")
	console.log("- sessions")
	console.log("- verifications")
	console.log("- two_factors")
	console.log("- user_esigns")
	console.log("- todos")
	console.log("- purchase_requests")
	console.log("- requisition_and_issue_slips")
	console.log("- stock_cards")
	console.log("- property_cards")
	console.log("- inspection_and_acceptance_reports")
	console.log("- inventory_custodian_slips")
	console.log("- property_acknowledgement_receipts")
	console.log("- report_of_supplies_and_materials_issued")
	console.log("- waste_material_reports")
	console.log("- rlsddp_reports")
	console.log("- property_transfer_reports")
	console.log("- iirup_reports")
	console.log("- ppelc_reports")
	console.log("- rpcppe_reports")
	console.log("- spc_reports")
	console.log("- splc_reports")
	console.log("- reg_spi_reports")
	console.log("- itr_reports")
	console.log("- rrsp_reports")
	console.log("- rspi_reports")
	console.log("- rpcsp_reports")
	console.log("- iirusp_reports")
	console.log("- approval_workflows")
	console.log("- approval_workflow_steps")
	console.log("- document_approvals")
	console.log("- document_approval_steps")
	console.log(`- gam_page_collections (${gamCollectionRows.length} rows)`)
	console.log(`- gam_field_registry (${gamFieldRegistryRows.length} rows)`)
	console.log("- gam_activity_logs (5 rows)")
	console.log(`\nDefault seeded password for all users: ${PASSWORD}`)
}

seed().catch(error => {
	console.error("❌ Complete seed failed:", error)
	process.exit(1)
})
