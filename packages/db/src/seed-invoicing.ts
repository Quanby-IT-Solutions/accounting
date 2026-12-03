/** Additive invoicing demos. Never truncate data, reset passwords or rewind serials. */
import { randomBytes } from "node:crypto"
import { chmodSync, existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { hashPassword } from "better-auth/crypto"
import { config } from "dotenv"
import { and, eq, or, sql } from "drizzle-orm"

import { createDBClient, type PooledDBClient } from "./client.js"
import {
	assertInvoicingDemoTarget,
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

type Credential = {
	id: string
	email: string
	name: string
	company: string
	access: string
	password: string
}
type CredentialsFile = { purpose: "quanby-invoicing-demo"; accounts: Credential[] }

export async function seedInvoicingDemo(db: PooledDBClient, credentialsFile: string) {
	// Both the URL and the connected server are checked before any write.
	const result = await db.execute<{ database: string }>(sql`SELECT current_database() AS database`)
	assertInvoicingDemoTarget(result.rows[0]?.database ?? "")
	const delivery: CredentialsFile = existsSync(credentialsFile)
		? (() => {
				if (!lstatSync(credentialsFile).isFile())
					throw new Error("Credentials destination must be a regular private file.")
				const prior = JSON.parse(readFileSync(credentialsFile, "utf8")) as CredentialsFile
				if (prior.purpose !== "quanby-invoicing-demo" || !Array.isArray(prior.accounts))
					throw new Error("Credentials destination is already used by another file.")
				return prior
			})()
		: { purpose: "quanby-invoicing-demo", accounts: [] }
	// Verify the destination is writable before committing credentials to the DB.
	writeFileSync(credentialsFile, `${JSON.stringify(delivery, null, 2)}\n`, { mode: 0o600 })
	chmodSync(credentialsFile, 0o600)
	const prepared = await Promise.all(
		INVOICING_DEMO_USERS.map(async user => {
			const password = `Qei!${randomBytes(18).toString("base64url")}`
			return { ...user, password, hash: await hashPassword(password) }
		})
	)
	const issued: Credential[] = []
	const now = new Date()
	await db.transaction(async tx => {
		await tx.execute(sql`SET LOCAL lock_timeout = '10s'`)
		await tx.execute(sql`SELECT pg_advisory_xact_lock(764320165)`)
		for (const demo of prepared) {
			const company = INVOICING_DEMO_COMPANIES.find(row => row.key === demo.companyKey)!
			const existing = await tx
				.select()
				.from(users)
				.where(or(eq(users.id, demo.id), eq(users.email, demo.email)))
			if (existing.length) {
				if (
					existing.length !== 1 ||
					existing[0]!.id !== demo.id ||
					existing[0]!.email !== demo.email ||
					existing[0]!.companyId !== company.id
				)
					throw new Error(`Demo identity conflict: ${demo.email}. Existing account preserved.`)
				continue
			}
			// companyId has no FK; companies are inserted next with their owner FK.
			await tx.insert(users).values({
				id: demo.id,
				email: demo.email,
				name: demo.name,
				fullname: demo.name,
				emailVerified: true,
				companyId: company.id,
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
				password: demo.hash,
			})
			await tx.insert(passwordHistory).values({ userId: demo.id, passwordHash: demo.hash })
			issued.push({
				id: demo.id,
				email: demo.email,
				name: demo.name,
				company: company.name,
				access: demo.admin
					? demo.companyKey === "platform"
						? "Platform administrator"
						: "Client administrator — all branches"
					: company.branches[demo.branchIndex!]!,
				password: demo.password,
			})
		}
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
				complianceNotes:
					"Synthetic demo configuration. No real BIR approval or transmission enabled.",
			})
			.onConflictDoNothing()
		await tx
			.insert(glCurrencies)
			.values({ currencyCode: "PHP", name: "Philippine Peso", isBase: true })
			.onConflictDoNothing()
		for (const [code, title, type, normalBalance] of POSTING_ACCOUNTS) {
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
		}
		for (const company of INVOICING_DEMO_COMPANIES) {
			const owner = prepared.find(user => user.companyKey === company.key && user.admin)!
			const existing = await tx
				.select()
				.from(companies)
				.where(or(eq(companies.id, company.id), eq(companies.tin, company.tin)))
			if (
				existing.length &&
				(existing.length !== 1 ||
					existing[0]!.id !== company.id ||
					existing[0]!.tin !== company.tin)
			)
				throw new Error(`Demo company conflict: ${company.name}. Existing company preserved.`)
			await tx
				.insert(companies)
				.values({
					id: company.id,
					managingFirmCompanyId: company.key === "platform" ? null : INVOICING_DEMO_COMPANIES[0].id,
					legalName: company.name,
					tradeName: company.name,
					tin: company.tin,
					branchCode: "00000",
					tinIssuanceDate: "2026-01-01",
					registeringOffice: "head_office",
					rdoCode: "075",
					birCertificateOfRegistrationNo: `DEMO-COR-${company.key.toUpperCase()}`,
					ptuAccreditationNo: "DEMO-ONLY",
					businessAddress: "Demo Business Center, Legazpi City, Albay",
					zipCode: "4500",
					registeredEmail: owner.email,
					registeredPhone: "09000000000",
					businessTaxRegime: company.regime,
					vatTaxpayerClassification: "small",
					taxRelief: "no",
					softwareName: "Quanby E-Invoicing",
					softwareVersion: "1.0.0",
					invoiceNumberDigits: 12,
					status: "active",
					createdById: owner.id,
					setupCompletedAt: now,
					setupCompletedById: owner.id,
					complianceNotes:
						"DEMO ONLY. Synthetic registration details; configure actual client registrations before live use.",
				})
				.onConflictDoNothing()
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
						address: `${name}, Demo Business Center, Legazpi City`,
						rdoCode: "075",
						permitToUseNo: "DEMO-ONLY",
						isHeadOffice: index === 0,
						notes: "Synthetic demonstration branch",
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
			for (const demo of prepared.filter(user => user.companyKey === company.key)) {
				// Assign only accounts created in this run; never overwrite a staff reassignment.
				if (issued.some(row => row.id === demo.id) && demo.branchIndex !== null)
					await tx
						.update(users)
						.set({ branchId: branchIds[demo.branchIndex] })
						.where(eq(users.id, demo.id))
				if (!demo.admin && issued.some(row => row.id === demo.id))
					for (const routePath of [
						"/dashboard",
						"/accounting/sales-invoice",
						"/accounting/credit-memo",
					])
						await tx
							.insert(userPageAccess)
							.values({ userId: demo.id, routePath, grantedById: owner.id })
							.onConflictDoNothing()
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
			const taxes =
				company.regime === "vat"
					? ([
							["VAT12", "VAT 12%", "vatable", "0.1200"],
							["VATEX", "VAT Exempt", "vat_exempt", "0"],
							["ZERO", "Zero Rated", "zero_rated", "0"],
						] as const)
					: ([
							["NONVAT", "Non-VAT", "non_vat", "0"],
							["VATEX", "VAT Exempt", "vat_exempt", "0"],
						] as const)
			for (const [index, [code, name, taxType, rate]] of taxes.entries())
				await tx
					.insert(taxConfigurations)
					.values({
						companyId: company.id,
						code,
						name,
						taxType,
						rate,
						outputVatAccountId: company.regime === "vat" ? accountId("2100") : null,
						isDefault: index === 0,
						status: "active",
					})
					.onConflictDoNothing()
			const [defaultTax] = await tx
				.select()
				.from(taxConfigurations)
				.where(
					and(eq(taxConfigurations.companyId, company.id), eq(taxConfigurations.code, taxes[0][0]))
				)
			await tx
				.insert(productsServices)
				.values({
					companyId: company.id,
					sku: "DEMO-SERVICE",
					barcode: "DEMO-SERVICE",
					name: "Demo Service",
					description: "Demonstration service — test data only",
					type: "service",
					unit: "service",
					unitPrice: company.regime === "vat" ? "1120.00" : "1000.00",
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
					customerNo: "DEMO-CUSTOMER",
					type: "company",
					name: `${company.name} Sample Buyer`,
					tin: "000-000-000-00000",
					email: `buyer@${company.key}.demo.quanby.example`,
					phone: "09000000000",
					address: "Demo Buyer Address, Legazpi City",
					creditLimit: "100000.00",
					arStatus: "good_standing",
					status: "active",
					notes: "Synthetic demo customer",
				})
				.onConflictDoNothing()
			for (const documentType of [
				"sales_invoice",
				"service_invoice",
				"commercial_invoice",
				"credit_memo",
				"debit_memo",
				"void_adjustment",
				"refund_adjustment",
				"correction",
				"offline_sync_adjustment",
			] as const) {
				await tx
					.insert(documentSeries)
					.values({
						companyId: company.id,
						documentType,
						prefix: "",
						startNo: 1,
						nextNo: 1,
						endNo: 999999,
						atpNo: "DEMO-NOT-A-REAL-ATP",
						atpIssuedAt: "2026-01-01",
						isVat: company.regime === "vat",
						notes: "DEMO ONLY. Replace synthetic permit data before live issuance.",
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
			for (const templateType of [
				"vat_invoice",
				"non_vat_invoice",
				"vat_exempt_invoice",
				"vat_zero_rated_invoice",
				"non_vat_mixed_invoice",
				"payment_receipt",
			] as const)
				await tx
					.insert(receiptTemplates)
					.values({
						companyId: company.id,
						templateType,
						brandName: company.name,
						brandSubtitle: "Demo",
						sellerRegisteredName: company.name,
						sellerTin: `${company.tin}-00000`,
						sellerAddress: "Demo Business Center, Legazpi City, Albay",
						documentTitle: "Invoice",
						accentColor: "#000000",
						footerHtml: "<p>DEMO INVOICE — TEST DATA ONLY. Not for actual sales or tax filing.</p>",
					})
					.onConflictDoNothing()
			await tx
				.insert(companyOnboardingProgress)
				.values({ companyId: company.id, finishedAt: now, updatedById: owner.id })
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
					completedById: owner.id,
				})
				.onConflictDoNothing()
		}
		// Persist the one-time passwords before commit; rollback never loses a committed login.
		const merged = [
			...delivery.accounts.filter(row => !issued.some(newRow => newRow.id === row.id)),
			...issued,
		]
		writeFileSync(
			credentialsFile,
			`${JSON.stringify({ ...delivery, accounts: merged }, null, 2)}\n`,
			{ mode: 0o600 }
		)
	})
	return {
		createdAccounts: issued.length,
		platformAdminId: INVOICING_DEMO_USERS[0].id,
		credentialsFile,
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	config()
	const args = process.argv.slice(2)
	if (args.length !== 2 || args[0] !== "--credentials-file" || !args[1])
		throw new Error("Usage: pnpm seed:invoicing --credentials-file /private/path/accounts.json")
	const db = createDBClient()
	try {
		console.log(JSON.stringify(await seedInvoicingDemo(db, resolve(args[1]))))
	} finally {
		await db.$client.end()
	}
}
