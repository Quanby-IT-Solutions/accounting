/** Drafts may be incomplete, but populated values must still be valid. */
export function hasInvalidDraftFields<TData extends object>(
	data: TData,
	errors: Partial<Record<keyof TData, string>>
) {
	return Object.entries(errors).some(([key, error]) => {
		if (!error) return false
		const aliases: Record<string, string> = {
			presidentName: "president.name",
			treasurerName: "treasurer.name",
			legalBasis: "legalBasisOfExemption",
			taxpayerTin: "taxpayer.tin",
			taxpayerName: "taxpayer.name",
			spouseTin: "spouse.tin",
			spouseName: "spouse.name",
			registeredAddress: "taxpayer.registeredAddress",
		}
		const path = key in data ? key : (aliases[key] ?? key)
		let value: unknown = data
		let found = true
		for (const segment of path.replaceAll(/\[(\d+)\]/g, ".$1").split(".")) {
			if (!value || typeof value !== "object" || !(segment in value)) {
				found = false
				break
			}
			value = (value as Record<string, unknown>)[segment]
		}
		// Synthetic errors describe relationships between fields rather than an
		// optional blank control, so they must not be dropped from draft checks.
		if (!found) return true
		return value !== undefined && value !== null && String(value).trim() !== ""
	})
}

/** Store the actual return period rather than the date on which a draft was saved. */
export function birFormFilingPeriod(data: Record<string, unknown>) {
	const currentYear = Number(
		new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date())
	)
	const rawMonth = String(data.monthOf ?? data.month ?? "")
	const month = rawMonth.slice(0, 7)
	const rawYear = data.yearEndedYear ?? data.year ?? data.taxableYear
	const yearText = String(rawYear ?? month.slice(0, 4)).trim()
	if (yearText && (!/^\d{4}$/.test(yearText) || Number(yearText) < 1900))
		throw new Error("Enter a valid filing year between 1900 and 9999.")
	const filingYear = Number(yearText) || currentYear
	const date = (year: number, monthIndex: number, day: number) =>
		new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10)
	const validDate = (value: unknown): value is string => {
		if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
		const parsed = new Date(`${value}T00:00:00Z`)
		return (
			Number(value.slice(0, 4)) >= 1900 &&
			Number.isFinite(parsed.getTime()) &&
			parsed.toISOString().slice(0, 10) === value
		)
	}
	if (rawMonth && rawMonth !== month && !validDate(rawMonth))
		throw new Error("Enter a valid filing month or month-of date.")
	if (data.periodFrom || data.periodTo) {
		if (!validDate(data.periodFrom) || !validDate(data.periodTo) || data.periodFrom > data.periodTo)
			throw new Error("Enter a valid return period with its start on or before its end.")
		const periodYear = Number(data.periodTo.slice(0, 4))
		const isFiscal = data.periodType === "fiscal" || data.fiscal === true
		const fiscalEndMonth = Number(data.yearEndedMonth)
		if (
			isFiscal &&
			(!Number.isInteger(fiscalEndMonth) || fiscalEndMonth < 1 || fiscalEndMonth > 12)
		)
			throw new Error("Select the fiscal year-end month.")
		const expectedYear =
			isFiscal && Number(data.periodTo.slice(5, 7)) > fiscalEndMonth ? periodYear + 1 : periodYear
		if (yearText && filingYear !== expectedYear)
			throw new Error("The filing year must match the calendar or fiscal return period.")
		return { filingYear: expectedYear, periodStart: data.periodFrom, periodEnd: data.periodTo }
	}
	if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
		throw new Error("Enter a valid filing month.")
	if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
		if (Number(month.slice(0, 4)) !== filingYear)
			throw new Error("The filing month and filing year must agree.")
		const monthIndex = Number(month.slice(5)) - 1
		return {
			filingYear,
			periodStart: date(filingYear, monthIndex, 1),
			periodEnd: date(filingYear, monthIndex + 1, 0),
		}
	}
	const quarterNames: Record<string, number> = {
		"first": 1,
		"second": 2,
		"third": 3,
		"fourth": 4,
		"1st": 1,
		"2nd": 2,
		"3rd": 3,
		"4th": 4,
	}
	const quarter = Number(data.quarter) || quarterNames[String(data.quarter)] || 0
	if (data.quarter && (!Number.isInteger(quarter) || quarter < 1 || quarter > 4))
		throw new Error("Select a valid filing quarter.")
	const yearEndMonth = Number(data.yearEndedMonth)
	const fiscalYear = data.periodType === "fiscal" || data.fiscal === true
	if (fiscalYear && (!Number.isInteger(yearEndMonth) || yearEndMonth < 1 || yearEndMonth > 12))
		throw new Error("Select the fiscal year-end month.")
	const firstMonth = fiscalYear ? yearEndMonth % 12 : 0
	const firstYear = fiscalYear && yearEndMonth < 12 ? filingYear - 1 : filingYear
	if (firstYear < 1900) throw new Error("The return period cannot start before 1900.")
	if (quarter >= 1 && quarter <= 4) {
		return {
			filingYear,
			periodStart: date(firstYear, firstMonth + (quarter - 1) * 3, 1),
			periodEnd: date(firstYear, firstMonth + quarter * 3, 0),
		}
	}
	return {
		filingYear,
		periodStart: date(firstYear, firstMonth, 1),
		periodEnd: date(firstYear, firstMonth + 12, 0),
	}
}

/** Calendar quarters for the source-book engines, using Manila rather than the browser zone. */
export function birCalendarQuarterPeriods(now = new Date()) {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "numeric",
	}).formatToParts(now)
	let year = Number(parts.find(part => part.type === "year")?.value)
	let quarter = Math.floor((Number(parts.find(part => part.type === "month")?.value) - 1) / 3) + 1
	return Array.from({ length: 8 }, () => {
		const result = {
			key: `${year}-Q${quarter}`,
			label: `${year} · Q${quarter}`,
			periodStart: new Date(Date.UTC(year, (quarter - 1) * 3, 1)).toISOString().slice(0, 10),
			periodEnd: new Date(Date.UTC(year, quarter * 3, 0)).toISOString().slice(0, 10),
		}
		if (--quarter === 0) {
			quarter = 4
			year -= 1
		}
		return result
	})
}
