import { cache } from "react"
import { unstable_rethrow } from "next/navigation"

import { getCookieHeader } from "@/core/lib/cookie-utils"
import {
	EMPTY_SETUP_PROGRESS,
	normalizeSetupProgress,
	type SetupProgressState,
} from "@/core/lib/setup-progress"
import { getApiUrl } from "@/core/lib/utils"

export const SETUP_START_PATH = "/accounting/company-profile"

const SETUP_ROUTE_PREFIXES = [
	SETUP_START_PATH,
	"/accounting/chart-of-accounts",
	"/accounting/tax-configuration",
	"/accounting/receipt-template",
	"/accounting/opening-trial-balance",
	"/accounting/products-services",
	"/accounting/customers",
	"/accounting/user-management",
	"/accounting/users-roles",
] as const

type SetupRequirementKey =
	| "companyProfile"
	| "chartOfAccounts"
	| "taxConfiguration"
	| "documentSeries"
	| "openingTrialBalance"
	| "productsServices"
	| "customers"
	| "usersRoles"

export type SetupCompletionState = SetupProgressState & {
	requirements: Record<SetupRequirementKey, boolean>
}

const INCOMPLETE_STATE: SetupCompletionState = {
	...EMPTY_SETUP_PROGRESS,
	requirements: {
		companyProfile: false,
		chartOfAccounts: false,
		taxConfiguration: false,
		documentSeries: false,
		openingTrialBalance: false,
		productsServices: false,
		customers: false,
		usersRoles: false,
	},
}

export function isSetupRoute(pathname: string) {
	return SETUP_ROUTE_PREFIXES.some(
		prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
	)
}

function isSetupCompletionState(value: unknown): value is SetupCompletionState {
	if (!value || typeof value !== "object") return false
	const state = value as Partial<SetupCompletionState>
	return typeof state.isComplete === "boolean" && typeof state.requirements === "object"
}

export async function loadSetupCompletionState(identity?: {
	userId: string
	companyId: string | null
}): Promise<SetupCompletionState> {
	try {
		const response = await fetch(`${getApiUrl()}/setup/state`, {
			headers: {
				"Content-Type": "application/json",
				"cookie": await getCookieHeader(),
				...(identity?.companyId
					? { "x-workspace-company-id": identity.companyId, "x-workspace-user-id": identity.userId }
					: {}),
			},
			cache: "no-store",
		})

		if (!response.ok) return INCOMPLETE_STATE

		const state = (await response.json().catch(() => null)) as unknown
		return isSetupCompletionState(state)
			? { ...state, ...normalizeSetupProgress(state) }
			: INCOMPLETE_STATE
	} catch (error) {
		unstable_rethrow(error)
		console.error("[setup-completion] Failed to load setup completion state.", error)
		return INCOMPLETE_STATE
	}
}

export const getSetupCompletionState = cache(loadSetupCompletionState)
