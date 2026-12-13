import { createHash } from "node:crypto"
import { hashPassword } from "better-auth/crypto"
import { and, eq } from "drizzle-orm"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	type AppRoutePath,
	type PayrollRun,
	type PayrollWorkspace,
	type PropertyEquipmentAsset,
	type PropertyEquipmentWorkspace,
} from "@repo/contracts"

import type { DBClient } from "../client.js"
import {
	accounts,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	billingRecordLines,
	billingRecords,
	branches,
	chartOfAccounts,
	companies,
	customers,
	documentSeries,
	eisSubmissions,
	financeChartAccounts,
	gamPageCollections,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	looseleafSourceDocuments,
	passwordHistory,
	productInventoryCounts,
	productsServices,
	reconciliationAuditEvents,
	reconciliationItems,
	reconciliationSessions,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	suppliers,
	systemProviderProfile,
	taxConfigurations,
	treasuryBankAccounts,
	treasuryBankTransactions,
	userPageAccess,
	users,
} from "../schema.js"

export type DemoContext = { companyId: string; branchId: number; administratorId: string }
type DemoUser = {
	key: string
	email: string
	name: string
	administrator?: boolean
	routes: AppRoutePath[]
}

export const lraDemoUsers: DemoUser[] = [
	{
		key: "administrator",
		email: "administrator@lra-cas.test",
		name: "CAS Administrator",
		administrator: true,
		routes: ["/accounting/user-management", "/accounting/users-roles"],
	},
	{
		key: "accounting",
		email: "accounting@lra-cas.test",
		name: "General Accountant",
		routes: [
			"/accounting/chart-of-accounts",
			"/accounting/general-journal",
			"/accounting/general-ledger",
			"/accounting/accounting-engine",
			"/accounting/trial-balance",
			"/accounting/financial-statements",
			"/accounting/schedules",
			"/accounting/bi-analytics",
		],
	},
	{
		key: "payables",
		email: "payables@lra-cas.test",
		name: "Payables Officer",
		routes: [
			"/accounting/accounts-payable",
			"/accounting/purchases-book-journal",
			"/accounting/cash-disbursements-journal",
			"/shared/suppliers-directory",
		],
	},
	{
		key: "collections",
		email: "collections@lra-cas.test",
		name: "Billing and Collections Officer",
		routes: [
			"/accounting/customers",
			"/accounting/billing-collections",
			"/accounting/accounts-receivable",
			"/accounting/sales-invoice",
			"/accounting/payments",
			"/accounting/receipts",
			"/accounting/cash-receipts-journal",
		],
	},
	{
		key: "treasury",
		email: "treasury@lra-cas.test",
		name: "Treasury Officer",
		routes: [
			"/accounting/treasury",
			"/accounting/reconciliation",
			"/accounting/cash-receipts-journal",
			"/accounting/cash-disbursements-journal",
			"/accounting/accounts-payable",
			"/accounting/payments",
		],
	},
	{
		key: "payroll",
		email: "payroll@lra-cas.test",
		name: "Payroll Officer",
		routes: ["/accounting/payroll", "/accounting/time-sheets"],
	},
	{
		key: "property",
		email: "property@lra-cas.test",
		name: "Property and Inventory Officer",
		routes: [
			"/accounting/products-services",
			"/accounting/inventory-listing",
			"/accounting/property-equipment",
			"/supply/inventory-item",
		],
	},
	{
		key: "compliance",
		email: "compliance@lra-cas.test",
		name: "Compliance Officer",
		routes: [
			"/accounting/audit-trail",
			"/accounting/bir-forms",
			"/accounting/tax-management",
			"/accounting/statutory-sales-books",
			"/accounting/sales-invoice",
			"/accounting/financial-statements",
			"/accounting/schedules",
		],
	},
]

const date = (day: number) => new Date(Date.UTC(2026, 11, day, 2))
const fixtureTime = date(1)
const employeeId = "26030000-0000-4000-8000-000000000001"
const financeUserId = (key: string) => `lra-cas-demo-${key}`
const timestamp = { createdAt: fixtureTime, updatedAt: fixtureTime }

function required<T>(row: T | undefined, source: string): T {
	if (!row) throw new Error(`Could not seed the LRA CAS ${source} fixture.`)
	return row
}

async function seedUsers(db: DBClient, context: DemoContext, password: string) {
	const passwordHash = await hashPassword(password)
	await db.insert(users).values(
		lraDemoUsers.map(user => ({
			id: financeUserId(user.key),
			name: user.name,
			fullname: user.name,
			email: user.email,
			username: `lra-cas-${user.key}`,
			position: user.name,
			role: user.administrator ? ("super_administrator" as const) : ("accountant" as const),
			isAdmin: user.administrator ?? false,
			emailVerified: true,
			companyId: context.companyId,
			branchId: ["accounting", "compliance", "payroll", "property"].includes(user.key)
				? null
				: context.branchId,
			...timestamp,
		}))
	)
	await db.insert(accounts).values(
		lraDemoUsers.map(user => ({
			id: `${financeUserId(user.key)}-credential`,
			accountId: financeUserId(user.key),
			userId: financeUserId(user.key),
			providerId: "credential",
			password: passwordHash,
			...timestamp,
		}))
	)
	await db.insert(passwordHistory).values(
		lraDemoUsers.map(user => ({
			userId: financeUserId(user.key),
			passwordHash,
			createdAt: fixtureTime,
		}))
	)
	await db.insert(userPageAccess).values(
		lraDemoUsers.flatMap(user => {
			const permitted = user.administrator
				? user.routes
				: user.routes.filter(route => ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
			return [...new Set(["/dashboard", "/account", ...permitted])].map(routePath => ({
				userId: financeUserId(user.key),
				routePath,
				grantedById: context.administratorId,
				...timestamp,
			}))
		})
	)
}

type Line = [accountCode: string, debit: string, credit: string, memo?: string]
export type DemoJournal = {
	referenceNo: string
	description: string
	entryDate: Date
	sourceModule?: string
	sourceDocumentType?: string
	sourceDocumentId?: string
	sourceReference?: string
	supplierId?: number
	customerId?: number
	actorId?: string
	status?: "Draft" | "Posted"
	lines: Line[]
}

export async function ensureLraBankAccount(db: DBClient) {
	await db
		.insert(financeChartAccounts)
		.values({
			accountCode: "1020",
			title: "Cash in Bank",
			classification: "Asset",
			normalBalance: "debit",
			isActive: true,
			...timestamp,
		})
		.onConflictDoNothing()
	const [cash] = await db
		.select({ id: financeChartAccounts.id })
		.from(financeChartAccounts)
		.where(eq(financeChartAccounts.accountCode, "1020"))
		.limit(1)
	return required(cash, "bank control account").id
}

export async function seedJournal(db: DBClient, context: DemoContext, journal: DemoJournal) {
	const posted = journal.status !== "Draft"
	const actorId = journal.actorId ?? financeUserId("accounting")
	const period = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "long",
	}).format(journal.entryDate)
	const [row] = await db
		.insert(glJournalEntries)
		.values({
			companyId: context.companyId,
			branchId: context.branchId,
			referenceNo: journal.referenceNo,
			description: journal.description,
			entryDate: journal.entryDate,
			sourceModule: journal.sourceModule,
			sourceDocumentType: journal.sourceDocumentType,
			sourceDocumentId: journal.sourceDocumentId,
			sourceReference: journal.sourceReference,
			supplierId: journal.supplierId,
			customerId: journal.customerId,
			period,
			fiscalYear: period.split(" ").at(-1)!,
			currencyCode: "PHP",
			status: posted ? "Posted" : "Draft",
			isManual: !journal.sourceModule,
			preparerId: actorId,
			createdById: actorId,
			reviewerId: posted ? financeUserId("administrator") : null,
			postedById: posted ? financeUserId("administrator") : null,
			postedAt: posted ? journal.entryDate : null,
			createdAt: journal.entryDate,
			updatedAt: journal.entryDate,
		})
		.returning({ id: glJournalEntries.id })
	const id = required(row, "journal").id
	const financeAccounts = new Map(
		(await db.select().from(financeChartAccounts)).map(a => [a.accountCode, a.id])
	)
	await db.insert(glJournalEntryLines).values(
		journal.lines.map(([code, debit, credit, memo], index) => ({
			entryId: id,
			lineNo: index + 1,
			accountId: required(financeAccounts.get(code), `finance account ${code}`),
			debitAmount: debit,
			creditAmount: credit,
			currencyAmount: debit === "0.00" ? credit : debit,
			remarks: memo ?? journal.description,
			createdAt: journal.entryDate,
			updatedAt: journal.entryDate,
		}))
	)
	return id
}

async function seedJournalVouchers(db: DBClient, context: DemoContext) {
	const newAccounts: Array<{
		code: string
		name: string
		accountType: typeof chartOfAccounts.$inferInsert.accountType
		normalBalance: "debit" | "credit"
		classification: string
	}> = [
		{
			code: "1410",
			name: "Prepaid Insurance",
			accountType: "asset",
			normalBalance: "debit",
			classification: "Asset",
		},
		{
			code: "1500",
			name: "Office and IT Equipment",
			accountType: "asset",
			normalBalance: "debit",
			classification: "Asset",
		},
		{
			code: "2230",
			name: "Accrued Expenses",
			accountType: "liability",
			normalBalance: "credit",
			classification: "Liability",
		},
		{
			code: "2240",
			name: "Salaries Payable",
			accountType: "liability",
			normalBalance: "credit",
			classification: "Liability",
		},
		{
			code: "2250",
			name: "GSIS Contributions Payable",
			accountType: "liability",
			normalBalance: "credit",
			classification: "Liability",
		},
		{
			code: "2260",
			name: "PhilHealth Contributions Payable",
			accountType: "liability",
			normalBalance: "credit",
			classification: "Liability",
		},
		{
			code: "5060",
			name: "Insurance Expense",
			accountType: "expense",
			normalBalance: "debit",
			classification: "Expense",
		},
		{
			code: "5070",
			name: "Salaries and Wages",
			accountType: "expense",
			normalBalance: "debit",
			classification: "Expense",
		},
	]
	await db.insert(chartOfAccounts).values(
		newAccounts.map(account => ({
			companyId: context.companyId,
			accountCode: account.code,
			accountName: account.name,
			accountType: account.accountType,
			normalBalance: account.normalBalance,
			isPostingAccount: true,
			isActive: true,
			...timestamp,
		}))
	)
	await db.insert(financeChartAccounts).values(
		newAccounts.map(account => ({
			accountCode: account.code,
			title: account.name,
			classification: account.classification,
			normalBalance: account.normalBalance,
			isActive: true,
			...timestamp,
		}))
	)
	const journals: DemoJournal[] = [
		{
			referenceNo: "JEV-LRA-0001",
			description: "Annual insurance paid in advance",
			entryDate: date(1),
			lines: [
				["1410", "12000.00", "0.00"],
				["1010", "0.00", "12000.00"],
			],
		},
		{
			referenceNo: "JEV-LRA-0002",
			description: "Professional services accrued pending supplier billing",
			entryDate: date(2),
			lines: [
				["5030", "3200.00", "0.00"],
				["2230", "0.00", "3200.00"],
			],
		},
		{
			referenceNo: "JEV-LRA-0003",
			description: "Monthly non-cash release of prepaid insurance",
			entryDate: date(3),
			lines: [
				["5060", "1000.00", "0.00"],
				["1410", "0.00", "1000.00"],
			],
		},
		{
			referenceNo: "JEV-LRA-0004",
			description: "Correct expense classification for professional services",
			entryDate: date(4),
			lines: [
				["5030", "250.00", "0.00"],
				["5020", "0.00", "250.00"],
			],
		},
		{
			referenceNo: "JEV-LRA-0005",
			description: "Manual adjustment for equipment depreciation awaiting review",
			entryDate: date(10),
			status: "Draft",
			lines: [
				["5050", "900.00", "0.00"],
				["1590", "0.00", "900.00"],
			],
		},
		{
			referenceNo: "JEV-LRA-0006",
			description: "Acquisition of equipment LRA-IT-001",
			entryDate: date(1),
			lines: [
				["1500", "60000.00", "0.00"],
				["1010", "0.00", "60000.00"],
			],
		},
	]
	for (const journal of journals) await seedJournal(db, context, journal)
}

export async function seedPropertyEquipment(db: DBClient, companyId: string) {
	const propertyAccounts = [
		{
			accountCode: "1590",
			accountName: "Accumulated Depreciation - PPE",
			accountType: "contra_asset",
			normalBalance: "credit",
		},
		{
			accountCode: "4040",
			accountName: "Gain on Asset Disposal",
			accountType: "income",
			normalBalance: "credit",
		},
		{
			accountCode: "5050",
			accountName: "Depreciation Expense - PPE",
			accountType: "expense",
			normalBalance: "debit",
		},
		{
			accountCode: "5080",
			accountName: "Loss on Asset Disposal",
			accountType: "expense",
			normalBalance: "debit",
		},
	] as const
	await db
		.insert(chartOfAccounts)
		.values(
			propertyAccounts.map(account => ({
				...account,
				companyId,
				isPostingAccount: true,
				isActive: true,
				...timestamp,
			}))
		)
		.onConflictDoNothing()
	await db
		.insert(financeChartAccounts)
		.values(
			propertyAccounts.map(account => ({
				accountCode: account.accountCode,
				title: account.accountName,
				classification: { contra_asset: "Asset", income: "Income", expense: "Expense" }[
					account.accountType
				],
				normalBalance: account.normalBalance,
				isActive: true,
				...timestamp,
			}))
		)
		.onConflictDoNothing()
	const [acquisition] = await db
		.select({ id: glJournalEntries.id })
		.from(glJournalEntries)
		.where(
			and(
				eq(glJournalEntries.companyId, companyId),
				eq(glJournalEntries.referenceNo, "JEV-LRA-0006")
			)
		)
		.limit(1)
	await db
		.insert(gamPageCollections)
		.values({
			moduleKey: "cas:property-equipment",
			collectionKey: companyId,
			updatedBy: financeUserId("property"),
			...timestamp,
			payload: {
				assets: [
					{
						id: "26030000-0000-4000-8000-000000000020",
						assetNo: "LRA-IT-001",
						name: "Records office document scanner",
						acquiredOn: "2026-12-01",
						acquisitionReference: "AR-LRA-PPE-001",
						acquisitionJournalEntryId: required(acquisition, "asset acquisition").id,
						cost: "60000.00",
						residual: "6000.00",
						lifeMonths: 60,
						location: "Records Division",
						custodian: "Ana Demo Reyes",
						assetAccount: "1500",
						accumulatedAccount: "1590",
						expenseAccount: "5050",
						events: [
							{
								kind: "transfer",
								operationId: "26030000-0000-4000-8000-000000000021",
								date: "2026-12-09",
								reference: "PTR-LRA-0001",
								fromLocation: "Administrative Services",
								fromCustodian: "Mateo Demo Santos",
								location: "Records Division",
								custodian: "Ana Demo Reyes",
							},
						],
					},
				],
			},
		})
		.onConflictDoNothing()
}

async function seedPayables(db: DBClient, context: DemoContext) {
	const supplier = required(
		(
			await db
				.select()
				.from(suppliers)
				.where(and(eq(suppliers.companyId, context.companyId), eq(suppliers.supplierNo, "SUP-001")))
		)[0],
		"supplier"
	)
	const vouchers = [
		{
			number: "01",
			amount: "5600.00",
			base: "5000.00",
			vat: "600.00",
			method: "check",
			reference: "LRA-CK-1001",
		},
		{
			number: "02",
			amount: "2800.00",
			base: "2500.00",
			vat: "300.00",
			method: "ada",
			reference: "ADA-LRA-0002",
		},
		{
			number: "03",
			amount: "1120.00",
			base: "1000.00",
			vat: "120.00",
			method: null,
			reference: null,
		},
	] as const
	for (const sample of vouchers) {
		const paid = sample.method !== null
		const invoiceNo = `PI-LRA-00${sample.number}`
		const voucherNo = `DV-LRA-00${sample.number}`
		const invoiceDate = date(5)
		const paidAt = paid ? date(9) : null
		const [invoiceRow] = await db
			.insert(apSupplierInvoices)
			.values({
				companyId: context.companyId,
				branchId: context.branchId,
				supplierId: supplier.id,
				invoiceNo,
				invoiceDate,
				dueDate: date(20),
				grossAmount: sample.base,
				taxAmount: sample.vat,
				totalAmount: sample.amount,
				amountPaid: paid ? sample.amount : "0.00",
				balanceDue: paid ? "0.00" : sample.amount,
				paymentStatus: paid ? "paid" : "for_payment",
				approvalStatus: "approved",
				postingStatus: "posted",
				approvedById: financeUserId("administrator"),
				hasReceipt: true,
				notes: "LRA CAS demo purchase of office supplies.",
				createdById: financeUserId("payables"),
				...timestamp,
			})
			.returning({ id: apSupplierInvoices.id })
		const invoiceId = required(invoiceRow, "supplier invoice").id
		await db.insert(apSupplierInvoiceLines).values({
			supplierInvoiceId: invoiceId,
			description: "Office supplies",
			quantity: "1.0000",
			unitCost: sample.base,
			taxAmount: sample.vat,
			lineTotal: sample.amount,
			createdAt: invoiceDate,
		})
		const invoiceJournalId = await seedJournal(db, context, {
			referenceNo: `JEV-${invoiceNo}`,
			description: `Posted supplier invoice ${invoiceNo}`,
			entryDate: invoiceDate,
			sourceModule: "accounts-payable",
			sourceDocumentType: "ap_supplier_invoice",
			sourceDocumentId: String(invoiceId),
			sourceReference: invoiceNo,
			supplierId: supplier.id,
			lines: [
				["5020", sample.base, "0.00"],
				["1310", sample.vat, "0.00"],
				["2110", "0.00", sample.amount],
			],
		})
		await db
			.update(apSupplierInvoices)
			.set({ journalEntryId: invoiceJournalId })
			.where(eq(apSupplierInvoices.id, invoiceId))
		const [voucherRow] = await db
			.insert(apVouchers)
			.values({
				companyId: context.companyId,
				branchId: context.branchId,
				voucherNo,
				supplierInvoiceId: invoiceId,
				amount: sample.amount,
				status: paid ? "paid" : "draft",
				paymentMethod: sample.method,
				paymentReference: sample.reference,
				paymentBank: paid ? "Demo Bank - General Fund •••• 1001" : null,
				approvedById: paid ? financeUserId("administrator") : null,
				approvedAt: paid ? date(8) : null,
				paidAt,
				notes: paid
					? "Disbursement processed against an approved voucher."
					: "Ready for voucher approval and disbursement in the demo.",
				...timestamp,
			})
			.returning({ id: apVouchers.id })
		const voucherId = required(voucherRow, "disbursement voucher").id
		const paymentJournalId = paidAt
			? await seedJournal(db, context, {
					referenceNo: `JEV-${voucherNo}`,
					description: `Payment of supplier invoice ${invoiceNo}`,
					entryDate: paidAt,
					sourceModule: "accounts-payable",
					sourceDocumentType: "ap_voucher_payment",
					sourceDocumentId: String(voucherId),
					sourceReference: voucherNo,
					supplierId: supplier.id,
					lines: [
						["2110", sample.amount, "0.00"],
						["1020", "0.00", sample.amount],
					],
				})
			: null
		await db
			.update(apVouchers)
			.set({ paymentJournalEntryId: paymentJournalId })
			.where(eq(apVouchers.id, voucherId))
		const bookData = {
			companyId: context.companyId,
			branchId: context.branchId,
			documentType: "purchase" as const,
			partyTin: supplier.tin,
			partyName: supplier.name,
			partyAddress: supplier.address,
			invoiceNo,
			sourceModule: "accounts-payable",
			taxTreatment: "vatable" as const,
			grossAmount: sample.amount,
			vatRate: "0.120000",
			createdById: financeUserId("payables"),
			...timestamp,
		}
		await db.insert(looseleafSourceDocuments).values({
			...bookData,
			journalKind: "purchases_book",
			documentDate: invoiceDate,
			referenceNo: invoiceNo,
			sourceRecordId: String(invoiceId),
			canonicalJournalEntryId: invoiceJournalId,
			description: "Office supplies purchased on account.",
		})
		if (paidAt)
			await db.insert(looseleafSourceDocuments).values({
				...bookData,
				journalKind: "cash_disbursements",
				documentDate: paidAt,
				referenceNo: `${invoiceNo} / ${voucherNo}`,
				sourceRecordId: String(voucherId),
				canonicalJournalEntryId: paymentJournalId,
				description: `Payment to supplier by ${sample.method}.`,
			})
	}
}

export function orderedJson(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(orderedJson)
	if (!value || typeof value !== "object") return value
	return Object.fromEntries(
		Object.entries(value)
			.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
			.map(([key, member]) => [key, orderedJson(member)])
	)
}

async function seedSalesAndBilling(db: DBClient, context: DemoContext) {
	const { companyId, branchId } = context
	const cashierId = financeUserId("collections")
	const [company] = await db.select().from(companies).where(eq(companies.id, companyId))
	const [branch] = await db.select().from(branches).where(eq(branches.id, branchId))
	const seller = required(company, "company")
	const office = required(branch, "branch")
	const buyerData = {
		name: "Sample Registry Services Cooperative",
		tin: "999-999-991-000",
		email: "registry-buyer@example.test",
		address: "10 Demonstration Avenue, Quezon City",
	}
	const [customer] = await db
		.insert(customers)
		.values({
			companyId,
			customerNo: "LRA-CUST-001",
			type: "company",
			arStatus: "good_standing",
			creditLimit: "100000.00",
			phone: "+63 2 8000 0001",
			status: "active",
			...buyerData,
			...timestamp,
		})
		.returning({ id: customers.id })
	const customerId = required(customer, "customer").id
	const [series] = await db
		.select({ ptuNo: documentSeries.ptuNo })
		.from(documentSeries)
		.where(and(eq(documentSeries.companyId, companyId), eq(documentSeries.isPrimary, true)))
		.limit(1)
	const [vat] = await db
		.select({ id: taxConfigurations.id })
		.from(taxConfigurations)
		.where(
			and(eq(taxConfigurations.companyId, companyId), eq(taxConfigurations.taxType, "vatable"))
		)
		.limit(1)

	const [billingRow] = await db
		.insert(billingRecords)
		.values({
			billNo: "BILL-LRA-0001",
			payeeName: buyerData.name,
			fundCode: "GF",
			totalAmount: "1120.00",
			dueDate: date(18),
			paymentReferenceNo: "OP-LRA-0001",
			status: "Sent",
			fiscalYear: "2026",
			...timestamp,
		})
		.returning({ id: billingRecords.id })
	await db.insert(billingRecordLines).values({
		billingRecordId: required(billingRow, "billing").id,
		description: "Document processing and registry service",
		amount: "1120.00",
		...timestamp,
	})

	const invoiceDate = date(7)
	const invoiceNo = "980001"
	const transactionNo = "INV-LRA-0001"
	const lineText = "Document processing and registry service"
	const [invoice] = await db
		.insert(salesInvoices)
		.values({
			companyId,
			branchId,
			customerId,
			cashierId,
			transactionNo,
			receiptNo: invoiceNo,
			invoiceNo,
			documentNumberKey: invoiceNo,
			documentType: "sales_invoice",
			transactionDate: invoiceDate,
			dueDate: date(18),
			sellerVatRegistrationType: "vat",
			salesType: "credit",
			terms: "Net 11 days",
			status: "partially_paid",
			grossAmount: "1232.00",
			discountAmount: "112.00",
			vatableAmount: "1000.00",
			outputVatAmount: "120.00",
			netAmount: "1120.00",
			amountPaid: "400.00",
			balanceDue: "720.00",
			postedAt: invoiceDate,
			notes: "Demo invoice with a regular discount and a partial bank-transfer receipt.",
			createdAt: invoiceDate,
			updatedAt: date(9),
		})
		.returning({ id: salesInvoices.id })
	const invoiceId = required(invoice, "electronic invoice").id
	await db.insert(salesInvoiceLines).values({
		salesInvoiceId: invoiceId,
		lineNo: 1,
		unit: "service",
		description: lineText,
		quantity: "1.0000",
		unitPrice: "1232.00",
		grossAmount: "1232.00",
		discountAmount: "112.00",
		taxConfigId: vat?.id,
		taxType: "vatable",
		outputVatAmount: "120.00",
		netAmount: "1120.00",
		...timestamp,
	})
	const invoiceJournalId = await seedJournal(db, context, {
		referenceNo: "JEV-INV-LRA-0001",
		description: `Posted sales invoice ${invoiceNo}`,
		entryDate: invoiceDate,
		sourceModule: "sales-invoice",
		sourceDocumentType: "sales_invoice",
		sourceDocumentId: String(invoiceId),
		sourceReference: invoiceNo,
		customerId,
		lines: [
			["1120", "1120.00", "0.00"],
			["4020", "0.00", "1000.00"],
			["2210", "0.00", "120.00"],
		],
	})
	await db
		.update(salesInvoices)
		.set({ canonicalJournalEntryId: invoiceJournalId })
		.where(eq(salesInvoices.id, invoiceId))
	const receiptDate = date(9)
	const paymentRef = "CR-LRA-0001"
	const [payment] = await db
		.insert(salesPayments)
		.values({
			salesInvoiceId: invoiceId,
			paymentMethod: "bank_transfer",
			amount: "400.00",
			referenceNo: paymentRef,
			bankName: "Demo Bank",
			receivedById: cashierId,
			receivedAt: receiptDate,
			createdAt: receiptDate,
		})
		.returning({ id: salesPayments.id })
	const paymentId = required(payment, "cash receipt").id
	const receiptJournalId = await seedJournal(db, context, {
		referenceNo: "JEV-CR-LRA-0001",
		description: `Partial collection on invoice ${invoiceNo}`,
		entryDate: receiptDate,
		sourceModule: "payments",
		sourceDocumentType: "sales_payment",
		sourceDocumentId: String(paymentId),
		sourceReference: paymentRef,
		customerId,
		lines: [
			["1020", "400.00", "0.00"],
			["1120", "0.00", "400.00"],
		],
	})
	await db
		.update(salesPayments)
		.set({ canonicalJournalEntryId: receiptJournalId })
		.where(eq(salesPayments.id, paymentId))
	const books = {
		companyId,
		branchId,
		documentType: "sale" as const,
		partyTin: buyerData.tin,
		partyName: buyerData.name,
		partyAddress: buyerData.address,
		invoiceNo,
		taxTreatment: "vatable" as const,
		createdById: cashierId,
		...timestamp,
	}
	await db.insert(looseleafSourceDocuments).values([
		{
			...books,
			journalKind: "sales_book",
			documentDate: invoiceDate,
			referenceNo: transactionNo,
			sourceModule: "sales-invoice",
			sourceRecordId: String(invoiceId),
			canonicalJournalEntryId: invoiceJournalId,
			description: lineText,
			grossAmount: "1120.00",
			vatRate: "0.120000",
		},
		{
			...books,
			journalKind: "cash_receipts",
			documentDate: receiptDate,
			referenceNo: paymentRef,
			sourceModule: "payments",
			sourceRecordId: String(paymentId),
			canonicalJournalEntryId: receiptJournalId,
			description: "Partial collection deposited by bank transfer.",
			grossAmount: "400.00",
			vatRate: "0.120000",
		},
	])
	const snapshot = {
		version: 1,
		profile: "cas-v2.1",
		invoice: {
			id: invoiceId,
			companyId,
			documentNo: invoiceNo,
			transactionDate: invoiceDate.toISOString(),
			sellerVatRegistrationType: "vat",
			netAmount: "1120.00",
			outputVatAmount: "120.00",
			vatableAmount: "1000.00",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			withholdingTax: "0.00",
		},
		seller: {
			tin: seller.tin,
			branchCode: seller.branchCode,
			registeredName: seller.legalName,
			businessName: seller.tradeName,
			email: office.contactEmail ?? seller.registeredEmail,
			address: office.address,
			ptuNo: series?.ptuNo ?? office.permitToUseNo,
		},
		buyer: buyerData,
		lines: [
			{
				lineNo: 1,
				unit: "service",
				description: lineText,
				quantity: "1.0000",
				taxType: "vatable",
				revenueAmount: "1000.00",
				outputVatAmount: "120.00",
				eisNetBase: "1100.00",
				eisNetDiscount: "100.00",
				eisDiscountCategory: "regular",
				eisTaxSales: "1000.00",
			},
		],
	}
	await db.insert(eisSubmissions).values({
		id: "26030000-0000-4000-8000-000000000019",
		companyId,
		invoiceId,
		documentNo: invoiceNo,
		snapshot,
		payloadHash: createHash("sha256")
			.update(JSON.stringify(orderedJson(snapshot)))
			.digest("hex"),
		status: "configuration_required",
		lastError: "EIS_CONFIGURATION_REQUIRED",
		nextRetryAt: null,
		createdAt: invoiceDate,
		updatedAt: invoiceDate,
	})
}

export async function seedLraBanking(db: DBClient, companyId: string) {
	const accountId = await ensureLraBankAccount(db)
	const accountName = "LRA Demo Operating Account"
	const [exists] = await db
		.select({ id: treasuryBankAccounts.id })
		.from(treasuryBankAccounts)
		.where(eq(treasuryBankAccounts.accountName, accountName))
		.limit(1)
	if (exists) return
	const [bank] = await db
		.insert(treasuryBankAccounts)
		.values({
			accountName,
			bankName: "Demo Bank",
			accountNo: "0000001001",
			accountCode: "BNK-LRA-001",
			currencyCode: "PHP",
			cashGlAccountId: accountId,
			openingBalance: "100000.00",
			currentBalance: "92000.00",
			status: "Active",
			notes: "Synthetic bank records are linked to December AP and AR journals.",
			...timestamp,
		})
		.returning({ id: treasuryBankAccounts.id })
	const bankAccountId = required(bank, "bank account").id
	const [session] = await db
		.insert(reconciliationSessions)
		.values({
			bankAccountId,
			period: "2026-12",
			openingBalance: "100000.00",
			statementBalance: "92000.00",
			bookBalance: "92000.00",
			status: "Open",
			notes: "Import a statement and match the three December Treasury movements.",
			...timestamp,
		})
		.returning({ id: reconciliationSessions.id })
	const sessionId = required(session, "bank reconciliation").id
	const movements = [
		{
			journal: "JEV-CR-LRA-0001",
			method: "AR Collection",
			debit: "0.00",
			credit: "400.00",
			ref: "CR-LRA-0001",
			source: "sales_payment",
			book: "Payments",
			document: "980001",
		},
		{
			journal: "JEV-DV-LRA-0001",
			method: "AP Payment",
			debit: "5600.00",
			credit: "0.00",
			ref: "LRA-CK-1001",
			source: "ap_voucher_payment",
			book: "AP",
			document: "DV-LRA-0001",
		},
		{
			journal: "JEV-DV-LRA-0002",
			method: "AP Payment",
			debit: "2800.00",
			credit: "0.00",
			ref: "ADA-LRA-0002",
			source: "ap_voucher_payment",
			book: "AP",
			document: "DV-LRA-0002",
		},
	] as const
	for (const movement of movements) {
		const [journal] = await db
			.select({ id: glJournalEntries.id, date: glJournalEntries.entryDate })
			.from(glJournalEntries)
			.where(
				and(
					eq(glJournalEntries.companyId, companyId),
					eq(glJournalEntries.referenceNo, movement.journal)
				)
			)
			.limit(1)
		const posted = required(journal, movement.journal)
		const description = `Bank settlement for ${movement.document}`
		const [transaction] = await db
			.insert(treasuryBankTransactions)
			.values({
				bankAccountId,
				transactionDate: posted.date,
				transactionType: movement.method,
				description,
				debitAmount: movement.debit,
				creditAmount: movement.credit,
				referenceNo: movement.ref,
				glAccountId: accountId,
				journalEntryId: posted.id,
				sourceDocumentType: movement.source,
				sourceDocumentNo: movement.document,
				status: "Posted",
				...timestamp,
			})
			.returning({ id: treasuryBankTransactions.id })
		await db.insert(reconciliationItems).values({
			sessionId,
			side: "Book",
			sourceModule: movement.book,
			sourceRef: movement.document,
			treasuryTransactionId: required(transaction, movement.document).id,
			transactionDate: posted.date,
			amount: movement.debit === "0.00" ? movement.credit : `-${movement.debit}`,
			reference: movement.ref,
			description,
			matchStatus: "Unmatched",
			...timestamp,
		})
	}
}

type DemoBankMovement = {
	journal: string
	reference: string
	source: string
	document: string
	description: string
	type: NonNullable<typeof treasuryBankTransactions.$inferInsert.transactionType>
	book: NonNullable<typeof reconciliationItems.$inferInsert.sourceModule>
	cents: number
	outstanding?: boolean
}

export async function enrichLraBanking(db: DBClient, context: DemoContext) {
	const accountCode = "BNK-LRA-002"
	const [existing] = await db
		.select({ id: treasuryBankAccounts.id })
		.from(treasuryBankAccounts)
		.where(eq(treasuryBankAccounts.accountCode, accountCode))
		.limit(1)
	if (existing) return

	const bookDate = (day: number) => new Date(Date.UTC(2026, 10, day, 2))
	const amount = (cents: number) => (cents / 100).toFixed(2)
	const openingCents = 4_200_000
	const statementFeeCents = -6_500
	const finalizedAt = date(1)
	const reviewedAt = date(12)
	const cashGlAccountId = await ensureLraBankAccount(db)
	const historical: DemoBankMovement[] = [
		{
			journal: "JEV-BNK-LRA-0101",
			reference: "INT-LRA-202611",
			source: "bank_interest",
			document: "INT-LRA-202611",
			description: "November interest on registry collections deposits",
			type: "Interest",
			book: "Treasury",
			cents: 8_525,
		},
		{
			journal: "JEV-BNK-LRA-0102",
			reference: "FEE-LRA-202611",
			source: "bank_charge",
			document: "FEE-LRA-202611",
			description: "November bank account service charge",
			type: "Bank Charge",
			book: "Treasury",
			cents: -21_500,
		},
	]
	const current: DemoBankMovement[] = [
		{
			journal: "JEV-CR-LRA-0101",
			reference: "CR-LRA-0101",
			source: "Linked AR Collection",
			document: "CR-LRA-0101",
			description: "Bank collection for registry invoice 980101",
			type: "AR Collection",
			book: "AR",
			cents: 1_904_000,
		},
		{
			journal: "JEV-DV-LRA-0101",
			reference: "LRA-CK-2101",
			source: "Linked AP Payment",
			document: "DV-LRA-0101",
			description: "Check settlement for voucher DV-LRA-0101",
			type: "AP Payment",
			book: "AP",
			cents: -1_344_000,
		},
		{
			journal: "JEV-CR-LRA-0102",
			reference: "CR-LRA-0102",
			source: "Linked AR Collection",
			document: "CR-LRA-0102",
			description: "Bank collection for registry invoice 980102",
			type: "AR Collection",
			book: "AR",
			cents: 1_200_000,
		},
		{
			journal: "JEV-DV-LRA-0102",
			reference: "ADA-LRA-0102",
			source: "Linked AP Payment",
			document: "DV-LRA-0102",
			description: "Authority to Debit Account settlement for voucher DV-LRA-0102",
			type: "AP Payment",
			book: "AP",
			cents: -840_000,
		},
		{
			journal: "JEV-DV-LRA-0103",
			reference: "LRA-BT-2103",
			source: "Linked AP Payment",
			document: "DV-LRA-0103",
			description: "Supplier bank transfer awaiting statement clearance",
			type: "AP Payment",
			book: "AP",
			cents: -1_680_000,
			outstanding: true,
		},
		{
			journal: "JEV-CR-LRA-0103",
			reference: "CR-LRA-0103",
			source: "Linked AR Collection",
			document: "CR-LRA-0103",
			description: "Bank collection for registry invoice 980103",
			type: "AR Collection",
			book: "AR",
			cents: 896_000,
		},
	]

	await db
		.insert(chartOfAccounts)
		.values({
			companyId: context.companyId,
			accountCode: "4045",
			accountName: "Interest Income",
			accountType: "income",
			normalBalance: "credit",
			isPostingAccount: true,
			isActive: true,
			...timestamp,
		})
		.onConflictDoNothing()
	await db
		.insert(financeChartAccounts)
		.values({
			accountCode: "4045",
			title: "Interest Income",
			classification: "Income",
			normalBalance: "credit",
			isActive: true,
			...timestamp,
		})
		.onConflictDoNothing()
	await db
		.insert(glPeriods)
		.values({
			companyId: context.companyId,
			fiscalYear: "2026",
			periodNo: 11,
			label: "November 2026",
			...timestamp,
		})
		.onConflictDoNothing()
	for (const movement of historical) {
		const interest = movement.cents > 0
		const postingAmount = amount(Math.abs(movement.cents))
		await seedJournal(db, context, {
			referenceNo: movement.journal,
			description: movement.description,
			entryDate: bookDate(interest ? 27 : 30),
			sourceModule: "treasury",
			sourceDocumentType: movement.source,
			sourceDocumentId: movement.document,
			sourceReference: movement.reference,
			lines: interest
				? [
						["1020", postingAmount, "0.00"],
						["4045", "0.00", postingAmount],
					]
				: [
						["5010", postingAmount, "0.00"],
						["1020", "0.00", postingAmount],
					],
		})
	}

	const priorBalance = openingCents + historical.reduce((sum, item) => sum + item.cents, 0)
	const currentBalance = priorBalance + current.reduce((sum, item) => sum + item.cents, 0)
	const [bank] = await db
		.insert(treasuryBankAccounts)
		.values({
			accountCode,
			accountName: "LRA Demo Collections Account",
			bankName: "Demo Bank",
			accountNo: "0000001002",
			currencyCode: "PHP",
			cashGlAccountId,
			openingBalance: amount(openingCents),
			currentBalance: amount(currentBalance),
			lastStatementDate: reviewedAt,
			status: "Active",
			notes: "Synthetic settlement account with November closed and December in review.",
			createdAt: bookDate(1),
			updatedAt: reviewedAt,
		})
		.returning({ id: treasuryBankAccounts.id })
	const bankAccountId = required(bank, "demo collections bank account").id
	const [administrator] = await db
		.select({ name: users.name })
		.from(users)
		.where(eq(users.id, context.administratorId))
		.limit(1)
	const periods = [
		{
			period: "2026-11",
			opening: openingCents,
			bookBalance: priorBalance,
			movements: historical,
			processedAt: finalizedAt,
			closed: true,
			statementFee: 0,
			notes: "November bank movements agreed to the monthly statement.",
		},
		{
			period: "2026-12",
			opening: priorBalance,
			bookBalance: currentBalance,
			movements: current,
			processedAt: reviewedAt,
			closed: false,
			statementFee: statementFeeCents,
			notes: "Review the outstanding supplier transfer and the statement-only service fee.",
		},
	]

	for (const period of periods) {
		const matches = period.movements.filter(movement => !movement.outstanding)
		const matched = matches.reduce((sum, movement) => sum + movement.cents, 0)
		const statementBalance = period.opening + matched + period.statementFee
		const variance = statementBalance - period.bookBalance
		const fileName = `demo-collections-statement-${period.period}.csv`
		const matchStatus = period.closed ? "Locked" : "Matched"
		const lockedAt = period.closed ? period.processedAt : null
		const [session] = await db
			.insert(reconciliationSessions)
			.values({
				bankAccountId,
				period: period.period,
				openingBalance: amount(period.opening),
				bookBalance: amount(period.bookBalance),
				statementBalance: amount(statementBalance),
				matchedAmount: amount(matched),
				unreconciledAmount: amount(period.statementFee),
				variance: amount(variance),
				status: period.closed ? "Closed" : "InReview",
				notes: period.notes,
				closedAt: period.closed ? period.processedAt : null,
				closedById: period.closed ? context.administratorId : null,
				createdAt: period.processedAt,
				updatedAt: period.processedAt,
			})
			.returning({ id: reconciliationSessions.id })
		const sessionId = required(session, "enriched bank reconciliation").id
		for (const movement of period.movements) {
			const [postedJournal] = await db
				.select({
					id: glJournalEntries.id,
					date: glJournalEntries.entryDate,
					debit: glJournalEntryLines.debitAmount,
					credit: glJournalEntryLines.creditAmount,
				})
				.from(glJournalEntries)
				.innerJoin(
					glJournalEntryLines,
					and(
						eq(glJournalEntryLines.entryId, glJournalEntries.id),
						eq(glJournalEntryLines.accountId, cashGlAccountId)
					)
				)
				.where(
					and(
						eq(glJournalEntries.companyId, context.companyId),
						eq(glJournalEntries.referenceNo, movement.journal),
						eq(glJournalEntries.status, "Posted")
					)
				)
				.limit(1)
			const journal = required(postedJournal, movement.journal)
			if (Math.round((Number(journal.debit) - Number(journal.credit)) * 100) !== movement.cents)
				throw new Error(`Seeded bank movement does not match journal ${movement.journal}.`)
			const [transaction] = await db
				.insert(treasuryBankTransactions)
				.values({
					bankAccountId,
					transactionDate: journal.date,
					transactionType: movement.type,
					description: movement.description,
					referenceNo: movement.reference,
					debitAmount: amount(Math.max(-movement.cents, 0)),
					creditAmount: amount(Math.max(movement.cents, 0)),
					glAccountId: cashGlAccountId,
					journalEntryId: journal.id,
					sourceDocumentType: movement.source,
					sourceDocumentNo: movement.document,
					status: "Posted",
					isReconciled: period.closed,
					createdAt: journal.date,
					updatedAt: period.processedAt,
				})
				.returning({ id: treasuryBankTransactions.id })
			const item = {
				sessionId,
				transactionDate: journal.date,
				amount: amount(movement.cents),
				reference: movement.reference,
				description: movement.description,
				createdAt: period.processedAt,
				updatedAt: period.processedAt,
			}
			const [statement] = movement.outstanding
				? []
				: await db
						.insert(reconciliationItems)
						.values({
							...item,
							side: "Statement",
							sourceModule: "Bank Statement",
							sourceRef: fileName,
							matchStatus,
							lockedAt,
						})
						.returning({ id: reconciliationItems.id })
			const [book] = await db
				.insert(reconciliationItems)
				.values({
					...item,
					side: "Book",
					sourceModule: movement.book,
					sourceRef: movement.document,
					treasuryTransactionId: required(transaction, movement.journal).id,
					matchStatus: statement ? matchStatus : "Unmatched",
					matchedItemId: statement?.id ?? null,
					lockedAt,
				})
				.returning({ id: reconciliationItems.id })
			if (statement)
				await db
					.update(reconciliationItems)
					.set({ matchedItemId: required(book, movement.journal).id })
					.where(eq(reconciliationItems.id, statement.id))
		}
		if (period.statementFee) {
			await db.insert(reconciliationItems).values({
				sessionId,
				side: "Statement",
				sourceModule: "Bank Statement",
				sourceRef: fileName,
				transactionDate: date(11),
				amount: amount(period.statementFee),
				reference: "FEE-LRA-202612",
				description: "Statement-only electronic collections service charge",
				exceptionType: "Bank Charge",
				matchStatus: "Excepted",
				resolutionNotes: "Treasury must verify the charge and post the corresponding bank expense.",
				createdAt: period.processedAt,
				updatedAt: period.processedAt,
			})
		}
		const actor = {
			sessionId,
			actorId: context.administratorId,
			actorName: administrator?.name ?? null,
			createdAt: period.processedAt,
		}
		await db.insert(reconciliationAuditEvents).values([
			{ ...actor, action: "session.create", payload: { period: period.period, bankAccountId } },
			{
				...actor,
				action: "session.import",
				payload: {
					fileName,
					rowsImported: matches.length + Number(Boolean(period.statementFee)),
				},
			},
			{
				...actor,
				action: "session.autoMatch",
				payload: { matchedItems: matches.length },
			},
			...(period.closed
				? [
						{
							...actor,
							action: "session.close",
							payload: { matchedAmount: amount(matched), variance: amount(variance) },
						},
					]
				: []),
		])
	}
}

async function seedPayroll(db: DBClient, context: DemoContext) {
	const employeeAna = {
		id: employeeId,
		employeeNo: "EMP-LRA-001",
		name: "Ana Demo Reyes",
		position: "Records Officer",
		active: true,
		defaultBasicPay: "25000.00",
	}
	const employeeMateo = {
		id: "26030000-0000-4000-8000-000000000002",
		employeeNo: "EMP-LRA-002",
		name: "Mateo Demo Santos",
		position: "Registry Specialist",
		active: true,
		defaultBasicPay: "22000.00",
	}
	const paidRunId = "26030000-0000-4000-8000-000000000006"
	const payrollRef = "PAY-LRA-0001"
	const payrollFields = {
		expenseAccount: "5070",
		payableAccount: "2240",
		deductionAccounts: { gsis: "2250", philhealth: "2260" },
		gross: "25000.00",
		net: "22500.00",
		deductionTotals: { gsis: "2000.00", philhealth: "500.00" },
		createdBy: financeUserId("payroll"),
		items: [
			{
				employeeId: employeeAna.id,
				employeeName: employeeAna.name,
				basicPay: "25000.00",
				otherPay: "0.00",
				deductions: [
					{ kind: "gsis", amount: "2000.00" },
					{ kind: "philhealth", amount: "500.00" },
				],
			},
		],
	}
	const journalSpecs = {
		sourceModule: "payroll",
		sourceDocumentId: paidRunId,
	}
	const journalEntryId = await seedJournal(db, context, {
		...journalSpecs,
		referenceNo: "JEV-PAY-LRA-0001",
		description: "Posted payroll PAY-LRA-0001",
		entryDate: date(5),
		sourceDocumentType: "payroll-accrual",
		sourceReference: payrollRef,
		lines: [
			["5070", "25000.00", "0.00"],
			["2250", "0.00", "2000.00"],
			["2260", "0.00", "500.00"],
			["2240", "0.00", "22500.00"],
		],
	})
	const paymentJournalId = await seedJournal(db, context, {
		...journalSpecs,
		referenceNo: "JEV-PAY-LRA-PAYMENT",
		description: "Payment of net salaries for PAY-LRA-0001",
		entryDate: date(8),
		sourceDocumentType: "payroll-payment",
		sourceReference: "PAYBANK-LRA-0001",
		lines: [
			["2240", "22500.00", "0.00"],
			["1011", "0.00", "22500.00"],
		],
	})
	const remittanceJournalId = await seedJournal(db, context, {
		...journalSpecs,
		referenceNo: "JEV-PAY-LRA-GSIS",
		description: "GSIS deduction remitted for PAY-LRA-0001",
		entryDate: date(9),
		sourceDocumentType: "payroll-remittance-gsis",
		sourceReference: "GSIS-LRA-0001",
		lines: [
			["2250", "2000.00", "0.00"],
			["1011", "0.00", "2000.00"],
		],
	})
	await db.insert(gamPageCollections).values({
		moduleKey: "cas:payroll",
		collectionKey: context.companyId,
		updatedBy: financeUserId("payroll"),
		...timestamp,
		payload: {
			employees: [employeeAna, employeeMateo],
			runs: [
				{
					...payrollFields,
					id: "26030000-0000-4000-8000-000000000007",
					reference: "PAY-LRA-0002",
					periodStart: "2026-12-06",
					periodEnd: "2026-12-12",
					postingDate: "2026-12-12",
					status: "Draft",
					remittances: {},
				},
				{
					...payrollFields,
					id: paidRunId,
					reference: payrollRef,
					periodStart: "2026-12-01",
					periodEnd: "2026-12-05",
					postingDate: "2026-12-05",
					status: "Posted",
					approvedBy: financeUserId("administrator"),
					journalEntryId,
					payment: {
						date: "2026-12-08",
						cashAccount: "1011",
						reference: "PAYBANK-LRA-0001",
						journalEntryId: paymentJournalId,
					},
					remittances: {
						gsis: {
							date: "2026-12-09",
							cashAccount: "1011",
							reference: "GSIS-LRA-0001",
							journalEntryId: remittanceJournalId,
						},
					},
				},
			],
		},
	})
}

async function seedInventoryAndSchedules(db: DBClient, context: DemoContext) {
	const { companyId } = context
	const propertyOfficer = financeUserId("property")
	const payrollOfficer = financeUserId("payroll")
	const inventory = required(
		(
			await db
				.select()
				.from(chartOfAccounts)
				.where(
					and(eq(chartOfAccounts.companyId, companyId), eq(chartOfAccounts.accountCode, "1300"))
				)
		)[0],
		"inventory account"
	)
	const [product] = await db
		.insert(productsServices)
		.values({
			companyId,
			sku: "LRA-STK-001",
			barcode: "LRA-STK-001",
			name: "Archive document box",
			description: "Physical file storage box for registry documents",
			type: "product",
			unit: "box",
			unitPrice: "160.00",
			cost: "120.00",
			inventoryAccountId: inventory.id,
			status: "active",
			...timestamp,
		})
		.returning({ id: productsServices.id })
	await db.insert(productInventoryCounts).values({
		companyId,
		productServiceId: required(product, "inventory item").id,
		countedOn: "2026-12-09",
		quantity: "4.0000",
		unitCost: "120.00",
		unit: "box",
		inventoryAccountId: inventory.id,
		inventoryAccountCode: inventory.accountCode,
		inventoryAccountName: inventory.accountName,
		location: "Registry Supplies Room",
		notes: "Four boxes remaining after two were issued to Records.",
		createdById: propertyOfficer,
		updatedById: propertyOfficer,
		...timestamp,
	})
	const stockId = "lra-demo-stock-001"
	const assetId = "lra-demo-ppe-001"
	const warehouse = "Registry Supplies Room"
	const stockCode = "LRA-STK-001"
	const assetCode = "LRA-IT-001"
	const batchNo = "DEMO-2601"
	const createdAt = fixtureTime.toISOString()
	const records = [
		{
			moduleKey: `supply-inventory-item:company:${companyId}`,
			collectionKey: "items-v3",
			updatedBy: propertyOfficer,
			payload: [
				{
					id: stockId,
					itemCode: stockCode,
					description: "Archive document box",
					category: "Supplies/Materials",
					uom: "box",
					fundCluster: "01",
					officeWarehouse: warehouse,
					unitCost: 120,
					quantity: 4,
					minStock: 5,
					stockStatus: "Low Stock",
					lifecycleStatus: "Active",
					pickingCriteria: "FIFO",
					createdAt,
					updatedAt: date(9).toISOString(),
				},
				{
					id: assetId,
					itemCode: assetCode,
					description: "Records office document scanner",
					category: "PPE",
					uom: "unit",
					fundCluster: "01",
					officeWarehouse: "Records Division",
					unitCost: 60000,
					quantity: 1,
					minStock: 0,
					stockStatus: "In Stock",
					lifecycleStatus: "Active",
					accountableOfficer: "Ana Demo Reyes",
					officeAssignment: "Records Division",
					propertyDocRef: "PPELC-LRA-0001",
					createdAt,
					updatedAt: date(9).toISOString(),
				},
			],
		},
		{
			moduleKey: `supply-inventory-item:company:${companyId}`,
			collectionKey: "movements-v3",
			updatedBy: propertyOfficer,
			payload: [
				{
					id: "lra-stock-receipt-001",
					date: "2026-12-05",
					itemId: stockId,
					itemCode: stockCode,
					description: "Archive document boxes received",
					documentType: "Stock In",
					quantity: 6,
					referenceDoc: "PI-LRA-0001",
					enteredBy: "Property and Inventory Officer",
					qtyBefore: 0,
					qtyAfter: 6,
				},
				{
					id: "lra-stock-issue-001",
					date: "2026-12-09",
					itemId: stockId,
					itemCode: stockCode,
					description: "Archive document boxes issued to Records",
					documentType: "Stock Out",
					quantity: 2,
					referenceDoc: "RIS-LRA-0001",
					enteredBy: "Property and Inventory Officer",
					qtyBefore: 6,
					qtyAfter: 4,
				},
			],
		},
		{
			moduleKey: `supply-inventory-item:company:${companyId}`,
			collectionKey: "units-v1",
			updatedBy: propertyOfficer,
			payload: Array.from({ length: 6 }, (_, index) => {
				const sequence = String(index + 1).padStart(4, "0")
				const issued = index >= 4
				return {
					unitId: `UNIT-${stockCode}-${batchNo}-${sequence}`,
					itemCode: stockCode,
					itemDescription: "Archive document box",
					batchNo,
					barcode: `BC-K001-2601-${sequence}`,
					status: issued ? "issued" : "available",
					warehouse,
					issuedTo: issued ? "Records Division" : null,
					issuedAt: issued ? date(9).toISOString() : null,
					createdAt: date(5).toISOString(),
					updatedAt: date(9).toISOString(),
				}
			}),
		},
		{
			moduleKey: `supply-batch-expiry-monitoring:company:${companyId}`,
			collectionKey: "batches",
			updatedBy: propertyOfficer,
			payload: [
				{
					id: "lra-demo-stock-batch-001",
					itemCode: stockCode,
					itemName: "Archive document box",
					category: "Supplies/Materials",
					batchNo,
					mfgDate: "",
					expiryDate: null,
					onHand: 4,
					warehouse,
					status: "Healthy",
				},
			],
		},
		{
			moduleKey: `reports-ppelc:company:${companyId}`,
			collectionKey: "rows",
			updatedBy: propertyOfficer,
			payload: [
				{
					id: "PPELC-LRA-0001",
					status: "Draft",
					createdAt,
					updatedAt: date(9).toISOString(),
					values: {
						entityName: "CAS Demonstration Workspace",
						fundCluster: "01",
						propertyPlantEquipment: "Office and IT Equipment",
						description: "Records office document scanner",
						objectAccountCode: assetCode,
						estimatedUsefulLife: "60 months",
						rateOfDepreciation: "PHP 900.00 per month",
					},
					tableRows: [
						{
							entryDate: "2026-12-01",
							reference: "AR-LRA-PPE-001",
							qty: "1",
							receiptQty: "1",
							unitCost: "60000.00",
							totalCost: "60000.00",
							accumulatedDepreciation: "0.00",
							accumulatedImpairmentLosses: "0.00",
							adjustmentsIssuesTransfer: "Acquired and assigned to Administrative Services",
							adjustedCost: "60000.00",
							repairHistory: "None",
							natureOfRepair: "None",
							amount: "0.00",
						},
						{
							entryDate: "2026-12-09",
							reference: "PTR-LRA-0001",
							qty: "1",
							receiptQty: "0",
							unitCost: "60000.00",
							totalCost: "60000.00",
							accumulatedDepreciation: "0.00",
							accumulatedImpairmentLosses: "0.00",
							adjustmentsIssuesTransfer: "Transferred to Records Division",
							adjustedCost: "60000.00",
							repairHistory: "None",
							natureOfRepair: "None",
							amount: "0.00",
						},
					],
				},
			],
		},
		{
			moduleKey: "accounting:payroll",
			collectionKey: companyId,
			updatedBy: payrollOfficer,
			payload: [
				{
					id: "26030000-0000-4000-8000-000000000003",
					referenceNo: "PAY-LRA-LEGACY-0001",
					payrollPeriod: "November 16 to 30, 2026",
					employees: "2",
					grossPayroll: "47000.00",
					deductions: "5100.00",
					netPayroll: "41900.00",
					payDate: "2026-11-30",
					status: "Approved",
					notes:
						"Legacy sample summary. Employee detail is available in the CAS payroll workspace.",
					createdAt,
					updatedAt: createdAt,
				},
			],
		},
		{
			moduleKey: "accounting:time-sheets",
			collectionKey: companyId,
			updatedBy: payrollOfficer,
			payload: [
				{
					id: "26030000-0000-4000-8000-000000000004",
					referenceNo: "TS-LRA-0001",
					employee: "Ana Demo Reyes",
					period: "December 1 to 8, 2026",
					regularHours: "48",
					overtimeHours: "2",
					status: "Approved",
					notes: "Records Division.",
					createdAt,
					updatedAt: createdAt,
				},
			],
		},
		{
			moduleKey: "accounting:schedules",
			collectionKey: companyId,
			updatedBy: financeUserId("accounting"),
			payload: [
				{
					id: "26030000-0000-4000-8000-000000000005",
					referenceNo: "SCH-LRA-0001",
					scheduleType: "Accounts Receivable Aging",
					period: "December 2026",
					owner: "Billing and Collections Officer",
					dueDate: "2026-12-31",
					status: "Scheduled",
					notes: "Review the outstanding balance for invoice 980001.",
					createdAt,
					updatedAt: createdAt,
				},
			],
		},
	]
	await db.insert(gamPageCollections).values(records.map(record => ({ ...record, ...timestamp })))
}

const operationIds = Array.from({ length: 24 }, (_, index) => 101 + index)
const operationId = (group: string, sequence: number) =>
	`26030000-${group}-4000-8000-${String(sequence).padStart(12, "0")}`
const operationDate = (day: number) => date(day).toISOString().slice(0, 10)
const operationMoney = (amount: number) => amount.toFixed(2)
const operationCollections = {
	payroll: "cas:payroll",
	property: "cas:property-equipment",
	inventory: "supply-inventory-item",
}

function appendNewOperations<T>(current: T[], extra: T[], key: (row: T) => string) {
	const existing = new Set(current.map(key))
	return [...current, ...extra.filter(row => !existing.has(key(row)))]
}

async function readOperationCollection(db: DBClient, moduleKey: string, collectionKey: string) {
	const [row] = await db
		.select({ payload: gamPageCollections.payload })
		.from(gamPageCollections)
		.where(
			and(
				eq(gamPageCollections.moduleKey, moduleKey),
				eq(gamPageCollections.collectionKey, collectionKey)
			)
		)
		.for("update")
	return row?.payload
}

async function storeOperationCollection(
	db: DBClient,
	moduleKey: string,
	collectionKey: string,
	updatedBy: string,
	payload: unknown
) {
	await db
		.insert(gamPageCollections)
		.values({ moduleKey, collectionKey, updatedBy, payload, ...timestamp })
		.onConflictDoUpdate({
			target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
			set: { payload },
		})
}

async function appendOperationRows<T>(
	db: DBClient,
	moduleKey: string,
	collectionKey: string,
	updatedBy: string,
	rows: T[],
	key: (row: T) => string
) {
	if (!rows.length) return
	const current = await readOperationCollection(db, moduleKey, collectionKey)
	const existing = Array.isArray(current) ? (current as T[]) : []
	await storeOperationCollection(
		db,
		moduleKey,
		collectionKey,
		updatedBy,
		appendNewOperations(existing, rows, key)
	)
}

async function enrichPayrollOperations(db: DBClient, context: DemoContext) {
	const officer = financeUserId("payroll")
	const reviewer = financeUserId("administrator")
	const current = (await readOperationCollection(
		db,
		operationCollections.payroll,
		context.companyId
	)) as PayrollWorkspace
	const givenNames = ["Andrea", "Carlo", "Celia", "Dario", "Elena", "Inez", "Jose", "Luz"]
	const surnames = ["Rivera", "Navarro", "Cruz"]
	const positions = [
		"Records Analyst",
		"Registry Assistant",
		"Branch Clerk",
		"Financial Analyst",
		"Records Officer",
		"Office Aide",
	]
	const sampleEmployees = operationIds.map((sequence, index) => ({
		id: operationId("1000", sequence),
		employeeNo: `EMP-LRA-${sequence}`,
		name: `${givenNames[index % givenNames.length]} Demo ${surnames[Math.floor(index / givenNames.length)]}`,
		position: positions[index % positions.length]!,
		defaultBasicPay: operationMoney(18_000 + (index % 9) * 1_100),
		active: index % 9 !== 8,
	}))
	const employees = appendNewOperations(current.employees, sampleEmployees, row => row.id)
	const employeeById = new Map(employees.map(employee => [employee.id, employee]))
	const existingRuns = new Set(current.runs.map(run => run.id))
	const runs: PayrollRun[] = []
	for (const [index, sequence] of operationIds.entries()) {
		const id = operationId("1001", sequence)
		if (existingRuns.has(id)) continue
		const employee = required(employeeById.get(sampleEmployees[index]!.id), "payroll employee")
		const reference = `PAY-LRA-${String(sequence).padStart(4, "0")}`
		const status = index % 4 === 0 ? "Draft" : index % 4 === 1 ? "Approved" : "Posted"
		const periodEnd = 5 + (index % 4)
		const other = (index % 6) * 250
		const grossAmount = Number(employee.defaultBasicPay) + other
		const gsis = operationMoney(1_400 + (index % 5) * 140)
		const philhealth = operationMoney(450 + (index % 3) * 50)
		const gross = operationMoney(grossAmount)
		const net = operationMoney(grossAmount - Number(gsis) - Number(philhealth))
		const run: PayrollRun = {
			id,
			reference,
			status,
			periodStart: operationDate(1 + (index % 2)),
			periodEnd: operationDate(periodEnd),
			postingDate: operationDate(periodEnd),
			expenseAccount: "5070",
			payableAccount: "2240",
			deductionAccounts: { gsis: "2250", philhealth: "2260" },
			gross,
			net,
			deductionTotals: { gsis, philhealth },
			createdBy: index % 8 === 0 ? reviewer : officer,
			approvedBy: status === "Draft" ? undefined : reviewer,
			items: [
				{
					employeeId: employee.id,
					employeeName: employee.name,
					basicPay: employee.defaultBasicPay,
					otherPay: operationMoney(other),
					deductions: [
						{ kind: "gsis", amount: gsis },
						{ kind: "philhealth", amount: philhealth },
					],
				},
			],
			remittances: {},
		}
		if (status === "Posted") {
			const journal = { sourceModule: "payroll", sourceDocumentId: id }
			run.journalEntryId = await seedJournal(db, context, {
				...journal,
				referenceNo: `JEV-${reference}`,
				description: `Posted payroll ${reference}`,
				entryDate: date(periodEnd),
				sourceDocumentType: "payroll-accrual",
				sourceReference: reference,
				lines: [
					["5070", gross, "0.00"],
					["2250", "0.00", gsis],
					["2260", "0.00", philhealth],
					["2240", "0.00", net],
				],
			})
			if (index % 3 !== 0) {
				const paymentReference = `PAYBANK-LRA-${sequence}`
				run.payment = {
					date: operationDate(periodEnd + 1),
					reference: paymentReference,
					cashAccount: "1011",
					journalEntryId: await seedJournal(db, context, {
						...journal,
						referenceNo: `JEV-${paymentReference}`,
						description: `Net salary payment for ${reference}`,
						entryDate: date(periodEnd + 1),
						sourceDocumentType: "payroll-payment",
						sourceReference: paymentReference,
						lines: [
							["2240", net, "0.00"],
							["1011", "0.00", net],
						],
					}),
				}
			}
			if (index % 2 === 0) {
				const remittanceReference = `GSIS-LRA-${sequence}`
				run.remittances.gsis = {
					date: operationDate(periodEnd + 2),
					reference: remittanceReference,
					cashAccount: "1011",
					journalEntryId: await seedJournal(db, context, {
						...journal,
						referenceNo: `JEV-${remittanceReference}`,
						description: `GSIS remittance for ${reference}`,
						entryDate: date(periodEnd + 2),
						sourceDocumentType: "payroll-remittance-gsis",
						sourceReference: remittanceReference,
						lines: [
							["2250", gsis, "0.00"],
							["1011", "0.00", gsis],
						],
					}),
				}
			}
		}
		runs.push(run)
	}
	await storeOperationCollection(db, operationCollections.payroll, context.companyId, officer, {
		...current,
		employees,
		runs: [...current.runs, ...runs],
	})
	await appendOperationRows(
		db,
		"accounting:time-sheets",
		context.companyId,
		officer,
		sampleEmployees.map((employee, index) => ({
			id: operationId("1002", operationIds[index]!),
			referenceNo: `TS-LRA-${String(operationIds[index]).padStart(4, "0")}`,
			employee: employee.name,
			period: "December 1 to 8, 2026",
			regularHours: String(40 + (index % 4) * 4),
			overtimeHours: String(index % 5),
			status: index % 4 === 0 ? "Draft" : "Approved",
			notes: employee.position,
			createdAt: fixtureTime.toISOString(),
			updatedAt: date(8).toISOString(),
		})),
		row => row.id
	)
}

async function enrichPropertyOperations(db: DBClient, context: DemoContext) {
	const officer = financeUserId("property")
	const current = (await readOperationCollection(
		db,
		operationCollections.property,
		context.companyId
	)) as PropertyEquipmentWorkspace
	const assetNames = [
		"Workgroup laser printer",
		"Document imaging workstation",
		"Archive dehumidifier",
		"Registry network switch",
		"Secure records cabinet",
		"Public service kiosk",
	]
	const offices = [
		"Records Division",
		"Administrative Services",
		"Public Assistance",
		"Registry Systems",
	]
	const assets: PropertyEquipmentAsset[] = []
	const existingAssets = new Set(current.assets.map(asset => asset.id))
	for (const [index, sequence] of operationIds.entries()) {
		const id = operationId("2000", sequence)
		if (existingAssets.has(id)) continue
		const assetNo = `LRA-PPE-${sequence}`
		const cost = operationMoney(18_000 + index * 2_500)
		const acquisitionReference = `AR-LRA-PPE-${sequence}`
		const location = offices[index % offices.length]!
		const custodian = index % 2 === 0 ? "Ana Demo Reyes" : "Mateo Demo Santos"
		const journal = { sourceModule: "property-equipment", sourceDocumentId: id }
		const acquisitionJournalEntryId = await seedJournal(db, context, {
			...journal,
			referenceNo: `JEV-PPE-ACQ-${sequence}`,
			description: `Acquisition of equipment ${assetNo}`,
			entryDate: date(1 + (index % 3)),
			sourceDocumentType: "ppe_acquisition",
			sourceReference: acquisitionReference,
			lines: [
				["1500", cost, "0.00"],
				["1010", "0.00", cost],
			],
		})
		const asset: PropertyEquipmentAsset = {
			id,
			assetNo,
			name: `${assetNames[index % assetNames.length]} ${String(Math.floor(index / assetNames.length) + 1).padStart(2, "0")}`,
			acquiredOn: operationDate(1 + (index % 3)),
			acquisitionReference,
			acquisitionJournalEntryId,
			cost,
			residual: operationMoney(Number(cost) / 10),
			lifeMonths: index % 3 === 0 ? 36 : 60,
			location,
			custodian,
			assetAccount: "1500",
			accumulatedAccount: "1590",
			expenseAccount: "5050",
			events: [],
		}
		if (index % 3 === 1) {
			asset.events.push({
				kind: "transfer",
				operationId: operationId("2001", sequence),
				date: operationDate(8),
				reference: `PTR-LRA-${sequence}`,
				fromLocation: offices[(index + 1) % offices.length]!,
				fromCustodian: custodian === "Ana Demo Reyes" ? "Mateo Demo Santos" : "Ana Demo Reyes",
				location,
				custodian,
			})
		}
		if (index % 5 === 4) {
			const reference = `PDR-LRA-${sequence}`
			const sold = index % 2 === 0
			const proceeds = sold ? operationMoney(Number(cost) / 2) : "0.00"
			const disposalLines: Line[] = [
				["5080", operationMoney(Number(cost) - Number(proceeds)), "0.00"],
				["1500", "0.00", cost],
			]
			if (sold) disposalLines.unshift(["1010", proceeds, "0.00"])
			asset.events.push({
				kind: "disposal",
				operationId: operationId("2002", sequence),
				date: operationDate(11),
				reference,
				method: sold ? "Sale" : "Write-off",
				proceeds,
				bookValue: cost,
				journalEntryId: await seedJournal(db, context, {
					...journal,
					referenceNo: `JEV-${reference}`,
					description: `Disposal of equipment ${assetNo}`,
					entryDate: date(11),
					sourceDocumentType: "ppe_disposal",
					sourceReference: reference,
					lines: disposalLines,
				}),
			})
		}
		assets.push(asset)
	}
	await storeOperationCollection(db, operationCollections.property, context.companyId, officer, {
		...current,
		assets: [...current.assets, ...assets],
	})
}

async function enrichInventoryOperations(db: DBClient, context: DemoContext) {
	const { companyId } = context
	const officer = financeUserId("property")
	const moduleKey = `${operationCollections.inventory}:company:${companyId}`
	const category = "Supplies/Materials"
	const unit = "pack"
	const receivedAt = operationDate(5)
	const issuedAt = operationDate(11)
	const names = [
		"Document labels",
		"Archival folders",
		"Registry logbooks",
		"Security seals",
		"Printer paper",
		"Protective file sleeves",
	]
	const warehouseNames = ["Registry Supplies Room", "Records Annex", "Administrative Stockroom"]
	const [inventoryAccount] = await db
		.select()
		.from(chartOfAccounts)
		.where(and(eq(chartOfAccounts.companyId, companyId), eq(chartOfAccounts.accountCode, "1300")))
		.limit(1)
	const ledgerAccount = required(inventoryAccount, "inventory account")
	const current = await readOperationCollection(db, moduleKey, "items-v3")
	const items = Array.isArray(current) ? (current as { itemCode: string }[]) : []
	const existingCodes = new Set(items.map(item => item.itemCode))
	const rows = operationIds.flatMap((sequence, index) => {
		const itemCode = `LRA-STK-${sequence}`
		if (existingCodes.has(itemCode)) return []
		const received = 5 + (index % 4)
		const quantity = index % 6 === 0 ? 0 : index % 3 === 0 ? 2 : received - 1
		const description = `${names[index % names.length]} ${String(Math.floor(index / names.length) + 1).padStart(2, "0")}`
		const warehouse = warehouseNames[index % warehouseNames.length]!
		const unitCost = 45 + index * 13
		const id = `lra-demo-stock-${sequence}`
		return [
			{
				id,
				sequence,
				itemCode,
				description,
				warehouse,
				unitCost,
				received,
				quantity,
				batchNo: `LRA-DEC-${sequence}`,
			},
		]
	})
	for (const row of rows) {
		const [insertedProduct] = await db
			.insert(productsServices)
			.values({
				companyId,
				sku: row.itemCode,
				barcode: row.itemCode,
				name: row.description,
				description: `Demonstration inventory for ${row.warehouse}`,
				type: "product",
				unit,
				unitPrice: operationMoney(row.unitCost + 25),
				cost: operationMoney(row.unitCost),
				inventoryAccountId: ledgerAccount.id,
				status: "active",
				...timestamp,
			})
			.onConflictDoNothing()
			.returning({ id: productsServices.id })
		if (insertedProduct)
			await db
				.insert(productInventoryCounts)
				.values({
					companyId,
					productServiceId: insertedProduct.id,
					countedOn: operationDate(12),
					quantity: String(row.quantity),
					unitCost: operationMoney(row.unitCost),
					unit,
					inventoryAccountId: ledgerAccount.id,
					inventoryAccountCode: ledgerAccount.accountCode,
					inventoryAccountName: ledgerAccount.accountName,
					location: row.warehouse,
					notes: "Demo stock count after the linked receipt and issue.",
					createdById: officer,
					updatedById: officer,
					...timestamp,
				})
				.onConflictDoNothing()
	}
	const unitRecords = rows.flatMap(row =>
		Array.from({ length: row.received }, (_, index) => {
			const serial = String(index + 1).padStart(3, "0")
			const issued = index >= row.quantity
			return {
				unitId: `UNIT-${row.itemCode}-${serial}`,
				itemCode: row.itemCode,
				itemDescription: row.description,
				batchNo: row.batchNo,
				barcode: `BC-LRA-${row.sequence}-${serial}`,
				status: issued ? "issued" : "available",
				warehouse: row.warehouse,
				issuedTo: issued ? "Records Division" : null,
				issuedAt: issued ? date(11).toISOString() : null,
				createdAt: date(5).toISOString(),
				updatedAt: date(11).toISOString(),
			}
		})
	)
	await storeOperationCollection(db, moduleKey, "items-v3", officer, [
		...items,
		...rows.map(row => ({
			id: row.id,
			itemCode: row.itemCode,
			description: row.description,
			category,
			uom: unit,
			fundCluster: "01",
			officeWarehouse: row.warehouse,
			unitCost: row.unitCost,
			quantity: row.quantity,
			minStock: 3,
			stockStatus:
				row.quantity === 0 ? "Out of Stock" : row.quantity <= 3 ? "Low Stock" : "In Stock",
			lifecycleStatus: "Active",
			pickingCriteria: "FIFO",
			createdAt: date(5).toISOString(),
			updatedAt: date(11).toISOString(),
		})),
	])
	await appendOperationRows(db, moduleKey, "units-v1", officer, unitRecords, row => row.unitId)
	await appendOperationRows(
		db,
		moduleKey,
		"phys-counts-v3",
		officer,
		rows.map((row, index) => ({
			id: `COUNT-LRA-${row.sequence}`,
			itemId: row.id,
			itemCode: row.itemCode,
			description: row.description,
			uom: unit,
			bookQty: row.quantity,
			physicalQty: row.quantity,
			variance: 0,
			countDate: operationDate(12),
			countedBy: "Property and Inventory Officer",
			remarks: "December demonstration stock count.",
			reconciled: index % 3 !== 0,
		})),
		row => row.id
	)
	await appendOperationRows(
		db,
		moduleKey,
		"movements-v3",
		officer,
		rows.flatMap(row => {
			const entry = {
				itemId: row.id,
				itemCode: row.itemCode,
				description: row.description,
				enteredBy: "Property and Inventory Officer",
			}
			return [
				{
					...entry,
					id: `lra-stock-receipt-${row.sequence}`,
					date: receivedAt,
					documentType: "Stock In",
					referenceDoc: `DR-LRA-STK-${row.sequence}`,
					party: "CAS Demo Supply Cooperative",
					quantity: row.received,
					qtyBefore: 0,
					qtyAfter: row.received,
				},
				{
					...entry,
					id: `lra-stock-issue-${row.sequence}`,
					date: issuedAt,
					documentType: "Stock Out",
					referenceDoc: `RIS-LRA-${row.sequence}`,
					party: "Records Division",
					quantity: row.received - row.quantity,
					qtyBefore: row.received,
					qtyAfter: row.quantity,
				},
			]
		}),
		row => row.id
	)
	await appendOperationRows(
		db,
		`supply-batch-expiry-monitoring:company:${companyId}`,
		"batches",
		officer,
		rows.map(row => ({
			id: `lra-demo-stock-batch-${row.sequence}`,
			itemCode: row.itemCode,
			itemName: row.description,
			category,
			batchNo: row.batchNo,
			mfgDate: "",
			expiryDate: null,
			onHand: row.quantity,
			warehouse: row.warehouse,
			status: row.quantity > 0 ? "Healthy" : "Depleted",
		})),
		row => row.id
	)
	await appendOperationRows(
		db,
		`supply-issued-items:company:${companyId}`,
		"rows",
		officer,
		rows.map(row => {
			const issued = unitRecords.filter(
				record => record.itemCode === row.itemCode && record.status === "issued"
			)
			return {
				id: `lra-stock-issued-log-${row.sequence}`,
				risNo: `RIS-LRA-${row.sequence}`,
				stockNo: row.itemCode,
				description: row.description,
				category,
				unit,
				issuedQty: issued.length,
				issuedAt: date(11).toISOString(),
				requestedByName: "Records Division",
				status: "Issued",
				unitIds: issued.map(record => record.unitId),
				unitBarcodes: issued.map(record => record.barcode),
				batchAllocations: [{ batchNo: row.batchNo, qty: issued.length }],
			}
		}),
		row => row.id
	)
}

export async function enrichLraOperations(db: DBClient, context: DemoContext) {
	await enrichPayrollOperations(db, context)
	await enrichPropertyOperations(db, context)
	await enrichInventoryOperations(db, context)
}

export async function seedLraModules(db: DBClient, context: DemoContext, password: string) {
	const demoAddress = "100 Demonstration Avenue, Quezon City"
	await db
		.update(companies)
		.set({
			businessAddress: demoAddress,
			tinIssuanceDate: "2026-01-05",
			registeringOffice: "head_office",
			complianceNotes: "Fictional CAS demonstration taxpayer and accounting records.",
		})
		.where(eq(companies.id, context.companyId))
	await db.update(branches).set({ address: demoAddress }).where(eq(branches.id, context.branchId))
	await db
		.insert(systemProviderProfile)
		.values({
			softwareName: "Quanby Computerized Accounting System",
			softwareVersion: "1.0.0",
			posSupplierName: "CAS Demonstration Provider",
			posSupplierTin: "000-000-000-000",
			posSupplierAddress: demoAddress,
			posSupplierAccreditationNo: "DEMO-ACC-0001",
			posSupplierAccreditationIssuedAt: "2026-01-01",
			posSupplierAccreditationValidUntil: "2031-01-01",
			isPlaceholder: true,
		})
		.onConflictDoNothing()
	await db
		.insert(glPeriods)
		.values({
			companyId: context.companyId,
			fiscalYear: "2026",
			periodNo: 12,
			label: "December 2026",
			...timestamp,
		})
		.onConflictDoNothing()
	await seedUsers(db, context, password)
	await seedJournalVouchers(db, context)
	await ensureLraBankAccount(db)
	await seedPayables(db, context)
	await seedSalesAndBilling(db, context)
	await seedLraBanking(db, context.companyId)
	await seedPayroll(db, context)
	await seedPropertyEquipment(db, context.companyId)
	await seedInventoryAndSchedules(db, context)
	await db.insert(auditLogs).values({
		companyId: context.companyId,
		branchId: context.branchId,
		userId: financeUserId("administrator"),
		module: "setup",
		action: "create",
		entityName: "CAS demonstration",
		entityId: context.companyId,
		activity: "Initialized LRA CAS sample transactions and workspace roles.",
		newValues: { period: "December 2026", fixture: true },
		createdAt: fixtureTime,
	})
}
