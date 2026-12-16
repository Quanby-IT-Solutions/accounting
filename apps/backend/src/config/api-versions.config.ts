import { v1Contract } from "@repo/contracts"

type VersionRegistry = Record<string, { contract: unknown }>

// ── Versioned Contracts ──────────────────────────────────────────────
// Imported by controllers: @Implement(v1.users.list)

export { v1Contract as v1 }

// Future versions:
// export { v2Contract as v2 } from "@repo/contracts"

// ── Version Registry ─────────────────────────────────────────────────
// Used by swagger and auth config

const salesInvoices = Object.fromEntries(
	Object.entries(v1Contract.salesInvoices).filter(([method]) => method !== "recordPayment")
)
const einvoiceFunctional = Object.fromEntries(
	Object.entries(v1Contract.einvoiceFunctional).filter(
		([method]) => method !== "statutoryBook" && method !== "sendReceipt"
	)
)

const activeInvoiceContract = {
	accountDeletion: v1Contract.accountDeletion,
	accountingAudit: v1Contract.accountingAudit,
	applicantOnboarding: v1Contract.applicantOnboarding,
	branchRequests: v1Contract.branchRequests,
	einvoiceFunctional,
	health: v1Contract.health,
	incidentReports: v1Contract.incidentReports,
	mobileApp: v1Contract.mobileApp,
	notifications: v1Contract.notifications,
	// RON-357: administrator-only, read-only audit trail.
	offlineAuditTrail: v1Contract.offlineAuditTrail,
	operationsReport: v1Contract.operationsReport,
	releaseLog: v1Contract.releaseLog,
	salesInvoices,
	securityEvents: v1Contract.securityEvents,
	systemAdmin: v1Contract.systemAdmin,
	users: v1Contract.users,
}

export const API_VERSIONS: VersionRegistry = {
	v1: { contract: activeInvoiceContract },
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
