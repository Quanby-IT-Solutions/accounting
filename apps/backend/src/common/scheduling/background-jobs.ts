/** One selected application instance owns scheduled business writes. */
export function backgroundJobsEnabled(
	environment: Readonly<Record<string, string | undefined>> = process.env
): boolean {
	const value = environment.BACKGROUND_JOBS_ENABLED ?? "true"
	if (value !== "true" && value !== "false")
		throw new Error("BACKGROUND_JOBS_ENABLED must be true or false")
	return value === "true"
}
