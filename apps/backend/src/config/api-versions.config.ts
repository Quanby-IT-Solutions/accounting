import { v1Contract } from "@repo/contracts"

type VersionRegistry = Record<string, { contract: unknown }>

// ── Versioned Contracts ──────────────────────────────────────────────
// Imported by controllers: @Implement(v1.users.list)

export { v1Contract as v1 }

// Future versions:
// export { v2Contract as v2 } from "@repo/contracts"

// ── Version Registry ─────────────────────────────────────────────────
// Used by swagger and auth config

const activeAccountingContract = {
	accountingAudit: v1Contract.accountingAudit,
	accountingEngine: v1Contract.accountingEngine,
	accountsPayable: v1Contract.accountsPayable,
	adjustmentDocuments: v1Contract.adjustmentDocuments,
	adjustmentSummary: v1Contract.adjustmentSummary,
	arInvoices: v1Contract.arInvoices,
	biAnnotations: v1Contract.biAnnotations,
	biDashboard: v1Contract.biDashboard,
	biDashboardWidgets: v1Contract.biDashboardWidgets,
	biKpis: v1Contract.biKpis,
	companyBiDashboard: v1Contract.companyBiDashboard,
	billingCollections: v1Contract.billingCollections,
	billingRecords: v1Contract.billingRecords,
	birForms: v1Contract.birForms,
	birTechnical: v1Contract.birTechnical,
	birReports: v1Contract.birReports,
	discounts: v1Contract.discounts,
	eJournal: v1Contract.eJournal,
	einvoiceFunctional: v1Contract.einvoiceFunctional,
	financialStatements: v1Contract.financialStatements,
	glAccountBalances: v1Contract.glAccountBalances,
	glChartAccounts: v1Contract.glChartAccounts,
	glCurrencies: v1Contract.glCurrencies,
	glJournalEntries: v1Contract.glJournalEntries,
	glLedger: v1Contract.glLedger,
	glPeriods: v1Contract.glPeriods,
	health: v1Contract.health,
	looseleafBooks: v1Contract.looseleafBooks,
	notifications: v1Contract.notifications,
	payments: v1Contract.payments,
	reconciliationItems: v1Contract.reconciliationItems,
	reconciliationSessions: v1Contract.reconciliationSessions,
	refundTransactions: v1Contract.refundTransactions,
	salesInvoices: v1Contract.salesInvoices,
	salesReturns: v1Contract.salesReturns,
	securityEvents: v1Contract.securityEvents,
	suppliers: v1Contract.suppliers,
	taskManagerAuditEvents: v1Contract.taskManagerAuditEvents,
	taskManagerComments: v1Contract.taskManagerComments,
	taskManagerTasks: v1Contract.taskManagerTasks,
	taskManagerTemplates: v1Contract.taskManagerTemplates,
	taxManagement: v1Contract.taxManagement,
	treasuryBankAccounts: v1Contract.treasuryBankAccounts,
	treasuryBankTransactions: v1Contract.treasuryBankTransactions,
	treasuryCashPosition: v1Contract.treasuryCashPosition,
	treasuryReleaseUtilization: v1Contract.treasuryReleaseUtilization,
	trialBalance: v1Contract.trialBalance,
	users: v1Contract.users,
	voidTransactions: v1Contract.voidTransactions,
	xReadings: v1Contract.xReadings,
	zReadings: v1Contract.zReadings,
}

export const API_VERSIONS: VersionRegistry = {
	v1: { contract: activeAccountingContract },
	// v2: { contract: v2Contract },
}

export type VersionKey = keyof typeof API_VERSIONS

/**
 * Get all registered version keys (e.g., ["v1", "v2"])
 */
export function getVersionKeys(): VersionKey[] {
	return Object.keys(API_VERSIONS) as VersionKey[]
}

/**
 * Get the versioned contract for a specific version
 */
export function getVersionContract(version: string) {
	return API_VERSIONS[version as VersionKey]?.contract
}
