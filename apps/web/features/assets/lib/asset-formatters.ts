export function formatCurrency(value: string | number | null | undefined) {
	const amount = Number(value ?? 0)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(amount) ? amount : 0)
}

export function formatDate(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return new Intl.DateTimeFormat("en-PH", {
		month: "short",
		day: "2-digit",
		year: "numeric",
	}).format(parsed)
}

export function formatDateTime(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return new Intl.DateTimeFormat("en-PH", {
		month: "short",
		day: "2-digit",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(parsed)
}

export function formatCount(value: number) {
	return new Intl.NumberFormat("en-PH").format(value)
}

export function toPhpNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

export function todayDateInput() {
	return new Date().toISOString().slice(0, 10)
}

export function statusTone(status: string) {
	switch (status) {
		case "Acquired":
			return "bg-sky-50 text-sky-700 border-sky-200"
		case "Issued":
			return "bg-emerald-50 text-emerald-700 border-emerald-200"
		case "Transferred":
			return "bg-amber-50 text-amber-700 border-amber-200"
		case "Returned":
			return "bg-cyan-50 text-cyan-700 border-cyan-200"
		case "PulledOut":
			return "bg-orange-50 text-orange-700 border-orange-200"
		case "Disposed":
			return "bg-rose-50 text-rose-700 border-rose-200"
		default:
			return "bg-slate-50 text-slate-700 border-slate-200"
	}
}

export function eventTone(eventType: string) {
	switch (eventType) {
		case "Acquisition":
			return "bg-sky-50 text-sky-700"
		case "Issuance":
			return "bg-emerald-50 text-emerald-700"
		case "Transfer":
			return "bg-amber-50 text-amber-700"
		case "Return":
			return "bg-cyan-50 text-cyan-700"
		case "Pullout":
			return "bg-orange-50 text-orange-700"
		case "Disposal":
			return "bg-rose-50 text-rose-700"
		default:
			return "bg-slate-50 text-slate-700"
	}
}

export function downloadCsv(
	fileName: string,
	headers: string[],
	rows: Array<Array<string | number | null | undefined>>
) {
	const escapeCell = (value: string | number | null | undefined) => {
		const normalized = String(value ?? "")
		const escaped = normalized.replaceAll('"', '""')
		return `"${escaped}"`
	}

	const csv = [
		headers.map(escapeCell).join(","),
		...rows.map(row => row.map(escapeCell).join(",")),
	].join("\n")
	const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
	const url = URL.createObjectURL(blob)
	const anchor = document.createElement("a")
	anchor.href = url
	anchor.download = fileName
	anchor.click()
	URL.revokeObjectURL(url)
}

export function pickDefaultRecordedById(users: Array<{ id: string; role: string }>) {
	return users.find(user => /supply property officer/i.test(user.role))?.id ?? users[0]?.id ?? ""
}

export function pickDefaultOfficeId(offices: Array<{ id: string; name: string }>) {
	return (
		offices.find(office => /supply and property/i.test(office.name))?.id ?? offices[0]?.id ?? ""
	)
}

export function pickUserByRole(users: Array<{ id: string; role: string }>, roleFragment: string) {
	return users.find(user => user.role.toLowerCase().includes(roleFragment.toLowerCase()))?.id ?? ""
}
