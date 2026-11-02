export const SETUP_FLOW_STEPS = [
	{
		key: "company",
		label: "Company",
		title: "Company Profile",
		href: "/accounting/company-profile",
	},
	{
		key: "accounts",
		label: "Accounts",
		title: "Chart of Accounts",
		href: "/accounting/chart-of-accounts",
	},
	{ key: "tax", label: "Tax", title: "Tax Configuration", href: "/accounting/tax-configuration" },
	{
		key: "template",
		label: "Template",
		title: "Invoice Template",
		href: "/accounting/receipt-template",
	},
	{
		key: "opening",
		label: "Opening",
		title: "Opening Trial Balance",
		href: "/accounting/opening-trial-balance",
	},
] as const

export type SetupStepKey = (typeof SETUP_FLOW_STEPS)[number]["key"]
export type SetupProgressState = {
	companyId: string | null
	registeredBirForms?: string[]
	isComplete: boolean
	onboardingFinished: boolean
	skippedSteps: SetupStepKey[]
	setupSteps: Record<SetupStepKey, boolean>
}

export const EMPTY_SETUP_PROGRESS: SetupProgressState = {
	companyId: null,
	registeredBirForms: [],
	isComplete: false,
	onboardingFinished: false,
	skippedSteps: [],
	setupSteps: { company: false, accounts: false, tax: false, template: false, opening: false },
}

export function normalizeSetupProgress(value: unknown): SetupProgressState {
	if (!value || typeof value !== "object") return EMPTY_SETUP_PROGRESS
	const state = value as Partial<SetupProgressState>
	return {
		companyId: typeof state.companyId === "string" ? state.companyId : null,
		registeredBirForms:
			typeof state.companyId === "string" && Array.isArray(state.registeredBirForms)
				? state.registeredBirForms.filter((code): code is string => typeof code === "string")
				: [],
		isComplete: state.isComplete === true,
		// Completed existing companies retain access when adopting the new onboarding flow.
		onboardingFinished: state.onboardingFinished === true || state.isComplete === true,
		skippedSteps: SETUP_FLOW_STEPS.filter(step => state.skippedSteps?.includes(step.key)).map(
			step => step.key
		),
		setupSteps: Object.fromEntries(
			SETUP_FLOW_STEPS.map(step => [step.key, state.setupSteps?.[step.key] === true])
		) as Record<SetupStepKey, boolean>,
	}
}

export function setupStepStatus(state: SetupProgressState, step: SetupStepKey) {
	return state.setupSteps[step]
		? "Saved"
		: state.skippedSteps.includes(step)
			? "Skipped — needs setup"
			: "Needs setup"
}

export function pendingSetupRoutes(state: SetupProgressState) {
	return SETUP_FLOW_STEPS.filter(step => !state.setupSteps[step.key]).map(step => step.href)
}

export type SetupDraft = Record<string, string>
export type SetupDrafts = Partial<Record<SetupStepKey, SetupDraft>>

export function companyDraftTemplateDefaults(draft?: SetupDraft) {
	if (!draft) return {}
	const taxRegime = draft.businessTaxRegime
		?.trim()
		.toLowerCase()
		.replace(/[-\s]+/g, "_")
	return {
		brandName: draft.tradeName || draft.legalName || "",
		brandSubtitle: draft.legalName || "",
		logoUrl: draft.logoUrl || "",
		logoAlt: draft.logoAlt || "",
		sellerRegisteredName: draft.legalName || "",
		sellerTin: draft.tin || "",
		sellerAddress: draft.businessAddress || "",
		sellerVatRegistrationType:
			taxRegime === "vat" || taxRegime === "vat_registered"
				? ("vat" as const)
				: taxRegime === "non_vat" || taxRegime === "non_vat_registered"
					? ("non_vat" as const)
					: ("unconfigured" as const),
	}
}
