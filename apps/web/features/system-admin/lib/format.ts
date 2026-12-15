const instant = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})
const calendarDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" })

export function formatInstant(value: string | null) {
	return value ? instant.format(new Date(value)) : "—"
}

/** A business date is already a calendar day, so it is never shifted to a time zone. */
export function formatBusinessDate(value: string) {
	return calendarDate.format(new Date(`${value}T00:00:00Z`))
}

/** Groups the digits of a decimal string without turning it into a number. */
export function formatPeso(value: string) {
	const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value)
	if (!match) return value
	const [, sign, whole, cents = ""] = match
	return `${sign}₱${whole!.replace(/\B(?=(\d{3})+$)/g, ",")}.${cents.padEnd(2, "0")}`
}

/** Application saves are logged with an internal record key; say what they are instead. */
export function formatActivity(value: string) {
	return value.replace(/applicant-onboarding-v1\/\S+ page data/, "onboarding application")
}

export function formatLabel(value: string) {
	const words = value.replace(/[_-]+/g, " ").trim()
	return words.charAt(0).toUpperCase() + words.slice(1)
}
