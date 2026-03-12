export function formatCurrency(value: string | number) {
	const amount = typeof value === "string" ? parseFloat(value) : value
	if (isNaN(amount)) return "₱0.00"
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
	}).format(amount)
}

export function formatDate(date: string | Date) {
	if (!date) return "-"
	return new Date(date).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	})
}
