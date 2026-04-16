import { createFinanceModuleContract } from "../finance-core/finance-core.contract.js"

export const auditReportsContract = createFinanceModuleContract({
	path: "/audit-reports",
	label: "Audit Reports",
	tag: "Audit Reports",
})

export type AuditReportsContract = typeof auditReportsContract
