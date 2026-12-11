import type { CurrentActor } from "@/common/security/actor-policy"

export type EisReportingScope = {
	companyId: string
	ownBillingOnly: boolean
}

export function isReportingCompanyId(value: string) {
	return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value)
}

export function loadEspOwnBillingCompanyId(env: NodeJS.ProcessEnv = process.env) {
	const companyId = env.ESP_OWN_BILLING_COMPANY_ID ?? ""
	return isReportingCompanyId(companyId) ? companyId : null
}

export function canClassifyEspOwnBilling(
	companyId: string,
	actor:
		| Pick<
				CurrentActor,
				"companyId" | "homeCompanyId" | "isAdmin" | "isClientWorkspace" | "workspaceRole"
		  >
		| undefined,
	env: NodeJS.ProcessEnv = process.env
) {
	return Boolean(
		companyId === loadEspOwnBillingCompanyId(env) &&
		actor?.companyId === companyId &&
		(actor.homeCompanyId ?? actor.companyId) === companyId &&
		!actor.isClientWorkspace &&
		actor.workspaceRole !== "viewer" &&
		actor.isAdmin === true
	)
}

export function loadEisReportingScope(
	env: NodeJS.ProcessEnv = process.env
): EisReportingScope | null {
	const companyId = env.BIR_EIS_COMPANY_ID?.trim() ?? ""
	const espCompanyId = loadEspOwnBillingCompanyId(env)
	if (!espCompanyId || !isReportingCompanyId(companyId)) return null
	return { companyId, ownBillingOnly: companyId === espCompanyId }
}

export function isEisSubmissionInReportingScope(
	scope: EisReportingScope | null | undefined,
	companyId: string,
	evidence: { ownBilling?: unknown }
) {
	return Boolean(
		scope &&
		scope.companyId === companyId &&
		(scope.ownBillingOnly === false ||
			(scope.ownBillingOnly === true && evidence.ownBilling === true))
	)
}
