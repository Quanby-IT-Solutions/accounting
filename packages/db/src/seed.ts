/**
 * Quanby POS + Accounting bootstrap seed.
 * Run with: pnpm db:seed or pnpm --filter @repo/db seed
 */

import { randomBytes, scrypt as scryptCallback, type ScryptOptions } from "node:crypto"
import { config } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "./client.js"
import {
	accounts,
	branches,
	chartOfAccounts,
	companies,
	customers,
	discountConfigurations,
	passwordHistory,
	posTerminals,
	productsServices,
	receiptSequences,
	securityEvents,
	taxConfigurations,
	users,
} from "./schema.js"

config()

const db = createDBClient()
const PASSWORD = "password123"
const now = new Date()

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
}

async function bootstrap() {
	await cleanup()

	const hashedPassword = await hashPasswordForBetterAuth(PASSWORD)

	const userRows = [
		{
			id: "quanby-user-super-admin",
			email: "admin@quanby.com",
			name: "Quanby Admin",
			role: "super_administrator" as const,
			position: "Platform Super Administrator",
			isAdmin: true,
		},
		{
			id: "quanby-user-owner",
			email: "owner@quanby.com",
			name: "Business Owner",
			role: "business_owner" as const,
			position: "Business Owner",
			isAdmin: true,
		},
		{
			id: "quanby-user-manager",
			email: "manager@quanby.com",
			name: "Branch Manager",
			role: "branch_manager" as const,
			position: "Branch Manager",
			isAdmin: false,
		},
		{
			id: "quanby-user-cashier",
			email: "cashier@quanby.com",
			name: "POS Cashier",
			role: "cashier" as const,
			position: "Cashier",
			isAdmin: false,
		},
		{
			id: "quanby-user-accountant",
			email: "accountant@quanby.com",
			name: "Accountant",
			role: "accountant" as const,
			position: "Accountant",
			isAdmin: false,
		},
		{
			id: "quanby-user-auditor",
			email: "auditor@quanby.com",
			name: "Auditor",
			role: "auditor" as const,
			position: "Auditor",
			isAdmin: false,
		},
		{
			id: "quanby-user-it-admin",
			email: "it@quanby.com",
			name: "IT Administrator",
			role: "it_administrator" as const,
			position: "IT Administrator",
			isAdmin: true,
		},
	]

	await db.insert(users).values(
		userRows.map(user => ({
			...user,
			fullname: user.name,
			username: user.email.split("@")[0] ?? user.id,
			userType: user.isAdmin ? ("Admin" as const) : ("User" as const),
			emailVerified: true,
			mustChangePassword: false,
			passwordExpiresAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
			createdAt: now,
			updatedAt: now,
		}))
	)

	await db.insert(accounts).values(
		userRows.map(user => ({
			id: `${user.id}-credential`,
			accountId: user.id,
			providerId: "credential",
			userId: user.id,
			password: hashedPassword,
			createdAt: now,
			updatedAt: now,
		}))
	)

	await db.insert(passwordHistory).values(
		userRows.map(user => ({
			userId: user.id,
			passwordHash: hashedPassword,
			createdAt: now,
		}))
	)

	const [company] = await db
		.insert(companies)
		.values({
			id: "quanby-company-demo",
			legalName: "Quanby Demo Trading Inc.",
			tradeName: "Quanby Demo Store",
			tin: "000-000-000-00000",
			branchCode: "00000",
			rdoCode: "043",
			birCertificateOfRegistrationNo: "BIR-2303-DEMO",
			businessAddress: "Metro Manila, Philippines",
			registeredEmail: "owner@quanby.com",
			registeredPhone: "+63 2 8000 0000",
			softwareName: "Quanby",
			softwareVersion: "1.0.0",
			status: "active",
			createdById: "quanby-user-owner",
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: companies.id })

	if (!company) throw new Error("Failed to seed company")

	const [branch] = await db
		.insert(branches)
		.values({
			companyId: company.id,
			code: "MAIN",
			name: "Main Branch",
			address: "Metro Manila, Philippines",
			rdoCode: "043",
			permitToUseNo: "PTU-DEMO-0001",
			isHeadOffice: true,
			isActive: true,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: branches.id })

	if (!branch) throw new Error("Failed to seed branch")

	const [terminal] = await db
		.insert(posTerminals)
		.values({
			branchId: branch.id,
			terminalCode: "POS-01",
			machineIdentificationNo: "MIN-DEMO-0001",
			serialNo: "SN-DEMO-0001",
			model: "Quanby Cloud POS",
			permitToUseNo: "PTU-DEMO-0001",
			accreditationNo: "ACC-DEMO-0001",
			softwareVersion: "1.0.0",
			isOnline: true,
			isTrainingModeDisabled: true,
			isActive: true,
			lastSyncedAt: now,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: posTerminals.id })

	if (!terminal) throw new Error("Failed to seed POS terminal")

	const accountRows = await db
		.insert(chartOfAccounts)
		.values([
			{
				companyId: company.id,
				accountCode: "1010",
				accountName: "Cash on Hand",
				accountType: "asset",
				normalBalance: "debit",
			},
			{
				companyId: company.id,
				accountCode: "1020",
				accountName: "Cash in Bank",
				accountType: "asset",
				normalBalance: "debit",
			},
			{
				companyId: company.id,
				accountCode: "1100",
				accountName: "Accounts Receivable",
				accountType: "asset",
				normalBalance: "debit",
			},
			{
				companyId: company.id,
				accountCode: "2100",
				accountName: "Output VAT Payable",
				accountType: "liability",
				normalBalance: "credit",
			},
			{
				companyId: company.id,
				accountCode: "4010",
				accountName: "Sales",
				accountType: "income",
				normalBalance: "credit",
			},
			{
				companyId: company.id,
				accountCode: "4020",
				accountName: "Sales Returns",
				accountType: "contra_income",
				normalBalance: "debit",
			},
			{
				companyId: company.id,
				accountCode: "4030",
				accountName: "Sales Discounts",
				accountType: "contra_income",
				normalBalance: "debit",
			},
		])
		.returning({ id: chartOfAccounts.id, accountCode: chartOfAccounts.accountCode })

	const accountId = (code: string) => {
		const account = accountRows.find(row => row.accountCode === code)
		if (!account) throw new Error(`Missing seeded account ${code}`)
		return account.id
	}

	const [vat] = await db
		.insert(taxConfigurations)
		.values({
			companyId: company.id,
			code: "VAT12",
			name: "VAT 12%",
			taxType: "vatable",
			rate: "0.1200",
			outputVatAccountId: accountId("2100"),
			isDefault: true,
			isActive: true,
			effectiveFrom: now,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: taxConfigurations.id })

	if (!vat) throw new Error("Failed to seed VAT configuration")

	await db.insert(discountConfigurations).values([
		{
			companyId: company.id,
			discountType: "senior_citizen",
			name: "Senior Citizen Discount",
			rate: "0.2000",
			requiresIdNumber: true,
			requiresSignature: true,
			isVatExempt: true,
			discountAccountId: accountId("4030"),
		},
		{
			companyId: company.id,
			discountType: "pwd",
			name: "PWD Discount",
			rate: "0.2000",
			requiresIdNumber: true,
			requiresSignature: true,
			isVatExempt: true,
			discountAccountId: accountId("4030"),
		},
		{
			companyId: company.id,
			discountType: "solo_parent",
			name: "Solo Parent Discount",
			rate: "0.1000",
			requiresIdNumber: true,
			requiresSignature: true,
			isVatExempt: false,
			discountAccountId: accountId("4030"),
		},
	])

	await db.insert(productsServices).values([
		{
			companyId: company.id,
			sku: "SKU-COFFEE-001",
			barcode: "480000000001",
			name: "Brewed Coffee",
			type: "product",
			unit: "cup",
			unitPrice: "120.00",
			cost: "45.00",
			taxConfigId: vat.id,
			salesAccountId: accountId("4010"),
			status: "active",
		},
		{
			companyId: company.id,
			sku: "SVC-CATER-001",
			name: "Catering Service",
			type: "service",
			unit: "package",
			unitPrice: "3500.00",
			cost: "0.00",
			taxConfigId: vat.id,
			salesAccountId: accountId("4010"),
			status: "active",
		},
	])

	await db.insert(customers).values([
		{
			companyId: company.id,
			customerNo: "CUS-0001",
			type: "individual",
			name: "Walk-in Customer",
			isActive: true,
		},
		{
			companyId: company.id,
			customerNo: "CUS-0002",
			type: "company",
			name: "Demo Corporate Customer",
			tin: "123-456-789-00000",
			email: "ap@example.com",
			address: "Makati City, Philippines",
			isActive: true,
		},
	])

	await db.insert(receiptSequences).values({
		terminalId: terminal.id,
		documentType: "official_receipt",
		prefix: "OR",
		startNo: 1,
		nextNo: 1,
		isActive: true,
		createdAt: now,
		updatedAt: now,
	})

	await db.insert(securityEvents).values({
		userId: "quanby-user-super-admin",
		eventType: "seed_completed",
		terminalId: "seed",
		occurredAt: now,
		details: {
			softwareName: "Quanby",
			softwareVersion: "1.0.0",
			modules: "BIR POS + Accounting",
		},
	})

	console.log("Quanby seed complete.")
	console.log(`Seeded users use password: ${PASSWORD}`)
	console.log("Quick login emails: admin@quanby.com, owner@quanby.com, manager@quanby.com, cashier@quanby.com, accountant@quanby.com, auditor@quanby.com, it@quanby.com")
}

bootstrap().catch(error => {
	console.error(error)
	process.exit(1)
})
