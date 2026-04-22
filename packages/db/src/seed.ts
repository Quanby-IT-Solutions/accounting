/**
 * Complete database bootstrap data (expanded users and inventory items; 2FA intentionally left empty)
 * Run with: pnpm db:seed (repo root) or pnpm --filter @repo/db seed
 */

import { randomBytes, randomUUID, scrypt as scryptCallback, type ScryptOptions } from "node:crypto"
import { config } from "dotenv"
import { and, eq, inArray, like, or, sql } from "drizzle-orm"

import { createDBClient } from "./client.js"
import {
	accounts,
	apInvoiceLines,
	apInvoices,
	apPayments,
	approvalWorkflows,
	approvalWorkflowSteps,
	arInvoiceLines,
	arInvoices,
	arPayments,
	assetDisposalRecords,
	assetLifecycleEvents,
	assetRecords,
	auditReportLineItems,
	auditReportRecords,
	billingCollections,
	billingRecordLines,
	billingRecords,
	budgetAllocationLineItems,
	budgetAllocationRecords,
	budgetProposalLineItems,
	budgetProposalRecords,
	buildings,
	compileReports,
	deliveryReceiptLines,
	deliveryReceipts,
	departments,
	documentApprovals,
	documentApprovalSteps,
	expenditureReportLineItems,
	expenditureReportRecords,
	financeChartAccounts,
	financeFiscalYears,
	financeFundSources,
	fundReleaseLineItems,
	fundReleaseRecords,
	gamActivityLogs,
	gamFieldRegistry,
	gamPageCollections,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	iirupReportItems,
	iirupReports,
	iiruspReportItems,
	iiruspReports,
	inspectionAndAcceptanceReportItems,
	inspectionAndAcceptanceReports,
	inspectionPurchaseOrders,
	integrationApiLogs,
	integrationConfigs,
	inventoryBatches,
	inventoryCustodianSlips,
	items,
	itrReportItems,
	itrReports,
	lguFmsLineItems,
	lguFmsRecords,
	obligationRequests,
	offices,
	passwordHistory,
	ppelcEntries,
	ppelcReports,
	propertyAcknowledgementReceiptItems,
	propertyAcknowledgementReceipts,
	propertyCardEntries,
	propertyCards,
	propertyTransferReportItems,
	propertyTransferReports,
	purchaseRequestItems,
	purchaseRequests,
	reconciliationItems,
	reconciliationSessions,
	referenceTableEntries,
	regSpiEntries,
	regSpiReports,
	reportOfSuppliesAndMaterialsIssued,
	requisitionAndIssueSlipItems,
	requisitionAndIssueSlips,
	revenueCollectionLineItems,
	revenueCollectionRecords,
	rlsddpAttachments,
	rlsddpReports,
	rlsddspAttachments,
	rlsddspReports,
	rpciReportLines,
	rpciReports,
	rpcppeLines,
	rpcppeReports,
	rpcspLines,
	rpcspReports,
	rrspReportItems,
	rrspReports,
	rsmiLines,
	rsmiRecapitulationAccountingRows,
	rsmiRecapitulationSupplyRows,
	rspiLines,
	rspiReports,
	securityEvents,
	sessions,
	spcEntries,
	spcReports,
	splcEntries,
	splcReports,
	stockCards,
	suppliers,
	supplyPurchaseOrderLines,
	supplyPurchaseOrders,
	systemConfigEntries,
	taxComputationRecords,
	taxScheduleTemplates,
	taxTypes,
	todos,
	treasuryBankAccounts,
	treasuryBankTransactions,
	twoFactors,
	userEsigns,
	userRoleEnum,
	users,
	verifications,
	wasteMaterialReportItems,
	wasteMaterialReports,
} from "./schema.js"

config()

const db = createDBClient()

const DATA_PREFIX = "HSI"
const PASSWORD = "password123"

const now = new Date()
const currentFiscalYear = now.getFullYear()
const financeFiscalYearSeed = [
	String(currentFiscalYear - 1),
	String(currentFiscalYear),
	String(currentFiscalYear + 1),
]
const plusDays = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

const toUtcDate = (year: number, month: number, day: number) =>
	new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0))
const formatMonthPeriod = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
const currentTaxPeriod = formatMonthPeriod(now)
const previousTaxPeriod = formatMonthPeriod(new Date(now.getFullYear(), now.getMonth() - 1, 1))

const departmentCatalog = [
	{ name: "General Services", deptCode: "GS-01" },
	{ name: "Finance and Accounting", deptCode: "FA-02" },
	{ name: "Human Resource Management", deptCode: "HR-03" },
	{ name: "Operations Management", deptCode: "OM-04" },
	{ name: "Information Technology", deptCode: "IT-05" },
]

const departmentRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${DATA_PREFIX}-dept-${i + 1}`,
	name: departmentCatalog[i]?.name ?? `Department ${i + 1}`,
	deptCode: departmentCatalog[i]?.deptCode ?? `DP-${String(i + 1).padStart(2, "0")}`,
}))

const buildingCatalog = [
	{ name: "Main Administration Building", address: "HSI Central Campus, Quezon City" },
	{ name: "Operations and Logistics Center", address: "Commonwealth Avenue, Quezon City" },
	{ name: "Finance and Budget Building", address: "Visayas Avenue, Quezon City" },
	{ name: "Human Resource Services Building", address: "Diliman, Quezon City" },
	{ name: "ICT and Records Center", address: "East Avenue, Quezon City" },
]

const buildingRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${DATA_PREFIX}-bldg-${i + 1}`,
	name: buildingCatalog[i]?.name ?? `Building ${i + 1}`,
	address: buildingCatalog[i]?.address ?? `Campus Block ${i + 1}`,
	numberOfFloors: 2 + i,
	dateConstructed: plusDays(-(365 * (10 - i))),
}))

const officeCatalog = [
	{ name: "Supply and Property Office", roomNumber: "R-101" },
	{ name: "Accounting and Budget Office", roomNumber: "R-201" },
	{ name: "Inspection and Acceptance Unit", roomNumber: "R-301" },
	{ name: "End-User Service Desk", roomNumber: "R-401" },
	{ name: "ICT Asset Control Desk", roomNumber: "R-501" },
]

const officeRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${DATA_PREFIX}-office-${i + 1}`,
	departmentId: departmentRows[i]?.id ?? null,
	buildingId: buildingRows[i]?.id ?? null,
	name: officeCatalog[i]?.name ?? `Office ${i + 1}`,
	roomNumber: officeCatalog[i]?.roomNumber ?? `R-${100 + i}`,
}))

const catalogItems = [
	{
		stockNo: "GAM-STK-0001",
		description: "Bond Paper, A4, 80gsm",
		unit: "ream",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0002",
		description: "Printer Ink Cartridge, HP 680 Black",
		unit: "ctg",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0003",
		description: "Ballpen, BIC Cristal, Blue",
		unit: "pcs",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0004",
		description: "Laptop Computer, HP ProBook 450 G9",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0005",
		description: "Office Chair, Ergonomic Mesh, Black",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 84,
	},
	{
		stockNo: "GAM-STK-0006",
		description: "HP LaserJet M404n Printer",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0007",
		description: "Dell OptiPlex 3090 Desktop Computer",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0008",
		description: "Carrier 2.0HP Wall-type Air Conditioner",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 120,
	},
	{
		stockNo: "GAM-STK-0009",
		description: "Epson EB-X51 LCD Projector",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0010",
		description: "APC BR1500G Smart-UPS 1500VA Battery",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 36,
	},
	{
		stockNo: "GAM-STK-0011",
		description: "Long Folder, Legal, Green",
		unit: "pcs",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0012",
		description: "Expanded Envelope, Brown, A4",
		unit: "pcs",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0013",
		description: "Staple Wire No. 35",
		unit: "box",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0014",
		description: "USB Flash Drive 64GB",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 36,
	},
	{
		stockNo: "GAM-STK-0015",
		description: "External Hard Drive 1TB",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 48,
	},
	{
		stockNo: "GAM-STK-0016",
		description: "Network Switch 24-Port Gigabit",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 84,
	},
	{
		stockNo: "GAM-STK-0017",
		description: "Wireless Router Dual-Band",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 48,
	},
	{
		stockNo: "GAM-STK-0018",
		description: "Document Scanner ADF",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0019",
		description: "Conference Table 8-Seater",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 120,
	},
	{
		stockNo: "GAM-STK-0020",
		description: "Filing Cabinet 4-Drawer Steel",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 120,
	},
	{
		stockNo: "GAM-STK-0021",
		description: "Whiteboard Magnetic 4x6",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 84,
	},
	{
		stockNo: "GAM-STK-0022",
		description: "Mouse Optical USB",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 24,
	},
	{
		stockNo: "GAM-STK-0023",
		description: "Keyboard USB Full-Size",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 24,
	},
	{
		stockNo: "GAM-STK-0024",
		description: "Surge Protector 6-Outlet",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 24,
	},
	{
		stockNo: "GAM-STK-0025",
		description: "Paper Shredder Cross-Cut",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0026",
		description: "Laminating Machine A3",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0027",
		description: "Office Desk 120cm",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 120,
	},
	{
		stockNo: "GAM-STK-0028",
		description: "Visitor Chair Upholstered",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 84,
	},
	{
		stockNo: "GAM-STK-0029",
		description: "LED Monitor 24-inch",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 60,
	},
	{
		stockNo: "GAM-STK-0030",
		description: "Power Extension Cord 5m",
		unit: "unit",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0031",
		description: "Permanent Marker Black",
		unit: "pcs",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0032",
		description: "Correction Tape 5mm",
		unit: "pcs",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0033",
		description: "Paper Clip 33mm",
		unit: "box",
		category: "Supplies" as const,
		estimatedUsefulLifeMonths: null,
	},
	{
		stockNo: "GAM-STK-0034",
		description: "Desktop Telephone IP",
		unit: "unit",
		category: "Semi-Expendable" as const,
		estimatedUsefulLifeMonths: 48,
	},
	{
		stockNo: "GAM-STK-0035",
		description: "Steel Storage Rack",
		unit: "unit",
		category: "PPE" as const,
		estimatedUsefulLifeMonths: 120,
	},
]

const itemRows = catalogItems.map((item, i) => ({
	...item,
	createdAt: plusDays(-(20 + i)),
	updatedAt: plusDays(-(10 + i)),
}))

const supplyCatalogItems = catalogItems.filter(item => item.category === "Supplies")
const semiExpendableCatalogItems = catalogItems.filter(item => item.category === "Semi-Expendable")
const ppeCatalogItems = catalogItems.filter(item => item.category === "PPE")

const coreUserRows = [
	{
		id: `${DATA_PREFIX}-user-1`,
		email: "michael.rivera@hsi.gov.ph",
		name: "Michael Rivera",
		firstname: "Michael",
		lastname: "Rivera",
		role: "system_admin" as const,
		phoneNumber: "+639170000001",
		address: "Unit 12 Sampaguita St., Quezon City",
		nationality: "Filipino",
		birthdate: "1990-01-01",
		gender: "Male",
		position: "System Administrator",
		userType: "SuperAdmin" as const,
		isAdmin: true,
		officeId: officeRows[0]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-2`,
		email: "angela.santos@hsi.gov.ph",
		name: "Angela Santos",
		firstname: "Angela",
		lastname: "Santos",
		role: "supply_property_officer" as const,
		phoneNumber: "+639170000002",
		address: "Block 5 Lot 8, Project 8, Quezon City",
		nationality: "Filipino",
		birthdate: "1991-02-02",
		gender: "Female",
		position: "Supply Officer",
		userType: "Admin" as const,
		isAdmin: false,
		officeId: officeRows[1]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-3`,
		email: "roberto.delacruz@hsi.gov.ph",
		name: "Roberto Dela Cruz",
		firstname: "Roberto",
		lastname: "Dela Cruz",
		role: "inspection_officer" as const,
		phoneNumber: "+639170000003",
		address: "No. 24 Mabini St., Pasig City",
		nationality: "Filipino",
		birthdate: "1992-03-03",
		gender: "Male",
		position: "Inspection Officer",
		userType: "User" as const,
		isAdmin: false,
		officeId: officeRows[2]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-4`,
		email: "maria.lopez@hsi.gov.ph",
		name: "Maria Lopez",
		firstname: "Maria",
		lastname: "Lopez",
		role: "department_user" as const,
		phoneNumber: "+639170000004",
		address: "Blk 2 Lot 15, Fairview, Quezon City",
		nationality: "Filipino",
		birthdate: "1993-04-04",
		gender: "Female",
		position: "Administrative Aide",
		userType: "User" as const,
		isAdmin: false,
		officeId: officeRows[3]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-5`,
		email: "carlos.mendoza@hsi.gov.ph",
		name: "Carlos Mendoza",
		firstname: "Carlos",
		lastname: "Mendoza",
		role: "accounting_officer" as const,
		phoneNumber: "+639170000005",
		address: "No. 11 Kalayaan Ave., Makati City",
		nationality: "Filipino",
		birthdate: "1994-05-05",
		gender: "Male",
		position: "Accounting Officer",
		userType: "Head" as const,
		isAdmin: false,
		officeId: officeRows[4]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-6`,
		email: "bea.torres@hsi.gov.ph",
		name: "Bea Torres",
		firstname: "Bea",
		lastname: "Torres",
		role: "budget_officer" as const,
		phoneNumber: "+639170000006",
		address: "No. 15 Financial Center, Pasig City",
		nationality: "Filipino",
		birthdate: "1990-06-06",
		gender: "Female",
		position: "Budget Officer",
		userType: "Head" as const,
		isAdmin: false,
		officeId: officeRows[4]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-7`,
		email: "rafael.castro@hsi.gov.ph",
		name: "Rafael Castro",
		firstname: "Rafael",
		lastname: "Castro",
		role: "treasury_collections_officer" as const,
		phoneNumber: "+639170000007",
		address: "No. 18 Treasury Hall, Manila",
		nationality: "Filipino",
		birthdate: "1991-07-07",
		gender: "Male",
		position: "Treasury and Collections Officer",
		userType: "Admin" as const,
		isAdmin: false,
		officeId: officeRows[4]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-8`,
		email: "lisa.garcia@hsi.gov.ph",
		name: "Lisa Garcia",
		firstname: "Lisa",
		lastname: "Garcia",
		role: "procurement_bac_officer" as const,
		phoneNumber: "+639170000008",
		address: "No. 20 Procurement Ave., Quezon City",
		nationality: "Filipino",
		birthdate: "1992-08-08",
		gender: "Female",
		position: "Procurement / BAC Officer",
		userType: "Admin" as const,
		isAdmin: false,
		officeId: officeRows[1]?.id ?? null,
	},
	{
		id: `${DATA_PREFIX}-user-9`,
		email: "victor.reyes@hsi.gov.ph",
		name: "Victor Reyes",
		firstname: "Victor",
		lastname: "Reyes",
		role: "internal_auditor" as const,
		phoneNumber: "+639170000009",
		address: "No. 22 Audit Street, Pasig City",
		nationality: "Filipino",
		birthdate: "1993-09-09",
		gender: "Male",
		position: "Internal Auditor",
		userType: "Head" as const,
		isAdmin: false,
		officeId: officeRows[4]?.id ?? null,
	},
]

const seededCoreRoles = new Set<string>(coreUserRows.map(user => user.role))
const missingSeedRoles = userRoleEnum.enumValues.filter(role => !seededCoreRoles.has(role))

if (missingSeedRoles.length > 0) {
	throw new Error(`Seed script is missing core users for role(s): ${missingSeedRoles.join(", ")}`)
}

const generatedSupplyPeople = [
	{ firstname: "Jerome", lastname: "Valdez", gender: "Male" },
	{ firstname: "Patricia", lastname: "Reyes", gender: "Female" },
	{ firstname: "Leonardo", lastname: "Garcia", gender: "Male" },
	{ firstname: "Aileen", lastname: "Torres", gender: "Female" },
]

const generatedSupplyUserRows = Array.from({ length: 4 }, (_, i) => ({
	id: `${DATA_PREFIX}-user-supply-${i + 1}`,
	email: `${generatedSupplyPeople[i]?.firstname.toLowerCase()}.${generatedSupplyPeople[i]?.lastname.toLowerCase()}@HSI.gov.ph`,
	name: `${generatedSupplyPeople[i]?.firstname} ${generatedSupplyPeople[i]?.lastname}`,
	firstname: generatedSupplyPeople[i]?.firstname ?? "Supply",
	lastname: generatedSupplyPeople[i]?.lastname ?? `Officer${i + 2}`,
	role: "supply_property_officer" as const,
	phoneNumber: `+639170001${String(i + 1).padStart(3, "0")}`,
	address: `${100 + i} Supply Avenue, Quezon City`,
	nationality: "Filipino",
	birthdate: `1991-03-${String(i + 1).padStart(2, "0")}`,
	gender: generatedSupplyPeople[i]?.gender ?? (i % 2 === 0 ? "Male" : "Female"),
	position: "Supply Officer",
	userType: "Admin" as const,
	isAdmin: false,
	officeId: officeRows[(i + 1) % officeRows.length]?.id ?? null,
}))

const generatedInspectionPeople = [
	{ firstname: "Nestor", lastname: "Aquino", gender: "Male" },
	{ firstname: "Lyn", lastname: "Jimenez", gender: "Female" },
	{ firstname: "Harold", lastname: "Fernandez", gender: "Male" },
]

const generatedInspectionUserRows = Array.from({ length: 3 }, (_, i) => ({
	id: `${DATA_PREFIX}-user-inspection-${i + 1}`,
	email: `${generatedInspectionPeople[i]?.firstname.toLowerCase()}.${generatedInspectionPeople[i]?.lastname.toLowerCase()}@HSI.gov.ph`,
	name: `${generatedInspectionPeople[i]?.firstname} ${generatedInspectionPeople[i]?.lastname}`,
	firstname: generatedInspectionPeople[i]?.firstname ?? "Inspection",
	lastname: generatedInspectionPeople[i]?.lastname ?? `Officer${i + 2}`,
	role: "inspection_officer" as const,
	phoneNumber: `+639170002${String(i + 1).padStart(3, "0")}`,
	address: `${200 + i} Inspection Road, Pasig City`,
	nationality: "Filipino",
	birthdate: `1992-04-${String(i + 1).padStart(2, "0")}`,
	gender: generatedInspectionPeople[i]?.gender ?? (i % 2 === 0 ? "Female" : "Male"),
	position: "Inspection Officer",
	userType: "User" as const,
	isAdmin: false,
	officeId: officeRows[(i + 2) % officeRows.length]?.id ?? null,
}))

const generatedEnduserPeople = [
	{ firstname: "Jose", lastname: "Manalang", gender: "Male" },
	{ firstname: "Andrea", lastname: "Castillo", gender: "Female" },
	{ firstname: "Ramon", lastname: "Pineda", gender: "Male" },
	{ firstname: "Eliza", lastname: "Navarro", gender: "Female" },
	{ firstname: "Paolo", lastname: "Domingo", gender: "Male" },
	{ firstname: "Nina", lastname: "Cruz", gender: "Female" },
	{ firstname: "Alfred", lastname: "Ramos", gender: "Male" },
	{ firstname: "Karen", lastname: "Sarmiento", gender: "Female" },
	{ firstname: "Victor", lastname: "Francisco", gender: "Male" },
	{ firstname: "Michelle", lastname: "Bautista", gender: "Female" },
	{ firstname: "Dennis", lastname: "Soriano", gender: "Male" },
	{ firstname: "Joanna", lastname: "Dizon", gender: "Female" },
	{ firstname: "Mark", lastname: "Lazaro", gender: "Male" },
	{ firstname: "Theresa", lastname: "Villanueva", gender: "Female" },
	{ firstname: "Noel", lastname: "Salazar", gender: "Male" },
]

const generatedEnduserRows = Array.from({ length: 15 }, (_, i) => ({
	id: `${DATA_PREFIX}-user-enduser-${i + 1}`,
	email: `${generatedEnduserPeople[i]?.firstname.toLowerCase()}.${generatedEnduserPeople[i]?.lastname.toLowerCase()}@HSI.gov.ph`,
	name: `${generatedEnduserPeople[i]?.firstname} ${generatedEnduserPeople[i]?.lastname}`,
	firstname: generatedEnduserPeople[i]?.firstname ?? "End",
	lastname: generatedEnduserPeople[i]?.lastname ?? `User${i + 2}`,
	role: "department_user" as const,
	phoneNumber: `+639170003${String(i + 1).padStart(3, "0")}`,
	address: `${300 + i} Service Lane, Quezon City`,
	nationality: "Filipino",
	birthdate: `1993-05-${String((i % 28) + 1).padStart(2, "0")}`,
	gender: generatedEnduserPeople[i]?.gender ?? (i % 2 === 0 ? "Male" : "Female"),
	position: "Administrative Aide",
	userType: "User" as const,
	isAdmin: false,
	officeId: officeRows[(i + 3) % officeRows.length]?.id ?? null,
}))

const userRows = [...coreUserRows]

type UserSecurityState = {
	failedLoginCount: number
	lockedAt: Date | null
	lastLoginAt: Date | null
	dormantFlaggedAt: Date | null
	passwordExpiresAt: Date | null
	mustChangePassword: boolean
	isSuspended: boolean
}

const userSecurityStateById: Record<string, UserSecurityState> = {
	[`${DATA_PREFIX}-user-1`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-1),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(35),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-2`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-2),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(28),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-3`]: {
		failedLoginCount: 3,
		lockedAt: plusDays(-1),
		lastLoginAt: plusDays(-14),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(20),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-4`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-2),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(45),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-5`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-61),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(-1),
		mustChangePassword: true,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-6`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-4),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(40),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-7`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-3),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(45),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-8`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-18),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(12),
		mustChangePassword: false,
		isSuspended: false,
	},
	[`${DATA_PREFIX}-user-9`]: {
		failedLoginCount: 0,
		lockedAt: null,
		lastLoginAt: plusDays(-6),
		dormantFlaggedAt: null,
		passwordExpiresAt: plusDays(55),
		mustChangePassword: false,
		isSuspended: false,
	},
} satisfies Partial<
	Record<
		string & {},
		{
			failedLoginCount: number
			lockedAt: Date | null
			lastLoginAt: Date | null
			dormantFlaggedAt: Date | null
			passwordExpiresAt: Date
			mustChangePassword: boolean
			isSuspended: boolean
		}
	>
>

const securityEventSeedRows = [
	{
		eventType: "account_change",
		userId: `${DATA_PREFIX}-user-1`,
		ipAddress: "10.99.0.11",
		terminalId: "seed-terminal-admin-01",
		occurredAt: plusDays(-60),
		details: {
			userName: "Michael Rivera",
			email: "michael.rivera@hsi.gov.ph",
			role: "system_admin",
			action: "created",
		},
	},
	{
		eventType: "successful_login",
		userId: `${DATA_PREFIX}-user-1`,
		ipAddress: "10.99.0.11",
		terminalId: "seed-terminal-admin-01",
		occurredAt: plusDays(-1),
		details: {
			userName: "Michael Rivera",
			email: "michael.rivera@hsi.gov.ph",
			role: "system_admin",
		},
	},
	{
		eventType: "password_change",
		userId: `${DATA_PREFIX}-user-1`,
		ipAddress: "10.99.0.11",
		terminalId: "seed-terminal-admin-01",
		occurredAt: plusDays(-25),
		details: {
			userName: "Michael Rivera",
			email: "michael.rivera@hsi.gov.ph",
			role: "system_admin",
			initiatedBy: "Michael Rivera",
			action: "self-service",
		},
	},
	{
		eventType: "role_changed",
		userId: `${DATA_PREFIX}-user-2`,
		ipAddress: "10.99.0.21",
		terminalId: "seed-terminal-supply-01",
		occurredAt: plusDays(-40),
		details: {
			userName: "Angela Santos",
			email: "angela.santos@hsi.gov.ph",
			role: "supply_property_officer",
			oldRole: "department_user",
			newRole: "supply_property_officer",
		},
	},
	{
		eventType: "account_change",
		userId: `${DATA_PREFIX}-user-2`,
		ipAddress: "10.99.0.21",
		terminalId: "seed-terminal-supply-01",
		occurredAt: plusDays(-10),
		details: {
			userName: "Angela Santos",
			email: "angela.santos@hsi.gov.ph",
			role: "supply_property_officer",
			action: "updated",
			changedFields: ["position"],
		},
	},
	{
		eventType: "successful_login",
		userId: `${DATA_PREFIX}-user-2`,
		ipAddress: "10.99.0.21",
		terminalId: "seed-terminal-supply-01",
		occurredAt: plusDays(-2),
		details: {
			userName: "Angela Santos",
			email: "angela.santos@hsi.gov.ph",
			role: "supply_property_officer",
		},
	},
	{
		eventType: "failed_login",
		userId: `${DATA_PREFIX}-user-3`,
		ipAddress: "10.99.0.31",
		terminalId: "seed-terminal-inspection-01",
		occurredAt: new Date(now.getTime() - 26 * 60 * 60 * 1000),
		details: {
			userName: "Roberto Dela Cruz",
			email: "roberto.delacruz@hsi.gov.ph",
			role: "inspection_officer",
			failedLoginCount: 1,
		},
	},
	{
		eventType: "failed_login",
		userId: `${DATA_PREFIX}-user-3`,
		ipAddress: "10.99.0.31",
		terminalId: "seed-terminal-inspection-01",
		occurredAt: new Date(now.getTime() - 25 * 60 * 60 * 1000),
		details: {
			userName: "Roberto Dela Cruz",
			email: "roberto.delacruz@hsi.gov.ph",
			role: "inspection_officer",
			failedLoginCount: 2,
		},
	},
	{
		eventType: "failed_login",
		userId: `${DATA_PREFIX}-user-3`,
		ipAddress: "10.99.0.31",
		terminalId: "seed-terminal-inspection-01",
		occurredAt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
		details: {
			userName: "Roberto Dela Cruz",
			email: "roberto.delacruz@hsi.gov.ph",
			role: "inspection_officer",
			failedLoginCount: 3,
		},
	},
	{
		eventType: "account_locked",
		userId: `${DATA_PREFIX}-user-3`,
		ipAddress: "10.99.0.31",
		terminalId: "seed-terminal-inspection-01",
		occurredAt: plusDays(-1),
		details: {
			userName: "Roberto Dela Cruz",
			email: "roberto.delacruz@hsi.gov.ph",
			role: "inspection_officer",
			failedLoginCount: 3,
		},
	},
	{
		eventType: "dormant_account_flagged",
		userId: `${DATA_PREFIX}-user-4`,
		ipAddress: "10.99.0.41",
		terminalId: "seed-terminal-enduser-01",
		occurredAt: plusDays(-2),
		details: {
			userName: "Maria Lopez",
			email: "maria.lopez@hsi.gov.ph",
			role: "department_user",
			reason: "Inactive for 90 days or more",
		},
	},
	{
		eventType: "account_deactivated",
		userId: `${DATA_PREFIX}-user-4`,
		ipAddress: "10.99.0.41",
		terminalId: "seed-terminal-enduser-01",
		occurredAt: plusDays(-2),
		details: {
			userName: "Maria Lopez",
			email: "maria.lopez@hsi.gov.ph",
			role: "department_user",
			action: "deactivated",
		},
	},
	{
		eventType: "failed_login",
		userId: `${DATA_PREFIX}-user-4`,
		ipAddress: "10.99.0.41",
		terminalId: "seed-terminal-enduser-01",
		occurredAt: plusDays(-1),
		details: {
			userName: "Maria Lopez",
			email: "maria.lopez@hsi.gov.ph",
			role: "department_user",
			reason: "locked-or-suspended",
		},
	},
	{
		eventType: "account_expired",
		userId: `${DATA_PREFIX}-user-5`,
		ipAddress: "10.99.0.51",
		terminalId: "seed-terminal-accounting-01",
		occurredAt: plusDays(-1),
		details: {
			userName: "Carlos Mendoza",
			email: "carlos.mendoza@hsi.gov.ph",
			role: "accounting_officer",
			passwordExpiresAt: plusDays(-1).toISOString(),
		},
	},
	{
		eventType: "failed_login",
		userId: null,
		ipAddress: "10.99.0.99",
		terminalId: "seed-terminal-unknown-01",
		occurredAt: new Date(now.getTime() - 12 * 60 * 60 * 1000),
		details: {
			email: "unknown.user@hsi.gov.ph",
			reason: "user-not-found",
		},
	},
	{
		eventType: "successful_login",
		userId: `${DATA_PREFIX}-user-6`,
		ipAddress: "10.99.0.61",
		terminalId: "seed-terminal-budget-01",
		occurredAt: plusDays(-4),
		details: {
			userName: "Bea Torres",
			email: "bea.torres@hsi.gov.ph",
			role: "budget_officer",
		},
	},
	{
		eventType: "password_change",
		userId: `${DATA_PREFIX}-user-7`,
		ipAddress: "10.99.0.71",
		terminalId: "seed-terminal-treasury-01",
		occurredAt: plusDays(-7),
		details: {
			userName: "Rafael Castro",
			email: "rafael.castro@hsi.gov.ph",
			role: "treasury_collections_officer",
			initiatedBy: "System Administrator",
			action: "admin-reset",
		},
	},
	{
		eventType: "account_change",
		userId: `${DATA_PREFIX}-user-7`,
		ipAddress: "10.99.0.71",
		terminalId: "seed-terminal-treasury-01",
		occurredAt: plusDays(-3),
		details: {
			userName: "Rafael Castro",
			email: "rafael.castro@hsi.gov.ph",
			role: "treasury_collections_officer",
			action: "updated",
			changedFields: ["phoneNumber"],
		},
	},
	{
		eventType: "role_assignment_expired",
		userId: `${DATA_PREFIX}-user-8`,
		ipAddress: "10.99.0.81",
		terminalId: "seed-terminal-procurement-01",
		occurredAt: plusDays(-12),
		details: {
			userName: "Lisa Garcia",
			email: "lisa.garcia@hsi.gov.ph",
			role: "procurement_bac_officer",
			reason: "Temporary elevated approval role expired",
		},
	},
	{
		eventType: "account_deleted",
		userId: null,
		ipAddress: "10.99.0.15",
		terminalId: "seed-terminal-admin-archive-01",
		occurredAt: plusDays(-20),
		details: {
			userName: "Archived User",
			email: "archived.user@hsi.gov.ph",
			role: "department_user",
			action: "deleted",
		},
	},
	{
		eventType: "permission_snapshot",
		userId: `${DATA_PREFIX}-user-1`,
		ipAddress: "10.99.0.11",
		terminalId: "seed-terminal-admin-01",
		occurredAt: plusDays(-5),
		details: {
			userName: "Michael Rivera",
			email: "michael.rivera@hsi.gov.ph",
			role: "system_admin",
			snapshotName: "Q2 access review",
		},
	},
	{
		eventType: "successful_login",
		userId: `${DATA_PREFIX}-user-9`,
		ipAddress: "10.99.0.91",
		terminalId: "seed-terminal-audit-01",
		occurredAt: plusDays(-6),
		details: {
			userName: "Victor Reyes",
			email: "victor.reyes@hsi.gov.ph",
			role: "internal_auditor",
		},
	},
] satisfies Array<typeof securityEvents.$inferInsert>

const enduserUsers = userRows.filter(user => user.role === "department_user")

function toLegacyWorkflowRole(role: string | null | undefined) {
	if (role === "department_user") return "enduser" as const
	if (role === "inspection_officer") return "inspection" as const
	return "supply" as const
}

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
	"supply-issued-items",
	"enduser-issued-items",
	"return-delivery-tracking",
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
		{
			key: "responsibility_center_code",
			label: "Responsibility Center Code",
			dataType: "text",
			required: true,
		},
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
		{
			key: "accumulated_depreciation",
			label: "Accumulated Depreciation",
			dataType: "number",
			required: true,
		},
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
	"supply-issued-items": [
		{ key: "ris_no", label: "RIS No.", dataType: "text", required: true },
		{ key: "stock_no", label: "Stock No.", dataType: "text", required: true },
		{ key: "description", label: "Description", dataType: "text", required: true },
		{ key: "issued_qty", label: "Issued Qty", dataType: "number", required: true },
		{ key: "issued_at", label: "Issued At", dataType: "date", required: true },
		{ key: "requested_by_name", label: "Requested By", dataType: "text", required: true },
		{ key: "status", label: "Status", dataType: "status", required: true },
	],
	"enduser-issued-items": [
		{ key: "ris_no", label: "RIS No.", dataType: "text", required: true },
		{ key: "stock_no", label: "Stock No.", dataType: "text", required: true },
		{ key: "description", label: "Description", dataType: "text", required: true },
		{ key: "issued_qty", label: "Issued Qty", dataType: "number", required: true },
		{ key: "issued_at", label: "Issued At", dataType: "date", required: true },
		{ key: "requested_by_name", label: "Requested By", dataType: "text", required: true },
		{ key: "status", label: "Status", dataType: "status", required: true },
	],
	"return-delivery-tracking": [
		{ key: "return_no", label: "Return Ref", dataType: "text", required: true },
		{ key: "ris_no", label: "RIS No.", dataType: "text", required: true },
		{ key: "issued_item_id", label: "Issued Item ID", dataType: "text", required: true },
		{ key: "stock_no", label: "Stock No.", dataType: "text", required: true },
		{ key: "description", label: "Description", dataType: "text", required: true },
		{ key: "requested_qty", label: "Requested Qty", dataType: "number", required: true },
		{ key: "requested_by_name", label: "Requested By", dataType: "text", required: true },
		{ key: "requested_at", label: "Requested At", dataType: "date", required: true },
		{ key: "status", label: "Status", dataType: "status", required: true },
		{ key: "received_by", label: "Received By", dataType: "text" },
		{ key: "received_at", label: "Received At", dataType: "date" },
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
	if (moduleKey === "reports-ppelc") {
		return Array.from({ length: 5 }, (_, rowIndex) => {
			const ppeItem = ppeCatalogItems[rowIndex % Math.max(1, ppeCatalogItems.length)]
			const linkedInventory = inventoryPageItems.find(
				item => item.itemCode === (ppeItem?.stockNo ?? "")
			)
			const acquisitionCost = linkedInventory?.unitCost ?? 12000 + rowIndex * 1800
			const qty = Math.max(1, linkedInventory?.quantity ?? 1 + (rowIndex % 2))
			const totalCost = acquisitionCost * qty
			const accumulatedDepreciation = Math.round(totalCost * (0.25 + rowIndex * 0.05))
			const impairment = Math.round(totalCost * 0.03)
			const adjustedCost = Math.max(0, totalCost - accumulatedDepreciation - impairment)
			return {
				id: `REPORTS-PPELC-${String(index * 5 + rowIndex + 1).padStart(4, "0")}`,
				values: {
					ppelcNo: `GAM-PPELC-2026-${String(rowIndex + 1).padStart(4, "0")}`,
					entityName: "HSI Asset Management Division",
					fundCluster: linkedInventory?.fundCluster ?? `101-${rowIndex + 1}`,
					propertyPlantEquipment: "Property, Plant and Equipment",
					description: ppeItem?.description ?? `PPE Item ${rowIndex + 1}`,
					objectAccountCode: ppeItem?.stockNo ?? `GAM-STK-${String(rowIndex + 1).padStart(4, "0")}`,
					estimatedUsefulLife: "5 years",
					rateOfDepreciation: "20%",
				},
				tableRows: [
					{
						entryDate: plusDays(-(120 + rowIndex * 15))
							.toISOString()
							.slice(0, 10),
						reference: `PPELC-REF-${String(rowIndex + 1).padStart(4, "0")}`,
						qty: String(qty),
						receiptQty: String(qty),
						unitCost: String(acquisitionCost),
						totalCost: String(totalCost),
						accumulatedDepreciation: String(accumulatedDepreciation),
						accumulatedImpairmentLosses: String(impairment),
						adjustmentsIssuesTransfer:
							rowIndex % 2 === 0 ? "Transfer adjustment" : "Issue adjustment",
						adjustedCost: String(adjustedCost),
						repairHistory: rowIndex % 2 === 0 ? "Preventive maintenance" : "No major repair",
						natureOfRepair: rowIndex % 2 === 0 ? "Calibration" : "Parts replacement",
						amount: String(Math.round(acquisitionCost * 0.05)),
					},
				],
				status: rowIndex % 3 === 0 ? "Approved" : rowIndex % 2 === 0 ? "Submitted" : "Draft",
				note: "Initialized from database",
				updatedAt: plusDays(-(index + rowIndex + 1)).toISOString(),
				updatedBy: "reports.user",
			}
		})
	}

	if (moduleKey === "reports-ptr") {
		return Array.from({ length: 5 }, (_, rowIndex) => {
			const ppeItem = ppeCatalogItems[rowIndex % Math.max(1, ppeCatalogItems.length)]
			const fromOfficer =
				generatedSupplyUserRows[rowIndex % Math.max(1, generatedSupplyUserRows.length)]?.name ??
				userRows[1]?.name ??
				"Supply Officer"
			const toOfficer =
				generatedEnduserRows[rowIndex % Math.max(1, generatedEnduserRows.length)]?.name ??
				userRows[3]?.name ??
				"End User"
			const amount = 8500 + rowIndex * 1250
			return {
				id: `REPORTS-PTR-${String(index * 5 + rowIndex + 1).padStart(4, "0")}`,
				values: {
					ptrNo: `GAM-PTR-2026-${String(rowIndex + 1).padStart(4, "0")}`,
					entityName: "HSI Asset Management Division",
					fundCluster: `101-${rowIndex + 1}`,
					fromAccountableOfficerAgencyFundCluster: `${fromOfficer} / Supply and Property Office / 101-${rowIndex + 1}`,
					toAccountableOfficerAgencyFundCluster: `${toOfficer} / End-User Service Desk / 101-${rowIndex + 1}`,
					ptrDate: plusDays(-(rowIndex + 1))
						.toISOString()
						.slice(0, 10),
					transferType:
						rowIndex % 2 === 0 ? "Transfer to end-user accountability" : "Office reassignment",
					othersSpecify: "",
					reasonForTransfer:
						rowIndex % 2 === 0
							? "Operational deployment for service delivery"
							: "Reassignment due to office realignment",
					approvedBySig: userRows[0]?.name ?? "Approving Officer",
					approvedByName: userRows[0]?.name ?? "Approving Officer",
					approvedByDesignation: userRows[0]?.position ?? "Division Manager",
					approvedByDate: plusDays(-rowIndex).toISOString().slice(0, 10),
					releasedIssuedBySig: fromOfficer,
					releasedIssuedByName: fromOfficer,
					releasedIssuedByDesignation: userRows[1]?.position ?? "Supply Officer",
					releasedIssuedByDate: plusDays(-rowIndex).toISOString().slice(0, 10),
					receivedBySig: toOfficer,
					receivedByName: toOfficer,
					receivedByDesignation: userRows[3]?.position ?? "Administrative Aide",
					receivedByDate: plusDays(-rowIndex).toISOString().slice(0, 10),
				},
				tableRows: [
					{
						dateAcquired: plusDays(-(365 + rowIndex * 30))
							.toISOString()
							.slice(0, 10),
						propertyNo: ppeItem?.stockNo ?? `GAM-STK-${String(rowIndex + 1).padStart(4, "0")}`,
						description: ppeItem?.description ?? `Property Item ${rowIndex + 1}`,
						amount: String(amount),
						conditionOfPpe:
							rowIndex % 3 === 0 ? "Good" : rowIndex % 3 === 1 ? "Serviceable" : "Fair",
					},
				],
				status: rowIndex % 3 === 0 ? "Approved" : rowIndex % 2 === 0 ? "Submitted" : "Draft",
				note: "Initialized from database",
				updatedAt: plusDays(-(index + rowIndex + 1)).toISOString(),
				updatedBy: "reports.user",
			}
		})
	}

	if (moduleKey === "reports-iirup") {
		return Array.from({ length: 5 }, (_, rowIndex) => {
			const ppeItem = ppeCatalogItems[rowIndex % Math.max(1, ppeCatalogItems.length)]
			const linkedInventory = ppeItem ? inventoryPageItemByCode.get(ppeItem.stockNo) : undefined
			const accountableOfficer =
				generatedEnduserRows[rowIndex % Math.max(1, generatedEnduserRows.length)]?.name ??
				userRows[3]?.name ??
				"Accountable Officer"
			const inspectionOfficer =
				generatedInspectionUserRows[rowIndex % Math.max(1, generatedInspectionUserRows.length)]
					?.name ??
				userRows[2]?.name ??
				"Inspection Officer"
			const qty = Math.max(1, Math.min(3, linkedInventory?.quantity ?? 1))
			const unitCost = linkedInventory?.unitCost ?? 9500 + rowIndex * 1200
			const totalCost = qty * unitCost
			const accumulatedDepreciation = Math.round(totalCost * (0.25 + rowIndex * 0.04))
			const carryingAmount = Math.max(0, totalCost - accumulatedDepreciation)
			const asAt = plusDays(-(rowIndex + 1))
				.toISOString()
				.slice(0, 10)
			return {
				id: `REPORTS-IIRUP-${String(index * 5 + rowIndex + 1).padStart(4, "0")}`,
				values: {
					iirupNo: `GAM-IIRUP-2026-${String(rowIndex + 1).padStart(4, "0")}`,
					asAt,
					entityName: "HSI Asset Management Division",
					fundCluster: linkedInventory?.fundCluster ?? `101-${rowIndex + 1}`,
					nameOfAccountableOfficer: accountableOfficer,
					designation: "End User",
					station: linkedInventory?.officeWarehouse ?? "Property Storage Room",
					inventory: `INV-${String(rowIndex + 1).padStart(4, "0")}`,
					dateAcquired: plusDays(-(365 + rowIndex * 45))
						.toISOString()
						.slice(0, 10),
					particularsArticles: ppeItem?.description ?? `Unserviceable PPE ${rowIndex + 1}`,
					propertyNo: ppeItem?.stockNo ?? `GAM-PPE-${rowIndex + 1}`,
					qty: String(qty),
					unitCost: String(unitCost),
					totalCost: String(totalCost),
					accumulatedDepreciation: String(accumulatedDepreciation),
					carryingAmount: String(carryingAmount),
					remarks:
						rowIndex % 2 === 0 ? "For disposal after inspection." : "For transfer to auction pool.",
					disposal: rowIndex % 2 === 0 ? "Recommended" : "Pending",
					sale: rowIndex % 2 === 0 ? "Not recommended" : "Recommended",
					transfer: rowIndex % 3 === 0 ? "Possible transfer to training center" : "N/A",
					destruction: rowIndex % 2 === 0 ? "If unsafe for reuse" : "N/A",
					othersSpecify: "Subject to final inspection committee resolution",
					total: String(totalCost),
					appraisedValue: String(Math.round(totalCost * 0.35)),
					recordOfSalesOrNo: `OR-${String(rowIndex + 1).padStart(4, "0")}`,
					recordOfSalesAmount: String(Math.round(totalCost * 0.3)),
					accountableOfficerSignatory: accountableOfficer,
					authorizedOfficialSignatory: userRows[0]?.name ?? "Authorized Official",
					accountableOfficerDesignationFooter: "End User",
					authorizedOfficialDesignation: "Division Manager",
					inspectionOfficerSignatory: inspectionOfficer,
					witnessSignatory:
						generatedSupplyUserRows[rowIndex % Math.max(1, generatedSupplyUserRows.length)]?.name ??
						"Supply Officer",
					witnessDispositionDay: String((rowIndex % 28) + 1),
					witnessDispositionMonth: "March 2026",
				},
				status: rowIndex % 3 === 0 ? "Approved" : rowIndex % 2 === 0 ? "Submitted" : "Draft",
				note: "Initialized from database",
				updatedAt: plusDays(-(index + rowIndex + 1)).toISOString(),
				updatedBy: "inspection.officer",
			}
		})
	}

	return Array.from({ length: 5 }, (_, rowIndex) => ({
		id: `${moduleKey.toUpperCase()}-${String(index * 5 + rowIndex + 1).padStart(4, "0")}`,
		values: {
			primary: `${moduleKey} primary detail ${rowIndex + 1}`,
			secondary: `${moduleKey} secondary detail ${rowIndex + 1}`,
			date: plusDays(-(index + rowIndex + 1))
				.toISOString()
				.slice(0, 10),
		},
		status: rowIndex % 3 === 0 ? "Approved" : rowIndex % 2 === 0 ? "Submitted" : "Draft",
		note: "Initialized from database",
		updatedAt: plusDays(-(index + rowIndex + 1)).toISOString(),
		updatedBy: "reports.user",
	}))
}

function ensureMinimumCollectionRows(payload: unknown, moduleKey: string, collectionKey: string) {
	if (!Array.isArray(payload) || payload.length >= 5) return payload

	const sample = payload[0]
	if (sample === undefined) return payload

	const clones = Array.from({ length: 5 - payload.length }, (_, idx) => {
		if (typeof sample === "string") return `${sample}-${idx + 2}`
		if (typeof sample === "number") return sample + idx + 1
		if (typeof sample === "boolean") return sample
		if (sample && typeof sample === "object") {
			const copy = { ...(sample as Record<string, unknown>) }
			if ("id" in copy) {
				copy.id = `${String(copy.id)}-${idx + 2}`
			} else {
				copy.id = `${moduleKey}-${collectionKey}-${idx + 2}`
			}
			return copy
		}
		return sample
	})

	return [...payload, ...clones]
}

const primaryUserId = userRows[0]?.id ?? `${DATA_PREFIX}-user-1`
const defaultOfficeName = officeRows[0]?.name ?? "Office 1"
const approverUserId = userRows[1]?.id ?? primaryUserId
const preparerUserId = userRows[4]?.id ?? primaryUserId

type LguFmsSeedLineItem = {
	accountCode: string
	particulars: string
	amount: string
	quarter: "Q1" | "Q2" | "Q3" | "Q4" | "Full Year"
	fundSource: string
	remarks?: string
}

type LguFmsSeedRecord = {
	referenceNo: string
	recordType:
		| "Budget Proposal"
		| "Budget Allocation"
		| "Fund Release"
		| "Revenue Collection"
		| "Expenditure Report"
		| "Audit Report"
	title: string
	departmentName: string
	fiscalYear: string
	preparedBy: string
	preparedByDesignation: string
	reviewedBy?: string
	reviewedByDesignation?: string
	approvedBy?: string
	approvedByDesignation?: string
	status: "Draft" | "For Review" | "Approved" | "Released" | "Audited"
	remarks?: string
	submittedAt?: Date
	approvedAt?: Date
	releasedAt?: Date
	auditedAt?: Date
	createdById: string
	updatedById: string
	createdAt: Date
	updatedAt: Date
	lineItems: LguFmsSeedLineItem[]
}

type FinanceModuleExtraSeedFields = {
	sourceProposalRef?: string
	sourceAllocationRef?: string
	linkedPrNo?: string
	collectionSource?: string
	accountableOffice?: string
	linkedFundReleaseRef?: string
	linkedPoNo?: string
	observationType?: string
	linkedExpenditureRef?: string
	resolutionStatus?: string
}

type FinanceSeedRecord = Omit<LguFmsSeedRecord, "recordType"> &
	FinanceModuleExtraSeedFields & {
		departmentId?: string
		sourceDocumentType?: string
		sourceDocumentNo?: string
	}

type FinanceLineItemTemplate = Omit<LguFmsSeedLineItem, "amount"> & {
	baseAmount: number
}

type FinanceSeedSuiteOptions = {
	prefix: string
	titleBase: string
	departmentId?: string
	departmentName: string
	sourceDocumentType: string
	sourceDocumentNoPrefix: string
	preparedBy: string
	preparedByDesignation: string
	reviewedBy?: string
	reviewedByDesignation?: string
	approvedBy?: string
	approvedByDesignation?: string
	createdById: string
	lineItemTemplates: FinanceLineItemTemplate[]
	extraFactory?: (context: {
		index: number
		fiscalYear: string
		referenceNo: string
		status: FinanceSeedRecord["status"]
	}) => FinanceModuleExtraSeedFields
}

type FinanceSeedLifecycleStage = {
	label: string
	status: FinanceSeedRecord["status"]
	fiscalYear: string
	sequenceNo: number
	multiplier: number
	createdOffset: number
	updatedOffset: number
	submittedOffset?: number
	approvedOffset?: number
	releasedOffset?: number
	auditedOffset?: number
}

const lguFmsSeedRecords: LguFmsSeedRecord[] = [
	{
		referenceNo: "BP-2026-0001",
		recordType: "Budget Proposal",
		title: "FY 2026 Annual Budget Proposal - General Services Office",
		departmentName: departmentRows[0]?.name ?? "General Services",
		fiscalYear: "2026",
		preparedBy: userRows[4]?.name ?? "Carlos Mendoza",
		preparedByDesignation: "Accounting Officer",
		reviewedBy: "Liza Fernandez",
		reviewedByDesignation: "Budget Officer",
		approvedBy: "Roberto Pascual",
		approvedByDesignation: "Local Chief Executive",
		status: "Draft",
		remarks: "Initial draft for annual consolidation and budget hearing.",
		createdById: preparerUserId,
		updatedById: preparerUserId,
		createdAt: plusDays(-6),
		updatedAt: plusDays(-2),
		lineItems: [
			{
				accountCode: "50203010",
				particulars: "Office Supplies and Materials Expenses",
				amount: "180000.00",
				quarter: "Q1",
				fundSource: "General Fund",
				remarks: "Routine office consumables for all sections",
			},
			{
				accountCode: "50203990",
				particulars: "Other Maintenance and Operating Expenses",
				amount: "95000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Minor repair and maintenance support",
			},
			{
				accountCode: "10605030",
				particulars: "Office Equipment Acquisition",
				amount: "320000.00",
				quarter: "Full Year",
				fundSource: "20% Development Fund",
				remarks: "Replacement of aging office devices",
			},
		],
	},
	{
		referenceNo: "BA-2026-0001",
		recordType: "Budget Allocation",
		title: "Q2 Budget Allocation - Finance and Accounting",
		departmentName: departmentRows[1]?.name ?? "Finance and Accounting",
		fiscalYear: "2026",
		preparedBy: userRows[4]?.name ?? "Carlos Mendoza",
		preparedByDesignation: "Accounting Officer",
		reviewedBy: "Liza Fernandez",
		reviewedByDesignation: "Budget Officer",
		approvedBy: "Roberto Pascual",
		approvedByDesignation: "Local Chief Executive",
		status: "For Review",
		remarks: "Awaiting budget office confirmation for Q2 release ceilings.",
		submittedAt: plusDays(-8),
		createdById: preparerUserId,
		updatedById: preparerUserId,
		createdAt: plusDays(-10),
		updatedAt: plusDays(-8),
		lineItems: [
			{
				accountCode: "50101010",
				particulars: "Salaries and Wages - Regular",
				amount: "420000.00",
				quarter: "Q2",
				fundSource: "General Fund",
			},
			{
				accountCode: "50203010",
				particulars: "Office Supplies and Materials Expenses",
				amount: "65000.00",
				quarter: "Q2",
				fundSource: "General Fund",
			},
			{
				accountCode: "50205030",
				particulars: "Internet Subscription Expense",
				amount: "24000.00",
				quarter: "Q2",
				fundSource: "Local Revenue",
			},
		],
	},
	{
		referenceNo: "FR-2026-0001",
		recordType: "Fund Release",
		title: "Fund Release for ICT Equipment Refresh",
		departmentName: departmentRows[4]?.name ?? "Information Technology",
		fiscalYear: "2026",
		preparedBy: userRows[4]?.name ?? "Carlos Mendoza",
		preparedByDesignation: "Accounting Officer",
		reviewedBy: "Liza Fernandez",
		reviewedByDesignation: "Budget Officer",
		approvedBy: "Roberto Pascual",
		approvedByDesignation: "Local Chief Executive",
		status: "Approved",
		remarks: "Approved for procurement processing and obligation scheduling.",
		submittedAt: plusDays(-15),
		approvedAt: plusDays(-11),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-11),
		lineItems: [
			{
				accountCode: "10605030",
				particulars: "Desktop Computer Packages",
				amount: "450000.00",
				quarter: "Q3",
				fundSource: "General Fund",
				remarks: "Phase 1 replacement of office workstations",
			},
			{
				accountCode: "10605040",
				particulars: "Network and Communications Equipment",
				amount: "185000.00",
				quarter: "Q3",
				fundSource: "Trust Fund",
				remarks: "Network upgrade for records and finance sections",
			},
		],
	},
	{
		referenceNo: "RC-2026-0001",
		recordType: "Revenue Collection",
		title: "Local Revenue Collection Summary - Business Permits",
		departmentName: departmentRows[1]?.name ?? "Finance and Accounting",
		fiscalYear: "2026",
		preparedBy: userRows[4]?.name ?? "Carlos Mendoza",
		preparedByDesignation: "Accounting Officer",
		reviewedBy: "Liza Fernandez",
		reviewedByDesignation: "Budget Officer",
		approvedBy: "Roberto Pascual",
		approvedByDesignation: "Local Chief Executive",
		status: "Released",
		remarks: "Released for month-end reconciliation and treasury reporting.",
		submittedAt: plusDays(-24),
		approvedAt: plusDays(-21),
		releasedAt: plusDays(-18),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-26),
		updatedAt: plusDays(-18),
		lineItems: [
			{
				accountCode: "40201010",
				particulars: "Business Tax Collections",
				amount: "780000.00",
				quarter: "Q1",
				fundSource: "Local Revenue",
			},
			{
				accountCode: "40201040",
				particulars: "Regulatory Fees",
				amount: "260000.00",
				quarter: "Q1",
				fundSource: "Local Revenue",
			},
			{
				accountCode: "40202190",
				particulars: "Other Service Income",
				amount: "95000.00",
				quarter: "Q1",
				fundSource: "Local Revenue",
			},
		],
	},
	{
		referenceNo: "ER-2026-0001",
		recordType: "Expenditure Report",
		title: "Midyear Expenditure Report - Operations Management",
		departmentName: departmentRows[3]?.name ?? "Operations Management",
		fiscalYear: "2026",
		preparedBy: userRows[4]?.name ?? "Carlos Mendoza",
		preparedByDesignation: "Accounting Officer",
		reviewedBy: "Liza Fernandez",
		reviewedByDesignation: "Budget Officer",
		approvedBy: "Roberto Pascual",
		approvedByDesignation: "Local Chief Executive",
		status: "Audited",
		remarks: "Reviewed and cleared during midyear internal audit.",
		submittedAt: plusDays(-34),
		approvedAt: plusDays(-31),
		releasedAt: plusDays(-28),
		auditedAt: plusDays(-9),
		createdById: preparerUserId,
		updatedById: primaryUserId,
		createdAt: plusDays(-38),
		updatedAt: plusDays(-9),
		lineItems: [
			{
				accountCode: "50211990",
				particulars: "Fuel, Oil, and Lubricants Expense",
				amount: "145000.00",
				quarter: "Q2",
				fundSource: "General Fund",
			},
			{
				accountCode: "50203090",
				particulars: "Other Supplies and Materials Expenses",
				amount: "87000.00",
				quarter: "Q2",
				fundSource: "General Fund",
			},
			{
				accountCode: "50212990",
				particulars: "Other Transportation and Delivery Expenses",
				amount: "56000.00",
				quarter: "Q2",
				fundSource: "General Fund",
			},
		],
	},
	{
		referenceNo: "AR-2026-0001",
		recordType: "Audit Report",
		title: "Internal Audit Observation Summary - Cash Handling and Inventory",
		departmentName: departmentRows[1]?.name ?? "Finance and Accounting",
		fiscalYear: "2026",
		preparedBy: "Eva Soriano",
		preparedByDesignation: "Internal Auditor III",
		reviewedBy: "Liza Fernandez",
		reviewedByDesignation: "Budget Officer",
		approvedBy: "Roberto Pascual",
		approvedByDesignation: "Local Chief Executive",
		status: "Draft",
		remarks: "Draft observation sheet pending management comments.",
		createdById: primaryUserId,
		updatedById: primaryUserId,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-3),
		lineItems: [
			{
				accountCode: "99900010",
				particulars: "Unliquidated Cash Advance Exposure",
				amount: "25000.00",
				quarter: "Full Year",
				fundSource: "General Fund",
				remarks: "Subject to reconciliation and liquidation",
			},
			{
				accountCode: "99900020",
				particulars: "Inventory Documentation Variance",
				amount: "18000.00",
				quarter: "Full Year",
				fundSource: "General Fund",
				remarks: "Pending attachment completion and audit response",
			},
		],
	},
]

const financeFiscalYearRows = financeFiscalYearSeed.map((year, index) => ({
	year,
	label: `Fiscal Year ${year}`,
	isActive: year === String(currentFiscalYear),
	sortOrder: index,
	createdAt: plusDays(-30),
	updatedAt: plusDays(-1),
}))

const financeFundSourceRows = [
	{ code: "GF", name: "General Fund", description: "Primary operating fund" },
	{
		code: "SEF",
		name: "Special Education Fund (SEF)",
		description: "Education-specific fund source",
	},
	{ code: "TF", name: "Trust Fund", description: "Trust and special-purpose funds" },
	{
		code: "IRA",
		name: "Internal Revenue Allotment (IRA)",
		description: "National tax allotment share",
	},
	{ code: "LR", name: "Local Revenue", description: "Locally-generated revenues and fees" },
	{ code: "EG", name: "External Grants", description: "Grant and donor-funded sources" },
	{ code: "CF", name: "Calamity Fund", description: "Emergency and disaster response fund" },
	{
		code: "GAD",
		name: "Gender and Development (GAD) Fund",
		description: "GAD-specific fund source",
	},
	{ code: "DF20", name: "20% Development Fund", description: "Development fund allocation" },
].map(row => ({
	...row,
	isActive: true,
	createdAt: plusDays(-30),
	updatedAt: plusDays(-1),
}))

const systemConfigEntryRows = [
	{
		configKey: "accounting.default-fiscal-year",
		configValue: String(currentFiscalYear),
		configGroup: "accounting",
		label: "Default Fiscal Year",
		description: "Preselect the active fiscal year across governance and accounting workbenches.",
		updatedById: primaryUserId,
		createdAt: plusDays(-25),
		updatedAt: plusDays(-3),
	},
	{
		configKey: "accounting.require-budget-clearance",
		configValue: "true",
		configGroup: "accounting",
		label: "Require Budget Clearance",
		description:
			"Block downstream posting when a source document has not completed budget clearance.",
		updatedById: primaryUserId,
		createdAt: plusDays(-24),
		updatedAt: plusDays(-3),
	},
	{
		configKey: "integration.sync-window-minutes",
		configValue: "30",
		configGroup: "integration",
		label: "Connector Sync Window (Minutes)",
		description: "Default cadence used by monitoring jobs to review outbound connector health.",
		updatedById: primaryUserId,
		createdAt: plusDays(-22),
		updatedAt: plusDays(-2),
	},
	{
		configKey: "general.default-currency",
		configValue: "PHP",
		configGroup: "general",
		label: "Default Currency",
		description:
			"Fallback currency label used for seeded financial dashboards and generated documents.",
		updatedById: primaryUserId,
		createdAt: plusDays(-21),
		updatedAt: plusDays(-1),
	},
]

const referenceTableEntryRows = [
	{
		tableName: "voucher_status",
		entryCode: "DRAFT",
		entryLabel: "Draft",
		sortOrder: 10,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-20),
		updatedAt: plusDays(-2),
	},
	{
		tableName: "voucher_status",
		entryCode: "POSTED",
		entryLabel: "Posted",
		sortOrder: 20,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-20),
		updatedAt: plusDays(-2),
	},
	{
		tableName: "voucher_status",
		entryCode: "VOID",
		entryLabel: "Voided",
		sortOrder: 30,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-20),
		updatedAt: plusDays(-2),
	},
	{
		tableName: "document_priority",
		entryCode: "NORMAL",
		entryLabel: "Normal Priority",
		sortOrder: 10,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-1),
	},
	{
		tableName: "document_priority",
		entryCode: "URGENT",
		entryLabel: "Urgent Priority",
		sortOrder: 20,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-1),
	},
	{
		tableName: "fund_cluster",
		entryCode: "101",
		entryLabel: "Regular Agency Fund",
		sortOrder: 10,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-17),
		updatedAt: plusDays(-1),
	},
	{
		tableName: "fund_cluster",
		entryCode: "163",
		entryLabel: "Trust Receipts Fund",
		sortOrder: 20,
		isActive: true,
		createdById: primaryUserId,
		createdAt: plusDays(-17),
		updatedAt: plusDays(-1),
	},
]

const integrationConfigRows = [
	{
		systemName: "Payroll Information System",
		endpointUrl: "https://payroll.hsi.gov.ph/api/v1/fmis",
		authMethod: "Bearer",
		authConfig: {
			tokenHint: "seeded-demo-token",
			scope: "payroll:journal",
		},
		lastSyncAt: plusDays(-2),
		lastSyncStatus: "Success",
		isActive: true,
		createdAt: plusDays(-16),
		updatedAt: plusDays(-2),
	},
	{
		systemName: "LandBank Payment Gateway",
		endpointUrl: "https://gateway.landbank.example.gov.ph/api/payments",
		authMethod: "mTLS",
		authConfig: {
			clientId: "HSI-FMIS",
			certificateAlias: "seeded-landbank-cert",
		},
		lastSyncAt: plusDays(-5),
		lastSyncStatus: "Needs Attention",
		isActive: true,
		createdAt: plusDays(-16),
		updatedAt: plusDays(-5),
	},
]

const integrationApiLogSeedTemplates = [
	{
		systemName: "Payroll Information System",
		calledAt: plusDays(-8),
		direction: "outbound",
		statusCode: 200,
		payloadSummary: "Published 24 payroll disbursement acknowledgements.",
		durationMs: 412,
	},
	{
		systemName: "Payroll Information System",
		calledAt: plusDays(-6),
		direction: "inbound",
		statusCode: 202,
		payloadSummary: "Received a queued payroll journal export batch for posting.",
		durationMs: 633,
	},
	{
		systemName: "Payroll Information System",
		calledAt: plusDays(-2),
		direction: "outbound",
		statusCode: 200,
		payloadSummary: "Connector health check completed without posting exceptions.",
		durationMs: 295,
	},
	{
		systemName: "LandBank Payment Gateway",
		calledAt: plusDays(-9),
		direction: "outbound",
		statusCode: 200,
		payloadSummary: "Submitted 18 supplier payment instructions for settlement.",
		durationMs: 541,
	},
	{
		systemName: "LandBank Payment Gateway",
		calledAt: plusDays(-5),
		direction: "outbound",
		statusCode: 504,
		payloadSummary: "Gateway timeout encountered during status polling retry window.",
		durationMs: 1480,
	},
	{
		systemName: "LandBank Payment Gateway",
		calledAt: plusDays(-1),
		direction: "inbound",
		statusCode: 200,
		payloadSummary: "Settlement confirmation batch received for prior-day payment run.",
		durationMs: 488,
	},
]

const financeSeedLifecycleStages: FinanceSeedLifecycleStage[] = [
	{
		label: "Planning Draft",
		status: "Draft" as const,
		fiscalYear: String(currentFiscalYear - 1),
		sequenceNo: 1,
		multiplier: 0.92,
		createdOffset: -60,
		updatedOffset: -58,
	},
	{
		label: "Review Submission",
		status: "For Review" as const,
		fiscalYear: String(currentFiscalYear - 1),
		sequenceNo: 2,
		multiplier: 1,
		createdOffset: -52,
		submittedOffset: -48,
		updatedOffset: -48,
	},
	{
		label: "Approved Cycle",
		status: "Approved" as const,
		fiscalYear: String(currentFiscalYear),
		sequenceNo: 1,
		multiplier: 1.08,
		createdOffset: -36,
		submittedOffset: -32,
		approvedOffset: -30,
		updatedOffset: -30,
	},
	{
		label: "Release Cycle",
		status: "Released" as const,
		fiscalYear: String(currentFiscalYear),
		sequenceNo: 2,
		multiplier: 1.16,
		createdOffset: -28,
		submittedOffset: -25,
		approvedOffset: -23,
		releasedOffset: -21,
		updatedOffset: -21,
	},
	{
		label: "Audit Cycle",
		status: "Audited" as const,
		fiscalYear: String(currentFiscalYear),
		sequenceNo: 3,
		multiplier: 1.24,
		createdOffset: -20,
		submittedOffset: -17,
		approvedOffset: -15,
		releasedOffset: -13,
		auditedOffset: -9,
		updatedOffset: -9,
	},
] as const

function buildFinanceSeedLineItems(
	templates: FinanceLineItemTemplate[],
	multiplier: number,
	sequence: number
) {
	return templates.map((template, index) => ({
		accountCode: template.accountCode,
		particulars: template.particulars,
		amount: (template.baseAmount * multiplier + sequence * 2500 + index * 375).toFixed(2),
		quarter: template.quarter,
		fundSource: template.fundSource,
		remarks: template.remarks,
	}))
}

function createFinanceSeedSuite(options: FinanceSeedSuiteOptions): FinanceSeedRecord[] {
	return financeSeedLifecycleStages.map((stage, index) => {
		const sequenceNo = String(stage.sequenceNo).padStart(4, "0")
		const referenceNo = `${options.prefix}-${stage.fiscalYear}-${sequenceNo}`

		return {
			referenceNo,
			title: `${options.titleBase} — ${stage.label}`,
			departmentId: options.departmentId,
			departmentName: options.departmentName,
			fiscalYear: stage.fiscalYear,
			preparedBy: options.preparedBy,
			preparedByDesignation: options.preparedByDesignation,
			reviewedBy: options.reviewedBy,
			reviewedByDesignation: options.reviewedByDesignation,
			approvedBy: options.approvedBy,
			approvedByDesignation: options.approvedByDesignation,
			sourceDocumentType: options.sourceDocumentType,
			sourceDocumentNo: `${options.sourceDocumentNoPrefix}-${stage.fiscalYear}-${sequenceNo}`,
			status: stage.status,
			remarks: `${options.titleBase} ${stage.status.toLowerCase()} record for FY ${stage.fiscalYear}.`,
			submittedAt:
				stage.submittedOffset !== undefined ? plusDays(stage.submittedOffset - index) : undefined,
			approvedAt:
				stage.approvedOffset !== undefined ? plusDays(stage.approvedOffset - index) : undefined,
			releasedAt:
				stage.releasedOffset !== undefined ? plusDays(stage.releasedOffset - index) : undefined,
			auditedAt:
				stage.auditedOffset !== undefined ? plusDays(stage.auditedOffset - index) : undefined,
			createdById: options.createdById,
			updatedById:
				stage.status === "Audited"
					? primaryUserId
					: stage.status === "Draft"
						? options.createdById
						: approverUserId,
			createdAt: plusDays(stage.createdOffset - index),
			updatedAt: plusDays(stage.updatedOffset - index),
			lineItems: buildFinanceSeedLineItems(options.lineItemTemplates, stage.multiplier, index),
			...(options.extraFactory?.({
				index,
				fiscalYear: stage.fiscalYear,
				referenceNo,
				status: stage.status,
			}) ?? {}),
		}
	})
}

const financeExecutiveName = "Roberto Pascual"
const financeExecutiveDesignation = "Local Chief Executive"
const budgetOfficerName = userRows[5]?.name ?? "Bea Torres"
const budgetOfficerId = userRows[5]?.id ?? primaryUserId
const accountingOfficerName = userRows[4]?.name ?? "Carlos Mendoza"
const treasuryOfficerName = userRows[6]?.name ?? "Rafael Castro"
const treasuryOfficerId = userRows[6]?.id ?? primaryUserId
const internalAuditorName = userRows[8]?.name ?? "Victor Reyes"
const internalAuditorId = userRows[8]?.id ?? primaryUserId

const budgetProposalSeedRecords = createFinanceSeedSuite({
	prefix: "BP",
	titleBase: "Annual Budget Proposal — General Services Office",
	departmentId: departmentRows[0]?.id,
	departmentName: departmentRows[0]?.name ?? "General Services",
	sourceDocumentType: "APP",
	sourceDocumentNoPrefix: "APP",
	preparedBy: budgetOfficerName,
	preparedByDesignation: "Budget Officer",
	reviewedBy: accountingOfficerName,
	reviewedByDesignation: "Accounting Officer",
	approvedBy: financeExecutiveName,
	approvedByDesignation: financeExecutiveDesignation,
	createdById: budgetOfficerId,
	lineItemTemplates: [
		{
			accountCode: "50203010",
			particulars: "Office Supplies and Materials Expenses",
			baseAmount: 180000,
			quarter: "Q1",
			fundSource: "General Fund",
			remarks: "Routine office consumables for all sections",
		},
		{
			accountCode: "50203990",
			particulars: "Other Maintenance and Operating Expenses",
			baseAmount: 95000,
			quarter: "Q2",
			fundSource: "General Fund",
			remarks: "Minor repair and maintenance support",
		},
		{
			accountCode: "10605030",
			particulars: "Office Equipment Acquisition",
			baseAmount: 320000,
			quarter: "Full Year",
			fundSource: "20% Development Fund",
			remarks: "Replacement of aging office devices",
		},
	],
}).map(record => {
	if (record.referenceNo === `BP-${currentFiscalYear}-0001`) {
		return {
			...record,
			title: "Annual Budget Proposal — General Services Division",
			departmentName: "General Services Division",
			sourceDocumentType: "APP",
			sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
			remarks: `Prepared from consolidated PPMP-${currentFiscalYear}-0001 under approved APP-${currentFiscalYear}-0001.`,
		}
	}

	return record
}).concat([
	{
		referenceNo: `BP-${currentFiscalYear}-0006`,
		title: "Annual Budget Proposal — Information Technology Division",
		departmentId: departmentRows[4]?.id,
		departmentName: "Information Technology Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: budgetOfficerName,
		preparedByDesignation: "Budget Officer",
		reviewedBy: accountingOfficerName,
		reviewedByDesignation: "Accounting Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Approved",
		remarks: `Prepared from consolidated PPMP-${currentFiscalYear}-0002 under approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-14),
		approvedAt: plusDays(-11),
		createdById: budgetOfficerId,
		updatedById: approverUserId,
		createdAt: plusDays(-16),
		updatedAt: plusDays(-11),
		lineItems: [
			{
				accountCode: "10605030",
				particulars: "ICT Equipment and Accessories",
				amount: "120000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: `Seeded from PPMP-${currentFiscalYear}-0002`,
			},
		],
	},
	{
		referenceNo: `BP-${currentFiscalYear}-0007`,
		title: "Annual Budget Proposal — Administrative Division",
		departmentId: departmentRows[2]?.id,
		departmentName: "Administrative Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: budgetOfficerName,
		preparedByDesignation: "Budget Officer",
		reviewedBy: accountingOfficerName,
		reviewedByDesignation: "Accounting Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Approved",
		remarks: `Prepared from consolidated PPMP-${currentFiscalYear}-0003 under approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-13),
		approvedAt: plusDays(-10),
		createdById: budgetOfficerId,
		updatedById: approverUserId,
		createdAt: plusDays(-15),
		updatedAt: plusDays(-10),
		lineItems: [
			{
				accountCode: "50203990",
				particulars: "Administrative and Janitorial Support Items",
				amount: "45000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: `Seeded from PPMP-${currentFiscalYear}-0003`,
			},
		],
	},
	{
		referenceNo: `BP-${currentFiscalYear}-0008`,
		title: "Annual Budget Proposal — Health and Safety Unit",
		departmentName: "Health and Safety Unit",
		fiscalYear: String(currentFiscalYear),
		preparedBy: budgetOfficerName,
		preparedByDesignation: "Budget Officer",
		reviewedBy: accountingOfficerName,
		reviewedByDesignation: "Accounting Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Approved",
		remarks: `Prepared from consolidated PPMP-${currentFiscalYear}-0004 under approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-12),
		approvedAt: plusDays(-9),
		createdById: budgetOfficerId,
		updatedById: approverUserId,
		createdAt: plusDays(-14),
		updatedAt: plusDays(-9),
		lineItems: [
			{
				accountCode: "50203090",
				particulars: "Health, safety, and emergency supplies",
				amount: "33700.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: `Seeded from PPMP-${currentFiscalYear}-0004`,
			},
		],
	},
	{
		referenceNo: `BP-${currentFiscalYear}-0009`,
		title: "Annual Budget Proposal — Finance Division",
		departmentName: "Finance Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: budgetOfficerName,
		preparedByDesignation: "Budget Officer",
		reviewedBy: accountingOfficerName,
		reviewedByDesignation: "Accounting Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Approved",
		remarks: `Prepared from consolidated PPMP-${currentFiscalYear}-0005 under approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-11),
		approvedAt: plusDays(-8),
		createdById: budgetOfficerId,
		updatedById: approverUserId,
		createdAt: plusDays(-13),
		updatedAt: plusDays(-8),
		lineItems: [
			{
				accountCode: "50203010",
				particulars: "Finance operations supplies and materials",
				amount: "25600.00",
				quarter: "Q3",
				fundSource: "General Fund",
				remarks: `Seeded from PPMP-${currentFiscalYear}-0005`,
			},
		],
	},
])

const budgetAllocationSeedRecords = createFinanceSeedSuite({
	prefix: "BA",
	titleBase: "Budget Allocation — Finance and Accounting",
	departmentId: departmentRows[1]?.id,
	departmentName: departmentRows[1]?.name ?? "Finance and Accounting",
	sourceDocumentType: "Budget Proposal",
	sourceDocumentNoPrefix: "BP",
	preparedBy: accountingOfficerName,
	preparedByDesignation: "Accounting Officer",
	reviewedBy: budgetOfficerName,
	reviewedByDesignation: "Budget Officer",
	approvedBy: financeExecutiveName,
	approvedByDesignation: financeExecutiveDesignation,
	createdById: preparerUserId,
	lineItemTemplates: [
		{
			accountCode: "50101010",
			particulars: "Salaries and Wages - Regular",
			baseAmount: 420000,
			quarter: "Q2",
			fundSource: "General Fund",
		},
		{
			accountCode: "50203010",
			particulars: "Office Supplies and Materials Expenses",
			baseAmount: 65000,
			quarter: "Q2",
			fundSource: "General Fund",
		},
		{
			accountCode: "50205030",
			particulars: "Internet Subscription Expense",
			baseAmount: 24000,
			quarter: "Q2",
			fundSource: "Local Revenue",
		},
	],
	extraFactory: ({ index }) => ({
		sourceProposalRef: budgetProposalSeedRecords[index]?.referenceNo,
	}),
}).map((record): FinanceSeedRecord => {
	if (record.referenceNo === `BA-${currentFiscalYear}-0001`) {
		return {
			...record,
			title: "Budget Allocation — Administrative Division — For Review",
			departmentId: departmentRows[2]?.id,
			departmentName: departmentRows[2]?.name ?? "Administrative Division",
			sourceDocumentType: "APP",
			sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
			status: "For Review" as const,
			remarks: `Budget allocation queued for release based on approved APP-${currentFiscalYear}-0001.`,
			approvedAt: undefined,
			releasedAt: undefined,
		}
	}

	if (record.referenceNo === `BA-${currentFiscalYear}-0002`) {
		return {
			...record,
			title: "Budget Allocation — General Services Division — Released",
			departmentId: departmentRows[0]?.id,
			departmentName: "General Services Division",
			sourceDocumentType: "APP",
			sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
			remarks: `Released budget allocation supporting consolidated PPMP-${currentFiscalYear}-0001 and approved APP-${currentFiscalYear}-0001.`,
			lineItems: [
				{
					accountCode: "50203010",
					particulars: "Common-Use Office Supplies",
					amount: "30000.00",
					quarter: "Q1",
					fundSource: "General Fund",
					remarks: "Released department budget for General Services Division",
				},
			],
		}
	}

	return record
}).concat([
	{
		referenceNo: `BA-${currentFiscalYear}-0006`,
		title: "Budget Allocation — Information Technology Division — Released",
		departmentId: departmentRows[4]?.id,
		departmentName: "Information Technology Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Released",
		remarks: `Released budget allocation supporting consolidated PPMP-${currentFiscalYear}-0002 and approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-12),
		approvedAt: plusDays(-10),
		releasedAt: plusDays(-8),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-14),
		updatedAt: plusDays(-8),
		sourceProposalRef: `BP-${currentFiscalYear}-0006`,
		lineItems: [
			{
				accountCode: "10605030",
				particulars: "ICT Equipment and Accessories",
				amount: "120000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Released department budget for Information Technology Division",
			},
		],
	},
	{
		referenceNo: `BA-${currentFiscalYear}-0007`,
		title: "Budget Allocation — Administrative Division — Released",
		departmentId: departmentRows[2]?.id,
		departmentName: "Administrative Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Released",
		remarks: `Released budget allocation supporting consolidated PPMP-${currentFiscalYear}-0003 and approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-11),
		approvedAt: plusDays(-9),
		releasedAt: plusDays(-7),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-13),
		updatedAt: plusDays(-7),
		sourceProposalRef: `BP-${currentFiscalYear}-0007`,
		lineItems: [
			{
				accountCode: "50203990",
				particulars: "Administrative and Janitorial Support Items",
				amount: "45000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Released department budget for Administrative Division",
			},
		],
	},
	{
		referenceNo: `BA-${currentFiscalYear}-0008`,
		title: "Budget Allocation — Health and Safety Unit — Released",
		departmentName: "Health and Safety Unit",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Released",
		remarks: `Released budget allocation supporting consolidated PPMP-${currentFiscalYear}-0004 and approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-10),
		approvedAt: plusDays(-8),
		releasedAt: plusDays(-6),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-12),
		updatedAt: plusDays(-6),
		sourceProposalRef: `BP-${currentFiscalYear}-0008`,
		lineItems: [
			{
				accountCode: "50203090",
				particulars: "Health, safety, and emergency supplies",
				amount: "33700.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Released department budget for Health and Safety Unit",
			},
		],
	},
	{
		referenceNo: `BA-${currentFiscalYear}-0009`,
		title: "Budget Allocation — Finance Division — Released",
		departmentName: "Finance Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "APP",
		sourceDocumentNo: `APP-${currentFiscalYear}-0001`,
		status: "Released",
		remarks: `Released budget allocation supporting consolidated PPMP-${currentFiscalYear}-0005 and approved APP-${currentFiscalYear}-0001.`,
		submittedAt: plusDays(-9),
		approvedAt: plusDays(-7),
		releasedAt: plusDays(-5),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-11),
		updatedAt: plusDays(-5),
		sourceProposalRef: `BP-${currentFiscalYear}-0009`,
		lineItems: [
			{
				accountCode: "50203010",
				particulars: "Finance operations supplies and materials",
				amount: "25600.00",
				quarter: "Q3",
				fundSource: "General Fund",
				remarks: "Released department budget for Finance Division",
			},
		],
	},
])

const fundReleaseSeedRecords = createFinanceSeedSuite({
	prefix: "FR",
	titleBase: "Fund Release — ICT Equipment Refresh",
	departmentId: departmentRows[4]?.id,
	departmentName: departmentRows[4]?.name ?? "Information Technology",
	sourceDocumentType: "Purchase Request",
	sourceDocumentNoPrefix: "GAM-PR",
	preparedBy: accountingOfficerName,
	preparedByDesignation: "Accounting Officer",
	reviewedBy: budgetOfficerName,
	reviewedByDesignation: "Budget Officer",
	approvedBy: financeExecutiveName,
	approvedByDesignation: financeExecutiveDesignation,
	createdById: preparerUserId,
	lineItemTemplates: [
		{
			accountCode: "10605030",
			particulars: "Desktop Computer Packages",
			baseAmount: 450000,
			quarter: "Q3",
			fundSource: "General Fund",
			remarks: "Phase 1 replacement of office workstations",
		},
		{
			accountCode: "10605040",
			particulars: "Network and Communications Equipment",
			baseAmount: 185000,
			quarter: "Q3",
			fundSource: "Trust Fund",
			remarks: "Network upgrade for records and finance sections",
		},
		{
			accountCode: "50211990",
			particulars: "Support Services and Operational Rollout",
			baseAmount: 72000,
			quarter: "Q3",
			fundSource: "General Fund",
		},
	],
	extraFactory: ({ index, fiscalYear }) => ({
		sourceAllocationRef: budgetAllocationSeedRecords[index]?.referenceNo,
		linkedPrNo: `GAM-PR-${fiscalYear}-${String(index + 1).padStart(4, "0")}`,
	}),
}).map((record): FinanceSeedRecord => {
	if (record.referenceNo === `FR-${currentFiscalYear}-0002`) {
		return {
			...record,
			title: "Fund Release — General Services Division",
			departmentId: departmentRows[0]?.id,
			departmentName: "General Services Division",
			sourceDocumentType: "Budget Allocation",
			sourceDocumentNo: `BA-${currentFiscalYear}-0002`,
			sourceAllocationRef: `BA-${currentFiscalYear}-0002`,
			linkedPrNo: "GAM-PR-2026-0001",
			remarks: `Released funds for approved APP-${currentFiscalYear}-0001 and seeded PR GAM-PR-2026-0001.`,
			lineItems: [
				{
					accountCode: "50203010",
					particulars: "Released Office Supplies Budget",
					amount: "30000.00",
					quarter: "Q1",
					fundSource: "General Fund",
					remarks: "Released funds available to the General Services Division",
				},
			],
		}
	}

	return record
}).concat([
	{
		referenceNo: `FR-${currentFiscalYear}-0006`,
		title: "Fund Release — Information Technology Division",
		departmentId: departmentRows[4]?.id,
		departmentName: "Information Technology Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "Budget Allocation",
		sourceDocumentNo: `BA-${currentFiscalYear}-0006`,
		status: "Released",
		remarks: `Released funds for approved APP-${currentFiscalYear}-0001 covering PPMP-${currentFiscalYear}-0002.`,
		submittedAt: plusDays(-10),
		approvedAt: plusDays(-8),
		releasedAt: plusDays(-6),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-12),
		updatedAt: plusDays(-6),
		sourceAllocationRef: `BA-${currentFiscalYear}-0006`,
		lineItems: [
			{
				accountCode: "10605030",
				particulars: "Released ICT Equipment and Accessories Budget",
				amount: "120000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Released funds available to the Information Technology Division",
			},
		],
	},
	{
		referenceNo: `FR-${currentFiscalYear}-0007`,
		title: "Fund Release — Administrative Division",
		departmentId: departmentRows[2]?.id,
		departmentName: "Administrative Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "Budget Allocation",
		sourceDocumentNo: `BA-${currentFiscalYear}-0007`,
		status: "Released",
		remarks: `Released funds for approved APP-${currentFiscalYear}-0001 covering PPMP-${currentFiscalYear}-0003.`,
		submittedAt: plusDays(-9),
		approvedAt: plusDays(-7),
		releasedAt: plusDays(-5),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-11),
		updatedAt: plusDays(-5),
		sourceAllocationRef: `BA-${currentFiscalYear}-0007`,
		lineItems: [
			{
				accountCode: "50203990",
				particulars: "Released Administrative and Janitorial Support Budget",
				amount: "45000.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Released funds available to the Administrative Division",
			},
		],
	},
	{
		referenceNo: `FR-${currentFiscalYear}-0008`,
		title: "Fund Release — Health and Safety Unit",
		departmentName: "Health and Safety Unit",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "Budget Allocation",
		sourceDocumentNo: `BA-${currentFiscalYear}-0008`,
		status: "Released",
		remarks: `Released funds for approved APP-${currentFiscalYear}-0001 covering PPMP-${currentFiscalYear}-0004.`,
		submittedAt: plusDays(-8),
		approvedAt: plusDays(-6),
		releasedAt: plusDays(-4),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-10),
		updatedAt: plusDays(-4),
		sourceAllocationRef: `BA-${currentFiscalYear}-0008`,
		lineItems: [
			{
				accountCode: "50203090",
				particulars: "Released Health and Safety Supplies Budget",
				amount: "33700.00",
				quarter: "Q2",
				fundSource: "General Fund",
				remarks: "Released funds available to the Health and Safety Unit",
			},
		],
	},
	{
		referenceNo: `FR-${currentFiscalYear}-0009`,
		title: "Fund Release — Finance Division",
		departmentName: "Finance Division",
		fiscalYear: String(currentFiscalYear),
		preparedBy: accountingOfficerName,
		preparedByDesignation: "Accounting Officer",
		reviewedBy: budgetOfficerName,
		reviewedByDesignation: "Budget Officer",
		approvedBy: financeExecutiveName,
		approvedByDesignation: financeExecutiveDesignation,
		sourceDocumentType: "Budget Allocation",
		sourceDocumentNo: `BA-${currentFiscalYear}-0009`,
		status: "Released",
		remarks: `Released funds for approved APP-${currentFiscalYear}-0001 covering PPMP-${currentFiscalYear}-0005.`,
		submittedAt: plusDays(-7),
		approvedAt: plusDays(-5),
		releasedAt: plusDays(-3),
		createdById: preparerUserId,
		updatedById: approverUserId,
		createdAt: plusDays(-9),
		updatedAt: plusDays(-3),
		sourceAllocationRef: `BA-${currentFiscalYear}-0009`,
		lineItems: [
			{
				accountCode: "50203010",
				particulars: "Released Finance Operations Budget",
				amount: "25600.00",
				quarter: "Q3",
				fundSource: "General Fund",
				remarks: "Released funds available to the Finance Division",
			},
		],
	},
])

const revenueCollectionSources = [
	"Business Permits",
	"Service Fees",
	"Market Collections",
	"Treasury Summary",
	"Other Local Receipts",
]

const revenueCollectionSeedRecords = createFinanceSeedSuite({
	prefix: "RC",
	titleBase: "Revenue Collection Summary — Local Receipts",
	departmentId: departmentRows[1]?.id,
	departmentName: departmentRows[1]?.name ?? "Finance and Accounting",
	sourceDocumentType: "Treasury Summary",
	sourceDocumentNoPrefix: "TR",
	preparedBy: treasuryOfficerName,
	preparedByDesignation: "Treasury Officer",
	reviewedBy: accountingOfficerName,
	reviewedByDesignation: "Accounting Officer",
	approvedBy: financeExecutiveName,
	approvedByDesignation: financeExecutiveDesignation,
	createdById: treasuryOfficerId,
	lineItemTemplates: [
		{
			accountCode: "40201010",
			particulars: "Business Tax Collections",
			baseAmount: 780000,
			quarter: "Q1",
			fundSource: "Local Revenue",
		},
		{
			accountCode: "40201040",
			particulars: "Regulatory Fees",
			baseAmount: 260000,
			quarter: "Q1",
			fundSource: "Local Revenue",
		},
		{
			accountCode: "40202190",
			particulars: "Other Service Income",
			baseAmount: 95000,
			quarter: "Q1",
			fundSource: "Local Revenue",
		},
	],
	extraFactory: ({ index }) => ({
		collectionSource: revenueCollectionSources[index % revenueCollectionSources.length],
		accountableOffice:
			officeRows[(index + 1) % officeRows.length]?.name ?? "Treasury Operations Division",
	}),
})

const expenditureReportSeedRecords = createFinanceSeedSuite({
	prefix: "ER",
	titleBase: "Expenditure Report — Operations Management",
	departmentId: departmentRows[3]?.id,
	departmentName: departmentRows[3]?.name ?? "Operations Management",
	sourceDocumentType: "Purchase Order",
	sourceDocumentNoPrefix: "GAM-PO",
	preparedBy: accountingOfficerName,
	preparedByDesignation: "Accounting Officer",
	reviewedBy: budgetOfficerName,
	reviewedByDesignation: "Budget Officer",
	approvedBy: financeExecutiveName,
	approvedByDesignation: financeExecutiveDesignation,
	createdById: preparerUserId,
	lineItemTemplates: [
		{
			accountCode: "50211990",
			particulars: "Fuel, Oil, and Lubricants Expense",
			baseAmount: 145000,
			quarter: "Q2",
			fundSource: "General Fund",
		},
		{
			accountCode: "50203090",
			particulars: "Other Supplies and Materials Expenses",
			baseAmount: 87000,
			quarter: "Q2",
			fundSource: "General Fund",
		},
		{
			accountCode: "50212990",
			particulars: "Other Transportation and Delivery Expenses",
			baseAmount: 56000,
			quarter: "Q2",
			fundSource: "General Fund",
		},
	],
	extraFactory: ({ index, fiscalYear }) => ({
		linkedFundReleaseRef: fundReleaseSeedRecords[index]?.referenceNo,
		linkedPoNo: `GAM-PO-${fiscalYear}-${String(index + 1).padStart(4, "0")}`,
	}),
}).map((record): FinanceSeedRecord => {
	if (record.referenceNo === `ER-${currentFiscalYear}-0002`) {
		return {
			...record,
			title: "Disbursement Transaction — General Services Division",
			departmentId: departmentRows[0]?.id,
			departmentName: departmentRows[0]?.name ?? "General Services Division",
			sourceDocumentType: "Purchase Request",
			sourceDocumentNo: "GAM-PR-2026-0001",
			linkedFundReleaseRef: `FR-${currentFiscalYear}-0002`,
			linkedPoNo: "PR-DISB-2026-0001",
			remarks: "Seeded disbursement transaction recorded against released funds for GAM-PR-2026-0001.",
			lineItems: [
				{
					accountCode: "50203010",
					particulars: "Bond Paper, Ballpens, and Office Supplies",
					amount: "22940.00",
					quarter: "Q1",
					fundSource: "General Fund",
					remarks: "Auto-recorded seeded disbursement",
				},
			],
		}
	}

	return record
})

const auditObservationTypes = [
	"Compliance",
	"Financial",
	"Operational",
	"Inventory",
	"Cash Handling",
]
const auditResolutionStatuses = ["Open", "In Progress", "In Progress", "Resolved", "Resolved"]

const auditReportSeedRecords = createFinanceSeedSuite({
	prefix: "AR",
	titleBase: "Audit Observation Summary — Finance and Inventory",
	departmentId: departmentRows[1]?.id,
	departmentName: departmentRows[1]?.name ?? "Finance and Accounting",
	sourceDocumentType: "Expenditure Report",
	sourceDocumentNoPrefix: "ER",
	preparedBy: internalAuditorName,
	preparedByDesignation: "Internal Auditor III",
	reviewedBy: budgetOfficerName,
	reviewedByDesignation: "Budget Officer",
	approvedBy: financeExecutiveName,
	approvedByDesignation: financeExecutiveDesignation,
	createdById: internalAuditorId,
	lineItemTemplates: [
		{
			accountCode: "99900010",
			particulars: "Unliquidated Cash Advance Exposure",
			baseAmount: 25000,
			quarter: "Full Year",
			fundSource: "General Fund",
			remarks: "Subject to reconciliation and liquidation",
		},
		{
			accountCode: "99900020",
			particulars: "Inventory Documentation Variance",
			baseAmount: 18000,
			quarter: "Full Year",
			fundSource: "General Fund",
			remarks: "Pending attachment completion and audit response",
		},
		{
			accountCode: "99900030",
			particulars: "Unsupported Disbursement Supporting Documents",
			baseAmount: 12000,
			quarter: "Full Year",
			fundSource: "General Fund",
		},
	],
	extraFactory: ({ index }) => ({
		observationType: auditObservationTypes[index % auditObservationTypes.length],
		linkedExpenditureRef: expenditureReportSeedRecords[index]?.referenceNo,
		resolutionStatus: auditResolutionStatuses[index % auditResolutionStatuses.length],
	}),
})

const financeCoreSeedRecords = [
	...budgetProposalSeedRecords,
	...budgetAllocationSeedRecords,
	...fundReleaseSeedRecords,
	...revenueCollectionSeedRecords,
	...expenditureReportSeedRecords,
	...auditReportSeedRecords,
]

function getFinanceChartClassification(referenceNo: string) {
	if (referenceNo.startsWith("BP-")) return "Budget Proposals"
	if (referenceNo.startsWith("BA-")) return "Budget Allocations"
	if (referenceNo.startsWith("FR-")) return "Fund Releases"
	if (referenceNo.startsWith("RC-")) return "Revenue Collections"
	if (referenceNo.startsWith("ER-")) return "Expenditure Reports"
	if (referenceNo.startsWith("AR-")) return "Audit Reports"
	return "Finance Core"
}

const glSeedChartAccounts = [
	{
		accountCode: "10101010",
		title: "Cash in Bank - Local Currency, Current Account",
		classification: "Asset",
	},
	{ accountCode: "10104040", title: "Accounts Receivable", classification: "Asset" },
	{
		accountCode: "10301010",
		title: "Office Supplies Inventory",
		classification: "Asset",
	},
	{ accountCode: "10605030", title: "Office Equipment", classification: "Asset" },
	{ accountCode: "20101010", title: "Accounts Payable", classification: "Liability" },
	{
		accountCode: "20201010",
		title: "Due to Officers and Employees",
		classification: "Liability",
	},
	{ accountCode: "30101010", title: "Government Equity", classification: "Equity" },
	{ accountCode: "40201010", title: "Business Tax Collections", classification: "Revenue" },
	{
		accountCode: "50101010",
		title: "Salaries and Wages - Regular",
		classification: "Expense",
	},
	{
		accountCode: "50203010",
		title: "Office Supplies and Materials Expenses",
		classification: "Expense",
	},
] as const

const derivedFinanceChartAccountRows = Array.from(
	new Map(
		[...lguFmsSeedRecords, ...financeCoreSeedRecords].flatMap(record =>
			record.lineItems.map(item => [
				item.accountCode,
				{
					accountCode: item.accountCode,
					title: item.particulars,
					classification:
						"recordType" in record
							? record.recordType
							: getFinanceChartClassification(record.referenceNo),
					isActive: true,
					createdAt: plusDays(-30),
					updatedAt: plusDays(-1),
				},
			])
		)
	).values()
)

const financeChartAccountRows = Array.from(
	new Map([
		...derivedFinanceChartAccountRows.map(row => [row.accountCode, row] as const),
		...glSeedChartAccounts.map(
			row =>
				[
					row.accountCode,
					{
						accountCode: row.accountCode,
						title: row.title,
						classification: row.classification,
						isActive: true,
						createdAt: plusDays(-30),
						updatedAt: plusDays(-1),
					},
				] as const
		),
	]).values()
)

const taxTypeSeedRows = [
	{
		code: "EWT-GOODS-1",
		name: "Expanded Withholding Tax - Goods",
		rate: "1.0000",
		applicability: "AP",
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-4),
	},
	{
		code: "EWT-SERVICES-2",
		name: "Expanded Withholding Tax - Services",
		rate: "2.0000",
		applicability: "AP",
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-4),
	},
	{
		code: "VAT-OUTPUT-12",
		name: "Output VAT",
		rate: "12.0000",
		applicability: "AR",
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-3),
	},
	{
		code: "PERCENT-TAX-3",
		name: "Percentage Tax",
		rate: "3.0000",
		applicability: "AR",
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-3),
	},
	{
		code: "PAYROLL-WHT",
		name: "Payroll Withholding Tax",
		rate: "5.0000",
		applicability: "Payroll",
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-2),
	},
] as const

const taxTemplateSeedRows = [
	{
		name: "Purchases - Office and Equipment Withholding",
		taxTypeCode: "EWT-GOODS-1",
		applicableAccountCodes: ["50203010", "10605030"],
		description:
			"Applies withholding tax to AP lines booked to office supplies and equipment acquisition accounts.",
		isActive: true,
		createdAt: plusDays(-20),
		updatedAt: plusDays(-4),
	},
	{
		name: "Purchases - Contracted Services Withholding",
		taxTypeCode: "EWT-SERVICES-2",
		applicableAccountCodes: ["50203990", "50205030"],
		description: "Reserved for service-based AP transactions subject to expanded withholding tax.",
		isActive: true,
		createdAt: plusDays(-20),
		updatedAt: plusDays(-4),
	},
	{
		name: "Collections - Output VAT Schedule",
		taxTypeCode: "VAT-OUTPUT-12",
		applicableAccountCodes: ["40201010", "40201040", "40202190"],
		description:
			"Covers receivable lines that contribute to output VAT reporting across core revenue accounts.",
		isActive: true,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-3),
	},
	{
		name: "Collections - Percentage Tax Schedule",
		taxTypeCode: "PERCENT-TAX-3",
		applicableAccountCodes: ["40202190"],
		description: "Alternative AR tax schedule for revenue streams subject to percentage tax.",
		isActive: true,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-3),
	},
	{
		name: "Payroll - Withholding Schedule",
		taxTypeCode: "PAYROLL-WHT",
		applicableAccountCodes: ["50101010"],
		description:
			"Master-data-only template for payroll withholding. Live payroll computation is not enabled in this release.",
		isActive: true,
		createdAt: plusDays(-16),
		updatedAt: plusDays(-2),
	},
] as const

const taxComputationSeedRows = [
	{
		period: currentTaxPeriod,
		taxTypeCode: "EWT-GOODS-1",
		taxableAmount: "195500.00",
		computedTax: "1955.00",
		adjustments: "0.00",
		finalTax: "1955.00",
		status: "Draft",
		fiscalYear: currentTaxPeriod.slice(0, 4),
		createdAt: plusDays(-2),
		updatedAt: plusDays(-1),
	},
	{
		period: currentTaxPeriod,
		taxTypeCode: "VAT-OUTPUT-12",
		taxableAmount: "108500.00",
		computedTax: "13020.00",
		adjustments: "180.00",
		finalTax: "13200.00",
		status: "Filed",
		fiscalYear: currentTaxPeriod.slice(0, 4),
		createdAt: plusDays(-8),
		updatedAt: plusDays(-3),
	},
	{
		period: previousTaxPeriod,
		taxTypeCode: "PERCENT-TAX-3",
		taxableAmount: "92000.00",
		computedTax: "2760.00",
		adjustments: "-60.00",
		finalTax: "2700.00",
		status: "Paid",
		fiscalYear: previousTaxPeriod.slice(0, 4),
		createdAt: plusDays(-40),
		updatedAt: plusDays(-27),
	},
] as const

const glCurrencySeedRows = [
	{
		currencyCode: "PHP",
		name: "Philippine Peso",
		exchangeRateToPhp: "1.000000",
		isBase: true,
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-1),
	},
	{
		currencyCode: "USD",
		name: "US Dollar",
		exchangeRateToPhp: "56.250000",
		isBase: false,
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-1),
	},
	{
		currencyCode: "EUR",
		name: "Euro",
		exchangeRateToPhp: "61.400000",
		isBase: false,
		isActive: true,
		createdAt: plusDays(-30),
		updatedAt: plusDays(-1),
	},
] as const

const glPeriodSeedDefinitions = [
	{
		key: "closed",
		fiscalYear: String(currentFiscalYear),
		periodNo: 1,
		label: `January ${currentFiscalYear}`,
		status: "Closed" as const,
		closedAt: plusDays(-45),
		closedById: approverUserId,
		createdAt: plusDays(-70),
		updatedAt: plusDays(-45),
	},
	{
		key: "open",
		fiscalYear: String(currentFiscalYear),
		periodNo: 2,
		label: `February ${currentFiscalYear}`,
		status: "Open" as const,
		closedAt: null,
		closedById: null,
		createdAt: plusDays(-40),
		updatedAt: plusDays(-3),
	},
] as const

const glPeriodLabelByKey = new Map(
	glPeriodSeedDefinitions.map(period => [period.key, period.label] as const)
)

const glJournalEntrySeedDefinitions = [
	{
		referenceNo: `JE-${currentFiscalYear}-0001`,
		entryDate: toUtcDate(currentFiscalYear, 1, 15),
		description: "To record office supplies issued to operations.",
		periodKey: "closed",
		currencyCode: "PHP",
		exchangeRate: "1.000000",
		status: "Posted" as const,
		fiscalYear: String(currentFiscalYear),
		createdById: preparerUserId,
		createdAt: plusDays(-52),
		updatedAt: plusDays(-44),
		lines: [
			{
				accountCode: "50203010",
				debitAmount: "48500.00",
				creditAmount: "0.00",
				currencyAmount: "48500.00",
				remarks: "Office supplies consumed for January operations",
			},
			{
				accountCode: "10101010",
				debitAmount: "0.00",
				creditAmount: "48500.00",
				currencyAmount: "48500.00",
				remarks: "Cash disbursement through current account",
			},
		],
	},
	{
		referenceNo: `JE-${currentFiscalYear}-0002`,
		entryDate: toUtcDate(currentFiscalYear, 2, 10),
		description: "To recognize office equipment acquisition on credit.",
		periodKey: "open",
		currencyCode: "PHP",
		exchangeRate: "1.000000",
		status: "Posted" as const,
		fiscalYear: String(currentFiscalYear),
		createdById: preparerUserId,
		createdAt: plusDays(-28),
		updatedAt: plusDays(-12),
		lines: [
			{
				accountCode: "10605030",
				debitAmount: "125000.00",
				creditAmount: "0.00",
				currencyAmount: "125000.00",
				remarks: "Capitalized office equipment acquisition",
			},
			{
				accountCode: "10301010",
				debitAmount: "15000.00",
				creditAmount: "0.00",
				currencyAmount: "15000.00",
				remarks: "Initial related supplies stocked with the equipment rollout",
			},
			{
				accountCode: "20101010",
				debitAmount: "0.00",
				creditAmount: "140000.00",
				currencyAmount: "140000.00",
				remarks: "Liability to supplier pending invoice settlement",
			},
		],
	},
	{
		referenceNo: `JE-${currentFiscalYear}-0003`,
		entryDate: toUtcDate(currentFiscalYear, 2, 20),
		description: "To accrue payroll obligations for late-February processing.",
		periodKey: "open",
		currencyCode: "USD",
		exchangeRate: "56.250000",
		status: "Draft" as const,
		fiscalYear: String(currentFiscalYear),
		createdById: preparerUserId,
		createdAt: plusDays(-8),
		updatedAt: plusDays(-2),
		lines: [
			{
				accountCode: "50101010",
				debitAmount: "84375.00",
				creditAmount: "0.00",
				currencyAmount: "1500.00",
				remarks: "Accrued payroll expense pending final payout schedule",
			},
			{
				accountCode: "20201010",
				debitAmount: "0.00",
				creditAmount: "84375.00",
				currencyAmount: "1500.00",
				remarks: "Payroll obligation payable to employees",
			},
		],
	},
] as const

const glJournalLineAccountCodes = Array.from(
	new Set(glJournalEntrySeedDefinitions.flatMap(entry => entry.lines.map(line => line.accountCode)))
)

const lguFmsRecordRows = lguFmsSeedRecords.map(record => ({
	referenceNo: record.referenceNo,
	recordType: record.recordType,
	title: record.title,
	departmentName: record.departmentName,
	fiscalYear: record.fiscalYear,
	preparedBy: record.preparedBy,
	preparedByDesignation: record.preparedByDesignation,
	reviewedBy: record.reviewedBy ?? null,
	reviewedByDesignation: record.reviewedByDesignation ?? null,
	approvedBy: record.approvedBy ?? null,
	approvedByDesignation: record.approvedByDesignation ?? null,
	status: record.status,
	totalAmount: record.lineItems.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2),
	remarks: record.remarks ?? null,
	submittedAt: record.submittedAt,
	approvedAt: record.approvedAt,
	releasedAt: record.releasedAt,
	auditedAt: record.auditedAt,
	createdById: record.createdById,
	updatedById: record.updatedById,
	createdAt: record.createdAt,
	updatedAt: record.updatedAt,
}))

function buildFinanceRecordRows<TExtra extends Record<string, unknown> = Record<string, never>>(
	records: FinanceSeedRecord[],
	buildExtraValues?: (record: FinanceSeedRecord) => TExtra
) {
	return records.map(record => ({
		referenceNo: record.referenceNo,
		title: record.title,
		departmentId: record.departmentId ?? null,
		departmentName: record.departmentName,
		fiscalYear: record.fiscalYear,
		preparedBy: record.preparedBy,
		preparedByDesignation: record.preparedByDesignation,
		reviewedBy: record.reviewedBy ?? null,
		reviewedByDesignation: record.reviewedByDesignation ?? null,
		approvedBy: record.approvedBy ?? null,
		approvedByDesignation: record.approvedByDesignation ?? null,
		sourceDocumentType: record.sourceDocumentType ?? null,
		sourceDocumentNo: record.sourceDocumentNo ?? null,
		status: record.status,
		totalAmount: record.lineItems.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2),
		remarks: record.remarks ?? null,
		submittedAt: record.submittedAt ?? null,
		approvedAt: record.approvedAt ?? null,
		releasedAt: record.releasedAt ?? null,
		auditedAt: record.auditedAt ?? null,
		createdById: record.createdById,
		updatedById: record.updatedById,
		createdAt: record.createdAt,
		updatedAt: record.updatedAt,
		...(buildExtraValues ? buildExtraValues(record) : ({} as TExtra)),
	}))
}

const budgetProposalRecordRows = buildFinanceRecordRows(budgetProposalSeedRecords)
const budgetAllocationRecordRows = buildFinanceRecordRows(budgetAllocationSeedRecords, record => ({
	sourceProposalRef: record.sourceProposalRef ?? null,
}))
const fundReleaseRecordRows = buildFinanceRecordRows(fundReleaseSeedRecords, record => ({
	sourceAllocationRef: record.sourceAllocationRef ?? null,
	linkedPrNo: record.linkedPrNo ?? null,
}))
const revenueCollectionRecordRows = buildFinanceRecordRows(
	revenueCollectionSeedRecords,
	record => ({
		collectionSource: record.collectionSource ?? null,
		accountableOffice: record.accountableOffice ?? null,
	})
)
const expenditureReportRecordRows = buildFinanceRecordRows(
	expenditureReportSeedRecords,
	record => ({
		linkedFundReleaseRef: record.linkedFundReleaseRef ?? null,
		linkedPoNo: record.linkedPoNo ?? null,
	})
)
const auditReportRecordRows = buildFinanceRecordRows(auditReportSeedRecords, record => ({
	observationType: record.observationType ?? null,
	linkedExpenditureRef: record.linkedExpenditureRef ?? null,
	resolutionStatus: record.resolutionStatus ?? null,
}))

function buildFinanceLineItemRows(
	records: FinanceSeedRecord[],
	recordIdByReferenceNo: Map<string, number>
) {
	return records.flatMap(record => {
		const recordId = recordIdByReferenceNo.get(record.referenceNo)
		if (!recordId) return []

		return record.lineItems.map((item, index) => ({
			recordId,
			lineNo: index + 1,
			accountCode: item.accountCode,
			particulars: item.particulars,
			amount: item.amount,
			quarter: item.quarter,
			fundSource: item.fundSource,
			remarks: item.remarks ?? null,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		}))
	})
}

const purchaseRequestData = [
	{
		prNo: "GAM-PR-2026-0001",
		projectTitle: "Office Supplies Procurement Q1",
		purpose: "Replenishment of office supplies for all departments",
	},
	{
		prNo: "GAM-PR-2026-0002",
		projectTitle: "Bond Paper & Ink Restocking",
		purpose: "Reorder of paper and ink for printing operations",
	},
	{
		prNo: "GAM-PR-2026-0003",
		projectTitle: "IT Equipment Procurement",
		purpose: "Procurement of laptops and office chairs for staff",
	},
	{
		prNo: "GAM-PR-2026-0004",
		projectTitle: "Writing Materials Procurement",
		purpose: "Bulk purchase of ballpens for all offices",
	},
	{
		prNo: "GAM-PR-2026-0005",
		projectTitle: "Office Supplies Procurement Q2",
		purpose: "Quarterly replenishment of consumable supplies",
	},
]

const purchaseRequestItemTemplates: Array<
	Array<{ stockNo: string; unit: string; desc: string; qty: number; unitCost: number }>
> = [
	[
		{
			stockNo: "GAM-STK-0001",
			unit: "ream",
			desc: "Bond Paper, A4, 80gsm",
			qty: 50,
			unitCost: 280,
		},
		{
			stockNo: "GAM-STK-0002",
			unit: "ctg",
			desc: "Printer Ink Cartridge, HP 680 Black",
			qty: 10,
			unitCost: 850,
		},
		{
			stockNo: "GAM-STK-0003",
			unit: "pcs",
			desc: "Ballpen, BIC Cristal, Blue",
			qty: 200,
			unitCost: 15,
		},
	],
	[
		{
			stockNo: "GAM-STK-0001",
			unit: "ream",
			desc: "Bond Paper, A4, 80gsm",
			qty: 100,
			unitCost: 280,
		},
		{
			stockNo: "GAM-STK-0002",
			unit: "ctg",
			desc: "Printer Ink Cartridge, HP 680 Black",
			qty: 20,
			unitCost: 850,
		},
	],
	[
		{
			stockNo: "GAM-STK-0004",
			unit: "unit",
			desc: "Laptop Computer, HP ProBook 450 G9",
			qty: 3,
			unitCost: 58000,
		},
		{
			stockNo: "GAM-STK-0005",
			unit: "unit",
			desc: "Office Chair, Ergonomic Mesh, Black",
			qty: 3,
			unitCost: 8500,
		},
	],
	[
		{
			stockNo: "GAM-STK-0003",
			unit: "pcs",
			desc: "Ballpen, BIC Cristal, Blue",
			qty: 500,
			unitCost: 15,
		},
	],
	[
		{
			stockNo: "GAM-STK-0002",
			unit: "ctg",
			desc: "Printer Ink Cartridge, HP 680 Black",
			qty: 15,
			unitCost: 850,
		},
		{
			stockNo: "GAM-STK-0001",
			unit: "ream",
			desc: "Bond Paper, A4, 80gsm",
			qty: 30,
			unitCost: 280,
		},
	],
]

const purchaseRequestStatuses = ["Approved", "Draft", "Approved", "Submitted", "Draft"] as const

const purchaseRequestRows = purchaseRequestData.map((pr, i) => ({
	prNo: pr.prNo,
	projectTitle:
		i === 0 ? "Common-Use Office Supplies (General Services Division)" : pr.projectTitle,
	purpose:
		i === 0
			? "Procurement under approved APP-2026-0001 and consolidated PPMP-2026-0001"
			: pr.purpose,
	entityName: "HSI",
	fundCluster: i === 0 ? "Regular Agency Fund" : `101-${i + 1}`,
	fundSource: i === 0 ? "MOOE" : "General Fund",
	fundType: i === 0 ? "General Fund" : "MOOE",
	officeSection: i === 0 ? "General Services Division" : defaultOfficeName,
	responsibilityCenterCode:
		i === 0 ? "APP-2026-0001-AI-2026-1" : `RCC-2026-${String(i + 1).padStart(2, "0")}`,
	status: purchaseRequestStatuses[i % purchaseRequestStatuses.length],
	requestedById: userRows[3]?.id ?? primaryUserId,
	approvedById:
		purchaseRequestStatuses[i % purchaseRequestStatuses.length] === "Approved"
			? approverUserId
			: null,
	officeId: officeRows[i]?.id ?? officeRows[0]?.id ?? null,
	remarks:
		i === 0
			? JSON.stringify({
				requestedBy: userRows[3]?.name ?? "Maria Lopez",
				designation: "Administrative Aide",
				approvedBy: financeExecutiveName,
				ppmpNo: `PPMP-${currentFiscalYear}-0001`,
				appNo: `APP-${currentFiscalYear}-0001`,
				appItemId: "ai-2026-1",
				appItemCode: "200-01",
				allocationReferenceNo: `BA-${currentFiscalYear}-0002`,
				fundReleaseReferenceNo: `FR-${currentFiscalYear}-0002`,
				releasedBudgetAmount: "30000.00",
				reservedAmount: computePurchaseRequestTemplateTotal(purchaseRequestItemTemplates[0] ?? []).toFixed(2),
			})
			: purchaseRequestStatuses[i % purchaseRequestStatuses.length] === "Approved"
				? "Approved for procurement"
				: "Pending role-based approval",
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

function computePurchaseRequestTemplateTotal(items: Array<{ qty: number; unitCost: number }>) {
	return items.reduce((sum, item) => sum + item.qty * item.unitCost, 0)
}

const supplierSeedRows = [
	{
		name: "ABC Office Supplies, Inc.",
		tin: "210-000-001-000",
		philgepsNo: "PHILGEPS-2026-0001",
		address: "12 Kamias Road, Quezon City",
		contactPerson: "Anna Bautista",
		contactNo: "+639171000001",
		email: "sales@abc-office.test",
		category: "Office Supplies",
		status: "Active",
		notes: "Preferred supplier for paper and office consumables.",
		createdAt: plusDays(-45),
		updatedAt: plusDays(-7),
	},
	{
		name: "Metro Office Depot Corporation",
		tin: "210-000-002-000",
		philgepsNo: "PHILGEPS-2026-0002",
		address: "88 Ortigas Avenue, Pasig City",
		contactPerson: "Luis Navarro",
		contactNo: "+639171000002",
		email: "bids@metrodepot.test",
		category: "Office Supplies",
		status: "Active",
		notes: "Standing supplier for bulk supply replenishment.",
		createdAt: plusDays(-42),
		updatedAt: plusDays(-6),
	},
	{
		name: "TechPro Solutions, Inc.",
		tin: "210-000-003-000",
		philgepsNo: "PHILGEPS-2026-0003",
		address: "5 Eastwood Avenue, Quezon City",
		contactPerson: "Marvin Castañeda",
		contactNo: "+639171000003",
		email: "publicsector@techpro.test",
		category: "IT Equipment",
		status: "Active",
		notes: "Qualified supplier for laptops and ICT equipment.",
		createdAt: plusDays(-39),
		updatedAt: plusDays(-5),
	},
	{
		name: "National Office Traders",
		tin: "210-000-004-000",
		philgepsNo: "PHILGEPS-2026-0004",
		address: "101 Taft Avenue, Manila",
		contactPerson: "Rica Samson",
		contactNo: "+639171000004",
		email: "govsales@nationaloffice.test",
		category: "Writing Materials",
		status: "Active",
		notes: "Framework supplier for writing materials and stationery.",
		createdAt: plusDays(-36),
		updatedAt: plusDays(-4),
	},
	{
		name: "Prime Supplies Management Corp.",
		tin: "210-000-005-000",
		philgepsNo: "PHILGEPS-2026-0005",
		address: "32 Mindanao Avenue, Quezon City",
		contactPerson: "Jessa Reyes",
		contactNo: "+639171000005",
		email: "accountmanager@primesupplies.test",
		category: "Mixed Office Supplies",
		status: "Active",
		notes: "Alternate supplier for recurring office consumables.",
		createdAt: plusDays(-33),
		updatedAt: plusDays(-3),
	},
]

const obligationRequestSeedRows = [
	{
		obrNo: `GAM-OBR-${currentFiscalYear}-0001`,
		prReference: purchaseRequestRows[0]?.prNo ?? "GAM-PR-2026-0001",
		departmentId: departmentRows[0]?.id ?? null,
		purpose: purchaseRequestRows[0]?.purpose ?? "Office Supplies Procurement Q1",
		amount: computePurchaseRequestTemplateTotal(purchaseRequestItemTemplates[0] ?? []).toFixed(2),
		requiredDate: plusDays(7),
		status: "Approved",
		fiscalYear: String(currentFiscalYear),
		createdById: userRows[3]?.id ?? primaryUserId,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-12),
	},
	{
		obrNo: `GAM-OBR-${currentFiscalYear}-0002`,
		prReference: purchaseRequestRows[1]?.prNo ?? "GAM-PR-2026-0002",
		departmentId: departmentRows[1]?.id ?? null,
		purpose: purchaseRequestRows[1]?.purpose ?? "Bond Paper & Ink Restocking",
		amount: computePurchaseRequestTemplateTotal(purchaseRequestItemTemplates[1] ?? []).toFixed(2),
		requiredDate: plusDays(10),
		status: "Submitted",
		fiscalYear: String(currentFiscalYear),
		createdById: userRows[3]?.id ?? primaryUserId,
		createdAt: plusDays(-14),
		updatedAt: plusDays(-9),
	},
	{
		obrNo: `GAM-OBR-${currentFiscalYear}-0003`,
		prReference: purchaseRequestRows[2]?.prNo ?? "GAM-PR-2026-0003",
		departmentId: departmentRows[4]?.id ?? null,
		purpose: purchaseRequestRows[2]?.purpose ?? "IT Equipment Procurement",
		amount: computePurchaseRequestTemplateTotal(purchaseRequestItemTemplates[2] ?? []).toFixed(2),
		requiredDate: plusDays(14),
		status: "Approved",
		fiscalYear: String(currentFiscalYear),
		createdById: userRows[3]?.id ?? primaryUserId,
		createdAt: plusDays(-13),
		updatedAt: plusDays(-8),
	},
	{
		obrNo: `GAM-OBR-${currentFiscalYear}-0004`,
		prReference: purchaseRequestRows[3]?.prNo ?? "GAM-PR-2026-0004",
		departmentId: departmentRows[0]?.id ?? null,
		purpose: purchaseRequestRows[3]?.purpose ?? "Writing Materials Procurement",
		amount: computePurchaseRequestTemplateTotal(purchaseRequestItemTemplates[3] ?? []).toFixed(2),
		requiredDate: plusDays(4),
		status: "Closed",
		fiscalYear: String(currentFiscalYear),
		createdById: userRows[3]?.id ?? primaryUserId,
		createdAt: plusDays(-22),
		updatedAt: plusDays(-6),
	},
	{
		obrNo: `GAM-OBR-${currentFiscalYear}-0005`,
		prReference: purchaseRequestRows[4]?.prNo ?? "GAM-PR-2026-0005",
		departmentId: departmentRows[1]?.id ?? null,
		purpose: purchaseRequestRows[4]?.purpose ?? "Office Supplies Procurement Q2",
		amount: computePurchaseRequestTemplateTotal(purchaseRequestItemTemplates[4] ?? []).toFixed(2),
		requiredDate: plusDays(18),
		status: "Draft",
		fiscalYear: String(currentFiscalYear),
		createdById: userRows[3]?.id ?? primaryUserId,
		createdAt: plusDays(-7),
		updatedAt: plusDays(-2),
	},
]

const supplyPurchaseOrderSeedTemplates = [
	{
		poNo: `GAM-PO-${currentFiscalYear}-0001`,
		prReference: purchaseRequestRows[0]?.prNo ?? "GAM-PR-2026-0001",
		obrReference: obligationRequestSeedRows[0]?.obrNo ?? `GAM-OBR-${currentFiscalYear}-0001`,
		supplierName: supplierSeedRows[0]?.name ?? "ABC Office Supplies, Inc.",
		expectedDeliveryDate: plusDays(5),
		status: "Pending",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-9),
		updatedAt: plusDays(-7),
		lineItems: (purchaseRequestItemTemplates[0] ?? []).map(item => ({
			itemDescription: item.desc,
			quantity: item.qty.toFixed(2),
			unitPrice: item.unitCost.toFixed(2),
			lineTotal: (item.qty * item.unitCost).toFixed(2),
		})),
	},
	{
		poNo: `GAM-PO-${currentFiscalYear}-0002`,
		prReference: purchaseRequestRows[2]?.prNo ?? "GAM-PR-2026-0003",
		obrReference: obligationRequestSeedRows[2]?.obrNo ?? `GAM-OBR-${currentFiscalYear}-0003`,
		supplierName: supplierSeedRows[2]?.name ?? "TechPro Solutions, Inc.",
		expectedDeliveryDate: plusDays(2),
		status: "In Delivery",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-11),
		updatedAt: plusDays(-3),
		lineItems: (purchaseRequestItemTemplates[2] ?? []).map(item => ({
			itemDescription: item.desc,
			quantity: item.qty.toFixed(2),
			unitPrice: item.unitCost.toFixed(2),
			lineTotal: (item.qty * item.unitCost).toFixed(2),
		})),
	},
	{
		poNo: `GAM-PO-${currentFiscalYear}-0003`,
		prReference: purchaseRequestRows[3]?.prNo ?? "GAM-PR-2026-0004",
		obrReference: obligationRequestSeedRows[3]?.obrNo ?? `GAM-OBR-${currentFiscalYear}-0004`,
		supplierName: supplierSeedRows[3]?.name ?? "National Office Traders",
		expectedDeliveryDate: plusDays(-4),
		status: "Completed",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-19),
		updatedAt: plusDays(-5),
		lineItems: (purchaseRequestItemTemplates[3] ?? []).map(item => ({
			itemDescription: item.desc,
			quantity: item.qty.toFixed(2),
			unitPrice: item.unitCost.toFixed(2),
			lineTotal: (item.qty * item.unitCost).toFixed(2),
		})),
	},
	{
		poNo: `GAM-PO-${currentFiscalYear}-0004`,
		prReference: purchaseRequestRows[4]?.prNo ?? "GAM-PR-2026-0005",
		obrReference: obligationRequestSeedRows[0]?.obrNo ?? `GAM-OBR-${currentFiscalYear}-0001`,
		supplierName: supplierSeedRows[4]?.name ?? "Prime Supplies Management Corp.",
		expectedDeliveryDate: plusDays(11),
		status: "Cancelled",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-8),
		updatedAt: plusDays(-1),
		lineItems: (purchaseRequestItemTemplates[4] ?? []).map(item => ({
			itemDescription: item.desc,
			quantity: item.qty.toFixed(2),
			unitPrice: item.unitCost.toFixed(2),
			lineTotal: (item.qty * item.unitCost).toFixed(2),
		})),
	},
]

const accountsPayableInvoiceSeedTemplates = [
	{
		invoiceNo: `APINV-${currentFiscalYear}-0001`,
		supplierName: supplierSeedRows[0]?.name ?? "ABC Office Supplies, Inc.",
		poReference: supplyPurchaseOrderSeedTemplates[0]?.poNo ?? `GAM-PO-${currentFiscalYear}-0001`,
		invoiceDate: plusDays(-6),
		dueDate: plusDays(10),
		status: "Pending",
		fiscalYear: String(currentFiscalYear),
		discrepancyNotes: null,
		createdAt: plusDays(-6),
		updatedAt: plusDays(-4),
		lineItems: (supplyPurchaseOrderSeedTemplates[0]?.lineItems ?? []).map(line => ({
			description: line.itemDescription,
			quantity: line.quantity,
			unitPrice: line.unitPrice,
			lineTotal: line.lineTotal,
			accountCode: "50203010",
			taxTypeCode:
				line.itemDescription === "Bond Paper, A4, 80gsm"
					? "EWT-GOODS-1"
					: line.itemDescription === "Ballpen, BIC Cristal, Blue"
						? "EWT-SERVICES-2"
						: undefined,
			remarks: "Awaiting PO match confirmation.",
		})),
	},
	{
		invoiceNo: `APINV-${currentFiscalYear}-0002`,
		supplierName: supplierSeedRows[3]?.name ?? "National Office Traders",
		poReference: supplyPurchaseOrderSeedTemplates[2]?.poNo ?? `GAM-PO-${currentFiscalYear}-0003`,
		invoiceDate: plusDays(-14),
		dueDate: plusDays(-2),
		status: "Matched",
		fiscalYear: String(currentFiscalYear),
		discrepancyNotes: null,
		createdAt: plusDays(-14),
		updatedAt: plusDays(-10),
		lineItems: (supplyPurchaseOrderSeedTemplates[2]?.lineItems ?? []).map(line => ({
			description: line.itemDescription,
			quantity: line.quantity,
			unitPrice: line.unitPrice,
			lineTotal: line.lineTotal,
			accountCode: "50203010",
			taxTypeCode: "EWT-GOODS-1",
			remarks: "Matched against completed supply PO.",
		})),
	},
	{
		invoiceNo: `APINV-${currentFiscalYear}-0003`,
		supplierName: supplierSeedRows[2]?.name ?? "TechPro Solutions, Inc.",
		poReference: supplyPurchaseOrderSeedTemplates[1]?.poNo ?? `GAM-PO-${currentFiscalYear}-0002`,
		invoiceDate: plusDays(-9),
		dueDate: plusDays(1),
		status: "Paid",
		fiscalYear: String(currentFiscalYear),
		discrepancyNotes: null,
		createdAt: plusDays(-9),
		updatedAt: plusDays(-1),
		lineItems: (supplyPurchaseOrderSeedTemplates[1]?.lineItems ?? []).map(line => ({
			description: line.itemDescription,
			quantity: line.quantity,
			unitPrice: line.unitPrice,
			lineTotal: line.lineTotal,
			accountCode: "10605030",
			taxTypeCode:
				line.itemDescription === "Laptop Computer, HP ProBook 450 G9" ? "EWT-GOODS-1" : undefined,
			remarks: "Cleared for electronic payment release.",
		})),
	},
] as const

const accountsPayablePaymentSeedTemplates = [
	{
		invoiceNo: `APINV-${currentFiscalYear}-0003`,
		paymentDate: plusDays(-1),
		paymentMethod: "Electronic",
		bankReference: `LBP-AP-${currentFiscalYear}-0001`,
		recordedById: userRows[4]?.id ?? primaryUserId,
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
	},
] as const

const accountsReceivableInvoiceSeedTemplates = [
	{
		invoiceNo: `ARINV-${currentFiscalYear}-0001`,
		memberCustomerName: "Northern Luzon Members Cooperative",
		creditLimit: "60000.00",
		invoiceDate: plusDays(-8),
		dueDate: plusDays(7),
		paymentTerms: "Net 15",
		status: "Sent",
		amountPaid: "0.00",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-8),
		updatedAt: plusDays(-6),
		lineItems: [
			{
				description: "Crop insurance premium billing — wet season coverage",
				quantity: "1.00",
				unitPrice: "45000.00",
				lineTotal: "45000.00",
				accountCode: "40201010",
				taxTypeCode: "VAT-OUTPUT-12",
			},
			{
				description: "Policy issuance and enrollment support services",
				quantity: "1.00",
				unitPrice: "23500.00",
				lineTotal: "23500.00",
				accountCode: "40202190",
				taxTypeCode: "VAT-OUTPUT-12",
			},
		],
	},
	{
		invoiceNo: `ARINV-${currentFiscalYear}-0002`,
		memberCustomerName: "Nueva Ecija Provincial Agricultural Federation",
		creditLimit: "75000.00",
		invoiceDate: plusDays(-15),
		dueDate: plusDays(5),
		paymentTerms: "Net 20",
		status: "Partially Paid",
		amountPaid: "25000.00",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-15),
		updatedAt: plusDays(-2),
		lineItems: [
			{
				description: "Premium assessment for irrigated rice coverage",
				quantity: "1.00",
				unitPrice: "40000.00",
				lineTotal: "40000.00",
				accountCode: "40201040",
				taxTypeCode: "VAT-OUTPUT-12",
			},
			{
				description: "Enrollment processing and beneficiary validation",
				quantity: "1.00",
				unitPrice: "20000.00",
				lineTotal: "20000.00",
				accountCode: "40202190",
				taxTypeCode: undefined,
			},
		],
	},
	{
		invoiceNo: `ARINV-${currentFiscalYear}-0003`,
		memberCustomerName: "Union of Municipal Water Districts",
		creditLimit: "100000.00",
		invoiceDate: plusDays(-35),
		dueDate: plusDays(-5),
		paymentTerms: "Net 30",
		status: "Overdue",
		amountPaid: "0.00",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-35),
		updatedAt: plusDays(-3),
		lineItems: [
			{
				description: "Annual receivables billing for agency-led member protection program",
				quantity: "1.00",
				unitPrice: "92000.00",
				lineTotal: "92000.00",
				accountCode: "40202190",
				taxTypeCode: "PERCENT-TAX-3",
			},
		],
	},
] as const

const accountsReceivablePaymentSeedTemplates = [
	{
		invoiceNo: `ARINV-${currentFiscalYear}-0002`,
		paymentDate: plusDays(-2),
		amountPaid: "25000.00",
		paymentMethod: "Bank Transfer",
		receiptNo: `OR-${currentFiscalYear}-0001`,
		recordedById: userRows[4]?.id ?? primaryUserId,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
	},
] as const

const billingRecordSeedTemplates = [
	{
		billNo: `BILL-${currentFiscalYear}-0001`,
		payeeName: "Northern Luzon Members Cooperative",
		fundCode: "GF",
		dueDate: plusDays(10),
		paymentReferenceNo: `PRN-GF-${currentFiscalYear}-0001`,
		status: "Sent",
		amountCollected: "0.00",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-8),
		updatedAt: plusDays(-6),
		lineItems: [
			{
				description: "April cycle member billing for wet-season protection coverage",
				amount: "32000.00",
			},
			{
				description: "Policy issuance and account servicing fees",
				amount: "8000.00",
			},
		],
	},
	{
		billNo: `BILL-${currentFiscalYear}-0002`,
		payeeName: "Nueva Ecija Provincial Agricultural Federation",
		fundCode: "TRUST",
		dueDate: plusDays(4),
		paymentReferenceNo: `PRN-TRUST-${currentFiscalYear}-0001`,
		status: "Partially Paid",
		amountCollected: "18000.00",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-15),
		updatedAt: plusDays(-2),
		lineItems: [
			{
				description: "Special billing for irrigated rice insurance premiums",
				amount: "30000.00",
			},
			{
				description: "Beneficiary enrollment and validation services",
				amount: "18000.00",
			},
		],
	},
	{
		billNo: `BILL-${currentFiscalYear}-0003`,
		payeeName: "Union of Municipal Water Districts",
		fundCode: "SEF",
		dueDate: plusDays(-6),
		paymentReferenceNo: `PRN-SEF-${currentFiscalYear}-0001`,
		status: "Overdue",
		amountCollected: "15000.00",
		fiscalYear: String(currentFiscalYear),
		createdAt: plusDays(-32),
		updatedAt: plusDays(-1),
		lineItems: [
			{
				description: "Quarterly billing for inter-agency protection program subscriptions",
				amount: "42000.00",
			},
			{
				description: "Collections escalation and account handling fees",
				amount: "23000.00",
			},
		],
	},
] as const

const billingCollectionSeedTemplates = [
	{
		billNo: `BILL-${currentFiscalYear}-0002`,
		collectionDate: plusDays(-2),
		amountCollected: "18000.00",
		paymentMethod: "Bank Transfer",
		receiptNo: `BC-OR-${currentFiscalYear}-0001`,
		recordedById: userRows[4]?.id ?? primaryUserId,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
	},
	{
		billNo: `BILL-${currentFiscalYear}-0003`,
		collectionDate: plusDays(-12),
		amountCollected: "15000.00",
		paymentMethod: "Cash",
		receiptNo: `BC-OR-${currentFiscalYear}-0002`,
		recordedById: userRows[4]?.id ?? primaryUserId,
		createdAt: plusDays(-12),
		updatedAt: plusDays(-12),
	},
] as const

function buildReconciliationSeedNotes(params: {
	note?: string | null
	sourceEntryMode: "csv" | "manual"
	sourceFileName?: string | null
	description?: string | null
	transactionDate?: Date | null
	confidence?: "High" | "Medium" | "Low" | null
	confidenceScore?: number | null
	internalSource?: "GL" | "Treasury" | "Manual" | null
	internalDate?: Date | null
	matchReason?: string | null
}) {
	const payload: Record<string, unknown> = {
		sourceEntryMode: params.sourceEntryMode,
	}

	if (params.note) payload.note = params.note
	if (params.sourceFileName) payload.sourceFileName = params.sourceFileName
	if (params.description) payload.description = params.description
	if (params.transactionDate)
		payload.transactionDate = params.transactionDate.toISOString().slice(0, 10)
	if (params.confidence) payload.confidence = params.confidence
	if (typeof params.confidenceScore === "number") payload.confidenceScore = params.confidenceScore
	if (params.internalSource) payload.internalSource = params.internalSource
	if (params.internalDate) payload.internalDate = params.internalDate.toISOString().slice(0, 10)
	if (params.matchReason) payload.matchReason = params.matchReason

	return JSON.stringify(payload)
}

const treasuryBankAccountSeedTemplates = [
	{
		accountName: "Treasury Operating Account",
		bankName: "Land Bank of the Philippines",
		accountNo: `LBP-${currentFiscalYear}-0001`,
		currencyCode: "PHP",
		currentBalance: "1586500.00",
		lastStatementDate: plusDays(-1),
		status: "Active",
		createdAt: plusDays(-30),
		updatedAt: plusDays(-1),
	},
	{
		accountName: "Trust Fund Settlement Account",
		bankName: "Development Bank of the Philippines",
		accountNo: `DBP-${currentFiscalYear}-0001`,
		currencyCode: "PHP",
		currentBalance: "545000.00",
		lastStatementDate: plusDays(-2),
		status: "Active",
		createdAt: plusDays(-25),
		updatedAt: plusDays(-2),
	},
] as const

const treasuryBankTransactionSeedTemplates = [
	{
		bankAccountNo: `LBP-${currentFiscalYear}-0001`,
		transactionDate: plusDays(-18),
		description: "Business permit collections sweep",
		debitAmount: "0.00",
		creditAmount: "780000.00",
		referenceNo: "RC-2026-0001",
		glAccountCode: "40201010",
		isReconciled: true,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-18),
	},
	{
		bankAccountNo: `LBP-${currentFiscalYear}-0001`,
		transactionDate: plusDays(-12),
		description: "Office supplies disbursement through current account",
		debitAmount: "48500.00",
		creditAmount: "0.00",
		referenceNo: `JE-${currentFiscalYear}-0001`,
		glAccountCode: "10101010",
		isReconciled: true,
		createdAt: plusDays(-12),
		updatedAt: plusDays(-12),
	},
	{
		bankAccountNo: `LBP-${currentFiscalYear}-0001`,
		transactionDate: plusDays(-9),
		description: "Midyear operations fuel settlement",
		debitAmount: "145000.00",
		creditAmount: "0.00",
		referenceNo: "ER-2026-0001",
		glAccountCode: "50211990",
		isReconciled: false,
		createdAt: plusDays(-9),
		updatedAt: plusDays(-9),
	},
	{
		bankAccountNo: `DBP-${currentFiscalYear}-0001`,
		transactionDate: plusDays(-11),
		description: "Trust fund release for network upgrade",
		debitAmount: "0.00",
		creditAmount: "185000.00",
		referenceNo: "FR-2026-0001",
		glAccountCode: "10605040",
		isReconciled: false,
		createdAt: plusDays(-11),
		updatedAt: plusDays(-11),
	},
	{
		bankAccountNo: `DBP-${currentFiscalYear}-0001`,
		transactionDate: plusDays(-2),
		description: "Imported deposit batch from statement upload",
		debitAmount: "0.00",
		creditAmount: "120000.00",
		referenceNo: null,
		glAccountCode: null,
		isReconciled: false,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
	},
] as const

const reconciliationSessionSeedTemplates = [
	{
		period: formatMonthPeriod(plusDays(-35)),
		dataSource: "Bank Statement",
		importDate: plusDays(-22),
		status: "Completed",
		completedById: userRows[2]?.id ?? primaryUserId,
		createdAt: plusDays(-22),
		updatedAt: plusDays(-20),
		items: [
			{
				externalRef: "RC-2026-0001",
				internalRef: "RC-2026-0001",
				amount: "780000.00",
				matchStatus: "Matched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "csv",
					sourceFileName: "march-bank-statement.csv",
					description: "Business permit collections sweep",
					transactionDate: plusDays(-18),
					confidence: "High",
					confidenceScore: 98,
					internalSource: "Treasury",
					internalDate: plusDays(-18),
					matchReason: "Exact amount, exact date, exact reference",
				}),
				createdAt: plusDays(-22),
				updatedAt: plusDays(-22),
			},
			{
				externalRef: `JE-${currentFiscalYear}-0001`,
				internalRef: `JE-${currentFiscalYear}-0001`,
				amount: "48500.00",
				matchStatus: "Matched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "csv",
					sourceFileName: "march-gl-extract.csv",
					description: "Office supplies disbursement through current account",
					transactionDate: plusDays(-12),
					confidence: "High",
					confidenceScore: 96,
					internalSource: "GL",
					internalDate: plusDays(-12),
					matchReason: "Exact amount, exact date, exact reference",
				}),
				createdAt: plusDays(-21),
				updatedAt: plusDays(-21),
			},
			{
				externalRef: "ADJ-MAR-2026-0001",
				internalRef: null,
				amount: "12000.00",
				matchStatus: "Flagged",
				resolutionNotes: buildReconciliationSeedNotes({
					note: "Create GL adjustment note for prior-month bank service charges not yet booked.",
					sourceEntryMode: "manual",
					description: "Outstanding service charge memo pending bank advice",
					transactionDate: plusDays(-17),
					confidence: "Low",
					confidenceScore: 40,
					internalSource: "Manual",
					matchReason: "Flagged for follow-up or GL adjustment",
				}),
				createdAt: plusDays(-20),
				updatedAt: plusDays(-20),
			},
		],
	},
	{
		period: formatMonthPeriod(plusDays(-2)),
		dataSource: "Treasury Data",
		importDate: plusDays(-1),
		status: "InProgress",
		completedById: null,
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
		items: [
			{
				externalRef: "RC-2026-0001",
				internalRef: "RC-2026-0001",
				amount: "780000.00",
				matchStatus: "Matched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "csv",
					sourceFileName: "april-treasury-export.csv",
					description: "Business permit collections sweep",
					transactionDate: plusDays(-18),
					confidence: "High",
					confidenceScore: 98,
					internalSource: "Treasury",
					internalDate: plusDays(-18),
					matchReason: "Exact amount, exact date, exact reference",
				}),
				createdAt: plusDays(-1),
				updatedAt: plusDays(-1),
			},
			{
				externalRef: `JE-${currentFiscalYear}-0001`,
				internalRef: `JE-${currentFiscalYear}-0001`,
				amount: "48500.00",
				matchStatus: "Matched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "csv",
					sourceFileName: "april-treasury-export.csv",
					description: "Office supplies disbursement through current account",
					transactionDate: plusDays(-12),
					confidence: "High",
					confidenceScore: 95,
					internalSource: "GL",
					internalDate: plusDays(-12),
					matchReason: "Exact amount, exact date, exact reference",
				}),
				createdAt: plusDays(-1),
				updatedAt: plusDays(-1),
			},
			{
				externalRef: "FR-2026-0001",
				internalRef: "FR-2026-0001",
				amount: "185000.00",
				matchStatus: "Matched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "csv",
					sourceFileName: "april-treasury-export.csv",
					description: "Trust fund release for network upgrade",
					transactionDate: plusDays(-11),
					confidence: "High",
					confidenceScore: 94,
					internalSource: "Treasury",
					internalDate: plusDays(-11),
					matchReason: "Exact amount, exact date, exact reference",
				}),
				createdAt: plusDays(-1),
				updatedAt: plusDays(-1),
			},
			{
				externalRef: "DEP-2026-4040",
				internalRef: null,
				amount: "10000.00",
				matchStatus: "Unmatched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "manual",
					description: "Deposit-in-transit still not found in treasury ledger",
					transactionDate: plusDays(-7),
				}),
				createdAt: plusDays(-1),
				updatedAt: plusDays(-1),
			},
			{
				externalRef: "CHK-2026-2201",
				internalRef: null,
				amount: "3500.00",
				matchStatus: "Unmatched",
				resolutionNotes: buildReconciliationSeedNotes({
					sourceEntryMode: "manual",
					description: "Check clearing line awaiting supporting treasury transaction",
					transactionDate: plusDays(-3),
				}),
				createdAt: plusDays(-1),
				updatedAt: plusDays(-1),
			},
		],
	},
] as const

const deliveryReceiptSeedTemplates = [
	{
		drNo: `GAM-DR-${currentFiscalYear}-0001`,
		poNo: `GAM-PO-${currentFiscalYear}-0002`,
		supplierName: supplierSeedRows[2]?.name ?? "TechPro Solutions, Inc.",
		deliveryDate: plusDays(-1),
		status: "Draft",
		createdById: userRows[1]?.id ?? primaryUserId,
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
		lineItems: [
			{
				itemDescription: "Laptop Computer, HP ProBook 450 G9",
				quantityReceived: "1.00",
				condition: "For validation",
				remarks: "Initial lot received pending full accessory count.",
			},
			{
				itemDescription: "Office Chair, Ergonomic Mesh, Black",
				quantityReceived: "1.00",
				condition: "For validation",
				remarks: "Initial lot received pending assembly check.",
			},
		],
	},
	{
		drNo: `GAM-DR-${currentFiscalYear}-0002`,
		poNo: `GAM-PO-${currentFiscalYear}-0002`,
		supplierName: supplierSeedRows[2]?.name ?? "TechPro Solutions, Inc.",
		deliveryDate: plusDays(-1),
		status: "Confirmed",
		createdById: userRows[1]?.id ?? primaryUserId,
		createdAt: plusDays(-1),
		updatedAt: plusDays(0),
		lineItems: [
			{
				itemDescription: "Laptop Computer, HP ProBook 450 G9",
				quantityReceived: "2.00",
				condition: "Good",
				remarks: "Remaining units delivered complete with chargers.",
			},
			{
				itemDescription: "Office Chair, Ergonomic Mesh, Black",
				quantityReceived: "2.00",
				condition: "Good",
				remarks: "Remaining units assembled and tagged.",
			},
		],
	},
	{
		drNo: `GAM-DR-${currentFiscalYear}-0003`,
		poNo: `GAM-PO-${currentFiscalYear}-0003`,
		supplierName: supplierSeedRows[3]?.name ?? "National Office Traders",
		deliveryDate: plusDays(-5),
		status: "Inspected",
		createdById: userRows[1]?.id ?? primaryUserId,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-3),
		lineItems: [
			{
				itemDescription: "Ballpen, BIC Cristal, Blue",
				quantityReceived: "500.00",
				condition: "Good",
				remarks: "Quantity checked and accepted by supply office.",
			},
		],
	},
]

const inspectionPurchaseOrderSeedTemplates = [
	{
		inspectionPoNo: `GAM-IPO-${currentFiscalYear}-0001`,
		poNo: `GAM-PO-${currentFiscalYear}-0002`,
		inspectorName:
			generatedInspectionUserRows[0]?.name ?? userRows[2]?.name ?? "Inspection Officer",
		inspectionDate: plusDays(0),
		findings: "First delivery lot logged; awaiting completion of full ICT equipment set.",
		status: "Pending Inspection",
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
	},
	{
		inspectionPoNo: `GAM-IPO-${currentFiscalYear}-0002`,
		poNo: `GAM-PO-${currentFiscalYear}-0002`,
		inspectorName:
			generatedInspectionUserRows[1]?.name ?? userRows[2]?.name ?? "Inspection Officer",
		inspectionDate: plusDays(0),
		findings: "Serial numbers, accessories, and packaging are currently under review.",
		status: "Under Review",
		createdAt: plusDays(-1),
		updatedAt: plusDays(0),
	},
	{
		inspectionPoNo: `GAM-IPO-${currentFiscalYear}-0003`,
		poNo: `GAM-PO-${currentFiscalYear}-0003`,
		inspectorName:
			generatedInspectionUserRows[2]?.name ?? userRows[2]?.name ?? "Inspection Officer",
		inspectionDate: plusDays(-4),
		findings:
			"Delivered writing materials matched the purchase order quantities and specifications.",
		status: "Accepted",
		createdAt: plusDays(-4),
		updatedAt: plusDays(-2),
	},
]

const requisitionAndIssueSlipRows = Array.from({ length: 5 }, (_, i) => ({
	risNo: `GAM-RIS-2026-${String(i + 1).padStart(4, "0")}`,
	requestRef: purchaseRequestRows[i]?.prNo ?? purchaseRequestRows[0]?.prNo ?? null,
	itemName:
		supplyCatalogItems[i]?.description ?? catalogItems[i]?.description ?? `Requested Item ${i + 1}`,
	stockOnHand: String(100 + i * 10),
	quantityIssued: String(5 + i),
	requisitioner: userRows[3]?.name ?? "Requisitioner",
	approver: userRows[1]?.name ?? "Approver",
	issueDate: plusDays(-(i + 1)),
	status: i % 2 === 0 ? "Approved" : "Submitted",
	officeId: officeRows[i]?.id ?? officeRows[0]?.id ?? null,
	processedById: userRows[1]?.id ?? primaryUserId,
	remarks: "RIS row",
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const stockCardRows = Array.from({ length: 5 }, (_, i) => ({
	stockCardNo: `GAM-SC-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode:
		supplyCatalogItems[i]?.stockNo ??
		catalogItems[i]?.stockNo ??
		`GAM-STK-${String(i + 1).padStart(4, "0")}`,
	itemName:
		supplyCatalogItems[i]?.description ?? catalogItems[i]?.description ?? `Inventory Item ${i + 1}`,
	warehouse: `Supply Warehouse ${String.fromCharCode(65 + i)}`,
	receiptQty: String(20 + i),
	issueQty: String(5 + i),
	balanceQty: String(15 + i),
	referenceDoc: requisitionAndIssueSlipRows[i]?.risNo ?? null,
	transactionDate: plusDays(-(i + 1)),
	status: "Approved",
	createdById: userRows[1]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const inventoryItemPresetByStockNo: Record<
	string,
	{ unitCost: number; quantity: number; minStock: number; warehouse: string; fundCluster: string }
> = {
	"GAM-STK-0001": {
		unitCost: 280,
		quantity: 150,
		minStock: 20,
		warehouse: "Supply Warehouse A",
		fundCluster: "101-1",
	},
	"GAM-STK-0002": {
		unitCost: 850,
		quantity: 30,
		minStock: 5,
		warehouse: "Supply Warehouse A",
		fundCluster: "101-2",
	},
	"GAM-STK-0003": {
		unitCost: 15,
		quantity: 500,
		minStock: 50,
		warehouse: "Supply Warehouse A",
		fundCluster: "101-3",
	},
	"GAM-STK-0004": {
		unitCost: 58000,
		quantity: 3,
		minStock: 1,
		warehouse: "IT Equipment Storage",
		fundCluster: "101-4",
	},
	"GAM-STK-0005": {
		unitCost: 8500,
		quantity: 3,
		minStock: 1,
		warehouse: "Property Storage Room",
		fundCluster: "101-5",
	},
}

const inventoryPageItems = catalogItems.slice(0, 15).map((item, i) => {
	const preset = inventoryItemPresetByStockNo[item.stockNo]
	const computedWarehouse =
		item.category === "Supplies"
			? `Supply Warehouse ${String.fromCharCode(65 + (i % 3))}`
			: item.category === "Semi-Expendable"
				? "IT Equipment Storage"
				: "Property Storage Room"
	const computedQuantity =
		item.category === "Supplies"
			? 60 + i * 12
			: item.category === "Semi-Expendable"
				? 4 + (i % 4)
				: 2 + (i % 3)
	const computedMinStock =
		item.category === "Supplies" ? Math.max(8, Math.floor(computedQuantity * 0.2)) : 1
	const computedUnitCost =
		item.category === "Supplies"
			? 95 + i * 12
			: item.category === "Semi-Expendable"
				? 7000 + i * 950
				: 12000 + i * 1300
	const quantity = preset?.quantity ?? computedQuantity
	const minStock = preset?.minStock ?? computedMinStock
	const stockStatus =
		quantity <= 0 ? "Out of Stock" : quantity <= minStock ? "Low Stock" : "In Stock"

	return {
		id: `ITEM-${String(i + 1).padStart(4, "0")}`,
		itemCode: item.stockNo,
		description: item.description,
		category: item.category === "Supplies" ? "Supplies/Materials" : item.category,
		uom: item.unit,
		fundCluster: preset?.fundCluster ?? `101-${(i % 9) + 1}`,
		officeWarehouse: preset?.warehouse ?? computedWarehouse,
		unitCost: preset?.unitCost ?? computedUnitCost,
		quantity,
		minStock,
		stockStatus,
		lifecycleStatus: "Active",
		createdAt: plusDays(-(20 + i))
			.toISOString()
			.slice(0, 10),
		updatedAt: plusDays(-1).toISOString().slice(0, 10),
	}
})

const batchMonitoringRows = [
	{
		id: "GAM-BATCH-0001",
		itemCode: "GAM-STK-0001",
		itemName: "Bond Paper, A4, 80gsm",
		batchNo: "GAM-BATCH-0001",
		mfgDate: plusDays(-35).toISOString().slice(0, 10),
		expiryDate: plusDays(330).toISOString().slice(0, 10),
		onHand: 50,
		warehouse: "Supply Warehouse A",
		status: "Healthy",
	},
	{
		id: "GAM-BATCH-0002",
		itemCode: "GAM-STK-0002",
		itemName: "Printer Ink Cartridge, HP 680 Black",
		batchNo: "GAM-BATCH-0002",
		mfgDate: plusDays(-35).toISOString().slice(0, 10),
		expiryDate: plusDays(90).toISOString().slice(0, 10),
		onHand: 10,
		warehouse: "Supply Warehouse A",
		status: "Healthy",
	},
	{
		id: "GAM-BATCH-0003",
		itemCode: "GAM-STK-0003",
		itemName: "Ballpen, BIC Cristal, Blue",
		batchNo: "GAM-BATCH-0003",
		mfgDate: plusDays(-35).toISOString().slice(0, 10),
		expiryDate: plusDays(700).toISOString().slice(0, 10),
		onHand: 200,
		warehouse: "Supply Warehouse A",
		status: "Healthy",
	},
	{
		id: "GAM-BATCH-0004",
		itemCode: "GAM-STK-0001",
		itemName: "Bond Paper, A4, 80gsm",
		batchNo: "GAM-BATCH-0004",
		mfgDate: plusDays(-34).toISOString().slice(0, 10),
		expiryDate: plusDays(330).toISOString().slice(0, 10),
		onHand: 100,
		warehouse: "Supply Warehouse A",
		status: "Healthy",
	},
	{
		id: "GAM-BATCH-0005",
		itemCode: "GAM-STK-0002",
		itemName: "Printer Ink Cartridge, HP 680 Black",
		batchNo: "GAM-BATCH-0005",
		mfgDate: plusDays(-34).toISOString().slice(0, 10),
		expiryDate: plusDays(25).toISOString().slice(0, 10),
		onHand: 20,
		warehouse: "Supply Warehouse A",
		status: "Near Expiry",
	},
	{
		id: "GAM-BATCH-0006",
		itemCode: "GAM-STK-0004",
		itemName: "Laptop Computer, HP ProBook 450 G9",
		batchNo: "GAM-BATCH-0006",
		mfgDate: plusDays(-942).toISOString().slice(0, 10),
		expiryDate: null,
		onHand: 3,
		warehouse: "IT Equipment Storage",
		status: "Healthy",
	},
	{
		id: "GAM-BATCH-0007",
		itemCode: "GAM-STK-0005",
		itemName: "Office Chair, Ergonomic Mesh, Black",
		batchNo: "GAM-BATCH-0007",
		mfgDate: plusDays(-1126).toISOString().slice(0, 10),
		expiryDate: null,
		onHand: 3,
		warehouse: "Property Storage Room",
		status: "Healthy",
	},
	{
		id: "GAM-BATCH-0008",
		itemCode: "GAM-STK-0003",
		itemName: "Ballpen, BIC Cristal, Blue",
		batchNo: "GAM-BATCH-0008",
		mfgDate: plusDays(-32).toISOString().slice(0, 10),
		expiryDate: plusDays(700).toISOString().slice(0, 10),
		onHand: 500,
		warehouse: "Supply Warehouse A",
		status: "Healthy",
	},
]

const inventoryPageItemByCode = new Map(
	inventoryPageItems.map(item => [item.itemCode, item] as const)
)

const propertyCardRows = ppeCatalogItems.slice(0, 7).map((item, i) => {
	const linkedInventoryItem = inventoryPageItemByCode.get(item.stockNo)
	const fundCluster = linkedInventoryItem?.fundCluster ?? `101-${(i % 9) + 1}`
	return {
		propertyCardNo: `GAM-PC-2026-${String(i + 1).padStart(4, "0")}`,
		entityName: "HSI",
		fundCluster,
		propertyPlantEquipment: "Property, Plant and Equipment",
		propertyNumber: item.stockNo,
		propertyNo: item.stockNo,
		description: item.description,
		custodian:
			generatedEnduserRows[i % Math.max(1, generatedEnduserRows.length)]?.name ??
			userRows[3]?.name ??
			"Custodian",
		location: linkedInventoryItem?.officeWarehouse ?? `Property Storage Room ${i + 1}`,
		actionType: i % 3 === 0 ? "Issue" : i % 3 === 1 ? "Transfer" : "Receipt",
		referenceDoc: `GAM-PAR-2026-${String(i + 1).padStart(4, "0")}`,
		actionDate: plusDays(-(i + 1)),
		status: "Submitted",
		createdById: userRows[1]?.id ?? primaryUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const iarSuppliers = [
	"ABC Office Supplies, Inc.",
	"Metro Office Depot Corporation",
	"TechPro Solutions, Inc.",
	"National Office Traders",
	"Prime Supplies Management Corp.",
]

const iarData = [
	{
		iarNo: "GAM-IAR-2026-0001",
		poNo: "GAM-PO-2026-0001",
		supplier: iarSuppliers[0]!,
		itemName: "Bond Paper, A4; Printer Ink HP 680; Ballpen BIC Blue",
		acceptedQty: "260",
		rejectedQty: "0",
	},
	{
		iarNo: "GAM-IAR-2026-0002",
		poNo: "GAM-PO-2026-0002",
		supplier: iarSuppliers[1]!,
		itemName: "Bond Paper, A4; Printer Ink HP 680",
		acceptedQty: "120",
		rejectedQty: "2",
	},
	{
		iarNo: "GAM-IAR-2026-0003",
		poNo: "GAM-PO-2026-0003",
		supplier: iarSuppliers[2]!,
		itemName: "Laptop HP ProBook 450 G9; Office Chair Ergonomic Mesh",
		acceptedQty: "6",
		rejectedQty: "0",
	},
	{
		iarNo: "GAM-IAR-2026-0004",
		poNo: "GAM-PO-2026-0004",
		supplier: iarSuppliers[3]!,
		itemName: "Ballpen, BIC Cristal, Blue",
		acceptedQty: "500",
		rejectedQty: "0",
	},
	{
		iarNo: "GAM-IAR-2026-0005",
		poNo: "GAM-PO-2026-0005",
		supplier: iarSuppliers[4]!,
		itemName: "Printer Ink HP 680; Bond Paper, A4",
		acceptedQty: "45",
		rejectedQty: "0",
	},
]

const iarRows = iarData.map((iar, i) => ({
	iarNo: iar.iarNo,
	poNo: iar.poNo,
	supplier: iar.supplier,
	deliveryDate: plusDays(-(i + 1)),
	itemName: iar.itemName,
	acceptedQty: iar.acceptedQty,
	rejectedQty: iar.rejectedQty,
	inspectionRemarks: "Inspected and accepted. Items conform to specifications.",
	status: "Approved",
	inspectedById: userRows[2]?.id ?? primaryUserId,
	approvedById: userRows[1]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const icsRows = Array.from({ length: 5 }, (_, i) => ({
	icsNo: `GAM-ICS-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode:
		semiExpendableCatalogItems[i]?.stockNo ?? catalogItems[i]?.stockNo ?? `GAM-ICS-ITM-${i + 1}`,
	itemName:
		semiExpendableCatalogItems[i]?.description ??
		catalogItems[i]?.description ??
		`Inventory Custodian Item ${i + 1}`,
	custodian: userRows[3]?.name ?? "Custodian",
	office: defaultOfficeName,
	quantity: String(i + 1),
	unitCost: String(1500 + i * 100),
	custodyDate: plusDays(-(i + 1)),
	classification: "Semi-Expendable",
	sourceAcquisition: "Procurement",
	registryRef: iarRows[i]?.iarNo ?? null,
	status: "Approved",
	createdById: userRows[1]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const parRows = Array.from({ length: 5 }, (_, i) => ({
	parNo: `GAM-PAR-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: ppeCatalogItems[i]?.stockNo ?? catalogItems[i]?.stockNo ?? `GAM-PPE-${i + 1}`,
	description:
		ppeCatalogItems[i]?.description ??
		catalogItems[i]?.description ??
		`Property Acknowledgement Item ${i + 1}`,
	accountableOfficer: userRows[3]?.name ?? "Officer",
	issuingOffice: defaultOfficeName,
	quantity: "1",
	availableQty: "1",
	issuedDate: plusDays(-(i + 1)),
	sourceDoc: icsRows[i]?.icsNo ?? null,
	status: "Approved",
	createdById: userRows[1]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rsmiRows = Array.from({ length: 5 }, (_, i) => ({
	rsmiNo: `GAM-RSMI-2026-${String(i + 1).padStart(4, "0")}`,
	entityName: "HSI Asset Management Division",
	serialNo: `RSMI-SN-${String(i + 1).padStart(4, "0")}`,
	reportDate: plusDays(-(i + 1)),
	period: `2026-0${i + 1}`,
	office: officeRows[0]?.name ?? defaultOfficeName,
	itemCategory: "Supplies/Materials",
	totalIssuedQty: String(40 + i * 5),
	totalIssuedValue: String(12000 + i * 2400),
	fundCluster: purchaseRequestRows[i % purchaseRequestRows.length]?.fundCluster ?? `101-${i + 1}`,
	supplyCustodianName: userRows[1]?.name ?? "Supply Officer",
	accountingStaffName: userRows[4]?.name ?? "Accounting Staff",
	status: "Approved",
	createdById: preparerUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const wmrRows = Array.from({ length: 5 }, (_, i) => ({
	wmrNo: `GAM-WMR-2026-${String(i + 1).padStart(4, "0")}`,
	sourceProcess: "Warehouse Cleanup",
	wasteType: i % 2 === 0 ? "Damaged Packaging" : "Defective Item",
	quantity: String(3 + i),
	assessedValue: String(300 + i * 50),
	disposition: "For disposal",
	referenceDoc: `GAM-WMR-REF-${i + 1}`,
	status: "Submitted",
	createdById: userRows[1]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rlsddpRows = Array.from({ length: 5 }, (_, i) => ({
	rlsddpNo: `GAM-RLSDDP-2026-${String(i + 1).padStart(4, "0")}`,
	incidentType: i % 2 === 0 ? "Loss" : "Damage",
	propertyNo: `GAM-PROP-${i + 1}`,
	propertyName: `Property ${i + 1}`,
	incidentDate: plusDays(-(i + 1)),
	location: `Site ${i + 1}`,
	accountableOfficer: userRows[3]?.name ?? "Officer",
	narrative: `narrative ${i + 1}`,
	flaggedProperty: i % 2 === 0,
	status: "Submitted",
	createdById: userRows[2]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rlsddspRows = Array.from({ length: 5 }, (_, i) => ({
	rlsddspNo: `GAM-RLSDDSP-2026-${String(i + 1).padStart(4, "0")}`,
	entityName: "HSI Asset",
	fundCluster: `FC-${i + 1}`,
	departmentOffice: defaultOfficeName,
	accountableOfficer: userRows[3]?.name ?? "Officer",
	designation: userRows[3]?.position ?? "Administrative Aide",
	policeNotified: i % 2 === 0 ? "Yes" : "No",
	policeStation: i % 2 === 0 ? `Police Station ${i + 1}` : null,
	policeNotifiedDate: plusDays(-(i + 2)),
	rlsddspDate: plusDays(-(i + 1)),
	icsNo: icsRows[i]?.icsNo ?? null,
	icsDate: plusDays(-(i + 1)),
	statusOfProperty: i % 2 === 0 ? "Lost" : "Damaged",
	propertyNo: `GAM-ICS-PROP-${i + 1}`,
	description: `RLSDDSP description ${i + 1}`,
	acquisitionCost: String(1200 + i * 250),
	circumstances: `RLSDDSP circumstances ${i + 1}`,
	accountableOfficerSignature: userRows[3]?.name ?? "Officer",
	accountableOfficerDate: plusDays(-i),
	governmentIssuedId: "PhilSys",
	idNo: `GAM-RLSDDSP-ID-${i + 1}`,
	idDateIssued: plusDays(-(365 + i)),
	immediateSupervisorSignature: userRows[1]?.name ?? "Supervisor",
	immediateSupervisorDate: plusDays(-i),
	swornDate: plusDays(-i),
	docNo: `DOC-${i + 1}`,
	pageNo: String(i + 1),
	bookNo: `BOOK-${i + 1}`,
	seriesOf: "2026",
	notaryPublic: `Notary ${i + 1}`,
	incidentType: i % 2 === 0 ? "Lost" : "Stolen",
	incidentDate: plusDays(-(i + 1)),
	custodian: userRows[3]?.name ?? "Custodian",
	itemCode: `GAM-RLSDDSP-ITM-${i + 1}`,
	itemName: `RLSDDSP Item ${i + 1}`,
	quantity: String(1 + i),
	narrative: `RLSDDSP narrative ${i + 1}`,
	status: "Submitted",
	createdById: userRows[2]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const ptrRows = Array.from({ length: 5 }, (_, i) => ({
	ptrNo: `GAM-PTR-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `GAM-PROP-${i + 1}`,
	fromOfficer: userRows[3]?.name ?? "From",
	toOfficer: userRows[4]?.name ?? "To",
	transferDate: plusDays(-(i + 1)),
	reason: `transfer reason ${i + 1}`,
	sourceDoc: parRows[i]?.parNo ?? null,
	status: "Approved",
	createdById: userRows[1]?.id ?? primaryUserId,
	approvedById: approverUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const iirupRows = Array.from({ length: 5 }, (_, i) => ({
	iirupNo: `GAM-IIRUP-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo: `GAM-PROP-${i + 1}`,
	description: `Unserviceable ${i + 1}`,
	condition: "Unserviceable",
	recommendedDisposition: "Auction",
	inspectionDate: plusDays(-(i + 1)),
	committeeLead: userRows[2]?.name ?? "Committee",
	status: "Submitted",
	createdById: userRows[2]?.id ?? primaryUserId,
	approvedById: approverUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const ppelcRows = Array.from({ length: 5 }, (_, i) => {
	const ppeItem =
		ppeCatalogItems[i % Math.max(1, ppeCatalogItems.length)] ?? catalogItems[i] ?? null
	const linkedInventory = ppeItem ? inventoryPageItemByCode.get(ppeItem.stockNo) : undefined
	const unitCost = linkedInventory?.unitCost ?? 12000 + i * 1100
	const qty = Math.max(1, Math.min(3, linkedInventory?.quantity ?? 1))
	const beginningBalance = unitCost * qty
	const additions = Math.round(beginningBalance * 0.05)
	const deductions = Math.round(beginningBalance * 0.01)
	const endingBalance = beginningBalance + additions - deductions
	return {
		ppelcNo: `GAM-PPELC-2026-${String(i + 1).padStart(4, "0")}`,
		entityName: "HSI Asset Management Division",
		fundCluster: linkedInventory?.fundCluster ?? `101-${i + 1}`,
		propertyPlantEquipment: "Property, Plant and Equipment",
		description: ppeItem?.description ?? `PPE Asset ${i + 1}`,
		objectAccountCode: ppeItem?.stockNo ?? `GAM-STK-${String(i + 1).padStart(4, "0")}`,
		estimatedUsefulLife: "5 years",
		rateOfDepreciation: "20%",
		period: `2026-0${i + 1}`,
		assetClass: "Machinery and Equipment",
		beginningBalance: String(beginningBalance),
		additions: String(additions),
		deductions: String(deductions),
		endingBalance: String(endingBalance),
		status: "Approved",
		preparedById: preparerUserId,
		certifiedById: approverUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const rpcppeRows = Array.from({ length: 5 }, (_, i) => {
	const ppeItem =
		ppeCatalogItems[i % Math.max(1, ppeCatalogItems.length)] ?? catalogItems[i] ?? null
	const linkedInventory = ppeItem ? inventoryPageItemByCode.get(ppeItem.stockNo) : undefined
	const accountableOfficer =
		generatedEnduserRows[i % Math.max(1, generatedEnduserRows.length)]?.name ??
		userRows[3]?.name ??
		"Accountable Officer"
	const designatedSupply =
		generatedSupplyUserRows[i % Math.max(1, generatedSupplyUserRows.length)]?.name ??
		userRows[1]?.name ??
		"Supply Officer"
	const cardQty = Math.max(1, Math.min(3, linkedInventory?.quantity ?? 1))
	const physicalQty = Math.max(0, cardQty - (i % 2))
	return {
		rpcppeNo: `GAM-RPCPPE-2026-${String(i + 1).padStart(4, "0")}`,
		typeOfPropertyPlantEquipment: "Property, Plant and Equipment",
		fundCluster: linkedInventory?.fundCluster ?? `101-${i + 1}`,
		nameOfAccountableOfficer: accountableOfficer,
		officialDesignation: "End User",
		entityName: "HSI Asset Management Division",
		dateOfAssumption: plusDays(-(400 + i * 40)),
		inventoryCommitteeSignature: designatedSupply,
		headOfAgencySignature: userRows[0]?.name ?? "Head of Agency",
		coaRepresentativeSignature: userRows[4]?.name ?? "COA Representative",
		year: "2026",
		propertyNo: ppeItem?.stockNo ?? `GAM-PPE-${i + 1}`,
		assetName: ppeItem?.description ?? `Asset ${i + 1}`,
		propertyType: "PPE",
		custodian: accountableOfficer,
		recordQty: String(cardQty),
		physicalQty: String(physicalQty),
		condition: i % 2 === 0 ? "Good" : "Needs verification",
		status: "Submitted",
		createdById: userRows[2]?.id ?? primaryUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const spcRows = Array.from({ length: 5 }, (_, i) => ({
	spcNo: `GAM-SPC-2026-${String(i + 1).padStart(4, "0")}`,
	itemCode:
		semiExpendableCatalogItems[i]?.stockNo ??
		catalogItems[i]?.stockNo ??
		`GAM-STK-${String(i + 1).padStart(4, "0")}`,
	itemName:
		semiExpendableCatalogItems[i]?.description ??
		catalogItems[i]?.description ??
		`SPC Item ${i + 1}`,
	warehouse: `WH-${i + 1}`,
	stockNo:
		semiExpendableCatalogItems[i]?.stockNo ??
		catalogItems[i]?.stockNo ??
		`GAM-STK-${String(i + 1).padStart(4, "0")}`,
	unit: semiExpendableCatalogItems[i]?.unit ?? "unit",
	unitCost: String(100 + i * 10),
	onHandQty: String(50 + i),
	status: "Approved",
	createdById: userRows[1]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const splcRows = Array.from({ length: 5 }, (_, i) => ({
	splcNo: `GAM-SPLC-2026-${String(i + 1).padStart(4, "0")}`,
	propertyNo:
		semiExpendableCatalogItems[i]?.stockNo ??
		catalogItems[i]?.stockNo ??
		`GAM-STK-${String(i + 1).padStart(4, "0")}`,
	description:
		semiExpendableCatalogItems[i]?.description ??
		catalogItems[i]?.description ??
		`SPLC Property ${i + 1}`,
	location: `Building ${i + 1}`,
	custodian: userRows[3]?.name ?? "Custodian",
	acquisitionCost: String(15000 + i * 1000),
	accumulatedDepreciation: String(2000 + i * 200),
	bookValue: String(13000 + i * 800),
	status: "Approved",
	createdById: preparerUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const regSpiRows = Array.from({ length: 5 }, (_, i) => {
	const semiItem =
		semiExpendableCatalogItems[i % Math.max(1, semiExpendableCatalogItems.length)] ??
		catalogItems[i] ??
		null
	const linkedInventory = semiItem ? inventoryPageItemByCode.get(semiItem.stockNo) : undefined
	const quantity = 30 + i
	const unitCost = linkedInventory?.unitCost ?? 120 + i * 10
	return {
		regSpiNo: `GAM-REGSPI-2026-${String(i + 1).padStart(4, "0")}`,
		entityName: "HSI Asset Management Division",
		semiExpendableProperty: "Semi-Expendable Property",
		fundCluster: linkedInventory?.fundCluster ?? `101-${i + 1}`,
		sheetNumber: `SHEET-${String(i + 1).padStart(3, "0")}`,
		itemCode: semiItem?.stockNo ?? `GAM-REGSPI-ITM-${i + 1}`,
		itemName: semiItem?.description ?? `Semi-Expendable Item ${i + 1}`,
		stockNo: semiItem?.stockNo ?? `RS-${i + 1}`,
		unit: semiItem?.unit ?? "pcs",
		quantity: String(quantity),
		unitCost: String(unitCost),
		totalCost: String(quantity * unitCost),
		status: "Approved",
		createdById: userRows[1]?.id ?? primaryUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

type IssuedItemActionStatus =
	| "Return Requested"
	| "Disposal Requested"
	| "Loss Reported"
	| "Damage Reported"

type MariaIssuedScenario = {
	expiryMode: "Expired" | "Near Expiry" | "Healthy" | "No Expiry"
	status: "Issued" | "Returned"
	actionStatus?: IssuedItemActionStatus
	itemPool: "supplies" | "nonsupplies"
}

type SeedWorkflowOwnerRole = "enduser" | "supply" | "inspection" | "closed"
type SeedWorkflowStage =
	| "issued"
	| "assigned"
	| "return_requested"
	| "disposal_requested"
	| "loss_reported"
	| "damage_reported"
	| "in_transit"
	| "returned_received"
	| "for_inspection"
	| "inspection_counted"
	| "inspection_disposal_required"
	| "closed_active"
	| "closed_disposed"
	| "closed_returned"
type SeedReportCode =
	| "RPCI"
	| "WMR"
	| "RRSP"
	| "ITR"
	| "RLSDDSP"
	| "PTR"
	| "RLSDDP"
	| "RPCSP"
	| "RPCPPE"
	| "IIRUSP"
	| "IIRUP"

type SeedWorkflow = {
	stage: SeedWorkflowStage
	ownerRole: SeedWorkflowOwnerRole
	assignment?: {
		type: "assign-employee" | "assign-capital-asset"
		assignedToName: string
		assignedByName: string
		assignedAt: string
		sourceDocNo?: string
	} | null
	reportRefs: Partial<Record<SeedReportCode, string>>
	inspectionDecision?: "Still Active" | "For Disposal"
	closedAt?: string
}

function buildIssuedSeedWorkflow(input: {
	index: number
	category: string
	status: "Issued" | "Returned"
	actionStatus?: IssuedItemActionStatus
	issuedAt: string
	requestedByName: string
	issuedBy: string
	stockNo: string
	risNo: string
}): SeedWorkflow {
	const seq = String(input.index + 1).padStart(4, "0")
	const reportNo = (code: SeedReportCode) => `GAM-${code}-2026-${seq}`
	const categoryKey = input.category.toLowerCase()
	const isSupplies = categoryKey.includes("supply")
	const isSemi = categoryKey.includes("semi")
	const isPpe = categoryKey.includes("ppe")
	const closedAt = plusDays(-((input.index % 5) + 1)).toISOString()

	if (isSupplies) {
		if (input.status === "Returned") {
			return {
				stage: "closed_returned",
				ownerRole: "closed",
				assignment: null,
				reportRefs: { RPCI: reportNo("RPCI") },
				closedAt,
			}
		}
		if (input.actionStatus === "Disposal Requested") {
			if (input.index % 2 === 0) {
				return {
					stage: "closed_disposed",
					ownerRole: "closed",
					assignment: null,
					reportRefs: { WMR: reportNo("WMR") },
					closedAt,
				}
			}
			return {
				stage: "disposal_requested",
				ownerRole: "supply",
				assignment: null,
				reportRefs: {},
			}
		}
		if (input.actionStatus === "Return Requested") {
			return {
				stage: input.index % 3 === 0 ? "in_transit" : "return_requested",
				ownerRole: "supply",
				assignment: null,
				reportRefs: {},
			}
		}
		if (input.actionStatus === "Loss Reported") {
			if (input.index % 2 === 0) {
				return {
					stage: "closed_active",
					ownerRole: "closed",
					assignment: null,
					reportRefs: { RPCI: reportNo("RPCI") },
					closedAt,
				}
			}
			return {
				stage: "loss_reported",
				ownerRole: "supply",
				assignment: null,
				reportRefs: {},
			}
		}
		if (input.actionStatus === "Damage Reported") {
			if (input.index % 2 === 0) {
				return {
					stage: "closed_disposed",
					ownerRole: "closed",
					assignment: null,
					reportRefs: { WMR: reportNo("WMR"), RPCI: reportNo("RPCI") },
					closedAt,
				}
			}
			return {
				stage: "damage_reported",
				ownerRole: "supply",
				assignment: null,
				reportRefs: {},
			}
		}
		return {
			stage: "issued",
			ownerRole: "enduser",
			assignment: null,
			reportRefs: {},
		}
	}

	if (isSemi || isPpe) {
		const assignType = isSemi ? "assign-employee" : "assign-capital-asset"
		const sourceDocNo = isSemi
			? `GAM-ICS-2026-${String((input.index % 5) + 1).padStart(4, "0")}`
			: `GAM-PAR-2026-${String((input.index % 5) + 1).padStart(4, "0")}`
		const assignment = {
			type: assignType,
			assignedToName: input.requestedByName,
			assignedByName: input.issuedBy,
			assignedAt: input.issuedAt,
			sourceDocNo,
		} as const
		const cycle = input.index % 6
		if (isSemi) {
			if (cycle === 0) {
				return { stage: "assigned", ownerRole: "enduser", assignment, reportRefs: {} }
			}
			if (cycle === 1) {
				return {
					stage: "for_inspection",
					ownerRole: "inspection",
					assignment,
					reportRefs: { RRSP: reportNo("RRSP") },
				}
			}
			if (cycle === 2) {
				return {
					stage: "inspection_counted",
					ownerRole: "inspection",
					assignment,
					reportRefs: { ITR: reportNo("ITR"), RPCSP: reportNo("RPCSP") },
					inspectionDecision: "Still Active",
				}
			}
			if (cycle === 3) {
				return {
					stage: "inspection_disposal_required",
					ownerRole: "inspection",
					assignment,
					reportRefs: { RLSDDSP: reportNo("RLSDDSP"), RPCSP: reportNo("RPCSP") },
					inspectionDecision: "For Disposal",
				}
			}
			if (cycle === 4) {
				return {
					stage: "closed_disposed",
					ownerRole: "closed",
					assignment,
					reportRefs: {
						RLSDDSP: reportNo("RLSDDSP"),
						RPCSP: reportNo("RPCSP"),
						IIRUSP: reportNo("IIRUSP"),
					},
					inspectionDecision: "For Disposal",
					closedAt,
				}
			}
			return {
				stage: "closed_active",
				ownerRole: "closed",
				assignment,
				reportRefs: { RRSP: reportNo("RRSP"), RPCSP: reportNo("RPCSP") },
				inspectionDecision: "Still Active",
				closedAt,
			}
		}

		if (cycle === 0) {
			return { stage: "assigned", ownerRole: "enduser", assignment, reportRefs: {} }
		}
		if (cycle === 1) {
			return {
				stage: "for_inspection",
				ownerRole: "inspection",
				assignment,
				reportRefs: { PTR: reportNo("PTR") },
			}
		}
		if (cycle === 2) {
			return {
				stage: "inspection_counted",
				ownerRole: "inspection",
				assignment,
				reportRefs: { PTR: reportNo("PTR"), RPCPPE: reportNo("RPCPPE") },
				inspectionDecision: "Still Active",
			}
		}
		if (cycle === 3) {
			return {
				stage: "inspection_disposal_required",
				ownerRole: "inspection",
				assignment,
				reportRefs: { RLSDDP: reportNo("RLSDDP"), RPCPPE: reportNo("RPCPPE") },
				inspectionDecision: "For Disposal",
			}
		}
		if (cycle === 4) {
			return {
				stage: "closed_disposed",
				ownerRole: "closed",
				assignment,
				reportRefs: {
					RLSDDP: reportNo("RLSDDP"),
					RPCPPE: reportNo("RPCPPE"),
					IIRUP: reportNo("IIRUP"),
				},
				inspectionDecision: "For Disposal",
				closedAt,
			}
		}
		return {
			stage: "closed_active",
			ownerRole: "closed",
			assignment,
			reportRefs: { PTR: reportNo("PTR"), RPCPPE: reportNo("RPCPPE") },
			inspectionDecision: "Still Active",
			closedAt,
		}
	}

	return {
		stage: "issued",
		ownerRole: "supply",
		assignment: null,
		reportRefs: {},
	}
}

const mariaEnduser =
	enduserUsers.find(user => user.email === "maria.lopez@hsi.gov.ph") ??
	enduserUsers[0] ??
	userRows[3]

const supplyInventoryItems = inventoryPageItems.filter(item =>
	item.category.toLowerCase().includes("supplies")
)
const nonSupplyInventoryItems = inventoryPageItems.filter(
	item => !item.category.toLowerCase().includes("supplies")
)

// Maria receives deterministic scenario rows so My Issued Items always shows all action states.
const mariaIssuedScenarios: MariaIssuedScenario[] = [
	{ expiryMode: "Expired", status: "Issued", itemPool: "supplies" },
	{ expiryMode: "Near Expiry", status: "Issued", itemPool: "supplies" },
	{ expiryMode: "Healthy", status: "Issued", itemPool: "supplies" },
	{ expiryMode: "No Expiry", status: "Issued", itemPool: "nonsupplies" },
	{
		expiryMode: "Expired",
		status: "Issued",
		actionStatus: "Disposal Requested",
		itemPool: "supplies",
	},
	{
		expiryMode: "Healthy",
		status: "Issued",
		actionStatus: "Return Requested",
		itemPool: "supplies",
	},
	{
		expiryMode: "Healthy",
		status: "Issued",
		actionStatus: "Loss Reported",
		itemPool: "supplies",
	},
	{
		expiryMode: "Healthy",
		status: "Issued",
		actionStatus: "Damage Reported",
		itemPool: "supplies",
	},
	{
		expiryMode: "Expired",
		status: "Issued",
		actionStatus: "Disposal Requested",
		itemPool: "supplies",
	},
	{
		expiryMode: "Healthy",
		status: "Issued",
		actionStatus: "Damage Reported",
		itemPool: "supplies",
	},
	{ expiryMode: "Expired", status: "Returned", itemPool: "supplies" },
	{ expiryMode: "Near Expiry", status: "Issued", itemPool: "supplies" },
]

const baseIssuedItemRows = Array.from({ length: 24 }, (_, i) => {
	const scenario = i < mariaIssuedScenarios.length ? mariaIssuedScenarios[i] : null
	const preferredPool =
		scenario?.itemPool === "nonsupplies" ? nonSupplyInventoryItems : supplyInventoryItems
	const pool = preferredPool.length > 0 ? preferredPool : inventoryPageItems
	const fallbackInventoryRow = inventoryPageItems[i % Math.max(1, inventoryPageItems.length)]
	const inventoryRow =
		i < mariaIssuedScenarios.length
			? (pool[i % pool.length] ?? fallbackInventoryRow)
			: fallbackInventoryRow
	if (!inventoryRow) {
		throw new Error("No inventory item available while seeding issued items.")
	}
	const risRow = requisitionAndIssueSlipRows[i % requisitionAndIssueSlipRows.length]
	const catalogItem = catalogItems.find(item => item.stockNo === inventoryRow.itemCode)
	const isSuppliesCategory =
		(catalogItem?.category ?? "").toLowerCase() === "supplies" ||
		inventoryRow.category.toLowerCase().includes("supplies")
	const nonMariaEnduser =
		enduserUsers[(i - mariaIssuedScenarios.length) % Math.max(1, enduserUsers.length)] ??
		userRows[3]
	const enduser = scenario ? mariaEnduser : nonMariaEnduser
	const userOffice = officeRows.find(office => office.id === enduser?.officeId)
	const userDepartment = departmentRows.find(
		department => department.id === (userOffice?.departmentId ?? null)
	)
	const issuedQty = Math.max(1, Math.min(5, 1 + (i % 4)))
	const baseBatch = `GAM-BATCH-${String(i + 1).padStart(4, "0")}`
	const splitQty = issuedQty > 1 ? issuedQty - 1 : issuedQty
	const hasSecondBatch = issuedQty > 1
	const defaultPrimaryExpiryOffsetDays = i % 4 === 0 ? -7 : i % 3 === 0 ? 18 : 120 + i * 6
	const defaultSecondaryExpiryOffsetDays = i % 5 === 0 ? 9 : 180 + i * 4
	const primaryExpiryOffsetDays =
		scenario?.expiryMode === "Expired"
			? -8
			: scenario?.expiryMode === "Near Expiry"
				? 12
				: scenario?.expiryMode === "Healthy"
					? 150
					: defaultPrimaryExpiryOffsetDays
	const secondaryExpiryOffsetDays =
		scenario?.expiryMode === "Expired"
			? -2
			: scenario?.expiryMode === "Near Expiry"
				? 35
				: scenario?.expiryMode === "Healthy"
					? 220
					: defaultSecondaryExpiryOffsetDays
	const hasExpiryDates = scenario?.expiryMode === "No Expiry" ? false : isSuppliesCategory
	const primaryExpiryDate = hasExpiryDates
		? plusDays(primaryExpiryOffsetDays).toISOString().slice(0, 10)
		: undefined
	const secondaryExpiryDate = hasExpiryDates
		? plusDays(secondaryExpiryOffsetDays).toISOString().slice(0, 10)
		: undefined
	const defaultIssuedStatus = i % 3 === 2 ? ("Returned" as const) : ("Issued" as const)
	const issuedStatus = scenario?.status ?? defaultIssuedStatus
	const defaultActionStatus =
		issuedStatus === "Issued"
			? i % 5 === 0
				? ("Disposal Requested" as const)
				: i % 5 === 1
					? ("Return Requested" as const)
					: i % 5 === 2
						? ("Loss Reported" as const)
						: i % 5 === 3
							? ("Damage Reported" as const)
							: undefined
			: undefined
	const seededActionStatus = scenario?.actionStatus ?? defaultActionStatus
	const seededActionNote =
		seededActionStatus === "Disposal Requested"
			? "End user requested disposal due to expiry risk."
			: seededActionStatus === "Return Requested"
				? "End user requested return."
				: seededActionStatus === "Loss Reported"
					? "End user reported this item as lost."
					: seededActionStatus === "Damage Reported"
						? "End user reported this item as damaged."
						: undefined
	const workflow = buildIssuedSeedWorkflow({
		index: i,
		category: catalogItem?.category ?? "Supplies",
		status: issuedStatus,
		actionStatus: seededActionStatus,
		issuedAt: plusDays(-(i + 1)).toISOString(),
		requestedByName: enduser?.name ?? "End User",
		issuedBy:
			generatedSupplyUserRows[i % Math.max(1, generatedSupplyUserRows.length)]?.name ??
			userRows[1]?.name ??
			"Supply Officer",
		stockNo: inventoryRow.itemCode,
		risNo: risRow?.risNo ?? `GAM-RIS-2026-${String(i + 1).padStart(4, "0")}`,
	})

	return {
		id: `ISSUED-${String(i + 1).padStart(4, "0")}`,
		risNo: risRow?.risNo ?? `GAM-RIS-2026-${String(i + 1).padStart(4, "0")}`,
		risRecordId: risRow?.risNo ?? `GAM-RIS-RECORD-${String(i + 1).padStart(4, "0")}`,
		stockNo: inventoryRow.itemCode,
		description: inventoryRow.description,
		category: catalogItem?.category ?? "Supplies",
		unit: catalogItem?.unit ?? "pcs",
		issuedQty,
		issuedAt: plusDays(-(i + 1)).toISOString(),
		issuedBy:
			generatedSupplyUserRows[i % Math.max(1, generatedSupplyUserRows.length)]?.name ??
			userRows[1]?.name ??
			"Supply Officer",
		requestedById: enduser?.id ?? null,
		requestedByEmail: enduser?.email ?? null,
		requestedByRole: toLegacyWorkflowRole(enduser?.role),
		requestedByName: enduser?.name ?? "End User",
		division: userDepartment?.name ?? departmentRows[3]?.name ?? "Department 4",
		officeName: userOffice?.name ?? officeRows[3]?.name ?? "Office 4",
		fundCluster: purchaseRequestRows[i % purchaseRequestRows.length]?.fundCluster ?? "101-1",
		barcode: buildSeedBarcode(inventoryRow.itemCode, baseBatch, i + 1),
		status: issuedStatus,
		endUserActionStatus: seededActionStatus,
		endUserActionAt: seededActionStatus ? plusDays(-(i + 1)).toISOString() : undefined,
		endUserActionNote: seededActionNote,
		workflow,
		batchAllocations: [
			{
				batchNo: baseBatch,
				qty: splitQty,
				expiryDate: primaryExpiryDate,
			},
			...(hasSecondBatch
				? [
						{
							batchNo: `GAM-BATCH-${String(i + 6).padStart(4, "0")}`,
							qty: 1,
							expiryDate: secondaryExpiryDate,
						},
					]
				: []),
		],
	}
})

type SeedUnitStatus =
	| "available"
	| "issued"
	| "in_transit_return"
	| "received_return"
	| "lost"
	| "damaged"
	| "disposed"

type SeedUnitRecord = {
	unitId: string
	itemCode: string
	itemDescription: string
	batchNo: string
	barcode: string
	status: SeedUnitStatus
	warehouse: string
	issuedTo: string | null
	issuedAt: string | null
	returnState: "none" | "in_transit" | "received"
	expiryDate: string | null
	mfgDate: string | null
	createdAt: string
	updatedAt: string
}

function normalizeSeedToken(value: string) {
	return value
		.trim()
		.toUpperCase()
		.replace(/[^A-Z0-9-]/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
}

function shortSeedBarcodeToken(value: string) {
	const compact = normalizeSeedToken(value).replace(/-/g, "")
	const tail = compact.slice(-4)
	return tail.padStart(4, "0")
}

function buildSeedUnitId(itemCode: string, batchNo: string, sequence: number) {
	return `UNIT-${normalizeSeedToken(itemCode)}-${normalizeSeedToken(batchNo)}-${String(sequence).padStart(4, "0")}`
}

function buildSeedBarcode(itemCode: string, batchNo: string, sequence: number) {
	return `BC-${shortSeedBarcodeToken(itemCode)}-${shortSeedBarcodeToken(batchNo)}-${String(sequence).padStart(4, "0")}`
}

function resolveIssuedUnitStatus(row: {
	status: "Issued" | "Returned"
	endUserActionStatus?: IssuedItemActionStatus
	workflow?: { stage?: string }
}): SeedUnitStatus {
	if (row.workflow?.stage === "in_transit") return "in_transit_return"
	if (row.workflow?.stage === "closed_disposed") return "disposed"
	if (row.workflow?.stage === "closed_returned" || row.status === "Returned")
		return "received_return"
	if (row.endUserActionStatus === "Loss Reported" || row.workflow?.stage === "loss_reported")
		return "lost"
	if (row.endUserActionStatus === "Damage Reported" || row.workflow?.stage === "damage_reported")
		return "damaged"
	if (row.endUserActionStatus === "Return Requested") return "in_transit_return"
	return "issued"
}

const unitSequenceByItemBatch = new Map<string, number>()

function nextUnitSequence(itemCode: string, batchNo: string) {
	const key = `${normalizeSeedToken(itemCode)}::${normalizeSeedToken(batchNo)}`
	const next = (unitSequenceByItemBatch.get(key) ?? 0) + 1
	unitSequenceByItemBatch.set(key, next)
	return next
}

const seededBatchRowsByItem = batchMonitoringRows.reduce<
	Map<string, Array<(typeof batchMonitoringRows)[number]>>
>((map, row) => {
	const current = map.get(row.itemCode) ?? []
	current.push(row)
	map.set(row.itemCode, current)
	return map
}, new Map())

const availableInventoryUnits = inventoryPageItems.flatMap(item => {
	const createdAt = `${item.createdAt}T08:00:00.000Z`
	const itemBatches = seededBatchRowsByItem.get(item.itemCode) ?? []
	const units: SeedUnitRecord[] = []
	let generated = 0

	for (const batch of itemBatches) {
		for (let index = 0; index < batch.onHand; index += 1) {
			const sequence = nextUnitSequence(item.itemCode, batch.batchNo)
			units.push({
				unitId: buildSeedUnitId(item.itemCode, batch.batchNo, sequence),
				itemCode: item.itemCode,
				itemDescription: item.description,
				batchNo: batch.batchNo,
				barcode: buildSeedBarcode(item.itemCode, batch.batchNo, sequence),
				status: "available",
				warehouse: item.officeWarehouse,
				issuedTo: null,
				issuedAt: null,
				returnState: "none",
				expiryDate: batch.expiryDate,
				mfgDate: batch.mfgDate,
				createdAt,
				updatedAt: createdAt,
			})
			generated += 1
		}
	}

	const fallbackBatchNo = `${item.itemCode}-AUTO-0001`
	const remaining = Math.max(0, item.quantity - generated)
	for (let index = 0; index < remaining; index += 1) {
		const sequence = nextUnitSequence(item.itemCode, fallbackBatchNo)
		units.push({
			unitId: buildSeedUnitId(item.itemCode, fallbackBatchNo, sequence),
			itemCode: item.itemCode,
			itemDescription: item.description,
			batchNo: fallbackBatchNo,
			barcode: buildSeedBarcode(item.itemCode, fallbackBatchNo, sequence),
			status: "available",
			warehouse: item.officeWarehouse,
			issuedTo: null,
			issuedAt: null,
			returnState: "none",
			expiryDate: null,
			mfgDate: item.createdAt,
			createdAt,
			updatedAt: createdAt,
		})
	}

	return units
})

const issuedUnitRows: SeedUnitRecord[] = []

const issuedItemRows = baseIssuedItemRows.map(row => {
	const unitStatus = resolveIssuedUnitStatus(row)
	const unitIds: string[] = []
	const unitBarcodes: string[] = []
	const inventoryItem = inventoryPageItems.find(item => item.itemCode === row.stockNo)
	const fallbackBatchNo = `${row.stockNo}-ISS-${row.id.slice(-4)}`

	const allocations =
		row.batchAllocations.length > 0
			? row.batchAllocations
			: [{ batchNo: fallbackBatchNo, qty: row.issuedQty, expiryDate: undefined }]
	let remaining = row.issuedQty

	for (const allocation of allocations) {
		const allocationQty = Math.min(remaining, Math.max(1, allocation.qty))
		for (let index = 0; index < allocationQty; index += 1) {
			const sequence = nextUnitSequence(row.stockNo, allocation.batchNo)
			const unitId = buildSeedUnitId(row.stockNo, allocation.batchNo, sequence)
			const barcode = buildSeedBarcode(row.stockNo, allocation.batchNo, sequence)
			unitIds.push(unitId)
			unitBarcodes.push(barcode)
			issuedUnitRows.push({
				unitId,
				itemCode: row.stockNo,
				itemDescription: row.description,
				batchNo: allocation.batchNo,
				barcode,
				status: unitStatus,
				warehouse: inventoryItem?.officeWarehouse ?? "Supply Warehouse A",
				issuedTo: row.requestedByName,
				issuedAt: row.issuedAt,
				returnState:
					unitStatus === "in_transit_return"
						? "in_transit"
						: unitStatus === "received_return"
							? "received"
							: "none",
				expiryDate: allocation.expiryDate ?? null,
				mfgDate: row.issuedAt.slice(0, 10),
				createdAt: row.issuedAt,
				updatedAt: row.issuedAt,
			})
		}
		remaining -= allocationQty
	}

	while (remaining > 0) {
		const sequence = nextUnitSequence(row.stockNo, fallbackBatchNo)
		const unitId = buildSeedUnitId(row.stockNo, fallbackBatchNo, sequence)
		const barcode = buildSeedBarcode(row.stockNo, fallbackBatchNo, sequence)
		unitIds.push(unitId)
		unitBarcodes.push(barcode)
		issuedUnitRows.push({
			unitId,
			itemCode: row.stockNo,
			itemDescription: row.description,
			batchNo: fallbackBatchNo,
			barcode,
			status: unitStatus,
			warehouse: inventoryItem?.officeWarehouse ?? "Supply Warehouse A",
			issuedTo: row.requestedByName,
			issuedAt: row.issuedAt,
			returnState:
				unitStatus === "in_transit_return"
					? "in_transit"
					: unitStatus === "received_return"
						? "received"
						: "none",
			expiryDate: null,
			mfgDate: row.issuedAt.slice(0, 10),
			createdAt: row.issuedAt,
			updatedAt: row.issuedAt,
		})
		remaining -= 1
	}

	return {
		...row,
		barcode: unitBarcodes[0] ?? row.barcode,
		unitIds,
		unitBarcodes,
	}
})

const inventoryUnitRows: SeedUnitRecord[] = [...availableInventoryUnits, ...issuedUnitRows]

const returnDeliveryRows = issuedItemRows
	.filter(
		row =>
			row.requestedByRole === "enduser" &&
			(row.endUserActionStatus === "Return Requested" || row.status === "Returned")
	)
	.slice(0, 14)
	.map((row, i) => {
		const requestedAt = row.endUserActionAt ?? row.issuedAt
		const requestedAtMs = new Date(requestedAt).getTime()
		const receiveDelayMs = (6 + i) * 60 * 60 * 1000
		const markAsReceived = row.status === "Returned" || i % 4 === 0
		const receivedAtIso = markAsReceived
			? new Date(requestedAtMs + receiveDelayMs).toISOString()
			: undefined
		const receivingOfficer =
			generatedSupplyUserRows[i % Math.max(1, generatedSupplyUserRows.length)]?.name ??
			userRows[1]?.name ??
			"Supply Officer"
		return {
			id: `RET-DEL-${String(i + 1).padStart(4, "0")}`,
			returnNo: `RET-2026-${String(i + 1).padStart(4, "0")}`,
			issuedItemId: row.id,
			risNo: row.risNo,
			risRecordId: row.risRecordId,
			stockNo: row.stockNo,
			description: row.description,
			category: row.category,
			unit: row.unit,
			barcode: row.barcode,
			unitIds: row.unitIds,
			unitBarcodes: row.unitBarcodes,
			requestedQty: row.issuedQty,
			requestedById: row.requestedById,
			requestedByEmail: row.requestedByEmail,
			requestedByRole: row.requestedByRole,
			requestedByName: row.requestedByName,
			division: row.division,
			officeName: row.officeName,
			fundCluster: row.fundCluster,
			requestedAt,
			status: markAsReceived ? ("Received by Supply" as const) : ("In Transit" as const),
			note: markAsReceived
				? "Return handover completed and accepted by Supply."
				: "End user submitted return and item is in transit to Supply.",
			batchAllocations: row.batchAllocations,
			receivedAt: receivedAtIso,
			receivedBy: markAsReceived ? receivingOfficer : undefined,
			receiveRemarks: markAsReceived
				? "Received in serviceable condition and logged in return tracking."
				: undefined,
		}
	})

const workflowNotificationRows = issuedItemRows.slice(0, 24).map((row, i) => ({
	id: `notif-issued-${String(i + 1).padStart(4, "0")}`,
	title: "Workflow: Issued Item Stage",
	message: `${row.stockNo} moved to stage ${row.workflow?.stage ?? "issued"} (${row.risNo}).`,
	createdAt: plusDays(-(i + 1)).toISOString(),
	audience:
		row.workflow?.ownerRole === "inspection"
			? ("supply_property_officer" as const)
			: row.workflow?.ownerRole === "enduser"
				? ("department_user" as const)
				: ("all" as const),
	readByRoles: [] as string[],
}))

const returnNotificationRows = returnDeliveryRows.slice(0, 14).map((row, i) => ({
	id: `notif-return-${String(i + 1).padStart(4, "0")}`,
	title:
		row.status === "Received by Supply"
			? "Workflow: Return Received"
			: "Workflow: Return In Transit",
	message:
		row.status === "Received by Supply"
			? `${row.returnNo} was received by ${row.receivedBy ?? "Supply"}.`
			: `${row.returnNo} is in transit from ${row.requestedByName}.`,
	createdAt: row.receivedAt ?? row.requestedAt,
	audience: "all" as const,
	readByRoles: [] as string[],
}))

const roleBroadcastNotificationRows = [
	{
		id: "notif-inspection-0001",
		title: "Inspection Queue Updated",
		message: "New RPCSP/RPCPPE items are waiting for inspection action.",
		createdAt: plusDays(-1).toISOString(),
		audience: "inspection_officer" as const,
		readByRoles: [] as string[],
	},
	{
		id: "notif-accounting-0001",
		title: "Accounting Sync Pending",
		message: "Monthly depreciation reconciliation items are ready for review.",
		createdAt: plusDays(-1).toISOString(),
		audience: "accounting_officer" as const,
		readByRoles: [] as string[],
	},
]

const systemNotificationRows = [
	...returnNotificationRows,
	...workflowNotificationRows,
	...roleBroadcastNotificationRows,
]

const issuedWorkflowReportLinkRows = issuedItemRows.flatMap(row =>
	Object.entries(row.workflow?.reportRefs ?? {}).map(([reportCode, reportNo], index) => ({
		id: `workflow-link-${row.id}-${reportCode}-${index + 1}`,
		issuedItemId: row.id,
		issuedRisNo: row.risNo,
		issuedStockNo: row.stockNo,
		reportCode,
		reportNo,
		stage: row.workflow?.stage ?? "issued",
		ownerRole: row.workflow?.ownerRole ?? "supply",
		inspectionDecision: row.workflow?.inspectionDecision ?? null,
		createdAt: row.workflow?.closedAt ?? row.issuedAt,
	}))
)

const risCollectionRecords = requisitionAndIssueSlipRows.map((risRow, i) => {
	const linkedOffice = officeRows.find(office => office.id === risRow.officeId) ?? officeRows[0]
	const linkedDepartment =
		departmentRows.find(department => department.id === (linkedOffice?.departmentId ?? null)) ??
		departmentRows[0]
	const linkedPr =
		purchaseRequestRows.find(pr => pr.prNo === risRow.requestRef) ??
		purchaseRequestRows[i % purchaseRequestRows.length]
	const issuedForRis = issuedItemRows.filter(issued => issued.risNo === risRow.risNo)
	const firstIssued = issuedForRis[0]
	const risItems =
		issuedForRis.length > 0
			? issuedForRis.map((issued, lineIndex) => ({
					id: `${risRow.risNo}-LINE-${lineIndex + 1}`,
					lineNo: lineIndex + 1,
					stockNo: issued.stockNo,
					unit: issued.unit,
					description: issued.description,
					requestedQty: issued.issuedQty + 1,
					stockAvailable: issued.status !== "Returned",
					issuedQty: issued.issuedQty,
					remarks: issued.endUserActionStatus
						? `Issued from ${issued.risNo}; end-user action: ${issued.endUserActionStatus}.`
						: `Issued from ${issued.risNo}.`,
					pickingCriteria:
						issued.category === "Supplies"
							? ("FIFO" as const)
							: issued.category === "Semi-Expendable"
								? ("LIFO" as const)
								: ("FEFO" as const),
				}))
			: [
					{
						id: `${risRow.risNo}-LINE-1`,
						lineNo: 1,
						stockNo: supplyCatalogItems[i]?.stockNo ?? catalogItems[0]?.stockNo ?? "GAM-STK-0001",
						unit: supplyCatalogItems[i]?.unit ?? "pcs",
						description:
							requisitionAndIssueSlipRows[i]?.itemName ??
							supplyCatalogItems[i]?.description ??
							"Issued item",
						requestedQty: Number(requisitionAndIssueSlipRows[i]?.quantityIssued ?? "1") + 1,
						stockAvailable: true,
						issuedQty: Number(requisitionAndIssueSlipRows[i]?.quantityIssued ?? "1"),
						remarks: `Issued from ${risRow.risNo}.`,
						pickingCriteria: "FIFO" as const,
					},
				]

	const hasAnyIssued = risItems.some(item => item.issuedQty > 0)
	const allReturned =
		issuedForRis.length > 0 && issuedForRis.every(item => item.status === "Returned")
	const resolvedStatus =
		risRow.status === "Approved"
			? allReturned
				? ("Returned" as const)
				: ("Approved" as const)
			: risRow.status === "Submitted"
				? ("Submitted" as const)
				: hasAnyIssued
					? ("Approved" as const)
					: ("Draft" as const)

	return {
		id: String(i + 1),
		risNo: risRow.risNo,
		entityName: linkedPr?.entityName ?? "HSI Asset Management Division",
		fundCluster: linkedPr?.fundCluster ?? "101-1",
		division: linkedDepartment?.name ?? "General Services",
		responsibilityCenterCode:
			linkedPr?.responsibilityCenterCode ?? `RCC-2026-${String(i + 1).padStart(2, "0")}`,
		officeName: linkedOffice?.name ?? "End-User Service Desk",
		risDate: risRow.createdAt.toISOString().slice(0, 10),
		issueDate: (risRow.issueDate ?? risRow.updatedAt).toISOString().slice(0, 10),
		purpose: linkedPr?.purpose ?? "Office supply issuance",
		requestedById: firstIssued?.requestedById ?? undefined,
		requestedByEmail: firstIssued?.requestedByEmail ?? undefined,
		requestedByRole: firstIssued?.requestedByRole ?? "enduser",
		requestedByName: firstIssued?.requestedByName ?? userRows[3]?.name ?? "End User",
		requestedByDesignation: userRows[3]?.position ?? "Administrative Aide",
		requestedByDate: risRow.createdAt.toISOString().slice(0, 10),
		approvedByName: risRow.approver ?? userRows[1]?.name ?? "Supply Officer",
		approvedByDesignation: "Administrative Officer V",
		approvedByDate: risRow.updatedAt.toISOString().slice(0, 10),
		issuedByName: firstIssued?.issuedBy ?? userRows[1]?.name ?? "Supply Officer",
		issuedByDesignation: "Supply Officer",
		issuedByDate: (risRow.issueDate ?? risRow.updatedAt).toISOString().slice(0, 10),
		receivedByName: firstIssued?.requestedByName ?? userRows[3]?.name ?? "End User",
		receivedByDesignation: userRows[3]?.position ?? "Administrative Aide",
		receivedByDate: risRow.updatedAt.toISOString().slice(0, 10),
		items: risItems,
		status: resolvedStatus,
		createdAt: risRow.createdAt.toISOString(),
	}
})

const rpciRows = issuedItemRows
	.filter(row => row.category === "Supplies" && row.status === "Issued")
	.slice(0, 5)
	.map((row, i) => {
		const inventorySource = inventoryPageItems.find(item => item.itemCode === row.stockNo)
		const cardQty = Math.max(1, row.issuedQty)
		const physicalQty = Math.max(0, cardQty - (i % 2))
		const shortageOverage = physicalQty - cardQty
		const issuedDate = row.issuedAt.slice(0, 10)
		const period = issuedDate.slice(0, 7)
		return {
			rpciNo: `GAM-RPCI-2026-${String(i + 1).padStart(4, "0")}`,
			asAtDate: new Date(row.issuedAt),
			nameOfSchool: row.officeName,
			schoolIdNo: `SCH-${String(i + 1).padStart(3, "0")}`,
			nameOfAccountableOfficer: row.requestedByName,
			officialDesignation: userRows[3]?.position ?? "Administrative Aide",
			entityName: row.officeName,
			uacsObjectCode: `5-02-${String(100 + i)}`,
			typeOfInventory: "Supplies and Materials",
			stockNo: row.stockNo,
			unitOfMeasure: row.unit,
			balancePerCard: String(cardQty),
			unitValue: String(inventorySource?.unitCost ?? 0),
			onHandPerCount: String(physicalQty),
			shortageOverage: String(shortageOverage),
			remarks: `Generated from issued item ${row.risNo}.`,
			period,
			fundCluster: row.fundCluster,
			itemCode: row.stockNo,
			itemName: row.description,
			warehouse: inventorySource?.officeWarehouse ?? "Supply Warehouse A",
			cardQty: String(cardQty),
			physicalQty: String(physicalQty),
			explanation:
				shortageOverage === 0
					? "No variance between card and physical count."
					: `Variance detected from issued stock linked to ${row.risNo}.`,
			status: i % 2 === 0 ? "Submitted" : "Approved",
			createdById: preparerUserId,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}
	})

const itrRows = Array.from({ length: 5 }, (_, i) => {
	const semiItem =
		semiExpendableCatalogItems[i % Math.max(1, semiExpendableCatalogItems.length)] ??
		catalogItems[i] ??
		null
	const linkedInventory = semiItem ? inventoryPageItemByCode.get(semiItem.stockNo) : undefined
	const fromOfficer =
		generatedSupplyUserRows[i % Math.max(1, generatedSupplyUserRows.length)]?.name ??
		userRows[1]?.name ??
		"Supply Officer"
	const toOfficer =
		generatedEnduserRows[i % Math.max(1, generatedEnduserRows.length)]?.name ??
		userRows[3]?.name ??
		"End User"
	const fundCluster = linkedInventory?.fundCluster ?? `101-${i + 1}`

	return {
		itrNo: `GAM-ITR-2026-${String(i + 1).padStart(4, "0")}`,
		entityName: "HSI Asset Management Division",
		fundCluster,
		fromAccountableOfficerAgencyFundCluster: `${fromOfficer} / Supply and Property Office / ${fundCluster}`,
		toAccountableOfficerAgencyFundCluster: `${toOfficer} / End-User Service Desk / ${fundCluster}`,
		transferType: i % 3 === 0 ? "Reassignment" : i % 3 === 1 ? "Donation" : "Relocate",
		itemCode: semiItem?.stockNo ?? `GAM-ITR-ITM-${i + 1}`,
		itemName: semiItem?.description ?? `Inventory Transfer Item ${i + 1}`,
		fromLocation: linkedInventory?.officeWarehouse ?? `WH-${i + 1}`,
		toLocation: `Office ${i + 1}`,
		transferQty: String(2 + i),
		transferDate: plusDays(-(i + 1)),
		reason:
			i % 2 === 0
				? "Operational reassignment to requesting office."
				: "Balancing semi-expendable allocation across departments.",
		status: "Submitted",
		createdById: userRows[1]?.id ?? primaryUserId,
		approvedById: approverUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const rrspRows = Array.from({ length: 5 }, (_, i) => {
	const semiItem =
		semiExpendableCatalogItems[i % Math.max(1, semiExpendableCatalogItems.length)] ??
		catalogItems[i] ??
		null
	const returnedByUser = enduserUsers[i % Math.max(1, enduserUsers.length)] ?? userRows[3] ?? null
	const receivedByUser =
		generatedSupplyUserRows[i % Math.max(1, generatedSupplyUserRows.length)] ?? userRows[1] ?? null
	const reportDate = plusDays(-(i + 1))
	const returnedDate = plusDays(-(i + 2))
	const receivedDate = plusDays(-(i + 1))
	const receivedQty = 10 + i
	const inspectedQty = receivedQty
	const acceptedQty = Math.max(0, receivedQty - 1)

	return {
		rrspNo: `GAM-RRSP-2026-${String(i + 1).padStart(4, "0")}`,
		entityName: "HSI Asset Management Division",
		reportDate,
		returnedBy: returnedByUser?.name ?? "End User",
		returnedDate,
		receivedBy: receivedByUser?.name ?? "Supply Officer",
		receivedDate,
		itemCode: semiItem?.stockNo ?? `GAM-RRSP-ITM-${i + 1}`,
		itemName: semiItem?.description ?? `Returned Semi-Expendable Item ${i + 1}`,
		receivedQty: String(receivedQty),
		inspectedQty: String(inspectedQty),
		acceptedQty: String(acceptedQty),
		rejectedQty: String(receivedQty - acceptedQty),
		inspectionDate: plusDays(-(i + 1)),
		status: "Approved",
		createdById: userRows[2]?.id ?? primaryUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const rspiRows = Array.from({ length: 5 }, (_, i) => ({
	rspiNo: `GAM-RSPI-2026-${String(i + 1).padStart(4, "0")}`,
	entityName: "HSI Asset Management Division",
	fundCluster: purchaseRequestRows[i % purchaseRequestRows.length]?.fundCluster ?? `101-${i + 1}`,
	serialNo: `RSPI-SN-${String(i + 1).padStart(4, "0")}`,
	reportDate: plusDays(-(i + 1)),
	certifiedBy: userRows[1]?.name ?? "Supply Officer",
	postedBy: userRows[4]?.name ?? "Accounting Officer",
	certificationDate: plusDays(-i),
	itemCode: supplyCatalogItems[i]?.stockNo ?? catalogItems[i]?.stockNo ?? `GAM-RSPI-ITM-${i + 1}`,
	itemName:
		supplyCatalogItems[i]?.description ??
		catalogItems[i]?.description ??
		`Supplies Issued Item ${i + 1}`,
	beginningQty: String(100 + i),
	receivedQty: String(20 + i),
	issuedQty: String(10 + i),
	endingQty: String(110 + i),
	period: `2026-0${i + 1}`,
	status: "Approved",
	createdById: userRows[4]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const rpcspRows = Array.from({ length: 5 }, (_, i) => {
	const semiItem =
		semiExpendableCatalogItems[i % Math.max(1, semiExpendableCatalogItems.length)] ??
		catalogItems[i] ??
		null
	const linkedInventory = semiItem ? inventoryPageItemByCode.get(semiItem.stockNo) : undefined
	const accountableOfficer =
		generatedEnduserRows[i % Math.max(1, generatedEnduserRows.length)]?.name ??
		userRows[3]?.name ??
		"Accountable Officer"
	const cardQty = Math.max(1, linkedInventory?.quantity ?? 40 + i)
	const physicalQty = Math.max(0, cardQty - (i % 2))
	return {
		rpcspNo: `GAM-RPCSP-2026-${String(i + 1).padStart(4, "0")}`,
		forWhich: "Semi-Expendable Property",
		nameOfAccountableOfficer: accountableOfficer,
		officialDesignation: "End User",
		entityName: "HSI Asset Management Division",
		dateOfAssumption: plusDays(-(365 + i * 30)),
		certifiedCorrectBy: userRows[2]?.name ?? "Inspection Officer",
		approvedBy: userRows[0]?.name ?? "Head of Agency",
		verifiedBy: userRows[4]?.name ?? "Accounting Officer",
		period: `2026-0${i + 1}`,
		fundCluster: linkedInventory?.fundCluster ?? `FC-${i + 1}`,
		itemCode: semiItem?.stockNo ?? `GAM-RPCSP-ITM-${i + 1}`,
		itemName: semiItem?.description ?? `Semi-Expendable Count Item ${i + 1}`,
		cardQty: String(cardQty),
		physicalQty: String(physicalQty),
		explanation:
			physicalQty === cardQty
				? "No variance between property card and physical count."
				: "Minor variance due to pending reconciliation.",
		status: "Submitted",
		createdById: preparerUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const iiruspRows = Array.from({ length: 5 }, (_, i) => {
	const semiItem =
		semiExpendableCatalogItems[i % Math.max(1, semiExpendableCatalogItems.length)] ??
		catalogItems[i] ??
		null
	const linkedInventory = semiItem ? inventoryPageItemByCode.get(semiItem.stockNo) : undefined
	const accountableOfficer =
		generatedEnduserRows[i % Math.max(1, generatedEnduserRows.length)]?.name ??
		userRows[3]?.name ??
		"Accountable Officer"
	const unitCost = linkedInventory?.unitCost ?? 9500 + i * 850
	const qty = 1 + i
	const total = unitCost * qty
	return {
		iiruspNo: `GAM-IIRUSP-2026-${String(i + 1).padStart(4, "0")}`,
		entityName: "HSI Asset Management Division",
		nameOfAccountableOfficer: accountableOfficer,
		designation: "End User",
		station: linkedInventory?.officeWarehouse ?? "IT Equipment Storage",
		fundCluster: linkedInventory?.fundCluster ?? `101-${i + 1}`,
		disposal: i % 2 === 0 ? "Recommended" : "Pending",
		sale: i % 2 === 0 ? "No" : "Yes",
		transfer: i % 3 === 0 ? "Possible transfer to training inventory" : "N/A",
		destruction: i % 2 === 0 ? "If beyond repair" : "N/A",
		others: "Subject to inspection committee decision",
		total: String(total),
		appraisedValue: String(Math.round(total * 0.35)),
		recordOfSalesOrNo: `IIRUSP-OR-${String(i + 1).padStart(4, "0")}`,
		recordOfSalesAmount: String(Math.round(total * 0.3)),
		propertyNo: semiItem?.stockNo ?? `GAM-LOWVAL-${i + 1}`,
		description: semiItem?.description ?? `low-value unserviceable ${i + 1}`,
		condition: i % 2 === 0 ? "Unserviceable" : "For major repair assessment",
		recommendedDisposition: i % 2 === 0 ? "Discard" : "Auction",
		inspectionDate: plusDays(-(i + 1)),
		committeeLead: userRows[2]?.name ?? "Committee",
		status: "Submitted",
		createdById: userRows[2]?.id ?? primaryUserId,
		approvedById: approverUserId,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const compileReportRows = Array.from({ length: 5 }, (_, i) => ({
	compileNo: `GAM-COMPILE-2026-${String(i + 1).padStart(4, "0")}`,
	period: `2026-0${i + 1}`,
	fundCluster: `FC-${i + 1}`,
	packageName: `GAM Package ${i + 1}`,
	requiredReportsApproved: 4 + (i % 2),
	packageReadiness: i % 2 === 0 ? "Ready" : "In Progress",
	status: i % 2 === 0 ? "Approved" : "Draft",
	createdById: userRows[0]?.id ?? primaryUserId,
	createdAt: plusDays(-(i + 1)),
	updatedAt: plusDays(-(i + 1)),
}))

const approvalWorkflowRows = [
	{
		documentType: "PR",
		name: "PR Role Approval",
		description: "Purchase Request role-only approval route",
		isActive: true,
		createdById: userRows[0]?.id ?? primaryUserId,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-5),
	},
	{
		documentType: "RIS",
		name: "RIS Role Approval",
		description: "Requisition and Issue Slip role-only approval route",
		isActive: true,
		createdById: userRows[0]?.id ?? primaryUserId,
		createdAt: plusDays(-4),
		updatedAt: plusDays(-4),
	},
	{
		documentType: "IAR",
		name: "IAR Role Approval",
		description: "Inspection and Acceptance Report role-only approval route",
		isActive: true,
		createdById: userRows[0]?.id ?? primaryUserId,
		createdAt: plusDays(-3),
		updatedAt: plusDays(-3),
	},
	{
		documentType: "WMR",
		name: "WMR Role Approval",
		description: "Waste Material Report role-only approval route",
		isActive: true,
		createdById: userRows[0]?.id ?? primaryUserId,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
	},
]

const budgetPlanningCategoryTemplates = {
	office: [
		{ code: "200-01", description: "Bond Paper (A4, Substance 20, 500 sheets/ream)", quantitySize: "60 reams", estimatedBudget: 15000, modeOfProcurement: "Shopping (52.1)", months: ["jan", "apr", "jul", "oct"] },
		{ code: "200-02", description: "Ballpen (Black, 12 pcs/box)", quantitySize: "24 boxes", estimatedBudget: 2880, modeOfProcurement: "Shopping (52.1)", months: ["jan", "jul"] },
		{ code: "200-03", description: "Folder (Long, Tagboard, 50 pcs/pack)", quantitySize: "12 packs", estimatedBudget: 4200, modeOfProcurement: "Shopping (52.1)", months: ["feb", "aug"] },
	],
	it: [
		{ code: "300-01", description: "Desktop Computer (Core i5, 16GB RAM, 512GB SSD, 24\" Monitor)", quantitySize: "10 units", estimatedBudget: 450000, modeOfProcurement: "Competitive Bidding", months: ["mar", "apr", "may"] },
		{ code: "300-02", description: "Laptop Computer (Core i7, 16GB RAM, 512GB SSD)", quantitySize: "5 units", estimatedBudget: 375000, modeOfProcurement: "Competitive Bidding", months: ["may", "jun"] },
		{ code: "300-03", description: "Network Switch (24-port Managed Gigabit)", quantitySize: "4 units", estimatedBudget: 60000, modeOfProcurement: "Small Value Procurement", months: ["jul", "aug"] },
	],
	janitorial: [
		{ code: "210-01", description: "Laundry Detergent Powder (1kg/pack)", quantitySize: "60 packs", estimatedBudget: 4800, modeOfProcurement: "Small Value Procurement", months: ["jan", "apr", "jul", "oct"] },
		{ code: "210-02", description: "Floor Wax (Liquid, 3.5L/gallon)", quantitySize: "24 gallons", estimatedBudget: 9600, modeOfProcurement: "Small Value Procurement", months: ["mar", "sep"] },
		{ code: "210-03", description: "Trash Bag (XXL, 10 pcs/pack)", quantitySize: "80 packs", estimatedBudget: 5600, modeOfProcurement: "Shopping (52.1)", months: ["jan", "apr", "jul", "oct"] },
	],
	health: [
		{ code: "400-01", description: "Surgical Face Mask (50 pcs/box)", quantitySize: "40 boxes", estimatedBudget: 10000, modeOfProcurement: "Shopping (52.2)", months: ["jan", "apr", "jul", "oct"] },
		{ code: "400-02", description: "Alcohol 70% Isopropyl (500ml)", quantitySize: "60 bottles", estimatedBudget: 5700, modeOfProcurement: "Shopping (52.2)", months: ["feb", "jun", "oct"] },
		{ code: "400-03", description: "First Aid Kit (Complete Set)", quantitySize: "12 sets", estimatedBudget: 18000, modeOfProcurement: "Shopping (52.2)", months: ["mar"] },
	],
	finance: [
		{ code: "220-01", description: "Columnar Notebook (16 columns, 200 pages)", quantitySize: "16 pcs", estimatedBudget: 4800, modeOfProcurement: "Shopping (52.1)", months: ["jan"] },
		{ code: "220-02", description: "Calculator (12-digit, Desktop)", quantitySize: "8 units", estimatedBudget: 4800, modeOfProcurement: "Shopping (52.1)", months: ["feb"] },
		{ code: "220-03", description: "Toner Cartridge (HP 85A Compatible)", quantitySize: "8 pcs", estimatedBudget: 16000, modeOfProcurement: "Small Value Procurement", months: ["mar", "sep"] },
	],
	facilities: [
		{ code: "500-01", description: "Paint (Interior, White, 4L/gallon)", quantitySize: "24 gallons", estimatedBudget: 21600, modeOfProcurement: "Small Value Procurement", months: ["may", "jun"] },
		{ code: "500-02", description: "Electrical Wire (THHN, 3.5mm2, 150m/roll)", quantitySize: "6 rolls", estimatedBudget: 15000, modeOfProcurement: "Small Value Procurement", months: ["jul"] },
		{ code: "500-03", description: "Plumbing Supplies (PVC Pipe, Fittings, etc.)", quantitySize: "1 lot", estimatedBudget: 18000, modeOfProcurement: "Small Value Procurement", months: ["aug", "sep"] },
	],
	field: [
		{ code: "230-01", description: "Office Chair (Swivel, Mesh Back)", quantitySize: "6 units", estimatedBudget: 45000, modeOfProcurement: "Small Value Procurement", months: ["may"] },
		{ code: "230-02", description: "Printer Ink Cartridge Set", quantitySize: "10 sets", estimatedBudget: 15000, modeOfProcurement: "Small Value Procurement", months: ["feb", "jun", "oct"] },
		{ code: "230-03", description: "Portable Document Scanner", quantitySize: "3 units", estimatedBudget: 36000, modeOfProcurement: "Small Value Procurement", months: ["mar", "sep"] },
	],
	legal: [
		{ code: "240-01", description: "Bookbinding Services (Annual Reports)", quantitySize: "50 copies", estimatedBudget: 25000, modeOfProcurement: "Small Value Procurement", months: ["feb", "mar"] },
		{ code: "240-02", description: "Law Books and Codals (Updated Editions)", quantitySize: "10 sets", estimatedBudget: 50000, modeOfProcurement: "Direct Contracting", months: ["apr"] },
		{ code: "240-03", description: "Legal Size Envelope (500 pcs/box)", quantitySize: "5 boxes", estimatedBudget: 2500, modeOfProcurement: "Shopping (52.1)", months: ["jan", "jul"] },
	],
} as const

const budgetPlanningSeedOwnerId = userRows[3]?.id ?? null
const budgetPlanningSeedOwnerName = userRows[3]?.name ?? "Maria Lopez"

type BudgetPlanningUnit = {
	endUserUnit: string
	preparedBy: string
	preparedByDesignation: string
	submittedBy: string
	submittedByDesignation: string
	category: keyof typeof budgetPlanningCategoryTemplates
	createdById?: string | null
	createdByName?: string
}

const budgetPlanningUnits: BudgetPlanningUnit[] = [
	{
		endUserUnit: "General Services Division",
		preparedBy: userRows[3]?.name ?? "Maria Lopez",
		preparedByDesignation: "Administrative Aide",
		submittedBy: "Ricardo Reyes",
		submittedByDesignation: "Head, General Services Division",
		category: "office",
		createdById: budgetPlanningSeedOwnerId,
		createdByName: budgetPlanningSeedOwnerName,
	},
	{ endUserUnit: "Information Technology Division", preparedBy: "Maria Santos", preparedByDesignation: "IT Officer II", submittedBy: "Jose Garcia", submittedByDesignation: "Head, IT Division", category: "it" },
	{ endUserUnit: "Administrative Division", preparedBy: "Pedro Reyes", preparedByDesignation: "Admin Officer III", submittedBy: "Ana Lim", submittedByDesignation: "Head, Administrative Division", category: "janitorial" },
	{ endUserUnit: "Health and Safety Unit", preparedBy: "Elena Villanueva", preparedByDesignation: "Nurse II", submittedBy: "Carlos Tan", submittedByDesignation: "Head, Health and Safety Unit", category: "health" },
	{ endUserUnit: "Finance Division", preparedBy: "Roberto Cruz", preparedByDesignation: "Accountant III", submittedBy: "Lourdes Mendoza", submittedByDesignation: "Head, Finance Division", category: "finance" },
	{ endUserUnit: "Human Resource Management Division", preparedBy: "Carla Reyes", preparedByDesignation: "HRMO II", submittedBy: "Manuel Torres", submittedByDesignation: "Head, HRMD", category: "office" },
	{ endUserUnit: "Legal Division", preparedBy: "Beatriz Navarro", preparedByDesignation: "Attorney III", submittedBy: "Ramon Pascual", submittedByDesignation: "Head, Legal Division", category: "legal" },
	{ endUserUnit: "Planning and Policy Division", preparedBy: "Grace Ong", preparedByDesignation: "Planning Officer III", submittedBy: "Ernesto Villanueva", submittedByDesignation: "Head, Planning and Policy", category: "office" },
	{ endUserUnit: "Claims Division", preparedBy: "Fernando Bautista", preparedByDesignation: "Insurance Specialist III", submittedBy: "Luisa Fernandez", submittedByDesignation: "Head, Claims Division", category: "finance" },
	{ endUserUnit: "Underwriting Division", preparedBy: "Diana Santos", preparedByDesignation: "Insurance Specialist IV", submittedBy: "Mark Reyes", submittedByDesignation: "Head, Underwriting Division", category: "office" },
	{ endUserUnit: "Engineering and Facilities Unit", preparedBy: "Antonio Cruz", preparedByDesignation: "Engineer III", submittedBy: "Patricia Gomez", submittedByDesignation: "Head, Engineering Unit", category: "facilities" },
	{ endUserUnit: "Regional Field Office - NCR", preparedBy: "Cristina Aquino", preparedByDesignation: "Regional Coordinator", submittedBy: "Roberto Santiago", submittedByDesignation: "Regional Director", category: "field" },
	{ endUserUnit: "Regional Field Office - South Luzon", preparedBy: "Mila de Leon", preparedByDesignation: "Regional Coordinator", submittedBy: "Arnel Bautista", submittedByDesignation: "Regional Director", category: "field" },
	{ endUserUnit: "Regional Field Office - Visayas", preparedBy: "Rhea Abad", preparedByDesignation: "Regional Coordinator", submittedBy: "Gilbert Ramos", submittedByDesignation: "Regional Director", category: "field" },
	{ endUserUnit: "Regional Field Office - Mindanao", preparedBy: "Jonas Javier", preparedByDesignation: "Regional Coordinator", submittedBy: "Nestor Flores", submittedByDesignation: "Regional Director", category: "field" },
	{ endUserUnit: "Procurement Management Unit", preparedBy: "Liza Romero", preparedByDesignation: "Procurement Officer II", submittedBy: "Rogelio Sy", submittedByDesignation: "Head, Procurement Unit", category: "office" },
	{ endUserUnit: "Accounting Operations Unit", preparedBy: "Helen Ramos", preparedByDesignation: "Accountant II", submittedBy: "Marlon Dizon", submittedByDesignation: "Head, Accounting Operations", category: "finance" },
	{ endUserUnit: "Budget Office", preparedBy: "Rica Tolentino", preparedByDesignation: "Budget Officer II", submittedBy: "Sergio Lim", submittedByDesignation: "Head, Budget Office", category: "finance" },
	{ endUserUnit: "Records and Archives Unit", preparedBy: "Mona Perez", preparedByDesignation: "Records Officer II", submittedBy: "Victor Tan", submittedByDesignation: "Head, Records Unit", category: "office" },
	{ endUserUnit: "Operations Support Unit", preparedBy: "Paolo Reyes", preparedByDesignation: "Operations Officer II", submittedBy: "Lorna Gamboa", submittedByDesignation: "Head, Operations Support", category: "office" },
] as const

function createBudgetPlanningSchedule(months: readonly string[]) {
	const schedule = {
		jan: false,
		feb: false,
		mar: false,
		apr: false,
		may: false,
		jun: false,
		jul: false,
		aug: false,
		sep: false,
		oct: false,
		nov: false,
		dec: false,
	}
	for (const month of months) {
		if (month in schedule) {
			schedule[month as keyof typeof schedule] = true
		}
	}
	return schedule
}

function buildBudgetPlanningSeedRows() {
	return budgetPlanningUnits.map((unit, index) => {
		if (index === 0) {
			return {
				id: "seed-ppmp-1",
				ppmpNo: `PPMP-${currentFiscalYear}-0001`,
				endUserUnit: unit.endUserUnit,
				fiscalYear: String(currentFiscalYear),
				createdById: unit.createdById ?? budgetPlanningSeedOwnerId,
				createdByName: unit.createdByName ?? budgetPlanningSeedOwnerName,
				preparedBy: unit.preparedBy,
				preparedByDesignation: unit.preparedByDesignation,
				submittedBy: unit.submittedBy,
				submittedByDesignation: unit.submittedByDesignation,
				status: "Consolidated",
				createdAt: new Date(`${currentFiscalYear}-01-10T08:00:00`).toISOString(),
				items: [
					{ id: "seed-ppmp-1-item-1", code: "200-01", generalDescription: "Bond Paper (A4, Substance 20, 500 sheets/ream)", quantitySize: "50 reams", estimatedBudget: "12500", modeOfProcurement: "Shopping (52.1)", schedule: createBudgetPlanningSchedule(["jan", "apr", "jul", "oct"]) },
					{ id: "seed-ppmp-1-item-2", code: "200-02", generalDescription: "Ballpen (Black, 12 pcs/box)", quantitySize: "20 boxes", estimatedBudget: "2400", modeOfProcurement: "Shopping (52.1)", schedule: createBudgetPlanningSchedule(["jan", "jul"]) },
					{ id: "seed-ppmp-1-item-3", code: "200-03", generalDescription: "Stapler with Staple Wire (Heavy Duty)", quantitySize: "5 pieces", estimatedBudget: "1750", modeOfProcurement: "Shopping (52.1)", schedule: createBudgetPlanningSchedule(["feb"]) },
					{ id: "seed-ppmp-1-item-4", code: "200-04", generalDescription: "Folder (Long, Tagboard, 50 pcs/pack)", quantitySize: "10 packs", estimatedBudget: "3500", modeOfProcurement: "Shopping (52.1)", schedule: createBudgetPlanningSchedule(["mar", "sep"]) },
					{ id: "seed-ppmp-1-item-5", code: "200-05", generalDescription: "Binder Clip (Large, 12 pcs/box)", quantitySize: "15 boxes", estimatedBudget: "1350", modeOfProcurement: "Shopping (52.1)", schedule: createBudgetPlanningSchedule(["jan", "apr", "jul", "oct"]) },
					{ id: "seed-ppmp-1-item-6", code: "200-06", generalDescription: "Correction Tape (12m)", quantitySize: "24 pcs", estimatedBudget: "1440", modeOfProcurement: "Shopping (52.1)", schedule: createBudgetPlanningSchedule(["feb", "aug"]) },
				],
			}
		}

		const templates = budgetPlanningCategoryTemplates[unit.category]
		return {
			id: `seed-ppmp-${index + 1}`,
			ppmpNo: `PPMP-${currentFiscalYear}-${String(index + 1).padStart(4, "0")}`,
			endUserUnit: unit.endUserUnit,
			fiscalYear: String(currentFiscalYear),
			createdById: unit.createdById ?? budgetPlanningSeedOwnerId,
			createdByName: unit.createdByName ?? budgetPlanningSeedOwnerName,
			preparedBy: unit.preparedBy,
			preparedByDesignation: unit.preparedByDesignation,
			submittedBy: unit.submittedBy,
			submittedByDesignation: unit.submittedByDesignation,
			status: "Consolidated",
			createdAt: plusDays(-(40 - index)).toISOString(),
			items: templates.map((template, templateIndex) => ({
				id: `seed-ppmp-${index + 1}-item-${templateIndex + 1}`,
				code: template.code,
				generalDescription: template.description,
				quantitySize: template.quantitySize,
				estimatedBudget: String(template.estimatedBudget),
				modeOfProcurement: template.modeOfProcurement,
				schedule: createBudgetPlanningSchedule(template.months),
			})),
		}
	})
}

function buildAnnualBudgetSeedRows(ppmpRows: ReturnType<typeof buildBudgetPlanningSeedRows>) {
	const annualBudgetItems = ppmpRows.flatMap((row, rowIndex) =>
		row.items.map((item, itemIndex) => {
			const monthLabels = Object.entries(item.schedule)
				.filter(([, isSelected]) => isSelected)
				.map(([month]) => month.charAt(0).toUpperCase() + month.slice(1, 3))
			return {
				id: rowIndex === 0 && itemIndex === 0 ? "ai-2026-1" : `ai-${currentFiscalYear}-${rowIndex + 1}-${itemIndex + 1}`,
				code: item.code,
				ppmpReferenceNo: row.ppmpNo,
				procurementProject: `${item.generalDescription} (${row.endUserUnit})`,
				pmoEndUser: row.endUserUnit,
				isEarlyProcurement: "No",
				modeOfProcurement: item.modeOfProcurement,
				adsPostingDate: `${monthLabels[0] ?? "Jan"} ${currentFiscalYear}`,
				subOpenBidsDate: `${monthLabels[1] ?? monthLabels[0] ?? "Jan"} ${currentFiscalYear}`,
				noticeOfAwardDate: `${monthLabels[2] ?? monthLabels[1] ?? monthLabels[0] ?? "Feb"} ${currentFiscalYear}`,
				contractSigningDate: `${monthLabels[3] ?? monthLabels[2] ?? monthLabels[1] ?? monthLabels[0] ?? "Feb"} ${currentFiscalYear}`,
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: item.estimatedBudget,
				estimatedBudgetCo: "0",
				remarks: rowIndex === 0 && itemIndex === 0
					? `Seeded from ${row.ppmpNo} for released budget allocation BA-${currentFiscalYear}-0002`
					: `Seeded from ${row.ppmpNo}`,
			}
		})
	)

	return [
		{
			id: "seed-app-2",
			appNo: `APP-${currentFiscalYear}-0001`,
			agencyName: "HSI",
			fiscalYear: String(currentFiscalYear),
			preparedBy: userRows[7]?.name ?? "Lisa Garcia",
			recommendedBy: "City Council",
			approvedBy: financeExecutiveName,
			status: "Approved",
			createdAt: new Date(`${currentFiscalYear}-01-05T08:00:00`).toISOString(),
			items: annualBudgetItems,
		},
	]
}

const budgetPlanningCollectionRows = buildBudgetPlanningSeedRows()
const annualBudgetCollectionRows = buildAnnualBudgetSeedRows(budgetPlanningCollectionRows)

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
					filter: "all-records",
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
			requestedBy: userRows[3]?.name ?? "End User",
			designation: "Admin Aide II",
			approvedBy: row.status === "Approved" ? (userRows[1]?.name ?? "Supply Officer") : "",
			items:
				(
					[
						[
							{
								id: `ITEM-${i + 1}-1`,
								stockNo: "GAM-STK-0001",
								unit: "ream",
								description: "Bond Paper, A4, 80gsm",
								quantity: 50,
								unitCost: 280,
								totalCost: 14000,
							},
							{
								id: `ITEM-${i + 1}-2`,
								stockNo: "GAM-STK-0002",
								unit: "ctg",
								description: "Printer Ink Cartridge, HP 680 Black",
								quantity: 10,
								unitCost: 850,
								totalCost: 8500,
							},
							{
								id: `ITEM-${i + 1}-3`,
								stockNo: "GAM-STK-0003",
								unit: "pcs",
								description: "Ballpen, BIC Cristal, Blue",
								quantity: 200,
								unitCost: 15,
								totalCost: 3000,
							},
						],
						[
							{
								id: `ITEM-${i + 1}-1`,
								stockNo: "GAM-STK-0001",
								unit: "ream",
								description: "Bond Paper, A4, 80gsm",
								quantity: 100,
								unitCost: 280,
								totalCost: 28000,
							},
							{
								id: `ITEM-${i + 1}-2`,
								stockNo: "GAM-STK-0002",
								unit: "ctg",
								description: "Printer Ink Cartridge, HP 680 Black",
								quantity: 20,
								unitCost: 850,
								totalCost: 17000,
							},
						],
						[
							{
								id: `ITEM-${i + 1}-1`,
								stockNo: "GAM-STK-0004",
								unit: "unit",
								description: "Laptop Computer, HP ProBook 450 G9",
								quantity: 3,
								unitCost: 58000,
								totalCost: 174000,
							},
							{
								id: `ITEM-${i + 1}-2`,
								stockNo: "GAM-STK-0005",
								unit: "unit",
								description: "Office Chair, Ergonomic Mesh, Black",
								quantity: 3,
								unitCost: 8500,
								totalCost: 25500,
							},
						],
						[
							{
								id: `ITEM-${i + 1}-1`,
								stockNo: "GAM-STK-0003",
								unit: "pcs",
								description: "Ballpen, BIC Cristal, Blue",
								quantity: 500,
								unitCost: 15,
								totalCost: 7500,
							},
						],
						[
							{
								id: `ITEM-${i + 1}-1`,
								stockNo: "GAM-STK-0002",
								unit: "ctg",
								description: "Printer Ink Cartridge, HP 680 Black",
								quantity: 15,
								unitCost: 850,
								totalCost: 12750,
							},
							{
								id: `ITEM-${i + 1}-2`,
								stockNo: "GAM-STK-0001",
								unit: "ream",
								description: "Bond Paper, A4, 80gsm",
								quantity: 30,
								unitCost: 280,
								totalCost: 8400,
							},
						],
					] as Array<
						Array<{
							id: string
							stockNo: string
							unit: string
							description: string
							quantity: number
							unitCost: number
							totalCost: number
						}>
					>
				)[i] ?? [],
			status: row.status === "Submitted" ? "Submitted" : "Draft",
			createdAt: row.createdAt.toISOString(),
		})),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "reports-ris",
		collectionKey: "records",
		payload: risCollectionRecords,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
	},
	{
		moduleKey: "reports-par",
		collectionKey: "rows",
		payload: parRows.map((row, i) => {
			const linkedPr = purchaseRequestRows[i % Math.max(1, purchaseRequestRows.length)]
			return {
				id: `PAR-WB-2026-${String(i + 1).padStart(4, "0")}`,
				values: {
					purchaseRequestRef: linkedPr?.prNo ?? "",
					pickingStrategy: i % 3 === 0 ? "FEFO" : i % 3 === 1 ? "FIFO" : "LIFO",
					entityName: linkedPr?.entityName ?? "HSI Asset Management Division",
					fundCluster: linkedPr?.fundCluster ?? `101-${i + 1}`,
					parNo: row.parNo,
					quantity: row.quantity ?? "1",
					unit: "unit",
					description: row.description,
					propertyNumber: row.propertyNo,
					dateApproved: row.issuedDate?.toISOString().slice(0, 10) ?? "",
					amount: String(4000 + i * 500),
					receivedByName: row.accountableOfficer,
					receivedByPosition: "End-User Service Desk",
					receivedByDate: row.issuedDate?.toISOString().slice(0, 10) ?? "",
					issuedByName: userRows[1]?.name ?? "Supply Officer",
					issuedByPosition: "Supply and Property Office",
					issuedByDate: row.issuedDate?.toISOString().slice(0, 10) ?? "",
				},
				status: row.status === "Approved" ? "Approved" : "Submitted",
				note: "Initialized from database",
				updatedAt: row.updatedAt.toISOString(),
				updatedBy: "property.custodian",
			}
		}),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-2),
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
		collectionKey: "rows",
		payload: icsRows.map((row, i) => {
			const linkedPr = purchaseRequestRows[i % Math.max(1, purchaseRequestRows.length)]
			const qty = Number(row.quantity ?? "0")
			const unitCost = Number(row.unitCost ?? "0")
			return {
				id: `ICS-WB-2026-${String(i + 1).padStart(4, "0")}`,
				values: {
					purchaseRequestRef: linkedPr?.prNo ?? "",
					pickingStrategy: i % 3 === 0 ? "FEFO" : i % 3 === 1 ? "FIFO" : "LIFO",
					entityName: linkedPr?.entityName ?? "HSI Asset Management Division",
					fundCluster: linkedPr?.fundCluster ?? `101-${i + 1}`,
					icsNo: row.icsNo,
					quantity: String(qty),
					unit: "unit",
					amount: String(qty * unitCost),
					unitCost: String(unitCost),
					totalCost: String(qty * unitCost),
					description: row.itemName,
					inventoryItemNo: row.itemCode,
					estimatedUsefulLife: "3 years",
					receivedFromName: userRows[1]?.name ?? "Supply Officer",
					receivedFromPosition: "Supply and Property Office",
					receivedFromDate: row.custodyDate?.toISOString().slice(0, 10) ?? "",
					receivedByName: row.custodian,
					receivedByPosition: "End-User Service Desk",
					receivedByDate: row.custodyDate?.toISOString().slice(0, 10) ?? "",
				},
				status: row.status === "Approved" ? "Approved" : "Submitted",
				note: "Initialized from database",
				updatedAt: row.updatedAt.toISOString(),
				updatedBy: "supply.officer",
			}
		}),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-3),
		updatedAt: plusDays(-3),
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
		payload: rpciRows.map((row, i) => ({
			id: String(i + 1),
			itemCode: row.itemCode,
			itemName: row.itemName,
			warehouse: row.warehouse,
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
		collectionKey: "rows",
		payload: rlsddpRows.map((row, i) => {
			const linkedPr = purchaseRequestRows[i % Math.max(1, purchaseRequestRows.length)]
			const linkedOffice = officeRows[i % Math.max(1, officeRows.length)]
			const accountable =
				enduserUsers[i % Math.max(1, enduserUsers.length)]?.name ?? row.accountableOfficer
			const linkedPar = parRows[i % Math.max(1, parRows.length)]
			return {
				id: `RLSDDP-WB-2026-${String(i + 1).padStart(4, "0")}`,
				values: {
					rlsddpNo: row.rlsddpNo,
					entityName: linkedPr?.entityName ?? "HSI Asset Management Division",
					fundCluster: linkedPr?.fundCluster ?? `101-${i + 1}`,
					departmentOffice: linkedOffice?.name ?? defaultOfficeName,
					accountableOfficer: accountable,
					designation: "End User",
					policeNotified: i % 2 === 0 ? "Yes" : "No",
					policeNotifiedDate: row.incidentDate?.toISOString().slice(0, 10) ?? "",
					rlsddpDate: plusDays(-(i + 1))
						.toISOString()
						.slice(0, 10),
					parNo: linkedPar?.parNo ?? "",
					parDate: linkedPar?.issuedDate?.toISOString().slice(0, 10) ?? "",
					statusOfProperty: row.incidentType === "Damage" ? "Damaged" : "Lost",
					circumstance: row.narrative,
					accountableOfficerSignature: accountable,
					governmentIssuedId: "PhilSys",
					idNo: `RLSDDP-ID-${String(i + 1).padStart(4, "0")}`,
					dateIssued: plusDays(-(400 + i))
						.toISOString()
						.slice(0, 10),
					immediateSupervisorSignature: userRows[1]?.name ?? "Supply Officer",
					immediateSupervisorDate: plusDays(-i).toISOString().slice(0, 10),
					docNo: `DOC-${String(i + 1).padStart(4, "0")}`,
					pageNo: String(i + 1),
					bookNo: `BOOK-${String(i + 1).padStart(3, "0")}`,
					notaryPublic: `Notary Public ${i + 1}`,
					incidentType: row.incidentType === "Damage" ? "Damaged" : "Lost",
					propertyNo: row.propertyNo,
					propertyName: row.propertyName,
					description: `Reported ${row.incidentType.toLowerCase()} incident for ${row.propertyName}.`,
					acquisitionCost: String(15000 + i * 1300),
					incidentDate: row.incidentDate?.toISOString().slice(0, 10) ?? "",
					location: row.location,
					narrative: row.narrative,
				},
				status:
					row.status === "Approved"
						? "Approved"
						: row.status === "Submitted"
							? "Submitted"
							: "Draft",
				note: "Initialized from database",
				updatedAt: row.updatedAt.toISOString(),
				updatedBy: "supply.officer",
			}
		}),
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-6),
		updatedAt: plusDays(-6),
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
			attachments: [`supporting-doc-${i + 1}.pdf`],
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
			{
				key: "ICS",
				name: "Inventory Custodian Slip",
				required: true,
				status: "Approved",
				lastUpdated: plusDays(-1).toISOString(),
			},
			{
				key: "PAR",
				name: "Property Acknowledgement Receipt",
				required: true,
				status: "Approved",
				lastUpdated: plusDays(-1).toISOString(),
			},
			{
				key: "RLSDDP",
				name: "RLSDDP",
				required: true,
				status: "Approved",
				lastUpdated: plusDays(-1).toISOString(),
			},
			{
				key: "RPCI",
				name: "RPCI",
				required: true,
				status: "Approved",
				lastUpdated: plusDays(-1).toISOString(),
			},
			{
				key: "RPCPPE",
				name: "RPCPPE",
				required: true,
				status: "Approved",
				lastUpdated: plusDays(-1).toISOString(),
			},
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
				name: "GAM Package",
				period: "2026-06",
				fundCluster: "Regular Agency Fund",
				version: 1,
				checksum: "PKG-0000GAM",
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
		collectionKey: "items-v3",
		payload: inventoryPageItems,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		payload: inventoryUnitRows,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		payload: [
			// IAR-0001 receipts: Bond Paper 50 reams, Printer Ink 10 ctg, Ballpen 200 pcs
			{
				id: "MOV-IAR-2026-0001-1",
				date: plusDays(-5).toISOString().slice(0, 10),
				itemId: "ITEM-0001",
				itemCode: "GAM-STK-0001",
				description: "Bond Paper, A4, 80gsm",
				documentType: "IAR",
				quantity: 50,
				referenceDoc: "GAM-IAR-2026-0001",
				enteredBy: "inspection.officer",
				qtyBefore: 0,
				qtyAfter: 50,
				remarks: "Initial stock from GAM-IAR-2026-0001",
			},
			{
				id: "MOV-IAR-2026-0001-2",
				date: plusDays(-5).toISOString().slice(0, 10),
				itemId: "ITEM-0002",
				itemCode: "GAM-STK-0002",
				description: "Printer Ink Cartridge, HP 680 Black",
				documentType: "IAR",
				quantity: 10,
				referenceDoc: "GAM-IAR-2026-0001",
				enteredBy: "inspection.officer",
				qtyBefore: 0,
				qtyAfter: 10,
				remarks: "Initial stock from GAM-IAR-2026-0001",
			},
			{
				id: "MOV-IAR-2026-0001-3",
				date: plusDays(-5).toISOString().slice(0, 10),
				itemId: "ITEM-0003",
				itemCode: "GAM-STK-0003",
				description: "Ballpen, BIC Cristal, Blue",
				documentType: "IAR",
				quantity: 200,
				referenceDoc: "GAM-IAR-2026-0001",
				enteredBy: "inspection.officer",
				qtyBefore: 0,
				qtyAfter: 200,
				remarks: "Initial stock from GAM-IAR-2026-0001",
			},
			// IAR-0002 receipts: Bond Paper 100 reams, Printer Ink 20 ctg
			{
				id: "MOV-IAR-2026-0002-1",
				date: plusDays(-4).toISOString().slice(0, 10),
				itemId: "ITEM-0001",
				itemCode: "GAM-STK-0001",
				description: "Bond Paper, A4, 80gsm",
				documentType: "IAR",
				quantity: 100,
				referenceDoc: "GAM-IAR-2026-0002",
				enteredBy: "inspection.officer",
				qtyBefore: 50,
				qtyAfter: 150,
				remarks: "Restocked from GAM-IAR-2026-0002",
			},
			{
				id: "MOV-IAR-2026-0002-2",
				date: plusDays(-4).toISOString().slice(0, 10),
				itemId: "ITEM-0002",
				itemCode: "GAM-STK-0002",
				description: "Printer Ink Cartridge, HP 680 Black",
				documentType: "IAR",
				quantity: 20,
				referenceDoc: "GAM-IAR-2026-0002",
				enteredBy: "inspection.officer",
				qtyBefore: 10,
				qtyAfter: 30,
				remarks: "Restocked from GAM-IAR-2026-0002",
			},
			// IAR-0003 receipts: Laptop 3 units, Office Chair 3 units
			{
				id: "MOV-IAR-2026-0003-1",
				date: plusDays(-3).toISOString().slice(0, 10),
				itemId: "ITEM-0004",
				itemCode: "GAM-STK-0004",
				description: "Laptop Computer, HP ProBook 450 G9",
				documentType: "IAR",
				quantity: 3,
				referenceDoc: "GAM-IAR-2026-0003",
				enteredBy: "inspection.officer",
				qtyBefore: 0,
				qtyAfter: 3,
				remarks: "Initial stock from GAM-IAR-2026-0003",
			},
			{
				id: "MOV-IAR-2026-0003-2",
				date: plusDays(-3).toISOString().slice(0, 10),
				itemId: "ITEM-0005",
				itemCode: "GAM-STK-0005",
				description: "Office Chair, Ergonomic Mesh, Black",
				documentType: "IAR",
				quantity: 3,
				referenceDoc: "GAM-IAR-2026-0003",
				enteredBy: "inspection.officer",
				qtyBefore: 0,
				qtyAfter: 3,
				remarks: "Initial stock from GAM-IAR-2026-0003",
			},
			// IAR-0004 receipts: Ballpen 500 pcs
			{
				id: "MOV-IAR-2026-0004-1",
				date: plusDays(-2).toISOString().slice(0, 10),
				itemId: "ITEM-0003",
				itemCode: "GAM-STK-0003",
				description: "Ballpen, BIC Cristal, Blue",
				documentType: "IAR",
				quantity: 500,
				referenceDoc: "GAM-IAR-2026-0004",
				enteredBy: "inspection.officer",
				qtyBefore: 200,
				qtyAfter: 700,
				remarks: "Restocked from GAM-IAR-2026-0004",
			},
			// IAR-0005 receipts: Printer Ink 15 ctg, Bond Paper 30 reams (not yet posted — IAR-0005 shows as not posted)
			// RIS issues
			{
				id: "MOV-RIS-2026-0001-1",
				date: plusDays(-2).toISOString().slice(0, 10),
				itemId: "ITEM-0001",
				itemCode: "GAM-STK-0001",
				description: "Bond Paper, A4, 80gsm",
				documentType: "RIS",
				quantity: 30,
				referenceDoc: "GAM-RIS-2026-0001",
				enteredBy: "supply.officer",
				qtyBefore: 150,
				qtyAfter: 120,
				remarks: "Issued to Admin Department",
			},
			{
				id: "MOV-RIS-2026-0002-1",
				date: plusDays(-1).toISOString().slice(0, 10),
				itemId: "ITEM-0002",
				itemCode: "GAM-STK-0002",
				description: "Printer Ink Cartridge, HP 680 Black",
				documentType: "RIS",
				quantity: 5,
				referenceDoc: "GAM-RIS-2026-0002",
				enteredBy: "supply.officer",
				qtyBefore: 30,
				qtyAfter: 25,
				remarks: "Issued to Finance Office",
			},
			{
				id: "MOV-RIS-2026-0003-1",
				date: plusDays(-1).toISOString().slice(0, 10),
				itemId: "ITEM-0003",
				itemCode: "GAM-STK-0003",
				description: "Ballpen, BIC Cristal, Blue",
				documentType: "RIS",
				quantity: 200,
				referenceDoc: "GAM-RIS-2026-0003",
				enteredBy: "supply.officer",
				qtyBefore: 700,
				qtyAfter: 500,
				remarks: "Issued to all departments",
			},
		],
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-5),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "supply-inventory-item",
		collectionKey: "phys-counts-v3",
		payload: [
			{
				id: "CNT-0001",
				itemId: "ITEM-0001",
				itemCode: "GAM-STK-0001",
				description: "Bond Paper, A4, 80gsm",
				uom: "ream",
				bookQty: 150,
				physicalQty: 148,
				variance: -2,
				countDate: plusDays(-1).toISOString().slice(0, 10),
				countedBy: "supply.officer",
				remarks: "2 reams found damaged during physical count",
				reconciled: false,
			},
			{
				id: "CNT-0002",
				itemId: "ITEM-0002",
				itemCode: "GAM-STK-0002",
				description: "Printer Ink Cartridge, HP 680 Black",
				uom: "ctg",
				bookQty: 30,
				physicalQty: 30,
				variance: 0,
				countDate: plusDays(-1).toISOString().slice(0, 10),
				countedBy: "supply.officer",
				remarks: "No variance",
				reconciled: true,
			},
			{
				id: "CNT-0003",
				itemId: "ITEM-0003",
				itemCode: "GAM-STK-0003",
				description: "Ballpen, BIC Cristal, Blue",
				uom: "pcs",
				bookQty: 500,
				physicalQty: 498,
				variance: -2,
				countDate: plusDays(-1).toISOString().slice(0, 10),
				countedBy: "supply.officer",
				remarks: "2 pcs missing from last count",
				reconciled: false,
			},
			{
				id: "CNT-0004",
				itemId: "ITEM-0004",
				itemCode: "GAM-STK-0004",
				description: "Laptop Computer, HP ProBook 450 G9",
				uom: "unit",
				bookQty: 3,
				physicalQty: 3,
				variance: 0,
				countDate: plusDays(-1).toISOString().slice(0, 10),
				countedBy: "supply.officer",
				remarks: "All units accounted for",
				reconciled: true,
			},
			{
				id: "CNT-0005",
				itemId: "ITEM-0005",
				itemCode: "GAM-STK-0005",
				description: "Office Chair, Ergonomic Mesh, Black",
				uom: "unit",
				bookQty: 3,
				physicalQty: 3,
				variance: 0,
				countDate: plusDays(-1).toISOString().slice(0, 10),
				countedBy: "supply.officer",
				remarks: "All chairs present and in good condition",
				reconciled: true,
			},
		],
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-1),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		payload: batchMonitoringRows,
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
		payload: [
			{
				id: "LBL-0001",
				batchNo: "GAM-BATCH-0001",
				itemCode: "GAM-STK-0001",
				itemDescription: "Bond Paper, A4, 80gsm",
				serial: "A4-0001",
				barcode: "BC-0001-0001-0001",
				printedAt: plusDays(-8).toISOString(),
			},
			{
				id: "LBL-0002",
				batchNo: "GAM-BATCH-0001",
				itemCode: "GAM-STK-0001",
				itemDescription: "Bond Paper, A4, 80gsm",
				serial: "A4-0002",
				barcode: "BC-0001-0001-0002",
				printedAt: plusDays(-8).toISOString(),
			},
			{
				id: "LBL-0003",
				batchNo: "GAM-BATCH-0002",
				itemCode: "GAM-STK-0002",
				itemDescription: "Printer Ink Cartridge, HP 680 Black",
				serial: "INK-0001",
				barcode: "BC-0002-0002-0001",
				printedAt: plusDays(-7).toISOString(),
			},
			{
				id: "LBL-0004",
				batchNo: "GAM-BATCH-0004",
				itemCode: "GAM-STK-0001",
				itemDescription: "Bond Paper, A4, 80gsm",
				serial: "A4-0101",
				barcode: "BC-0001-0004-0101",
				printedAt: plusDays(-6).toISOString(),
			},
			{
				id: "LBL-0005",
				batchNo: "GAM-BATCH-0005",
				itemCode: "GAM-STK-0002",
				itemDescription: "Printer Ink Cartridge, HP 680 Black",
				serial: "INK-0101",
				barcode: "BC-0002-0005-0101",
				printedAt: plusDays(-5).toISOString(),
			},
			{
				id: "LBL-0006",
				batchNo: "GAM-BATCH-0006",
				itemCode: "GAM-STK-0004",
				itemDescription: "Laptop Computer, HP ProBook 450 G9",
				serial: "LTP-0001",
				barcode: "BC-0004-0006-0001",
				printedAt: plusDays(-4).toISOString(),
			},
			{
				id: "LBL-0007",
				batchNo: "GAM-BATCH-0007",
				itemCode: "GAM-STK-0005",
				itemDescription: "Office Chair, Ergonomic Mesh, Black",
				serial: "CHR-0001",
				barcode: "BC-0005-0007-0001",
				printedAt: plusDays(-3).toISOString(),
			},
			{
				id: "LBL-0008",
				batchNo: "GAM-BATCH-0014",
				itemCode: "GAM-STK-0011",
				itemDescription: "Long Folder, Legal, Green",
				serial: "FLD-0001",
				barcode: "BC-0011-0014-0001",
				printedAt: plusDays(-2).toISOString(),
			},
			{
				id: "LBL-0009",
				batchNo: "GAM-BATCH-0018",
				itemCode: "GAM-STK-0015",
				itemDescription: "External Hard Drive 1TB",
				serial: "HDD-0001",
				barcode: "BC-0015-0018-0001",
				printedAt: plusDays(-2).toISOString(),
			},
			{
				id: "LBL-0010",
				batchNo: "GAM-BATCH-0024",
				itemCode: "GAM-STK-0021",
				itemDescription: "Whiteboard Magnetic 4x6",
				serial: "WBD-0001",
				barcode: "BC-0021-0024-0001",
				printedAt: plusDays(-1).toISOString(),
			},
		],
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
			acquiredOn: plusDays(-(365 + i))
				.toISOString()
				.slice(0, 10),
			acquisitionCost: 15000 + i * 1000,
			custodian: row.custodian,
			location: `Office ${i + 1}`,
			status: "Active",
			sourceDoc: row.rpcppeNo,
			attachments: [`asset-photo-${i + 1}.pdf`],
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
		payload: [
			{
				id: "1",
				propertyNo: "GAM-PPE-001",
				assetName: "Laptop Computer, HP ProBook 450 G9 — Unit 1",
				category: "Semi-Expendable",
				method: "Straight Line",
				usefulLifeYears: 5,
				acquisitionCost: 58000,
				residualValue: 5800,
				startDate: plusDays(-912).toISOString().slice(0, 10),
				accumulatedDepreciation: 26100,
				bookValue: 31900,
				status: "Active",
			},
			{
				id: "2",
				propertyNo: "GAM-PPE-002",
				assetName: "Laptop Computer, HP ProBook 450 G9 — Unit 2",
				category: "Semi-Expendable",
				method: "Straight Line",
				usefulLifeYears: 5,
				acquisitionCost: 58000,
				residualValue: 5800,
				startDate: plusDays(-912).toISOString().slice(0, 10),
				accumulatedDepreciation: 26100,
				bookValue: 31900,
				status: "Active",
			},
			{
				id: "3",
				propertyNo: "GAM-PPE-003",
				assetName: "Office Chair, Ergonomic Mesh, Black — Unit 1",
				category: "PPE",
				method: "Straight Line",
				usefulLifeYears: 7,
				acquisitionCost: 8500,
				residualValue: 850,
				startDate: plusDays(-1096).toISOString().slice(0, 10),
				accumulatedDepreciation: 3278.57,
				bookValue: 5221.43,
				status: "Active",
			},
			{
				id: "4",
				propertyNo: "GAM-PPE-004",
				assetName: "Office Chair, Ergonomic Mesh, Black — Unit 2",
				category: "PPE",
				method: "Straight Line",
				usefulLifeYears: 7,
				acquisitionCost: 8500,
				residualValue: 850,
				startDate: plusDays(-1096).toISOString().slice(0, 10),
				accumulatedDepreciation: 3278.57,
				bookValue: 5221.43,
				status: "Active",
			},
			{
				id: "5",
				propertyNo: "GAM-PPE-005",
				assetName: "Office Chair, Ergonomic Mesh, Black — Unit 3",
				category: "PPE",
				method: "Straight Line",
				usefulLifeYears: 7,
				acquisitionCost: 8500,
				residualValue: 850,
				startDate: plusDays(-1096).toISOString().slice(0, 10),
				accumulatedDepreciation: 3278.57,
				bookValue: 5221.43,
				status: "Active",
			},
		],
		updatedBy: userRows[4]?.id ?? null,
		createdAt: plusDays(-13),
		updatedAt: plusDays(-13),
	},
	{
		moduleKey: "supply-request-item",
		collectionKey: "rows",
		payload: requisitionAndIssueSlipRows.map((row, i) => ({
			id: row.risNo,
			department: `Department ${i + 1}`,
			requestedBy: userRows[3]?.name ?? "End User",
			itemDescription: row.itemName,
			quantity: Number(row.quantityIssued),
			requiredDate: plusDays(2 + i)
				.toISOString()
				.slice(0, 10),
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
			department: `Department ${i + 1}`,
			requestedBy: userRows[3]?.name ?? "End User",
			itemDescription: row.itemName,
			quantity: Number(row.quantityIssued),
			requiredDate: plusDays(3 + i)
				.toISOString()
				.slice(0, 10),
			status: "Draft",
			createdAt: row.createdAt.toISOString(),
		})),
		updatedBy: userRows[3]?.id ?? null,
		createdAt: plusDays(-15),
		updatedAt: plusDays(-15),
	},
	{
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		payload: budgetPlanningCollectionRows,
		updatedBy: userRows[3]?.id ?? null,
		createdAt: plusDays(-15),
		updatedAt: plusDays(-15),
	},
	{
		moduleKey: "enduser-app",
		collectionKey: "rows",
		payload: annualBudgetCollectionRows,
		updatedBy: userRows[7]?.id ?? null,
		createdAt: plusDays(-15),
		updatedAt: plusDays(-15),
	},
	{
		moduleKey: "enduser-inventory-items",
		collectionKey: "rows",
		payload: inventoryPageItems.map((item, i) => ({
			id: `EINV-${String(i + 1).padStart(4, "0")}`,
			product: item.description,
			propertyCode: item.itemCode,
			category: item.category,
			warehouse: item.officeWarehouse,
			quantity: item.quantity,
			status: item.stockStatus,
			dateAdded: item.createdAt,
		})),
		updatedBy: userRows[3]?.id ?? null,
		createdAt: plusDays(-16),
		updatedAt: plusDays(-16),
	},
	{
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		payload: issuedItemRows,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-17),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		payload: issuedItemRows.filter(row => row.requestedByRole === "enduser"),
		updatedBy: userRows[3]?.id ?? null,
		createdAt: plusDays(-18),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "return-delivery-tracking",
		collectionKey: "rows",
		payload: returnDeliveryRows,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-3),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "system-notifications",
		collectionKey: "items",
		payload: systemNotificationRows,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-1),
	},
	{
		moduleKey: "issued-item-workflow-links",
		collectionKey: "rows",
		payload: issuedWorkflowReportLinkRows,
		updatedBy: userRows[1]?.id ?? null,
		createdAt: plusDays(-2),
		updatedAt: plusDays(-1),
	},
]

const gamCollectionModuleKeys = [...new Set(gamCollectionRows.map(row => row.moduleKey))]

function generateDepreciationTrail(
	unitCost: number,
	daysAgo: number,
	usefulLifeMonths: number
): Array<{
	period: string
	runDate: string
	monthlyDepreciation: number
	accumulatedToDate: number
	bookValue: number
	postedBy: string
}> {
	const residualValue = unitCost * 0.1
	const depreciable = unitCost - residualValue
	const monthlyDep = depreciable / usefulLifeMonths
	const trail: Array<{
		period: string
		runDate: string
		monthlyDepreciation: number
		accumulatedToDate: number
		bookValue: number
		postedBy: string
	}> = []
	let accumulated = 0
	const acquisitionDate = plusDays(-daysAgo)
	const cursor = new Date(acquisitionDate)
	cursor.setDate(1)
	cursor.setMonth(cursor.getMonth() + 1)
	while (cursor <= now) {
		const thisMonthDep = Math.min(monthlyDep, Math.max(0, depreciable - accumulated))
		if (thisMonthDep <= 0) break
		accumulated += thisMonthDep
		const period = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`
		trail.push({
			period,
			runDate: new Date(cursor.getFullYear(), cursor.getMonth(), 25).toISOString(),
			monthlyDepreciation: Math.round(thisMonthDep * 100) / 100,
			accumulatedToDate: Math.round(accumulated * 100) / 100,
			bookValue: Math.round((unitCost - accumulated) * 100) / 100,
			postedBy: "system.auto",
		})
		cursor.setMonth(cursor.getMonth() + 1)
	}
	return trail
}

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
	// Hard reset all app tables before bootstrap so no stale rows remain.
	console.log("🧹 Cleaning database before seeding...")
	await db.execute(sql`
		DO $$
		DECLARE
			table_list text;
		BEGIN
			SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
			INTO table_list
			FROM pg_tables
			WHERE schemaname = 'public'
				AND tablename <> '__drizzle_migrations';

			IF table_list IS NOT NULL THEN
				EXECUTE 'TRUNCATE TABLE ' || table_list || ' RESTART IDENTITY CASCADE';
			END IF;
		END $$;
	`)

	const bootstrapUserIds = userRows.map(user => user.id)
	const bootstrapDeptIds = departmentRows.map(row => row.id)
	const bootstrapBuildingIds = buildingRows.map(row => row.id)
	const bootstrapOfficeIds = officeRows.map(row => row.id)

	await db
		.delete(documentApprovalSteps)
		.where(like(documentApprovalSteps.actionRemarks, "Initial%"))
	await db.delete(documentApprovals).where(like(documentApprovals.documentNo, "GAM-%"))
	await db.delete(approvalWorkflows).where(like(approvalWorkflows.name, "Workflow%"))
	await db.delete(inventoryBatches).where(like(inventoryBatches.batchNo, "GAM-%"))
	await db.delete(compileReports).where(like(compileReports.compileNo, "GAM-%"))
	await db.delete(iiruspReports).where(like(iiruspReports.iiruspNo, "GAM-%"))
	await db.delete(rpcspReports).where(like(rpcspReports.rpcspNo, "GAM-%"))
	await db.delete(rspiReports).where(like(rspiReports.rspiNo, "GAM-%"))
	await db.delete(rrspReports).where(like(rrspReports.rrspNo, "GAM-%"))
	await db.delete(itrReports).where(like(itrReports.itrNo, "GAM-%"))
	await db.delete(regSpiReports).where(like(regSpiReports.regSpiNo, "GAM-%"))
	await db.delete(splcReports).where(like(splcReports.splcNo, "GAM-%"))
	await db.delete(spcReports).where(like(spcReports.spcNo, "GAM-%"))
	await db.delete(rpcppeReports).where(like(rpcppeReports.rpcppeNo, "GAM-%"))
	await db.delete(ppelcReports).where(like(ppelcReports.ppelcNo, "GAM-%"))
	await db.delete(rpciReports).where(like(rpciReports.rpciNo, "GAM-%"))
	await db.delete(iirupReports).where(like(iirupReports.iirupNo, "GAM-%"))
	await db.delete(propertyTransferReports).where(like(propertyTransferReports.ptrNo, "GAM-%"))
	await db.delete(rlsddspReports).where(like(rlsddspReports.rlsddspNo, "GAM-%"))
	await db.delete(rlsddpReports).where(like(rlsddpReports.rlsddpNo, "GAM-%"))
	await db.delete(wasteMaterialReports).where(like(wasteMaterialReports.wmrNo, "GAM-%"))
	await db
		.delete(reportOfSuppliesAndMaterialsIssued)
		.where(like(reportOfSuppliesAndMaterialsIssued.rsmiNo, "GAM-%"))
	await db
		.delete(propertyAcknowledgementReceipts)
		.where(like(propertyAcknowledgementReceipts.parNo, "GAM-%"))
	await db.delete(inventoryCustodianSlips).where(like(inventoryCustodianSlips.icsNo, "GAM-%"))
	await db
		.delete(inspectionAndAcceptanceReportItems)
		.where(like(inspectionAndAcceptanceReportItems.description, "%Bond Paper%"))
	await db
		.delete(inspectionAndAcceptanceReportItems)
		.where(like(inspectionAndAcceptanceReportItems.description, "%Printer Ink%"))
	await db
		.delete(inspectionAndAcceptanceReportItems)
		.where(like(inspectionAndAcceptanceReportItems.description, "%Ballpen%"))
	await db
		.delete(inspectionAndAcceptanceReportItems)
		.where(like(inspectionAndAcceptanceReportItems.description, "%Laptop%"))
	await db
		.delete(inspectionAndAcceptanceReportItems)
		.where(like(inspectionAndAcceptanceReportItems.description, "%Office Chair%"))
	await db
		.delete(inspectionAndAcceptanceReports)
		.where(like(inspectionAndAcceptanceReports.iarNo, "GAM-%"))
	await db.delete(items).where(like(items.stockNo, "GAM-STK-%"))
	await db.delete(assetRecords).where(like(assetRecords.assetTag, "GAM-ASSET-%"))
	await db.delete(propertyCards).where(like(propertyCards.propertyCardNo, "GAM-%"))
	await db.delete(stockCards).where(like(stockCards.stockCardNo, "GAM-%"))
	await db.delete(requisitionAndIssueSlips).where(like(requisitionAndIssueSlips.risNo, "GAM-%"))
	await db.delete(purchaseRequests).where(like(purchaseRequests.prNo, "GAM-%"))

	await db
		.delete(gamActivityLogs)
		.where(inArray(gamActivityLogs.moduleKey, gamCollectionModuleKeys))
	await db
		.delete(gamPageCollections)
		.where(inArray(gamPageCollections.moduleKey, gamCollectionModuleKeys))
	await db.delete(gamFieldRegistry).where(inArray(gamFieldRegistry.moduleKey, pageModuleKeys))
	await db.delete(todos).where(inArray(todos.authorId, bootstrapUserIds))
	await db
		.delete(securityEvents)
		.where(
			or(
				inArray(securityEvents.userId, bootstrapUserIds),
				like(securityEvents.terminalId, "seed-terminal-%")
			)
		)
	await db.delete(passwordHistory).where(inArray(passwordHistory.userId, bootstrapUserIds))
	await db.delete(verifications).where(like(verifications.identifier, `${DATA_PREFIX}:%`))
	await db.delete(sessions).where(inArray(sessions.userId, bootstrapUserIds))
	await db.delete(twoFactors).where(inArray(twoFactors.userId, bootstrapUserIds))
	await db.delete(userEsigns).where(inArray(userEsigns.userId, bootstrapUserIds))

	for (const userId of bootstrapUserIds) {
		await db
			.delete(accounts)
			.where(and(eq(accounts.providerId, "credential"), eq(accounts.accountId, userId)))
	}

	await db.delete(users).where(inArray(users.id, bootstrapUserIds))
	await db.delete(offices).where(inArray(offices.id, bootstrapOfficeIds))
	await db.delete(buildings).where(inArray(buildings.id, bootstrapBuildingIds))
	await db.delete(departments).where(inArray(departments.id, bootstrapDeptIds))
}

async function insertFinanceDomainSeed(params: {
	recordsTable: any
	lineItemsTable: any
	recordRows: Array<Record<string, unknown>>
	seedRecords: FinanceSeedRecord[]
}) {
	const insertedRecords = await db
		.insert(params.recordsTable)
		.values(params.recordRows)
		.returning({ id: params.recordsTable.id, referenceNo: params.recordsTable.referenceNo })

	const recordIdByReferenceNo = new Map(
		insertedRecords.map((record: { id: number; referenceNo: string }) => [
			record.referenceNo,
			record.id,
		])
	)

	const lineItemRows = buildFinanceLineItemRows(params.seedRecords, recordIdByReferenceNo)
	if (lineItemRows.length > 0) {
		await db.insert(params.lineItemsTable).values(lineItemRows)
	}

	return insertedRecords
}

async function bootstrapDatabase() {
	console.log("🌱 Running complete data bootstrap (expanded users/items)...")

	await cleanup()

	await db.insert(departments).values(departmentRows)
	await db.insert(buildings).values(buildingRows)
	await db.insert(offices).values(officeRows)
	const insertedItems = await db
		.insert(items)
		.values(itemRows)
		.returning({ id: items.id, stockNo: items.stockNo })
	const insertedItemByStockNo = new Map(insertedItems.map(item => [item.stockNo, item.id]))
	const insertedSuppliers = await db
		.insert(suppliers)
		.values(supplierSeedRows)
		.returning({ id: suppliers.id, name: suppliers.name })
	const supplierIdByName = new Map(insertedSuppliers.map(supplier => [supplier.name, supplier.id]))

	const hashedPassword = await hashPasswordForBetterAuth(PASSWORD)

	await db.insert(users).values(
		userRows.map((user, i) => {
			const securityState = userSecurityStateById[user.id] ?? {
				failedLoginCount: 0,
				lockedAt: null,
				lastLoginAt: plusDays(-(i + 1)),
				dormantFlaggedAt: null,
				passwordExpiresAt: plusDays(60 - i),
				mustChangePassword: false,
				isSuspended: false,
			}

			return {
				id: user.id,
				email: user.email,
				name: user.name,
				fullname: user.name,
				username: user.email.split("@")[0] ?? user.id,
				position: user.position,
				userType: user.userType,
				role: user.role,
				isAdmin: user.isAdmin,
				profile: `profile ${i + 1}`,
				officeId: user.officeId,
				firstname: user.firstname,
				lastname: user.lastname,
				image: `https://picsum.photos/HSI-user/${user.id}/200/200`,
				phoneNumber: user.phoneNumber,
				address: user.address,
				nationality: user.nationality,
				birthdate: user.birthdate,
				gender: user.gender,
				emailVerified: true,
				twoFactorEnabled: false,
				lastSeen: securityState.lastLoginAt ?? plusDays(-i),
				isSuspended: securityState.isSuspended,
				failedLoginCount: securityState.failedLoginCount,
				lockedAt: securityState.lockedAt,
				lastLoginAt: securityState.lastLoginAt,
				dormantFlaggedAt: securityState.dormantFlaggedAt,
				passwordExpiresAt: securityState.passwordExpiresAt,
				mustChangePassword: securityState.mustChangePassword,
				createdAt: plusDays(-(30 + i)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	await db.insert(accounts).values(
		userRows.map((user, i) => ({
			id: `${DATA_PREFIX}-acct-${i + 1}`,
			accountId: user.id,
			providerId: "credential",
			userId: user.id,
			password: hashedPassword,
			scope: "initial:full",
			createdAt: plusDays(-(30 + i)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	await db.insert(passwordHistory).values(
		userRows.map((user, i) => ({
			userId: user.id,
			passwordHash: hashedPassword,
			createdAt: plusDays(-(30 + i)),
		}))
	)

	await db.insert(sessions).values(
		userRows.map((user, i) => ({
			id: `${DATA_PREFIX}-session-${i + 1}`,
			token: `${DATA_PREFIX}-token-${i + 1}-${randomUUID()}`,
			userId: user.id,
			expiresAt: plusDays(7 + i),
			ipAddress: `10.0.0.${10 + i}`,
			userAgent: "Agent/1.0",
			createdAt: plusDays(-i),
			updatedAt: plusDays(-i),
		}))
	)

	await db.insert(verifications).values(
		Array.from({ length: 5 }, (_, i) => ({
			id: `${DATA_PREFIX}-verify-${i + 1}`,
			identifier: `${DATA_PREFIX}:verify:${i + 1}`,
			value: `${DATA_PREFIX}-value-${i + 1}`,
			expiresAt: plusDays(2 + i),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	await db.insert(userEsigns).values(
		userRows.map((user, i) => ({
			userId: user.id,
			esign: `https://picsum.photos/HSI-esign/esign-${i + 1}/300/120`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	await db.insert(securityEvents).values(securityEventSeedRows)
	await db.insert(todos).values(
		Array.from({ length: 5 }, (_, i) => ({
			title: `Todo ${i + 1}`,
			completed: i % 2 === 0,
			authorId: userRows[i % userRows.length]?.id ?? primaryUserId,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	await db.insert(financeFiscalYears).values(financeFiscalYearRows)
	await db.insert(financeFundSources).values(financeFundSourceRows)
	await db.insert(financeChartAccounts).values(financeChartAccountRows)
	await db.insert(systemConfigEntries).values(systemConfigEntryRows)
	await db.insert(referenceTableEntries).values(referenceTableEntryRows)
	const insertedIntegrationConfigs = await db
		.insert(integrationConfigs)
		.values(integrationConfigRows)
		.returning({ id: integrationConfigs.id, systemName: integrationConfigs.systemName })
	const integrationIdBySystemName = new Map(
		insertedIntegrationConfigs.map(config => [config.systemName, config.id] as const)
	)
	await db.insert(integrationApiLogs).values(
		integrationApiLogSeedTemplates.map(log => {
			const integrationId = integrationIdBySystemName.get(log.systemName)

			if (!integrationId) {
				throw new Error(`Missing seeded integration config for ${log.systemName}`)
			}

			return {
				integrationId,
				calledAt: log.calledAt,
				direction: log.direction,
				statusCode: log.statusCode,
				payloadSummary: log.payloadSummary,
				durationMs: log.durationMs,
			}
		})
	)
	const insertedTaxTypes = await db
		.insert(taxTypes)
		.values([...taxTypeSeedRows])
		.returning({ id: taxTypes.id, code: taxTypes.code })
	const taxTypeIdByCode = new Map(
		insertedTaxTypes.map(taxType => [taxType.code, taxType.id] as const)
	)
	const resolveTaxTypeId = (code: string | undefined) => {
		if (!code) return null

		const taxTypeId = taxTypeIdByCode.get(code)
		if (!taxTypeId) {
			throw new Error(`Missing seeded tax type for code ${code}`)
		}

		return taxTypeId
	}

	await db.insert(taxScheduleTemplates).values(
		taxTemplateSeedRows.map(template => ({
			name: template.name,
			taxTypeId: resolveTaxTypeId(template.taxTypeCode),
			applicableAccountCodes: [...template.applicableAccountCodes],
			description: template.description,
			isActive: template.isActive,
			createdAt: template.createdAt,
			updatedAt: template.updatedAt,
		}))
	)
	await db.insert(glCurrencies).values([...glCurrencySeedRows])
	await db
		.insert(glPeriods)
		.values(glPeriodSeedDefinitions.map(({ key: _key, ...period }) => period))

	const glJournalAccountRows = await db
		.select({ id: financeChartAccounts.id, accountCode: financeChartAccounts.accountCode })
		.from(financeChartAccounts)
		.where(inArray(financeChartAccounts.accountCode, glJournalLineAccountCodes))
	const glJournalAccountIdByCode = new Map(
		glJournalAccountRows.map(row => [row.accountCode, row.id] as const)
	)

	for (const accountCode of glJournalLineAccountCodes) {
		if (!glJournalAccountIdByCode.has(accountCode)) {
			throw new Error(`Missing seeded GL chart account for ${accountCode}`)
		}
	}

	const insertedGlJournalEntries = await db
		.insert(glJournalEntries)
		.values(
			glJournalEntrySeedDefinitions.map(entry => ({
				entryDate: entry.entryDate,
				description: entry.description,
				referenceNo: entry.referenceNo,
				period: glPeriodLabelByKey.get(entry.periodKey) ?? entry.periodKey,
				currencyCode: entry.currencyCode,
				exchangeRate: entry.exchangeRate,
				status: entry.status,
				fiscalYear: entry.fiscalYear,
				createdById: entry.createdById,
				createdAt: entry.createdAt,
				updatedAt: entry.updatedAt,
			}))
		)
		.returning({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
	const glJournalEntryIdByReferenceNo = new Map(
		insertedGlJournalEntries.map(entry => [entry.referenceNo, entry.id] as const)
	)

	await db.insert(glJournalEntryLines).values(
		glJournalEntrySeedDefinitions.flatMap(entry => {
			const entryId = glJournalEntryIdByReferenceNo.get(entry.referenceNo)
			if (!entryId) {
				throw new Error(`Missing seeded GL journal entry for ${entry.referenceNo}`)
			}

			return entry.lines.map((line, index) => ({
				entryId,
				lineNo: index + 1,
				accountId: glJournalAccountIdByCode.get(line.accountCode) ?? null,
				debitAmount: line.debitAmount,
				creditAmount: line.creditAmount,
				currencyAmount: line.currencyAmount,
				remarks: line.remarks,
				createdAt: entry.createdAt,
				updatedAt: entry.updatedAt,
			}))
		})
	)

	await insertFinanceDomainSeed({
		recordsTable: budgetProposalRecords,
		lineItemsTable: budgetProposalLineItems,
		recordRows: budgetProposalRecordRows,
		seedRecords: budgetProposalSeedRecords,
	})
	await insertFinanceDomainSeed({
		recordsTable: budgetAllocationRecords,
		lineItemsTable: budgetAllocationLineItems,
		recordRows: budgetAllocationRecordRows,
		seedRecords: budgetAllocationSeedRecords,
	})
	await insertFinanceDomainSeed({
		recordsTable: fundReleaseRecords,
		lineItemsTable: fundReleaseLineItems,
		recordRows: fundReleaseRecordRows,
		seedRecords: fundReleaseSeedRecords,
	})
	await insertFinanceDomainSeed({
		recordsTable: revenueCollectionRecords,
		lineItemsTable: revenueCollectionLineItems,
		recordRows: revenueCollectionRecordRows,
		seedRecords: revenueCollectionSeedRecords,
	})
	await insertFinanceDomainSeed({
		recordsTable: expenditureReportRecords,
		lineItemsTable: expenditureReportLineItems,
		recordRows: expenditureReportRecordRows,
		seedRecords: expenditureReportSeedRecords,
	})
	await insertFinanceDomainSeed({
		recordsTable: auditReportRecords,
		lineItemsTable: auditReportLineItems,
		recordRows: auditReportRecordRows,
		seedRecords: auditReportSeedRecords,
	})

	const insertedLguFmsRecords = await db
		.insert(lguFmsRecords)
		.values(lguFmsRecordRows)
		.returning({ id: lguFmsRecords.id, referenceNo: lguFmsRecords.referenceNo })
	const lguFmsRecordIdByReferenceNo = new Map(
		insertedLguFmsRecords.map(record => [record.referenceNo, record.id])
	)

	await db.insert(lguFmsLineItems).values(
		lguFmsSeedRecords.flatMap(record => {
			const recordId = lguFmsRecordIdByReferenceNo.get(record.referenceNo)
			if (!recordId) return []

			return record.lineItems.map((item, index) => ({
				recordId,
				lineNo: index + 1,
				accountCode: item.accountCode,
				particulars: item.particulars,
				amount: item.amount,
				quarter: item.quarter,
				fundSource: item.fundSource,
				remarks: item.remarks ?? null,
				createdAt: record.createdAt,
				updatedAt: record.updatedAt,
			}))
		})
	)

	const insertedPurchaseRequests = await db
		.insert(purchaseRequests)
		.values(purchaseRequestRows)
		.returning({ id: purchaseRequests.id })
	await db.insert(purchaseRequestItems).values(
		insertedPurchaseRequests.flatMap((row, i) => {
			const items = purchaseRequestItemTemplates[i] ?? [
				{
					stockNo: `GAM-STK-${String(i + 1).padStart(4, "0")}`,
					unit: "pcs",
					desc: `Item ${i + 1}`,
					qty: i + 1,
					unitCost: 100,
				},
			]
			return items.map((item, lineIdx) => ({
				purchaseRequestId: row.id,
				lineNo: lineIdx + 1,
				itemId: insertedItemByStockNo.get(item.stockNo) ?? null,
				stockNo: item.stockNo,
				unit: item.unit,
				itemDescription: item.desc,
				quantity: String(item.qty),
				unitCost: String(item.unitCost),
				totalCost: String(item.qty * item.unitCost),
				remarks: "As per approved PR",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}))
		})
	)

	await db.insert(obligationRequests).values(obligationRequestSeedRows)

	const insertedSupplyPurchaseOrders = await db
		.insert(supplyPurchaseOrders)
		.values(
			supplyPurchaseOrderSeedTemplates.map(order => ({
				poNo: order.poNo,
				prReference: order.prReference,
				obrReference: order.obrReference,
				supplierId: supplierIdByName.get(order.supplierName) ?? null,
				totalAmount: order.lineItems
					.reduce((sum, line) => sum + Number(line.lineTotal), 0)
					.toFixed(2),
				expectedDeliveryDate: order.expectedDeliveryDate,
				status: order.status,
				fiscalYear: order.fiscalYear,
				createdAt: order.createdAt,
				updatedAt: order.updatedAt,
			}))
		)
		.returning({ id: supplyPurchaseOrders.id, poNo: supplyPurchaseOrders.poNo })
	const supplyPurchaseOrderIdByNo = new Map(
		insertedSupplyPurchaseOrders.map(order => [order.poNo, order.id])
	)

	await db.insert(supplyPurchaseOrderLines).values(
		supplyPurchaseOrderSeedTemplates.flatMap(order => {
			const poId = supplyPurchaseOrderIdByNo.get(order.poNo)
			if (!poId) return []

			return order.lineItems.map((line, index) => ({
				poId,
				lineNo: index + 1,
				itemDescription: line.itemDescription,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				lineTotal: line.lineTotal,
				createdAt: order.createdAt,
				updatedAt: order.updatedAt,
			}))
		})
	)

	const insertedApInvoices = await db
		.insert(apInvoices)
		.values(
			accountsPayableInvoiceSeedTemplates.map(invoice => ({
				invoiceNo: invoice.invoiceNo,
				supplierId: supplierIdByName.get(invoice.supplierName) ?? null,
				poReference: invoice.poReference,
				invoiceDate: invoice.invoiceDate,
				dueDate: invoice.dueDate,
				totalAmount: invoice.lineItems
					.reduce((sum, line) => sum + Number(line.lineTotal), 0)
					.toFixed(2),
				status: invoice.status,
				fiscalYear: invoice.fiscalYear,
				discrepancyNotes: invoice.discrepancyNotes,
				createdAt: invoice.createdAt,
				updatedAt: invoice.updatedAt,
			}))
		)
		.returning({ id: apInvoices.id, invoiceNo: apInvoices.invoiceNo })
	const apInvoiceIdByNo = new Map(
		insertedApInvoices.map(invoice => [invoice.invoiceNo, invoice.id])
	)

	await db.insert(apInvoiceLines).values(
		accountsPayableInvoiceSeedTemplates.flatMap(invoice => {
			const invoiceId = apInvoiceIdByNo.get(invoice.invoiceNo)
			if (!invoiceId) return []

			return invoice.lineItems.map((line, index) => ({
				invoiceId,
				lineNo: index + 1,
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				lineTotal: line.lineTotal,
				accountCode: line.accountCode,
				taxTypeId: resolveTaxTypeId(line.taxTypeCode),
				remarks: line.remarks,
				createdAt: invoice.createdAt,
				updatedAt: invoice.updatedAt,
			}))
		})
	)

	await db.insert(apPayments).values(
		accountsPayablePaymentSeedTemplates.flatMap(payment => {
			const invoiceId = apInvoiceIdByNo.get(payment.invoiceNo)
			const invoiceSeed = accountsPayableInvoiceSeedTemplates.find(
				invoice => invoice.invoiceNo === payment.invoiceNo
			)
			if (!invoiceId || !invoiceSeed) return []

			return {
				paymentDate: payment.paymentDate,
				invoiceId,
				amountPaid: invoiceSeed.lineItems
					.reduce((sum, line) => sum + Number(line.lineTotal), 0)
					.toFixed(2),
				paymentMethod: payment.paymentMethod,
				bankReference: payment.bankReference,
				recordedById: payment.recordedById,
				createdAt: payment.createdAt,
				updatedAt: payment.updatedAt,
			}
		})
	)

	const insertedArInvoices = await db
		.insert(arInvoices)
		.values(
			accountsReceivableInvoiceSeedTemplates.map(invoice => ({
				invoiceNo: invoice.invoiceNo,
				memberCustomerName: invoice.memberCustomerName,
				creditLimit: invoice.creditLimit,
				invoiceDate: invoice.invoiceDate,
				dueDate: invoice.dueDate,
				paymentTerms: invoice.paymentTerms,
				totalAmount: invoice.lineItems
					.reduce((sum, line) => sum + Number(line.lineTotal), 0)
					.toFixed(2),
				amountPaid: invoice.amountPaid,
				status: invoice.status,
				fiscalYear: invoice.fiscalYear,
				createdAt: invoice.createdAt,
				updatedAt: invoice.updatedAt,
			}))
		)
		.returning({ id: arInvoices.id, invoiceNo: arInvoices.invoiceNo })
	const arInvoiceIdByNo = new Map(
		insertedArInvoices.map(invoice => [invoice.invoiceNo, invoice.id])
	)

	await db.insert(arInvoiceLines).values(
		accountsReceivableInvoiceSeedTemplates.flatMap(invoice => {
			const invoiceId = arInvoiceIdByNo.get(invoice.invoiceNo)
			if (!invoiceId) return []

			return invoice.lineItems.map((line, index) => ({
				invoiceId,
				lineNo: index + 1,
				description: line.description,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				lineTotal: line.lineTotal,
				accountCode: line.accountCode,
				taxTypeId: resolveTaxTypeId(line.taxTypeCode),
				createdAt: invoice.createdAt,
				updatedAt: invoice.updatedAt,
			}))
		})
	)

	await db.insert(arPayments).values(
		accountsReceivablePaymentSeedTemplates.flatMap(payment => {
			const invoiceId = arInvoiceIdByNo.get(payment.invoiceNo)
			if (!invoiceId) return []

			return {
				paymentDate: payment.paymentDate,
				invoiceId,
				amountPaid: payment.amountPaid,
				paymentMethod: payment.paymentMethod,
				receiptNo: payment.receiptNo,
				recordedById: payment.recordedById,
				createdAt: payment.createdAt,
				updatedAt: payment.updatedAt,
			}
		})
	)

	const insertedBillingRecords = await db
		.insert(billingRecords)
		.values(
			billingRecordSeedTemplates.map(record => ({
				billNo: record.billNo,
				payeeName: record.payeeName,
				fundCode: record.fundCode,
				totalAmount: record.lineItems
					.reduce((sum, line) => sum + Number(line.amount), 0)
					.toFixed(2),
				amountCollected: record.amountCollected,
				dueDate: record.dueDate,
				paymentReferenceNo: record.paymentReferenceNo,
				status: record.status,
				fiscalYear: record.fiscalYear,
				createdAt: record.createdAt,
				updatedAt: record.updatedAt,
			}))
		)
		.returning({ id: billingRecords.id, billNo: billingRecords.billNo })
	const billingRecordIdByNo = new Map(
		insertedBillingRecords.map(record => [record.billNo, record.id])
	)

	await db.insert(billingRecordLines).values(
		billingRecordSeedTemplates.flatMap(record => {
			const billingRecordId = billingRecordIdByNo.get(record.billNo)
			if (!billingRecordId) return []

			return record.lineItems.map((line, index) => ({
				billingRecordId,
				lineNo: index + 1,
				description: line.description,
				amount: line.amount,
				createdAt: record.createdAt,
				updatedAt: record.updatedAt,
			}))
		})
	)

	await db.insert(billingCollections).values(
		billingCollectionSeedTemplates.flatMap(collection => {
			const billingRecordId = billingRecordIdByNo.get(collection.billNo)
			if (!billingRecordId) return []

			return {
				billingRecordId,
				collectionDate: collection.collectionDate,
				amountCollected: collection.amountCollected,
				paymentMethod: collection.paymentMethod,
				receiptNo: collection.receiptNo,
				recordedById: collection.recordedById,
				createdAt: collection.createdAt,
				updatedAt: collection.updatedAt,
			}
		})
	)

	await db.insert(taxComputationRecords).values(
		taxComputationSeedRows.map(record => ({
			period: record.period,
			taxTypeId: resolveTaxTypeId(record.taxTypeCode),
			taxableAmount: record.taxableAmount,
			computedTax: record.computedTax,
			adjustments: record.adjustments,
			finalTax: record.finalTax,
			status: record.status,
			fiscalYear: record.fiscalYear,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		}))
	)

	const insertedTreasuryBankAccounts = await db
		.insert(treasuryBankAccounts)
		.values(
			treasuryBankAccountSeedTemplates.map(account => ({
				accountName: account.accountName,
				bankName: account.bankName,
				accountNo: account.accountNo,
				currencyCode: account.currencyCode,
				currentBalance: account.currentBalance,
				lastStatementDate: account.lastStatementDate,
				status: account.status,
				createdAt: account.createdAt,
				updatedAt: account.updatedAt,
			}))
		)
		.returning({ id: treasuryBankAccounts.id, accountNo: treasuryBankAccounts.accountNo })
	const treasuryBankAccountIdByNo = new Map(
		insertedTreasuryBankAccounts.map(account => [account.accountNo, account.id] as const)
	)

	const treasuryGlAccountCodes = Array.from(
		new Set(
			treasuryBankTransactionSeedTemplates.flatMap(transaction =>
				transaction.glAccountCode ? [transaction.glAccountCode] : []
			)
		)
	)
	const treasuryGlAccountRows =
		treasuryGlAccountCodes.length > 0
			? await db
					.select({ id: financeChartAccounts.id, accountCode: financeChartAccounts.accountCode })
					.from(financeChartAccounts)
					.where(inArray(financeChartAccounts.accountCode, treasuryGlAccountCodes))
			: []
	const treasuryGlAccountIdByCode = new Map(
		treasuryGlAccountRows.map(account => [account.accountCode, account.id] as const)
	)

	for (const accountCode of treasuryGlAccountCodes) {
		if (!treasuryGlAccountIdByCode.has(accountCode)) {
			throw new Error(`Missing seeded Treasury chart account for ${accountCode}`)
		}
	}

	await db.insert(treasuryBankTransactions).values(
		treasuryBankTransactionSeedTemplates.flatMap(transaction => {
			const bankAccountId = treasuryBankAccountIdByNo.get(transaction.bankAccountNo)
			if (!bankAccountId) return []

			return {
				bankAccountId,
				transactionDate: transaction.transactionDate,
				description: transaction.description,
				debitAmount: transaction.debitAmount,
				creditAmount: transaction.creditAmount,
				referenceNo: transaction.referenceNo,
				glAccountId: transaction.glAccountCode
					? (treasuryGlAccountIdByCode.get(transaction.glAccountCode) ?? null)
					: null,
				isReconciled: transaction.isReconciled,
				createdAt: transaction.createdAt,
				updatedAt: transaction.updatedAt,
			}
		})
	)

	const insertedReconciliationSessions = await db
		.insert(reconciliationSessions)
		.values(
			reconciliationSessionSeedTemplates.map(session => ({
				period: session.period,
				dataSource: session.dataSource,
				importDate: session.importDate,
				status: session.status,
				completedById: session.completedById,
				createdAt: session.createdAt,
				updatedAt: session.updatedAt,
			}))
		)
		.returning({ id: reconciliationSessions.id })

	await db.insert(reconciliationItems).values(
		reconciliationSessionSeedTemplates.flatMap((session, sessionIndex) => {
			const sessionId = insertedReconciliationSessions[sessionIndex]?.id
			if (!sessionId) return []

			return session.items.map(item => ({
				sessionId,
				internalRef: item.internalRef,
				externalRef: item.externalRef,
				amount: item.amount,
				matchStatus: item.matchStatus,
				resolutionNotes: item.resolutionNotes,
				createdAt: item.createdAt,
				updatedAt: item.updatedAt,
			}))
		})
	)

	const insertedDeliveryReceipts = await db
		.insert(deliveryReceipts)
		.values(
			deliveryReceiptSeedTemplates.flatMap(receipt => {
				const poId = supplyPurchaseOrderIdByNo.get(receipt.poNo)
				if (!poId) return []

				return {
					drNo: receipt.drNo,
					poId,
					supplierId: supplierIdByName.get(receipt.supplierName) ?? null,
					deliveryDate: receipt.deliveryDate,
					status: receipt.status,
					createdById: receipt.createdById,
					createdAt: receipt.createdAt,
					updatedAt: receipt.updatedAt,
				}
			})
		)
		.returning({ id: deliveryReceipts.id, drNo: deliveryReceipts.drNo })
	const deliveryReceiptIdByNo = new Map(
		insertedDeliveryReceipts.map(receipt => [receipt.drNo, receipt.id])
	)

	await db.insert(deliveryReceiptLines).values(
		deliveryReceiptSeedTemplates.flatMap(receipt => {
			const drId = deliveryReceiptIdByNo.get(receipt.drNo)
			if (!drId) return []

			return receipt.lineItems.map((line, index) => ({
				drId,
				lineNo: index + 1,
				itemDescription: line.itemDescription,
				quantityReceived: line.quantityReceived,
				condition: line.condition,
				remarks: line.remarks,
				createdAt: receipt.createdAt,
				updatedAt: receipt.updatedAt,
			}))
		})
	)

	await db.insert(inspectionPurchaseOrders).values(
		inspectionPurchaseOrderSeedTemplates.flatMap(inspection => {
			const supplyPoId = supplyPurchaseOrderIdByNo.get(inspection.poNo)
			if (!supplyPoId) return []

			return {
				inspectionPoNo: inspection.inspectionPoNo,
				supplyPoId,
				inspectorName: inspection.inspectorName,
				inspectionDate: inspection.inspectionDate,
				findings: inspection.findings,
				status: inspection.status,
				createdAt: inspection.createdAt,
				updatedAt: inspection.updatedAt,
			}
		})
	)

	const insertedRisRows = await db
		.insert(requisitionAndIssueSlips)
		.values(
			requisitionAndIssueSlipRows.map((row, i) => {
				const linkedPr =
					purchaseRequestRows.find(pr => pr.prNo === row.requestRef) ??
					purchaseRequestRows[i % purchaseRequestRows.length]
				const linkedOffice = officeRows.find(office => office.id === row.officeId) ?? officeRows[0]
				const linkedDepartment =
					departmentRows.find(
						department => department.id === (linkedOffice?.departmentId ?? null)
					) ?? departmentRows[0]
				return {
					risNo: row.risNo,
					purchaseRequestRef: row.requestRef,
					pickingStrategy: "FIFO",
					entityName: linkedPr?.entityName ?? "HSI Asset Management Division",
					fundCluster: linkedPr?.fundCluster ?? "101-1",
					division: linkedDepartment?.name ?? "General Services",
					officeName: linkedOffice?.name ?? "End-User Service Desk",
					responsibilityCenterCode:
						linkedPr?.responsibilityCenterCode ?? `RCC-2026-${String(i + 1).padStart(2, "0")}`,
					purpose: linkedPr?.purpose ?? row.remarks,
					status: row.status,
					officeId: row.officeId,
					processedById: row.processedById,
					remarks: row.remarks,
					requestedByName: row.requisitioner,
					requestedByDesignation: userRows[3]?.position ?? "Administrative Aide",
					requestedByDate: row.createdAt,
					approvedByName: row.approver,
					approvedByDesignation: "Administrative Officer V",
					approvedByDate: row.updatedAt,
					issuedByName: userRows[1]?.name ?? "Supply Officer",
					issuedByDesignation: "Supply Officer",
					issuedByDate: row.issueDate,
					receivedByName: userRows[3]?.name ?? "End User",
					receivedByDesignation: userRows[3]?.position ?? "Administrative Aide",
					receivedByDate: row.updatedAt,
					issueDate: row.issueDate,
					createdAt: row.createdAt,
					updatedAt: row.updatedAt,
				}
			})
		)
		.returning({
			id: requisitionAndIssueSlips.id,
			risNo: requisitionAndIssueSlips.risNo,
		})
	const risCollectionByNo = new Map(risCollectionRecords.map(record => [record.risNo, record]))
	await db.insert(requisitionAndIssueSlipItems).values(
		insertedRisRows.flatMap((risRow, i) => {
			const linkedRecord = risCollectionByNo.get(risRow.risNo)
			const linkedItems = linkedRecord?.items ?? []
			return linkedItems.map((item, lineIndex) => ({
				requisitionAndIssueSlipId: risRow.id,
				lineNo: lineIndex + 1,
				stockNo: item.stockNo,
				unit: item.unit,
				description: item.description,
				quantityRequested: String(item.requestedQty),
				stockAvailable: item.stockAvailable,
				quantityIssued: String(item.issuedQty),
				remarks: item.remarks ?? `Issued via ${risRow.risNo}`,
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}))
		})
	)
	await db.insert(stockCards).values(
		stockCardRows.map(row => ({
			...row,
			inventoryItemId: insertedItemByStockNo.get(row.itemCode) ?? null,
		}))
	)
	const insertedPropertyCards = await db
		.insert(propertyCards)
		.values(
			propertyCardRows.map(row => ({
				...row,
				inventoryItemId: insertedItemByStockNo.get(row.propertyNo) ?? null,
			}))
		)
		.returning({ id: propertyCards.id })
	await db.insert(propertyCardEntries).values(
		insertedPropertyCards.map((row, i) => {
			const cardSeed = propertyCardRows[i]
			const linkedInventoryItem = inventoryPageItemByCode.get(cardSeed?.propertyNo ?? "")
			const receiptQty = Math.max(1, Math.floor((linkedInventoryItem?.quantity ?? 3 + i) / 2))
			const issueQty = Math.max(0, Math.min(receiptQty - 1, 1 + (i % 2)))
			const balanceQty = Math.max(0, receiptQty - issueQty)
			const unitCost = linkedInventoryItem?.unitCost ?? 8500 + i * 1200
			return {
				propertyCardId: row.id,
				lineNo: 1,
				entryDate: plusDays(-(i + 1)),
				referenceParNo: cardSeed?.referenceDoc ?? `GAM-PAR-2026-${String(i + 1).padStart(4, "0")}`,
				receiptQty: String(receiptQty),
				issueTransferDisposalQty: String(issueQty),
				issueTransferDisposalOfficeOfficer:
					cardSeed?.custodian ??
					generatedEnduserRows[i % Math.max(1, generatedEnduserRows.length)]?.name ??
					userRows[3]?.name ??
					"Officer",
				balanceQty: String(balanceQty),
				amount: String(balanceQty * unitCost),
				remarks: `Linked to inventory item ${cardSeed?.propertyNo ?? "N/A"}`,
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const supplyOfficeId = officeRows[0]?.id ?? null
	const endUserOfficeId = officeRows[3]?.id ?? supplyOfficeId
	const ictOfficeId = officeRows[4]?.id ?? supplyOfficeId
	const supplyOfficerId = userRows[1]?.id ?? primaryUserId
	const inspectionOfficerId = userRows[2]?.id ?? primaryUserId
	const endUserId = userRows[3]?.id ?? primaryUserId
	const accountingOfficerId = userRows[4]?.id ?? primaryUserId
	const approvingOfficerId = userRows[0]?.id ?? primaryUserId
	const acquiredOnlyDate = plusDays(-14)
	const issuedAssetAcquiredDate = plusDays(-45)
	const issuedAssetIssuedDate = plusDays(-32)
	const disposedAssetAcquiredDate = plusDays(-420)
	const disposedAssetIssuedDate = plusDays(-390)
	const disposedAssetTransferDate = plusDays(-260)
	const disposedAssetPulloutDate = plusDays(-24)
	const disposedAssetReturnDate = plusDays(-20)
	const disposedAssetDate = plusDays(-6)

	const insertedAssetRecords = await db
		.insert(assetRecords)
		.values([
			{
				assetTag: `GAM-ASSET-${currentFiscalYear}-0001`,
				description: "Conference Table 8-Seater",
				classification: "Furniture & Fixtures",
				acquisitionDate: acquiredOnlyDate,
				acquisitionCost: "85000.00",
				usefulLifeMonths: 120,
				linkedDrNo: `GAM-DR-${currentFiscalYear}-0001`,
				status: "Acquired",
				currentHolderId: null,
				currentOfficeId: supplyOfficeId,
				createdById: supplyOfficerId,
				createdAt: acquiredOnlyDate,
				updatedAt: acquiredOnlyDate,
			},
			{
				assetTag: `GAM-ASSET-${currentFiscalYear}-0002`,
				description: "Laptop Computer, HP ProBook 450 G9",
				classification: "ICT Equipment",
				acquisitionDate: issuedAssetAcquiredDate,
				acquisitionCost: "62000.00",
				usefulLifeMonths: 60,
				linkedDrNo: `GAM-DR-${currentFiscalYear}-0002`,
				status: "Issued",
				currentHolderId: endUserId,
				currentOfficeId: endUserOfficeId,
				createdById: supplyOfficerId,
				createdAt: issuedAssetAcquiredDate,
				updatedAt: issuedAssetIssuedDate,
			},
			{
				assetTag: `GAM-ASSET-${currentFiscalYear}-0003`,
				description: "Dell OptiPlex 3090 Desktop Computer",
				classification: "ICT Equipment",
				acquisitionDate: disposedAssetAcquiredDate,
				acquisitionCost: "54000.00",
				usefulLifeMonths: 60,
				linkedDrNo: `GAM-DR-${currentFiscalYear}-0003`,
				status: "Disposed",
				currentHolderId: null,
				currentOfficeId: supplyOfficeId,
				createdById: supplyOfficerId,
				createdAt: disposedAssetAcquiredDate,
				updatedAt: disposedAssetDate,
			},
		])
		.returning({ id: assetRecords.id, assetTag: assetRecords.assetTag })
	const assetIdByTag = new Map(insertedAssetRecords.map(asset => [asset.assetTag, asset.id]))
	const getRequiredAssetId = (assetTag: string) => {
		const assetId = assetIdByTag.get(assetTag)
		if (!assetId) {
			throw new Error(`Missing seeded asset record for ${assetTag}`)
		}

		return assetId
	}

	type AssetLifecycleEventInsert = typeof assetLifecycleEvents.$inferInsert
	const assetLifecycleSeedRows: AssetLifecycleEventInsert[] = [
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0001`),
			eventType: "Acquisition",
			eventDate: acquiredOnlyDate,
			fromHolderId: null,
			toHolderId: null,
			fromOfficeId: null,
			toOfficeId: supplyOfficeId,
			reason: "Received, tagged, and staged in the supply office.",
			condition: "Brand new",
			recordedById: supplyOfficerId,
			remarks: JSON.stringify({ text: "Initial acquisition baseline." }),
			createdAt: acquiredOnlyDate,
			updatedAt: acquiredOnlyDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0002`),
			eventType: "Acquisition",
			eventDate: issuedAssetAcquiredDate,
			fromHolderId: null,
			toHolderId: null,
			fromOfficeId: null,
			toOfficeId: supplyOfficeId,
			reason: "Delivered and accepted by the supply office.",
			condition: "Brand new",
			recordedById: supplyOfficerId,
			remarks: JSON.stringify({ text: "Prepared for end-user issuance." }),
			createdAt: issuedAssetAcquiredDate,
			updatedAt: issuedAssetAcquiredDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0002`),
			eventType: "Issuance",
			eventDate: issuedAssetIssuedDate,
			fromHolderId: null,
			toHolderId: endUserId,
			fromOfficeId: supplyOfficeId,
			toOfficeId: endUserOfficeId,
			reason: "Issued to the end-user service desk for day-to-day operations.",
			condition: "Good working condition",
			recordedById: supplyOfficerId,
			remarks: JSON.stringify({ text: "Accountability transferred to end user." }),
			createdAt: issuedAssetIssuedDate,
			updatedAt: issuedAssetIssuedDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0003`),
			eventType: "Acquisition",
			eventDate: disposedAssetAcquiredDate,
			fromHolderId: null,
			toHolderId: null,
			fromOfficeId: null,
			toOfficeId: supplyOfficeId,
			reason: "Delivered to the central supply office and tagged.",
			condition: "Brand new",
			recordedById: supplyOfficerId,
			remarks: JSON.stringify({ text: "Seeded acquisition for lifecycle demo." }),
			createdAt: disposedAssetAcquiredDate,
			updatedAt: disposedAssetAcquiredDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0003`),
			eventType: "Issuance",
			eventDate: disposedAssetIssuedDate,
			fromHolderId: null,
			toHolderId: endUserId,
			fromOfficeId: supplyOfficeId,
			toOfficeId: endUserOfficeId,
			reason: "Issued for operational desktop use.",
			condition: "Good working condition",
			recordedById: supplyOfficerId,
			remarks: JSON.stringify({ text: "Initial custody assigned to end user." }),
			createdAt: disposedAssetIssuedDate,
			updatedAt: disposedAssetIssuedDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0003`),
			eventType: "Transfer",
			eventDate: disposedAssetTransferDate,
			fromHolderId: endUserId,
			toHolderId: accountingOfficerId,
			fromOfficeId: endUserOfficeId,
			toOfficeId: ictOfficeId,
			reason: "Transferred to ICT asset control for a workstation refresh cycle.",
			condition: "Serviceable",
			recordedById: supplyOfficerId,
			remarks: JSON.stringify({ text: "Custody reassigned after office realignment." }),
			createdAt: disposedAssetTransferDate,
			updatedAt: disposedAssetTransferDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0003`),
			eventType: "Pullout",
			eventDate: disposedAssetPulloutDate,
			fromHolderId: accountingOfficerId,
			toHolderId: null,
			fromOfficeId: ictOfficeId,
			toOfficeId: supplyOfficeId,
			reason: "Pulled out after repeated motherboard failures during inspection.",
			condition: "Unserviceable",
			recordedById: inspectionOfficerId,
			remarks: JSON.stringify({
				text: "Removed from active use for disposal committee evaluation.",
				expectedReturnDate: disposedAssetReturnDate.toISOString().slice(0, 10),
			}),
			createdAt: disposedAssetPulloutDate,
			updatedAt: disposedAssetPulloutDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0003`),
			eventType: "Return",
			eventDate: disposedAssetReturnDate,
			fromHolderId: null,
			toHolderId: null,
			fromOfficeId: supplyOfficeId,
			toOfficeId: supplyOfficeId,
			reason: "Inspection completed and asset returned to custodial storage pending final action.",
			condition: "Beyond economical repair",
			recordedById: inspectionOfficerId,
			remarks: JSON.stringify({ text: "Ready for disposal processing." }),
			createdAt: disposedAssetReturnDate,
			updatedAt: disposedAssetReturnDate,
		},
		{
			assetId: getRequiredAssetId(`GAM-ASSET-${currentFiscalYear}-0003`),
			eventType: "Disposal",
			eventDate: disposedAssetDate,
			fromHolderId: null,
			toHolderId: null,
			fromOfficeId: supplyOfficeId,
			toOfficeId: null,
			reason: "Approved for write-off after inspection and disposal committee review.",
			condition: "Condemned",
			recordedById: approvingOfficerId,
			remarks: JSON.stringify({ text: "Lifecycle closed through disposal." }),
			createdAt: disposedAssetDate,
			updatedAt: disposedAssetDate,
		},
	]
	const assetLifecycleInsertRows = assetLifecycleSeedRows.filter(
		(event): event is AssetLifecycleEventInsert & { assetId: number } =>
			typeof event.assetId === "number"
	)

	await db.insert(assetLifecycleEvents).values(assetLifecycleInsertRows)

	const disposedAssetId = assetIdByTag.get(`GAM-ASSET-${currentFiscalYear}-0003`)
	if (disposedAssetId) {
		await db.insert(assetDisposalRecords).values({
			assetId: disposedAssetId,
			disposalMethod: "Write-off",
			disposalDate: disposedAssetDate,
			appraisedValue: "3500.00",
			disposalProceeds: "0.00",
			approvedById: approvingOfficerId,
			inspectionConfirmedById: inspectionOfficerId,
			createdAt: disposedAssetDate,
			updatedAt: disposedAssetDate,
		})
	}

	const insertedIars = await db
		.insert(inspectionAndAcceptanceReports)
		.values(
			iarRows.map((row, i) => ({
				...row,
				purchaseRequestId: insertedPurchaseRequests[i]?.id ?? null,
			}))
		)
		.returning({
			id: inspectionAndAcceptanceReports.id,
			purchaseRequestId: inspectionAndAcceptanceReports.purchaseRequestId,
		})

	// IAR line items — enables IAR page to show per-item table rows
	const iarItemsData: Array<{
		iarIndex: number
		lineNo: number
		stockNo: string
		description: string
		unit: string
		quantity: string
		unitCost: string
		totalAmount: string
		remarks: string
	}> = [
		// IAR-0001: Bond Paper 50 reams @ 280, Printer Ink 10 ctg @ 850, Ballpen 200 pcs @ 15
		{
			iarIndex: 0,
			lineNo: 1,
			stockNo: "GAM-STK-0001",
			description: "Bond Paper, A4, 80gsm",
			unit: "ream",
			quantity: "50",
			unitCost: "280",
			totalAmount: "14000",
			remarks: "Conforms to specs",
		},
		{
			iarIndex: 0,
			lineNo: 2,
			stockNo: "GAM-STK-0002",
			description: "Printer Ink Cartridge, HP 680 Black",
			unit: "ctg",
			quantity: "10",
			unitCost: "850",
			totalAmount: "8500",
			remarks: "Conforms to specs",
		},
		{
			iarIndex: 0,
			lineNo: 3,
			stockNo: "GAM-STK-0003",
			description: "Ballpen, BIC Cristal, Blue",
			unit: "pcs",
			quantity: "200",
			unitCost: "15",
			totalAmount: "3000",
			remarks: "Conforms to specs",
		},
		// IAR-0002: Bond Paper 100 reams, Printer Ink 20 ctg (2 rejected from Bond Paper)
		{
			iarIndex: 1,
			lineNo: 1,
			stockNo: "GAM-STK-0001",
			description: "Bond Paper, A4, 80gsm",
			unit: "ream",
			quantity: "100",
			unitCost: "280",
			totalAmount: "28000",
			remarks: "2 reams rejected — damaged packaging",
		},
		{
			iarIndex: 1,
			lineNo: 2,
			stockNo: "GAM-STK-0002",
			description: "Printer Ink Cartridge, HP 680 Black",
			unit: "ctg",
			quantity: "20",
			unitCost: "850",
			totalAmount: "17000",
			remarks: "Conforms to specs",
		},
		// IAR-0003: Laptop 3 units @ 58000, Office Chair 3 units @ 8500
		{
			iarIndex: 2,
			lineNo: 1,
			stockNo: "GAM-STK-0004",
			description: "Laptop Computer, HP ProBook 450 G9",
			unit: "unit",
			quantity: "3",
			unitCost: "58000",
			totalAmount: "174000",
			remarks: "All units tested and functional",
		},
		{
			iarIndex: 2,
			lineNo: 2,
			stockNo: "GAM-STK-0005",
			description: "Office Chair, Ergonomic Mesh, Black",
			unit: "unit",
			quantity: "3",
			unitCost: "8500",
			totalAmount: "25500",
			remarks: "Assembled and inspected",
		},
		// IAR-0004: Ballpen 500 pcs @ 15
		{
			iarIndex: 3,
			lineNo: 1,
			stockNo: "GAM-STK-0003",
			description: "Ballpen, BIC Cristal, Blue",
			unit: "pcs",
			quantity: "500",
			unitCost: "15",
			totalAmount: "7500",
			remarks: "Conforms to specs",
		},
		// IAR-0005: Printer Ink 15 ctg @ 850, Bond Paper 30 reams @ 280 (NOT yet posted to inventory)
		{
			iarIndex: 4,
			lineNo: 1,
			stockNo: "GAM-STK-0002",
			description: "Printer Ink Cartridge, HP 680 Black",
			unit: "ctg",
			quantity: "15",
			unitCost: "850",
			totalAmount: "12750",
			remarks: "Conforms to specs",
		},
		{
			iarIndex: 4,
			lineNo: 2,
			stockNo: "GAM-STK-0001",
			description: "Bond Paper, A4, 80gsm",
			unit: "ream",
			quantity: "30",
			unitCost: "280",
			totalAmount: "8400",
			remarks: "Conforms to specs",
		},
	]

	await db.insert(inspectionAndAcceptanceReportItems).values(
		iarItemsData.map(item => {
			const iar = insertedIars[item.iarIndex]
			if (!iar) throw new Error(`IAR at index ${item.iarIndex} not found`)
			return {
				inspectionAndAcceptanceReportId: iar.id,
				lineNo: item.lineNo,
				stockNo: item.stockNo,
				description: item.description,
				unit: item.unit,
				quantity: item.quantity,
				unitCost: item.unitCost,
				totalAmount: item.totalAmount,
				remarks: item.remarks,
				createdAt: iarRows[item.iarIndex]?.deliveryDate ?? new Date(),
				updatedAt: iarRows[item.iarIndex]?.deliveryDate ?? new Date(),
			}
		})
	)

	// Explicit batch definitions: correctly linked to IARs/items with historical dates for depreciable assets
	// Depreciable assets use past acquisition dates so the depreciation page shows meaningful values:
	//   Laptop: 912 days (≈30 months) elapsed, 60-month life → accDep = (58000–5800)/60 × 30 = 26,100
	//   Chair:  1096 days (≈36 months) elapsed, 84-month life → accDep = (8500–850)/84 × 36 ≈ 3,278.57
	const inventoryBatchDefs = [
		// IAR-0001: Office Supplies Q1 (acquired 5 days ago)
		{
			iarIdx: 0,
			stockNo: "GAM-STK-0001",
			batchNo: "GAM-BATCH-0001",
			qty: 50,
			unitCost: 280,
			daysAgo: 5,
			accDep: 0,
		},
		{
			iarIdx: 0,
			stockNo: "GAM-STK-0002",
			batchNo: "GAM-BATCH-0002",
			qty: 10,
			unitCost: 850,
			daysAgo: 5,
			accDep: 0,
		},
		{
			iarIdx: 0,
			stockNo: "GAM-STK-0003",
			batchNo: "GAM-BATCH-0003",
			qty: 200,
			unitCost: 15,
			daysAgo: 5,
			accDep: 0,
		},
		// IAR-0002: Bond Paper & Ink Restocking (acquired 4 days ago)
		{
			iarIdx: 1,
			stockNo: "GAM-STK-0001",
			batchNo: "GAM-BATCH-0004",
			qty: 100,
			unitCost: 280,
			daysAgo: 4,
			accDep: 0,
		},
		{
			iarIdx: 1,
			stockNo: "GAM-STK-0002",
			batchNo: "GAM-BATCH-0005",
			qty: 20,
			unitCost: 850,
			daysAgo: 4,
			accDep: 0,
		},
		// IAR-0003: IT Equipment — historical acquisition dates for meaningful depreciation
		{
			iarIdx: 2,
			stockNo: "GAM-STK-0004",
			batchNo: "GAM-BATCH-0006",
			qty: 3,
			unitCost: 58000,
			daysAgo: 912,
			accDep: 26100,
		},
		{
			iarIdx: 2,
			stockNo: "GAM-STK-0005",
			batchNo: "GAM-BATCH-0007",
			qty: 3,
			unitCost: 8500,
			daysAgo: 1096,
			accDep: 3278.57,
		},
		// IAR-0004: Writing Materials Bulk (acquired 2 days ago)
		{
			iarIdx: 3,
			stockNo: "GAM-STK-0003",
			batchNo: "GAM-BATCH-0008",
			qty: 500,
			unitCost: 15,
			daysAgo: 2,
			accDep: 0,
			trail: null,
		},
		// Standalone depreciable items (no IAR) — pre-initialized with depreciation trails
		{
			iarIdx: null,
			stockNo: "GAM-STK-0006",
			batchNo: "GAM-BATCH-0009",
			qty: 1,
			unitCost: 28000,
			daysAgo: 548,
			accDep: 0,
			trail: generateDepreciationTrail(28000, 548, 60),
		},
		{
			iarIdx: null,
			stockNo: "GAM-STK-0007",
			batchNo: "GAM-BATCH-0010",
			qty: 1,
			unitCost: 35000,
			daysAgo: 1460,
			accDep: 0,
			trail: generateDepreciationTrail(35000, 1460, 60),
		},
		{
			iarIdx: null,
			stockNo: "GAM-STK-0008",
			batchNo: "GAM-BATCH-0011",
			qty: 1,
			unitCost: 45000,
			daysAgo: 1825,
			accDep: 0,
			trail: generateDepreciationTrail(45000, 1825, 120),
		},
		{
			iarIdx: null,
			stockNo: "GAM-STK-0009",
			batchNo: "GAM-BATCH-0012",
			qty: 1,
			unitCost: 22000,
			daysAgo: 183,
			accDep: 0,
			trail: generateDepreciationTrail(22000, 183, 60),
		},
		{
			iarIdx: null,
			stockNo: "GAM-STK-0010",
			batchNo: "GAM-BATCH-0013",
			qty: 1,
			unitCost: 15000,
			daysAgo: 1035,
			accDep: 0,
			trail: generateDepreciationTrail(15000, 1035, 36),
		},
		...catalogItems.slice(10).map((item, index) => {
			const isSupply = item.category === "Supplies"
			const isPpe = item.category === "PPE"
			const daysAgo = 20 + index * 3
			const qty = isSupply ? 80 + (index % 5) * 20 : 1 + (index % 3)
			const unitCost = isSupply
				? 120 + index * 18
				: isPpe
					? 18000 + index * 1400
					: 8000 + index * 950
			const usefulLifeMonths = item.estimatedUsefulLifeMonths ?? 0
			return {
				iarIdx: null,
				stockNo: item.stockNo,
				batchNo: `GAM-BATCH-${String(14 + index).padStart(4, "0")}`,
				qty,
				unitCost,
				daysAgo,
				accDep: 0,
				trail:
					usefulLifeMonths > 0
						? generateDepreciationTrail(unitCost, daysAgo, usefulLifeMonths)
						: null,
			}
		}),
	]
	const warehouseByStockNo: Record<string, string> = {
		"GAM-STK-0001": "Supply Warehouse A",
		"GAM-STK-0002": "Supply Warehouse A",
		"GAM-STK-0003": "Supply Warehouse A",
		"GAM-STK-0004": "IT Equipment Storage",
		"GAM-STK-0005": "Property Storage Room",
		"GAM-STK-0006": "IT Equipment Storage",
		"GAM-STK-0007": "IT Equipment Storage",
		"GAM-STK-0008": "Property Storage Room",
		"GAM-STK-0009": "IT Equipment Storage",
		"GAM-STK-0010": "Property Storage Room",
		...Object.fromEntries(
			catalogItems
				.slice(10)
				.map(item => [
					item.stockNo,
					item.category === "Supplies"
						? "Supply Warehouse B"
						: item.category === "Semi-Expendable"
							? "IT Equipment Storage"
							: "Property Storage Room",
				])
		),
	}
	const catalogByStockNo = new Map(catalogItems.map(item => [item.stockNo, item]))
	await db.insert(inventoryBatches).values(
		inventoryBatchDefs.flatMap(def => {
			const itemId = insertedItemByStockNo.get(def.stockNo)
			if (!itemId) return []
			const iarId = def.iarIdx !== null ? (insertedIars[def.iarIdx]?.id ?? null) : null
			if (def.iarIdx !== null && !iarId) return []
			const category = catalogByStockNo.get(def.stockNo)?.category
			let seededExpiryDate: Date | null = null
			if (category === "Supplies") {
				const expiryPattern = def.daysAgo % 5
				if (expiryPattern === 0) {
					seededExpiryDate = plusDays(-6) // expired
				} else if (expiryPattern <= 2) {
					seededExpiryDate = plusDays(8 + expiryPattern * 7) // near-expiry
				} else {
					seededExpiryDate = plusDays(90 + expiryPattern * 20) // healthy
				}
			}
			const trailLastEntry =
				def.trail && def.trail.length > 0 ? def.trail[def.trail.length - 1] : null
			const accDep = trailLastEntry ? trailLastEntry.accumulatedToDate : def.accDep
			return [
				{
					itemId,
					iarId,
					batchNo: def.batchNo,
					manufacturingDate: plusDays(-(def.daysAgo + 30)),
					expiryDate: seededExpiryDate,
					initialQty: String(def.qty),
					availableQty: String(def.qty),
					unitCost: String(def.unitCost),
					acquisitionDate: plusDays(-def.daysAgo),
					accumulatedDepreciation: String(accDep),
					bookValue: String(def.unitCost - accDep),
					warehouseLocation: warehouseByStockNo[def.stockNo] ?? "Supply Warehouse A",
					status: "Available",
					depreciationTrail: def.trail ?? null,
					createdAt: plusDays(-def.daysAgo),
					updatedAt: plusDays(-def.daysAgo),
				},
			]
		})
	)
	await db.insert(inventoryCustodianSlips).values(icsRows)
	const insertedParRows = await db
		.insert(propertyAcknowledgementReceipts)
		.values(parRows)
		.returning({
			id: propertyAcknowledgementReceipts.id,
			parNo: propertyAcknowledgementReceipts.parNo,
		})
	await db.insert(propertyAcknowledgementReceiptItems).values(
		insertedParRows.map((row, i) => ({
			parId: row.id,
			lineNo: 1,
			quantity: String(i + 1),
			unit: "unit",
			description: parRows[i]?.description ?? `PAR Item ${i + 1}`,
			propertyNumber: parRows[i]?.propertyNo ?? `GAM-PPE-${i + 1}`,
			dateApproved: plusDays(-(i + 1)),
			amount: String(4000 + i * 500),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)
	const insertedRsmi = await db
		.insert(reportOfSuppliesAndMaterialsIssued)
		.values(rsmiRows)
		.returning({ id: reportOfSuppliesAndMaterialsIssued.id })
	await db.insert(rsmiLines).values(
		insertedRsmi.map((row, i) => ({
			rsmiId: row.id,
			lineNo: 1,
			risNo: requisitionAndIssueSlipRows[i]?.risNo ?? null,
			responsibilityCenterCode: `RCC-${i + 1}`,
			stockNo: supplyCatalogItems[i]?.stockNo ?? catalogItems[i]?.stockNo ?? `STK-${i + 1}`,
			item:
				requisitionAndIssueSlipRows[i]?.itemName ??
				supplyCatalogItems[i]?.description ??
				catalogItems[i]?.description ??
				`Issued Item ${i + 1}`,
			unit: supplyCatalogItems[i]?.unit ?? catalogItems[i]?.unit ?? "pcs",
			quantityIssued: String(2 + i),
			unitCost: String(120 + i * 10),
			amount: String((2 + i) * (120 + i * 10)),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)
	await db.insert(rsmiRecapitulationSupplyRows).values(
		insertedRsmi.map((row, i) => ({
			rsmiId: row.id,
			lineNo: 1,
			stockNo:
				supplyCatalogItems[i]?.stockNo ??
				catalogItems[i]?.stockNo ??
				`GAM-STK-${String(i + 1).padStart(4, "0")}`,
			quantity: String(2 + i),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)
	await db.insert(rsmiRecapitulationAccountingRows).values(
		insertedRsmi.map((row, i) => ({
			rsmiId: row.id,
			lineNo: 1,
			unitCost: String(120 + i * 10),
			totalCost: String((2 + i) * (120 + i * 10)),
			uacsObjectCode: `5-02-${String(100 + i)}`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)
	const insertedWmr = await db
		.insert(wasteMaterialReports)
		.values(wmrRows)
		.returning({ id: wasteMaterialReports.id })
	await db.insert(wasteMaterialReportItems).values(
		insertedWmr.map((row, i) => ({
			wasteMaterialReportId: row.id,
			lineNo: 1,
			item: wmrRows[i]?.wasteType ?? `Waste Item ${i + 1}`,
			quantity: wmrRows[i]?.quantity ?? String(3 + i),
			description: `waste detail ${i + 1}`,
			recordOfSales: `ROS-${String(i + 1).padStart(4, "0")}`,
			officialReceiptNo: `OR-${String(i + 1).padStart(4, "0")}`,
			saleDate: plusDays(-(i + 1)),
			amount: String(200 + i * 50),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)
	const insertedRlsddp = await db
		.insert(rlsddpReports)
		.values(rlsddpRows)
		.returning({ id: rlsddpReports.id })
	await db.insert(rlsddpAttachments).values(
		insertedRlsddp.map((row, i) => ({
			rlsddpReportId: row.id,
			lineNo: 1,
			fileName: `supporting-doc-${i + 1}.pdf`,
			fileUrl: `/attachments/supporting-doc-${i + 1}.pdf`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)
	const insertedRlsddsp = await db
		.insert(rlsddspReports)
		.values(rlsddspRows)
		.returning({ id: rlsddspReports.id })
	await db.insert(rlsddspAttachments).values(
		insertedRlsddsp.map((row, i) => ({
			rlsddspReportId: row.id,
			lineNo: 1,
			fileName: `incident-report-attachment-${i + 1}.pdf`,
			fileUrl: `/attachments/incident-report-attachment-${i + 1}.pdf`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	const insertedPtr = await db
		.insert(propertyTransferReports)
		.values(ptrRows)
		.returning({ id: propertyTransferReports.id })
	await db.insert(propertyTransferReportItems).values(
		insertedPtr.map((row, i) => ({
			ptrId: row.id,
			lineNo: 1,
			dateAcquired: plusDays(-(365 + i)),
			propertyNo: ptrRows[i]?.propertyNo ?? `GAM-PROP-${i + 1}`,
			description: `PTR item ${i + 1}`,
			amount: String(18000 + i * 1200),
			conditionOfPpe: i % 2 === 0 ? "Good" : "Fair",
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	const insertedRpci = await db
		.insert(rpciReports)
		.values(rpciRows)
		.returning({ id: rpciReports.id })
	await db.insert(rpciReportLines).values(
		insertedRpci.map((row, i) => ({
			rpciReportId: row.id,
			lineNo: 1,
			article: `Article ${i + 1}`,
			description: rpciRows[i]?.itemName ?? `RPCI Item ${i + 1}`,
			stockNo: rpciRows[i]?.stockNo ?? `STK-${i + 1}`,
			unitOfMeasure: rpciRows[i]?.unitOfMeasure ?? "pcs",
			balancePerCard: rpciRows[i]?.cardQty ?? String(50 + i),
			unitValue: rpciRows[i]?.unitValue ?? String(100 + i * 10),
			onHandPerCount: rpciRows[i]?.physicalQty ?? String(49 + i),
			shortageOverage: "-1",
			remarks: rpciRows[i]?.remarks ?? "Initialized line item",
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	const insertedIirup = await db
		.insert(iirupReports)
		.values(iirupRows)
		.returning({ id: iirupReports.id })
	await db.insert(iirupReportItems).values(
		insertedIirup.map((row, i) => {
			const qty = 1 + i
			const unitCost = 3500 + i * 450
			const totalCost = qty * unitCost
			const accumulatedDepreciation = 1000 + i * 150
			return {
				iirupReportId: row.id,
				lineNo: 1,
				inventory: `Inventory ${i + 1}`,
				dateAcquired: plusDays(-(500 + i)),
				particularsArticles: iirupRows[i]?.description ?? `IIRUP Article ${i + 1}`,
				propertyNo: iirupRows[i]?.propertyNo ?? `GAM-IIRUP-${i + 1}`,
				qty: String(qty),
				unitCost: String(unitCost),
				totalCost: String(totalCost),
				accumulatedDepreciation: String(accumulatedDepreciation),
				carryingAmount: String(totalCost - accumulatedDepreciation),
				remarks: "IIRUP line",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	await db.insert(compileReports).values(compileReportRows)

	const insertedPpelc = await db
		.insert(ppelcReports)
		.values(
			ppelcRows.map((row, i) => ({
				...row,
				inventoryItemId: insertedItemByStockNo.get(ppeCatalogItems[i]?.stockNo ?? "") ?? null,
			}))
		)
		.returning({ id: ppelcReports.id })
	await db.insert(ppelcEntries).values(
		insertedPpelc.map((row, i) => {
			const qty = 1 + i
			const unitCost = 2000 + i * 250
			const totalCost = qty * unitCost
			const accumulatedDepreciation = 500 + i * 70
			const impairment = 100 + i * 20
			return {
				ppelcId: row.id,
				lineNo: 1,
				entryDate: plusDays(-(i + 1)),
				reference: `PPELC-REF-${String(i + 1).padStart(4, "0")}`,
				qty: String(qty),
				receiptQty: String(qty),
				unitCost: String(unitCost),
				totalCost: String(totalCost),
				accumulatedDepreciation: String(accumulatedDepreciation),
				accumulatedImpairmentLosses: String(impairment),
				adjustmentsIssuesTransfer: "Transfer adjustment",
				adjustedCost: String(totalCost - accumulatedDepreciation - impairment),
				repairHistory: "Preventive maintenance",
				natureOfRepair: "Calibration",
				amount: String(300 + i * 40),
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedRpcppe = await db
		.insert(rpcppeReports)
		.values(rpcppeRows)
		.returning({ id: rpcppeReports.id })
	await db.insert(rpcppeLines).values(
		insertedRpcppe.map((row, i) => {
			const unitValue = 15000 + i * 1200
			const quantityPerPropertyCard = 1
			const quantityPerPhysicalCount = Number(rpcppeRows[i]?.physicalQty ?? "0")
			const shortageQty = quantityPerPhysicalCount - quantityPerPropertyCard
			return {
				rpcppeId: row.id,
				lineNo: 1,
				article: `Article ${i + 1}`,
				description: rpcppeRows[i]?.assetName ?? `Asset ${i + 1}`,
				propertyNumber: rpcppeRows[i]?.propertyNo ?? `GAM-PPE-${i + 1}`,
				unitOfMeasure: "unit",
				unitValue: String(unitValue),
				quantityPerPropertyCard: String(quantityPerPropertyCard),
				quantityPerPhysicalCount: String(quantityPerPhysicalCount),
				shortageOverageQuantity: String(shortageQty),
				shortageOverageValue: String(shortageQty * unitValue),
				remarks: shortageQty < 0 ? "Missing unit for reconciliation" : "No variance",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedSpc = await db
		.insert(spcReports)
		.values(
			spcRows.map(row => ({
				...row,
				inventoryItemId: insertedItemByStockNo.get(row.itemCode) ?? null,
			}))
		)
		.returning({ id: spcReports.id })
	await db.insert(spcEntries).values(
		insertedSpc.map((row, i) => {
			const receiptQty = 5 + i
			const receiptUnitCost = Number(spcRows[i]?.unitCost ?? "0")
			const issueQty = 1 + i
			const balanceQty = receiptQty - issueQty
			return {
				spcId: row.id,
				lineNo: 1,
				entryDate: plusDays(-(i + 1)),
				reference: `SPC-REF-${String(i + 1).padStart(4, "0")}`,
				receiptQty: String(receiptQty),
				receiptUnitCost: String(receiptUnitCost),
				receiptTotalCost: String(receiptQty * receiptUnitCost),
				itemNo: `SPC-ITEM-${String(i + 1).padStart(4, "0")}`,
				issueTransferDisposalQty: String(issueQty),
				issueTransferDisposalOfficeOfficer: userRows[3]?.name ?? "Officer",
				balanceQty: String(balanceQty),
				amount: String(balanceQty * receiptUnitCost),
				remarks: "SPC entry",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedSplc = await db
		.insert(splcReports)
		.values(
			splcRows.map(row => ({
				...row,
				inventoryItemId: insertedItemByStockNo.get(row.propertyNo) ?? null,
			}))
		)
		.returning({ id: splcReports.id })
	await db.insert(splcEntries).values(
		insertedSplc.map((row, i) => {
			const receiptQty = 1 + i
			const unitCost = 8500 + i * 700
			const totalCost = receiptQty * unitCost
			const impairment = 250 + i * 50
			return {
				splcId: row.id,
				lineNo: 1,
				entryDate: plusDays(-(i + 1)),
				reference: `SPLC-REF-${String(i + 1).padStart(4, "0")}`,
				receiptQty: String(receiptQty),
				unitCost: String(unitCost),
				totalCost: String(totalCost),
				issuesTransfersAdjustments: "Issued to office",
				accumulatedImpairmentLosses: String(impairment),
				adjustedCost: String(totalCost - impairment),
				natureOfRepair: "Minor repair",
				amount: String(500 + i * 75),
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedRegSpi = await db
		.insert(regSpiReports)
		.values(regSpiRows)
		.returning({ id: regSpiReports.id })
	await db.insert(regSpiEntries).values(
		insertedRegSpi.map((row, i) => {
			const issuedQty = 5 + i
			const returnedQty = 1
			const reissuedQty = 1
			const disposedQty = 0
			const balance = issuedQty - returnedQty + reissuedQty - disposedQty
			const unitCost = Number(regSpiRows[i]?.unitCost ?? "0")
			return {
				regSpiId: row.id,
				lineNo: 1,
				entryDate: plusDays(-(i + 1)),
				reference: `REGSPI-REF-${String(i + 1).padStart(4, "0")}`,
				iicRrspNo: rrspRows[i]?.rrspNo ?? null,
				semiExpendablePropertyNo: `SEMI-${String(i + 1).padStart(4, "0")}`,
				itemDescription: regSpiRows[i]?.itemName ?? `RegSPI Item ${i + 1}`,
				estimatedUsefulLife: "3 years",
				issuedQty: String(issuedQty),
				issuedOfficeOfficer: userRows[3]?.name ?? "End User",
				returnedQty: String(returnedQty),
				returnedOfficeOfficer: userRows[3]?.name ?? "End User",
				reissuedQty: String(reissuedQty),
				reissuedOfficeOfficer: userRows[4]?.name ?? "Accounting Officer",
				disposedQty: String(disposedQty),
				balance: String(balance),
				amount: String(balance * unitCost),
				remarks: "RegSPI line",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedItr = await db.insert(itrReports).values(itrRows).returning({ id: itrReports.id })
	await db.insert(itrReportItems).values(
		insertedItr.map((row, i) => ({
			itrReportId: row.id,
			lineNo: 1,
			dateAcquired: plusDays(-(365 + i)),
			itemNo: `ITR-ITEM-${String(i + 1).padStart(4, "0")}`,
			icsNo: icsRows[i]?.icsNo ?? null,
			icsDate: icsRows[i]?.custodyDate ?? plusDays(-(i + 1)),
			description: itrRows[i]?.itemName ?? `ITR Item ${i + 1}`,
			amount: String(1200 + i * 150),
			conditionOfInventory: i % 2 === 0 ? "Good" : "Serviceable",
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	const insertedRrsp = await db
		.insert(rrspReports)
		.values(rrspRows)
		.returning({ id: rrspReports.id })
	await db.insert(rrspReportItems).values(
		insertedRrsp.map((row, i) => ({
			rrspReportId: row.id,
			lineNo: 1,
			itemDescription: rrspRows[i]?.itemName ?? `RRSP Item ${i + 1}`,
			quantity: rrspRows[i]?.acceptedQty ?? String(9 + i),
			icsNo: icsRows[i]?.icsNo ?? null,
			endUser:
				enduserUsers[i % Math.max(1, enduserUsers.length)]?.name ?? userRows[3]?.name ?? "End User",
			remarks: "Returned in serviceable condition",
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		}))
	)

	const insertedRspi = await db
		.insert(rspiReports)
		.values(rspiRows)
		.returning({ id: rspiReports.id })
	await db.insert(rspiLines).values(
		insertedRspi.map((row, i) => {
			const quantityIssued = Number(rspiRows[i]?.issuedQty ?? "0")
			const unitCost = 200 + i * 20
			return {
				rspiId: row.id,
				lineNo: 1,
				icsNo: icsRows[i]?.icsNo ?? null,
				responsibilityCenterCode: `RCC-${i + 1}`,
				semiExpendablePropertyNo: `SEMI-${String(i + 1).padStart(4, "0")}`,
				itemDescription: rspiRows[i]?.itemName ?? `RSPI Item ${i + 1}`,
				unit: "pcs",
				quantityIssued: String(quantityIssued),
				unitCost: String(unitCost),
				amount: String(quantityIssued * unitCost),
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedRpcsp = await db
		.insert(rpcspReports)
		.values(rpcspRows)
		.returning({ id: rpcspReports.id })
	await db.insert(rpcspLines).values(
		insertedRpcsp.map((row, i) => {
			const balancePerCardQty = Number(rpcspRows[i]?.cardQty ?? "0")
			const onHandPerCardQty = Number(rpcspRows[i]?.physicalQty ?? "0")
			const unitValue = 300 + i * 35
			const shortageOverageQty = onHandPerCardQty - balancePerCardQty
			return {
				rpcspId: row.id,
				lineNo: 1,
				article: `Article ${i + 1}`,
				description: rpcspRows[i]?.itemName ?? `RPCSP Item ${i + 1}`,
				semiExpendablePropertyNo: `SEMI-${String(i + 1).padStart(4, "0")}`,
				unitOfMeasure: "pcs",
				unitValue: String(unitValue),
				balancePerCardQty: String(balancePerCardQty),
				onHandPerCardQty: String(onHandPerCardQty),
				shortageOverageQty: String(shortageOverageQty),
				shortageOverageValue: String(shortageOverageQty * unitValue),
				remarks: shortageOverageQty < 0 ? "Needs reconciliation" : "Balanced",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedIirusp = await db
		.insert(iiruspReports)
		.values(iiruspRows)
		.returning({ id: iiruspReports.id })
	await db.insert(iiruspReportItems).values(
		insertedIirusp.map((row, i) => {
			const qty = 1 + i
			const unitCost = 1100 + i * 120
			const totalCost = qty * unitCost
			const accumulatedDepreciation = 250 + i * 35
			const impairment = 100 + i * 20
			return {
				iiruspReportId: row.id,
				lineNo: 1,
				inventory: `Inventory ${i + 1}`,
				dateAcquired: plusDays(-(500 + i)),
				particularsArticles: iiruspRows[i]?.description ?? `IIRUSP Article ${i + 1}`,
				propertyNo: iiruspRows[i]?.propertyNo ?? `GAM-IIRUSP-${i + 1}`,
				qty: String(qty),
				unitCost: String(unitCost),
				totalCost: String(totalCost),
				accumulatedDepreciation: String(accumulatedDepreciation),
				accumulatedImpairmentLosses: String(impairment),
				carryingAmount: String(totalCost - accumulatedDepreciation - impairment),
				remarks: "IIRUSP line",
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}
		})
	)

	const insertedWorkflows = await db
		.insert(approvalWorkflows)
		.values(approvalWorkflowRows)
		.returning({ id: approvalWorkflows.id, documentType: approvalWorkflows.documentType })

	const workflowStepTemplates: Record<
		string,
		Array<{
			sequenceNo: number
			assigneeRole:
				| "system_admin"
				| "accounting_officer"
				| "budget_officer"
				| "treasury_collections_officer"
				| "procurement_bac_officer"
				| "supply_property_officer"
				| "inspection_officer"
				| "department_user"
				| "internal_auditor"
			designationLabel: "Department Head" | "Finance Head" | "Local Chief Executive"
		}>
	> = {
		PR: [
			{
				sequenceNo: 1,
				assigneeRole: "supply_property_officer",
				designationLabel: "Department Head",
			},
			{ sequenceNo: 2, assigneeRole: "accounting_officer", designationLabel: "Finance Head" },
		],
		RIS: [
			{
				sequenceNo: 1,
				assigneeRole: "supply_property_officer",
				designationLabel: "Department Head",
			},
		],
		IAR: [
			{ sequenceNo: 1, assigneeRole: "inspection_officer", designationLabel: "Department Head" },
			{ sequenceNo: 2, assigneeRole: "accounting_officer", designationLabel: "Finance Head" },
		],
		WMR: [
			{
				sequenceNo: 1,
				assigneeRole: "supply_property_officer",
				designationLabel: "Department Head",
			},
			{ sequenceNo: 2, assigneeRole: "accounting_officer", designationLabel: "Finance Head" },
		],
		LGU_PERMIT: [
			{
				sequenceNo: 1,
				assigneeRole: "treasury_collections_officer",
				designationLabel: "Department Head",
			},
			{ sequenceNo: 2, assigneeRole: "accounting_officer", designationLabel: "Finance Head" },
			{ sequenceNo: 3, assigneeRole: "system_admin", designationLabel: "Local Chief Executive" },
		],
		LGU_BUDGET: [
			{ sequenceNo: 1, assigneeRole: "budget_officer", designationLabel: "Department Head" },
			{ sequenceNo: 2, assigneeRole: "accounting_officer", designationLabel: "Finance Head" },
			{ sequenceNo: 3, assigneeRole: "system_admin", designationLabel: "Local Chief Executive" },
		],
	}

	await db.insert(approvalWorkflowSteps).values(
		insertedWorkflows.flatMap((workflow, i) => {
			const templates = workflowStepTemplates[workflow.documentType] ?? [
				{
					sequenceNo: 1,
					assigneeRole: "supply_property_officer" as const,
					designationLabel: "Department Head" as const,
				},
			]
			return templates.map(template => ({
				workflowId: workflow.id,
				sequenceNo: template.sequenceNo,
				assigneeRole: template.assigneeRole,
				assigneeUserId: approverUserId,
				designationLabel: template.designationLabel,
				minApprovalsRequired: 1,
				isRequired: true,
				canReturn: true,
				canReject: true,
				slaHours: 24,
				createdAt: plusDays(-(i + 1)),
				updatedAt: plusDays(-(i + 1)),
			}))
		})
	)

	const approvalSeedRows = insertedWorkflows.flatMap((workflow, i) => {
		const templates = workflowStepTemplates[workflow.documentType] ?? [
			{
				sequenceNo: 1,
				assigneeRole: "supply_property_officer" as const,
				designationLabel: "Department Head" as const,
			},
		]
		const todayOffset = i + 1
		return [
			{
				documentType: workflow.documentType,
				documentNo: `GAM-${workflow.documentType}-2026-0001`,
				documentPk: `doc-${workflow.documentType}-1`,
				workflowId: workflow.id,
				currentSequenceNo: 1,
				status: "Submitted",
				submittedById: primaryUserId,
				submittedAt: plusDays(-todayOffset),
				finalApprovedById: null,
				finalApprovedAt: null,
				remarks: `${workflow.documentType} awaiting first approver`,
				createdAt: plusDays(-todayOffset),
				updatedAt: plusDays(-todayOffset),
			},
			{
				documentType: workflow.documentType,
				documentNo: `GAM-${workflow.documentType}-2026-0002`,
				documentPk: `doc-${workflow.documentType}-2`,
				workflowId: workflow.id,
				currentSequenceNo: templates.length > 1 ? 2 : 1,
				status: "InReview",
				submittedById: primaryUserId,
				submittedAt: plusDays(-(todayOffset + 1)),
				finalApprovedById: null,
				finalApprovedAt: null,
				remarks: `${workflow.documentType} in review`,
				createdAt: plusDays(-(todayOffset + 1)),
				updatedAt: plusDays(-(todayOffset + 1)),
			},
			{
				documentType: workflow.documentType,
				documentNo: `GAM-${workflow.documentType}-2026-0003`,
				documentPk: `doc-${workflow.documentType}-3`,
				workflowId: workflow.id,
				currentSequenceNo: templates[templates.length - 1]?.sequenceNo ?? 1,
				status: "Approved",
				submittedById: primaryUserId,
				submittedAt: plusDays(-(todayOffset + 2)),
				finalApprovedById: approverUserId,
				finalApprovedAt: plusDays(-(todayOffset + 1)),
				remarks: `${workflow.documentType} fully approved`,
				createdAt: plusDays(-(todayOffset + 2)),
				updatedAt: plusDays(-(todayOffset + 1)),
			},
			{
				documentType: workflow.documentType,
				documentNo: `GAM-${workflow.documentType}-2026-0004`,
				documentPk: `doc-${workflow.documentType}-4`,
				workflowId: workflow.id,
				currentSequenceNo: 1,
				status: "Returned",
				submittedById: primaryUserId,
				submittedAt: plusDays(-(todayOffset + 3)),
				finalApprovedById: null,
				finalApprovedAt: null,
				remarks: `${workflow.documentType} returned for revision`,
				createdAt: plusDays(-(todayOffset + 3)),
				updatedAt: plusDays(-(todayOffset + 2)),
			},
		]
	})

	const insertedApprovals = await db.insert(documentApprovals).values(approvalSeedRows).returning({
		id: documentApprovals.id,
		documentType: documentApprovals.documentType,
		status: documentApprovals.status,
		workflowId: documentApprovals.workflowId,
		updatedAt: documentApprovals.updatedAt,
	})

	await db.insert(documentApprovalSteps).values(
		insertedApprovals.flatMap((approval, i) => {
			const templates = workflowStepTemplates[approval.documentType] ?? [
				{
					sequenceNo: 1,
					assigneeRole: "supply_property_officer" as const,
					designationLabel: "Department Head" as const,
				},
			]
			return templates.map(template => {
				let stepStatus: "Pending" | "Approved" | "Returned" = "Pending"
				if (approval.status === "Approved") {
					stepStatus = "Approved"
				} else if (approval.status === "InReview") {
					stepStatus = template.sequenceNo < 2 ? "Approved" : "Pending"
				} else if (approval.status === "Returned") {
					stepStatus = template.sequenceNo === 1 ? "Returned" : "Pending"
				}
				return {
					documentApprovalId: approval.id,
					sequenceNo: template.sequenceNo,
					assigneeRole: template.assigneeRole,
					assigneeUserId: approverUserId,
					designationLabel: template.designationLabel,
					status: stepStatus,
					actionAt: stepStatus === "Pending" ? null : plusDays(-(i + 1)),
					actionRemarks: `seeded ${approval.documentType} step ${template.sequenceNo} (${stepStatus})`,
					createdAt: plusDays(-(i + 1)),
					updatedAt: approval.updatedAt,
				}
			})
		})
	)

	await db.insert(gamFieldRegistry).values(gamFieldRegistryRows)

	await db.insert(gamPageCollections).values(
		gamCollectionRows.map(row => ({
			...row,
			payload: ensureMinimumCollectionRows(row.payload, row.moduleKey, row.collectionKey),
		}))
	)

	await db.insert(gamActivityLogs).values(
		Array.from({ length: 5 }, (_, i) => ({
			moduleKey: gamCollectionRows[i]?.moduleKey ?? `${DATA_PREFIX}-module-${i + 1}`,
			collectionKey: "rows",
			action: "initial-load",
			description: `Initialized module payload ${i + 1}`,
			actorId: userRows[i]?.id ?? null,
			metadata: {
				initialLoad: true,
				index: i + 1,
			},
			createdAt: plusDays(-(i + 1)),
		}))
	)

	console.log("✅ completed.")
	console.log("\nInitialized base tables:")
	console.log("- departments")
	console.log("- buildings")
	console.log("- offices")
	console.log("- items")
	console.log("- inventory_batches")
	console.log("- users")
	console.log("- accounts")
	console.log("- sessions")
	console.log("- verifications")
	console.log("- user_esigns")
	console.log("- todos")
	console.log("- suppliers")
	console.log("- obligation_requests")
	console.log("- supply_purchase_orders")
	console.log("- supply_purchase_order_lines")
	console.log("- delivery_receipts")
	console.log("- delivery_receipt_lines")
	console.log("- inspection_purchase_orders")
	console.log("- purchase_requests")
	console.log("- purchase_request_items")
	console.log("- requisition_and_issue_slips")
	console.log("- stock_cards")
	console.log("- property_cards")
	console.log("- property_card_entries")
	console.log("- inspection_and_acceptance_reports")
	console.log("- inventory_custodian_slips")
	console.log("- property_acknowledgement_receipts")
	console.log("- property_acknowledgement_receipt_items")
	console.log("- report_of_supplies_and_materials_issued")
	console.log("- rsmi_lines")
	console.log("- rsmi_recapitulation_supply_rows")
	console.log("- rsmi_recapitulation_accounting_rows")
	console.log("- waste_material_reports")
	console.log("- waste_material_report_items")
	console.log("- rlsddp_reports")
	console.log("- rlsddp_attachments")
	console.log("- rlsddsp_reports")
	console.log("- rlsddsp_attachments")
	console.log("- property_transfer_reports")
	console.log("- property_transfer_report_items")
	console.log("- rpci_reports")
	console.log("- rpci_report_lines")
	console.log("- iirup_reports")
	console.log("- iirup_report_items")
	console.log("- compile_reports")
	console.log("- ppelc_reports")
	console.log("- ppelc_entries")
	console.log("- rpcppe_reports")
	console.log("- rpcppe_lines")
	console.log("- spc_reports")
	console.log("- spc_entries")
	console.log("- splc_reports")
	console.log("- splc_entries")
	console.log("- reg_spi_reports")
	console.log("- reg_spi_entries")
	console.log("- itr_reports")
	console.log("- itr_report_items")
	console.log("- rrsp_reports")
	console.log("- rrsp_report_items")
	console.log("- rspi_reports")
	console.log("- rspi_lines")
	console.log("- rpcsp_reports")
	console.log("- rpcsp_lines")
	console.log("- iirusp_reports")
	console.log("- iirusp_report_items")
	console.log("- approval_workflows")
	console.log("- approval_workflow_steps")
	console.log("- document_approvals")
	console.log("- document_approval_steps")
	console.log(`- gam_page_collections (${gamCollectionRows.length} rows)`)
	console.log(`- gam_field_registry (${gamFieldRegistryRows.length} rows)`)
	console.log("- gam_activity_logs (5 rows)")
	console.log("- two_factors (0 rows by design; quick-login without 2FA)")
	console.log(`\ndefault password for all users: ${PASSWORD}`)
}

bootstrapDatabase().catch(error => {
	console.error("❌ Database bootstrap failed:", error)
	process.exit(1)
})
