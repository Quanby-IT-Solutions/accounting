import { createHash } from "node:crypto"
import { and, eq } from "drizzle-orm"

import type { DBClient } from "../client.js"
import {
	apPurchaseOrderLines,
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	billingCollections,
	billingRecordLines,
	billingRecords,
	branches,
	chartOfAccounts,
	companies,
	customers,
	documentSeries,
	eisSubmissions,
	financeChartAccounts,
	glPeriods,
	journalBatchAuditEvents,
	journalBatches,
	journalBatchLines,
	looseleafSourceDocuments,
	productsServices,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	suppliers,
	taxConfigurations,
	taxTypes,
} from "../schema.js"
import { orderedJson, seedJournal, type DemoContext, type DemoJournal } from "./lra-cas.js"

const financeUser = (role: string) => `lra-cas-demo-${role}`
const manila = (value: string) => new Date(`${value}T10:00:00+08:00`)
const money = (value: number) => (value / 100).toFixed(2)
const vatOn = (value: number) => Math.round((value * 12) / 100)
const serial = (index: number) => String(101 + index).padStart(4, "0")
const expenseAccounts = ["5020", "5030", "5040", "5090", "5100", "5110"] as const

function required<T>(result: T | undefined, label: string): T {
	if (result === undefined) throw new Error(`The demo fixture ${label} could not be created.`)
	return result
}

async function seedFinanceAccounts(db: DBClient, companyId: string) {
	const accounts = [
		["1100", "Accounts Receivable - Trade", "asset", "debit", "Asset"],
		["2100", "Output VAT Payable", "liability", "credit", "Liability"],
		["4050", "Registry Services Revenue", "income", "credit", "Income"],
		["5090", "Records Management Services", "expense", "debit", "Expense"],
		["5100", "Connectivity and Utilities", "expense", "debit", "Expense"],
		["5110", "Equipment Maintenance", "expense", "debit", "Expense"],
	] as const
	await db
		.insert(chartOfAccounts)
		.values(
			accounts.map(([accountCode, accountName, accountType, normalBalance]) => ({
				companyId,
				accountCode,
				accountName,
				accountType,
				normalBalance,
				isActive: true,
				isPostingAccount: true,
			}))
		)
		.onConflictDoNothing()
	const rows = await db
		.insert(financeChartAccounts)
		.values(
			accounts.map(([accountCode, title, , normalBalance, classification]) => ({
				accountCode,
				title,
				normalBalance,
				classification,
				isActive: true,
			}))
		)
		.onConflictDoNothing()
		.returning({ id: financeChartAccounts.id })
	await db
		.insert(glPeriods)
		.values([
			{ companyId, fiscalYear: "2026", periodNo: 10, label: "October 2026" },
			{ companyId, fiscalYear: "2026", periodNo: 11, label: "November 2026" },
		])
		.onConflictDoNothing()
	return rows.length
}

/** The accounting engine and source-document drilldown use the same posted lines and batch. */
async function postFixtureJournal(db: DBClient, context: DemoContext, journal: DemoJournal) {
	const toCents = (value: string) => Math.round(Number(value) * 100)
	const totalDebit = journal.lines.reduce((sum, [, debit]) => sum + toCents(debit), 0)
	const totalCredit = journal.lines.reduce((sum, [, , credit]) => sum + toCents(credit), 0)
	if (totalDebit !== totalCredit || totalDebit <= 0)
		throw new Error(`Unbalanced demo journal ${journal.referenceNo}.`)
	const journalEntryId = await seedJournal(db, context, journal)
	if (journal.status === "Draft") return journalEntryId
	const actorId = journal.actorId ?? financeUser("accounting")
	const [batch] = await db
		.insert(journalBatches)
		.values({
			companyId: context.companyId,
			branchId: context.branchId,
			batchNo: `JB-${journal.referenceNo}`,
			sourceModule: journal.sourceModule ?? "manual",
			sourceDocumentType: journal.sourceDocumentType ?? "manual_je",
			sourceRecordId: journal.sourceDocumentId ?? journal.referenceNo,
			sourceReference: journal.sourceReference ?? journal.referenceNo,
			entryDate: journal.entryDate,
			description: journal.description,
			status: "posted",
			totalDebit: money(totalDebit),
			totalCredit: money(totalCredit),
			journalEntryId,
			generatedById: actorId,
			generatedAt: journal.entryDate,
			postedAt: journal.entryDate,
			createdAt: journal.entryDate,
			updatedAt: journal.entryDate,
		})
		.returning({ id: journalBatches.id })
	const batchId = required(batch, journal.referenceNo).id
	const accounts = new Map(
		(
			await db
				.select({ id: financeChartAccounts.id, code: financeChartAccounts.accountCode })
				.from(financeChartAccounts)
		).map(row => [row.code, row.id])
	)
	await db.insert(journalBatchLines).values(
		journal.lines.map(([accountCode, debit, credit, memo], index) => ({
			batchId,
			lineNo: index + 1,
			accountId: required(accounts.get(accountCode), accountCode),
			accountCode,
			debit,
			credit,
			memo: memo ?? journal.description,
			createdAt: journal.entryDate,
		}))
	)
	await db.insert(journalBatchAuditEvents).values({
		batchId,
		action: "post",
		detail: `Posted ${journal.referenceNo}`,
		actorId,
		createdAt: journal.entryDate,
	})
	await db.insert(auditLogs).values({
		companyId: context.companyId,
		branchId: context.branchId,
		userId: actorId,
		action: "post",
		module: journal.sourceModule ?? "general-journal",
		entityName: "Journal entry",
		entityId: String(journalEntryId),
		activity: journal.description,
		newValues: {
			reference: journal.referenceNo,
			sourceReference: journal.sourceReference ?? null,
			totalDebit: money(totalDebit),
			totalCredit: money(totalCredit),
		},
		createdAt: journal.entryDate,
	})
	return journalEntryId
}

const buyerProfiles = [
	["Harborline Registry Support Cooperative", "company", "Quezon City"],
	["Northfield Geodetic Services Inc.", "company", "Antipolo City"],
	["Bayside Property Administration Office", "government", "Pasay City"],
	["Ramil Demo Mendoza", "individual", "Taguig City"],
	["Ridgeline Legal Documentation Services", "company", "Mandaluyong City"],
	["Westcourt Homeowners Association", "company", "Marikina City"],
	["Valley District Records Unit", "government", "Pasig City"],
	["Elena Demo Flores", "individual", "San Juan City"],
] as const

const vendorProfiles = [
	["Civic Archive Materials Trading", "Archival supplies", "vendor-civic"],
	["Sierra Ledger Equipment Services", "Equipment maintenance", "vendor-sierra"],
	["Eastline Document Transport Cooperative", "Document logistics", "vendor-eastline"],
	["Summit Fiber and Network Solutions", "Connectivity", "vendor-summit"],
	["Mapleview Workspaces Inc.", "Facilities", "vendor-mapleview"],
	["Aster Document Imaging Systems", "Records scanning", "vendor-aster"],
	["Beacon Audit Support Services", "Professional services", "vendor-beacon"],
	["Junction Records Fulfillment Services", "Document logistics", "vendor-junction"],
] as const

type Sale = {
	day: string
	due: string | null
	customer: number
	service: number
	base: number
	discount?: number
	exempt?: boolean
	draft?: boolean
	receipt?: { day: string; amount?: number; method: "cash" | "bank_transfer" | "check" | "ewallet" }
}

const sales: Sale[] = [
	{
		day: "2026-12-01",
		due: "2026-12-15",
		customer: 0,
		service: 0,
		base: 17000,
		receipt: { day: "2026-12-03", method: "bank_transfer" },
	},
	{
		day: "2026-12-03",
		due: "2026-12-21",
		customer: 1,
		service: 1,
		base: 28000,
		receipt: { day: "2026-12-07", amount: 12000, method: "bank_transfer" },
	},
	{
		day: "2026-12-04",
		due: "2026-12-18",
		customer: 2,
		service: 2,
		base: 8000,
		receipt: { day: "2026-12-11", method: "bank_transfer" },
	},
	{ day: "2026-10-05", due: "2026-10-19", customer: 4, service: 0, base: 15700 },
	{ day: "2026-10-21", due: "2026-11-04", customer: 2, service: 2, base: 8450, exempt: true },
	{
		day: "2026-10-27",
		due: "2026-11-12",
		customer: 0,
		service: 0,
		base: 31600,
		receipt: { day: "2026-11-06", method: "check" },
	},
	{
		day: "2026-11-02",
		due: "2026-11-17",
		customer: 3,
		service: 1,
		base: 5750,
		receipt: { day: "2026-11-12", amount: 2000, method: "bank_transfer" },
	},
	{ day: "2026-11-06", due: "2026-11-20", customer: 4, service: 0, base: 10300, discount: 300 },
	{
		day: "2026-11-09",
		due: null,
		customer: 6,
		service: 2,
		base: 2100,
		exempt: true,
		receipt: { day: "2026-11-09", method: "cash" },
	},
	{
		day: "2026-11-12",
		due: "2026-12-10",
		customer: 1,
		service: 1,
		base: 22400,
		receipt: { day: "2026-12-04", amount: 10000, method: "check" },
	},
	{
		day: "2026-11-17",
		due: "2026-12-01",
		customer: 0,
		service: 0,
		base: 4650,
		receipt: { day: "2026-11-26", method: "bank_transfer" },
	},
	{
		day: "2026-11-21",
		due: null,
		customer: 7,
		service: 2,
		base: 1900,
		receipt: { day: "2026-11-21", method: "ewallet" },
	},
	{ day: "2026-11-24", due: "2026-12-09", customer: 5, service: 1, base: 12500 },
	{ day: "2026-11-29", due: "2026-12-20", customer: 6, service: 0, base: 7750, exempt: true },
	{
		day: "2026-12-02",
		due: "2026-12-16",
		customer: 4,
		service: 1,
		base: 19000,
		discount: 1250,
		receipt: { day: "2026-12-08", amount: 7500, method: "bank_transfer" },
	},
	{
		day: "2026-12-05",
		due: null,
		customer: 3,
		service: 2,
		base: 3200,
		receipt: { day: "2026-12-05", method: "cash" },
	},
	{ day: "2026-12-08", due: "2027-01-07", customer: 2, service: 0, base: 26900 },
	{ day: "2026-12-09", due: "2027-01-08", customer: 5, service: 1, base: 14800, exempt: true },
	{
		day: "2026-12-10",
		due: null,
		customer: 7,
		service: 2,
		base: 2450,
		receipt: { day: "2026-12-10", method: "ewallet" },
	},
	{ day: "2026-12-10", due: "2026-12-24", customer: 4, service: 0, base: 22900, discount: 900 },
	{ day: "2026-12-11", due: "2027-01-03", customer: 6, service: 2, base: 10750, draft: true },
	{ day: "2026-12-12", due: "2027-01-11", customer: 0, service: 1, base: 35800 },
	{
		day: "2026-12-12",
		due: "2026-12-26",
		customer: 1,
		service: 2,
		base: 6850,
		receipt: { day: "2026-12-12", amount: 4300, method: "bank_transfer" },
	},
	{ day: "2026-12-12", due: "2026-12-26", customer: 5, service: 0, base: 15400, draft: true },
]

type Purchase = {
	day: string
	due: string
	vendor: number
	expense: (typeof expenseAccounts)[number]
	what: string
	base: number
	exempt?: boolean
	draft?: boolean
	voucher?: {
		status: "draft" | "approved" | "paid"
		method: "check" | "ada" | "bank_transfer" | "cash"
		reference: string
		day: string
		amount?: number
	}
}

const purchases: Purchase[] = [
	{
		day: "2026-12-01",
		due: "2026-12-15",
		vendor: 0,
		expense: "5020",
		what: "Archival boxes and registry dividers",
		base: 12000,
		voucher: { status: "paid", method: "check", reference: "LRA-CK-2101", day: "2026-12-03" },
	},
	{
		day: "2026-12-03",
		due: "2026-12-16",
		vendor: 1,
		expense: "5110",
		what: "Quarterly scanner and feeder servicing",
		base: 7500,
		voucher: { status: "paid", method: "ada", reference: "ADA-LRA-0102", day: "2026-12-07" },
	},
	{
		day: "2026-12-07",
		due: "2026-12-20",
		vendor: 2,
		expense: "5090",
		what: "Protected transfer of district folios",
		base: 15000,
		voucher: {
			status: "paid",
			method: "bank_transfer",
			reference: "LRA-BT-2103",
			day: "2026-12-10",
		},
	},
	{
		day: "2026-10-04",
		due: "2026-10-30",
		vendor: 3,
		expense: "5100",
		what: "October data line and backup connectivity",
		base: 8900,
	},
	{
		day: "2026-10-15",
		due: "2026-11-03",
		vendor: 4,
		expense: "5040",
		what: "Records satellite office rental",
		base: 42000,
		voucher: { status: "paid", method: "ada", reference: "ADA-LRA-0105", day: "2026-11-03" },
	},
	{
		day: "2026-10-22",
		due: "2026-11-11",
		vendor: 2,
		expense: "5090",
		what: "Parcel certification dispatch",
		base: 4200,
		exempt: true,
	},
	{
		day: "2026-11-02",
		due: "2026-11-16",
		vendor: 3,
		expense: "5100",
		what: "November leased backup connectivity",
		base: 9400,
		voucher: {
			status: "paid",
			method: "bank_transfer",
			reference: "LRA-BT-2107",
			day: "2026-11-13",
		},
	},
	{
		day: "2026-11-05",
		due: "2026-11-23",
		vendor: 6,
		expense: "5030",
		what: "Documentation quality assurance retainer",
		base: 18000,
		voucher: {
			status: "paid",
			method: "check",
			reference: "LRA-CK-2108",
			day: "2026-11-18",
			amount: 10000,
		},
	},
	{
		day: "2026-11-08",
		due: "2026-11-22",
		vendor: 5,
		expense: "5090",
		what: "Scanning of historic deed packets",
		base: 24750,
	},
	{
		day: "2026-11-12",
		due: "2026-11-30",
		vendor: 0,
		expense: "5020",
		what: "Warehouse labels and protective sleeves",
		base: 12350,
		voucher: { status: "paid", method: "check", reference: "LRA-CK-2110", day: "2026-11-20" },
	},
	{
		day: "2026-11-15",
		due: "2026-12-02",
		vendor: 7,
		expense: "5090",
		what: "Registry bundle dispatch to satellite sites",
		base: 6600,
		exempt: true,
	},
	{
		day: "2026-11-19",
		due: "2026-12-03",
		vendor: 1,
		expense: "5110",
		what: "Replacement rollers for high-use scanners",
		base: 9550,
		voucher: {
			status: "paid",
			method: "bank_transfer",
			reference: "LRA-BT-2112",
			day: "2026-12-03",
		},
	},
	{
		day: "2026-11-23",
		due: "2026-12-14",
		vendor: 6,
		expense: "5030",
		what: "Review of indexing and retention controls",
		base: 24800,
	},
	{
		day: "2026-11-26",
		due: "2026-12-16",
		vendor: 5,
		expense: "5090",
		what: "Microfilm inspection and image indexing",
		base: 17800,
		voucher: { status: "approved", method: "check", reference: "LRA-CK-2114", day: "2026-12-10" },
	},
	{
		day: "2026-11-30",
		due: "2026-12-21",
		vendor: 4,
		expense: "5040",
		what: "Storage cages and staging area lease",
		base: 15100,
	},
	{
		day: "2026-12-02",
		due: "2026-12-17",
		vendor: 2,
		expense: "5090",
		what: "Dispatch of registered consolidated parcels",
		base: 7550,
		exempt: true,
	},
	{
		day: "2026-12-04",
		due: "2026-12-20",
		vendor: 0,
		expense: "5020",
		what: "Document envelopes and seal stickers",
		base: 12100,
		voucher: { status: "draft", method: "check", reference: "LRA-CK-2117", day: "2026-12-09" },
	},
	{
		day: "2026-12-06",
		due: "2026-12-23",
		vendor: 7,
		expense: "5090",
		what: "Transport cage inspection and transfer",
		base: 5250,
		exempt: true,
	},
	{
		day: "2026-12-08",
		due: "2026-12-22",
		vendor: 3,
		expense: "5100",
		what: "December telecom availability service",
		base: 10300,
		voucher: { status: "approved", method: "ada", reference: "ADA-LRA-0119", day: "2026-12-11" },
	},
	{
		day: "2026-12-09",
		due: "2026-12-28",
		vendor: 1,
		expense: "5110",
		what: "Flatbed scanner preventive service",
		base: 8400,
		voucher: { status: "paid", method: "cash", reference: "LRA-PC-2120", day: "2026-12-10" },
	},
	{
		day: "2026-12-10",
		due: "2026-12-29",
		vendor: 0,
		expense: "5020",
		what: "Ink and batch numbering cartridges",
		base: 9700,
		draft: true,
	},
	{
		day: "2026-12-11",
		due: "2027-01-05",
		vendor: 5,
		expense: "5090",
		what: "High-resolution duplicate deed imaging",
		base: 19250,
		draft: true,
	},
	{
		day: "2026-12-11",
		due: "2027-01-08",
		vendor: 6,
		expense: "5030",
		what: "Digital restoration readback review",
		base: 21500,
	},
	{
		day: "2026-12-12",
		due: "2027-01-12",
		vendor: 4,
		expense: "5040",
		what: "January off-site archive storage",
		base: 37000,
	},
]

const serviceNames = [
	"Certified registry record search",
	"Digital title and deed matching",
	"Certification and duplicate record copies",
]

async function seedFinancialMasters(db: DBClient, { companyId }: DemoContext) {
	const createdAt = manila("2026-10-01")
	const masterDates = { createdAt, updatedAt: createdAt }
	const buyers = await db
		.insert(customers)
		.values(
			buyerProfiles.map(([name, type, city], index) => ({
				companyId,
				customerNo: `LRA-CUST-${serial(index)}`,
				name,
				type,
				tin: `999-960-${serial(index).slice(1)}-000`,
				email: `buyer-${serial(index)}@lra-demo.test`,
				phone: `+63 2 8001 ${serial(index)}`,
				address: `${51 + index} Demonstration Avenue, ${city}`,
				creditLimit: type === "individual" ? "30000.00" : "125000.00",
				arStatus: index === 4 ? ("watchlist" as const) : ("good_standing" as const),
				status: "active",
				...masterDates,
			}))
		)
		.returning()
	const vendors = await db
		.insert(suppliers)
		.values(
			vendorProfiles.map(([name, category, slug], index) => ({
				companyId,
				supplierNo: `LRA-SUP-${serial(index)}`,
				name,
				category,
				tin: `999-961-${serial(index).slice(1)}-000`,
				vatRegistration: index === 7 ? "Non-VAT" : "VAT",
				address: `${25 + index} Demo Service Road, Metro Manila`,
				email: `${slug}@lra-demo.test`,
				phone: `+63 2 8002 ${serial(index)}`,
				status: "Active",
				...masterDates,
			}))
		)
		.returning()
	const [revenue] = await db
		.select({ id: chartOfAccounts.id })
		.from(chartOfAccounts)
		.where(and(eq(chartOfAccounts.companyId, companyId), eq(chartOfAccounts.accountCode, "4050")))
		.limit(1)
	const [taxClass] = await db
		.select({ id: taxTypes.id })
		.from(taxTypes)
		.where(eq(taxTypes.code, "VAT"))
		.limit(1)
	const taxCodeRows = await db
		.select({ id: taxConfigurations.id, taxType: taxConfigurations.taxType })
		.from(taxConfigurations)
		.where(eq(taxConfigurations.companyId, companyId))
	const taxConfig = new Map(taxCodeRows.map(row => [row.taxType, row.id]))
	const catalog = await db
		.insert(productsServices)
		.values(
			serviceNames.flatMap((name, index) =>
				[false, true].map(exempt => {
					const sku = `LRA-REG-${index + 1}-${exempt ? "EX" : "VT"}`
					return {
						companyId,
						sku,
						barcode: sku,
						name: exempt ? `${name} (VAT-exempt)` : name,
						description: name,
						type: "service" as const,
						unit: "request",
						unitPrice: money(350000 + index * 100000),
						salesAccountId: required(revenue, "registry income").id,
						taxConfigId: taxConfig.get(exempt ? "vat_exempt" : "vatable"),
						status: "active" as const,
						...masterDates,
					}
				})
			)
		)
		.returning()
	const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1)
	const [branch] = await db
		.select()
		.from(branches)
		.where(and(eq(branches.companyId, companyId), eq(branches.isHeadOffice, true)))
		.limit(1)
	const [series] = await db
		.select({ ptuNo: documentSeries.ptuNo })
		.from(documentSeries)
		.where(and(eq(documentSeries.companyId, companyId), eq(documentSeries.isPrimary, true)))
		.limit(1)
	const seller = required(company, "company")
	const office = required(branch, "head office")
	return {
		buyers,
		vendors,
		catalog,
		taxTypeId: taxClass?.id,
		seller: {
			tin: seller.tin,
			branchCode: seller.branchCode,
			registeredName: seller.legalName,
			businessName: seller.tradeName,
			email: office.contactEmail ?? seller.registeredEmail,
			address: office.address,
			ptuNo: series?.ptuNo ?? office.permitToUseNo,
		},
	}
}

type Masters = Awaited<ReturnType<typeof seedFinancialMasters>>

async function seedSale(
	db: DBClient,
	context: DemoContext,
	masters: Masters,
	sample: Sale,
	index: number
) {
	const suffix = serial(index)
	const invoiceNo = String(980101 + index)
	const referenceNo = `INV-LRA-${suffix}`
	const buyer = required(masters.buyers[sample.customer], "buyer")
	const item = required(
		masters.catalog[sample.service * 2 + Number(Boolean(sample.exempt))],
		"service"
	)
	const actorId = financeUser("collections")
	const transactionDate = manila(sample.day)
	const receivedAt = sample.receipt ? manila(sample.receipt.day) : transactionDate
	const dueDate = sample.due ? manila(sample.due) : null
	const base = sample.base * 100
	const netDiscount = (sample.discount ?? 0) * 100
	const net = base - netDiscount
	const tax = sample.exempt ? 0 : vatOn(net)
	const listTax = sample.exempt ? 0 : vatOn(base)
	const gross = base + listTax
	const amountDue = net + tax
	const discount = gross - amountDue
	const applied = sample.receipt
		? sample.receipt.amount === undefined
			? amountDue
			: sample.receipt.amount * 100
		: 0
	const status = sample.draft
		? "draft"
		: applied === amountDue
			? "paid"
			: applied > 0
				? "partially_paid"
				: "posted"
	const taxType = sample.exempt ? "vat_exempt" : "vatable"
	const times = { createdAt: transactionDate, updatedAt: receivedAt }
	const [invoice] = await db
		.insert(salesInvoices)
		.values({
			companyId: context.companyId,
			branchId: context.branchId,
			customerId: buyer.id,
			cashierId: actorId,
			transactionNo: referenceNo,
			receiptNo: sample.draft ? referenceNo : invoiceNo,
			invoiceNo: sample.draft ? null : invoiceNo,
			documentNumberKey: sample.draft ? null : invoiceNo,
			documentType: "sales_invoice",
			transactionDate,
			dueDate,
			sellerVatRegistrationType: "vat",
			terms: dueDate ? "Per notice of assessment" : "Due upon issue",
			salesType: dueDate ? "credit" : "cash",
			status,
			grossAmount: money(gross),
			discountAmount: money(discount),
			vatableAmount: money(sample.exempt ? 0 : net),
			vatExemptAmount: money(sample.exempt ? net : 0),
			outputVatAmount: money(tax),
			netAmount: money(amountDue),
			amountPaid: money(applied),
			balanceDue: money(amountDue - applied),
			postedAt: sample.draft ? null : transactionDate,
			notes: `Fictional registry services billing for ${buyer.name}.`,
			...times,
		})
		.returning({ id: salesInvoices.id })
	const invoiceId = required(invoice, referenceNo).id
	await db.insert(salesInvoiceLines).values({
		salesInvoiceId: invoiceId,
		productServiceId: item.id,
		lineNo: 1,
		description: item.description,
		unit: item.unit,
		quantity: "1.0000",
		unitPrice: money(gross),
		grossAmount: money(gross),
		discountAmount: money(discount),
		taxConfigId: item.taxConfigId,
		taxType,
		vatInclusive: true,
		filingTaxTypeId: sample.exempt ? null : masters.taxTypeId,
		filingAccountCode: "4050",
		outputVatAmount: money(tax),
		netAmount: money(amountDue),
		...times,
	})
	if (sample.draft) return { posted: 0, payments: 0 }
	const journalEntryId = await postFixtureJournal(db, context, {
		referenceNo: `JEV-${referenceNo}`,
		description: `Issued ${invoiceNo} to ${buyer.name}`,
		entryDate: transactionDate,
		sourceModule: "sales-invoice",
		sourceDocumentType: "sales_invoice",
		sourceDocumentId: String(invoiceId),
		sourceReference: invoiceNo,
		customerId: buyer.id,
		actorId,
		lines: [
			["1100", money(amountDue), "0.00", "Trade receivable"],
			["4050", "0.00", money(net), item.description],
			...(tax ? [["2100", "0.00", money(tax), "Output VAT"] as DemoJournal["lines"][number]] : []),
		],
	})
	await db
		.update(salesInvoices)
		.set({ canonicalJournalEntryId: journalEntryId })
		.where(eq(salesInvoices.id, invoiceId))
	if (discount > 0)
		await db.insert(salesDiscounts).values({
			salesInvoiceId: invoiceId,
			discountType: "manual",
			amount: money(discount),
			vatImpactAmount: money(listTax - tax),
			discountBasis: "Regular service volume discount",
			referenceNo: `DISC-LRA-${suffix}`,
			canonicalJournalEntryId: journalEntryId,
			approvedById: financeUser("administrator"),
			createdAt: transactionDate,
		})
	const book = {
		companyId: context.companyId,
		branchId: context.branchId,
		documentType: "sale" as const,
		partyTin: buyer.tin,
		partyName: buyer.name,
		partyAddress: buyer.address,
		invoiceNo,
		taxTreatment: sample.exempt ? ("tax_exempt" as const) : ("vatable" as const),
		vatRate: sample.exempt ? "0.000000" : "0.120000",
		createdById: actorId,
		...times,
	}
	await db.insert(looseleafSourceDocuments).values({
		...book,
		journalKind: "sales_book",
		documentDate: transactionDate,
		referenceNo,
		sourceModule: "sales-invoice",
		sourceRecordId: String(invoiceId),
		canonicalJournalEntryId: journalEntryId,
		description: item.description,
		grossAmount: money(amountDue),
	})
	const snapshot = {
		version: 1,
		profile: "cas-v2.1",
		invoice: {
			id: invoiceId,
			companyId: context.companyId,
			documentNo: invoiceNo,
			transactionDate: transactionDate.toISOString(),
			sellerVatRegistrationType: "vat",
			netAmount: money(amountDue),
			outputVatAmount: money(tax),
			vatableAmount: money(sample.exempt ? 0 : net),
			vatExemptAmount: money(sample.exempt ? net : 0),
			zeroRatedAmount: "0.00",
			withholdingTax: "0.00",
		},
		seller: masters.seller,
		buyer: { name: buyer.name, tin: buyer.tin, email: buyer.email, address: buyer.address },
		lines: [
			{
				lineNo: 1,
				unit: item.unit,
				description: item.description,
				quantity: "1.0000",
				taxType,
				revenueAmount: money(net),
				outputVatAmount: money(tax),
				eisNetBase: money(base),
				eisNetDiscount: money(netDiscount),
				eisDiscountCategory: "regular",
				eisTaxSales: money(net),
			},
		],
	}
	await db.insert(eisSubmissions).values({
		id: `26030000-0000-4000-8000-00000001${suffix}`,
		companyId: context.companyId,
		invoiceId,
		documentNo: invoiceNo,
		snapshot,
		payloadHash: createHash("sha256")
			.update(JSON.stringify(orderedJson(snapshot)))
			.digest("hex"),
		status: "configuration_required",
		lastError: "EIS_CONFIGURATION_REQUIRED",
		nextRetryAt: null,
		createdAt: transactionDate,
		updatedAt: transactionDate,
	})
	if (!sample.receipt) return { posted: 1, payments: 0 }
	const receiptRef = `CR-LRA-${suffix}`
	const method = sample.receipt.method
	const [payment] = await db
		.insert(salesPayments)
		.values({
			salesInvoiceId: invoiceId,
			paymentMethod: method,
			amount: money(applied),
			referenceNo: receiptRef,
			bankName: method === "bank_transfer" || method === "check" ? "Demo Bank" : null,
			ewalletProvider: method === "ewallet" ? "DemoPay" : null,
			receivedById: actorId,
			receivedAt,
			createdAt: receivedAt,
		})
		.returning({ id: salesPayments.id })
	const paymentId = required(payment, receiptRef).id
	const paymentJournalId = await postFixtureJournal(db, context, {
		referenceNo: `JEV-${receiptRef}`,
		description: `Collection on invoice ${invoiceNo}`,
		entryDate: receivedAt,
		sourceModule: "payments",
		sourceDocumentType: "sales_payment",
		sourceDocumentId: String(paymentId),
		sourceReference: receiptRef,
		customerId: buyer.id,
		actorId,
		lines: [
			[method === "cash" ? "1010" : "1020", money(applied), "0.00", "Cash/Bank received"],
			["1100", "0.00", money(applied), "AR settlement"],
		],
	})
	await db
		.update(salesPayments)
		.set({ canonicalJournalEntryId: paymentJournalId })
		.where(eq(salesPayments.id, paymentId))
	await db.insert(looseleafSourceDocuments).values({
		...book,
		journalKind: "cash_receipts",
		documentDate: receivedAt,
		referenceNo: receiptRef,
		sourceModule: "payments",
		sourceRecordId: String(paymentId),
		canonicalJournalEntryId: paymentJournalId,
		description: `Collection on invoice ${invoiceNo}`,
		grossAmount: money(applied),
	})
	return { posted: 1, payments: 1 }
}

async function seedPurchase(
	db: DBClient,
	context: DemoContext,
	masters: Masters,
	sample: Purchase,
	index: number
) {
	const suffix = serial(index)
	const purchaseDate = manila(sample.day)
	const dueDate = manila(sample.due)
	const vendor = required(masters.vendors[sample.vendor], "vendor")
	const invoiceNo = `PI-LRA-${suffix}`
	const actorId = financeUser("payables")
	const base = sample.base * 100
	const tax = sample.exempt ? 0 : vatOn(base)
	const total = base + tax
	const voucher = sample.voucher
	const paid = voucher?.status === "paid"
	const applied = paid ? (voucher.amount === undefined ? total : voucher.amount * 100) : 0
	const times = { createdAt: purchaseDate, updatedAt: purchaseDate }
	const ownership = {
		companyId: context.companyId,
		branchId: context.branchId,
		supplierId: vendor.id,
	}
	const cost = { grossAmount: money(base), taxAmount: money(tax), totalAmount: money(total) }
	const [order] = await db
		.insert(apPurchaseOrders)
		.values({
			...ownership,
			...cost,
			poNo: `PO-LRA-${suffix}`,
			poDate: new Date(purchaseDate.getTime() - 3 * 86400000),
			dueDate,
			expectedDelivery: purchaseDate,
			status: sample.draft ? "approved" : "closed",
			balanceDue: "0.00",
			notes: sample.what,
			createdById: actorId,
			...times,
		})
		.returning({ id: apPurchaseOrders.id })
	const orderId = required(order, invoiceNo).id
	const line = {
		description: sample.what,
		quantity: "1.0000",
		unitCost: money(base),
		taxAmount: money(tax),
		lineTotal: money(total),
		createdAt: purchaseDate,
	}
	const [orderLine] = await db
		.insert(apPurchaseOrderLines)
		.values({ ...line, purchaseOrderId: orderId })
		.returning({ id: apPurchaseOrderLines.id })
	const [invoice] = await db
		.insert(apSupplierInvoices)
		.values({
			...ownership,
			...cost,
			invoiceNo,
			purchaseOrderId: orderId,
			invoiceDate: purchaseDate,
			dueDate,
			approvalStatus: sample.draft ? "pending" : "approved",
			postingStatus: sample.draft ? "unposted" : "posted",
			paymentStatus: applied === total ? "paid" : "for_payment",
			amountPaid: money(applied),
			balanceDue: money(total - applied),
			hasReceipt: true,
			approvedById: sample.draft ? null : financeUser("administrator"),
			notes: sample.what,
			createdById: actorId,
			...times,
		})
		.returning({ id: apSupplierInvoices.id })
	const invoiceId = required(invoice, invoiceNo).id
	await db.insert(apSupplierInvoiceLines).values({
		...line,
		supplierInvoiceId: invoiceId,
		matchedPoLineId: required(orderLine, "order line").id,
		filingTaxTypeId: tax ? masters.taxTypeId : null,
		filingAccountCode: sample.expense,
	})
	if (sample.draft) return { posted: 0, vouchers: 0, disbursements: 0 }
	const journalEntryId = await postFixtureJournal(db, context, {
		referenceNo: `JEV-${invoiceNo}`,
		description: `${vendor.name} – ${sample.what}`,
		entryDate: purchaseDate,
		sourceModule: "accounts-payable",
		sourceDocumentType: "ap_supplier_invoice",
		sourceDocumentId: String(invoiceId),
		sourceReference: invoiceNo,
		supplierId: vendor.id,
		actorId,
		lines: [
			[sample.expense, money(base), "0.00", sample.what],
			...(tax ? [["1310", money(tax), "0.00", "Input tax"] as DemoJournal["lines"][number]] : []),
			["2110", "0.00", money(total), "AP control"],
		],
	})
	await db
		.update(apSupplierInvoices)
		.set({ journalEntryId })
		.where(eq(apSupplierInvoices.id, invoiceId))
	const book = {
		companyId: context.companyId,
		branchId: context.branchId,
		documentType: "purchase" as const,
		partyTin: vendor.tin,
		partyName: vendor.name,
		partyAddress: vendor.address,
		invoiceNo,
		taxTreatment: sample.exempt ? ("tax_exempt" as const) : ("vatable" as const),
		vatRate: sample.exempt ? "0.000000" : "0.120000",
		sourceModule: "accounts-payable",
		createdById: actorId,
		...times,
	}
	await db.insert(looseleafSourceDocuments).values({
		...book,
		journalKind: "purchases_book",
		documentDate: purchaseDate,
		referenceNo: invoiceNo,
		sourceRecordId: String(invoiceId),
		canonicalJournalEntryId: journalEntryId,
		description: sample.what,
		grossAmount: money(total),
	})
	if (!voucher) return { posted: 1, vouchers: 0, disbursements: 0 }
	const voucherNo = `DV-LRA-${suffix}`
	const voucherDate = manila(voucher.day)
	const approvedAt =
		voucher.status === "draft"
			? null
			: paid
				? new Date(voucherDate.getTime() - 3600000)
				: voucherDate
	const [voucherRow] = await db
		.insert(apVouchers)
		.values({
			companyId: context.companyId,
			branchId: context.branchId,
			voucherNo,
			supplierInvoiceId: invoiceId,
			amount: money(paid ? applied : total),
			status: voucher.status,
			paymentMethod: voucher.method,
			paymentReference: voucher.reference,
			paymentBank: voucher.method === "cash" ? null : "Demo Bank - Collections •••• 1002",
			approvedById: approvedAt ? financeUser("administrator") : null,
			approvedAt,
			paidAt: paid ? voucherDate : null,
			notes: sample.what,
			createdAt: approvedAt ?? voucherDate,
			updatedAt: voucherDate,
		})
		.returning({ id: apVouchers.id })
	const voucherId = required(voucherRow, voucherNo).id
	if (!paid) return { posted: 1, vouchers: 1, disbursements: 0 }
	const paymentJournalEntryId = await postFixtureJournal(db, context, {
		referenceNo: `JEV-${voucherNo}`,
		description: `Payment against ${invoiceNo}`,
		entryDate: voucherDate,
		sourceModule: "accounts-payable",
		sourceDocumentType: "ap_voucher_payment",
		sourceDocumentId: String(voucherId),
		sourceReference: voucherNo,
		supplierId: vendor.id,
		actorId: financeUser("treasury"),
		lines: [
			["2110", money(applied), "0.00", "AP control"],
			[voucher.method === "cash" ? "1010" : "1020", "0.00", money(applied), "Cash / bank"],
		],
	})
	await db.update(apVouchers).set({ paymentJournalEntryId }).where(eq(apVouchers.id, voucherId))
	await db.insert(looseleafSourceDocuments).values({
		...book,
		journalKind: "cash_disbursements",
		documentDate: voucherDate,
		referenceNo: `${invoiceNo} / ${voucherNo}`,
		sourceRecordId: String(voucherId),
		canonicalJournalEntryId: paymentJournalEntryId,
		description: `Disbursed against ${invoiceNo}`,
		grossAmount: money(applied),
	})
	return { posted: 1, vouchers: 1, disbursements: 1 }
}

async function seedStandaloneBills(db: DBClient, masters: Masters) {
	const cases = [
		["2026-11-05", "2026-11-20", "Paid", 14500, 14500],
		["2026-11-12", "2026-11-28", "Overdue", 22500, 5000],
		["2026-11-18", "2026-12-02", "Paid", 18000, 18000],
		["2026-11-24", "2026-12-15", "Partially Paid", 32000, 12000],
		["2026-11-27", "2026-12-10", "Sent", 9500, 0],
		["2026-12-01", "2026-12-16", "Sent", 37500, 0],
		["2026-12-02", "2026-12-19", "Partially Paid", 18600, 7600],
		["2026-12-03", "2026-12-17", "Paid", 7600, 7600],
		["2026-12-05", "2026-12-21", "Sent", 15200, 0],
		["2026-12-07", "2026-12-22", "Draft", 6750, 0],
		["2026-12-10", "2027-01-05", "Sent", 27500, 0],
		["2026-12-12", "2027-01-07", "Draft", 12600, 0],
	] as const
	let collections = 0
	for (const [index, [issued, due, status, total, collected]] of cases.entries()) {
		const suffix = serial(index)
		const buyer = required(masters.buyers[index % masters.buyers.length], "billing customer")
		const createdAt = manila(issued)
		const collectionDate = collected ? new Date(createdAt.getTime() + 3 * 86400000) : null
		const billNo = `BILL-LRA-${suffix}`
		const [bill] = await db
			.insert(billingRecords)
			.values({
				billNo,
				payeeName: buyer.name,
				fundCode: index % 3 === 0 ? "TF" : "GF",
				totalAmount: money(total * 100),
				amountCollected: money(collected * 100),
				dueDate: manila(due),
				paymentReferenceNo: `OP-LRA-${suffix}`,
				status,
				fiscalYear: "2026",
				createdAt,
				updatedAt: collectionDate ?? createdAt,
			})
			.returning({ id: billingRecords.id })
		const billingRecordId = required(bill, billNo).id
		await db.insert(billingRecordLines).values({
			billingRecordId,
			description: "Separate platform billing assessment for document handling",
			amount: money(total * 100),
			createdAt,
			updatedAt: createdAt,
		})
		if (!collectionDate) continue
		await db.insert(billingCollections).values({
			billingRecordId,
			collectionDate,
			amountCollected: money(collected * 100),
			paymentMethod: "Bank Transfer",
			receiptNo: `BCR-LRA-${suffix}`,
			recordedById: financeUser("collections"),
			createdAt: collectionDate,
			updatedAt: collectionDate,
		})
		collections++
	}
	return { billingRecords: cases.length, billingCollections: collections }
}

async function seedManualEntries(db: DBClient, context: DemoContext) {
	const cases: Array<{
		day: string
		description: string
		lines: DemoJournal["lines"]
		status?: "Draft"
	}> = [
		{
			day: "2026-10-01",
			description: "Quarter-four service continuity allocation",
			lines: [
				["1020", "375000.00", "0.00"],
				["3010", "0.00", "375000.00"],
			],
		},
		{
			day: "2026-10-31",
			description: "Accrued year-end digitization quality review",
			lines: [
				["5030", "12500.00", "0.00"],
				["2230", "0.00", "12500.00"],
			],
		},
		{
			day: "2026-11-01",
			description: "Annual archive storage insurance prepaid",
			lines: [
				["1410", "24000.00", "0.00"],
				["1020", "0.00", "24000.00"],
			],
		},
		{
			day: "2026-11-30",
			description: "Monthly storage insurance expense recognition",
			lines: [
				["5060", "2000.00", "0.00"],
				["1410", "0.00", "2000.00"],
			],
		},
		{
			day: "2026-11-30",
			description: "Book routine equipment maintenance accrual",
			lines: [
				["5110", "6100.00", "0.00"],
				["2230", "0.00", "6100.00"],
			],
		},
		{
			day: "2026-12-02",
			description: "Reclassify storage logistics cost to records support",
			lines: [
				["5090", "2700.00", "0.00"],
				["5020", "0.00", "2700.00"],
			],
		},
		{
			day: "2026-12-08",
			description: "Record banking service fee for registry processing",
			lines: [
				["5030", "450.00", "0.00"],
				["1020", "0.00", "450.00"],
			],
		},
		{
			day: "2026-12-10",
			description: "Reclass proposed inspection charges for review",
			lines: [
				["5110", "1200.00", "0.00"],
				["5030", "0.00", "1200.00"],
			],
			status: "Draft",
		},
		{
			day: "2026-12-12",
			description: "Draft accrual for outstanding courier services",
			lines: [
				["5090", "7500.00", "0.00"],
				["2230", "0.00", "7500.00"],
			],
			status: "Draft",
		},
	]
	for (const [index, { day, ...rest }] of cases.entries()) {
		await postFixtureJournal(db, context, {
			referenceNo: `JEV-LRA-${serial(index)}`,
			entryDate: manila(day),
			...rest,
		})
	}
	return cases.length
}

export async function enrichLraFinancials(db: DBClient, context: DemoContext) {
	const financeAccounts = await seedFinanceAccounts(db, context.companyId)
	const masters = await seedFinancialMasters(db, context)
	let salesPosted = 0
	let receipts = 0
	for (const [index, sale] of sales.entries()) {
		const result = await seedSale(db, context, masters, sale, index)
		salesPosted += result.posted
		receipts += result.payments
	}
	let purchasesPosted = 0
	let vouchers = 0
	let disbursements = 0
	for (const [index, purchase] of purchases.entries()) {
		const result = await seedPurchase(db, context, masters, purchase, index)
		purchasesPosted += result.posted
		vouchers += result.vouchers
		disbursements += result.disbursements
	}
	return {
		financeAccounts,
		customers: masters.buyers.length,
		suppliers: masters.vendors.length,
		services: masters.catalog.length,
		salesInvoices: sales.length,
		salesPosted,
		receipts,
		electronicInvoices: salesPosted,
		purchaseOrders: purchases.length,
		supplierInvoices: purchases.length,
		purchasesPosted,
		vouchers,
		disbursements,
		manualJournalEntries: await seedManualEntries(db, context),
		...(await seedStandaloneBills(db, masters)),
	}
}
