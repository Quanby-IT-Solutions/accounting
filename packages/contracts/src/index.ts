/**
 * @repo/contracts
 * Shared oRPC contracts for type-safe API communication
 */

// Export version contracts and types
export * from "./contracts.js"
export * from "./app-roles.js"
export * from "./app-routes.js"
export * from "./ocr-upload.js"
export * from "./invoice-calculation.js"
export * from "./bir-functional.js"
export * from "./product-identity.js"
export * from "./modules/v1/applicant-onboarding/applicant-onboarding.contract.js"
export * from "./modules/v1/applicant-onboarding/applicant-onboarding.schema.js"
export * from "./modules/v1/branch-requests/branch-requests.contract.js"
export * from "./modules/v1/branch-requests/branch-requests.schema.js"
export {
	RbeTaxRegimeSchema,
	VatOnLocalSalesRemittanceSchema,
	VatOnLocalSalesSummarySchema,
	vatLocalSalesBuyerType,
	WithholdingTaxAllocationSchema,
	type RbeTaxRegime,
	type VatOnLocalSalesRemittance,
	type VatOnLocalSalesSummary,
	type VatRemittanceReferences,
	type WithholdingTaxAllocation,
} from "./modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"
export {
	materialChangeImpactLabels,
	type MaterialChangeImpact,
} from "./modules/v1/release-log/release-log.contract.js"

// Re-export useful types from @orpc packages for convenience
export type { ContractRouter } from "@orpc/contract"

export * from "./invoice-report.js"
