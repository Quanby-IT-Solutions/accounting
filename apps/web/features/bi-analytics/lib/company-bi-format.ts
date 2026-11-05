import type { CompanyBiFilters } from "@repo/contracts/company-bi"

export type CompanyBiDatePreset = "ytd" | "this-month" | "last-month" | "last-90-days"

function manilaToday(now = new Date()) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now)
	const part = (type: string) => parts.find(item => item.type === type)!.value
	return `${part("year")}-${part("month")}-${part("day")}`
}

export function companyBiDatePreset(
	preset: CompanyBiDatePreset,
	currentFilters: CompanyBiFilters,
	now = new Date()
): CompanyBiFilters {
	const today = manilaToday(now)
	const date = new Date(`${today}T00:00:00Z`)
	let dateFrom = `${today.slice(0, 4)}-01-01`
	let dateTo = today
	if (preset === "this-month") dateFrom = `${today.slice(0, 7)}-01`
	if (preset === "last-month") {
		dateFrom = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1))
			.toISOString()
			.slice(0, 10)
		dateTo = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 0))
			.toISOString()
			.slice(0, 10)
	}
	if (preset === "last-90-days") {
		date.setUTCDate(date.getUTCDate() - 89)
		dateFrom = date.toISOString().slice(0, 10)
	}
	return { ...currentFilters, dateFrom, dateTo }
}

export function defaultCompanyBiFilters(now = new Date()): CompanyBiFilters {
	return companyBiDatePreset("ytd", { dateFrom: "", dateTo: "", granularity: "month" }, now)
}
