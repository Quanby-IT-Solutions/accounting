/**
 * BIR contact grids contain digits, not the punctuation used in a company profile.
 * Preserve the complete number. An explicit Philippine country prefix may use its
 * equivalent domestic trunk prefix only when the printed grid requires it.
 */
export function normalizeBirContactNumber(value: string, capacity = 15, label = "Contact number") {
	const input = value.trim()
	if (!input) return ""
	if (!/^\+?[\d\s().-]+$/.test(input))
		throw new Error(
			`${label} must contain one phone number using digits and optional spaces, +, parentheses, dots, or hyphens. Enter extensions separately.`
		)
	let digits = input.replace(/\D/g, "")
	if (!digits) throw new Error(`${label} must contain a phone number.`)
	if (digits.length > capacity && (input.startsWith("+63") || input.startsWith("0063"))) {
		const subscriber = digits.slice(input.startsWith("0063") ? 4 : 2)
		// +63 replaces the domestic 0; never remove a subscriber digit.
		if (/^\d{9,10}$/.test(subscriber)) digits = `0${subscriber}`
	}
	if (digits.length > capacity)
		throw new Error(
			`${label} must fit the ${capacity} digits available on this BIR form. Enter a single complete number; no digits will be truncated.`
		)
	return digits
}

/** Printed capacities shared by PDF drawing and draft validation. */
export function birContactCapacity(formCode: string, party: "taxpayer" | "spouse" = "taxpayer") {
	if (formCode === "1700") return party === "spouse" ? 11 : 13
	if (formCode === "1701") return party === "spouse" ? 15 : 12
	if (formCode === "1701a") return party === "spouse" ? 11 : 12
	if (formCode === "0605" || formCode === "1701-ms") return 15
	if (formCode.startsWith("1604") || formCode.startsWith("1702")) return 11
	return 12
}

export function birContactNumberIssue(value: string, capacity: number, label = "Contact number") {
	try {
		normalizeBirContactNumber(value, capacity, label)
		return undefined
	} catch (error) {
		return error instanceof Error ? error.message : `${label} is invalid.`
	}
}
