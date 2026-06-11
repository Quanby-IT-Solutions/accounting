/**
 * Quanby POS + Accounting bootstrap seed.
 * Run with: pnpm db:seed or pnpm --filter @repo/db seed
 */

import { hashPassword } from "better-auth/crypto"
import { config } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "./client.js"
import {
	accounts,
	apInvoiceLines,
	apInvoices,
	arInvoiceLines,
	arInvoices,
	auditLogs,
	backupJobs,
	billingCollections,
	billingRecordLines,
	billingRecords,
	birReportRuns,
	branches,
	cashierShifts,
	chartOfAccounts,
	companies,
	customers,
	disasterRecoveryTests,
	discountConfigurations,
	expenditureReportLineItems,
	expenditureReportRecords,
	financeChartAccounts,
	financialStatementRuns,
	fundReleaseLineItems,
	fundReleaseRecords,
	generalLedgerPostings,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	journalBatchAuditEvents,
	journalBatchLines,
	journalBatches,
	treasuryBankAccounts,
	treasuryBankTransactions,
	journalEntries,
	journalEntryLines,
	passwordHistory,
	posTerminals,
	productsServices,
	receiptSequences,
	reconciliationAuditEvents,
	reconciliationItems,
	reconciliationSessions,
	refundTransactions,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	salesReturns,
	securityEvents,
	setupChecklist,
	suppliers,
	taxComputationRecords,
	taxConfigurations,
	taxScheduleTemplates,
	taxTypes,
	trialBalanceRuns,
	users,
	voidTransactions,
	xReadings,
	zReadings,
} from "./schema.js"

config()

const db = createDBClient()
const PASSWORD = "password123"
const now = new Date("2026-06-08T08:00:00+08:00")
const aprilStart = new Date("2026-04-01T00:00:00+08:00")
const aprilEnd = new Date("2026-04-30T23:59:59+08:00")
const mayStart = new Date("2026-05-01T00:00:00+08:00")
const mayEnd = new Date("2026-05-31T23:59:59+08:00")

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

function requireRow<T>(row: T | undefined, label: string): T {
	if (!row) throw new Error(`Failed to seed ${label}`)
	return row
}

async function bootstrap() {
	await db.execute(sql`ALTER TYPE branch_status ADD VALUE IF NOT EXISTS 'draft'`)
	await db.execute(sql`ALTER TYPE pos_terminal_status ADD VALUE IF NOT EXISTS 'draft'`)
	await db.execute(sql`ALTER TYPE pos_terminal_status ADD VALUE IF NOT EXISTS 'archived'`)
	await db.execute(sql`ALTER TYPE product_status ADD VALUE IF NOT EXISTS 'for_review'`)
	await db.execute(sql`ALTER TYPE product_status ADD VALUE IF NOT EXISTS 'archived'`)
	await cleanup()

	const hashedPassword = await hashPassword(PASSWORD)
	const superAdminId = "quanby-user-super-admin"

	await db.insert(users).values({
		id: superAdminId,
		email: "admin@quanby.com",
		name: "Quanby Admin",
		fullname: "Quanby Admin",
		username: "admin",
		role: "super_administrator",
		position: "Platform Super Administrator",
		userType: "SuperAdmin",
		isAdmin: true,
		emailVerified: true,
		mustChangePassword: false,
		passwordExpiresAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
		createdAt: now,
		updatedAt: now,
	})

	await db.insert(accounts).values({
		id: `${superAdminId}-credential`,
		accountId: superAdminId,
		providerId: "credential",
		userId: superAdminId,
		password: hashedPassword,
		createdAt: now,
		updatedAt: now,
	})

	await db.insert(passwordHistory).values({
		userId: superAdminId,
		passwordHash: hashedPassword,
		createdAt: now,
	})

	const company = requireRow(
		(
			await db
				.insert(companies)
				.values({
					id: "quanby-company-demo",
					legalName: "Quanby Demo Retail Corporation",
					tradeName: "Quanby Demo Store",
					tin: "009-761-445-000",
					branchCode: "00000",
					rdoCode: "043",
					birCertificateOfRegistrationNo: "BIR-2303-QBY-2026",
					businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
					registeredEmail: "admin@quanby.com",
					registeredPhone: "+63 2 8000 0000",
					softwareName: "Quanby POS + Accounting",
					softwareVersion: "1.0.0",
					status: "active",
					createdById: superAdminId,
					setupCompletedAt: now,
					setupCompletedById: superAdminId,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: companies.id })
		)[0],
		"company"
	)

	const branchRows = await db
		.insert(branches)
		.values([
			{
				companyId: company.id,
				code: "HO",
				name: "Head Office",
				branchType: "Head Office",
				address: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
				rdoCode: "043",
				permitToUseNo: "PTU-NCR-2026-00124",
				contactEmail: "admin@quanby.com",
				contactPhone: "+63 2 8000 0000",
				notes: "Primary compliant branch used by default setup.",
				isHeadOffice: true,
				isActive: true,
				status: "active",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				code: "CEB",
				name: "Cebu Branch",
				branchType: "Branch",
				address: "Cebu Business Park, Cebu City",
				rdoCode: "080",
				permitToUseNo: "PTU-VIS-2026-00039",
				contactEmail: "cebu@quanby.com",
				contactPhone: "+63 32 800 0000",
				notes: "Branch terminal ready for activation.",
				isHeadOffice: false,
				isActive: true,
				status: "active",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				code: "DVO",
				name: "Davao Branch",
				branchType: "Branch",
				address: "JP Laurel Avenue, Davao City",
				rdoCode: "113A",
				permitToUseNo: "PTU-MIN-2026-00021",
				contactEmail: "davao@quanby.com",
				contactPhone: "+63 82 800 0000",
				notes: "PTU package pending final compliance review.",
				isHeadOffice: false,
				isActive: true,
				status: "for_review",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				code: "TRN",
				name: "Training Branch",
				branchType: "Training",
				address: "Internal training environment",
				rdoCode: "043",
				permitToUseNo: "TRAINING-ONLY",
				contactEmail: "training@quanby.local",
				contactPhone: "+63 2 8000 0999",
				notes: "Archived after production branch setup completed.",
				isHeadOffice: false,
				isActive: false,
				status: "archived",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: branches.id, code: branches.code })

	const branchId = (code: string) =>
		requireRow(
			branchRows.find(row => row.code === code),
			`branch ${code}`
		).id

	const terminalRows = await db
		.insert(posTerminals)
		.values([
			{
				branchId: branchId("HO"),
				terminalCode: "HO-POS-01",
				machineIdentificationNo: "MIN-HO-0001",
				serialNo: "SN-HO-0001",
				model: "Quanby Cloud POS",
				permitToUseNo: "PTU-NCR-2026-00124",
				accreditationNo: "ACC-NCR-2026-00124",
				softwareVersion: "1.0.0",
				sequencePrefix: "OR-HO",
				sequenceStart: 1,
				sequenceEnd: 999999,
				sequenceNext: 6,
				isOnline: true,
				isTrainingModeDisabled: true,
				isActive: true,
				status: "active",
				notes: "Primary production POS terminal.",
				lastSyncedAt: now,
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("HO"),
				terminalCode: "HO-POS-02",
				machineIdentificationNo: "MIN-HO-0002",
				serialNo: "SN-HO-0002",
				model: "Quanby Cloud POS",
				permitToUseNo: "PTU-NCR-2026-00124",
				accreditationNo: "ACC-NCR-2026-00125",
				softwareVersion: "1.0.0",
				sequencePrefix: "OR-HO",
				sequenceStart: 1,
				sequenceEnd: 999999,
				sequenceNext: 6,
				isOnline: true,
				isTrainingModeDisabled: true,
				isActive: true,
				status: "active",
				notes: "Secondary production POS terminal.",
				lastSyncedAt: now,
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("CEB"),
				terminalCode: "CEB-POS-01",
				machineIdentificationNo: "MIN-CEB-0001",
				serialNo: "SN-CEB-0001",
				model: "Quanby Cloud POS",
				permitToUseNo: "PTU-VIS-2026-00039",
				accreditationNo: "ACC-VIS-2026-00039",
				softwareVersion: "1.0.0",
				sequencePrefix: "OR-CEB",
				sequenceStart: 1,
				sequenceEnd: 999999,
				sequenceNext: 6,
				isOnline: true,
				isTrainingModeDisabled: true,
				isActive: true,
				status: "for_review",
				notes: "Compliance review before production launch.",
				lastSyncedAt: now,
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("DVO"),
				terminalCode: "DVO-POS-01",
				machineIdentificationNo: "MIN-DVO-0001",
				serialNo: "SN-DVO-0001",
				model: "Quanby Cloud POS",
				permitToUseNo: "PTU-MIN-2026-00021",
				accreditationNo: "ACC-MIN-2026-00021",
				softwareVersion: "1.0.0",
				sequencePrefix: "OR-DVO",
				sequenceStart: 1,
				sequenceEnd: 999999,
				sequenceNext: 6,
				isOnline: false,
				isTrainingModeDisabled: true,
				isActive: true,
				status: "for_review",
				notes: "Awaiting branch compliance approval before activation.",
				lastSyncedAt: new Date("2026-06-07T22:15:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("TRN"),
				terminalCode: "TRN-POS-01",
				machineIdentificationNo: "MIN-TRN-0001",
				serialNo: "SN-TRN-0001",
				model: "Quanby Cloud POS",
				permitToUseNo: "TRAINING-ONLY",
				accreditationNo: "ACC-TRN-2026-00001",
				softwareVersion: "1.0.0",
				sequencePrefix: "OR-TRN",
				sequenceStart: 1,
				sequenceEnd: 999999,
				sequenceNext: 1,
				isOnline: false,
				isTrainingModeDisabled: false,
				isActive: false,
				status: "archived",
				notes: "Training terminal archived with branch.",
				lastSyncedAt: now,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: posTerminals.id, terminalCode: posTerminals.terminalCode })

	const terminalId = (code: string) =>
		requireRow(
			terminalRows.find(row => row.terminalCode === code),
			`terminal ${code}`
		).id

	const accountRows = await db
		.insert(chartOfAccounts)
		.values(
			(
				[
					["1010", "Cash on Hand", "asset", "debit"],
					["1020", "Cash in Bank", "asset", "debit"],
					["1100", "Accounts Receivable", "asset", "debit"],
					["1200", "Refund Clearing", "asset", "debit"],
					["1300", "Inventory", "asset", "debit"],
					["2100", "Output VAT Payable", "liability", "credit"],
					["3000", "Owner's Equity", "equity", "credit"],
					["4000", "Sales Revenue", "income", "credit"],
					["4010", "Service Revenue", "income", "credit"],
					["4020", "Sales Returns", "contra_income", "debit"],
					["4030", "Sales Discounts", "contra_income", "debit"],
					["5000", "Cost of Sales", "expense", "debit"],
				] as const
			).map(([accountCode, accountName, accountType, normalBalance]) => ({
				companyId: company.id,
				accountCode,
				accountName,
				accountType,
				normalBalance,
				isPostingAccount: true,
				isActive: true,
				createdAt: now,
				updatedAt: now,
			}))
		)
		.returning({ id: chartOfAccounts.id, accountCode: chartOfAccounts.accountCode })

	const accountId = (code: string) =>
		requireRow(
			accountRows.find(row => row.accountCode === code),
			`account ${code}`
		).id

	const taxRows = await db
		.insert(taxConfigurations)
		.values([
			{
				companyId: company.id,
				code: "VAT12",
				name: "VAT 12%",
				taxType: "vatable",
				rate: "0.1200",
				outputVatAccountId: accountId("2100"),
				isDefault: true,
				isActive: true,
				effectiveFrom: aprilStart,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				code: "VATEX",
				name: "VAT Exempt",
				taxType: "vat_exempt",
				rate: "0.0000",
				outputVatAccountId: accountId("2100"),
				isDefault: false,
				isActive: true,
				effectiveFrom: aprilStart,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				code: "ZERO",
				name: "Zero Rated",
				taxType: "zero_rated",
				rate: "0.0000",
				outputVatAccountId: accountId("2100"),
				isDefault: false,
				isActive: true,
				effectiveFrom: aprilStart,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				code: "NONVAT",
				name: "Non-VAT",
				taxType: "non_vat",
				rate: "0.0000",
				outputVatAccountId: accountId("2100"),
				isDefault: false,
				isActive: true,
				effectiveFrom: aprilStart,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: taxConfigurations.id, code: taxConfigurations.code })

	const taxId = (code: string) =>
		requireRow(
			taxRows.find(row => row.code === code),
			`tax ${code}`
		).id

	const discountRows = await db
		.insert(discountConfigurations)
		.values([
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
			{
				companyId: company.id,
				discountType: "national_athlete_coach",
				name: "National Athletes and Coaches Discount",
				rate: "0.2000",
				requiresIdNumber: true,
				requiresSignature: true,
				isVatExempt: true,
				discountAccountId: accountId("4030"),
			},
			{
				companyId: company.id,
				discountType: "promo",
				name: "Approved Promo Discount",
				rate: "0.0500",
				requiresIdNumber: false,
				requiresSignature: false,
				isVatExempt: false,
				discountAccountId: accountId("4030"),
			},
		])
		.returning({ id: discountConfigurations.id, discountType: discountConfigurations.discountType })

	const discountId = (type: string) =>
		requireRow(
			discountRows.find(row => row.discountType === type),
			`discount ${type}`
		).id

	const productRows = await db
		.insert(productsServices)
		.values([
			{
				companyId: company.id,
				sku: "SKU-DEMO",
				barcode: "480000000001",
				name: "VATable Retail Item",
				description: "Sample VATable product or service",
				type: "product",
				unit: "each",
				unitPrice: "1250.00",
				cost: "650.00",
				taxConfigId: taxId("VAT12"),
				salesAccountId: accountId("4000"),
				inventoryAccountId: accountId("1300"),
				cogsAccountId: accountId("5000"),
				status: "active",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				sku: "SKU-EXEMPT",
				barcode: "480000000002",
				name: "VAT-exempt Medicine",
				description: "VAT-exempt demonstration item",
				type: "product",
				unit: "box",
				unitPrice: "850.00",
				cost: "420.00",
				taxConfigId: taxId("VATEX"),
				salesAccountId: accountId("4000"),
				inventoryAccountId: accountId("1300"),
				cogsAccountId: accountId("5000"),
				status: "active",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				sku: "SVC-ZERO",
				barcode: "SVC-ZERO",
				name: "Zero-rated Export Service",
				description: "Zero-rated service revenue sample",
				type: "service",
				unit: "package",
				unitPrice: "5000.00",
				cost: "0.00",
				taxConfigId: taxId("ZERO"),
				salesAccountId: accountId("4010"),
				inventoryAccountId: accountId("1300"),
				cogsAccountId: accountId("5000"),
				status: "active",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				sku: "SVC-SETUP",
				barcode: "SVC-SETUP",
				name: "Implementation Setup Fee",
				description: "Professional setup and onboarding service",
				type: "service",
				unit: "engagement",
				unitPrice: "25000.00",
				cost: "0.00",
				taxConfigId: taxId("VAT12"),
				salesAccountId: accountId("4010"),
				inventoryAccountId: accountId("1300"),
				cogsAccountId: accountId("5000"),
				status: "for_review",
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				sku: "SKU-TRAIN",
				barcode: "480000000003",
				name: "Training Item",
				description: "Inactive sample item for form/status testing",
				type: "product",
				unit: "each",
				unitPrice: "100.00",
				cost: "20.00",
				taxConfigId: taxId("NONVAT"),
				salesAccountId: accountId("4000"),
				inventoryAccountId: accountId("1300"),
				cogsAccountId: accountId("5000"),
				status: "archived",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: productsServices.id, sku: productsServices.sku })

	const productId = (sku: string) =>
		requireRow(
			productRows.find(row => row.sku === sku),
			`product ${sku}`
		).id

	const customerRows = await db
		.insert(customers)
		.values([
			{
				companyId: company.id,
				customerNo: "WALK-IN",
				type: "walk_in",
				name: "Walk-in Customer",
				tin: "000-000-000-000",
				email: "walkin@quanby.local",
				phone: "+63 2 8000 0000",
				address: "Point-of-sale walk-in account",
				creditLimit: "0.00",
				arStatus: "cash_only",
				isProtected: true,
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				customerNo: "CUST-IND-001",
				type: "individual",
				name: "Juan Dela Cruz",
				tin: "123-456-789-000",
				email: "juan@example.com",
				phone: "+63 917 000 0001",
				address: "Quezon City, Metro Manila",
				creditLimit: "10000.00",
				arStatus: "good_standing",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				customerNo: "CUST-CORP-001",
				type: "company",
				name: "ABC Trading Corporation",
				tin: "234-567-890-000",
				email: "ap@abctrading.test",
				phone: "+63 2 8888 0000",
				address: "Makati City, Metro Manila",
				creditLimit: "150000.00",
				arStatus: "good_standing",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				customerNo: "CUST-GOVT-001",
				type: "government",
				name: "Department of Finance",
				tin: "000-000-001-000",
				email: "procurement@dof.gov.ph",
				phone: "+63 2 8523 9999",
				address: "BSP Complex, Roxas Blvd., Manila",
				creditLimit: "1000000.00",
				arStatus: "good_standing",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				customerNo: "CUST-IND-002",
				type: "individual",
				name: "Maria Santos",
				tin: "345-678-901-000",
				email: "maria@example.com",
				phone: "+63 917 000 0004",
				address: "Pasig City, Metro Manila",
				creditLimit: "5000.00",
				arStatus: "watchlist",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				customerNo: "CUST-CORP-002",
				type: "company",
				name: "XYZ Enterprises Inc.",
				tin: "321-654-987-000",
				email: "ar@xyzenterprises.com",
				phone: "+63 2 8987 6543",
				address: "321 EDSA, Mandaluyong City",
				creditLimit: "0.00",
				arStatus: "blocked",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				customerNo: "CUST-OLD-001",
				type: "company",
				name: "Closed Company Ltd.",
				tin: "111-222-333-000",
				email: "info@closedcompany.com",
				phone: "+63 2 8000 0001",
				address: "1 Defunct St., Manila",
				creditLimit: "0.00",
				arStatus: "cash_only",
				isActive: false,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: customers.id, customerNo: customers.customerNo })

	const customerId = (customerNo: string) =>
		requireRow(
			customerRows.find(row => row.customerNo === customerNo),
			`customer ${customerNo}`
		).id

	await db.insert(receiptSequences).values(
		terminalRows.flatMap(terminal => [
			{
				terminalId: terminal.id,
				documentType: "sales_invoice",
				prefix: `SI-${terminal.terminalCode.split("-")[0]}`,
				startNo: 1,
				nextNo: 6,
				endNo: 999999,
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				terminalId: terminal.id,
				documentType: "official_receipt",
				prefix: `OR-${terminal.terminalCode.split("-")[0]}`,
				startNo: 1,
				nextNo: 6,
				endNo: 999999,
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
		])
	)

	await db.execute(sql`
		UPDATE "users"
		SET "company_id" = ${company.id},
			"branch_id" = ${branchId("HO")},
			"updated_at" = ${now}
		WHERE "id" = ${superAdminId}
	`)

	await db.insert(setupChecklist).values({
		companyId: company.id,
		companyProfileCompleted: true,
		chartOfAccountsCompleted: true,
		taxConfigurationCompleted: true,
		branchSetupCompleted: true,
		posTerminalsCompleted: true,
		productsServicesCompleted: true,
		customersCompleted: true,
		usersRolesCompleted: true,
		status: "complete",
		completedAt: now,
		completedById: superAdminId,
		createdAt: now,
		updatedAt: now,
	})

	const invoiceRows = await db
		.insert(salesInvoices)
		.values([
			{
				companyId: company.id,
				branchId: branchId("HO"),
				terminalId: terminalId("HO-POS-01"),
				customerId: customerId("WALK-IN"),
				cashierId: superAdminId,
				receiptNo: "OR-HO-2026-000001",
				invoiceNo: "SI-HO-2026-000001",
				transactionNo: "TXN-HO-2026-000001",
				transactionDate: new Date("2026-05-15T09:10:00+08:00"),
				status: "paid",
				grossAmount: "1250.00",
				discountAmount: "0.00",
				vatableAmount: "1116.07",
				vatExemptAmount: "0.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "133.93",
				netAmount: "1250.00",
				amountPaid: "1250.00",
				balanceDue: "0.00",
				postedAt: new Date("2026-05-15T09:12:00+08:00"),
				printedAt: new Date("2026-05-15T09:13:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				branchId: branchId("HO"),
				terminalId: terminalId("HO-POS-02"),
				customerId: customerId("CUST-CORP-001"),
				cashierId: superAdminId,
				receiptNo: "OR-HO-2026-000002",
				invoiceNo: "SI-HO-2026-000002",
				transactionNo: "TXN-HO-2026-000002",
				transactionDate: new Date("2026-05-16T14:20:00+08:00"),
				status: "posted",
				grossAmount: "25000.00",
				discountAmount: "0.00",
				vatableAmount: "22321.43",
				vatExemptAmount: "0.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "2678.57",
				netAmount: "25000.00",
				amountPaid: "0.00",
				balanceDue: "25000.00",
				postedAt: new Date("2026-05-16T14:21:00+08:00"),
				printedAt: new Date("2026-05-16T14:22:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				branchId: branchId("CEB"),
				terminalId: terminalId("CEB-POS-01"),
				customerId: customerId("CUST-IND-001"),
				cashierId: superAdminId,
				receiptNo: "OR-CEB-2026-000001",
				invoiceNo: "SI-CEB-2026-000001",
				transactionNo: "TXN-CEB-2026-000001",
				transactionDate: new Date("2026-05-17T11:30:00+08:00"),
				status: "paid",
				grossAmount: "5000.00",
				discountAmount: "500.00",
				vatableAmount: "4017.86",
				vatExemptAmount: "0.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "482.14",
				netAmount: "4500.00",
				amountPaid: "4500.00",
				balanceDue: "0.00",
				postedAt: new Date("2026-05-17T11:31:00+08:00"),
				printedAt: new Date("2026-05-17T11:32:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				branchId: branchId("HO"),
				terminalId: terminalId("HO-POS-01"),
				customerId: customerId("CUST-IND-002"),
				cashierId: superAdminId,
				receiptNo: "OR-HO-2026-000003",
				invoiceNo: "SI-HO-2026-000003",
				transactionNo: "TXN-HO-2026-000003",
				transactionDate: new Date("2026-05-18T15:45:00+08:00"),
				status: "refunded",
				grossAmount: "850.00",
				discountAmount: "151.79",
				vatableAmount: "0.00",
				vatExemptAmount: "698.21",
				zeroRatedAmount: "0.00",
				outputVatAmount: "0.00",
				netAmount: "698.21",
				amountPaid: "698.21",
				balanceDue: "0.00",
				postedAt: new Date("2026-05-18T15:46:00+08:00"),
				printedAt: new Date("2026-05-18T15:47:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				branchId: branchId("DVO"),
				terminalId: terminalId("DVO-POS-01"),
				customerId: customerId("WALK-IN"),
				cashierId: superAdminId,
				receiptNo: "OR-DVO-2026-000001",
				invoiceNo: "SI-DVO-2026-000001",
				transactionNo: "TXN-DVO-2026-000001",
				transactionDate: new Date("2026-05-19T10:05:00+08:00"),
				status: "voided",
				grossAmount: "3200.00",
				discountAmount: "0.00",
				vatableAmount: "2857.14",
				vatExemptAmount: "0.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "342.86",
				netAmount: "3200.00",
				amountPaid: "3200.00",
				balanceDue: "0.00",
				postedAt: new Date("2026-05-19T10:06:00+08:00"),
				printedAt: new Date("2026-05-19T10:07:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: salesInvoices.id, transactionNo: salesInvoices.transactionNo })

	const invoiceId = (transactionNo: string) =>
		requireRow(
			invoiceRows.find(row => row.transactionNo === transactionNo),
			`invoice ${transactionNo}`
		).id

	await db.insert(salesInvoiceLines).values([
		{
			salesInvoiceId: invoiceId("TXN-HO-2026-000001"),
			lineNo: 1,
			productServiceId: productId("SKU-DEMO"),
			description: "VATable Retail Item",
			quantity: "1.0000",
			unitPrice: "1250.00",
			grossAmount: "1250.00",
			discountAmount: "0.00",
			taxConfigId: taxId("VAT12"),
			outputVatAmount: "133.93",
			netAmount: "1250.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-HO-2026-000002"),
			lineNo: 1,
			productServiceId: productId("SVC-SETUP"),
			description: "Implementation Setup Fee",
			quantity: "1.0000",
			unitPrice: "25000.00",
			grossAmount: "25000.00",
			discountAmount: "0.00",
			taxConfigId: taxId("VAT12"),
			outputVatAmount: "2678.57",
			netAmount: "25000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-CEB-2026-000001"),
			lineNo: 1,
			productServiceId: productId("SVC-ZERO"),
			description: "Zero-rated Export Service",
			quantity: "1.0000",
			unitPrice: "5000.00",
			grossAmount: "5000.00",
			discountAmount: "500.00",
			taxConfigId: taxId("ZERO"),
			outputVatAmount: "0.00",
			netAmount: "4500.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-HO-2026-000003"),
			lineNo: 1,
			productServiceId: productId("SKU-EXEMPT"),
			description: "VAT-exempt Medicine",
			quantity: "1.0000",
			unitPrice: "850.00",
			grossAmount: "850.00",
			discountAmount: "151.79",
			taxConfigId: taxId("VATEX"),
			outputVatAmount: "0.00",
			netAmount: "698.21",
			createdAt: now,
			updatedAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-DVO-2026-000001"),
			lineNo: 1,
			productServiceId: productId("SKU-DEMO"),
			description: "VATable Retail Item - voided",
			quantity: "2.0000",
			unitPrice: "1600.00",
			grossAmount: "3200.00",
			discountAmount: "0.00",
			taxConfigId: taxId("VAT12"),
			outputVatAmount: "342.86",
			netAmount: "3200.00",
			createdAt: now,
			updatedAt: now,
		},
	])

	await db.insert(salesDiscounts).values([
		{
			salesInvoiceId: invoiceId("TXN-CEB-2026-000001"),
			discountConfigId: discountId("solo_parent"),
			discountType: "solo_parent",
			beneficiaryName: "Juan Dela Cruz",
			beneficiaryIdNo: "SP-2026-00017",
			rate: "0.1000",
			amount: "500.00",
			vatImpactAmount: "0.00",
			approvedById: superAdminId,
			createdAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-HO-2026-000003"),
			discountConfigId: discountId("senior_citizen"),
			discountType: "senior_citizen",
			beneficiaryName: "Maria Santos",
			beneficiaryIdNo: "SC-2026-00888",
			rate: "0.2000",
			amount: "151.79",
			vatImpactAmount: "91.07",
			approvedById: superAdminId,
			createdAt: now,
		},
	])

	await db.insert(salesPayments).values([
		{
			salesInvoiceId: invoiceId("TXN-HO-2026-000001"),
			paymentMethod: "cash",
			amount: "1250.00",
			referenceNo: "CASH-HO-000001",
			receivedById: superAdminId,
			receivedAt: new Date("2026-05-15T09:12:00+08:00"),
			createdAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-CEB-2026-000001"),
			paymentMethod: "ewallet",
			amount: "2500.00",
			referenceNo: "GCASH-000771",
			ewalletProvider: "GCash",
			receivedById: superAdminId,
			receivedAt: new Date("2026-05-17T11:32:00+08:00"),
			createdAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-CEB-2026-000001"),
			paymentMethod: "cash",
			amount: "2000.00",
			referenceNo: "CASH-CEB-000001",
			receivedById: superAdminId,
			receivedAt: new Date("2026-05-17T11:32:00+08:00"),
			createdAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-HO-2026-000003"),
			paymentMethod: "card",
			amount: "698.21",
			referenceNo: "CARD-APP-7781",
			cardType: "Visa",
			bankName: "Demo Bank",
			receivedById: superAdminId,
			receivedAt: new Date("2026-05-18T15:47:00+08:00"),
			createdAt: now,
		},
		{
			salesInvoiceId: invoiceId("TXN-DVO-2026-000001"),
			paymentMethod: "cash",
			amount: "3200.00",
			referenceNo: "CASH-DVO-000001",
			receivedById: superAdminId,
			receivedAt: new Date("2026-05-19T10:07:00+08:00"),
			createdAt: now,
		},
	])

	await db.insert(voidTransactions).values({
		salesInvoiceId: invoiceId("TXN-DVO-2026-000001"),
		voidNo: "VOID-DVO-2026-000001",
		reason: "Wrong tender selected during offline sale; transaction reversed and preserved.",
		requestedById: superAdminId,
		approvedById: superAdminId,
		voidedAt: new Date("2026-05-19T10:15:00+08:00"),
		createdAt: now,
	})

	const [linkedRefund] = await db
		.insert(refundTransactions)
		.values({
			salesInvoiceId: invoiceId("TXN-HO-2026-000003"),
			refundNo: "RF-HO-2026-000001",
			refundMethod: "card",
			reason: "Customer returned VAT-exempt item after receipt printing.",
			refundAmount: "698.21",
			outputVatAmount: "0.00",
			processedById: superAdminId,
			approvedById: superAdminId,
			refundedAt: new Date("2026-05-18T16:20:00+08:00"),
			createdAt: now,
		})
		.returning({ id: refundTransactions.id })

	// Sales return examples: partial, full, restocked, damaged, linked-refund, and linked-credit.
	await db.insert(salesReturns).values([
		{
			// Full return with restock, linked to a posted refund transaction.
			salesInvoiceId: invoiceId("TXN-HO-2026-000003"),
			returnNo: "RET-HO-2026-000001",
			reason: "Returned sealed item; refund linked to original OR/SI.",
			quantitySold: "1.0000",
			quantityReturned: "1.0000",
			itemCondition: "good",
			restock: true,
			returnAmount: "698.21",
			outputVatAmount: "0.00",
			linkedRefundId: linkedRefund?.id ?? null,
			reversalJournalEntryId: null,
			notes: "Refund completed and inventory restored.",
			processedById: superAdminId,
			approvedById: superAdminId,
			returnedAt: new Date("2026-05-18T16:18:00+08:00"),
			createdAt: now,
		},
		{
			// Partial return awaiting approval (pending).
			salesInvoiceId: invoiceId("TXN-HO-2026-000001"),
			returnNo: "RET-HO-2026-000002",
			reason: "Customer returned 1 of 3 units; remaining units kept.",
			quantitySold: "3.0000",
			quantityReturned: "1.0000",
			itemCondition: "good",
			restock: true,
			returnAmount: "1250.00",
			outputVatAmount: "133.93",
			creditMemoRef: null,
			notes: "Awaiting branch manager approval.",
			processedById: superAdminId,
			approvedById: null,
			returnedAt: new Date(0),
			createdAt: now,
		},
		{
			// Damaged item, not restockable, settled via AR credit memo.
			salesInvoiceId: invoiceId("TXN-HO-2026-000001"),
			returnNo: "RET-HO-2026-000003",
			reason: "Item arrived damaged; scrapped instead of restocked.",
			quantitySold: "2.0000",
			quantityReturned: "1.0000",
			itemCondition: "damaged",
			restock: false,
			returnAmount: "850.00",
			outputVatAmount: "91.07",
			creditMemoRef: "AR-CM-HO-2026-000001",
			reversalJournalEntryId: null,
			notes: "Credit memo applied to customer account.",
			processedById: superAdminId,
			approvedById: superAdminId,
			returnedAt: new Date("2026-05-20T09:30:00+08:00"),
			createdAt: now,
		},
		{
			// Defective return that was rejected during review.
			salesInvoiceId: invoiceId("TXN-HO-2026-000001"),
			returnNo: "RET-HO-2026-000004",
			reason: "[REJECTED] Outside return window; exception not approved.",
			quantitySold: "1.0000",
			quantityReturned: "1.0000",
			itemCondition: "defective",
			restock: false,
			returnAmount: "500.00",
			outputVatAmount: "53.57",
			notes: null,
			processedById: superAdminId,
			approvedById: null,
			returnedAt: new Date(0),
			createdAt: now,
		},
	])

	const shiftRows = await db
		.insert(cashierShifts)
		.values([
			{
				branchId: branchId("HO"),
				terminalId: terminalId("HO-POS-01"),
				cashierId: superAdminId,
				shiftNo: "SHIFT-HO-001-AM",
				status: "approved",
				openedAt: new Date("2026-05-15T08:00:00+08:00"),
				closedAt: new Date("2026-05-15T15:00:00+08:00"),
				openingCash: "5000.00",
				closingCash: "6250.00",
				varianceAmount: "0.00",
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("HO"),
				terminalId: terminalId("HO-POS-02"),
				cashierId: superAdminId,
				shiftNo: "SHIFT-HO-002-PM",
				status: "closed",
				openedAt: new Date("2026-05-16T12:00:00+08:00"),
				closedAt: new Date("2026-05-16T20:00:00+08:00"),
				openingCash: "4000.00",
				closingCash: "3975.00",
				varianceAmount: "-25.00",
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("CEB"),
				terminalId: terminalId("CEB-POS-01"),
				cashierId: superAdminId,
				shiftNo: "SHIFT-CEB-001-AM",
				status: "approved",
				openedAt: new Date("2026-05-17T08:00:00+08:00"),
				closedAt: new Date("2026-05-17T16:00:00+08:00"),
				openingCash: "3000.00",
				closingCash: "5000.00",
				varianceAmount: "0.00",
				createdAt: now,
				updatedAt: now,
			},
			{
				branchId: branchId("DVO"),
				terminalId: terminalId("DVO-POS-01"),
				cashierId: superAdminId,
				shiftNo: "SHIFT-DVO-001-OFFLINE",
				status: "closed",
				openedAt: new Date("2026-05-19T08:00:00+08:00"),
				closedAt: new Date("2026-05-19T18:00:00+08:00"),
				openingCash: "3000.00",
				closingCash: "3000.00",
				varianceAmount: "0.00",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: cashierShifts.id, shiftNo: cashierShifts.shiftNo })

	const shiftId = (shiftNo: string) =>
		requireRow(
			shiftRows.find(row => row.shiftNo === shiftNo),
			`shift ${shiftNo}`
		).id

	// X Reading examples: reviewed, variance, generated, and empty.
	await db.insert(xReadings).values([
		{
			// Reviewed reading, balanced cash.
			shiftId: shiftId("SHIFT-HO-001-AM"),
			terminalId: terminalId("HO-POS-01"),
			branchId: branchId("HO"),
			reportNo: "X-HO-2026-000001",
			businessDate: new Date("2026-05-15T00:00:00+08:00"),
			periodStart: new Date("2026-05-15T08:00:00+08:00"),
			periodEnd: new Date("2026-05-15T15:00:00+08:00"),
			generatedById: superAdminId,
			generatedAt: new Date("2026-05-15T15:00:00+08:00"),
			fromReceiptNo: "OR-HO-2026-000001",
			toReceiptNo: "OR-HO-2026-000001",
			transactionCount: 1,
			grossSales: "1250.00",
			discounts: "0.00",
			voids: "0.00",
			refunds: "0.00",
			returns: "0.00",
			outputVat: "133.93",
			vatableSales: "1116.07",
			vatExemptSales: "0.00",
			zeroRatedSales: "0.00",
			netSales: "1250.00",
			tenderBreakdown: { cash: 1250 },
			openingCash: "5000.00",
			expectedCash: "6250.00",
			declaredCash: "6250.00",
			cashVariance: "0.00",
			status: "reviewed",
			reviewedById: superAdminId,
			reviewedAt: new Date("2026-05-15T15:30:00+08:00"),
			annotations: "Counted and balanced by shift supervisor.",
			cashierAccountability: "6250.00",
		},
		{
			// Variance reading: declared cash short of expected with a recorded reason.
			shiftId: shiftId("SHIFT-HO-002-PM"),
			terminalId: terminalId("HO-POS-02"),
			branchId: branchId("HO"),
			reportNo: "X-HO-2026-000002",
			businessDate: new Date("2026-05-16T00:00:00+08:00"),
			periodStart: new Date("2026-05-16T12:00:00+08:00"),
			periodEnd: new Date("2026-05-16T20:00:00+08:00"),
			generatedById: superAdminId,
			generatedAt: new Date("2026-05-16T20:00:00+08:00"),
			fromReceiptNo: "OR-HO-2026-000002",
			toReceiptNo: "OR-HO-2026-000002",
			transactionCount: 1,
			grossSales: "25000.00",
			discounts: "0.00",
			voids: "0.00",
			refunds: "0.00",
			returns: "0.00",
			outputVat: "2678.57",
			vatableSales: "22321.43",
			vatExemptSales: "0.00",
			zeroRatedSales: "0.00",
			netSales: "25000.00",
			tenderBreakdown: { card: 7200 },
			openingCash: "4000.00",
			expectedCash: "4000.00",
			declaredCash: "3975.00",
			cashVariance: "-25.00",
			varianceNotes: "Cash short PHP 25.00 — confirmed miscount on small bills.",
			status: "generated",
			cashierAccountability: "3975.00",
		},
		{
			// Generated reading with mixed tender.
			shiftId: shiftId("SHIFT-CEB-001-AM"),
			terminalId: terminalId("CEB-POS-01"),
			branchId: branchId("CEB"),
			reportNo: "X-CEB-2026-000001",
			businessDate: new Date("2026-05-17T00:00:00+08:00"),
			periodStart: new Date("2026-05-17T08:00:00+08:00"),
			periodEnd: new Date("2026-05-17T16:00:00+08:00"),
			generatedById: superAdminId,
			generatedAt: new Date("2026-05-17T16:00:00+08:00"),
			fromReceiptNo: "OR-CEB-2026-000001",
			toReceiptNo: "OR-CEB-2026-000001",
			transactionCount: 1,
			grossSales: "5000.00",
			discounts: "500.00",
			voids: "0.00",
			refunds: "0.00",
			returns: "0.00",
			outputVat: "482.14",
			vatableSales: "4017.86",
			vatExemptSales: "0.00",
			zeroRatedSales: "0.00",
			netSales: "4500.00",
			tenderBreakdown: { cash: 2000, ewallet: 2500 },
			openingCash: "3000.00",
			expectedCash: "5000.00",
			declaredCash: "5000.00",
			cashVariance: "0.00",
			status: "generated",
			cashierAccountability: "5000.00",
		},
		{
			// Empty reading: shift opened but no source transactions yet.
			shiftId: shiftId("SHIFT-DVO-001-OFFLINE"),
			terminalId: terminalId("DVO-POS-01"),
			branchId: branchId("DVO"),
			reportNo: "X-DVO-2026-000001",
			businessDate: new Date("2026-05-19T00:00:00+08:00"),
			periodStart: new Date("2026-05-19T08:00:00+08:00"),
			periodEnd: new Date("2026-05-19T09:00:00+08:00"),
			generatedById: superAdminId,
			generatedAt: new Date("2026-05-19T09:00:00+08:00"),
			fromReceiptNo: null,
			toReceiptNo: null,
			transactionCount: 0,
			grossSales: "0.00",
			discounts: "0.00",
			voids: "0.00",
			refunds: "0.00",
			returns: "0.00",
			outputVat: "0.00",
			vatableSales: "0.00",
			vatExemptSales: "0.00",
			zeroRatedSales: "0.00",
			netSales: "0.00",
			tenderBreakdown: {},
			openingCash: "3000.00",
			expectedCash: "3000.00",
			declaredCash: "3000.00",
			cashVariance: "0.00",
			status: "generated",
			cashierAccountability: "3000.00",
		},
	])

	await db.insert(zReadings).values([
		{
			branchId: branchId("HO"),
			terminalId: terminalId("HO-POS-01"),
			reportNo: "Z-HO-2026-000001",
			businessDate: new Date("2026-05-15T00:00:00+08:00"),
			generatedById: superAdminId,
			fromReceiptNo: "OR-HO-2026-000001",
			toReceiptNo: "OR-HO-2026-000001",
			resetCounter: 1,
			transactionCount: 1,
			grossSales: "1250.00",
			discounts: "0.00",
			voids: "0.00",
			refunds: "0.00",
			outputVat: "133.93",
			netSales: "1250.00",
			status: "generated",
		},
		{
			branchId: branchId("HO"),
			terminalId: terminalId("HO-POS-02"),
			reportNo: "Z-HO-2026-000002",
			businessDate: new Date("2026-05-16T00:00:00+08:00"),
			generatedById: superAdminId,
			fromReceiptNo: "OR-HO-2026-000002",
			toReceiptNo: "OR-HO-2026-000002",
			resetCounter: 2,
			transactionCount: 1,
			grossSales: "25000.00",
			discounts: "0.00",
			voids: "0.00",
			refunds: "0.00",
			outputVat: "2678.57",
			netSales: "25000.00",
			status: "submitted",
		},
		{
			branchId: branchId("CEB"),
			terminalId: terminalId("CEB-POS-01"),
			reportNo: "Z-CEB-2026-000001",
			businessDate: new Date("2026-05-17T00:00:00+08:00"),
			generatedById: superAdminId,
			fromReceiptNo: "OR-CEB-2026-000001",
			toReceiptNo: "OR-CEB-2026-000001",
			resetCounter: 1,
			transactionCount: 1,
			grossSales: "5000.00",
			discounts: "500.00",
			voids: "0.00",
			refunds: "0.00",
			outputVat: "482.14",
			netSales: "4500.00",
			status: "generated",
		},
		{
			branchId: branchId("DVO"),
			terminalId: terminalId("DVO-POS-01"),
			reportNo: "Z-DVO-2026-000001",
			businessDate: new Date("2026-05-19T00:00:00+08:00"),
			generatedById: superAdminId,
			fromReceiptNo: "OR-DVO-2026-000001",
			toReceiptNo: "OR-DVO-2026-000001",
			resetCounter: 1,
			transactionCount: 1,
			grossSales: "3200.00",
			discounts: "0.00",
			voids: "3200.00",
			refunds: "0.00",
			outputVat: "342.86",
			netSales: "0.00",
			status: "generated",
		},
	])

	await db.insert(birReportRuns).values(
		[
			"X Reading",
			"Z Reading",
			"Daily Sales Report",
			"VAT Report",
			"Discount Report",
			"Void Report",
			"Refund Report",
			"Sales Summary",
		].map((reportType, index) => ({
			companyId: company.id,
			branchId: index % 2 === 0 ? branchId("HO") : branchId("CEB"),
			reportType,
			periodStart: mayStart,
			periodEnd: mayEnd,
			status: index < 4 ? ("generated" as const) : ("draft" as const),
			filters: {
				currency: "PHP",
				softwareName: "Quanby POS + Accounting",
				includeVoidsRefunds: true,
			},
			outputPath: `/exports/bir/2026-05/${reportType.toLowerCase().replaceAll(" ", "-")}.pdf`,
			generatedById: superAdminId,
			generatedAt: now,
		}))
	)

	const journalRows = await db
		.insert(journalEntries)
		.values([
			{
				companyId: company.id,
				entryNo: "JE-2026-000001",
				entryDate: new Date("2026-05-15T09:12:00+08:00"),
				sourceModule: "POS",
				sourceDocumentType: "Sales Invoice",
				sourceDocumentId: "TXN-HO-2026-000001",
				description: "Cash VAT sale posting",
				status: "posted",
				postedById: superAdminId,
				postedAt: new Date("2026-05-15T09:12:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				entryNo: "JE-2026-000002",
				entryDate: new Date("2026-05-16T14:21:00+08:00"),
				sourceModule: "POS",
				sourceDocumentType: "Sales Invoice",
				sourceDocumentId: "TXN-HO-2026-000002",
				description: "Credit sale posting",
				status: "posted",
				postedById: superAdminId,
				postedAt: new Date("2026-05-16T14:21:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				entryNo: "JE-2026-000003",
				entryDate: new Date("2026-05-17T11:32:00+08:00"),
				sourceModule: "POS",
				sourceDocumentType: "Sales Invoice",
				sourceDocumentId: "TXN-CEB-2026-000001",
				description: "Discounted mixed-tender sale posting",
				status: "posted",
				postedById: superAdminId,
				postedAt: new Date("2026-05-17T11:32:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				entryNo: "JE-2026-000004",
				entryDate: new Date("2026-05-18T16:20:00+08:00"),
				sourceModule: "Refunds",
				sourceDocumentType: "Refund",
				sourceDocumentId: "RF-HO-2026-000001",
				description: "Refund posting",
				status: "posted",
				postedById: superAdminId,
				postedAt: new Date("2026-05-18T16:20:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				companyId: company.id,
				entryNo: "JE-2026-000005",
				entryDate: new Date("2026-05-19T10:15:00+08:00"),
				sourceModule: "Voids",
				sourceDocumentType: "Void",
				sourceDocumentId: "VOID-DVO-2026-000001",
				description: "Void reversal posting",
				status: "posted",
				postedById: superAdminId,
				postedAt: new Date("2026-05-19T10:15:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: journalEntries.id, entryNo: journalEntries.entryNo })

	const journalId = (entryNo: string) =>
		requireRow(
			journalRows.find(row => row.entryNo === entryNo),
			`journal ${entryNo}`
		).id

	const journalLineRows = await db
		.insert(journalEntryLines)
		.values([
			{
				journalEntryId: journalId("JE-2026-000001"),
				lineNo: 1,
				accountId: accountId("1010"),
				debit: "1250.00",
				credit: "0.00",
				memo: "Cash received",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000001"),
				lineNo: 2,
				accountId: accountId("4000"),
				debit: "0.00",
				credit: "1116.07",
				memo: "Sales net of VAT",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000001"),
				lineNo: 3,
				accountId: accountId("2100"),
				debit: "0.00",
				credit: "133.93",
				memo: "Output VAT",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000002"),
				lineNo: 1,
				accountId: accountId("1100"),
				debit: "25000.00",
				credit: "0.00",
				memo: "Credit sale receivable",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000002"),
				lineNo: 2,
				accountId: accountId("4010"),
				debit: "0.00",
				credit: "22321.43",
				memo: "Service revenue",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000002"),
				lineNo: 3,
				accountId: accountId("2100"),
				debit: "0.00",
				credit: "2678.57",
				memo: "Output VAT",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000003"),
				lineNo: 1,
				accountId: accountId("1010"),
				debit: "2000.00",
				credit: "0.00",
				memo: "Cash portion",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000003"),
				lineNo: 2,
				accountId: accountId("1020"),
				debit: "2500.00",
				credit: "0.00",
				memo: "E-wallet clearing",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000003"),
				lineNo: 3,
				accountId: accountId("4030"),
				debit: "500.00",
				credit: "0.00",
				memo: "Solo Parent discount",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000003"),
				lineNo: 4,
				accountId: accountId("4010"),
				debit: "0.00",
				credit: "5000.00",
				memo: "Zero-rated service revenue",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000004"),
				lineNo: 1,
				accountId: accountId("4020"),
				debit: "698.21",
				credit: "0.00",
				memo: "Sales return",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000004"),
				lineNo: 2,
				accountId: accountId("1020"),
				debit: "0.00",
				credit: "698.21",
				memo: "Card refund",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000005"),
				lineNo: 1,
				accountId: accountId("4000"),
				debit: "2857.14",
				credit: "0.00",
				memo: "Reverse sales",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000005"),
				lineNo: 2,
				accountId: accountId("2100"),
				debit: "342.86",
				credit: "0.00",
				memo: "Reverse Output VAT",
				createdAt: now,
			},
			{
				journalEntryId: journalId("JE-2026-000005"),
				lineNo: 3,
				accountId: accountId("1010"),
				debit: "0.00",
				credit: "3200.00",
				memo: "Reverse cash",
				createdAt: now,
			},
		])
		.returning({
			id: journalEntryLines.id,
			accountId: journalEntryLines.accountId,
			debit: journalEntryLines.debit,
			credit: journalEntryLines.credit,
		})

	await db.insert(generalLedgerPostings).values(
		journalLineRows.map((line, index) => ({
			companyId: company.id,
			journalEntryLineId: line.id,
			accountId: line.accountId,
			postingDate: new Date("2026-05-31T23:00:00+08:00"),
			debit: line.debit,
			credit: line.credit,
			runningBalance: index % 2 === 0 ? line.debit : line.credit,
			createdAt: now,
		}))
	)

	await db.insert(trialBalanceRuns).values([
		{
			companyId: company.id,
			periodStart: aprilStart,
			periodEnd: aprilEnd,
			totalDebit: "125000.00",
			totalCredit: "125000.00",
			isBalanced: true,
			generatedById: superAdminId,
			generatedAt: new Date("2026-05-01T09:00:00+08:00"),
		},
		{
			companyId: company.id,
			periodStart: mayStart,
			periodEnd: mayEnd,
			totalDebit: "39144.21",
			totalCredit: "39144.21",
			isBalanced: true,
			generatedById: superAdminId,
			generatedAt: now,
		},
	])

	await db.insert(financialStatementRuns).values([
		{
			companyId: company.id,
			statementType: "Income Statement",
			periodStart: mayStart,
			periodEnd: mayEnd,
			status: "generated",
			outputPath: "/exports/fs/2026-05/income-statement.pdf",
			generatedById: superAdminId,
			generatedAt: now,
		},
		{
			companyId: company.id,
			statementType: "Balance Sheet",
			periodStart: mayStart,
			periodEnd: mayEnd,
			status: "generated",
			outputPath: "/exports/fs/2026-05/balance-sheet.pdf",
			generatedById: superAdminId,
			generatedAt: now,
		},
		{
			companyId: company.id,
			statementType: "Cash Flow Statement",
			periodStart: mayStart,
			periodEnd: mayEnd,
			status: "draft",
			outputPath: "/exports/fs/2026-05/cash-flow-statement.pdf",
			generatedById: superAdminId,
			generatedAt: now,
		},
		{
			companyId: company.id,
			statementType: "Statement of Changes in Equity",
			periodStart: mayStart,
			periodEnd: mayEnd,
			status: "draft",
			outputPath: "/exports/fs/2026-05/changes-in-equity.pdf",
			generatedById: superAdminId,
			generatedAt: now,
		},
	])

	await db.insert(auditLogs).values([
		{
			companyId: company.id,
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "create",
			module: "branch-setup",
			entityName: "Branch",
			entityId: "HO",
			activity: "Created Head Office branch and designated as head office",
			newValues: {
				code: "HO",
				name: "Head Office",
				branchType: "Head Office",
				isHeadOffice: true,
				rdoCode: "043",
				permitToUseNo: "PTU-NCR-2026-00124",
				status: "active",
			},
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "create",
			module: "branch-setup",
			entityName: "Branch",
			entityId: "CEB",
			activity: "Created Cebu Branch and linked to RDO 080",
			newValues: {
				code: "CEB",
				name: "Cebu Branch",
				branchType: "Branch",
				isHeadOffice: false,
				rdoCode: "080",
				permitToUseNo: "PTU-VIS-2026-00039",
				status: "active",
			},
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "update",
			module: "branch-setup",
			entityName: "Branch",
			entityId: "DVO",
			activity: "Davao Branch compliance status set to For Review pending PTU confirmation",
			oldValues: { status: "draft" },
			newValues: { status: "for_review", permitToUseNo: "PTU-MIN-2026-00021" },
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "update",
			module: "branch-setup",
			entityName: "Branch",
			entityId: "TRN",
			activity: "Training branch archived after production setup completed",
			oldValues: { status: "active", isActive: true },
			newValues: { status: "archived", isActive: false },
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			branchId: branchId("HO"),
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "login",
			module: "Authentication",
			entityName: "User Session",
			entityId: superAdminId,
			activity: "Super Administrator logged in",
			newValues: { email: "admin@quanby.com" },
			ipAddress: "127.0.0.1",
			userAgent: "Quanby seed",
			terminalId: terminalId("HO-POS-01"),
			createdAt: now,
		},
		{
			companyId: company.id,
			branchId: branchId("HO"),
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "post",
			module: "Accounting Engine",
			entityName: "Journal Entry",
			entityId: "JE-2026-000001",
			activity: "Cash sale journal entry posted",
			newValues: { debit: "Cash", credit: ["Sales", "Output VAT"] },
			ipAddress: "127.0.0.1",
			terminalId: terminalId("HO-POS-01"),
			createdAt: now,
		},
		{
			companyId: company.id,
			branchId: branchId("DVO"),
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "void",
			module: "Void Transactions",
			entityName: "Void Transaction",
			entityId: "VOID-DVO-2026-000001",
			activity: "Approved void and preserved original transaction trail",
			oldValues: { status: "paid" },
			newValues: { status: "voided" },
			ipAddress: "127.0.0.1",
			terminalId: terminalId("DVO-POS-01"),
			createdAt: now,
		},
		{
			companyId: company.id,
			branchId: branchId("HO"),
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "create",
			module: "pos-terminals",
			entityName: "POS Terminal",
			entityId: "HO-POS-01",
			activity: "Registered HO-POS-01 with MIN, serial, accreditation, and receipt sequence",
			newValues: {
				terminalCode: "HO-POS-01",
				machineIdentificationNo: "MIN-HO-0001",
				serialNo: "SN-HO-0001",
				accreditationNo: "ACC-NCR-2026-00124",
				sequencePrefix: "OR-HO",
				sequenceStart: 1,
				sequenceEnd: 999999,
				status: "active",
			},
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			branchId: branchId("HO"),
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "create",
			module: "pos-terminals",
			entityName: "POS Terminal",
			entityId: "HO-POS-02",
			activity: "Registered HO-POS-02 as secondary Head Office terminal",
			newValues: {
				terminalCode: "HO-POS-02",
				machineIdentificationNo: "MIN-HO-0002",
				serialNo: "SN-HO-0002",
				accreditationNo: "ACC-NCR-2026-00125",
				sequencePrefix: "OR-HO",
				status: "active",
			},
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			branchId: branchId("DVO"),
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "update",
			module: "pos-terminals",
			entityName: "POS Terminal",
			entityId: "DVO-POS-01",
			activity: "DVO-POS-01 online status changed to Offline pending branch compliance review",
			oldValues: { isOnline: true },
			newValues: { isOnline: false, status: "for_review" },
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "update",
			module: "Tax Configuration",
			entityName: "Tax Code",
			entityId: "VAT12",
			activity: "Reviewed VAT 12% mapping to Output VAT Payable",
			newValues: { account: "2100 - Output VAT Payable" },
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
		{
			companyId: company.id,
			userId: superAdminId,
			userName: "Quanby Admin",
			action: "backup",
			module: "Backup and Disaster Recovery",
			entityName: "Backup Job",
			entityId: "BKP-2026-0001",
			activity: "Nightly backup completed",
			newValues: { status: "completed", rpo: "15 minutes", rto: "60 minutes" },
			ipAddress: "127.0.0.1",
			createdAt: now,
		},
	])

	await db.insert(backupJobs).values([
		{
			companyId: company.id,
			backupType: "Nightly incremental",
			status: "completed",
			storagePath: "s3://quanby-demo-backups/2026/05/31/incremental.bak",
			checksum: "sha256-demo-nightly",
			startedAt: new Date("2026-05-31T23:00:00+08:00"),
			completedAt: new Date("2026-05-31T23:04:00+08:00"),
			requestedById: superAdminId,
			createdAt: now,
		},
		{
			companyId: company.id,
			backupType: "Weekly full",
			status: "completed",
			storagePath: "s3://quanby-demo-backups/2026/week-22/full.bak",
			checksum: "sha256-demo-weekly",
			startedAt: new Date("2026-06-01T01:00:00+08:00"),
			completedAt: new Date("2026-06-01T01:35:00+08:00"),
			requestedById: superAdminId,
			createdAt: now,
		},
		{
			companyId: company.id,
			backupType: "Manual restore point",
			status: "queued",
			storagePath: "s3://quanby-demo-backups/manual/pre-release.bak",
			requestedById: superAdminId,
			createdAt: now,
		},
	])

	await db.insert(disasterRecoveryTests).values([
		{
			companyId: company.id,
			testNo: "DR-2026-0001",
			scenario: "Restore production backup to isolated staging database",
			recoveryPointObjectiveMinutes: 15,
			recoveryTimeObjectiveMinutes: 60,
			actualRecoveryMinutes: 42,
			status: "generated",
			findings: "Restore completed inside RTO with verified sales, ledger, and BIR report rows.",
			testedById: superAdminId,
			testedAt: new Date("2026-06-02T10:00:00+08:00"),
			createdAt: now,
			updatedAt: now,
		},
		{
			companyId: company.id,
			testNo: "DR-2026-0002",
			scenario: "Offline terminal sync replay after branch internet outage",
			recoveryPointObjectiveMinutes: 30,
			recoveryTimeObjectiveMinutes: 90,
			actualRecoveryMinutes: 55,
			status: "generated",
			findings: "Offline sale and void audit trail replayed without receipt sequence conflict.",
			testedById: superAdminId,
			testedAt: new Date("2026-06-03T14:00:00+08:00"),
			createdAt: now,
			updatedAt: now,
		},
		{
			companyId: company.id,
			testNo: "DR-2026-0003",
			scenario: "Quarterly DR drill pending BIR report export validation",
			recoveryPointObjectiveMinutes: 15,
			recoveryTimeObjectiveMinutes: 60,
			status: "draft",
			findings: "Scheduled for next compliance cycle.",
			testedById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
	])

	const billingRecordRows = await db
		.insert(billingRecords)
		.values([
			{
				billNo: "BILL-2026-0001",
				payeeName: "Juan Dela Cruz",
				fundCode: "GF",
				totalAmount: "15000.00",
				amountCollected: "0.00",
				dueDate: new Date("2026-07-31T00:00:00+08:00"),
				paymentReferenceNo: "PRN-GF-2026-0001",
				status: "Draft",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
			{
				billNo: "BILL-2026-0002",
				payeeName: "ABC Trading Corp.",
				fundCode: "GF",
				totalAmount: "25000.00",
				amountCollected: "0.00",
				dueDate: new Date("2026-07-20T00:00:00+08:00"),
				paymentReferenceNo: "PRN-GF-2026-0002",
				status: "Sent",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
			{
				billNo: "BILL-2026-0003",
				payeeName: "City Procurement Office",
				fundCode: "TRUST",
				totalAmount: "40000.00",
				amountCollected: "15000.00",
				dueDate: new Date("2026-07-25T00:00:00+08:00"),
				paymentReferenceNo: "PRN-TRUST-2026-0001",
				status: "Partially Paid",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
			{
				billNo: "BILL-2026-0004",
				payeeName: "Maria Santos",
				fundCode: "SEF",
				totalAmount: "30000.00",
				amountCollected: "10000.00",
				dueDate: new Date("2026-05-10T00:00:00+08:00"),
				paymentReferenceNo: "PRN-SEF-2026-0001",
				status: "Overdue",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
			{
				billNo: "BILL-2026-0005",
				payeeName: "Quanby Demo Store",
				fundCode: "GF",
				totalAmount: "18000.00",
				amountCollected: "18000.00",
				dueDate: new Date("2026-06-01T00:00:00+08:00"),
				paymentReferenceNo: "PRN-GF-2026-0003",
				status: "Paid",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
			{
				billNo: "BILL-2026-0006",
				payeeName: "ABC Trading Corp.",
				fundCode: "GF",
				totalAmount: "12500.00",
				amountCollected: "0.00",
				dueDate: new Date("2026-07-10T00:00:00+08:00"),
				paymentReferenceNo: "PRN-GF-2026-0004",
				status: "Sent",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: billingRecords.id, billNo: billingRecords.billNo })

	const billingRecordId = (billNo: string) =>
		requireRow(
			billingRecordRows.find(row => row.billNo === billNo),
			`billing record ${billNo}`
		).id

	await db.insert(billingRecordLines).values([
		{
			billingRecordId: billingRecordId("BILL-2026-0001"),
			lineNo: 1,
			description: "Annual association membership dues",
			amount: "15000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0002"),
			lineNo: 1,
			description: "Implementation and onboarding services",
			amount: "25000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0003"),
			lineNo: 1,
			description: "Trust fund project billing - first tranche",
			amount: "40000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0004"),
			lineNo: 1,
			description: "Special education fund assessment",
			amount: "30000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0005"),
			lineNo: 1,
			description: "Monthly service charge",
			amount: "18000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0006"),
			lineNo: 1,
			description: "Adjusted billing - base service fee",
			amount: "7500.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0006"),
			lineNo: 2,
			description: "Adjusted billing - additional charges",
			amount: "5000.00",
			createdAt: now,
			updatedAt: now,
		},
	])

	await db.insert(billingCollections).values([
		{
			billingRecordId: billingRecordId("BILL-2026-0003"),
			collectionDate: new Date("2026-06-05T00:00:00+08:00"),
			amountCollected: "15000.00",
			paymentMethod: "Cash",
			receiptNo: "BC-OR-2026-0001",
			recordedById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0004"),
			collectionDate: new Date("2026-05-05T00:00:00+08:00"),
			amountCollected: "10000.00",
			paymentMethod: "Check",
			receiptNo: "BC-OR-2026-0002",
			recordedById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0005"),
			collectionDate: new Date("2026-05-28T00:00:00+08:00"),
			amountCollected: "8000.00",
			paymentMethod: "Bank Transfer",
			receiptNo: "BC-OR-2026-0003",
			recordedById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
		{
			billingRecordId: billingRecordId("BILL-2026-0005"),
			collectionDate: new Date("2026-06-02T00:00:00+08:00"),
			amountCollected: "10000.00",
			paymentMethod: "Cash",
			receiptNo: "BC-OR-2026-0004",
			recordedById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
	])

	// ── Treasury (module 24): currencies, GL accounts, bank accounts, transactions,
	//    fund releases, and expenditure reports (for cash position + release utilization)
	await db.insert(glCurrencies).values([
		{
			currencyCode: "PHP",
			name: "Philippine Peso",
			exchangeRateToPhp: "1.000000",
			isBase: true,
			isActive: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			currencyCode: "USD",
			name: "US Dollar",
			exchangeRateToPhp: "56.500000",
			isBase: false,
			isActive: true,
			createdAt: now,
			updatedAt: now,
		},
	])

	const financeAccountRows = await db
		.insert(financeChartAccounts)
		.values(
			(
				[
					["1010", "Cash in Bank - Local Currency", "Asset"],
					["1011", "Cash in Bank - Payroll", "Asset"],
					["1012", "Cash in Bank - Trust Fund", "Asset"],
					["1210", "Accounts Receivable", "Asset"],
					["1310", "Input VAT", "Asset"],
					["2110", "Accounts Payable", "Liability"],
					["2210", "Output VAT Payable", "Liability"],
					["2220", "Withholding Tax Payable", "Liability"],
					["4010", "Interest Income", "Income"],
					["4020", "Service Revenue", "Income"],
					["4030", "Sales Revenue", "Income"],
					["5010", "Bank Charges", "Expense"],
					["5020", "Office Supplies Expense", "Expense"],
					["5030", "Professional Fees", "Expense"],
					["5040", "Rent Expense", "Expense"],
				] as const
			).map(([accountCode, title, classification]) => ({
				accountCode,
				title,
				classification,
				isActive: true,
				createdAt: now,
				updatedAt: now,
			}))
		)
		.returning({ id: financeChartAccounts.id, accountCode: financeChartAccounts.accountCode })

	const financeAccountId = (code: string) =>
		requireRow(
			financeAccountRows.find(row => row.accountCode === code),
			`finance account ${code}`
		).id

	const bankAccountRows = await db
		.insert(treasuryBankAccounts)
		.values([
			{
				accountCode: "BNK-001",
				accountName: "Main Operating Account",
				bankName: "Land Bank of the Philippines",
				accountNo: "1234-5678-90",
				currencyCode: "PHP",
				cashGlAccountId: financeAccountId("1010"),
				openingBalance: "2150000.00",
				currentBalance: "2500000.00",
				lastStatementDate: new Date("2026-05-31T00:00:00+08:00"),
				status: "Active",
				notes: "Primary operating account for daily disbursements and collections.",
				createdAt: now,
				updatedAt: now,
			},
			{
				accountCode: "BNK-002",
				accountName: "Payroll Account",
				bankName: "Development Bank of the Philippines",
				accountNo: "9876-5432-10",
				currencyCode: "PHP",
				cashGlAccountId: financeAccountId("1011"),
				openingBalance: "300000.00",
				currentBalance: "800000.00",
				lastStatementDate: new Date("2026-05-31T00:00:00+08:00"),
				status: "Active",
				notes: "Dedicated payroll funding account.",
				createdAt: now,
				updatedAt: now,
			},
			{
				accountCode: "BNK-003",
				accountName: "Trust Fund Account",
				bankName: "Land Bank of the Philippines",
				accountNo: "1122-3344-55",
				currencyCode: "PHP",
				cashGlAccountId: financeAccountId("1012"),
				openingBalance: "1080000.00",
				currentBalance: "1200000.00",
				lastStatementDate: new Date("2026-05-20T00:00:00+08:00"),
				status: "Active",
				notes: "Trust fund receipts held in custody.",
				createdAt: now,
				updatedAt: now,
			},
			{
				accountCode: "BNK-004",
				accountName: "Old Savings Account",
				bankName: "Bank of the Philippine Islands",
				accountNo: "5566-7788-99",
				currencyCode: "PHP",
				openingBalance: "0.00",
				currentBalance: "0.00",
				status: "Inactive",
				notes: "Closed legacy savings account retained for history.",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: treasuryBankAccounts.id, accountName: treasuryBankAccounts.accountName })

	const bankAccountId = (name: string) =>
		requireRow(
			bankAccountRows.find(row => row.accountName === name),
			`bank account ${name}`
		).id

	await db.insert(treasuryBankTransactions).values([
		{
			bankAccountId: bankAccountId("Main Operating Account"),
			transactionDate: new Date("2026-05-04T00:00:00+08:00"),
			transactionType: "AR Collection",
			description: "AR collection deposit - Q2 billings",
			debitAmount: "0.00",
			creditAmount: "350000.00",
			referenceNo: "DEP-2026-0001",
			glAccountId: financeAccountId("1010"),
			sourceDocumentType: "AR Collection",
			sourceDocumentNo: "AR-2026-0042",
			status: "Posted",
			isReconciled: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			bankAccountId: bankAccountId("Main Operating Account"),
			transactionDate: new Date("2026-05-10T00:00:00+08:00"),
			transactionType: "AP Payment",
			description: "AP payment to supplier - office supplies",
			debitAmount: "85000.00",
			creditAmount: "0.00",
			referenceNo: "WTH-2026-0001",
			glAccountId: financeAccountId("1010"),
			sourceDocumentType: "AP Voucher",
			sourceDocumentNo: "APV-2026-0118",
			status: "Posted",
			isReconciled: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			bankAccountId: bankAccountId("Main Operating Account"),
			transactionDate: new Date("2026-05-15T00:00:00+08:00"),
			transactionType: "Transfer",
			description: "Fund transfer to Payroll Account",
			debitAmount: "500000.00",
			creditAmount: "0.00",
			referenceNo: "TRF-2026-0001",
			glAccountId: financeAccountId("1010"),
			transferGroupRef: "TRF-2026-0001",
			status: "Posted",
			isReconciled: false,
			createdAt: now,
			updatedAt: now,
		},
		{
			bankAccountId: bankAccountId("Payroll Account"),
			transactionDate: new Date("2026-05-15T00:00:00+08:00"),
			transactionType: "Transfer",
			description: "Fund transfer from Main Operating Account",
			debitAmount: "0.00",
			creditAmount: "500000.00",
			referenceNo: "TRF-2026-0001",
			glAccountId: financeAccountId("1011"),
			transferGroupRef: "TRF-2026-0001",
			status: "Posted",
			isReconciled: false,
			createdAt: now,
			updatedAt: now,
		},
		{
			bankAccountId: bankAccountId("Main Operating Account"),
			transactionDate: new Date("2026-05-31T00:00:00+08:00"),
			transactionType: "Interest",
			description: "Monthly interest income",
			debitAmount: "0.00",
			creditAmount: "3200.00",
			referenceNo: "INT-2026-0005",
			glAccountId: financeAccountId("4010"),
			status: "Posted",
			isReconciled: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			bankAccountId: bankAccountId("Main Operating Account"),
			transactionDate: new Date("2026-05-31T00:00:00+08:00"),
			transactionType: "Bank Charge",
			description: "Monthly bank service charge",
			debitAmount: "1500.00",
			creditAmount: "0.00",
			referenceNo: "CHG-2026-0005",
			glAccountId: financeAccountId("5010"),
			status: "Posted",
			isReconciled: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			bankAccountId: bankAccountId("Trust Fund Account"),
			transactionDate: new Date("2026-05-18T00:00:00+08:00"),
			transactionType: "POS Deposit",
			description: "POS deposit consolidation",
			debitAmount: "0.00",
			creditAmount: "120000.00",
			referenceNo: "DEP-2026-0002",
			sourceDocumentType: "POS Deposit",
			sourceDocumentNo: "POS-2026-0500",
			status: "Posted",
			isReconciled: false,
			createdAt: now,
			updatedAt: now,
		},
	])

	const fundReleaseRows = await db
		.insert(fundReleaseRecords)
		.values([
			{
				referenceNo: "FR-2026-0001",
				title: "Q1 Infrastructure Fund Release",
				departmentName: "Engineering Office",
				fiscalYear: "2026",
				preparedBy: "Quanby Admin",
				preparedByDesignation: "Treasury Officer",
				approvedBy: "Quanby Admin",
				status: "Released",
				totalAmount: "1000000.00",
				createdById: superAdminId,
				updatedById: superAdminId,
				releasedAt: new Date("2026-04-15T00:00:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				referenceNo: "FR-2026-0002",
				title: "Health Programs Allotment",
				departmentName: "Health Office",
				fiscalYear: "2026",
				preparedBy: "Quanby Admin",
				preparedByDesignation: "Treasury Officer",
				status: "Approved",
				totalAmount: "500000.00",
				createdById: superAdminId,
				updatedById: superAdminId,
				approvedAt: new Date("2026-05-20T00:00:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: fundReleaseRecords.id, referenceNo: fundReleaseRecords.referenceNo })

	const fundReleaseId = (ref: string) =>
		requireRow(
			fundReleaseRows.find(row => row.referenceNo === ref),
			`fund release ${ref}`
		).id

	await db.insert(fundReleaseLineItems).values([
		{
			recordId: fundReleaseId("FR-2026-0001"),
			lineNo: 1,
			accountCode: "1010",
			particulars: "Road rehabilitation - General Fund allocation",
			amount: "1000000.00",
			quarter: "Q1",
			fundSource: "General Fund",
			createdAt: now,
			updatedAt: now,
		},
		{
			recordId: fundReleaseId("FR-2026-0002"),
			lineNo: 1,
			accountCode: "1012",
			particulars: "Health programs - Trust Fund allocation",
			amount: "500000.00",
			quarter: "Q2",
			fundSource: "Trust Fund",
			createdAt: now,
			updatedAt: now,
		},
	])

	const expenditureRows = await db
		.insert(expenditureReportRecords)
		.values([
			{
				referenceNo: "EXP-2026-0001",
				title: "Q1 Infrastructure Expenditure Report",
				departmentName: "Engineering Office",
				fiscalYear: "2026",
				preparedBy: "Quanby Admin",
				preparedByDesignation: "Treasury Officer",
				linkedFundReleaseRef: "FR-2026-0001",
				status: "Released",
				totalAmount: "600000.00",
				createdById: superAdminId,
				updatedById: superAdminId,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: expenditureReportRecords.id, referenceNo: expenditureReportRecords.referenceNo })

	const expenditureId = (ref: string) =>
		requireRow(
			expenditureRows.find(row => row.referenceNo === ref),
			`expenditure ${ref}`
		).id

	await db.insert(expenditureReportLineItems).values([
		{
			recordId: expenditureId("EXP-2026-0001"),
			lineNo: 1,
			accountCode: "1010",
			particulars: "Road rehabilitation - works completed",
			amount: "600000.00",
			quarter: "Q1",
			fundSource: "General Fund",
			createdAt: now,
			updatedAt: now,
		},
	])

	const reconciliationSessionRows = await db
		.insert(reconciliationSessions)
		.values([
			{
				bankAccountId: bankAccountId("Main Operating Account"),
				period: "2026-05",
				openingBalance: "2150000.00",
				statementBalance: "2566700.00",
				bookBalance: "2566700.00",
				matchedAmount: "0.00",
				unreconciledAmount: "0.00",
				variance: "0.00",
				tolerance: "0.05",
				status: "Open",
				notes: "May 2026 reconciliation - awaiting statement import.",
				createdAt: now,
				updatedAt: now,
			},
			{
				bankAccountId: bankAccountId("Main Operating Account"),
				period: "2026-04",
				openingBalance: "2050000.00",
				statementBalance: "2150000.00",
				bookBalance: "2148000.00",
				matchedAmount: "1380000.00",
				unreconciledAmount: "100000.00",
				variance: "2000.00",
				tolerance: "0.05",
				status: "InReview",
				notes: "April 2026 reconciliation - matching in progress.",
				createdAt: now,
				updatedAt: now,
			},
			{
				bankAccountId: bankAccountId("Main Operating Account"),
				period: "2026-03",
				openingBalance: "1900000.00",
				statementBalance: "2050000.00",
				bookBalance: "2050000.00",
				matchedAmount: "1450000.00",
				unreconciledAmount: "0.00",
				variance: "0.00",
				tolerance: "0.05",
				status: "Closed",
				closedAt: new Date("2026-04-05T10:00:00+08:00"),
				closedById: superAdminId,
				notes: "March 2026 reconciliation closed and locked.",
				createdAt: now,
				updatedAt: now,
			},
			{
				bankAccountId: bankAccountId("Payroll Account"),
				period: "2026-04",
				openingBalance: "300000.00",
				statementBalance: "780000.00",
				bookBalance: "800000.00",
				matchedAmount: "500000.00",
				unreconciledAmount: "20000.00",
				variance: "-20000.00",
				tolerance: "0.05",
				status: "InReview",
				notes: "Payroll - balance out of tolerance; investigating.",
				createdAt: now,
				updatedAt: now,
			},
			{
				bankAccountId: bankAccountId("Trust Fund Account"),
				period: "2026-05",
				openingBalance: "1080000.00",
				statementBalance: "1200000.00",
				bookBalance: "1198500.00",
				matchedAmount: "60000.00",
				unreconciledAmount: "60000.00",
				variance: "1500.00",
				tolerance: "0.05",
				status: "InReview",
				notes: "Trust fund - heavy exceptions from cross-period POS deposits.",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({
			id: reconciliationSessions.id,
			period: reconciliationSessions.period,
			bankAccountId: reconciliationSessions.bankAccountId,
		})

	const reconciliationSessionId = (period: string, bankAccount: string) =>
		requireRow(
			reconciliationSessionRows.find(
				row =>
					row.period === period && row.bankAccountId === bankAccountId(bankAccount)
			),
			`reconciliation session ${bankAccount} ${period}`
		).id

	const inReviewMainId = reconciliationSessionId("2026-04", "Main Operating Account")
	const closedMainId = reconciliationSessionId("2026-03", "Main Operating Account")
	const variancePayrollId = reconciliationSessionId("2026-04", "Payroll Account")
	const exceptionHeavyTrustId = reconciliationSessionId("2026-05", "Trust Fund Account")
	const openMainId = reconciliationSessionId("2026-05", "Main Operating Account")

	await db.insert(reconciliationItems).values([
		// Open session — just book items
		{
			sessionId: openMainId,
			side: "Book",
			sourceModule: "Treasury",
			sourceRef: "TRX-1",
			transactionDate: new Date("2026-05-04T00:00:00+08:00"),
			amount: "350000.00",
			reference: "DEP-2026-0001",
			description: "AR collection deposit",
			matchStatus: "Unmatched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		// In-review session — matched, excepted, and a still-unmatched-but-excepted row
		{
			sessionId: inReviewMainId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "april-statement.csv",
			transactionDate: new Date("2026-04-08T00:00:00+08:00"),
			amount: "200000.00",
			reference: "DEP-2026-0301",
			description: "Customer deposit batch",
			matchStatus: "Matched",
			exceptionType: "None",
			matchedItemId: null,
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: inReviewMainId,
			side: "Book",
			sourceModule: "AR",
			sourceRef: "AR-2026-0301",
			transactionDate: new Date("2026-04-08T00:00:00+08:00"),
			amount: "200000.00",
			reference: "DEP-2026-0301",
			description: "AR collection deposit",
			matchStatus: "Matched",
			exceptionType: "None",
			matchedItemId: null,
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: inReviewMainId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "april-statement.csv",
			transactionDate: new Date("2026-04-30T00:00:00+08:00"),
			amount: "-2000.00",
			reference: "CHG-2026-0044",
			description: "Monthly bank charge",
			matchStatus: "Excepted",
			exceptionType: "Bank Charge",
			resolutionNotes: "Recurring monthly maintenance fee.",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: inReviewMainId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "april-statement.csv",
			transactionDate: new Date("2026-04-28T00:00:00+08:00"),
			amount: "100000.00",
			reference: "UNK-1",
			description: "Unidentified credit",
			matchStatus: "Unmatched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		// Closed session — locked pair
		{
			sessionId: closedMainId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "march-statement.csv",
			transactionDate: new Date("2026-03-15T00:00:00+08:00"),
			amount: "1450000.00",
			reference: "BATCH-Q1",
			description: "Q1 settlement",
			matchStatus: "Locked",
			exceptionType: "None",
			lockedAt: new Date("2026-04-05T10:00:00+08:00"),
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: closedMainId,
			side: "Book",
			sourceModule: "AR",
			sourceRef: "AR-Q1-2026",
			transactionDate: new Date("2026-03-15T00:00:00+08:00"),
			amount: "1450000.00",
			reference: "BATCH-Q1",
			description: "Q1 settlement (AR)",
			matchStatus: "Locked",
			exceptionType: "None",
			lockedAt: new Date("2026-04-05T10:00:00+08:00"),
			createdAt: now,
			updatedAt: now,
		},
		// Variance session - Payroll out-of-tolerance
		{
			sessionId: variancePayrollId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "payroll-april.csv",
			transactionDate: new Date("2026-04-15T00:00:00+08:00"),
			amount: "500000.00",
			reference: "PAY-2026-04",
			description: "Payroll batch April",
			matchStatus: "Matched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: variancePayrollId,
			side: "Book",
			sourceModule: "Payments",
			sourceRef: "PAY-2026-04",
			transactionDate: new Date("2026-04-15T00:00:00+08:00"),
			amount: "500000.00",
			reference: "PAY-2026-04",
			description: "Payroll batch April",
			matchStatus: "Matched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: variancePayrollId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "payroll-april.csv",
			transactionDate: new Date("2026-04-29T00:00:00+08:00"),
			amount: "-20000.00",
			reference: "ADJ-2026-PR",
			description: "Wire timing variance — investigate",
			matchStatus: "Unmatched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		// Exception-heavy session - Trust fund with multiple exceptions
		{
			sessionId: exceptionHeavyTrustId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "trust-may.csv",
			transactionDate: new Date("2026-05-05T00:00:00+08:00"),
			amount: "60000.00",
			reference: "DEP-T-001",
			description: "Trust deposit",
			matchStatus: "Matched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: exceptionHeavyTrustId,
			side: "Book",
			sourceModule: "POS Deposit",
			sourceRef: "POS-T-001",
			transactionDate: new Date("2026-05-05T00:00:00+08:00"),
			amount: "60000.00",
			reference: "DEP-T-001",
			description: "POS deposit consolidation",
			matchStatus: "Matched",
			exceptionType: "None",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: exceptionHeavyTrustId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "trust-may.csv",
			transactionDate: new Date("2026-05-10T00:00:00+08:00"),
			amount: "20000.00",
			reference: "DEP-T-002",
			description: "Timing — deposit booked May, recorded June",
			matchStatus: "Excepted",
			exceptionType: "Timing Difference",
			resolutionNotes: "Cleared in June book ledger.",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: exceptionHeavyTrustId,
			side: "Statement",
			sourceModule: "Bank Statement",
			sourceRef: "trust-may.csv",
			transactionDate: new Date("2026-05-12T00:00:00+08:00"),
			amount: "15000.00",
			reference: "DEP-T-003",
			description: "Duplicate posting",
			matchStatus: "Excepted",
			exceptionType: "Duplicate",
			resolutionNotes: "Bank reversed on 2026-05-13.",
			createdAt: now,
			updatedAt: now,
		},
		{
			sessionId: exceptionHeavyTrustId,
			side: "Book",
			sourceModule: "POS Deposit",
			sourceRef: "POS-T-099",
			transactionDate: new Date("2026-05-20T00:00:00+08:00"),
			amount: "25000.00",
			reference: "MISSING-STMT-1",
			description: "Book entry missing on statement",
			matchStatus: "Excepted",
			exceptionType: "Missing Statement Entry",
			resolutionNotes: "Follow-up filed with bank reference.",
			createdAt: now,
			updatedAt: now,
		},
	])

	await db.insert(reconciliationAuditEvents).values([
		{
			sessionId: openMainId,
			action: "session.create",
			actorId: superAdminId,
			actorName: "Quanby Admin",
			payload: { bankAccountId: bankAccountId("Main Operating Account"), period: "2026-05" },
			createdAt: now,
		},
		{
			sessionId: inReviewMainId,
			action: "session.create",
			actorId: superAdminId,
			actorName: "Quanby Admin",
			payload: { bankAccountId: bankAccountId("Main Operating Account"), period: "2026-04" },
			createdAt: now,
		},
		{
			sessionId: inReviewMainId,
			action: "session.autoMatch",
			actorId: superAdminId,
			actorName: "Quanby Admin",
			payload: { matchesCreated: 1 },
			createdAt: now,
		},
		{
			sessionId: closedMainId,
			action: "session.close",
			actorId: superAdminId,
			actorName: "Quanby Admin",
			payload: { matchedAmount: "1450000.00", unreconciledAmount: "0.00", variance: "0.00" },
			createdAt: now,
		},
		{
			sessionId: exceptionHeavyTrustId,
			action: "item.resolveException",
			actorId: superAdminId,
			actorName: "Quanby Admin",
			payload: { exceptionType: "Timing Difference" },
			createdAt: now,
		},
	])

	// ==========================================================================
	// TAX MANAGEMENT (#26) · ACCOUNTING ENGINE (#28) · GENERAL JOURNAL (#29)
	// ==========================================================================

	// ── Suppliers (AP source) ────────────────────────────────────────────────
	const supplierRows = await db
		.insert(suppliers)
		.values([
			{
				supplierNo: "SUP-001",
				name: "Apex Office Solutions, Inc.",
				tin: "123-456-789-000",
				email: "billing@apexoffice.ph",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				supplierNo: "SUP-002",
				name: "Reyes & Associates Law Firm",
				tin: "987-654-321-000",
				email: "accounts@reyeslaw.ph",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: suppliers.id, supplierNo: suppliers.supplierNo })
	const supplierId = (no: string) =>
		requireRow(
			supplierRows.find(row => row.supplierNo === no),
			`supplier ${no}`
		).id

	// ── Tax types ────────────────────────────────────────────────────────────
	const taxTypeRows = await db
		.insert(taxTypes)
		.values([
			{
				code: "VAT",
				name: "Value-Added Tax",
				rate: "12.0000",
				applicability: "AP",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				code: "EWT",
				name: "Expanded Withholding Tax",
				rate: "2.0000",
				applicability: "AP",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
			{
				code: "OPT",
				name: "Percentage Tax",
				rate: "3.0000",
				applicability: "AR",
				isActive: true,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: taxTypes.id, code: taxTypes.code })
	const taxTypeId = (code: string) =>
		requireRow(
			taxTypeRows.find(row => row.code === code),
			`tax type ${code}`
		).id

	// ── Tax schedule templates (recurring) ───────────────────────────────────
	await db.insert(taxScheduleTemplates).values([
		{
			name: "VAT — Standard Input (Purchases)",
			taxTypeId: taxTypeId("VAT"),
			applicableAccountCodes: ["5020"],
			description: "12% input VAT on taxable purchases booked to Office Supplies Expense.",
			frequency: "Monthly",
			nextDueDate: new Date("2026-07-20T00:00:00+08:00"),
			isActive: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			name: "EWT — Professional Fees",
			taxTypeId: taxTypeId("EWT"),
			applicableAccountCodes: ["5030"],
			description: "2% expanded withholding on professional fees.",
			frequency: "Monthly",
			nextDueDate: new Date("2026-07-10T00:00:00+08:00"),
			isActive: true,
			createdAt: now,
			updatedAt: now,
		},
		{
			name: "Percentage Tax — Services",
			taxTypeId: taxTypeId("OPT"),
			applicableAccountCodes: ["4020"],
			description: "3% percentage tax on service revenue.",
			frequency: "Monthly",
			nextDueDate: new Date("2026-07-25T00:00:00+08:00"),
			isActive: true,
			createdAt: now,
			updatedAt: now,
		},
	])

	// ── AP invoices + lines (VAT / EWT source for period 2026-03) ────────────
	const apInvoiceRows = await db
		.insert(apInvoices)
		.values([
			{
				invoiceNo: "AP-2026-0001",
				supplierId: supplierId("SUP-001"),
				poReference: "PO-2026-0001",
				invoiceDate: new Date("2026-03-10T00:00:00+08:00"),
				dueDate: new Date("2026-04-10T00:00:00+08:00"),
				totalAmount: "130000.00",
				status: "For Payment",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
			{
				invoiceNo: "AP-2026-0002",
				supplierId: supplierId("SUP-001"),
				invoiceDate: new Date("2026-03-15T00:00:00+08:00"),
				dueDate: new Date("2026-04-15T00:00:00+08:00"),
				totalAmount: "30000.00",
				status: "Paid",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: apInvoices.id, invoiceNo: apInvoices.invoiceNo })
	const apInvoiceId = (no: string) =>
		requireRow(
			apInvoiceRows.find(row => row.invoiceNo === no),
			`ap invoice ${no}`
		).id

	await db.insert(apInvoiceLines).values([
		{
			invoiceId: apInvoiceId("AP-2026-0001"),
			lineNo: 1,
			description: "Office supplies (VAT-able purchase)",
			accountCode: "5020",
			taxTypeId: taxTypeId("VAT"),
			quantity: "1.00",
			unitPrice: "50000.00",
			lineTotal: "50000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			invoiceId: apInvoiceId("AP-2026-0001"),
			lineNo: 2,
			description: "Legal retainer (subject to EWT)",
			accountCode: "5030",
			taxTypeId: taxTypeId("EWT"),
			quantity: "1.00",
			unitPrice: "80000.00",
			lineTotal: "80000.00",
			createdAt: now,
			updatedAt: now,
		},
		{
			invoiceId: apInvoiceId("AP-2026-0002"),
			lineNo: 1,
			description: "Additional office supplies (VAT-able)",
			accountCode: "5020",
			taxTypeId: taxTypeId("VAT"),
			quantity: "1.00",
			unitPrice: "30000.00",
			lineTotal: "30000.00",
			createdAt: now,
			updatedAt: now,
		},
	])

	// ── AR invoices + lines (OPT source for period 2026-03) ──────────────────
	const arInvoiceRows = await db
		.insert(arInvoices)
		.values([
			{
				invoiceNo: "AR-2026-0001",
				memberCustomerName: "TechCore Systems Corporation",
				creditLimit: "500000.00",
				invoiceDate: new Date("2026-03-12T00:00:00+08:00"),
				dueDate: new Date("2026-04-12T00:00:00+08:00"),
				paymentTerms: "30 days",
				totalAmount: "100000.00",
				amountPaid: "0.00",
				status: "Sent",
				fiscalYear: "2026",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: arInvoices.id, invoiceNo: arInvoices.invoiceNo })
	const arInvoiceId = (no: string) =>
		requireRow(
			arInvoiceRows.find(row => row.invoiceNo === no),
			`ar invoice ${no}`
		).id

	await db.insert(arInvoiceLines).values([
		{
			invoiceId: arInvoiceId("AR-2026-0001"),
			lineNo: 1,
			description: "IT consulting services (subject to percentage tax)",
			accountCode: "4020",
			taxTypeId: taxTypeId("OPT"),
			quantity: "1.00",
			unitPrice: "100000.00",
			lineTotal: "100000.00",
			createdAt: now,
			updatedAt: now,
		},
	])

	// ── GL periods (one Closed for closed-period locks) ──────────────────────
	const glPeriodRows = await db
		.insert(glPeriods)
		.values([
			{
				fiscalYear: "2026",
				periodNo: 1,
				label: "Jan 2026",
				status: "Closed",
				closedAt: new Date("2026-02-05T00:00:00+08:00"),
				closedById: superAdminId,
				createdAt: now,
				updatedAt: now,
			},
			{
				fiscalYear: "2026",
				periodNo: 3,
				label: "Mar 2026",
				status: "Open",
				createdAt: now,
				updatedAt: now,
			},
			{
				fiscalYear: "2026",
				periodNo: 5,
				label: "May 2026",
				status: "Open",
				createdAt: now,
				updatedAt: now,
			},
			{
				fiscalYear: "2026",
				periodNo: 6,
				label: "Jun 2026",
				status: "Open",
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: glPeriods.id, label: glPeriods.label })

	// ── GL journal entries (manual draft, posted, reversed pair, closed-period) ─
	const glEntryRows = await db
		.insert(glJournalEntries)
		.values([
			{
				entryDate: new Date("2026-05-06T00:00:00+08:00"),
				description: "Manual accrual — utilities (draft for review)",
				referenceNo: "JE-2026-0001",
				period: "May 2026",
				currencyCode: "PHP",
				exchangeRate: "1.000000",
				status: "Draft",
				fiscalYear: "2026",
				isManual: true,
				preparerId: superAdminId,
				createdById: superAdminId,
				createdAt: now,
				updatedAt: now,
			},
			{
				entryDate: new Date("2026-05-08T00:00:00+08:00"),
				description: "Posted manual journal — rent expense",
				referenceNo: "JE-2026-0002",
				period: "May 2026",
				currencyCode: "PHP",
				exchangeRate: "1.000000",
				status: "Posted",
				fiscalYear: "2026",
				isManual: true,
				preparerId: superAdminId,
				postedById: superAdminId,
				postedAt: new Date("2026-05-08T10:00:00+08:00"),
				createdById: superAdminId,
				createdAt: now,
				updatedAt: now,
			},
			{
				entryDate: new Date("2026-05-09T00:00:00+08:00"),
				description: "Original posted entry (later reversed)",
				referenceNo: "JE-2026-0003",
				period: "May 2026",
				currencyCode: "PHP",
				exchangeRate: "1.000000",
				status: "Reversed",
				fiscalYear: "2026",
				isManual: true,
				preparerId: superAdminId,
				postedById: superAdminId,
				postedAt: new Date("2026-05-09T10:00:00+08:00"),
				createdById: superAdminId,
				createdAt: now,
				updatedAt: now,
			},
			{
				entryDate: new Date("2026-01-15T00:00:00+08:00"),
				description: "Draft entry sitting in a CLOSED period",
				referenceNo: "JE-2026-0004",
				period: "Jan 2026",
				currencyCode: "PHP",
				exchangeRate: "1.000000",
				status: "Draft",
				fiscalYear: "2026",
				isManual: true,
				preparerId: superAdminId,
				createdById: superAdminId,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
	const glEntryId = (ref: string) =>
		requireRow(
			glEntryRows.find(row => row.referenceNo === ref),
			`gl entry ${ref}`
		).id

	// Reversal entry for JE-2026-0003 (swapped lines, links back to original).
	const [reversalEntry] = await db
		.insert(glJournalEntries)
		.values({
			entryDate: new Date("2026-05-12T00:00:00+08:00"),
			description: "Reversal of JE-2026-0003",
			referenceNo: "JE-2026-0005",
			period: "May 2026",
			currencyCode: "PHP",
			exchangeRate: "1.000000",
			status: "Posted",
			fiscalYear: "2026",
			isManual: true,
			reversedEntryId: glEntryId("JE-2026-0003"),
			preparerId: superAdminId,
			postedById: superAdminId,
			postedAt: new Date("2026-05-12T10:00:00+08:00"),
			createdById: superAdminId,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: glJournalEntries.id })

	await db.insert(glJournalEntryLines).values([
		// JE-0001 (draft, balanced)
		{ entryId: glEntryId("JE-2026-0001"), lineNo: 1, accountId: financeAccountId("5010"), debitAmount: "12000.00", creditAmount: "0.00", currencyAmount: "12000.00", remarks: "Utilities", createdAt: now, updatedAt: now },
		{ entryId: glEntryId("JE-2026-0001"), lineNo: 2, accountId: financeAccountId("2110"), debitAmount: "0.00", creditAmount: "12000.00", currencyAmount: "12000.00", remarks: "Accrued payable", createdAt: now, updatedAt: now },
		// JE-0002 (posted)
		{ entryId: glEntryId("JE-2026-0002"), lineNo: 1, accountId: financeAccountId("5040"), debitAmount: "45000.00", creditAmount: "0.00", currencyAmount: "45000.00", remarks: "Rent", createdAt: now, updatedAt: now },
		{ entryId: glEntryId("JE-2026-0002"), lineNo: 2, accountId: financeAccountId("1010"), debitAmount: "0.00", creditAmount: "45000.00", currencyAmount: "45000.00", remarks: "Cash", createdAt: now, updatedAt: now },
		// JE-0003 (original, reversed)
		{ entryId: glEntryId("JE-2026-0003"), lineNo: 1, accountId: financeAccountId("5030"), debitAmount: "20000.00", creditAmount: "0.00", currencyAmount: "20000.00", remarks: "Professional fee", createdAt: now, updatedAt: now },
		{ entryId: glEntryId("JE-2026-0003"), lineNo: 2, accountId: financeAccountId("1010"), debitAmount: "0.00", creditAmount: "20000.00", currencyAmount: "20000.00", remarks: "Cash", createdAt: now, updatedAt: now },
		// JE-0004 (closed-period draft)
		{ entryId: glEntryId("JE-2026-0004"), lineNo: 1, accountId: financeAccountId("5020"), debitAmount: "5000.00", creditAmount: "0.00", currencyAmount: "5000.00", remarks: "Supplies", createdAt: now, updatedAt: now },
		{ entryId: glEntryId("JE-2026-0004"), lineNo: 2, accountId: financeAccountId("1010"), debitAmount: "0.00", creditAmount: "5000.00", currencyAmount: "5000.00", remarks: "Cash", createdAt: now, updatedAt: now },
		// JE-0005 (reversal — swapped)
		{ entryId: reversalEntry!.id, lineNo: 1, accountId: financeAccountId("5030"), debitAmount: "0.00", creditAmount: "20000.00", currencyAmount: "20000.00", remarks: "Reversal", createdAt: now, updatedAt: now },
		{ entryId: reversalEntry!.id, lineNo: 2, accountId: financeAccountId("1010"), debitAmount: "20000.00", creditAmount: "0.00", currencyAmount: "20000.00", remarks: "Reversal", createdAt: now, updatedAt: now },
	])

	// ── Tax computation records (Draft / For Review / Filed / Paid / Amended) ─
	const taxFiledFy = "2026"
	await db.insert(taxComputationRecords).values([
		{
			period: "2026-04",
			taxTypeId: taxTypeId("VAT"),
			fiscalYear: taxFiledFy,
			taxableAmount: "120000.00",
			computedTax: "14400.00",
			adjustments: "0.00",
			finalTax: "14400.00",
			status: "Draft",
			dueDate: new Date("2026-05-20T00:00:00+08:00"),
			grossSales: "120000.00",
			taxableSales: "120000.00",
			inputVat: "14400.00",
			payableAmount: "14400.00",
			notes: "April VAT — pending review.",
			createdById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
		{
			period: "2026-04",
			taxTypeId: taxTypeId("EWT"),
			fiscalYear: taxFiledFy,
			taxableAmount: "80000.00",
			computedTax: "1600.00",
			adjustments: "0.00",
			finalTax: "1600.00",
			status: "For Review",
			dueDate: new Date("2026-05-10T00:00:00+08:00"),
			payableAmount: "1600.00",
			notes: "April EWT — for reviewer sign-off.",
			createdById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
		{
			period: "2026-02",
			taxTypeId: taxTypeId("VAT"),
			fiscalYear: taxFiledFy,
			taxableAmount: "90000.00",
			computedTax: "10800.00",
			adjustments: "0.00",
			finalTax: "10800.00",
			status: "Filed",
			dueDate: new Date("2026-03-20T00:00:00+08:00"),
			inputVat: "10800.00",
			payableAmount: "10800.00",
			filingReference: "BIR-2550M-2026-02",
			filingDate: new Date("2026-03-18T00:00:00+08:00"),
			notes: "February VAT filed with BIR.",
			createdById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
		{
			period: "2026-01",
			taxTypeId: taxTypeId("VAT"),
			fiscalYear: taxFiledFy,
			taxableAmount: "75000.00",
			computedTax: "9000.00",
			adjustments: "0.00",
			finalTax: "9000.00",
			status: "Paid",
			dueDate: new Date("2026-02-20T00:00:00+08:00"),
			inputVat: "9000.00",
			payableAmount: "9000.00",
			filingReference: "BIR-2550M-2026-01",
			filingDate: new Date("2026-02-15T00:00:00+08:00"),
			paymentReference: "EFPS-2026-0001",
			paidDate: new Date("2026-02-18T00:00:00+08:00"),
			journalEntryId: glEntryId("JE-2026-0002"),
			notes: "January VAT filed and settled.",
			createdById: superAdminId,
			createdAt: now,
			updatedAt: now,
		},
	])

	// Amendment pair: original (Amended) + superseding Draft linked via amendedFromId.
	const [amendedOriginal] = await db
		.insert(taxComputationRecords)
		.values({
			period: "2026-02",
			taxTypeId: taxTypeId("EWT"),
			fiscalYear: taxFiledFy,
			taxableAmount: "60000.00",
			computedTax: "1200.00",
			adjustments: "0.00",
			finalTax: "1200.00",
			status: "Amended",
			filingReference: "BIR-1601E-2026-02",
			filingDate: new Date("2026-03-09T00:00:00+08:00"),
			payableAmount: "1200.00",
			notes: "Superseded by amendment.",
			createdById: superAdminId,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: taxComputationRecords.id })

	await db.insert(taxComputationRecords).values({
		period: "2026-02",
		taxTypeId: taxTypeId("EWT"),
		fiscalYear: taxFiledFy,
		taxableAmount: "60000.00",
		computedTax: "1200.00",
		adjustments: "300.00",
		finalTax: "1500.00",
		status: "Draft",
		amendedFromId: amendedOriginal!.id,
		payableAmount: "1500.00",
		notes: "Amendment of February EWT — corrected tax base.",
		createdById: superAdminId,
		createdAt: now,
		updatedAt: now,
	})

	// ── Accounting engine batches (queued / posted / reviewed / exception / retryable) ─
	const batchRows = await db
		.insert(journalBatches)
		.values([
			{
				batchNo: "JB-000001",
				sourceModule: "sales",
				sourceRecordId: "SI-2026-0001",
				sourceReference: "Sales Invoice SI-2026-0001",
				status: "queued",
				totalDebit: "11200.00",
				totalCredit: "11200.00",
				generatedById: superAdminId,
				generatedAt: now,
				createdAt: now,
				updatedAt: now,
			},
			{
				batchNo: "JB-000002",
				sourceModule: "accounts-payable",
				sourceRecordId: "AP-2026-0002",
				sourceReference: "AP Voucher AP-2026-0002",
				status: "posted",
				totalDebit: "30000.00",
				totalCredit: "30000.00",
				journalEntryId: glEntryId("JE-2026-0002"),
				generatedById: superAdminId,
				generatedAt: now,
				postedAt: new Date("2026-05-08T10:30:00+08:00"),
				createdAt: now,
				updatedAt: now,
			},
			{
				batchNo: "JB-000003",
				sourceModule: "treasury",
				sourceRecordId: "TR-2026-0007",
				sourceReference: "Bank transfer TR-2026-0007",
				status: "reviewed",
				totalDebit: "45000.00",
				totalCredit: "45000.00",
				generatedById: superAdminId,
				generatedAt: now,
				createdAt: now,
				updatedAt: now,
			},
			{
				batchNo: "JB-000004",
				sourceModule: "refunds",
				sourceRecordId: "RF-2026-0003",
				sourceReference: "Refund RF-2026-0003",
				status: "exception",
				totalDebit: "5000.00",
				totalCredit: "4500.00",
				exceptionType: "unbalanced",
				exceptionReason: "Total debit 5000.00 does not equal total credit 4500.00.",
				generatedById: superAdminId,
				generatedAt: now,
				createdAt: now,
				updatedAt: now,
			},
			{
				batchNo: "JB-000005",
				sourceModule: "billing",
				sourceRecordId: "BL-2026-0009",
				sourceReference: "Billing BL-2026-0009",
				status: "exception",
				totalDebit: "8000.00",
				totalCredit: "8000.00",
				exceptionType: "missing_mapping",
				exceptionReason: "unknown account(s): 9999",
				retryReason: "Awaiting chart-account mapping for 9999.",
				retryCount: 1,
				generatedById: superAdminId,
				generatedAt: now,
				createdAt: now,
				updatedAt: now,
			},
		])
		.returning({ id: journalBatches.id, batchNo: journalBatches.batchNo })
	const batchId = (no: string) =>
		requireRow(
			batchRows.find(row => row.batchNo === no),
			`batch ${no}`
		).id

	await db.insert(journalBatchLines).values([
		{ batchId: batchId("JB-000001"), lineNo: 1, accountId: financeAccountId("1010"), accountCode: "1010", debit: "11200.00", credit: "0.00", memo: "Cash from sale", createdAt: now },
		{ batchId: batchId("JB-000001"), lineNo: 2, accountId: financeAccountId("4030"), accountCode: "4030", debit: "0.00", credit: "10000.00", memo: "Sales revenue", createdAt: now },
		{ batchId: batchId("JB-000001"), lineNo: 3, accountId: financeAccountId("2210"), accountCode: "2210", debit: "0.00", credit: "1200.00", memo: "Output VAT", createdAt: now },
		{ batchId: batchId("JB-000002"), lineNo: 1, accountId: financeAccountId("5020"), accountCode: "5020", debit: "30000.00", credit: "0.00", memo: "Supplies expense", createdAt: now },
		{ batchId: batchId("JB-000002"), lineNo: 2, accountId: financeAccountId("2110"), accountCode: "2110", debit: "0.00", credit: "30000.00", memo: "Accounts payable", createdAt: now },
		{ batchId: batchId("JB-000003"), lineNo: 1, accountId: financeAccountId("1011"), accountCode: "1011", debit: "45000.00", credit: "0.00", memo: "Payroll account", createdAt: now },
		{ batchId: batchId("JB-000003"), lineNo: 2, accountId: financeAccountId("1010"), accountCode: "1010", debit: "0.00", credit: "45000.00", memo: "Operating account", createdAt: now },
		{ batchId: batchId("JB-000004"), lineNo: 1, accountId: financeAccountId("4030"), accountCode: "4030", debit: "5000.00", credit: "0.00", memo: "Refund (unbalanced)", createdAt: now },
		{ batchId: batchId("JB-000004"), lineNo: 2, accountId: financeAccountId("1010"), accountCode: "1010", debit: "0.00", credit: "4500.00", memo: "Cash refund", createdAt: now },
		{ batchId: batchId("JB-000005"), lineNo: 1, accountId: null, accountCode: "9999", debit: "8000.00", credit: "0.00", memo: "Unmapped account", createdAt: now },
		{ batchId: batchId("JB-000005"), lineNo: 2, accountId: financeAccountId("1010"), accountCode: "1010", debit: "0.00", credit: "8000.00", memo: "Cash", createdAt: now },
	])

	await db.insert(journalBatchAuditEvents).values([
		{ batchId: batchId("JB-000001"), action: "generate", detail: "sales:SI-2026-0001 — generated balanced batch", createdAt: now },
		{ batchId: batchId("JB-000002"), action: "generate", detail: "accounts-payable:AP-2026-0002 — generated balanced batch", createdAt: now },
		{ batchId: batchId("JB-000002"), action: "post", detail: "Posted to journal entry JE-2026-0002.", createdAt: now },
		{ batchId: batchId("JB-000003"), action: "review", detail: "Status set to reviewed.", createdAt: now },
		{ batchId: batchId("JB-000004"), action: "generate_exception", detail: "refunds:RF-2026-0003 — unbalanced", createdAt: now },
		{ batchId: batchId("JB-000005"), action: "generate_exception", detail: "billing:BL-2026-0009 — missing mapping", createdAt: now },
		{ batchId: batchId("JB-000005"), action: "retry", detail: "Retry #1: Awaiting chart-account mapping for 9999. → exception", createdAt: now },
	])

	await db.insert(securityEvents).values({
		userId: superAdminId,
		eventType: "seed_completed",
		terminalId: "seed",
		occurredAt: now,
		details: {
			softwareName: "Quanby POS + Accounting",
			softwareVersion: "1.0.0",
			modules:
				"Setup, Sales, Billing and Collections, Treasury, Accounting Engine, Books, Reports, Audit, Backup and DR",
			seededTables: 42,
		},
	})

	console.log("Quanby seed complete.")
	console.log("Seeded one role: Super Administrator.")
	console.log(`Seeded users use password: ${PASSWORD}`)
	console.log("Quick login email: admin@quanby.com")
	console.log(
		"Seed coverage: setup masters, sales, discounts, payments, void/refund/return, X/Z readings, BIR reports, journal/ledger, trial balance, statements, audit, backup, and DR."
	)
}

bootstrap().catch(error => {
	console.error(error)
	process.exit(1)
})
