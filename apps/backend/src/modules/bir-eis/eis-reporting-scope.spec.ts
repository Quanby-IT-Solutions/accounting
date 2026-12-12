import type { CurrentActor } from "@/common/security/actor-policy"

import { canClassifyEspOwnBilling, isEisSubmissionInReportingScope } from "./eis-reporting-scope"

const companyId = "esp-company"
const env = { ESP_OWN_BILLING_COMPANY_ID: companyId }
const actor = { companyId, homeCompanyId: companyId, isAdmin: true } satisfies Partial<CurrentActor>

it("only permits an administrator in the configured ESP home workspace to mark own billing", () => {
	expect(canClassifyEspOwnBilling(companyId, actor, env)).toBe(true)
	expect(canClassifyEspOwnBilling(companyId, undefined, env)).toBe(false)
	expect(canClassifyEspOwnBilling(companyId, { ...actor, isAdmin: false }, env)).toBe(false)
	expect(canClassifyEspOwnBilling(companyId, { ...actor, workspaceRole: "viewer" }, env)).toBe(
		false
	)
	expect(canClassifyEspOwnBilling(companyId, { ...actor, isClientWorkspace: true }, env)).toBe(
		false
	)
	expect(canClassifyEspOwnBilling(companyId, { ...actor, homeCompanyId: "client" }, env)).toBe(
		false
	)
	expect(canClassifyEspOwnBilling("another-company", actor, env)).toBe(false)
	expect(canClassifyEspOwnBilling(companyId, actor, {})).toBe(false)
})

it("rejects unclassified ESP jobs including legacy entries and cross-company entries before transmission", () => {
	const scope = { companyId, ownBillingOnly: true }
	expect(isEisSubmissionInReportingScope(scope, companyId, { ownBilling: true })).toBe(true)
	expect(isEisSubmissionInReportingScope(scope, companyId, { ownBilling: false })).toBe(false)
	expect(isEisSubmissionInReportingScope(scope, companyId, { ownBilling: "true" })).toBe(false)
	expect(isEisSubmissionInReportingScope(scope, companyId, {})).toBe(false)
	expect(isEisSubmissionInReportingScope(scope, "client-company", { ownBilling: true })).toBe(false)
	expect(isEisSubmissionInReportingScope(undefined, companyId, { ownBilling: true })).toBe(false)
})
