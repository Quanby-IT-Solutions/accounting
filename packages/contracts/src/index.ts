/**
 * @repo/contracts
 * Shared oRPC contracts for type-safe API communication
 */

// Export version contracts and types
export * from "./contracts.js"
export * from "./app-roles.js"
export * from "./app-routes.js"
export * from "./accounting-schedule-types.js"
export * from "./ocr-upload.js"
export * from "./invoice-calculation.js"
export * from "./bir-functional.js"
export * from "./payroll.js"
export * from "./chart-account-import.js"
export * from "./property-equipment.js"

// Re-export useful types from @orpc packages for convenience
export type { ContractRouter } from "@orpc/contract"
