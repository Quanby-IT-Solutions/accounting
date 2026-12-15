/**
 * Local development seed, one file. Runs only on the database named exactly
 * `invoicing_local` and refuses every other one (including `invoicing`, the
 * shared production database). Additive and safe to run again: it never
 * truncates data, resets a password or touches a company that already has a
 * branch.
 *
 * What it does:
 *  1. Creates "North Trading Demo" (2 branches, tax setup, invoice numbering,
 *     a sample service and buyer) with an administrator and two staff logins.
 *  2. Finishes every draft company that onboarding approvals created (no
 *     branch yet) the same way, so its owner can issue and test invoices.
 *
 *   pnpm --filter @repo/db seed:local
 *   pnpm --filter @repo/db seed:local -- --password other --credentials-file C:/path/accounts.json
 */
import { randomBytes } from "node:crypto"
import { chmodSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { hashPassword } from "better-auth/crypto"
import { config } from "dotenv"
import { and, eq, or, sql } from "drizzle-orm"

import { createDBClient } from "./client.js"
import {
	demoBranchSeriesPrefix,
	INVOICING_DEMO_COMPANIES,
	INVOICING_DEMO_USERS,
} from "./invoicing-demo-config.js"
import {
	accounts,
	branchDocumentSeries,
	branches,
	chartOfAccounts,
	companies,
	companyOnboardingProgress,
	customers,
	documentSeries,
	financeChartAccounts,
	glCurrencies,
	passwordHistory,
	productsServices,
	receiptTemplates,
	setupChecklist,
	systemProviderProfile,
	taxConfigurations,
	userPageAccess,
	users,
} from "./schema.js"

const LOCAL_DATABASE = "invoicing_local"
const DEFAULT_PASSWORD = "password123"
const POSTING_ACCOUNTS = [
	["1010", "Cash on Hand", "asset", "debit"],
	["1020", "Cash in Bank", "asset", "debit"],
	["1100", "Accounts Receivable", "asset", "debit"],
	["1300", "Inventory", "asset", "debit"],
	["1310", "Input VAT", "asset", "debit"],
	["1320", "Creditable Withholding Tax Receivable", "asset", "debit"],
	["2000", "Accounts Payable", "liability", "credit"],
	["2100", "Output VAT Payable", "liability", "credit"],
	["2190", "Percentage Tax Payable", "liability", "credit"],
	["3100", "Retained Earnings", "equity", "credit"],
	["4000", "Sales Revenue", "income", "credit"],
	["4010", "Service Revenue", "income", "credit"],
	["4020", "Sales Returns", "contra_income", "debit"],
	["4030", "Sales Discounts", "contra_income", "debit"],
	["5000", "Cost of Sales", "expense", "debit"],
	["5100", "Percentage Tax Expense", "expense", "debit"],
] as const
const DOCUMENT_TYPES = [
	"sales_invoice",
	"service_invoice",
	"commercial_invoice",
	"credit_memo",
	"debit_memo",
	"void_adjustment",
	"refund_adjustment",
	"correction",
	"offline_sync_adjustment",
] as const
const TEMPLATE_TYPES = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
	"payment_receipt",
] as const
const DRAFT_BRANCHES = ["Head Office", "Branch 1"]

const north = INVOICING_DEMO_COMPANIES.find(row => row.key === "north")!
const northUsers = INVOICING_DEMO_USERS.filter(user => user.companyKey === "north")

type Tx = Parameters<Parameters<ReturnType<typeof createDBClient>["transaction"]>[0]>[0]
type Company = {
	id: string
	name: string
	tin: string
	address: string
	rdoCode: string
	branches: readonly string[]
}

/** Branches, chart, taxes, sample data, numbering, templates and setup state. */
async function provisionCompany(tx: Tx, company: Company, ownerId: string, now: Date) {
	const branchIds: number[] = []
	for (const [index, name] of company.branches.entries()) {
		const code = String(index).padStart(5, "0"),
			seriesCode = String(index).padStart(3, "0")
		const [created] = await tx
			.insert(branches)
			.values({
				companyId: company.id,
				code,
				name,
				address: `${name}, ${company.address}`,
				rdoCode: company.rdoCode,
				permitToUseNo: "LOCAL-ONLY",
				isHeadOffice: index === 0,
				notes: "Synthetic local branch",
				status: "active",
			})
			.onConflictDoNothing()
			.returning()
		const branch =
			created ??
			(
				await tx
					.select()
					.from(branches)
					.where(and(eq(branches.companyId, company.id), eq(branches.code, code)))
			)[0]!
		if (created)
			await tx.execute(
				sql`UPDATE branches SET series_code=${seriesCode}, tin_branch_suffix=${code} WHERE id=${created.id}`
			)
		branchIds.push(branch.id)
	}
	for (const [accountCode, accountName, accountType, normalBalance] of POSTING_ACCOUNTS)
		await tx
			.insert(chartOfAccounts)
			.values({
				companyId: company.id,
				accountCode,
				accountName,
				accountType,
				normalBalance,
				isSystemRequired: true,
				status: "active",
			})
			.onConflictDoNothing()
	const companyAccounts = await tx
		.select()
		.from(chartOfAccounts)
		.where(eq(chartOfAccounts.companyId, company.id))
	const accountId = (code: string) => companyAccounts.find(row => row.accountCode === code)!.id
	const taxes = [
		["VAT12", "VAT 12%", "vatable", "0.1200"],
		["VATEX", "VAT Exempt", "vat_exempt", "0"],
		["ZERO", "Zero Rated", "zero_rated", "0"],
	] as const
	for (const [index, [code, name, taxType, rate]] of taxes.entries())
		await tx
			.insert(taxConfigurations)
			.values({
				companyId: company.id,
				code,
				name,
				taxType,
				rate,
				outputVatAccountId: accountId("2100"),
				isDefault: index === 0,
				status: "active",
			})
			.onConflictDoNothing()
	const [defaultTax] = await tx
		.select()
		.from(taxConfigurations)
		.where(and(eq(taxConfigurations.companyId, company.id), eq(taxConfigurations.code, "VAT12")))
	await tx
		.insert(productsServices)
		.values({
			companyId: company.id,
			sku: "LOCAL-SERVICE",
			barcode: "LOCAL-SERVICE",
			name: "Local Test Service",
			description: "Local development service — test data only",
			type: "service",
			unit: "service",
			unitPrice: "1120.00",
			taxConfigId: defaultTax!.id,
			salesAccountId: accountId("4010"),
			vatInclusive: true,
			status: "active",
		})
		.onConflictDoNothing()
	await tx
		.insert(customers)
		.values({
			companyId: company.id,
			customerNo: "LOCAL-CUSTOMER",
			type: "company",
			name: "Sample Buyer",
			tin: "000-000-000-00000",
			email: "buyer@local.invalid",
			phone: "09000000000",
			address: "Sample Buyer Address",
			creditLimit: "100000.00",
			arStatus: "good_standing",
			status: "active",
			notes: "Synthetic local customer",
		})
		.onConflictDoNothing()
	for (const documentType of DOCUMENT_TYPES) {
		await tx
			.insert(documentSeries)
			.values({
				companyId: company.id,
				documentType,
				prefix: "",
				startNo: 1,
				nextNo: 1,
				endNo: 999999,
				atpNo: "LOCAL-NOT-A-REAL-ATP",
				atpIssuedAt: "2026-01-01",
				isVat: true,
				notes: "LOCAL DEVELOPMENT ONLY.",
			})
			.onConflictDoNothing()
		for (let index = 1; index < branchIds.length; index++)
			await tx
				.insert(branchDocumentSeries)
				.values({
					companyId: company.id,
					branchCode: String(index).padStart(3, "0"),
					documentType,
					prefix: demoBranchSeriesPrefix(documentType, index),
					startNo: 1,
					nextNo: 1,
					endNo: 999999,
				})
				.onConflictDoNothing()
	}
	for (const templateType of TEMPLATE_TYPES)
		await tx
			.insert(receiptTemplates)
			.values({
				companyId: company.id,
				templateType,
				brandName: company.name,
				brandSubtitle: "Local",
				sellerRegisteredName: company.name,
				sellerTin: `${company.tin}-00000`,
				sellerAddress: company.address,
				documentTitle: "Invoice",
				accentColor: "#000000",
				footerHtml: "<p>LOCAL TEST INVOICE — not for actual sales or tax filing.</p>",
			})
			.onConflictDoNothing()
	await tx
		.insert(companyOnboardingProgress)
		.values({ companyId: company.id, finishedAt: now, updatedById: ownerId })
		.onConflictDoNothing()
	await tx
		.insert(setupChecklist)
		.values({
			companyId: company.id,
			companyProfileCompleted: true,
			chartOfAccountsCompleted: true,
			taxConfigurationCompleted: true,
			documentSeriesCompleted: true,
			branchSetupCompleted: true,
			productsServicesCompleted: true,
			customersCompleted: true,
			usersRolesCompleted: true,
			status: "complete",
			completedAt: now,
			completedById: ownerId,
		})
		.onConflictDoNothing()
	return branchIds
}

config()
const args = process.argv.slice(2).filter(arg => arg !== "--")
const flag = (name: string) => {
	const at = args.indexOf(name)
	return at >= 0 ? args[at + 1] : undefined
}
const password = flag("--password") ?? DEFAULT_PASSWORD
const credentialsFile = resolve(
	(flag("--credentials-file") ?? join(homedir(), ".quanby-local-accounts.json")).replace(
		/^~(?=$|[\\/])/,
		homedir()
	)
)

const db = createDBClient()
try {
	const { rows } = await db.execute<{ database: string }>(sql`SELECT current_database() AS database`)
	if (rows[0]?.database !== LOCAL_DATABASE)
		throw new Error(`Local seed requires the ${LOCAL_DATABASE} database; no changes made.`)

	const hash = await hashPassword(password)
	const issued: { email: string; name: string; access: string; password: string }[] = []
	const filled: string[] = []
	const now = new Date()
	const owner = northUsers.find(user => user.admin)!

	await db.transaction(async tx => {
		await tx.execute(sql`SET LOCAL lock_timeout = '10s'`)
		await tx.execute(sql`SELECT pg_advisory_xact_lock(764320166)`)

		// Platform provider profile and currency (shared by every company).
		await tx
			.insert(systemProviderProfile)
			.values({
				id: "quanby",
				softwareName: "Quanby E-Invoicing",
				softwareVersion: "1.0.0",
				posSupplierName: "Quanby Solutions Inc. — DEMO",
				posSupplierTin: "000-000-000-00000",
				posSupplierAddress: "Demonstration environment only",
				posSupplierAccreditationNo: "DEMO-NOT-ACCREDITED",
				posSupplierAccreditationIssuedAt: "2026-01-01",
				posSupplierAccreditationValidUntil: "2026-12-31",
				isPlaceholder: true,
				complianceNotes: "Synthetic local configuration. No real BIR approval or transmission.",
			})
			.onConflictDoNothing()
		await tx
			.insert(glCurrencies)
			.values({ currencyCode: "PHP", name: "Philippine Peso", isBase: true })
			.onConflictDoNothing()
		for (const [code, title, type, normalBalance] of POSTING_ACCOUNTS)
			await tx
				.insert(financeChartAccounts)
				.values({
					accountCode: code,
					title,
					classification:
						type === "contra_income" ? "Income" : type[0]!.toUpperCase() + type.slice(1),
					normalBalance,
				})
				.onConflictDoNothing()

		// 1. North Trading Demo and its three logins.
		for (const demo of northUsers) {
			const existing = await tx
				.select()
				.from(users)
				.where(or(eq(users.id, demo.id), eq(users.email, demo.email)))
			if (existing.length) continue
			await tx.insert(users).values({
				id: demo.id,
				email: demo.email,
				name: demo.name,
				fullname: demo.name,
				emailVerified: true,
				companyId: north.id,
				role: demo.admin ? "super_administrator" : "accountant",
				isAdmin: demo.admin,
				mustChangePassword: false,
				passwordExpiresAt: null,
				isSuspended: false,
			})
			await tx.insert(accounts).values({
				id: `${demo.id}-credential`,
				accountId: demo.id,
				providerId: "credential",
				userId: demo.id,
				password: hash,
			})
			await tx.insert(passwordHistory).values({ userId: demo.id, passwordHash: hash })
			issued.push({
				email: demo.email,
				name: demo.name,
				access: demo.admin
					? "Client administrator, all branches"
					: north.branches[demo.branchIndex!]!,
				password,
			})
		}
		await tx
			.insert(companies)
			.values({
				id: north.id,
				managingFirmCompanyId: null,
				legalName: north.name,
				tradeName: north.name,
				tin: north.tin,
				branchCode: "00000",
				tinIssuanceDate: "2026-01-01",
				registeringOffice: "head_office",
				rdoCode: "075",
				birCertificateOfRegistrationNo: "LOCAL-COR-NORTH",
				ptuAccreditationNo: "LOCAL-ONLY",
				businessAddress: "Local Business Center, Legazpi City, Albay",
				zipCode: "4500",
				registeredEmail: owner.email,
				registeredPhone: "09000000000",
				businessTaxRegime: north.regime,
				vatTaxpayerClassification: "small",
				taxRelief: "no",
				softwareName: "Quanby E-Invoicing",
				softwareVersion: "1.0.0",
				invoiceNumberDigits: 12,
				status: "active",
				createdById: owner.id,
				setupCompletedAt: now,
				setupCompletedById: owner.id,
				complianceNotes: "LOCAL DEVELOPMENT ONLY. Synthetic registration details.",
			})
			.onConflictDoNothing()
		const northBranchIds = await provisionCompany(
			tx,
			{
				id: north.id,
				name: north.name,
				tin: north.tin,
				address: "Local Business Center, Legazpi City, Albay",
				rdoCode: "075",
				branches: north.branches,
			},
			owner.id,
			now
		)
		for (const demo of northUsers) {
			if (!issued.some(row => row.email === demo.email)) continue
			if (demo.branchIndex !== null)
				await tx
					.update(users)
					.set({ branchId: northBranchIds[demo.branchIndex] })
					.where(eq(users.id, demo.id))
			if (!demo.admin)
				for (const routePath of ["/dashboard", "/accounting/sales-invoice", "/accounting/credit-memo"])
					await tx
						.insert(userPageAccess)
						.values({ userId: demo.id, routePath, grantedById: owner.id })
						.onConflictDoNothing()
		}

		// 2. Finish the draft companies that onboarding approvals created.
		const drafts = await tx.select().from(companies).where(eq(companies.status, "draft"))
		for (const company of drafts) {
			const [existingBranch] = await tx
				.select({ id: branches.id })
				.from(branches)
				.where(eq(branches.companyId, company.id))
				.limit(1)
			if (existingBranch || !company.createdById) continue
			const [companyOwner] = await tx
				.select({ email: users.email })
				.from(users)
				.where(eq(users.id, company.createdById))
			await tx
				.update(companies)
				.set({
					businessTaxRegime: "vat",
					registeredEmail: company.registeredEmail || companyOwner?.email || "owner@local.invalid",
					registeredPhone: company.registeredPhone || "09000000000",
					ptuAccreditationNo: company.ptuAccreditationNo || "LOCAL-ONLY",
					birCertificateOfRegistrationNo: company.birCertificateOfRegistrationNo || "LOCAL-COR",
					invoiceNumberDigits: 12,
					status: "active",
					setupCompletedAt: now,
					setupCompletedById: company.createdById,
				})
				.where(eq(companies.id, company.id))
			await provisionCompany(
				tx,
				{
					id: company.id,
					name: company.legalName,
					tin: company.tin ?? "000-000-000",
					address: company.businessAddress || "Local Business Center",
					rdoCode: company.rdoCode || "075",
					branches: DRAFT_BRANCHES,
				},
				company.createdById,
				now
			)
			filled.push(company.legalName)
		}

		if (issued.length)
			writeFileSync(
				credentialsFile,
				`${JSON.stringify({ purpose: "quanby-local-seed", database: LOCAL_DATABASE, accounts: issued }, null, 2)}\n`,
				{ mode: 0o600 }
			)
	})
	if (issued.length) chmodSync(credentialsFile, 0o600)
	console.log(
		JSON.stringify({
			database: LOCAL_DATABASE,
			createdAccounts: issued.length,
			filledCompanies: filled,
			credentialsFile: issued.length ? credentialsFile : null,
		})
	)
} finally {
	await db.$client.end()
}
