export type TrialBalanceTab = "annual" | "rounded" | "ledger"
export type TrialBalanceScope = "annual" | "monthly"

export function currentManilaYear() {
	return new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Manila" }).format(
		new Date()
	)
}

export function validFiscalYear(value: string | null | undefined): value is string {
	return Boolean(value && /^\d{4}$/.test(value) && Number(value) >= 1900)
}

export function positiveId(value: string | null) {
	if (!value || !/^\d+$/.test(value)) return null
	const number = Number(value)
	return Number.isSafeInteger(number) && number > 0 ? number : null
}

export function readTrialBalanceState(
	params: Pick<URLSearchParams, "get">,
	fallbackYear = currentManilaYear()
) {
	const rawYear = params.get("year")
	const rawTab = params.get("tab")
	const month = positiveId(params.get("month"))
	return {
		fiscalYear: validFiscalYear(rawYear) ? rawYear : fallbackYear,
		reportScope: (params.get("scope") === "monthly" ? "monthly" : "annual") as TrialBalanceScope,
		tab: (rawTab === "rounded" || rawTab === "ledger" ? rawTab : "annual") as TrialBalanceTab,
		periodId: positiveId(params.get("periodId")),
		runId: positiveId(params.get("runId")),
		lineId: positiveId(params.get("lineId")),
		month: month && month <= 12 ? month : undefined,
	}
}

export function trialBalanceHref(
	current: string,
	changes: Record<string, string | number | null | undefined>
) {
	const params = new URLSearchParams(current)
	for (const [key, value] of Object.entries(changes)) {
		if (value === null || value === undefined || value === "") params.delete(key)
		else params.set(key, String(value))
	}
	const query = params.toString()
	return `/accounting/trial-balance${query ? `?${query}` : ""}`
}

export function trialBalanceGenerationInput(
	reportScope: TrialBalanceScope,
	fiscalYear: string,
	periodId: number | null
) {
	if (!validFiscalYear(fiscalYear)) throw new Error("Choose a reporting year from 1900 to 9999.")
	if (reportScope === "annual") return { reportScope, fiscalYear, mode: "draft" as const }
	if (!periodId) throw new Error("Select an accounting period.")
	return { reportScope, periodId, mode: "draft" as const }
}
