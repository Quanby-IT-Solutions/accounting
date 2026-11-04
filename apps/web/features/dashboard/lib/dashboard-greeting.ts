export function dashboardGreeting(date: Date, name: string) {
	const hour = date.getHours()
	const salutation = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"
	return `${salutation}, ${name}`
}

export function dashboardPeriod(date: Date) {
	return new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric" }).format(date)
}
