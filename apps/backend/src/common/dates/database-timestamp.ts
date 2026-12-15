/** `db.execute` returns a timestamptz column as PostgreSQL's text, not as a Date. */
export function isoTimestamp(value: Date | string): string {
	return new Date(value).toISOString()
}
