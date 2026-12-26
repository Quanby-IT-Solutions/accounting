import { defineRelations, sql } from "drizzle-orm"
import {
	check,
	customType,
	foreignKey,
	index,
	pgEnum,
	primaryKey,
	uniqueIndex,
	type AnyPgColumn,
} from "drizzle-orm/pg-core"

import type { WithholdingTaxAllocation } from "@repo/contracts"
import type { CompanyBiDefinition } from "@repo/contracts/company-bi"
import type {
	BeneficiaryIdType,
	StatutoryDiscountBreakdownRow,
} from "@repo/contracts/receipt-template"
import type {
	RecordedStatutoryBenefitVerification,
	StatutoryDiscountClassification,
} from "@repo/contracts/statutory-benefits"

import { createTable } from "./utils/table.js"

// ============================================================================
// ENUMS
// ============================================================================

export const userRoleEnum = pgEnum("user_role", ["super_administrator", "accountant"])

export const companyStatusEnum = pgEnum("company_status", ["draft", "active", "inactive"])
export const businessTaxRegimeEnum = pgEnum("business_tax_regime", [
	"unconfigured",
	"vat",
	"non_vat",
])
export const setupCompletionStatusEnum = pgEnum("setup_completion_status", ["pending", "complete"])
export const taxTypeEnum = pgEnum("tax_type", [
	"vatable",
	"vat_exempt",
	"zero_rated",
	"non_vat",
	"out_of_scope",
])
export const accountTypeEnum = pgEnum("account_type", [
	"asset",
	"liability",
	"equity",
	"income",
	"expense",
	"contra_income",
	"contra_asset",
	"contra_equity",
])
export const accountNormalBalanceEnum = pgEnum("account_normal_balance", ["debit", "credit"])
export const productTypeEnum = pgEnum("product_type", ["product", "service", "fee"])
export const productStatusEnum = pgEnum("product_status", [
	"active",
	"inactive",
	"archived",
	"draft",
	"for_review",
])
export const customerTypeEnum = pgEnum("customer_type", [
	"walk_in",
	"individual",
	"company",
	"government",
])
export const customerArStatusEnum = pgEnum("customer_ar_status", [
	"cash_only",
	"good_standing",
	"watchlist",
	"blocked",
])
export const discountTypeEnum = pgEnum("discount_type", [
	"senior_citizen",
	"pwd",
	"solo_parent",
	"national_athlete_coach",
	"promo",
	"manual",
])
export const transactionStatusEnum = pgEnum("transaction_status", [
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
])
export const salesTypeEnum = pgEnum("sales_type", ["cash", "credit"])
export const paymentMethodEnum = pgEnum("payment_method", [
	"cash",
	"card",
	"ewallet",
	"bank_transfer",
	"check",
	"credit",
])
export const paymentPostingStatusEnum = pgEnum("payment_posting_status", ["posted", "refund"])
export const journalStatusEnum = pgEnum("journal_status", ["draft", "posted", "reversed"])
export const looseleafDocumentTypeEnum = pgEnum("looseleaf_document_type", ["sale", "purchase"])
export const looseleafJournalKindEnum = pgEnum("looseleaf_journal_kind", [
	"sales_book",
	"cash_receipts",
	"purchases_book",
	"cash_disbursements",
])
export const looseleafTaxTreatmentEnum = pgEnum("looseleaf_tax_treatment", [
	"vatable",
	"tax_exempt",
	"zero_rated",
])
export const salesReturnConditionEnum = pgEnum("sales_return_condition", [
	"good",
	"damaged",
	"defective",
	"expired",
])
export const adjustmentDocumentTypeEnum = pgEnum("adjustment_document_type", [
	"cancelled_sale",
	"void",
	"sales_return",
	"refund",
	"correction",
	"debit_memo",
	"offline_sync",
])
export const shiftStatusEnum = pgEnum("shift_status", ["open", "closed", "approved"])
export const xReadingStatusEnum = pgEnum("x_reading_status", ["generated", "reviewed"])
export const zReadingStatusEnum = pgEnum("z_reading_status", [
	"closed",
	"reviewed",
	"filed",
	"voided",
])
export const readingAutomationJobEnum = pgEnum("reading_automation_job", ["x_refresh", "z_close"])
export const automationRunStatusEnum = pgEnum("automation_run_status", ["succeeded", "failed"])
export const apPurchaseOrderStatusEnum = pgEnum("ap_purchase_order_status", [
	"draft",
	"approved",
	"closed",
	"cancelled",
])
export const apInvoiceApprovalEnum = pgEnum("ap_invoice_approval", [
	"pending",
	"approved",
	"disputed",
	"cancelled",
])
export const apInvoiceDiscrepancyEnum = pgEnum("ap_invoice_discrepancy", [
	"none",
	"quantity",
	"price",
	"tax",
	"missing_receipt",
	"duplicate",
])
export const apPostingStatusEnum = pgEnum("ap_posting_status", ["unposted", "posted", "reversed"])
export const apInvoicePaymentStatusEnum = pgEnum("ap_invoice_payment_status", [
	"for_payment",
	"paid",
])
export const apVoucherStatusEnum = pgEnum("ap_voucher_status", [
	"draft",
	"approved",
	"paid",
	"cancelled",
	"reversed",
])
export const reportStatusEnum = pgEnum("report_status", [
	"draft",
	"generated",
	"reviewed",
	"finalized",
	"submitted",
	"voided",
])
export const backupStatusEnum = pgEnum("backup_status", [
	"queued",
	"running",
	"completed",
	"failed",
])
export const branchStatusEnum = pgEnum("branch_status", [
	"draft",
	"active",
	"for_review",
	"archived",
])
export const posTerminalStatusEnum = pgEnum("pos_terminal_status", [
	"draft",
	"active",
	"for_review",
	"archived",
])
export const auditActionEnum = pgEnum("audit_action", [
	"create",
	"read",
	"update",
	"delete",
	"post",
	"void",
	"refund",
	"return",
	"login",
	"logout",
	"backup",
	"restore_test",
	"export",
])
export const issuingScopeEnum = pgEnum("issuing_scope", [
	"goods_only",
	"services_only",
	"goods_and_services",
])
export const invoiceStrategyEnum = pgEnum("invoice_strategy", [
	"single_mixed",
	"separate_goods_services",
])
export const receiptTemplateTypeEnum = pgEnum("receipt_template_type", [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
	"payment_receipt",
])
export const seriesDocTypeEnum = pgEnum("series_doc_type", [
	"invoice",
	"sales_invoice",
	"service_invoice",
	"billing_invoice",
	"payment_receipt",
	"commercial_invoice",
	"void_adjustment",
	"cancelled_sale",
	"credit_memo",
	"refund_adjustment",
	"correction",
	"debit_memo",
	"offline_sync_adjustment",
])
export const documentSeriesStatusEnum = pgEnum("document_series_status", [
	"active",
	"inactive",
	"archived",
	"exhausted",
])

// ============================================================================
// AUTH, USERS, AND SECURITY
// ============================================================================

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	fullname: t.text("fullname").default(""),
	username: t.text("username").default(""),
	password: t.text("password").default(""),
	position: t.text("position"),
	role: userRoleEnum("role").default("super_administrator").notNull(),
	isAdmin: t.boolean("isAdmin").default(true).notNull(),
	profile: t.text("profile").default(""),
	restrictedRedirectPath: t.text("restricted_redirect_path").notNull().default("/dashboard"),
	companyId: t.text("company_id"),
	branchId: t.integer("branch_id"),
	officeId: t.text("officeId"),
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
	failedLoginCount: t.integer("failed_login_count").notNull().default(0),
	lockedAt: t.timestamp("locked_at", { mode: "date" }),
	lastLoginAt: t.timestamp("last_login_at", { mode: "date" }),
	dormantFlaggedAt: t.timestamp("dormant_flagged_at", { mode: "date" }),
	passwordExpiresAt: t.timestamp("password_expires_at", { mode: "date" }),
	// Password changes are only required when an administrator explicitly flags an
	// account. The application no longer expires passwords on a schedule.
	mustChangePassword: t.boolean("must_change_password").notNull().default(false),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const userPageAccess = createTable(
	"user_page_access",
	t => ({
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		routePath: t.text("route_path").notNull(),
		grantedById: t.text("granted_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		primaryKey({ columns: [t.userId, t.routePath], name: "user_page_access_pk" }),
		index("user_page_access_user_idx").on(t.userId),
		index("user_page_access_route_idx").on(t.routePath),
	]
)

export const gamPageCollections = createTable(
	"gam_page_collections",
	t => ({
		moduleKey: t.text("module_key").notNull(),
		collectionKey: t.text("collection_key").notNull(),
		payload: t
			.jsonb("payload")
			.$type<unknown>()
			.default(sql`'[]'::jsonb`)
			.notNull(),
		updatedBy: t.text("updated_by").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		primaryKey({ columns: [t.moduleKey, t.collectionKey], name: "gam_page_collections_pk" }),
		index("gam_page_collections_module_idx").on(t.moduleKey),
		index("gam_page_collections_updated_idx").on(t.updatedAt),
	]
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
		metadata: t
			.jsonb("metadata")
			.$type<Record<string, unknown>>()
			.default(sql`'{}'::jsonb`)
			.notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gam_activity_logs_module_idx").on(t.moduleKey, t.collectionKey),
		index("gam_activity_logs_created_idx").on(t.createdAt),
	]
)

export const twoFactors = createTable("two_factors", t => ({
	id: t.serial("id").primaryKey(),
	secret: t.text("secret").notNull(),
	backupCodes: t.text("backup_codes").notNull(),
	// Existing enrollments were already verified before these fields were added.
	verified: t.boolean("verified").default(true).notNull(),
	failedVerificationCount: t.integer("failed_verification_count").default(0).notNull(),
	lockedUntil: t.timestamp("locked_until", { mode: "date" }),
	userId: t
		.text("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
}))

export const userEsigns = createTable("user_esigns", t => ({
	id: t.serial("id").primaryKey(),
	userId: t
		.text("user_id")
		.notNull()
		.unique()
		.references(() => users.id, { onDelete: "cascade" }),
	esign: t.text("esign").notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t
		.text("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	// A null selection keeps the user's legacy home workspace.
	activeCompanyId: t
		.text("active_company_id")
		.references(() => companies.id, { onDelete: "restrict" }),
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
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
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
	t => [
		primaryKey({ columns: [t.providerId, t.accountId] }),
		index("account_user_id_idx").on(t.userId),
	]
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
	t => [primaryKey({ columns: [t.identifier, t.value] })]
)

export const passwordHistory = createTable(
	"password_history",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		passwordHash: t.text("password_hash").notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("password_history_user_idx").on(t.userId)]
)

export const securityEvents = createTable(
	"security_events",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t.text("user_id").references(() => users.id, { onDelete: "set null" }),
		eventType: t.text("event_type").notNull(),
		ipAddress: t.text("ip_address"),
		terminalId: t.text("terminal_id"),
		occurredAt: t.timestamp("occurred_at", { mode: "date" }).defaultNow().notNull(),
		details: t
			.jsonb("details")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
	}),
	t => [
		index("security_events_user_idx").on(t.userId),
		index("security_events_type_idx").on(t.eventType),
		index("security_events_occurred_idx").on(t.occurredAt),
	]
)

// ============================================================================
// SETUP
// ============================================================================

export const systemProviderProfile = createTable(
	"system_provider_profile",
	t => ({
		id: t.text("id").primaryKey().default("quanby"),
		softwareName: t.text("software_name").notNull(),
		softwareVersion: t.text("software_version").notNull(),
		posSupplierName: t.text("pos_supplier_name").notNull(),
		posSupplierTin: t.text("pos_supplier_tin").notNull(),
		posSupplierAddress: t.text("pos_supplier_address").notNull(),
		posSupplierAccreditationNo: t.text("pos_supplier_accreditation_no").notNull(),
		posSupplierAccreditationIssuedAt: t
			.date("pos_supplier_accreditation_issued_at", { mode: "string" })
			.notNull(),
		posSupplierAccreditationValidUntil: t
			.date("pos_supplier_accreditation_valid_until", { mode: "string" })
			.notNull(),
		complianceNotes: t.text("compliance_notes").notNull().default(""),
		isPlaceholder: t.boolean("is_placeholder").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
	}),
	t => [
		check("system_provider_profile_singleton", sql`${t.id} = 'quanby'`),
		check(
			"system_provider_profile_date_order",
			sql`${t.posSupplierAccreditationValidUntil} >= ${t.posSupplierAccreditationIssuedAt}`
		),
	]
).enableRLS()

/** Completed, audited imports make replay safe without overwriting later invoice activity. */
export const invoicingSeedImports = createTable(
	"invoicing_seed_imports",
	t => ({
		sourceSha256: t.text("source_sha256").primaryKey(),
		sourceName: t.text("source_name").notNull(),
		manifest: t.jsonb("manifest").notNull(),
		completedAt: t
			.timestamp("completed_at", { mode: "date", withTimezone: true })
			.notNull()
			.defaultNow(),
	}),
	t => [check("invoicing_seed_imports_sha256", sql`${t.sourceSha256} ~ '^[a-f0-9]{64}$'`)]
).enableRLS()

export const companies = createTable(
	"companies",
	t => ({
		id: t
			.text("id")
			.primaryKey()
			.default(sql`gen_random_uuid()::text`),
		legalName: t.text("legal_name").notNull(),
		tradeName: t.text("trade_name").notNull(),
		managingFirmCompanyId: t
			.text("managing_firm_company_id")
			.references((): AnyPgColumn => companies.id, { onDelete: "restrict" }),
		workspaceType: t
			.text("workspace_type")
			.$type<"business" | "accounting_firm">()
			.notNull()
			.default("business"),
		workspaceStatus: t
			.text("workspace_status")
			.$type<"active" | "archived" | "deleted">()
			.notNull()
			.default("active"),
		logoUrl: t.text("logo_url"),
		logoAlt: t.text("logo_alt"),
		profileAccentColor: t.text("profile_accent_color").notNull().default("#0b5fff"),
		tin: t.text("tin").notNull().unique(),
		branchCode: t.text("branch_code").notNull().default("00000"),
		tinIssuanceDate: t.date("tin_issuance_date", { mode: "string" }),
		registeringOffice: t.text("registering_office").$type<"head_office" | "branch">(),
		rdoCode: t.text("rdo_code").notNull(),
		birCertificateOfRegistrationNo: t.text("bir_certificate_of_registration_no").notNull(),
		ptuAccreditationNo: t.text("ptu_accreditation_no").notNull().default(""),
		// Permit and discount-account columns are read with raw SQL after
		// schemaCapability confirms migration 20261130160000. Leaving them off
		// this table keeps company reads working before that migration.
		businessStyle: t.text("business_style"),
		businessAddress: t.text("business_address").notNull(),
		zipCode: t.text("zip_code").notNull().default(""),
		registeredEmail: t.text("registered_email").notNull(),
		registeredPhone: t.text("registered_phone").notNull(),
		// Filing eligibility is deliberately separate from taxpayer size. Until this is
		// configured, BIR return generation is blocked rather than guessed.
		businessTaxRegime: businessTaxRegimeEnum("business_tax_regime")
			.notNull()
			.default("unconfigured"),
		vatTaxpayerClassification: t.text("vat_taxpayer_classification").notNull().default("small"),
		taxRelief: t.text("tax_relief").notNull().default("no"),
		taxReliefDetails: t.text("tax_relief_details"),
		taxpayerType: t.text("taxpayer_type"),
		psicCode: t.text("psic_code"),
		businessRegistrationCategory: t.text("business_registration_category"),
		businessRegistrationDate: t.date("business_registration_date", { mode: "string" }),
		// Registration facts from the taxpayer's COR; separate from computed tax configuration.
		registeredTaxTypes: t
			.jsonb("registered_tax_types")
			.$type<
				{
					id: string
					taxType: string
					formType: string
					filingStartDate: string
					filingFrequency: string
					filingDueDate: string
				}[]
			>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		softwareName: t.text("software_name").notNull().default("Quanby E-Invoicing"),
		softwareVersion: t.text("software_version").notNull().default("1.0.0"),
		// Printer / software-supplier identity required at the bottom of POS invoices.
		// This is intentionally distinct from the taxpayer identity above.
		posSupplierName: t.text("pos_supplier_name"),
		posSupplierTin: t.text("pos_supplier_tin"),
		posSupplierAddress: t.text("pos_supplier_address"),
		posSupplierAccreditationNo: t.text("pos_supplier_accreditation_no"),
		posSupplierAccreditationIssuedAt: t.timestamp("pos_supplier_accreditation_issued_at", {
			mode: "date",
		}),
		posSupplierAccreditationValidUntil: t.timestamp("pos_supplier_accreditation_valid_until", {
			mode: "date",
		}),
		complianceNotes: t.text("compliance_notes"),
		issuingScope: issuingScopeEnum("issuing_scope").notNull().default("goods_and_services"),
		invoiceStrategy: invoiceStrategyEnum("invoice_strategy").notNull().default("single_mixed"),
		invoiceNumberDigits: t.integer("invoice_number_digits").notNull().default(6),
		dtiPsicDescriptor: t.text("dti_psic_descriptor"),
		defaultGoodsInvoiceTitle: t.text("default_goods_invoice_title"),
		defaultServicesInvoiceTitle: t.text("default_services_invoice_title"),
		status: companyStatusEnum("status").notNull().default("draft"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		accountsInitializedAt: t.timestamp("accounts_initialized_at", { mode: "date" }).defaultNow(),
		taxCodesInitializedAt: t.timestamp("tax_codes_initialized_at", { mode: "date" }).defaultNow(),
		setupCompletedAt: t.timestamp("setup_completed_at", { mode: "date" }),
		setupCompletedById: t
			.text("setup_completed_by_id")
			.references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("companies_managing_firm_idx").on(t.managingFirmCompanyId),
		check(
			"companies_workspace_type_allowed",
			sql`${t.workspaceType} IN ('business', 'accounting_firm')`
		),
		check(
			"companies_workspace_status_allowed",
			sql`${t.workspaceStatus} IN ('active', 'archived', 'deleted')`
		),
		check(
			"companies_managing_firm_not_self",
			sql`${t.managingFirmCompanyId} IS NULL OR ${t.managingFirmCompanyId} <> ${t.id}`
		),
		check(
			"companies_invoice_number_digits_allowed",
			sql`${t.invoiceNumberDigits} BETWEEN 6 AND 12`
		),
	]
)



/** Explicit access to a managed client; a firm role alone grants no client access. */
export const companyWorkspaceMemberships = createTable(
	"company_workspace_memberships",
	t => ({
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		role: t.text("role").$type<"administrator" | "accountant" | "viewer">().notNull(),
		grantedByUserId: t
			.text("granted_by_user_id")
			.references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
	}),
	t => [
		primaryKey({ columns: [t.companyId, t.userId], name: "company_workspace_memberships_pk" }),
		index("company_workspace_memberships_user_idx").on(t.userId),
		check(
			"company_workspace_memberships_role_allowed",
			sql`${t.role} IN ('administrator', 'accountant', 'viewer')`
		),
	]
).enableRLS()

// Recovery copies of old fabricated profiles. Retained independently of company lifecycle.
export const companyProfilePlaceholderBackups = createTable(
	"company_profile_placeholder_backups",
	t => ({
		companyId: t.text("company_id").primaryKey(),
		originalProfile: t.jsonb("original_profile").$type<Record<string, unknown>>().notNull(),
		cleanedAt: t.timestamp("cleaned_at", { mode: "date" }).notNull().defaultNow(),
		reason: t.text("reason").notNull().default("Retired automatic setup identity"),
	})
).enableRLS()

// Wizard navigation is independent from the financial posting checklist.
export const companyOnboardingProgress = createTable(
	"company_onboarding_progress",
	t => ({
		companyId: t
			.text("company_id")
			.primaryKey()
			.references(() => companies.id, { onDelete: "cascade" }),
		skippedSteps: t
			.text("skipped_steps")
			.array()
			.notNull()
			.default(sql`ARRAY[]::text[]`),
		finishedAt: t.timestamp("finished_at", { mode: "date" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
	}),
	t => [
		check(
			"company_onboarding_valid_steps",
			sql`${t.skippedSteps} <@ ARRAY['company','accounts','tax','template','opening']::text[]`
		),
	]
).enableRLS()

export const setupChecklist = createTable(
	"setup_checklist",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		companyProfileCompleted: t.boolean("company_profile_completed").notNull().default(false),
		chartOfAccountsCompleted: t.boolean("chart_of_accounts_completed").notNull().default(false),
		taxConfigurationCompleted: t.boolean("tax_configuration_completed").notNull().default(false),
		documentSeriesCompleted: t.boolean("document_series_completed").notNull().default(false),
		openingTrialBalanceCompleted: t
			.boolean("opening_trial_balance_completed")
			.notNull()
			.default(false),
		branchSetupCompleted: t.boolean("branch_setup_completed").notNull().default(false),
		posTerminalsCompleted: t.boolean("pos_terminals_completed").notNull().default(false),
		productsServicesCompleted: t.boolean("products_services_completed").notNull().default(false),
		customersCompleted: t.boolean("customers_completed").notNull().default(false),
		usersRolesCompleted: t.boolean("users_roles_completed").notNull().default(false),
		status: setupCompletionStatusEnum("status").notNull().default("pending"),
		completedAt: t.timestamp("completed_at", { mode: "date" }),
		completedById: t.text("completed_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("setup_checklist_company_idx").on(t.companyId)]
)

export const branches = createTable(
	"branches",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		code: t.text("code").notNull(),
		name: t.text("name").notNull(),
		branchType: t.text("branch_type"),
		address: t.text("address").notNull(),
		rdoCode: t.text("rdo_code").notNull(),
		permitToUseNo: t.text("permit_to_use_no").notNull(),
		contactEmail: t.text("contact_email"),
		contactPhone: t.text("contact_phone"),
		notes: t.text("notes"),
		isHeadOffice: t.boolean("is_head_office").notNull().default(false),
		isActive: t.boolean("is_active").notNull().default(true),
		status: branchStatusEnum("status").notNull().default("active"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("branches_company_code_idx").on(t.companyId, t.code)]
)

export const posTerminals = createTable(
	"pos_terminals",
	t => ({
		id: t.serial("id").primaryKey(),
		branchId: t
			.integer("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "cascade" }),
		terminalCode: t.text("terminal_code").notNull(),
		machineIdentificationNo: t.text("machine_identification_no").notNull(),
		serialNo: t.text("serial_no").notNull(),
		model: t.text("model").notNull(),
		permitToUseNo: t.text("permit_to_use_no").notNull(),
		accreditationNo: t.text("accreditation_no").notNull(),
		softwareVersion: t.text("software_version").notNull().default("1.0.0"),
		sequencePrefix: t.text("sequence_prefix"),
		sequenceStart: t.integer("sequence_start"),
		sequenceEnd: t.integer("sequence_end"),
		sequenceNext: t.integer("sequence_next"),
		isOnline: t.boolean("is_online").notNull().default(true),
		isTrainingModeDisabled: t.boolean("is_training_mode_disabled").notNull().default(true),
		isActive: t.boolean("is_active").notNull().default(true),
		status: posTerminalStatusEnum("status").notNull().default("active"),
		notes: t.text("notes"),
		lastSyncedAt: t.timestamp("last_synced_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("pos_terminals_branch_code_idx").on(t.branchId, t.terminalCode),
		uniqueIndex("pos_terminals_min_idx").on(t.machineIdentificationNo),
		uniqueIndex("pos_terminals_serial_idx").on(t.serialNo),
	]
)

export const chartOfAccounts = createTable(
	"chart_of_accounts",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		accountCode: t.text("account_code").notNull(),
		accountName: t.text("account_name").notNull(),
		accountType: accountTypeEnum("account_type").notNull(),
		normalBalance: accountNormalBalanceEnum("normal_balance").notNull(),
		parentAccountId: t.integer("parent_account_id"),
		isPostingAccount: t.boolean("is_posting_account").notNull().default(true),
		isSystemRequired: t.boolean("is_system_required").notNull().default(false),
		isActive: t.boolean("is_active").notNull().default(true),
		// Null preserves the active/archived meaning of accounts created before status was stored.
		status: t.text("status"),
		accountNotes: t.text("account_notes"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("chart_company_code_idx").on(t.companyId, t.accountCode),
		index("chart_company_type_idx").on(t.companyId, t.accountType),
		check(
			"chart_of_accounts_status_allowed",
			sql`${t.status} IS NULL OR ${t.status} IN ('draft', 'active', 'for_review', 'archived')`
		),
	]
)

export const taxConfigurations = createTable(
	"tax_configurations",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		code: t.text("code").notNull(),
		name: t.text("name").notNull(),
		taxType: taxTypeEnum("tax_type").notNull(),
		rate: t.numeric("rate", { precision: 7, scale: 4 }).notNull().default("0"),
		outputVatAccountId: t.integer("output_vat_account_id").references(() => chartOfAccounts.id),
		isDefault: t.boolean("is_default").notNull().default(false),
		isActive: t.boolean("is_active").notNull().default(true),
		// Legacy rows retain their boolean active/archived state until explicitly edited.
		status: t.text("status"),
		effectiveFrom: t.timestamp("effective_from", { mode: "date" }).defaultNow().notNull(),
		effectiveTo: t.timestamp("effective_to", { mode: "date" }),
		discountVatRule: t.text("discount_vat_rule"),
		taxNotes: t.text("tax_notes"),
		// Verified BIR Payment Form 0605 mapping. These stay nullable so the
		// application can explicitly block automatic payment-form creation until an
		// authorized tax administrator configures them.
		birPaymentTaxTypeCode: t.text("bir_payment_tax_type_code"),
		birPaymentAtc: t.text("bir_payment_atc"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("tax_company_code_idx").on(t.companyId, t.code),
		check(
			"tax_configurations_status_allowed",
			sql`${t.status} IS NULL OR ${t.status} IN ('draft', 'active', 'for_review', 'archived')`
		),
	]
)

export const discountConfigurations = createTable(
	"discount_configurations",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		discountType: discountTypeEnum("discount_type").notNull(),
		name: t.text("name").notNull(),
		rate: t.numeric("rate", { precision: 7, scale: 4 }).notNull().default("0"),
		requiresIdNumber: t.boolean("requires_id_number").notNull().default(true),
		requiresSignature: t.boolean("requires_signature").notNull().default(true),
		isVatExempt: t.boolean("is_vat_exempt").notNull().default(false),
		discountAccountId: t.integer("discount_account_id").references(() => chartOfAccounts.id),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("discount_company_type_idx").on(t.companyId, t.discountType)]
)

export const productsServices = createTable(
	"products_services",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		sku: t.text("sku").notNull(),
		barcode: t.text("barcode").notNull(),
		name: t.text("name").notNull(),
		description: t.text("description").notNull(),
		type: productTypeEnum("type").notNull(),
		unit: t.text("unit").notNull().default("each"),
		unitPrice: t.numeric("unit_price", { precision: 16, scale: 2 }).notNull().default("0"),
		cost: t.numeric("cost", { precision: 16, scale: 2 }).notNull().default("0"),
		taxConfigId: t.integer("tax_config_id").references(() => taxConfigurations.id),
		vatInclusive: t.boolean("vat_inclusive").notNull().default(true),
		salesAccountId: t.integer("sales_account_id").references(() => chartOfAccounts.id),
		inventoryAccountId: t.integer("inventory_account_id").references(() => chartOfAccounts.id),
		cogsAccountId: t.integer("cogs_account_id").references(() => chartOfAccounts.id),
		discountable: t.boolean("discountable").notNull().default(true),
		/** Reviewed statutory item scope is independent of commercial discountability. */
		statutoryDiscountClassification: t
			.jsonb("statutory_discount_classification")
			.$type<StatutoryDiscountClassification>(),
		notes: t.text("notes"),
		status: productStatusEnum("status").notNull().default("active"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("products_company_sku_idx").on(t.companyId, t.sku),
		index("products_company_status_idx").on(t.companyId, t.status),
		check(
			"products_services_statutory_classification_object",
			sql`${t.statutoryDiscountClassification} IS NULL OR jsonb_typeof(${t.statutoryDiscountClassification}) = 'object'`
		),
	]
)

/** Dated physical counts preserve the quantity, cost, and control account used for valuation. */
export const productInventoryCounts = createTable(
	"product_inventory_counts",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		productServiceId: t
			.integer("product_service_id")
			.notNull()
			.references(() => productsServices.id, { onDelete: "restrict" }),
		countedOn: t.date("counted_on", { mode: "string" }).notNull(),
		quantity: t.numeric("quantity", { precision: 18, scale: 4 }).notNull(),
		unitCost: t.numeric("unit_cost", { precision: 16, scale: 2 }).notNull(),
		unit: t.text("unit").notNull(),
		inventoryAccountId: t
			.integer("inventory_account_id")
			.references(() => chartOfAccounts.id, { onDelete: "set null" }),
		inventoryAccountCode: t.text("inventory_account_code"),
		inventoryAccountName: t.text("inventory_account_name"),
		location: t.text("location").notNull().default(""),
		notes: t.text("notes").notNull().default(""),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("product_inventory_counts_company_product_date_idx").on(
			t.companyId,
			t.productServiceId,
			t.countedOn
		),
		index("product_inventory_counts_company_date_idx").on(t.companyId, t.countedOn),
		check(
			"product_inventory_counts_quantity_nonnegative",
			sql`${t.quantity} >= 0 AND ${t.quantity} <> 'NaN'::numeric`
		),
		check(
			"product_inventory_counts_unit_cost_nonnegative",
			sql`${t.unitCost} >= 0 AND ${t.unitCost} <> 'NaN'::numeric`
		),
	]
)

export const customers = createTable(
	"customers",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		customerNo: t.text("customer_no").notNull(),
		type: customerTypeEnum("type").notNull().default("individual"),
		name: t.text("name").notNull(),
		tin: t.text("tin").notNull(),
		email: t.text("email").notNull(),
		phone: t.text("phone").notNull(),
		address: t.text("address").notNull(),
		creditLimit: t.numeric("credit_limit", { precision: 16, scale: 2 }).notNull().default("0"),
		arStatus: customerArStatusEnum("ar_status").notNull().default("cash_only"),
		isProtected: t.boolean("is_protected").notNull().default(false),
		isActive: t.boolean("is_active").notNull().default(true),
		status: t.text("status"),
		notes: t.text("notes"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("customers_company_no_idx").on(t.companyId, t.customerNo),
		check(
			"customers_status_allowed",
			sql`${t.status} IS NULL OR ${t.status} IN ('draft', 'active', 'for_review', 'archived')`
		),
	]
)

export const receiptSequences = createTable(
	"receipt_sequences",
	t => ({
		id: t.serial("id").primaryKey(),
		terminalId: t
			.integer("terminal_id")
			.notNull()
			.references(() => posTerminals.id, { onDelete: "cascade" }),
		documentType: t.text("document_type").notNull(),
		prefix: t.text("prefix").notNull(),
		startNo: t.integer("start_no").notNull().default(1),
		nextNo: t.integer("next_no").notNull().default(1),
		endNo: t.integer("end_no").notNull(),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("receipt_seq_terminal_type_idx").on(t.terminalId, t.documentType)]
)

// Document series: BIR-compliant ATP/PTU invoice number range management.
// Supersedes receipt_sequences as the source of truth for serial number ranges.
// Each active primary series controls one document type for the company.
export const documentSeries = createTable(
	"document_series",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "set null" }),
		documentType: seriesDocTypeEnum("document_type").notNull(),
		documentTitle: t.text("document_title"),
		prefix: t.text("prefix").notNull(),
		startNo: t.bigint("start_no", { mode: "number" }).notNull().default(1),
		nextNo: t.bigint("next_no", { mode: "number" }).notNull().default(1),
		endNo: t.bigint("end_no", { mode: "number" }).notNull(),
		atpNo: t.text("atp_no"),
		atpIssuedAt: t.date("atp_issued_at"),
		looseLeafPermitNo: t.text("loose_leaf_permit_no"),
		looseLeafPermitIssuedAt: t.date("loose_leaf_permit_issued_at"),
		ptuNo: t.text("ptu_no"),
		dateIssued: t.date("date_issued"),
		isVat: t.boolean("is_vat").notNull().default(true),
		isPrimary: t.boolean("is_primary").notNull().default(true),
		status: documentSeriesStatusEnum("status").notNull().default("active"),
		isActive: t.boolean("is_active").notNull().default(true),
		notes: t.text("notes"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("doc_series_company_type_primary_active_uidx")
			.on(t.companyId, t.documentType)
			.where(sql`is_active = true AND is_primary = true`),
		index("doc_series_company_idx").on(t.companyId),
		index("doc_series_terminal_idx").on(t.terminalId),
		index("doc_series_status_idx").on(t.status),
		check(
			"document_series_loose_leaf_date_requires_permit",
			sql`${t.looseLeafPermitIssuedAt} IS NULL OR NULLIF(btrim(${t.looseLeafPermitNo}), '') IS NOT NULL`
		),
		check(
			"document_series_atp_date_requires_number",
			sql`${t.atpIssuedAt} IS NULL OR NULLIF(btrim(${t.atpNo}), '') IS NOT NULL`
		),
	]
)

export const branchDocumentSeries = createTable(
	"branch_document_series",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").notNull(),
		branchCode: t.text("branch_code").notNull(),
		documentType: t.text("document_type").notNull(),
		prefix: t.text("prefix").notNull().default(""),
		startNo: t.bigint("start_no", { mode: "number" }).notNull(),
		nextNo: t.bigint("next_no", { mode: "number" }).notNull(),
		endNo: t.bigint("end_no", { mode: "number" }).notNull(),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("branch_document_series_active_uidx")
			.on(t.companyId, t.branchCode, t.documentType)
			.where(sql`is_active = true`),
	]
)

export const offlineNumberBlocks = createTable("offline_number_blocks", t => ({
	id: t.serial("id").primaryKey(),
	companyId: t.text("company_id").notNull(),
	branchCode: t.text("branch_code").notNull().default("00000"),
	deviceId: t.text("device_id").notNull(),
	documentType: t.text("document_type").notNull(),
	prefix: t.text("prefix").notNull().default(""),
	startNo: t.bigint("start_no", { mode: "number" }).notNull(),
	endNo: t.bigint("end_no", { mode: "number" }).notNull(),
	nextNo: t.bigint("next_no", { mode: "number" }).notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
}))

export const offlineNumberUsage = createTable(
	"offline_number_usage",
	t => ({
		id: t.serial("id").primaryKey(),
		blockId: t.integer("block_id").notNull(),
		numberValue: t.bigint("number_value", { mode: "number" }).notNull(),
		status: t.text("status").notNull(),
		salesInvoiceId: t.integer("sales_invoice_id"),
	}),
	t => [uniqueIndex("offline_number_usage_block_number_uidx").on(t.blockId, t.numberValue)]
)

export const buyerInvoiceLinks = createTable(
	"buyer_invoice_links",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").notNull(),
		salesInvoiceId: t.integer("sales_invoice_id").notNull(),
		tokenHash: t.text("token_hash").notNull(),
		expiresAt: t.timestamp("expires_at", { mode: "date" }).notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("buyer_invoice_links_token_hash_uidx").on(t.tokenHash)]
)

export const invoiceDeliveryEvents = createTable("invoice_delivery_events", t => ({
	id: t.serial("id").primaryKey(),
	companyId: t.text("company_id").notNull(),
	salesInvoiceId: t.integer("sales_invoice_id").notNull(),
	status: t.text("status").notNull(),
	occurredAt: t.timestamp("occurred_at", { mode: "date" }).defaultNow().notNull(),
}))

export const receiptTemplates = createTable(
	"receipt_templates",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		templateType: receiptTemplateTypeEnum("template_type").notNull().default("vat_invoice"),
		brandName: t.text("brand_name").notNull().default("Quanby"),
		brandSubtitle: t.text("brand_subtitle").notNull().default("POS + Accounting"),
		logoUrl: t.text("logo_url"),
		logoAlt: t.text("logo_alt"),
		sellerRegisteredName: t.text("seller_registered_name"),
		sellerTin: t.text("seller_tin"),
		sellerAddress: t.text("seller_address"),
		documentTitle: t.text("document_title").notNull().default("Invoice"),
		accentColor: t.text("accent_color").notNull().default("#1da1f2"),
		footerHtml: t
			.text("footer_html")
			.notNull()
			.default(
				"<p>This invoice is system-generated and recorded in the accounting ledger. Keep this copy for audit and BIR compliance.</p>"
			),
		showVatBreakdown: t.boolean("show_vat_breakdown").notNull().default(true),
		showDraftBadge: t.boolean("show_draft_badge").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("receipt_templates_company_type_idx").on(t.companyId, t.templateType)]
)

// ============================================================================
// SALES, PAYMENTS, AND DOCUMENT CONTROLS
// ============================================================================

export const salesInvoices = createTable(
	"sales_invoice",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "restrict" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "restrict" }),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "restrict" }),
		customerId: t.integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
		cashierId: t.text("cashier_id").references(() => users.id, { onDelete: "set null" }),
		recordOrigin: t.text("record_origin").notNull().default("system_issued"),
		sourceReference: t.text("source_reference"),
		sourceCustomerName: t.text("source_customer_name"),
		sourceCustomerTin: t.text("source_customer_tin"),
		sourceCustomerAddress: t.text("source_customer_address"),
		evidenceType: t.text("evidence_type"),
		historicalFactsConfirmed: t.boolean("historical_facts_confirmed").notNull().default(false),
		historicalReceivableConfirmed: t
			.boolean("historical_receivable_confirmed")
			.notNull()
			.default(false),
		documentNumberKey: t.text("document_number_key"),
		receiptNo: t.text("receipt_no").notNull(),
		invoiceNo: t.text("invoice_no"),
		documentType: seriesDocTypeEnum("document_type").notNull().default("sales_invoice"),
		transactionNo: t.text("transaction_no").notNull().unique(),
		/** Device draft provenance; never replaces the server-assigned invoice number. */
		offlineReference: t.text("offline_reference"),
		offlineCreatedAt: t.timestamp("offline_created_at", { mode: "date", withTimezone: true }),
		/** Registration captured with the invoice; null only for legacy rows. */
		sellerVatRegistrationType: businessTaxRegimeEnum("seller_vat_registration_type"),
		transactionDate: t.timestamp("transaction_date", { mode: "date" }).defaultNow().notNull(),
		dueDate: t.timestamp("due_date", { mode: "date" }),
		salesType: salesTypeEnum("sales_type").notNull().default("cash"),
		businessStyle: t.text("business_style"),
		terms: t.text("terms"),
		oscaPwdIdNo: t.text("osca_pwd_id_no"),
		/** Identity metadata only; does not activate a discount or VAT exemption. */
		beneficiaryIdType: t.text("beneficiary_id_type").$type<BeneficiaryIdType>(),
		beneficiaryIdNo: t.text("beneficiary_id_no"),
		/** Server-captured calculation evidence; null for legacy or non-statutory invoices. */
		statutoryDiscountBreakdown: t
			.jsonb("statutory_discount_breakdown")
			.$type<StatutoryDiscountBreakdownRow[]>(),
		statutoryBenefitVerification: t
			.jsonb("statutory_benefit_verification")
			.$type<RecordedStatutoryBenefitVerification>(),
		discountBeneficiaryName: t.text("discount_beneficiary_name"),
		discountBeneficiaryAddress: t.text("discount_beneficiary_address"),
		cardholderSignature: t.text("cardholder_signature"),
		status: transactionStatusEnum("status").notNull().default("draft"),
		notes: t.text("notes"),
		grossAmount: t.numeric("gross_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		discountAmount: t
			.numeric("discount_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		vatableAmount: t.numeric("vatable_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		vatExemptAmount: t
			.numeric("vat_exempt_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		zeroRatedAmount: t
			.numeric("zero_rated_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		outputVatAmount: t
			.numeric("output_vat_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		netAmount: t.numeric("net_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		scPwdDiscount: t.numeric("sc_pwd_discount", { precision: 16, scale: 2 }).notNull().default("0"),
		withholdingTax: t
			.numeric("withholding_tax", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		withholdingTaxAllocation: t
			.jsonb("withholding_tax_allocation")
			.$type<WithholdingTaxAllocation>(),
		additionalVat: t.numeric("additional_vat", { precision: 16, scale: 2 }).notNull().default("0"),
		amountPaid: t.numeric("amount_paid", { precision: 16, scale: 2 }).notNull().default("0"),
		balanceDue: t.numeric("balance_due", { precision: 16, scale: 2 }).notNull().default("0"),
		canonicalJournalEntryId: t.integer("canonical_journal_entry_id"),
		offlineId: t.text("offline_id"),
		postedAt: t.timestamp("posted_at", { mode: "date" }),
		printedAt: t.timestamp("printed_at", { mode: "date" }),
		qlegalRequestHash: t.text("qlegal_request_hash"),
		pdfStorageKey: t.text("pdf_storage_key"),
		pdfSha256: t.text("pdf_sha256"),
		pdfGeneratedAt: t.timestamp("pdf_generated_at", { mode: "date" }),
		// Set when a Z reading closes the business day; locks the record from ordinary edits.
		zReadingId: t.integer("z_reading_id"),
		lockedAt: t.timestamp("locked_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("sales_receipt_company_idx").on(t.companyId, t.receiptNo),
		uniqueIndex("sales_document_number_key_idx").on(
			t.companyId,
			t.documentType,
			t.documentNumberKey
		),
		index("sales_legacy_document_lookup_idx").on(
			t.companyId,
			sql`accounting_document_number_key(coalesce(nullif(btrim(${t.invoiceNo}), ''), ${t.receiptNo}))`
		),
		index("sales_branch_date_idx").on(t.branchId, t.transactionDate),
		index("sales_terminal_status_idx").on(t.terminalId, t.status),
		index("sales_terminal_date_status_idx").on(t.terminalId, t.transactionDate, t.status),
		uniqueIndex("sales_invoice_company_offline_reference_unique").on(
			t.companyId,
			t.offlineReference
		),
		check(
			"sales_invoice_offline_reference_pair_valid",
			sql`(${t.offlineReference} IS NULL AND ${t.offlineCreatedAt} IS NULL) OR (
				${t.offlineReference} IS NOT NULL
				AND ${t.offlineCreatedAt} IS NOT NULL
				AND ${t.offlineReference} ~ '^OFF-[0-9]{8}-[0-9]{9}-[0-9A-F]{32}$'
				AND isfinite(${t.offlineCreatedAt})
			)`
		),
		check(
			"sales_invoice_beneficiary_id_pair_valid",
			sql`(${t.beneficiaryIdType} IS NULL AND ${t.beneficiaryIdNo} IS NULL) OR (
				${t.beneficiaryIdType} IS NOT NULL
				AND ${t.beneficiaryIdType} IN ('senior_citizen', 'pwd', 'national_athlete_coach', 'solo_parent', 'medal_of_valor_awardee', 'medal_of_valor_dependent')
				AND ${t.beneficiaryIdNo} IS NOT NULL
				AND length(btrim(${t.beneficiaryIdNo})) BETWEEN 1 AND 120
				AND ${t.beneficiaryIdNo} = btrim(${t.beneficiaryIdNo})
				AND ${t.beneficiaryIdNo} !~ '^[[:space:]]|[[:space:]]$'
			)`
		),
		check(
			"sales_invoice_statutory_discount_breakdown_array",
			sql`${t.statutoryDiscountBreakdown} IS NULL OR jsonb_typeof(${t.statutoryDiscountBreakdown}) = 'array'`
		),
		check(
			"sales_invoice_statutory_verification_object",
			sql`${t.statutoryBenefitVerification} IS NULL OR jsonb_typeof(${t.statutoryBenefitVerification}) = 'object'`
		),
		check(
			"sales_invoice_withholding_allocation_object",
			sql`${t.withholdingTaxAllocation} IS NULL OR jsonb_typeof(${t.withholdingTaxAllocation}) = 'object'`
		),
	]
)

export const salesInvoiceLines = createTable(
	"sales_invoice_line",
	t => ({
		id: t.serial("id").primaryKey(),
		salesInvoiceId: t
			.integer("sales_invoice_id")
			.notNull()
			.references(() => salesInvoices.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull(),
		excludeFromStatutoryBenefit: t
			.boolean("exclude_from_statutory_benefit")
			.notNull()
			.default(false),
		// Filing classification is explicitly assigned; it is separate from the
		// invoice's VAT treatment and never inferred from a similar tax rate.
		filingTaxTypeId: t.integer("filing_tax_type_id").references(() => taxTypes.id, {
			onDelete: "restrict",
		}),
		filingAccountCode: t.text("filing_account_code"),
		productServiceId: t
			.integer("product_service_id")
			.references(() => productsServices.id, { onDelete: "set null" }),
		unit: t.text("unit").notNull().default("unit"),
		description: t.text("description").notNull(),
		quantity: t.numeric("quantity", { precision: 14, scale: 4 }).notNull().default("1"),
		unitPrice: t.numeric("unit_price", { precision: 16, scale: 2 }).notNull().default("0"),
		vatInclusive: t.boolean("vat_inclusive").notNull().default(true),
		grossAmount: t.numeric("gross_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		discountAmount: t
			.numeric("discount_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		taxConfigId: t.integer("tax_config_id").references(() => taxConfigurations.id),
		/** Treatment captured when saved, independent of later configuration edits. */
		taxType: taxTypeEnum("tax_type"),
		outputVatAmount: t
			.numeric("output_vat_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		netAmount: t.numeric("net_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("sales_lines_invoice_line_idx").on(t.salesInvoiceId, t.lineNo),
		index("sales_lines_product_idx").on(t.productServiceId),
	]
)

export const eisSubmissions = createTable(
	"eis_submissions",
	t => ({
		id: t.uuid("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "restrict" }),
		/** Retained immutable source identity, including after an authorized operational deletion. */
		invoiceId: t.integer("invoice_id").notNull(),
		documentNo: t.text("document_no").notNull(),
		eventType: t.text("event_type").notNull().default("invoice_posted"),
		environment: t.text("environment").notNull().default("certification"),
		snapshot: t.jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
		payloadHash: t.text("payload_hash").notNull(),
		documentUids: t.jsonb("document_uids").$type<string[]>(),
		status: t.text("status").notNull().default("queued"),
		attemptCount: t.integer("attempt_count").notNull().default(0),
		retryCount: t.integer("retry_count").notNull().default(0),
		submitId: t.text("submit_id"),
		reconcileRequired: t.boolean("reconcile_required").notNull().default(false),
		nextRetryAt: t.timestamp("next_retry_at", { withTimezone: true, mode: "date" }).defaultNow(),
		leaseToken: t.uuid("lease_token"),
		leaseUntil: t.timestamp("lease_until", { withTimezone: true, mode: "date" }),
		submittedAt: t.timestamp("submitted_at", { withTimezone: true, mode: "date" }),
		reconciliationStartedAt: t.timestamp("reconciliation_started_at", {
			withTimezone: true,
			mode: "date",
		}),
		acceptedAt: t.timestamp("accepted_at", { withTimezone: true, mode: "date" }),
		remoteReference: t.text("remote_reference"),
		lastError: t.text("last_error"),
		createdAt: t
			.timestamp("created_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
		updatedAt: t
			.timestamp("updated_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
	}),
	t => [
		uniqueIndex("eis_submissions_event_unique").on(
			t.companyId,
			t.invoiceId,
			t.eventType,
			t.environment
		),
		uniqueIndex("eis_submissions_submit_id_unique").on(t.environment, t.submitId),
		index("eis_submissions_company_invoice_idx").on(t.companyId, t.invoiceId, t.createdAt),
		index("eis_submissions_pending_idx")
			.on(t.nextRetryAt, t.createdAt)
			.where(sql`${t.status} IN ('queued','retry','awaiting_result','sending')`),
		check("eis_submissions_event_type_check", sql`${t.eventType} = 'invoice_posted'`),
		check("eis_submissions_environment_check", sql`${t.environment} = 'certification'`),
		check("eis_submissions_snapshot_check", sql`jsonb_typeof(${t.snapshot}) = 'object'`),
		check("eis_submissions_payload_hash_check", sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
		check(
			"eis_submissions_document_uids_check",
			sql`${t.documentUids} IS NULL OR (jsonb_typeof(${t.documentUids})='array' AND jsonb_array_length(${t.documentUids}) BETWEEN 1 AND 100)`
		),
		check(
			"eis_submissions_status_check",
			sql`${t.status} IN ('queued','configuration_required','sending','awaiting_result','retry','accepted','rejected','needs_review')`
		),
		check("eis_submissions_attempt_count_check", sql`${t.attemptCount} >= 0`),
		check("eis_submissions_retry_count_check", sql`${t.retryCount} >= 0`),
		check(
			"eis_submissions_submit_id_check",
			sql`${t.submitId} ~ '^[A-Za-z0-9]{8}-[0-9]{8}-[a-f0-9]{12}$'`
		),
		check(
			"eis_submissions_last_error_check",
			sql`${t.lastError} IS NULL OR ${t.lastError} ~ '^[A-Z][A-Z0-9_]{0,79}$'`
		),
		check(
			"eis_submissions_lease_pair",
			sql`(${t.status} = 'sending' AND ${t.leaseToken} IS NOT NULL AND ${t.leaseUntil} IS NOT NULL) OR (${t.status} <> 'sending' AND ${t.leaseToken} IS NULL AND ${t.leaseUntil} IS NULL)`
		),
		check(
			"eis_submissions_reconcile_id",
			sql`NOT ${t.reconcileRequired} OR ${t.submitId} IS NOT NULL`
		),
		check(
			"eis_submissions_accepted_evidence",
			sql`${t.status} <> 'accepted' OR (${t.submitId} IS NOT NULL AND ${t.acceptedAt} IS NOT NULL)`
		),
	]
)

export const eisDocumentUids = createTable(
	"eis_document_uids",
	t => ({
		invoiceUid: t.text("invoice_uid").primaryKey(),
		// An unowned reservation represents conflicting legacy evidence.
		submissionId: t
			.uuid("submission_id")
			.references(() => eisSubmissions.id, { onDelete: "restrict" }),
		assignedAt: t
			.timestamp("assigned_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
	}),
	t => [
		index("eis_document_uids_submission_idx").on(t.submissionId),
		check("eis_document_uid_format", sql`${t.invoiceUid} ~ '^[0-9]{8}[A-Za-z0-9]{16}$'`),
	]
)

export const eisSubmissionAttempts = createTable(
	"eis_submission_attempts",
	t => ({
		id: t.uuid("id").primaryKey(),
		submissionId: t
			.uuid("submission_id")
			.notNull()
			.references(() => eisSubmissions.id, { onDelete: "restrict" }),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "restrict" }),
		action: t.text("action").notNull(),
		attemptNo: t.integer("attempt_no").notNull(),
		status: t.text("status").notNull(),
		httpStatus: t.integer("http_status"),
		code: t.text("code"),
		acknowledgmentId: t.text("acknowledgment_id"),
		acknowledgedAt: t.timestamp("acknowledged_at", { withTimezone: true, mode: "date" }),
		providerRespondedAt: t.timestamp("provider_responded_at", { withTimezone: true, mode: "date" }),
		rejectionMessage: t.text("rejection_message"),
		documentResults: t
			.jsonb("document_results")
			.$type<Array<{ invoiceUid: string; status: "accepted" | "rejected"; code: string }>>()
			.notNull()
			.default([]),
		startedAt: t.timestamp("started_at", { withTimezone: true, mode: "date" }).notNull(),
		completedAt: t.timestamp("completed_at", { withTimezone: true, mode: "date" }),
	}),
	t => [
		uniqueIndex("eis_attempts_start_unique")
			.on(t.submissionId, t.attemptNo)
			.where(sql`${t.status} = 'started'`),
		uniqueIndex("eis_attempts_completion_unique")
			.on(t.submissionId, t.attemptNo)
			.where(sql`${t.status} <> 'started'`),
		index("eis_attempts_company_submission_idx").on(t.companyId, t.submissionId, t.attemptNo),
		check("eis_submission_attempts_action_check", sql`${t.action} IN ('submit','inquiry')`),
		check("eis_submission_attempts_attempt_no_check", sql`${t.attemptNo} > 0`),
		check(
			"eis_submission_attempts_status_check",
			sql`${t.status} IN ('started','configuration_required','awaiting_result','retry','accepted','rejected','needs_review')`
		),
		check("eis_submission_attempts_http_status_check", sql`${t.httpStatus} BETWEEN 100 AND 599`),
		check(
			"eis_submission_attempts_code_check",
			sql`${t.code} IS NULL OR ${t.code} ~ '^[A-Z][A-Z0-9_]{0,79}$'`
		),
		check(
			"eis_submission_attempts_check",
			sql`(${t.status} = 'started' AND ${t.completedAt} IS NULL) OR (${t.status} <> 'started' AND ${t.completedAt} IS NOT NULL)`
		),
		check(
			"eis_attempts_document_results_array",
			sql`jsonb_typeof(${t.documentResults})='array' AND jsonb_array_length(${t.documentResults})<=100`
		),
		check(
			"eis_attempts_acknowledgment_check",
			sql`(${t.acknowledgmentId} IS NULL AND ${t.acknowledgedAt} IS NULL) OR
				(${t.acknowledgmentId} ~ '^BIR-[A-Za-z0-9-]{1,120}$' AND ${t.acknowledgmentId} IS NOT NULL AND ${t.acknowledgedAt} IS NOT NULL)`
		),
	]
)

export const eisDispatchEvents = createTable("eis_dispatch_events", t => ({
	attemptId: t
		.uuid("attempt_id")
		.primaryKey()
		.references(() => eisSubmissionAttempts.id, { onDelete: "restrict" }),
	isRetransmission: t.boolean("is_retransmission").notNull(),
	preparedAt: t.timestamp("prepared_at", { withTimezone: true, mode: "date" }).notNull(),
}))

export const operationsReportFilings = createTable(
	"operations_report_filings",
	t => ({
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "restrict" }),
		id: t.uuid("id").notNull(),
		requestId: t.uuid("request_id").notNull(),
		periodFrom: t.date("period_from").notNull(),
		periodTo: t.date("period_to").notNull(),
		generatedAt: t.timestamp("generated_at", { withTimezone: true }).notNull(),
		generatedBy: t.text("generated_by").notNull(),
		payload: t.text("payload").notNull(),
		sha256: t.text("sha256").notNull(),
		financialSustainabilityReference: t.text("financial_sustainability_reference"),
	}),
	t => [
		primaryKey({ columns: [t.companyId, t.id], name: "operations_report_filings_pk" }),
		uniqueIndex("operations_report_filing_request_idx").on(t.companyId, t.requestId),
		index("operations_report_filing_period_idx").on(
			t.companyId,
			t.periodFrom,
			t.periodTo,
			t.generatedAt,
			t.id
		),
		check(
			"operations_report_filing_period_check",
			sql`${t.periodTo} - ${t.periodFrom} BETWEEN 0 AND 365`
		),
		check(
			"operations_report_filing_payload_check",
			sql`octet_length(${t.payload}) BETWEEN 1 AND 262144`
		),
		check("operations_report_filing_sha256_check", sql`${t.sha256} ~ '^[a-f0-9]{64}$'`),
		check(
			"operations_report_filing_supporting_ref_check",
			sql`${t.financialSustainabilityReference} IS NULL OR ${t.financialSustainabilityReference} ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'`
		),
	]
).enableRLS()

export const operationsReportFilingReceipts = createTable(
	"operations_report_filing_receipts",
	t => ({
		companyId: t.text("company_id").notNull(),
		filingId: t.uuid("filing_id").notNull(),
		channel: t.text("channel").notNull(),
		receiptReference: t.text("receipt_reference").notNull(),
		evidenceReference: t.text("evidence_reference").notNull(),
		submittedAt: t.timestamp("submitted_at", { withTimezone: true }).notNull(),
		recordedAt: t.timestamp("recorded_at", { withTimezone: true }).notNull(),
		recordedBy: t.text("recorded_by").notNull(),
	}),
	t => [
		primaryKey({
			columns: [t.companyId, t.filingId],
			name: "operations_report_filing_receipts_pk",
		}),
		foreignKey({
			name: "operations_report_filing_receipt_filing_fk",
			columns: [t.companyId, t.filingId],
			foreignColumns: [operationsReportFilings.companyId, operationsReportFilings.id],
		}).onDelete("restrict"),
		check(
			"operations_report_receipt_channel_check",
			sql`char_length(btrim(${t.channel})) BETWEEN 1 AND 80`
		),
		check(
			"operations_report_receipt_reference_check",
			sql`char_length(${t.receiptReference}) <= 128 AND ${t.receiptReference} ~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]*$'`
		),
		check(
			"operations_report_receipt_evidence_check",
			sql`${t.evidenceReference} ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'`
		),
		check("operations_report_receipt_chronology_check", sql`${t.submittedAt} <= ${t.recordedAt}`),
	]
).enableRLS()

export const operationsReportFilingDeliveries = createTable(
	"operations_report_filing_deliveries",
	t => ({
		companyId: t.text("company_id").notNull(),
		filingId: t.uuid("filing_id").notNull(),
		publishedAt: t
			.timestamp("published_at", { withTimezone: true })
			.notNull()
			.default(sql`clock_timestamp()`),
		publishedBy: t.text("published_by").notNull(),
	}),
	t => [
		primaryKey({
			columns: [t.companyId, t.filingId],
			name: "operations_report_filing_deliveries_pk",
		}),
		foreignKey({
			name: "operations_report_delivery_filing_fk",
			columns: [t.companyId, t.filingId],
			foreignColumns: [operationsReportFilings.companyId, operationsReportFilings.id],
		}).onDelete("restrict"),
	]
).enableRLS()

export const operationsReportFilingAcknowledgments = createTable(
	"operations_report_filing_acknowledgments",
	t => ({
		companyId: t.text("company_id").notNull(),
		filingId: t.uuid("filing_id").notNull(),
		officerId: t.text("officer_id").notNull(),
		acknowledgedAt: t
			.timestamp("acknowledged_at", { withTimezone: true })
			.notNull()
			.default(sql`clock_timestamp()`),
	}),
	t => [
		primaryKey({
			columns: [t.companyId, t.filingId, t.officerId],
			name: "operations_report_filing_acknowledgments_pk",
		}),
		foreignKey({
			name: "operations_report_acknowledgment_delivery_fk",
			columns: [t.companyId, t.filingId],
			foreignColumns: [
				operationsReportFilingDeliveries.companyId,
				operationsReportFilingDeliveries.filingId,
			],
		}).onDelete("restrict"),
	]
).enableRLS()

export const salesDiscounts = createTable(
	"sales_discounts",
	t => ({
		id: t.serial("id").primaryKey(),
		salesInvoiceId: t
			.integer("sales_invoice_id")
			.notNull()
			.references(() => salesInvoices.id, { onDelete: "cascade" }),
		discountConfigId: t.integer("discount_config_id").references(() => discountConfigurations.id),
		discountType: discountTypeEnum("discount_type").notNull(),
		beneficiaryName: t.text("beneficiary_name"),
		beneficiaryIdNo: t.text("beneficiary_id_no"),
		// Statutory-benefit evidence is retained with the discount so reports can
		// reproduce the eligibility evidence used when the sale was posted.
		beneficiaryEvidence: t.text("beneficiary_evidence"),
		discountBasis: t.text("discount_basis"),
		referenceNo: t.text("reference_no"),
		notes: t.text("notes"),
		rate: t.numeric("rate", { precision: 7, scale: 4 }).notNull().default("0"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		vatImpactAmount: t
			.numeric("vat_impact_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		canonicalJournalEntryId: t.integer("canonical_journal_entry_id"),
		reversalOfId: t.integer("reversal_of_id"),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("sales_discounts_invoice_idx").on(t.salesInvoiceId)]
)

export const salesPayments = createTable(
	"sales_payments",
	t => ({
		id: t.serial("id").primaryKey(),
		salesInvoiceId: t
			.integer("sales_invoice_id")
			.references(() => salesInvoices.id, { onDelete: "cascade" }),
		paymentMethod: paymentMethodEnum("payment_method").notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull(),
		referenceNo: t.text("reference_no"),
		cardType: t.text("card_type"),
		bankName: t.text("bank_name"),
		ewalletProvider: t.text("ewallet_provider"),
		status: paymentPostingStatusEnum("status").notNull().default("posted"),
		canonicalJournalEntryId: t.integer("canonical_journal_entry_id"),
		reversalJournalEntryId: t.integer("reversal_journal_entry_id"),
		receivedById: t.text("received_by_id").references(() => users.id, { onDelete: "set null" }),
		receivedAt: t.timestamp("received_at", { mode: "date" }).defaultNow().notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("sales_payments_invoice_idx").on(t.salesInvoiceId),
		index("sales_payments_method_idx").on(t.paymentMethod),
	]
)

// Immutable transaction snapshots with a durable PDF delivery outbox.
const transactionDocumentBytes = customType<{ data: Buffer; driverData: Buffer }>({
	dataType: () => "bytea",
})
export const transactionDocuments = createTable(
	"transaction_documents",
	t => ({
		id: t.uuid("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "restrict" }),
		// Snapshot provenance survives an explicitly authorized source deletion.
		// The document's immutable trigger still protects these original IDs.
		invoiceId: t.integer("invoice_id").notNull(),
		paymentId: t.integer("payment_id"),
		kind: t.text("kind").notNull(),
		event: t.text("event").notNull(),
		documentNumber: t.text("document_number").notNull(),
		storageKey: t.text("storage_key").notNull().unique("transaction_documents_storage_key_key"),
		snapshot: t.jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
		actorId: t.text("actor_id"),
		status: t.text("status").notNull().default("pending"),
		attempts: t.integer("attempts").notNull().default(0),
		nextAttemptAt: t
			.timestamp("next_attempt_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
		leaseToken: t.uuid("lease_token"),
		leaseUntil: t.timestamp("lease_until", { withTimezone: true, mode: "date" }),
		pdfBytes: transactionDocumentBytes("pdf_bytes"),
		pdfSha256: t.text("pdf_sha256"),
		byteSize: t.integer("byte_size"),
		lastErrorCode: t.text("last_error_code"),
		createdAt: t
			.timestamp("created_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
		readyAt: t.timestamp("ready_at", { withTimezone: true, mode: "date" }),
	}),
	t => [
		index("transaction_documents_invoice_idx").on(t.companyId, t.invoiceId, t.createdAt),
		uniqueIndex("transaction_documents_payment_kind_idx").on(t.paymentId, t.kind),
		index("transaction_documents_pending_idx")
			.on(t.nextAttemptAt, t.createdAt)
			.where(sql`${t.status} <> 'ready'`),
		check(
			"transaction_documents_kind_check",
			sql`${t.kind} IN ('invoice','payment-receipt','refund-receipt')`
		),
		check(
			"transaction_documents_status_check",
			sql`${t.status} IN ('pending','processing','ready')`
		),
		check(
			"transaction_documents_identity_check",
			sql`(${t.kind} = 'invoice' AND ${t.paymentId} IS NULL) OR (${t.kind} <> 'invoice' AND ${t.paymentId} IS NOT NULL)`
		),
		check("transaction_documents_attempts_check", sql`${t.attempts} >= 0`),
		check(
			"transaction_documents_pdf_check",
			sql`(${t.pdfSha256} IS NULL AND ${t.byteSize} IS NULL AND ${t.pdfBytes} IS NULL) OR (${t.pdfSha256} IS NOT NULL AND ${t.byteSize} IS NOT NULL AND ${t.pdfSha256} ~ '^[a-f0-9]{64}$' AND ${t.byteSize} BETWEEN 1 AND 20971520 AND (${t.pdfBytes} IS NULL OR octet_length(${t.pdfBytes}) = ${t.byteSize}))`
		),
		check(
			"transaction_documents_ready_check",
			sql`${t.status} <> 'ready' OR (${t.readyAt} IS NOT NULL AND ${t.pdfSha256} IS NOT NULL AND ${t.byteSize} IS NOT NULL)`
		),
	]
)

export const voidTransactions = createTable(
	"void_transactions",
	t => ({
		id: t.serial("id").primaryKey(),
		salesInvoiceId: t
			.integer("sales_invoice_id")
			.notNull()
			.references(() => salesInvoices.id, { onDelete: "restrict" }),
		voidNo: t.text("void_no").notNull().unique(),
		reason: t.text("reason").notNull(),
		originalJournalEntryId: t.integer("original_journal_entry_id"),
		reversalJournalEntryId: t.integer("reversal_journal_entry_id"),
		requestedById: t.text("requested_by_id").references(() => users.id, { onDelete: "set null" }),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		voidedAt: t.timestamp("voided_at", { mode: "date" }).defaultNow().notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("void_sales_invoice_idx").on(t.salesInvoiceId)]
)

export const refundTransactions = createTable(
	"refund_transactions",
	t => ({
		id: t.serial("id").primaryKey(),
		salesInvoiceId: t
			.integer("sales_invoice_id")
			.notNull()
			.references(() => salesInvoices.id, { onDelete: "restrict" }),
		refundNo: t.text("refund_no").notNull().unique(),
		refundMethod: paymentMethodEnum("refund_method").notNull(),
		reason: t.text("reason").notNull(),
		refundAmount: t.numeric("refund_amount", { precision: 16, scale: 2 }).notNull(),
		outputVatAmount: t
			.numeric("output_vat_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		processedById: t.text("processed_by_id").references(() => users.id, { onDelete: "set null" }),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		reversalJournalEntryId: t.integer("reversal_journal_entry_id"),
		refundedAt: t.timestamp("refunded_at", { mode: "date" }).defaultNow().notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("refund_sales_invoice_idx").on(t.salesInvoiceId)]
)

export const salesReturns = createTable(
	"sales_returns",
	t => ({
		id: t.serial("id").primaryKey(),
		salesInvoiceId: t
			.integer("sales_invoice_id")
			.notNull()
			.references(() => salesInvoices.id, { onDelete: "restrict" }),
		salesInvoiceLineId: t
			.integer("sales_invoice_line_id")
			.references(() => salesInvoiceLines.id, { onDelete: "set null" }),
		returnNo: t.text("return_no").notNull().unique(),
		reason: t.text("reason").notNull(),
		quantitySold: t.numeric("quantity_sold", { precision: 14, scale: 4 }).notNull().default("0"),
		quantityReturned: t
			.numeric("quantity_returned", { precision: 14, scale: 4 })
			.notNull()
			.default("1"),
		itemCondition: salesReturnConditionEnum("item_condition").notNull().default("good"),
		restock: t.boolean("restock").notNull().default(true),
		returnAmount: t.numeric("return_amount", { precision: 16, scale: 2 }).notNull(),
		outputVatAmount: t
			.numeric("output_vat_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		linkedRefundId: t
			.integer("linked_refund_id")
			.references(() => refundTransactions.id, { onDelete: "set null" }),
		creditMemoRef: t.text("credit_memo_ref"),
		originalJournalEntryId: t.integer("original_journal_entry_id"),
		reversalJournalEntryId: t.integer("reversal_journal_entry_id"),
		notes: t.text("notes"),
		processedById: t.text("processed_by_id").references(() => users.id, { onDelete: "set null" }),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		returnedAt: t.timestamp("returned_at", { mode: "date" }).defaultNow().notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("returns_sales_invoice_idx").on(t.salesInvoiceId),
		index("returns_sales_invoice_line_idx").on(t.salesInvoiceLineId),
	]
)

/**
 * Immutable BIR evidence generated when a posted sales adjustment is recorded.
 * The source row remains the operational workflow record; this table preserves
 * the exact sale and adjustment values that were approved at posting time.
 */
export const adjustmentDocuments = createTable(
	"adjustment_documents",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "restrict" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "set null" }),
		documentNo: t.text("document_no").notNull(),
		seriesCode: t.text("series_code"),
		seriesNo: t.bigint("series_no", { mode: "number" }),
		seriesScope: t.text("series_scope"),
		documentType: adjustmentDocumentTypeEnum("document_type").notNull(),
		sourceModule: t.text("source_module").notNull(),
		sourceRecordId: t.text("source_record_id").notNull(),
		originalSalesInvoiceId: t
			.integer("original_sales_invoice_id")
			.notNull()
			.references(() => salesInvoices.id, { onDelete: "restrict" }),
		originalDocumentNo: t.text("original_document_no").notNull(),
		originalSnapshot: t.jsonb("original_snapshot").notNull(),
		adjustmentSnapshot: t.jsonb("adjustment_snapshot").notNull(),
		canonicalJournalEntryId: t.integer("canonical_journal_entry_id"),
		correctsAdjustmentDocumentId: t
			.integer("corrects_adjustment_document_id")
			.references((): AnyPgColumn => adjustmentDocuments.id, { onDelete: "restrict" }),
		issuedById: t.text("issued_by_id").references(() => users.id, { onDelete: "set null" }),
		issuedAt: t.timestamp("issued_at", { mode: "date" }).defaultNow().notNull(),
		lastPrintedAt: t.timestamp("last_printed_at", { mode: "date" }),
		lastExportedAt: t.timestamp("last_exported_at", { mode: "date" }),
		printCount: t.integer("print_count").notNull().default(0),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("adjustment_documents_source_unique").on(t.sourceModule, t.sourceRecordId),
		uniqueIndex("adjustment_documents_company_document_no_uidx").on(t.companyId, t.documentNo),
		uniqueIndex("adjustment_documents_series_uidx")
			.on(t.companyId, t.seriesScope, t.seriesCode, t.seriesNo)
			.where(
				sql`${t.seriesNo} IS NOT NULL AND ${t.seriesCode} IS NOT NULL AND ${t.seriesScope} IS NOT NULL`
			),
		index("adjustment_documents_company_issued_idx").on(t.companyId, t.issuedAt),
		index("adjustment_documents_original_invoice_idx").on(t.originalSalesInvoiceId),
	]
)

// ============================================================================
// BILLING AND COLLECTIONS
// ============================================================================

export const billingRecords = createTable(
	"billing_records",
	t => ({
		id: t.serial("id").primaryKey(),
		billNo: t.text("bill_no").notNull().unique(),
		payeeName: t.text("payee_name").notNull(),
		fundCode: t.text("fund_code").notNull(),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		amountCollected: t
			.numeric("amount_collected", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		dueDate: t.timestamp("due_date", { mode: "date" }),
		paymentReferenceNo: t.text("payment_reference_no"),
		status: t.text("status").notNull().default("Draft"),
		fiscalYear: t.text("fiscal_year"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("billing_records_status_idx").on(t.status),
		index("billing_records_due_date_idx").on(t.dueDate),
		index("billing_records_fund_code_idx").on(t.fundCode),
	]
)

export const billingRecordLines = createTable(
	"billing_record_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		billingRecordId: t
			.integer("billing_record_id")
			.notNull()
			.references(() => billingRecords.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		description: t.text("description").notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("billing_record_lines_record_idx").on(t.billingRecordId),
		index("billing_record_lines_record_line_idx").on(t.billingRecordId, t.lineNo),
	]
)

export const billingCollections = createTable(
	"billing_collections",
	t => ({
		id: t.serial("id").primaryKey(),
		billingRecordId: t
			.integer("billing_record_id")
			.notNull()
			.references(() => billingRecords.id, { onDelete: "cascade" }),
		collectionDate: t.timestamp("collection_date", { mode: "date" }),
		amountCollected: t
			.numeric("amount_collected", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		paymentMethod: t.text("payment_method"),
		receiptNo: t.text("receipt_no"),
		recordedById: t.text("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("billing_collections_record_idx").on(t.billingRecordId),
		index("billing_collections_date_idx").on(t.collectionDate),
	]
)

// ============================================================================
// FMIS FINANCE-CORE (TREASURY DEPENDENCIES)
// ============================================================================

export const lguFmsStatusEnum = pgEnum("lgu_fms_status", [
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
])
export const lguFmsQuarterEnum = pgEnum("lgu_fms_quarter", ["Q1", "Q2", "Q3", "Q4", "Full Year"])

export const treasuryTransactionTypeEnum = pgEnum("treasury_transaction_type", [
	"Deposit",
	"Withdrawal",
	"Transfer",
	"Bank Charge",
	"Interest",
	"Fund Release",
	"POS Deposit",
	"AP Payment",
	"AR Collection",
	"Adjustment",
])
export const treasuryTransactionStatusEnum = pgEnum("treasury_transaction_status", [
	"Posted",
	"Reversed",
])

export const glCurrencies = createTable(
	"gl_currencies",
	t => ({
		currencyCode: t.text("currency_code").primaryKey(),
		name: t.text("name").notNull(),
		exchangeRateToPhp: t
			.numeric("exchange_rate_to_php", { precision: 16, scale: 6 })
			.notNull()
			.default("1"),
		isBase: t.boolean("is_base").notNull().default(false),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("gl_currencies_active_idx").on(t.isActive)]
)

export const glPeriods = createTable(
	"gl_periods",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "cascade" }),
		fiscalYear: t.text("fiscal_year").notNull(),
		periodNo: t.integer("period_no").notNull(),
		label: t.text("label").notNull(),
		status: t.text("status").notNull().default("Open"),
		closedAt: t.timestamp("closed_at", { mode: "date" }),
		closedById: t.text("closed_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("gl_periods_company_fiscal_period_idx").on(t.companyId, t.fiscalYear, t.periodNo),
		index("gl_periods_fiscal_period_idx").on(t.fiscalYear, t.periodNo),
		index("gl_periods_status_idx").on(t.status),
	]
)

export const financeChartAccounts = createTable(
	"finance_chart_accounts",
	t => ({
		id: t.serial("id").primaryKey(),
		accountCode: t.text("account_code").notNull().unique(),
		title: t.text("title").notNull(),
		classification: t.text("classification"),
		// Drives running-balance direction in subsidiary/account ledgers. Nullable so
		// existing rows keep working; the service falls back to classification when unset.
		normalBalance: accountNormalBalanceEnum("normal_balance"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("finance_chart_accounts_title_idx").on(t.title)]
)

// Shared supplier directory used by purchase invoices and supplier ledgers.
export const suppliers = createTable(
	"suppliers",
	t => ({
		id: t.serial("id").primaryKey(),
		// Unresolved legacy ownership stays null until it can be established safely.
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "cascade" }),
		supplierNo: t.text("supplier_no").notNull().unique(),
		name: t.text("name").notNull(),
		tin: t.text("tin"),
		email: t.text("email"),
		phone: t.text("phone"),
		address: t.text("address"),
		philgepsNo: t.text("philgeps_no"),
		contactPerson: t.text("contact_person"),
		category: t.text("category"),
		notes: t.text("notes"),
		status: t.text("status"),
		isActive: t.boolean("is_active").notNull().default(true),

		// Tax Information
		taxpayerClassification: t.text("taxpayer_classification"),
		vatRegistration: t.text("vat_registration"),
		atc: t.text("atc"),
		taxTypeCode: t.text("tax_type_code"),

		// BIR Form 2303 Document Metadata
		bir2303Key: t.text("bir_2303_key"),
		bir2303FileName: t.text("bir_2303_file_name"),
		bir2303MimeType: t.text("bir_2303_mime_type"),

		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("suppliers_company_name_idx").on(t.companyId, t.name),
		index("suppliers_name_idx").on(t.name),
		check(
			"suppliers_status_allowed",
			sql`${t.status} IS NULL OR ${t.status} IN ('Active', 'Inactive', 'Blacklisted')`
		),
	]
)

export const glJournalEntries = createTable(
	"gl_journal_entries",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "cascade" }),
		entryDate: t.timestamp("entry_date", { mode: "date" }).notNull(),
		description: t.text("description").notNull(),
		referenceNo: t.text("reference_no").notNull().unique(),
		period: t.text("period").notNull(),
		currencyCode: t.text("currency_code").references(() => glCurrencies.currencyCode),
		exchangeRate: t.numeric("exchange_rate", { precision: 16, scale: 6 }).notNull().default("1"),
		status: t.text("status").notNull().default("Draft"),
		fiscalYear: t.text("fiscal_year").notNull(),
		// Free-text remarks for the whole entry (task #29 supported field).
		notes: t.text("notes"),
		// Source trace: which module/document produced this entry, so ledger lines can
		// drill down to the originating record (sales invoice, AP voucher, etc.).
		sourceModule: t.text("source_module"),
		sourceDocumentType: t.text("source_document_type"),
		sourceDocumentId: t.text("source_document_id"),
		// Reporting dimensions for subsidiary ledgers and ledger filters.
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "set null" }),
		customerId: t.integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
		supplierId: t.integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
		// General Journal (task #29): source reference, preparer/reviewer split,
		// reversal link, manual-entry flag, and posting trace.
		sourceReference: t.text("source_reference"),
		isManual: t.boolean("is_manual").notNull().default(false),
		reversedEntryId: t.integer("reversed_entry_id"),
		preparerId: t.text("preparer_id").references(() => users.id, { onDelete: "set null" }),
		reviewerId: t.text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
		postedById: t.text("posted_by_id").references(() => users.id, { onDelete: "set null" }),
		postedAt: t.timestamp("posted_at", { mode: "date" }),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("gl_journal_entries_company_source_idx").on(
			t.companyId,
			t.sourceModule,
			t.sourceDocumentType,
			t.sourceDocumentId
		),
		index("gl_journal_entries_company_date_idx").on(t.companyId, t.entryDate),
		index("gl_journal_entries_status_idx").on(t.status),
		index("gl_journal_entries_period_idx").on(t.period),
		index("gl_journal_entries_fiscal_year_idx").on(t.fiscalYear),
		index("gl_journal_entries_reversed_idx").on(t.reversedEntryId),
		index("gl_journal_entries_source_idx").on(t.sourceModule),
		index("gl_journal_entries_branch_idx").on(t.branchId),
		index("gl_journal_entries_customer_idx").on(t.customerId),
		index("gl_journal_entries_supplier_idx").on(t.supplierId),
	]
)

export const glJournalEntryLines = createTable(
	"gl_journal_entry_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		entryId: t
			.integer("entry_id")
			.notNull()
			.references(() => glJournalEntries.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		accountId: t.integer("account_id").references(() => financeChartAccounts.id),
		debitAmount: t.numeric("debit_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		creditAmount: t.numeric("credit_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		currencyAmount: t
			.numeric("currency_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gl_journal_entry_lines_entry_idx").on(t.entryId),
		uniqueIndex("gl_journal_entry_lines_entry_line_idx").on(t.entryId, t.lineNo),
		index("gl_journal_entry_lines_account_idx").on(t.accountId),
	]
)

// ============================================================================
// ACCOUNTS PAYABLE: PO -> SUPPLIER INVOICE -> VOUCHER -> PAYMENT
// ============================================================================

export const apPurchaseOrders = createTable(
	"ap_purchase_orders",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "set null" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		poNo: t.text("po_no").notNull().unique(),
		referenceNo: t.text("reference_no"),
		supplierId: t.integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
		poDate: t.timestamp("po_date", { mode: "date" }).defaultNow().notNull(),
		expectedDelivery: t.timestamp("expected_delivery", { mode: "date" }),
		dueDate: t.timestamp("due_date", { mode: "date" }),
		status: apPurchaseOrderStatusEnum("status").notNull().default("draft"),
		amountPaid: t.numeric("amount_paid", { precision: 16, scale: 2 }).notNull().default("0"),
		balanceDue: t.numeric("balance_due", { precision: 16, scale: 2 }).notNull().default("0"),
		paymentStatus: apInvoicePaymentStatusEnum("payment_status").notNull().default("for_payment"),
		attachmentKey: t.text("attachment_key"),
		attachmentUrl: t.text("attachment_url"),
		attachmentFileName: t.text("attachment_file_name"),
		attachmentMimeType: t.text("attachment_mime_type"),
		attachmentSize: t.integer("attachment_size"),
		grossAmount: t.numeric("gross_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		taxAmount: t.numeric("tax_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		notes: t.text("notes"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ap_po_supplier_idx").on(t.supplierId),
		index("ap_po_status_idx").on(t.status),
		index("ap_po_company_branch_idx").on(t.companyId, t.branchId),
	]
)

export const apPurchaseOrderLines = createTable(
	"ap_purchase_order_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		purchaseOrderId: t
			.integer("purchase_order_id")
			.notNull()
			.references(() => apPurchaseOrders.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		atc: t.text("atc"),
		description: t.text("description").notNull(),
		quantity: t.numeric("quantity", { precision: 14, scale: 4 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		taxAmount: t.numeric("tax_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		lineTotal: t.numeric("line_total", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("ap_po_lines_po_line_idx").on(t.purchaseOrderId, t.lineNo)]
)

export const apSupplierInvoices = createTable(
	"purchase_invoice",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "set null" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		supplierId: t.integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
		invoiceNo: t.text("invoice_no").notNull(),
		atc: t.text("atc"),
		invoiceDate: t.timestamp("invoice_date", { mode: "date" }).defaultNow().notNull(),
		dueDate: t.timestamp("due_date", { mode: "date" }),
		purchaseOrderId: t
			.integer("purchase_order_id")
			.references(() => apPurchaseOrders.id, { onDelete: "set null" }),
		historicalRecord: t.boolean("historical_record").notNull().default(false),
		historicalBuyerVatRegistrationType: businessTaxRegimeEnum(
			"historical_buyer_vat_registration_type"
		),
		historicalFactsConfirmed: t.boolean("historical_facts_confirmed").notNull().default(false),
		historicalPayableConfirmed: t.boolean("historical_payable_confirmed").notNull().default(false),
		hasReceipt: t.boolean("has_receipt").notNull().default(true),
		grossAmount: t.numeric("gross_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		taxAmount: t.numeric("tax_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		amountPaid: t.numeric("amount_paid", { precision: 16, scale: 2 }).notNull().default("0"),
		balanceDue: t.numeric("balance_due", { precision: 16, scale: 2 }).notNull().default("0"),
		paymentStatus: apInvoicePaymentStatusEnum("payment_status").notNull().default("for_payment"),
		discrepancyStatus: apInvoiceDiscrepancyEnum("discrepancy_status").notNull().default("none"),
		discrepancyNotes: t.text("discrepancy_notes"),
		approvalStatus: apInvoiceApprovalEnum("approval_status").notNull().default("pending"),
		postingStatus: apPostingStatusEnum("posting_status").notNull().default("unposted"),
		journalEntryId: t.integer("journal_entry_id"),
		reversalJournalEntryId: t.integer("reversal_journal_entry_id"),
		attachmentKey: t.text("attachment_key"),
		attachmentUrl: t.text("attachment_url"),
		attachmentFileName: t.text("attachment_file_name"),
		attachmentMimeType: t.text("attachment_mime_type"),
		attachmentSize: t.integer("attachment_size"),
		notes: t.text("notes"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ap_si_supplier_idx").on(t.supplierId),
		index("ap_si_approval_idx").on(t.approvalStatus),
		index("ap_si_supplier_invoiceno_idx").on(t.supplierId, t.invoiceNo),
		index("ap_si_company_branch_idx").on(t.companyId, t.branchId),
		check(
			"ap_supplier_invoices_attachment_size_check",
			sql`${t.attachmentSize} IS NULL OR ${t.attachmentSize} >= 0`
		),
	]
)

export const apSupplierInvoiceLines = createTable(
	"purchase_invoice_line",
	t => ({
		id: t.serial("id").primaryKey(),
		supplierInvoiceId: t
			.integer("supplier_invoice_id")
			.notNull()
			.references(() => apSupplierInvoices.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		atc: t.text("atc"),
		filingTaxTypeId: t.integer("filing_tax_type_id").references(() => taxTypes.id, {
			onDelete: "restrict",
		}),
		filingAccountCode: t.text("filing_account_code"),
		description: t.text("description").notNull(),
		quantity: t.numeric("quantity", { precision: 14, scale: 4 }).notNull().default("0"),
		unitCost: t.numeric("unit_cost", { precision: 16, scale: 2 }).notNull().default("0"),
		taxAmount: t.numeric("tax_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		lineTotal: t.numeric("line_total", { precision: 16, scale: 2 }).notNull().default("0"),
		matchedPoLineId: t.integer("matched_po_line_id"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("ap_si_lines_invoice_line_idx").on(t.supplierInvoiceId, t.lineNo)]
)

export const apVouchers = createTable(
	"ap_vouchers",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "set null" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		voucherNo: t.text("voucher_no").notNull().unique(),
		supplierInvoiceId: t
			.integer("supplier_invoice_id")
			.references(() => apSupplierInvoices.id, { onDelete: "restrict" }),
		purchaseOrderId: t
			.integer("purchase_order_id")
			.references(() => apPurchaseOrders.id, { onDelete: "restrict" }),
		supplierAdvanceAccountId: t
			.integer("supplier_advance_account_id")
			.references(() => chartOfAccounts.id, { onDelete: "restrict" }),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		status: apVoucherStatusEnum("status").notNull().default("draft"),
		paymentMethod: t.text("payment_method"),
		paymentReference: t.text("payment_reference"),
		proofAttachmentKey: t.text("proof_attachment_key"),
		proofAttachmentFileName: t.text("proof_attachment_file_name"),
		proofAttachmentMimeType: t.text("proof_attachment_mime_type"),
		proofAttachmentSize: t.integer("proof_attachment_size"),
		voucherJournalEntryId: t.integer("voucher_journal_entry_id"),
		paymentJournalEntryId: t.integer("payment_journal_entry_id"),
		reversalJournalEntryId: t.integer("reversal_journal_entry_id"),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		paidAt: t.timestamp("paid_at", { mode: "date" }),
		notes: t.text("notes"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ap_vouchers_invoice_idx").on(t.supplierInvoiceId),
		index("ap_vouchers_purchase_order_idx").on(t.purchaseOrderId),
		index("ap_vouchers_supplier_advance_account_idx").on(t.supplierAdvanceAccountId),
		check(
			"ap_vouchers_exactly_one_source",
			sql`num_nonnulls(${t.supplierInvoiceId}, ${t.purchaseOrderId}) = 1`
		),
		index("ap_vouchers_status_idx").on(t.status),
		index("ap_vouchers_company_branch_idx").on(t.companyId, t.branchId),
		check(
			"ap_vouchers_proof_attachment_size_check",
			sql`${t.proofAttachmentSize} IS NULL OR ${t.proofAttachmentSize} BETWEEN 1 AND 5242880`
		),
	]
)

// ============================================================================
// Retired source evidence is immutable and never serves as an invoice ledger.
// Canonical accounting APIs must not use it as transaction/posting input.
// ============================================================================

export const retiredAccountingRecords = createTable(
	"retired_accounting_records",
	t => ({
		sourceTable: t.text("source_table").notNull(),
		sourceRecordId: t.text("source_record_id").notNull(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "restrict" }),
		recordJson: t.text("record_json").notNull(),
		recordData: t.jsonb("record_data").$type<Record<string, unknown>>().notNull(),
		recordSha256: t.text("record_sha256").notNull(),
		ownershipEvidence: t.jsonb("ownership_evidence").$type<Record<string, unknown>>().notNull(),
		archiveReason: t.text("archive_reason").notNull(),
		archivedBy: t.text("archived_by").notNull(),
		archivedAt: t
			.timestamp("archived_at", { withTimezone: true, mode: "date" })
			.defaultNow()
			.notNull(),
	}),
	t => [
		primaryKey({
			name: "retired_accounting_records_pkey",
			columns: [t.sourceTable, t.sourceRecordId],
		}),
		index("retired_accounting_records_company_source_idx").on(t.companyId, t.sourceTable),
		check(
			"retired_accounting_record_payload_check",
			sql`${t.recordData} = ${t.recordJson}::jsonb AND ${t.recordSha256} = encode(sha256(convert_to(${t.recordJson}, 'UTF8')), 'hex')`
		),
	]
)

// ============================================================================
// TAX MANAGEMENT (#26) — restored tax_types / tax_schedule_templates /
// tax_computation_records, extended with filing, VAT breakdown, settlement
// linkage, amendment, and recurring-schedule fields per task #26.
// ============================================================================

export const taxTypes = createTable(
	"tax_types",
	t => ({
		id: t.serial("id").primaryKey(),
		code: t.text("code").notNull().unique(),
		name: t.text("name").notNull(),
		rate: t.numeric("rate", { precision: 10, scale: 4 }).notNull().default("0"),
		applicability: t.text("applicability").notNull().default("All"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("tax_types_active_idx").on(t.isActive)]
)

export const taxScheduleTemplates = createTable(
	"tax_schedule_templates",
	t => ({
		id: t.serial("id").primaryKey(),
		name: t.text("name").notNull(),
		taxTypeId: t.integer("tax_type_id").references(() => taxTypes.id),
		applicableAccountCodes: t
			.text("applicable_account_codes")
			.array()
			.notNull()
			.default(sql`ARRAY[]::text[]`),
		description: t.text("description"),
		// Recurring schedule (#26): cadence + next computed due date.
		frequency: t.text("frequency"),
		nextDueDate: t.timestamp("next_due_date", { mode: "date" }),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("tax_schedule_templates_tax_type_idx").on(t.taxTypeId),
		index("tax_schedule_templates_active_idx").on(t.isActive),
	]
)

export const taxComputationRecords = createTable(
	"tax_computation_records",
	t => ({
		id: t.serial("id").primaryKey(),
		// Unresolved legacy ownership remains null and is excluded from tenant APIs.
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "restrict" }),
		period: t.text("period").notNull(),
		taxTypeId: t.integer("tax_type_id").references(() => taxTypes.id),
		taxableAmount: t.numeric("taxable_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		computedTax: t.numeric("computed_tax", { precision: 16, scale: 2 }).notNull().default("0"),
		adjustments: t.numeric("adjustments", { precision: 16, scale: 2 }).notNull().default("0"),
		finalTax: t.numeric("final_tax", { precision: 16, scale: 2 }).notNull().default("0"),
		// Status workflow (#26): Draft, For Review, Filed, Paid, Amended, Archived.
		status: t.text("status").notNull().default("Draft"),
		fiscalYear: t.text("fiscal_year"),
		dueDate: t.timestamp("due_date", { mode: "date" }),
		// Sales/VAT breakdown for filing support (#26).
		grossSales: t.numeric("gross_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		taxableSales: t.numeric("taxable_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		exemptSales: t.numeric("exempt_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		zeroRatedSales: t
			.numeric("zero_rated_sales", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		outputVat: t.numeric("output_vat", { precision: 16, scale: 2 }).notNull().default("0"),
		inputVat: t.numeric("input_vat", { precision: 16, scale: 2 }).notNull().default("0"),
		payableAmount: t.numeric("payable_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		refundableAmount: t
			.numeric("refundable_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		// Filing + settlement trace (#26).
		filingReference: t.text("filing_reference"),
		filingDate: t.timestamp("filing_date", { mode: "date" }),
		paymentReference: t.text("payment_reference"),
		paidDate: t.timestamp("paid_date", { mode: "date" }),
		journalEntryId: t
			.integer("journal_entry_id")
			.references(() => glJournalEntries.id, { onDelete: "set null" }),
		treasuryTransactionId: t.integer("treasury_transaction_id"),
		// Amendment workflow (#26): link to the record this one supersedes.
		amendedFromId: t.integer("amended_from_id"),
		notes: t.text("notes"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("tax_computation_records_period_idx").on(t.period),
		index("tax_computation_company_period_idx").on(t.companyId, t.period),
		index("tax_computation_records_tax_type_idx").on(t.taxTypeId),
		index("tax_computation_records_status_idx").on(t.status),
		index("tax_computation_records_amended_from_idx").on(t.amendedFromId),
	]
)

// ============================================================================
// ACCOUNTING ENGINE (#28) — journal batches generated from source transactions,
// their debit/credit lines, and an audit trail for generation/retry/posting.
// ============================================================================

export const journalBatches = createTable(
	"journal_batches",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "cascade" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		batchNo: t.text("batch_no").notNull().unique(),
		sourceModule: t.text("source_module").notNull(),
		sourceDocumentType: t.text("source_document_type").notNull().default("transaction"),
		sourceRecordId: t.text("source_record_id").notNull(),
		sourceReference: t.text("source_reference"),
		entryDate: t.timestamp("entry_date", { mode: "date" }),
		description: t.text("description"),
		// queued | posted | reviewed | exception | closed
		status: t.text("status").notNull().default("queued"),
		totalDebit: t.numeric("total_debit", { precision: 16, scale: 2 }).notNull().default("0"),
		totalCredit: t.numeric("total_credit", { precision: 16, scale: 2 }).notNull().default("0"),
		// Set once the batch is posted into the general journal/ledger.
		journalEntryId: t
			.integer("journal_entry_id")
			.references(() => glJournalEntries.id, { onDelete: "set null" }),
		exceptionType: t.text("exception_type"),
		exceptionReason: t.text("exception_reason"),
		retryReason: t.text("retry_reason"),
		retryCount: t.integer("retry_count").notNull().default(0),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
		postedAt: t.timestamp("posted_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("journal_batches_company_source_unique_idx").on(
			t.companyId,
			t.sourceModule,
			t.sourceDocumentType,
			t.sourceRecordId
		),
		index("journal_batches_status_idx").on(t.status),
		index("journal_batches_source_idx").on(t.sourceModule, t.sourceRecordId),
	]
)

export const journalBatchLines = createTable(
	"journal_batch_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		batchId: t
			.integer("batch_id")
			.notNull()
			.references(() => journalBatches.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		accountId: t
			.integer("account_id")
			.references(() => financeChartAccounts.id, { onDelete: "set null" }),
		accountCode: t.text("account_code"),
		debit: t.numeric("debit", { precision: 16, scale: 2 }).notNull().default("0"),
		credit: t.numeric("credit", { precision: 16, scale: 2 }).notNull().default("0"),
		memo: t.text("memo"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("journal_batch_lines_batch_idx").on(t.batchId),
		uniqueIndex("journal_batch_lines_batch_line_idx").on(t.batchId, t.lineNo),
		index("journal_batch_lines_account_idx").on(t.accountId),
	]
)

export const journalBatchAuditEvents = createTable(
	"journal_batch_audit_events",
	t => ({
		id: t.serial("id").primaryKey(),
		batchId: t
			.integer("batch_id")
			.notNull()
			.references(() => journalBatches.id, { onDelete: "cascade" }),
		action: t.text("action").notNull(),
		detail: t.text("detail"),
		actorId: t.text("actor_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("journal_batch_audit_events_batch_idx").on(t.batchId)]
)

export const accountingMigrationExceptions = createTable(
	"accounting_migration_exceptions",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "cascade" }),
		legacyJournalEntryId: t.integer("legacy_journal_entry_id"),
		exceptionType: t.text("exception_type").notNull(),
		reason: t.text("reason").notNull(),
		payload: t.jsonb("payload").$type<Record<string, unknown> | null>(),
		resolvedAt: t.timestamp("resolved_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("accounting_migration_exceptions_legacy_idx").on(t.legacyJournalEntryId),
		index("accounting_migration_exceptions_company_idx").on(t.companyId),
	]
)

export const treasuryBankAccounts = createTable(
	"treasury_bank_accounts",
	t => ({
		id: t.serial("id").primaryKey(),
		accountName: t.text("account_name").notNull(),
		bankName: t.text("bank_name").notNull(),
		accountNo: t.text("account_no").notNull(),
		accountCode: t.text("account_code"),
		currencyCode: t
			.text("currency_code")
			.references(() => glCurrencies.currencyCode, { onDelete: "set null" }),
		cashGlAccountId: t
			.integer("cash_gl_account_id")
			.references(() => financeChartAccounts.id, { onDelete: "set null" }),
		openingBalance: t
			.numeric("opening_balance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		currentBalance: t
			.numeric("current_balance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		lastStatementDate: t.timestamp("last_statement_date", { mode: "date" }),
		status: t.text("status").notNull().default("Active"),
		notes: t.text("notes"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("treasury_bank_accounts_status_idx").on(t.status),
		index("treasury_bank_accounts_bank_name_idx").on(t.bankName),
	]
)

export const treasuryBankTransactions = createTable(
	"treasury_bank_transactions",
	t => ({
		id: t.serial("id").primaryKey(),
		bankAccountId: t
			.integer("bank_account_id")
			.notNull()
			.references(() => treasuryBankAccounts.id, { onDelete: "cascade" }),
		transactionDate: t.timestamp("transaction_date", { mode: "date" }).notNull(),
		transactionType: treasuryTransactionTypeEnum("transaction_type")
			.notNull()
			.default("Adjustment"),
		description: t.text("description").notNull(),
		debitAmount: t.numeric("debit_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		creditAmount: t.numeric("credit_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		referenceNo: t.text("reference_no"),
		glAccountId: t
			.integer("gl_account_id")
			.references(() => financeChartAccounts.id, { onDelete: "set null" }),
		journalEntryId: t
			.integer("journal_entry_id")
			.references(() => glJournalEntries.id, { onDelete: "set null" }),
		sourceDocumentType: t.text("source_document_type"),
		sourceDocumentNo: t.text("source_document_no"),
		transferGroupRef: t.text("transfer_group_ref"),
		reversalOfId: t.integer("reversal_of_id"),
		status: treasuryTransactionStatusEnum("status").notNull().default("Posted"),
		isReconciled: t.boolean("is_reconciled").notNull().default(false),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("treasury_bank_transactions_account_idx").on(t.bankAccountId),
		index("treasury_bank_transactions_date_idx").on(t.transactionDate),
		index("treasury_bank_transactions_reconciled_idx").on(t.isReconciled),
		index("treasury_bank_transactions_type_idx").on(t.transactionType),
		index("treasury_bank_transactions_transfer_group_idx").on(t.transferGroupRef),
	]
)

export const fundReleaseRecords = createTable(
	"fund_release_records",
	t => ({
		id: t.serial("id").primaryKey(),
		referenceNo: t.text("reference_no").notNull().unique(),
		title: t.text("title").notNull(),
		departmentId: t.text("department_id"),
		departmentName: t.text("department_name").notNull(),
		fiscalYear: t.text("fiscal_year").notNull(),
		preparedBy: t.text("prepared_by").notNull(),
		preparedByDesignation: t.text("prepared_by_designation"),
		reviewedBy: t.text("reviewed_by"),
		reviewedByDesignation: t.text("reviewed_by_designation"),
		approvedBy: t.text("approved_by"),
		approvedByDesignation: t.text("approved_by_designation"),
		sourceDocumentType: t.text("source_document_type"),
		sourceDocumentNo: t.text("source_document_no"),
		status: lguFmsStatusEnum("status").notNull().default("Draft"),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		submittedAt: t.timestamp("submitted_at", { mode: "date" }),
		approvedAt: t.timestamp("approved_at", { mode: "date" }),
		releasedAt: t.timestamp("released_at", { mode: "date" }),
		auditedAt: t.timestamp("audited_at", { mode: "date" }),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("fund_release_records_status_idx").on(t.status),
		index("fund_release_records_fiscal_year_idx").on(t.fiscalYear),
		index("fund_release_records_department_idx").on(t.departmentName),
	]
)

export const fundReleaseLineItems = createTable(
	"fund_release_line_items",
	t => ({
		id: t.serial("id").primaryKey(),
		recordId: t
			.integer("record_id")
			.notNull()
			.references(() => fundReleaseRecords.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		accountCode: t.text("account_code"),
		particulars: t.text("particulars").notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		quarter: lguFmsQuarterEnum("quarter").notNull().default("Full Year"),
		fundSource: t.text("fund_source").notNull(),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("fund_release_line_items_record_idx").on(t.recordId),
		uniqueIndex("fund_release_line_items_record_line_idx").on(t.recordId, t.lineNo),
	]
)

export const expenditureReportRecords = createTable(
	"expenditure_report_records",
	t => ({
		id: t.serial("id").primaryKey(),
		referenceNo: t.text("reference_no").notNull().unique(),
		title: t.text("title").notNull(),
		departmentId: t.text("department_id"),
		departmentName: t.text("department_name").notNull(),
		fiscalYear: t.text("fiscal_year").notNull(),
		preparedBy: t.text("prepared_by").notNull(),
		preparedByDesignation: t.text("prepared_by_designation"),
		reviewedBy: t.text("reviewed_by"),
		reviewedByDesignation: t.text("reviewed_by_designation"),
		approvedBy: t.text("approved_by"),
		approvedByDesignation: t.text("approved_by_designation"),
		sourceDocumentType: t.text("source_document_type"),
		sourceDocumentNo: t.text("source_document_no"),
		linkedFundReleaseRef: t.text("linked_fund_release_ref"),
		status: lguFmsStatusEnum("status").notNull().default("Draft"),
		totalAmount: t.numeric("total_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		remarks: t.text("remarks"),
		submittedAt: t.timestamp("submitted_at", { mode: "date" }),
		approvedAt: t.timestamp("approved_at", { mode: "date" }),
		releasedAt: t.timestamp("released_at", { mode: "date" }),
		auditedAt: t.timestamp("audited_at", { mode: "date" }),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("expenditure_report_records_status_idx").on(t.status),
		index("expenditure_report_records_fiscal_year_idx").on(t.fiscalYear),
		index("expenditure_report_records_department_idx").on(t.departmentName),
	]
)

export const expenditureReportLineItems = createTable(
	"expenditure_report_line_items",
	t => ({
		id: t.serial("id").primaryKey(),
		recordId: t
			.integer("record_id")
			.notNull()
			.references(() => expenditureReportRecords.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull().default(1),
		accountCode: t.text("account_code"),
		particulars: t.text("particulars").notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		quarter: lguFmsQuarterEnum("quarter").notNull().default("Full Year"),
		fundSource: t.text("fund_source").notNull(),
		remarks: t.text("remarks"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("expenditure_report_line_items_record_idx").on(t.recordId),
		uniqueIndex("expenditure_report_line_items_record_line_idx").on(t.recordId, t.lineNo),
	]
)

// ============================================================================
// X/Z READING AND BIR REPORTING
// ============================================================================

export const cashierShifts = createTable(
	"cashier_shifts",
	t => ({
		id: t.serial("id").primaryKey(),
		branchId: t
			.integer("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		terminalId: t
			.integer("terminal_id")
			.notNull()
			.references(() => posTerminals.id, { onDelete: "restrict" }),
		cashierId: t
			.text("cashier_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		shiftNo: t.text("shift_no").notNull(),
		status: shiftStatusEnum("status").notNull().default("open"),
		openedAt: t.timestamp("opened_at", { mode: "date" }).defaultNow().notNull(),
		closedAt: t.timestamp("closed_at", { mode: "date" }),
		openingCash: t.numeric("opening_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		closingCash: t.numeric("closing_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		varianceAmount: t
			.numeric("variance_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [uniqueIndex("cashier_shift_terminal_no_idx").on(t.terminalId, t.shiftNo)]
)

export const xReadings = createTable(
	"x_readings",
	t => ({
		id: t.serial("id").primaryKey(),
		shiftId: t
			.integer("shift_id")
			.notNull()
			.references(() => cashierShifts.id, { onDelete: "cascade" }),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "set null" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		reportNo: t.text("report_no").notNull().unique(),
		businessDate: t.timestamp("business_date", { mode: "date" }),
		periodStart: t.timestamp("period_start", { mode: "date" }),
		periodEnd: t.timestamp("period_end", { mode: "date" }),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
		fromReceiptNo: t.text("from_receipt_no"),
		toReceiptNo: t.text("to_receipt_no"),
		transactionCount: t.integer("transaction_count").notNull().default(0),
		grossSales: t.numeric("gross_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		discounts: t.numeric("discounts", { precision: 16, scale: 2 }).notNull().default("0"),
		voids: t.numeric("voids", { precision: 16, scale: 2 }).notNull().default("0"),
		refunds: t.numeric("refunds", { precision: 16, scale: 2 }).notNull().default("0"),
		returns: t.numeric("returns", { precision: 16, scale: 2 }).notNull().default("0"),
		outputVat: t.numeric("output_vat", { precision: 16, scale: 2 }).notNull().default("0"),
		vatableSales: t.numeric("vatable_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		vatExemptSales: t
			.numeric("vat_exempt_sales", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		zeroRatedSales: t
			.numeric("zero_rated_sales", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		netSales: t.numeric("net_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		tenderBreakdown: t
			.jsonb("tender_breakdown")
			.$type<Record<string, number>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		openingCash: t.numeric("opening_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		expectedCash: t.numeric("expected_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		declaredCash: t.numeric("declared_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		cashVariance: t.numeric("cash_variance", { precision: 16, scale: 2 }).notNull().default("0"),
		varianceNotes: t.text("variance_notes"),
		annotations: t.text("annotations"),
		status: xReadingStatusEnum("status").notNull().default("generated"),
		reviewedById: t.text("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
		reviewedAt: t.timestamp("reviewed_at", { mode: "date" }),
		printedAt: t.timestamp("printed_at", { mode: "date" }),
		exportedAt: t.timestamp("exported_at", { mode: "date" }),
		// Set when a Z reading closes the business day covering this reading.
		zReadingId: t.integer("z_reading_id"),
		lockedAt: t.timestamp("locked_at", { mode: "date" }),
		cashierAccountability: t
			.numeric("cashier_accountability", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
	}),
	t => [
		index("x_reading_shift_idx").on(t.shiftId),
		index("x_reading_terminal_date_idx").on(t.terminalId, t.businessDate),
	]
)

export const zReadings = createTable(
	"z_readings",
	t => ({
		id: t.serial("id").primaryKey(),
		branchId: t
			.integer("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		terminalId: t
			.integer("terminal_id")
			.notNull()
			.references(() => posTerminals.id, { onDelete: "restrict" }),
		reportNo: t.text("report_no").notNull().unique(),
		businessDate: t.timestamp("business_date", { mode: "date" }).notNull(),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
		businessDateStart: t.timestamp("business_date_start", { mode: "date" }),
		businessDateEnd: t.timestamp("business_date_end", { mode: "date" }),
		fromReceiptNo: t.text("from_receipt_no"),
		toReceiptNo: t.text("to_receipt_no"),
		resetCounter: t.integer("reset_counter").notNull(),
		transactionCount: t.integer("transaction_count").notNull().default(0),
		grossSales: t.numeric("gross_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		discounts: t.numeric("discounts", { precision: 16, scale: 2 }).notNull().default("0"),
		voids: t.numeric("voids", { precision: 16, scale: 2 }).notNull().default("0"),
		refunds: t.numeric("refunds", { precision: 16, scale: 2 }).notNull().default("0"),
		returns: t.numeric("returns", { precision: 16, scale: 2 }).notNull().default("0"),
		outputVat: t.numeric("output_vat", { precision: 16, scale: 2 }).notNull().default("0"),
		vatableSales: t.numeric("vatable_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		vatExemptSales: t
			.numeric("vat_exempt_sales", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		zeroRatedSales: t
			.numeric("zero_rated_sales", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		netSales: t.numeric("net_sales", { precision: 16, scale: 2 }).notNull().default("0"),
		tenderBreakdown: t
			.jsonb("tender_breakdown")
			.$type<Record<string, number>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		openingCash: t.numeric("opening_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		expectedCash: t.numeric("expected_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		declaredCash: t.numeric("declared_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		cashVariance: t.numeric("cash_variance", { precision: 16, scale: 2 }).notNull().default("0"),
		closingCash: t.numeric("closing_cash", { precision: 16, scale: 2 }).notNull().default("0"),
		varianceNotes: t.text("variance_notes"),
		notes: t.text("notes"),
		lockedTransactionCount: t.integer("locked_transaction_count").notNull().default(0),
		closeStatus: zReadingStatusEnum("close_status").notNull().default("closed"),
		reviewedById: t.text("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
		reviewedAt: t.timestamp("reviewed_at", { mode: "date" }),
		filedAt: t.timestamp("filed_at", { mode: "date" }),
		printedAt: t.timestamp("printed_at", { mode: "date" }),
		exportedAt: t.timestamp("exported_at", { mode: "date" }),
		status: reportStatusEnum("status").notNull().default("generated"),
	}),
	t => [uniqueIndex("z_reading_terminal_date_idx").on(t.terminalId, t.businessDate)]
)

/** Durable scheduler health for automatic POS reading refresh and close jobs. */
export const readingAutomationRuns = createTable(
	"reading_automation_runs",
	t => ({
		id: t.serial("id").primaryKey(),
		job: readingAutomationJobEnum("job").notNull(),
		status: automationRunStatusEnum("status").notNull(),
		startedAt: t.timestamp("started_at", { mode: "date" }).notNull(),
		finishedAt: t.timestamp("finished_at", { mode: "date" }).notNull(),
		terminalCount: t.integer("terminal_count").notNull().default(0),
		affectedCount: t.integer("affected_count").notNull().default(0),
		failureCount: t.integer("failure_count").notNull().default(0),
		errorMessage: t.text("error_message"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("reading_automation_runs_job_finished_idx").on(t.job, t.finishedAt)]
)

export const birReportRuns = createTable(
	"bir_report_runs",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		reportType: t.text("report_type").notNull(),
		periodStart: t.timestamp("period_start", { mode: "date" }).notNull(),
		periodEnd: t.timestamp("period_end", { mode: "date" }).notNull(),
		status: reportStatusEnum("status").notNull().default("draft"),
		filters: t
			.jsonb("filters")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		summary: t
			.jsonb("summary")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		sourceHash: t.text("source_hash"),
		outputPath: t.text("output_path"),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("bir_report_company_period_idx").on(t.companyId, t.periodStart, t.periodEnd),
		index("bir_report_type_idx").on(t.reportType),
	]
)

export const birFilingReminders = createTable(
	"bir_filing_reminders",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		formType: t.text("form_type").notNull(),
		periodKey: t.text("period_key").notNull(),
		periodStart: t.timestamp("period_start", { mode: "date" }).notNull(),
		periodEnd: t.timestamp("period_end", { mode: "date" }).notNull(),
		dueDate: t.timestamp("due_date", { mode: "date" }).notNull(),
		state: t.text("state").notNull().default("open"),
		sentTriggers: t
			.text("sent_triggers")
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		lastNotifiedAt: t.timestamp("last_notified_at", { mode: "date" }),
		snoozedUntil: t.timestamp("snoozed_until", { mode: "date" }),
		waivedReason: t.text("waived_reason"),
		waivedById: t.text("waived_by_id").references(() => users.id, { onDelete: "set null" }),
		waivedAt: t.timestamp("waived_at", { mode: "date" }),
		firstSeenAt: t.timestamp("first_seen_at", { mode: "date" }).defaultNow().notNull(),
		lastEvaluatedAt: t.timestamp("last_evaluated_at", { mode: "date" }).defaultNow().notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		// One obligation per company, form and filing period. The unique key keeps
		// the periodic comparison idempotent when it runs twice or is retried.
		uniqueIndex("bir_filing_reminders_identity_idx").on(t.companyId, t.formType, t.periodKey),
		index("bir_filing_reminders_open_idx").on(t.companyId, t.state, t.dueDate),
	]
)

export const birFormDueDateSchedules = createTable(
	"bir_form_due_date_schedules",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		formType: t.text("form_type").notNull(),
		periodKey: t.text("period_key").notNull(),
		periodStart: t.timestamp("period_start", { mode: "date" }).notNull(),
		periodEnd: t.timestamp("period_end", { mode: "date" }).notNull(),
		scheduledDueDate: t.timestamp("scheduled_due_date", { mode: "date" }).notNull(),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		// One schedule per company, form and filing period.
		uniqueIndex("bir_form_due_date_schedules_identity_idx").on(
			t.companyId,
			t.formType,
			t.periodKey
		),
		index("bir_form_due_date_schedules_company_idx").on(t.companyId, t.formType),
	]
)

export const birFormRecords = createTable(
	"bir_form_records",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		reportRunId: t
			.integer("report_run_id")
			.references(() => birReportRuns.id, { onDelete: "set null" }),
		formType: t.text("form_type").notNull(),
		formVersion: t.text("form_version").notNull(),
		formNumber: t.text("form_number").notNull(),
		filingYear: t.integer("filing_year").notNull(),
		periodStart: t.timestamp("period_start", { mode: "date" }),
		periodEnd: t.timestamp("period_end", { mode: "date" }),
		taxpayerTin: t.text("taxpayer_tin"),
		taxpayerName: t.text("taxpayer_name"),
		status: reportStatusEnum("status").notNull().default("draft"),
		formData: t
			.jsonb("form_data")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		templatePath: t.text("template_path").notNull(),
		outputPath: t.text("output_path"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		filedAt: t.timestamp("filed_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("bir_form_records_company_number_idx").on(t.companyId, t.formNumber),
		uniqueIndex("bir_0619f_generation_identity_idx")
			.on(
				t.companyId,
				sql`(${t.formData}->>'monthOf')`,
				sql`(${t.formData}->>'taxTypeCode')`,
				sql`(COALESCE(${t.formData}->>'originalFormId','0'))`
			)
			.where(
				sql`${t.formType} = '0619-F' AND ${t.formData}->>'fwtVersion' = '1' AND ${t.status} <> 'voided'`
			),
		uniqueIndex("bir_1601fq_generation_identity_idx")
			.on(
				t.companyId,
				sql`(${t.formData}->>'year')`,
				sql`(${t.formData}->>'quarter')`,
				sql`(COALESCE(${t.formData}->>'originalFormId','0'))`
			)
			.where(
				sql`${t.formType} = '1601-FQ' AND ${t.formData}->>'fqVersion' = '1' AND ${t.status} <> 'voided'`
			),
		uniqueIndex("bir_form_records_linked_0605_report_uidx")
			.on(t.reportRunId)
			.where(sql`form_type = '0605' AND report_run_id IS NOT NULL`),
		index("bir_2307_direction_period_idx")
			.on(t.companyId, sql`(${t.formData}->>'direction')`, t.filingYear, t.periodStart)
			.where(sql`${t.formType} = '2307' AND ${t.formData}->>'cwtVersion' = '1'`),
		uniqueIndex("bir_2307_reference_identity_idx")
			.on(
				t.companyId,
				sql`(${t.formData}->>'direction')`,
				sql`(regexp_replace(${t.formData}->>'payeeTin', '[^0-9]', '', 'g'))`,
				sql`(regexp_replace(${t.formData}->>'payorTin', '[^0-9]', '', 'g'))`,
				sql`(upper(trim(${t.formData}->>'certificateReference')))`,
				t.periodStart,
				t.periodEnd
			)
			.where(
				sql`${t.formType} = '2307' AND ${t.formData}->>'cwtVersion' = '1' AND ${t.status} <> 'voided' AND trim(COALESCE(${t.formData}->>'certificateReference', '')) <> ''`
			),
		index("bir_form_records_company_type_year_idx").on(t.companyId, t.formType, t.filingYear),
		index("bir_form_records_status_idx").on(t.status),
	]
)

export const birReportLines = createTable(
	"bir_report_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		reportRunId: t
			.integer("report_run_id")
			.notNull()
			.references(() => birReportRuns.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull(),
		sourceBookRecordId: t.integer("source_book_record_id"),
		category: t.text("category").notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		snapshot: t
			.jsonb("snapshot")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("bir_report_lines_run_line_idx").on(t.reportRunId, t.lineNo),
		index("bir_report_lines_source_idx").on(t.sourceBookRecordId),
	]
)

// A manifest is retained for every generated e-journal evidence file. The TXT
// content itself is intentionally not stored here; retention belongs to the
// approved document-storage policy rather than the transactional database.
export const eJournalExportManifests = createTable(
	"e_journal_export_manifests",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "set null" }),
		periodStart: t.timestamp("period_start", { mode: "date" }).notNull(),
		periodEnd: t.timestamp("period_end", { mode: "date" }).notNull(),
		layoutVersion: t.text("layout_version").notNull().default("EJOURNAL-TXT-1.0-DRAFT"),
		filters: t
			.jsonb("filters")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		sourceCount: t.integer("source_count").notNull().default(0),
		journalLineCount: t.integer("journal_line_count").notNull().default(0),
		checksum: t.text("checksum").notNull(),
		fileName: t.text("file_name").notNull(),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("e_journal_manifest_company_period_idx").on(t.companyId, t.periodStart, t.periodEnd),
		index("e_journal_manifest_company_checksum_idx").on(t.companyId, t.checksum),
	]
)

// ============================================================================
// BUSINESS INTELLIGENCE AND ANALYTICS
// ============================================================================

export const biCompanyDashboards = createTable(
	"bi_company_dashboards",
	t => ({
		companyId: t
			.text("company_id")
			.primaryKey()
			.references(() => companies.id, { onDelete: "cascade" }),
		definition: t.jsonb("definition").$type<CompanyBiDefinition>().notNull(),
		revision: t.integer("revision").notNull().default(1),
		updatedById: t.text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("bi_company_dashboards_updated_by_idx").on(t.updatedById),
		check("bi_company_dashboards_revision_positive", sql`${t.revision} > 0`),
		check("bi_company_dashboards_definition_object", sql`jsonb_typeof(${t.definition}) = 'object'`),
	]
)

export const biDashboardWidgets = createTable(
	"bi_dashboard_widgets",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		widgetType: t.text("widget_type").notNull(),
		title: t.text("title").notNull(),
		config: t
			.jsonb("config")
			.$type<Record<string, string | number | boolean | null>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		positionOrder: t.integer("position_order").notNull().default(1),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("bi_dashboard_widgets_user_idx").on(t.userId),
		index("bi_dashboard_widgets_user_position_idx").on(t.userId, t.positionOrder),
		index("bi_dashboard_widgets_active_idx").on(t.isActive),
	]
)

export const biKpiDefinitions = createTable(
	"bi_kpi_definitions",
	t => ({
		id: t.serial("id").primaryKey(),
		name: t.text("name").notNull(),
		metricType: t.text("metric_type").notNull(),
		targetValue: t.numeric("target_value", { precision: 16, scale: 2 }).notNull().default("0"),
		unit: t.text("unit"),
		description: t.text("description"),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("bi_kpi_definitions_metric_idx").on(t.metricType),
		index("bi_kpi_definitions_active_idx").on(t.isActive),
		uniqueIndex("bi_kpi_definitions_name_metric_idx").on(t.name, t.metricType),
	]
)

export const biAnnotations = createTable(
	"bi_annotations",
	t => ({
		id: t.serial("id").primaryKey(),
		widgetId: t.integer("widget_id").references(() => biDashboardWidgets.id, {
			onDelete: "set null",
		}),
		kpiId: t.integer("kpi_id").references(() => biKpiDefinitions.id, {
			onDelete: "set null",
		}),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		comment: t.text("comment").notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("bi_annotations_widget_idx").on(t.widgetId),
		index("bi_annotations_kpi_idx").on(t.kpiId),
		index("bi_annotations_user_idx").on(t.userId),
		index("bi_annotations_updated_idx").on(t.updatedAt),
	]
)

// ============================================================================
// TASK MANAGER
// ============================================================================

export const taskManagerTemplates = createTable(
	"task_manager_templates",
	t => ({
		id: t.serial("id").primaryKey(),
		templateCode: t.text("template_code").notNull(),
		templateName: t.text("template_name").notNull(),
		category: t.text("category").notNull(),
		defaultPriority: t.text("default_priority").notNull().default("Medium"),
		estimatedDays: t.integer("estimated_days").notNull().default(1),
		description: t.text(),
		sourceModule: t.text("source_module"),
		requiresDueDate: t.boolean("requires_due_date").notNull().default(false),
		requiresChecklist: t.boolean("requires_checklist").notNull().default(false),
		checklistItems: t
			.jsonb("checklist_items")
			.$type<Array<{ id: string; label: string; required?: boolean }>>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		status: t.text("status").notNull().default("Active"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("task_manager_templates_code_idx").on(t.templateCode),
		index("task_manager_templates_status_idx").on(t.status),
		index("task_manager_templates_category_idx").on(t.category),
	]
)

export const taskManagerTasks = createTable(
	"task_manager_tasks",
	t => ({
		id: t.serial("id").primaryKey(),
		taskCode: t.text("task_code").notNull(),
		title: t.text("title").notNull(),
		description: t.text(),
		category: t.text("category").notNull(),
		priority: t.text("priority").notNull().default("Medium"),
		status: t.text("status").notNull().default("Open"),
		assigneeId: t.text("assignee_id").references(() => users.id, { onDelete: "set null" }),
		assigneeName: t.text("assignee_name"),
		assignedById: t.text("assigned_by_id").references(() => users.id, { onDelete: "set null" }),
		assignedByName: t.text("assigned_by_name"),
		dueDate: t.timestamp("due_date", { mode: "date" }),
		startDate: t.timestamp("start_date", { mode: "date" }),
		completedAt: t.timestamp("completed_at", { mode: "date" }),
		completedById: t.text("completed_by_id").references(() => users.id, { onDelete: "set null" }),
		cancelledAt: t.timestamp("cancelled_at", { mode: "date" }),
		archivedAt: t.timestamp("archived_at", { mode: "date" }),
		templateId: t.integer("template_id").references(() => taskManagerTemplates.id, {
			onDelete: "set null",
		}),
		sourceModule: t.text("source_module"),
		sourceRecordId: t.text("source_record_id"),
		sourceRecordLabel: t.text("source_record_label"),
		sourceHref: t.text("source_href"),
		systemEventType: t.text("system_event_type"),
		checklistItems: t
			.jsonb("checklist_items")
			.$type<Array<{ id: string; label: string; completed: boolean; required?: boolean }>>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		notes: t.text(),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("task_manager_tasks_code_idx").on(t.taskCode),
		index("task_manager_tasks_status_idx").on(t.status),
		index("task_manager_tasks_due_date_idx").on(t.dueDate),
		index("task_manager_tasks_assignee_idx").on(t.assigneeId),
		index("task_manager_tasks_source_idx").on(t.sourceModule, t.sourceRecordId),
		index("task_manager_tasks_template_idx").on(t.templateId),
	]
)

export const taskManagerComments = createTable(
	"task_manager_comments",
	t => ({
		id: t.serial("id").primaryKey(),
		taskId: t
			.integer("task_id")
			.notNull()
			.references(() => taskManagerTasks.id, { onDelete: "cascade" }),
		authorId: t.text("author_id").references(() => users.id, { onDelete: "set null" }),
		authorName: t.text("author_name"),
		comment: t.text("comment").notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("task_manager_comments_task_idx").on(t.taskId),
		index("task_manager_comments_author_idx").on(t.authorId),
	]
)

export const taskManagerAuditEvents = createTable(
	"task_manager_audit_events",
	t => ({
		id: t.serial("id").primaryKey(),
		taskId: t.integer("task_id").references(() => taskManagerTasks.id, { onDelete: "cascade" }),
		templateId: t
			.integer("template_id")
			.references(() => taskManagerTemplates.id, { onDelete: "cascade" }),
		action: t.text("action").notNull(),
		actorId: t.text("actor_id").references(() => users.id, { onDelete: "set null" }),
		actorName: t.text("actor_name"),
		payload: t.jsonb("payload").$type<Record<string, unknown> | null>(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("task_manager_audit_task_idx").on(t.taskId),
		index("task_manager_audit_template_idx").on(t.templateId),
		index("task_manager_audit_action_idx").on(t.action),
	]
)

// ============================================================================
// ACCOUNTING ENGINE AND BOOKS
// ============================================================================

export const looseleafSourceDocuments = createTable(
	"looseleaf_source_documents",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		documentType: looseleafDocumentTypeEnum("document_type").notNull(),
		journalKind: looseleafJournalKindEnum("journal_kind").notNull().default("sales_book"),
		documentDate: t.timestamp("document_date", { mode: "date" }).notNull(),
		partyTin: t.text("party_tin"),
		partyName: t.text("party_name").notNull(),
		partyAddress: t.text("party_address"),
		invoiceNo: t.text("invoice_no"),
		referenceNo: t.text("reference_no").notNull(),
		sourceModule: t.text("source_module"),
		sourceRecordId: t.text("source_record_id"),
		postingStatus: t.text("posting_status").notNull().default("posted"),
		canonicalJournalEntryId: t
			.integer("canonical_journal_entry_id")
			.references(() => glJournalEntries.id, { onDelete: "set null" }),
		reversalOfId: t.integer("reversal_of_id"),
		description: t.text("description").notNull(),
		taxTreatment: looseleafTaxTreatmentEnum("tax_treatment").notNull().default("vatable"),
		grossAmount: t.numeric("gross_amount", { precision: 16, scale: 2 }).notNull(),
		vatRate: t.numeric("vat_rate", { precision: 8, scale: 6 }).notNull().default("0.12"),
		createdById: t.text("created_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("looseleaf_source_documents_company_source_idx").on(
			t.companyId,
			t.journalKind,
			t.sourceModule,
			t.sourceRecordId
		),
		uniqueIndex("looseleaf_source_documents_company_journal_reference_idx").on(
			t.companyId,
			t.journalKind,
			t.referenceNo
		),
		uniqueIndex("looseleaf_source_documents_canonical_journal_entry_idx").on(
			t.canonicalJournalEntryId
		),
		index("looseleaf_source_documents_company_date_idx").on(t.companyId, t.documentDate),
		index("looseleaf_source_documents_company_journal_date_idx").on(
			t.companyId,
			t.journalKind,
			t.documentDate
		),
		index("looseleaf_source_documents_vat_report_idx").on(
			t.companyId,
			t.postingStatus,
			t.journalKind,
			t.documentDate
		),
		index("looseleaf_source_documents_type_date_idx").on(t.documentType, t.documentDate),
	]
)

export const journalEntries = createTable(
	"journal_entries",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		entryNo: t.text("entry_no").notNull(),
		entryDate: t.timestamp("entry_date", { mode: "date" }).defaultNow().notNull(),
		sourceModule: t.text("source_module").notNull(),
		sourceDocumentType: t.text("source_document_type").notNull(),
		sourceDocumentId: t.text("source_document_id").notNull(),
		description: t.text("description").notNull(),
		status: journalStatusEnum("status").notNull().default("draft"),
		reversedEntryId: t.integer("reversed_entry_id"),
		postedById: t.text("posted_by_id").references(() => users.id, { onDelete: "set null" }),
		postedAt: t.timestamp("posted_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("journal_company_entry_idx").on(t.companyId, t.entryNo),
		index("journal_source_idx").on(t.sourceModule, t.sourceDocumentType, t.sourceDocumentId),
	]
)

export const journalEntryLines = createTable(
	"journal_entry_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		journalEntryId: t
			.integer("journal_entry_id")
			.notNull()
			.references(() => journalEntries.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull(),
		accountId: t
			.integer("account_id")
			.notNull()
			.references(() => chartOfAccounts.id, { onDelete: "restrict" }),
		debit: t.numeric("debit", { precision: 16, scale: 2 }).notNull().default("0"),
		credit: t.numeric("credit", { precision: 16, scale: 2 }).notNull().default("0"),
		memo: t.text("memo"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("journal_lines_entry_line_idx").on(t.journalEntryId, t.lineNo),
		index("journal_lines_account_idx").on(t.accountId),
	]
)

export const generalLedgerPostings = createTable(
	"general_ledger_postings",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		journalEntryLineId: t
			.integer("journal_entry_line_id")
			.notNull()
			.references(() => journalEntryLines.id, { onDelete: "cascade" }),
		accountId: t
			.integer("account_id")
			.notNull()
			.references(() => chartOfAccounts.id, { onDelete: "restrict" }),
		postingDate: t.timestamp("posting_date", { mode: "date" }).notNull(),
		debit: t.numeric("debit", { precision: 16, scale: 2 }).notNull().default("0"),
		credit: t.numeric("credit", { precision: 16, scale: 2 }).notNull().default("0"),
		runningBalance: t
			.numeric("running_balance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gl_postings_company_date_idx").on(t.companyId, t.postingDate),
		index("gl_postings_account_idx").on(t.accountId),
	]
)

export const trialBalanceRuns = createTable(
	"trial_balance_runs",
	t => ({
		id: t.serial("id").primaryKey(),
		runNo: t.text("run_no"),
		reportScope: t.text("report_scope").notNull().default("monthly"),
		companyName: t.text("company_name"),
		currencyCode: t.text("currency_code").notNull().default("PHP"),
		sourceFingerprint: t.text("source_fingerprint"),
		ledgerSnapshotAvailable: t.boolean("ledger_snapshot_available").notNull().default(false),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		periodId: t.integer("period_id").references(() => glPeriods.id, { onDelete: "set null" }),
		fiscalYear: t.text("fiscal_year"),
		periodLabel: t.text("period_label"),
		periodStart: t.timestamp("period_start", { mode: "date" }).notNull(),
		periodEnd: t.timestamp("period_end", { mode: "date" }).notNull(),
		status: t.text("status").notNull().default("generated"),
		mode: t.text("mode").notNull().default("draft"),
		totalDebit: t.numeric("total_debit", { precision: 16, scale: 2 }).notNull().default("0"),
		totalCredit: t.numeric("total_credit", { precision: 16, scale: 2 }).notNull().default("0"),
		variance: t.numeric("variance", { precision: 16, scale: 2 }).notNull().default("0"),
		isBalanced: t.boolean("is_balanced").notNull().default(false),
		sourceEntryCount: t.integer("source_entry_count").notNull().default(0),
		sourceLineCount: t.integer("source_line_count").notNull().default(0),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
		reviewedById: t.text("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
		reviewedAt: t.timestamp("reviewed_at", { mode: "date" }),
		exportedById: t.text("exported_by_id").references(() => users.id, { onDelete: "set null" }),
		exportedAt: t.timestamp("exported_at", { mode: "date" }),
		exportFormat: t.text("export_format"),
		finalizedById: t.text("finalized_by_id").references(() => users.id, { onDelete: "set null" }),
		finalizedAt: t.timestamp("finalized_at", { mode: "date" }),
		outputPath: t.text("output_path"),
		notes: t.text("notes"),
	}),
	t => [
		index("trial_balance_company_period_idx").on(t.companyId, t.periodStart, t.periodEnd),
		index("trial_balance_period_idx").on(t.periodId),
		index("trial_balance_status_idx").on(t.status),
		uniqueIndex("trial_balance_run_no_idx").on(t.runNo),
	]
)

export const trialBalanceRunLines = createTable(
	"trial_balance_run_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		trialBalanceRunId: t
			.integer("trial_balance_run_id")
			.notNull()
			.references(() => trialBalanceRuns.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull(),
		accountId: t
			.integer("account_id")
			.references(() => financeChartAccounts.id, { onDelete: "set null" }),
		accountCode: t.text("account_code").notNull(),
		accountName: t.text("account_name").notNull(),
		classification: t.text("classification"),
		normalBalance: accountNormalBalanceEnum("normal_balance"),
		beginningBalance: t
			.numeric("beginning_balance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		beginningBalanceSide: t.text("beginning_balance_side").notNull().default("zero"),
		periodDebit: t.numeric("period_debit", { precision: 16, scale: 2 }).notNull().default("0"),
		periodCredit: t.numeric("period_credit", { precision: 16, scale: 2 }).notNull().default("0"),
		endingDebit: t.numeric("ending_debit", { precision: 16, scale: 2 }).notNull().default("0"),
		endingCredit: t.numeric("ending_credit", { precision: 16, scale: 2 }).notNull().default("0"),
		variance: t.numeric("variance", { precision: 16, scale: 2 }).notNull().default("0"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("trial_balance_lines_run_line_idx").on(t.trialBalanceRunId, t.lineNo),
		index("trial_balance_lines_run_idx").on(t.trialBalanceRunId),
		index("trial_balance_lines_account_idx").on(t.accountId),
	]
)

export const trialBalanceAnnotations = createTable(
	"trial_balance_annotations",
	t => ({
		id: t.serial("id").primaryKey(),
		trialBalanceRunId: t
			.integer("trial_balance_run_id")
			.notNull()
			.references(() => trialBalanceRuns.id, { onDelete: "cascade" }),
		userId: t.text("user_id").references(() => users.id, { onDelete: "set null" }),
		authorName: t.text("author_name"),
		comment: t.text("comment").notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("trial_balance_annotations_run_idx").on(t.trialBalanceRunId),
		index("trial_balance_annotations_user_idx").on(t.userId),
	]
)

// Immutable reporting evidence. Source identifiers are copied rather than linked
// by cascading foreign keys so later journal changes cannot rewrite a saved run.
export const trialBalanceRunLedgerLines = createTable(
	"trial_balance_run_ledger_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		trialBalanceRunId: t
			.integer("trial_balance_run_id")
			.notNull()
			.references(() => trialBalanceRuns.id, { onDelete: "cascade" }),
		sourceLineId: t.integer("source_line_id").notNull(),
		entryId: t.integer("entry_id").notNull(),
		lineNo: t.integer("line_no").notNull(),
		accountCode: t.text("account_code").notNull(),
		entryDate: t.timestamp("entry_date", { mode: "date" }).notNull(),
		referenceNo: t.text("reference_no").notNull(),
		description: t.text("description").notNull(),
		sourceModule: t.text("source_module"),
		sourceDocumentType: t.text("source_document_type"),
		sourceRecordId: t.text("source_record_id"),
		debitAmount: t.numeric("debit_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		creditAmount: t.numeric("credit_amount", { precision: 16, scale: 2 }).notNull().default("0"),
	}),
	t => [
		uniqueIndex("trial_balance_ledger_run_source_idx").on(t.trialBalanceRunId, t.sourceLineId),
		index("trial_balance_ledger_run_account_date_idx").on(
			t.trialBalanceRunId,
			t.accountCode,
			t.entryDate
		),
	]
)

export const financialStatementRuns = createTable(
	"financial_statement_runs",
	t => ({
		id: t.serial("id").primaryKey(),
		runNo: t.text("run_no"),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),
		statementType: t.text("statement_type").notNull(),
		periodId: t.integer("period_id").references(() => glPeriods.id, { onDelete: "set null" }),
		fiscalYear: t.text("fiscal_year"),
		periodLabel: t.text("period_label"),
		periodStart: t.timestamp("period_start", { mode: "date" }).notNull(),
		periodEnd: t.timestamp("period_end", { mode: "date" }).notNull(),
		// Optional comparative period for variance columns.
		isComparative: t.boolean("is_comparative").notNull().default(false),
		comparativePeriodId: t
			.integer("comparative_period_id")
			.references(() => glPeriods.id, { onDelete: "set null" }),
		comparativeFiscalYear: t.text("comparative_fiscal_year"),
		comparativePeriodLabel: t.text("comparative_period_label"),
		// Lifecycle: draft | generated | reviewed | approved | exported | archived.
		status: t.text("status").notNull().default("generated"),
		// Source trial balance the statement was generated against, plus its validity
		// at generation time. Approval is blocked while the source TB is out of balance.
		trialBalanceRunId: t
			.integer("trial_balance_run_id")
			.references(() => trialBalanceRuns.id, { onDelete: "set null" }),
		trialBalanceVariance: t
			.numeric("trial_balance_variance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		isTrialBalanceBalanced: t.boolean("is_trial_balance_balanced").notNull().default(false),
		// Headline figure for the statement (net income, total assets, net cash change, etc.).
		netAmount: t.numeric("net_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		comparativeNetAmount: t
			.numeric("comparative_net_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		sourceEntryCount: t.integer("source_entry_count").notNull().default(0),
		sourceLineCount: t.integer("source_line_count").notNull().default(0),
		outputPath: t.text("output_path"),
		exportFormat: t.text("export_format"),
		notes: t.text("notes"),
		reopenReason: t.text("reopen_reason"),
		amendReason: t.text("amend_reason"),
		generatedById: t.text("generated_by_id").references(() => users.id, { onDelete: "set null" }),
		generatedAt: t.timestamp("generated_at", { mode: "date" }).defaultNow().notNull(),
		reviewedById: t.text("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
		reviewedAt: t.timestamp("reviewed_at", { mode: "date" }),
		approvedById: t.text("approved_by_id").references(() => users.id, { onDelete: "set null" }),
		approvedAt: t.timestamp("approved_at", { mode: "date" }),
		exportedById: t.text("exported_by_id").references(() => users.id, { onDelete: "set null" }),
		exportedAt: t.timestamp("exported_at", { mode: "date" }),
		archivedById: t.text("archived_by_id").references(() => users.id, { onDelete: "set null" }),
		archivedAt: t.timestamp("archived_at", { mode: "date" }),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("financial_statement_company_period_idx").on(t.companyId, t.periodStart, t.periodEnd),
		index("financial_statement_type_idx").on(t.statementType),
		index("financial_statement_status_idx").on(t.status),
		uniqueIndex("financial_statement_run_no_idx").on(t.runNo),
	]
)

export const financialStatementLines = createTable(
	"financial_statement_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		financialStatementRunId: t
			.integer("financial_statement_run_id")
			.notNull()
			.references(() => financialStatementRuns.id, { onDelete: "cascade" }),
		lineNo: t.integer("line_no").notNull(),
		section: t.text("section").notNull(),
		label: t.text("label").notNull(),
		accountId: t
			.integer("account_id")
			.references(() => financeChartAccounts.id, { onDelete: "set null" }),
		accountCode: t.text("account_code"),
		classification: t.text("classification"),
		normalBalance: accountNormalBalanceEnum("normal_balance"),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		comparativeAmount: t
			.numeric("comparative_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		variance: t.numeric("variance", { precision: 16, scale: 2 }).notNull().default("0"),
		isSubtotal: t.boolean("is_subtotal").notNull().default(false),
		isTotal: t.boolean("is_total").notNull().default(false),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("financial_statement_lines_run_line_idx").on(t.financialStatementRunId, t.lineNo),
		index("financial_statement_lines_run_idx").on(t.financialStatementRunId),
		index("financial_statement_lines_account_idx").on(t.accountId),
	]
)

export const financialStatementAnnotations = createTable(
	"financial_statement_annotations",
	t => ({
		id: t.serial("id").primaryKey(),
		financialStatementRunId: t
			.integer("financial_statement_run_id")
			.notNull()
			.references(() => financialStatementRuns.id, { onDelete: "cascade" }),
		userId: t.text("user_id").references(() => users.id, { onDelete: "set null" }),
		authorName: t.text("author_name"),
		comment: t.text("comment").notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("financial_statement_annotations_run_idx").on(t.financialStatementRunId),
		index("financial_statement_annotations_user_idx").on(t.userId),
	]
)

// ============================================================================
// AUDIT, BACKUP, AND DISASTER RECOVERY
// ============================================================================

export const auditLogs = createTable(
	"audit_logs",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "set null" }),
		branchId: t.integer("branch_id").references(() => branches.id, { onDelete: "set null" }),
		userId: t.text("user_id").references(() => users.id, { onDelete: "set null" }),
		userName: t.text("user_name"),
		action: auditActionEnum("action").notNull(),
		module: t.text("module").notNull(),
		entityName: t.text("entity_name").notNull(),
		entityId: t.text("entity_id"),
		activity: t.text("activity").notNull(),
		oldValues: t.jsonb("old_values").$type<Record<string, unknown> | null>(),
		newValues: t.jsonb("new_values").$type<Record<string, unknown> | null>(),
		ipAddress: t.text("ip_address"),
		userAgent: t.text("user_agent"),
		terminalId: t
			.integer("terminal_id")
			.references(() => posTerminals.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("audit_company_created_idx").on(t.companyId, t.createdAt),
		index("audit_company_branch_created_idx").on(t.companyId, t.branchId, t.createdAt),
		index("audit_company_terminal_created_idx").on(t.companyId, t.terminalId, t.createdAt),
		index("audit_company_module_action_created_idx").on(
			t.companyId,
			t.module,
			t.action,
			t.createdAt
		),
		index("audit_user_idx").on(t.userId),
		index("audit_module_idx").on(t.module),
	]
)

export const backupJobs = createTable(
	"backup_jobs",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "set null" }),
		backupType: t.text("backup_type").notNull(),
		status: backupStatusEnum("status").notNull().default("queued"),
		storagePath: t.text("storage_path"),
		checksum: t.text("checksum"),
		startedAt: t.timestamp("started_at", { mode: "date" }),
		completedAt: t.timestamp("completed_at", { mode: "date" }),
		requestedById: t.text("requested_by_id").references(() => users.id, { onDelete: "set null" }),
		errorMessage: t.text("error_message"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("backup_jobs_company_status_idx").on(t.companyId, t.status)]
)

export const disasterRecoveryTests = createTable(
	"disaster_recovery_tests",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t.text("company_id").references(() => companies.id, { onDelete: "set null" }),
		testNo: t.text("test_no").notNull().unique(),
		scenario: t.text("scenario").notNull(),
		recoveryPointObjectiveMinutes: t.integer("recovery_point_objective_minutes").notNull(),
		recoveryTimeObjectiveMinutes: t.integer("recovery_time_objective_minutes").notNull(),
		actualRecoveryMinutes: t.integer("actual_recovery_minutes"),
		status: reportStatusEnum("status").notNull().default("draft"),
		findings: t.text("findings"),
		testedById: t.text("tested_by_id").references(() => users.id, { onDelete: "set null" }),
		testedAt: t.timestamp("tested_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [index("dr_tests_company_status_idx").on(t.companyId, t.status)]
)

// ============================================================================
// BANK RECONCILIATION (task #25)
// ============================================================================

export const reconciliationSessionStatusEnum = pgEnum("reconciliation_session_status", [
	"Open",
	"InReview",
	"Closed",
])

export const reconciliationItemSideEnum = pgEnum("reconciliation_item_side", ["Statement", "Book"])

export const reconciliationItemSourceEnum = pgEnum("reconciliation_item_source", [
	"Bank Statement",
	"Manual",
	"Treasury",
	"Payments",
	"AP",
	"AR",
	"Billing",
	"POS Deposit",
])

export const reconciliationItemMatchStatusEnum = pgEnum("reconciliation_item_match_status", [
	"Unmatched",
	"Matched",
	"Excepted",
	"Locked",
])

export const reconciliationExceptionTypeEnum = pgEnum("reconciliation_exception_type", [
	"None",
	"Bank Charge",
	"Interest",
	"Duplicate",
	"Timing Difference",
	"Missing Book Entry",
	"Missing Statement Entry",
	"Correction",
])

export const reconciliationSessions = createTable(
	"reconciliation_sessions",
	t => ({
		id: t.serial("id").primaryKey(),
		bankAccountId: t
			.integer("bank_account_id")
			.notNull()
			.references(() => treasuryBankAccounts.id, { onDelete: "cascade" }),
		period: t.text("period").notNull(),
		openingBalance: t
			.numeric("opening_balance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		statementBalance: t
			.numeric("statement_balance", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		bookBalance: t.numeric("book_balance", { precision: 16, scale: 2 }).notNull().default("0"),
		matchedAmount: t.numeric("matched_amount", { precision: 16, scale: 2 }).notNull().default("0"),
		unreconciledAmount: t
			.numeric("unreconciled_amount", { precision: 16, scale: 2 })
			.notNull()
			.default("0"),
		variance: t.numeric("variance", { precision: 16, scale: 2 }).notNull().default("0"),
		tolerance: t.numeric("tolerance", { precision: 16, scale: 2 }).notNull().default("0.05"),
		status: reconciliationSessionStatusEnum("status").notNull().default("Open"),
		notes: t.text("notes"),
		closedAt: t.timestamp("closed_at", { mode: "date" }),
		closedById: t.text("closed_by_id").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("reconciliation_sessions_bank_idx").on(t.bankAccountId),
		index("reconciliation_sessions_status_idx").on(t.status),
		index("reconciliation_sessions_period_idx").on(t.period),
	]
)

export const reconciliationItems = createTable(
	"reconciliation_items",
	t => ({
		id: t.serial("id").primaryKey(),
		sessionId: t
			.integer("session_id")
			.notNull()
			.references(() => reconciliationSessions.id, { onDelete: "cascade" }),
		side: reconciliationItemSideEnum("side").notNull(),
		sourceModule: reconciliationItemSourceEnum("source_module").notNull().default("Manual"),
		sourceRef: t.text("source_ref"),
		transactionDate: t.timestamp("transaction_date", { mode: "date" }).notNull(),
		amount: t.numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
		reference: t.text("reference"),
		description: t.text("description"),
		matchStatus: reconciliationItemMatchStatusEnum("match_status").notNull().default("Unmatched"),
		exceptionType: reconciliationExceptionTypeEnum("exception_type").notNull().default("None"),
		matchedItemId: t.integer("matched_item_id"),
		resolutionNotes: t.text("resolution_notes"),
		lockedAt: t.timestamp("locked_at", { mode: "date" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("reconciliation_items_session_idx").on(t.sessionId),
		index("reconciliation_items_side_idx").on(t.side),
		index("reconciliation_items_match_status_idx").on(t.matchStatus),
		index("reconciliation_items_matched_idx").on(t.matchedItemId),
	]
)

export const reconciliationAuditEvents = createTable(
	"reconciliation_audit_events",
	t => ({
		id: t.serial("id").primaryKey(),
		sessionId: t
			.integer("session_id")
			.notNull()
			.references(() => reconciliationSessions.id, { onDelete: "cascade" }),
		itemId: t.integer("item_id"),
		action: t.text("action").notNull(),
		actorId: t.text("actor_id").references(() => users.id, { onDelete: "set null" }),
		actorName: t.text("actor_name"),
		payload: t.jsonb("payload").$type<Record<string, unknown> | null>(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("reconciliation_audit_session_idx").on(t.sessionId),
		index("reconciliation_audit_action_idx").on(t.action),
	]
)

// ============================================================================
// NAGER HOLIDAYS CACHE
// ============================================================================

export const nagerHolidaysCache = createTable(
	"nager_holidays_cache",
	t => ({
		country: t.text("country").notNull(),
		year: t.integer("year").notNull(),
		dates: t
			.jsonb("dates")
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'::jsonb`),
		fetchedAt: t.timestamp("fetched_at", { mode: "date" }).notNull().defaultNow(),
		createdAt: t.timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
	}),
	t => [
		primaryKey({ columns: [t.country, t.year], name: "nager_holidays_cache_pk" }),
		index("nager_holidays_cache_fetched_idx").on(t.fetchedAt),
	]
)

// ============================================================================
// RELATIONS
// ============================================================================

export const relations = defineRelations(
	{
		users,
		userPageAccess,
		twoFactors,
		userEsigns,
		sessions,
		accounts,
		passwordHistory,
		securityEvents,
		systemProviderProfile,
		invoicingSeedImports,
		companies,
		companyWorkspaceMemberships,
		companyOnboardingProgress,
		companyProfilePlaceholderBackups,
		setupChecklist,
		branches,
		posTerminals,
		chartOfAccounts,
		taxConfigurations,
		discountConfigurations,
		productsServices,
		productInventoryCounts,
		customers,
		receiptSequences,
		receiptTemplates,
		salesInvoices,
		salesInvoiceLines,
		salesDiscounts,
		salesPayments,
		transactionDocuments,
		eisSubmissions,
		eisDocumentUids,
		eisSubmissionAttempts,
		eisDispatchEvents,
		operationsReportFilings,
		operationsReportFilingReceipts,
		operationsReportFilingDeliveries,
		operationsReportFilingAcknowledgments,
		billingRecords,
		billingRecordLines,
		billingCollections,
		cashierShifts,
		xReadings,
		zReadings,
		journalEntries,
		journalEntryLines,
		generalLedgerPostings,
		auditLogs,
	},
	r => ({
		users: {
			workspaceMemberships: r.many.companyWorkspaceMemberships({ alias: "workspace_member" }),
			grantedWorkspaceMemberships: r.many.companyWorkspaceMemberships({
				alias: "workspace_grantor",
			}),
			sessions: r.many.sessions(),
			accounts: r.many.accounts(),
			pageAccess: r.many.userPageAccess({ alias: "user_page_access_owner" }),
			twoFactors: r.many.twoFactors(),
			esign: r.one.userEsigns({ from: r.users.id, to: r.userEsigns.userId }),
			completedSetups: r.many.setupChecklist(),
		},
		userPageAccess: {
			user: r.one.users({
				from: r.userPageAccess.userId,
				to: r.users.id,
				alias: "user_page_access_owner",
			}),
			grantedBy: r.one.users({
				from: r.userPageAccess.grantedById,
				to: r.users.id,
				alias: "user_page_access_grantor",
			}),
		},
		userEsigns: {
			user: r.one.users({ from: r.userEsigns.userId, to: r.users.id }),
		},
		sessions: {
			user: r.one.users({ from: r.sessions.userId, to: r.users.id }),
			activeCompany: r.one.companies({ from: r.sessions.activeCompanyId, to: r.companies.id }),
		},
		accounts: {
			user: r.one.users({ from: r.accounts.userId, to: r.users.id }),
		},
		twoFactors: {
			user: r.one.users({ from: r.twoFactors.userId, to: r.users.id }),
		},
		companies: {
			managingFirm: r.one.companies({
				from: r.companies.managingFirmCompanyId,
				to: r.companies.id,
				alias: "managed_company_firm",
			}),
			clientWorkspaces: r.many.companies({ alias: "managed_company_firm" }),
			workspaceMemberships: r.many.companyWorkspaceMemberships(),
			setupChecklist: r.one.setupChecklist({
				from: r.companies.id,
				to: r.setupChecklist.companyId,
			}),
			branches: r.many.branches(),
			accounts: r.many.chartOfAccounts(),
			products: r.many.productsServices(),
			customers: r.many.customers(),
			receiptTemplates: r.many.receiptTemplates(),
		},
		companyWorkspaceMemberships: {
			company: r.one.companies({
				from: r.companyWorkspaceMemberships.companyId,
				to: r.companies.id,
			}),
			user: r.one.users({
				from: r.companyWorkspaceMemberships.userId,
				to: r.users.id,
				alias: "workspace_member",
			}),
			grantedBy: r.one.users({
				from: r.companyWorkspaceMemberships.grantedByUserId,
				to: r.users.id,
				alias: "workspace_grantor",
			}),
		},
		setupChecklist: {
			company: r.one.companies({
				from: r.setupChecklist.companyId,
				to: r.companies.id,
			}),
			completedBy: r.one.users({
				from: r.setupChecklist.completedById,
				to: r.users.id,
			}),
		},
		branches: {
			company: r.one.companies({ from: r.branches.companyId, to: r.companies.id }),
			terminals: r.many.posTerminals(),
		},
		chartOfAccounts: {
			company: r.one.companies({
				from: r.chartOfAccounts.companyId,
				to: r.companies.id,
			}),
		},
		productsServices: {
			company: r.one.companies({
				from: r.productsServices.companyId,
				to: r.companies.id,
			}),
		},
		customers: {
			company: r.one.companies({ from: r.customers.companyId, to: r.companies.id }),
		},
		posTerminals: {
			branch: r.one.branches({ from: r.posTerminals.branchId, to: r.branches.id }),
		},
		receiptTemplates: {
			company: r.one.companies({ from: r.receiptTemplates.companyId, to: r.companies.id }),
		},
		salesInvoices: {
			company: r.one.companies({ from: r.salesInvoices.companyId, to: r.companies.id }),
			branch: r.one.branches({ from: r.salesInvoices.branchId, to: r.branches.id }),
			terminal: r.one.posTerminals({
				from: r.salesInvoices.terminalId,
				to: r.posTerminals.id,
			}),
			lines: r.many.salesInvoiceLines(),
			discounts: r.many.salesDiscounts(),
			payments: r.many.salesPayments(),
		},
		salesInvoiceLines: {
			invoice: r.one.salesInvoices({
				from: r.salesInvoiceLines.salesInvoiceId,
				to: r.salesInvoices.id,
			}),
		},
		salesDiscounts: {
			invoice: r.one.salesInvoices({
				from: r.salesDiscounts.salesInvoiceId,
				to: r.salesInvoices.id,
			}),
		},
		salesPayments: {
			invoice: r.one.salesInvoices({
				from: r.salesPayments.salesInvoiceId,
				to: r.salesInvoices.id,
			}),
		},
		billingRecords: {
			lines: r.many.billingRecordLines(),
			collections: r.many.billingCollections(),
		},
		billingRecordLines: {
			record: r.one.billingRecords({
				from: r.billingRecordLines.billingRecordId,
				to: r.billingRecords.id,
			}),
		},
		billingCollections: {
			record: r.one.billingRecords({
				from: r.billingCollections.billingRecordId,
				to: r.billingRecords.id,
			}),
		},
		journalEntries: {
			lines: r.many.journalEntryLines(),
		},
		journalEntryLines: {
			entry: r.one.journalEntries({
				from: r.journalEntryLines.journalEntryId,
				to: r.journalEntries.id,
			}),
			account: r.one.chartOfAccounts({
				from: r.journalEntryLines.accountId,
				to: r.chartOfAccounts.id,
			}),
		},
	})
)

// ============================================================================
// SCHEMA
// ============================================================================

// Append-only reviewed classifications. Corrections use reversing/replacement journals.
export const finalWithholdingRules = createTable(
	"final_withholding_rules",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id),
		category: t.text("category").notNull(),
		payableAccountId: t
			.integer("payable_account_id")
			.notNull()
			.references(() => financeChartAccounts.id),
		effectiveFrom: t.date("effective_from").notNull(),
		effectiveTo: t.date("effective_to").notNull(),
		configuration: t.jsonb("configuration").$type<Record<string, unknown>>().notNull(),
		reviewedById: t
			.text("reviewed_by_id")
			.notNull()
			.references(() => users.id),
		createdAt: t.timestamp("created_at").defaultNow().notNull(),
	}),
	t => [
		index("fwt_rules_company_idx").on(t.companyId),
		check("fwt_rules_category", sql`${t.category} IN ('WB', 'WF')`),
		check("fwt_rules_dates", sql`${t.effectiveFrom} <= ${t.effectiveTo}`),
	]
)

export const finalWithholdingEvents = createTable(
	"final_withholding_events",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id),
		ruleId: t
			.integer("rule_id")
			.notNull()
			.references(() => finalWithholdingRules.id),
		journalLineId: t
			.integer("journal_line_id")
			.notNull()
			.references(() => glJournalEntryLines.id),
		supplierId: t
			.integer("supplier_id")
			.notNull()
			.references(() => suppliers.id),
		purchaseInvoiceId: t.integer("purchase_invoice_id").references(() => apSupplierInvoices.id),
		recognitionDate: t.date("recognition_date").notNull(),
		taxBase: t.numeric("tax_base", { precision: 16, scale: 2 }).notNull(),
		taxWithheld: t.numeric("tax_withheld", { precision: 16, scale: 2 }).notNull(),
		snapshot: t.jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
		reviewedById: t
			.text("reviewed_by_id")
			.notNull()
			.references(() => users.id),
		createdAt: t.timestamp("created_at").defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("fwt_event_line_idx").on(t.journalLineId),
		index("fwt_events_period_idx").on(t.companyId, t.recognitionDate),
		check("fwt_events_amounts", sql`${t.taxBase} >= 0 AND ${t.taxWithheld} > 0`),
	]
)

export const finalWithholdingRemittances = createTable(
	"final_withholding_remittances",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id),
		formId: t
			.integer("form_id")
			.notNull()
			.references(() => birFormRecords.id),
		journalLineId: t
			.integer("journal_line_id")
			.notNull()
			.references(() => glJournalEntryLines.id),
		basicTax: t.numeric("basic_tax", { precision: 16, scale: 2 }).notNull(),
		paymentDate: t.date("payment_date").notNull(),
		snapshot: t.jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
		reviewedById: t
			.text("reviewed_by_id")
			.notNull()
			.references(() => users.id),
		createdAt: t.timestamp("created_at").defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("fwt_remittance_line_idx").on(t.journalLineId),
		index("fwt_remittance_form_idx").on(t.companyId, t.formId),
		check("fwt_remittance_positive", sql`${t.basicTax} > 0`),
	]
)

export const finalWithholdingQuarterReviews = createTable(
	"final_withholding_quarter_reviews",
	t => ({
		id: t.serial("id").primaryKey(),
		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id),
		eventId: t
			.integer("event_id")
			.notNull()
			.references(() => finalWithholdingEvents.id),
		destination: t.text("destination").notNull(),
		evidence: t.jsonb("evidence").$type<Record<string, unknown>>().notNull(),
		reviewedById: t
			.text("reviewed_by_id")
			.notNull()
			.references(() => users.id),
		createdAt: t.timestamp("created_at").defaultNow().notNull(),
	}),
	t => [
		uniqueIndex("fwt_quarter_review_event_idx").on(t.eventId),
		index("fwt_quarter_review_company_idx").on(t.companyId),
		check("fwt_quarter_destination", sql`${t.destination} IN ('1601-FQ','1602Q','1603Q')`),
	]
)

export const ewtReturns = createTable(
	"ewt_returns",
	t => ({
		id: t.serial("id").primaryKey(),

		companyId: t
			.text("company_id")
			.notNull()
			.references(() => companies.id, { onDelete: "cascade" }),

		formType: t.text("form_type").notNull(),

		taxableYear: t.integer("taxable_year").notNull(),

		// 01-12 for monthly, Q1-Q4 for quarterly, ANNUAL for yearly
		taxablePeriod: t.text("taxable_period").notNull(),

		filingDate: t.timestamp("filing_date", { mode: "date" }),

		status: t.text("status").notNull().default("Draft"),

		totalIncome: t
			.numeric("total_income", {
				precision: 16,
				scale: 2,
			})
			.notNull()
			.default("0"),

		totalTaxWithheld: t
			.numeric("total_tax_withheld", {
				precision: 16,
				scale: 2,
			})
			.notNull()
			.default("0"),

		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),

		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ewt_returns_company_idx").on(t.companyId),
		index("ewt_returns_form_period_idx").on(
			t.companyId,
			t.formType,
			t.taxableYear,
			t.taxablePeriod
		),
	]
)

export const ewtReturnDetails = createTable(
	"ewt_return_details",
	t => ({
		id: t.serial("id").primaryKey(),

		returnId: t
			.integer("return_id")
			.notNull()
			.references(() => ewtReturns.id, { onDelete: "cascade" }),

		invoiceId: t
			.integer("invoice_id")
			.references(() => apSupplierInvoices.id, { onDelete: "set null" }),

		supplierId: t.integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),

		atc: t.text("atc").notNull(),

		incomeAmount: t
			.numeric("income_amount", {
				precision: 16,
				scale: 2,
			})
			.notNull()
			.default("0"),

		taxRate: t
			.numeric("tax_rate", {
				precision: 7,
				scale: 4,
			})
			.notNull(),

		taxWithheld: t
			.numeric("tax_withheld", {
				precision: 16,
				scale: 2,
			})
			.notNull()
			.default("0"),

		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("ewt_return_details_return_idx").on(t.returnId),
		index("ewt_return_details_invoice_idx").on(t.invoiceId),
		index("ewt_return_details_supplier_idx").on(t.supplierId),
	]
)

// Explicit references avoid TypeScript's declaration-serialization limit while
// preserving each table/enum/relation type. Keep these keys in sync with schema.
type DatabaseSchema = {
	finalWithholdingQuarterReviews: typeof finalWithholdingQuarterReviews
	finalWithholdingRules: typeof finalWithholdingRules
	finalWithholdingEvents: typeof finalWithholdingEvents
	finalWithholdingRemittances: typeof finalWithholdingRemittances
	userRoleEnum: typeof userRoleEnum
	companyStatusEnum: typeof companyStatusEnum
	setupCompletionStatusEnum: typeof setupCompletionStatusEnum
	taxTypeEnum: typeof taxTypeEnum
	accountTypeEnum: typeof accountTypeEnum
	accountNormalBalanceEnum: typeof accountNormalBalanceEnum
	productTypeEnum: typeof productTypeEnum
	productStatusEnum: typeof productStatusEnum
	customerTypeEnum: typeof customerTypeEnum
	discountTypeEnum: typeof discountTypeEnum
	transactionStatusEnum: typeof transactionStatusEnum
	salesTypeEnum: typeof salesTypeEnum
	paymentMethodEnum: typeof paymentMethodEnum
	journalStatusEnum: typeof journalStatusEnum
	salesReturnConditionEnum: typeof salesReturnConditionEnum
	adjustmentDocumentTypeEnum: typeof adjustmentDocumentTypeEnum
	shiftStatusEnum: typeof shiftStatusEnum
	xReadingStatusEnum: typeof xReadingStatusEnum
	zReadingStatusEnum: typeof zReadingStatusEnum
	readingAutomationJobEnum: typeof readingAutomationJobEnum
	automationRunStatusEnum: typeof automationRunStatusEnum
	apPurchaseOrderStatusEnum: typeof apPurchaseOrderStatusEnum
	apInvoiceApprovalEnum: typeof apInvoiceApprovalEnum
	apInvoiceDiscrepancyEnum: typeof apInvoiceDiscrepancyEnum
	apPostingStatusEnum: typeof apPostingStatusEnum
	apVoucherStatusEnum: typeof apVoucherStatusEnum
	reportStatusEnum: typeof reportStatusEnum
	backupStatusEnum: typeof backupStatusEnum
	branchStatusEnum: typeof branchStatusEnum
	posTerminalStatusEnum: typeof posTerminalStatusEnum
	auditActionEnum: typeof auditActionEnum
	users: typeof users
	invoicingSeedImports: typeof invoicingSeedImports
	userPageAccess: typeof userPageAccess
	twoFactors: typeof twoFactors
	userEsigns: typeof userEsigns
	sessions: typeof sessions
	accounts: typeof accounts
	verifications: typeof verifications
	passwordHistory: typeof passwordHistory
	securityEvents: typeof securityEvents
	systemProviderProfile: typeof systemProviderProfile
	companies: typeof companies
	companyWorkspaceMemberships: typeof companyWorkspaceMemberships
	companyOnboardingProgress: typeof companyOnboardingProgress
	companyProfilePlaceholderBackups: typeof companyProfilePlaceholderBackups
	setupChecklist: typeof setupChecklist
	branches: typeof branches
	posTerminals: typeof posTerminals
	chartOfAccounts: typeof chartOfAccounts
	taxConfigurations: typeof taxConfigurations
	discountConfigurations: typeof discountConfigurations
	productsServices: typeof productsServices
	productInventoryCounts: typeof productInventoryCounts
	customers: typeof customers
	receiptSequences: typeof receiptSequences
	receiptTemplates: typeof receiptTemplates
	salesInvoices: typeof salesInvoices
	salesInvoiceLines: typeof salesInvoiceLines
	salesDiscounts: typeof salesDiscounts
	salesPayments: typeof salesPayments
	transactionDocuments: typeof transactionDocuments
	eisSubmissions: typeof eisSubmissions
	eisDocumentUids: typeof eisDocumentUids
	eisSubmissionAttempts: typeof eisSubmissionAttempts
	eisDispatchEvents: typeof eisDispatchEvents
	operationsReportFilings: typeof operationsReportFilings
	operationsReportFilingReceipts: typeof operationsReportFilingReceipts
	operationsReportFilingDeliveries: typeof operationsReportFilingDeliveries
	operationsReportFilingAcknowledgments: typeof operationsReportFilingAcknowledgments
	voidTransactions: typeof voidTransactions
	refundTransactions: typeof refundTransactions
	salesReturns: typeof salesReturns
	adjustmentDocuments: typeof adjustmentDocuments
	billingRecords: typeof billingRecords
	billingRecordLines: typeof billingRecordLines
	billingCollections: typeof billingCollections
	lguFmsStatusEnum: typeof lguFmsStatusEnum
	lguFmsQuarterEnum: typeof lguFmsQuarterEnum
	treasuryTransactionTypeEnum: typeof treasuryTransactionTypeEnum
	treasuryTransactionStatusEnum: typeof treasuryTransactionStatusEnum
	glCurrencies: typeof glCurrencies
	glPeriods: typeof glPeriods
	financeChartAccounts: typeof financeChartAccounts
	suppliers: typeof suppliers
	glJournalEntries: typeof glJournalEntries
	glJournalEntryLines: typeof glJournalEntryLines
	apPurchaseOrders: typeof apPurchaseOrders
	apPurchaseOrderLines: typeof apPurchaseOrderLines
	apSupplierInvoices: typeof apSupplierInvoices
	apSupplierInvoiceLines: typeof apSupplierInvoiceLines
	apVouchers: typeof apVouchers
	taxTypes: typeof taxTypes
	retiredAccountingRecords: typeof retiredAccountingRecords
	taxScheduleTemplates: typeof taxScheduleTemplates
	taxComputationRecords: typeof taxComputationRecords
	journalBatches: typeof journalBatches
	journalBatchLines: typeof journalBatchLines
	journalBatchAuditEvents: typeof journalBatchAuditEvents
	treasuryBankAccounts: typeof treasuryBankAccounts
	treasuryBankTransactions: typeof treasuryBankTransactions
	fundReleaseRecords: typeof fundReleaseRecords
	fundReleaseLineItems: typeof fundReleaseLineItems
	expenditureReportRecords: typeof expenditureReportRecords
	expenditureReportLineItems: typeof expenditureReportLineItems
	cashierShifts: typeof cashierShifts
	xReadings: typeof xReadings
	zReadings: typeof zReadings
	readingAutomationRuns: typeof readingAutomationRuns
	birReportRuns: typeof birReportRuns
	eJournalExportManifests: typeof eJournalExportManifests
	birFormRecords: typeof birFormRecords
	birFilingReminders: typeof birFilingReminders
	biDashboardWidgets: typeof biDashboardWidgets
	biCompanyDashboards: typeof biCompanyDashboards
	biKpiDefinitions: typeof biKpiDefinitions
	biAnnotations: typeof biAnnotations
	taskManagerTemplates: typeof taskManagerTemplates
	taskManagerTasks: typeof taskManagerTasks
	taskManagerComments: typeof taskManagerComments
	taskManagerAuditEvents: typeof taskManagerAuditEvents
	journalEntries: typeof journalEntries
	journalEntryLines: typeof journalEntryLines
	generalLedgerPostings: typeof generalLedgerPostings
	trialBalanceRuns: typeof trialBalanceRuns
	trialBalanceRunLines: typeof trialBalanceRunLines
	trialBalanceAnnotations: typeof trialBalanceAnnotations
	trialBalanceRunLedgerLines: typeof trialBalanceRunLedgerLines
	financialStatementRuns: typeof financialStatementRuns
	financialStatementLines: typeof financialStatementLines
	financialStatementAnnotations: typeof financialStatementAnnotations
	auditLogs: typeof auditLogs
	backupJobs: typeof backupJobs
	disasterRecoveryTests: typeof disasterRecoveryTests
	reconciliationSessionStatusEnum: typeof reconciliationSessionStatusEnum
	reconciliationItemSideEnum: typeof reconciliationItemSideEnum
	reconciliationItemSourceEnum: typeof reconciliationItemSourceEnum
	reconciliationItemMatchStatusEnum: typeof reconciliationItemMatchStatusEnum
	reconciliationExceptionTypeEnum: typeof reconciliationExceptionTypeEnum
	reconciliationSessions: typeof reconciliationSessions
	reconciliationItems: typeof reconciliationItems
	reconciliationAuditEvents: typeof reconciliationAuditEvents
} & typeof relations

export const schema: DatabaseSchema = Object.assign(
	{ finalWithholdingQuarterReviews },
	{ finalWithholdingRules, finalWithholdingEvents, finalWithholdingRemittances },
	{
		userRoleEnum,
		companyStatusEnum,
		setupCompletionStatusEnum,
		taxTypeEnum,
		accountTypeEnum,
		accountNormalBalanceEnum,
		productTypeEnum,
		productStatusEnum,
		customerTypeEnum,
		discountTypeEnum,
		transactionStatusEnum,
		salesTypeEnum,
		paymentMethodEnum,
		journalStatusEnum,
		salesReturnConditionEnum,
		adjustmentDocumentTypeEnum,
		shiftStatusEnum,
		xReadingStatusEnum,
		zReadingStatusEnum,
		readingAutomationJobEnum,
		automationRunStatusEnum,
		apPurchaseOrderStatusEnum,
		apInvoiceApprovalEnum,
		apInvoiceDiscrepancyEnum,
		apPostingStatusEnum,
		apVoucherStatusEnum,
		reportStatusEnum,
		backupStatusEnum,
		branchStatusEnum,
		posTerminalStatusEnum,
		auditActionEnum,
		users,
		userPageAccess,
		twoFactors,
		userEsigns,
		sessions,
		accounts,
		verifications,
		passwordHistory,
		securityEvents,
		systemProviderProfile,
		invoicingSeedImports,
		companies,
		companyWorkspaceMemberships,
		companyOnboardingProgress,
		companyProfilePlaceholderBackups,
		setupChecklist,
		branches,
		posTerminals,
		chartOfAccounts,
		taxConfigurations,
		discountConfigurations,
		productsServices,
		productInventoryCounts,
		customers,
		receiptSequences,
		receiptTemplates,
		salesInvoices,
		salesInvoiceLines,
		salesDiscounts,
		salesPayments,
		transactionDocuments,
		eisSubmissions,
		eisDocumentUids,
		eisSubmissionAttempts,
		eisDispatchEvents,
		operationsReportFilings,
		operationsReportFilingReceipts,
		operationsReportFilingDeliveries,
		operationsReportFilingAcknowledgments,
		voidTransactions,
		refundTransactions,
		salesReturns,
		adjustmentDocuments,
		billingRecords,
		billingRecordLines,
		billingCollections,
		lguFmsStatusEnum,
		lguFmsQuarterEnum,
		treasuryTransactionTypeEnum,
		treasuryTransactionStatusEnum,
		glCurrencies,
		glPeriods,
		financeChartAccounts,
		suppliers,
		glJournalEntries,
		glJournalEntryLines,
		apPurchaseOrders,
		apPurchaseOrderLines,
		apSupplierInvoices,
		apSupplierInvoiceLines,
		apVouchers,
		taxTypes,
		retiredAccountingRecords,
		taxScheduleTemplates,
		taxComputationRecords,
		journalBatches,
		journalBatchLines,
		journalBatchAuditEvents,
		treasuryBankAccounts,
		treasuryBankTransactions,
		fundReleaseRecords,
		fundReleaseLineItems,
		expenditureReportRecords,
		expenditureReportLineItems,
		cashierShifts,
		xReadings,
		zReadings,
		readingAutomationRuns,
		birReportRuns,
		eJournalExportManifests,
		birFormRecords,
		birFilingReminders,
		biDashboardWidgets,
		biCompanyDashboards,
		biKpiDefinitions,
		biAnnotations,
		taskManagerTemplates,
		taskManagerTasks,
		taskManagerComments,
		taskManagerAuditEvents,
		journalEntries,
		journalEntryLines,
		generalLedgerPostings,
		trialBalanceRuns,
		trialBalanceRunLines,
		trialBalanceAnnotations,
		trialBalanceRunLedgerLines,
		financialStatementRuns,
		financialStatementLines,
		financialStatementAnnotations,
		auditLogs,
		backupJobs,
		disasterRecoveryTests,
		reconciliationSessionStatusEnum,
		reconciliationItemSideEnum,
		reconciliationItemSourceEnum,
		reconciliationItemMatchStatusEnum,
		reconciliationExceptionTypeEnum,
		reconciliationSessions,
		reconciliationItems,
		reconciliationAuditEvents,
	},
	relations
)
