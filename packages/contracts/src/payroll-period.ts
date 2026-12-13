export function payrollPeriodRange({
	payFrequency,
	year,
	month,
	payPeriod,
}: Record<string, string | undefined>) {
	if (!year || !month || !/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month)) return null
	const monthNumber = Number(month)
	if (Number(year) < 1990 || Number(year) > 2100 || monthNumber < 1 || monthNumber > 12) return null
	const prefix = `${year}-${month.padStart(2, "0")}`
	const monthEnd = new Date(Date.UTC(Number(year), monthNumber, 0)).toISOString().slice(0, 10)
	if (payFrequency === "Monthly" && payPeriod === "Full month")
		return { start: `${prefix}-01`, end: monthEnd }
	if (payFrequency === "Semi-monthly") {
		if (payPeriod === "First half") return { start: `${prefix}-01`, end: `${prefix}-15` }
		if (payPeriod === "Second half") return { start: `${prefix}-16`, end: monthEnd }
	}
	if (payFrequency === "Weekly" || payFrequency === "Bi-weekly") {
		const match = /^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/.exec(payPeriod ?? "")
		if (match) {
			const [, start, end] = match
			if (start && end && start.startsWith(`${prefix}-`) && start <= end) return { start, end }
		}
	}
	return null
}
