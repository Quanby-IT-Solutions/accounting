/**
 * A provisional reference, not an issued invoice serial. Keep this function
 * self-contained: the offline shell serializes it for use without app chunks.
 * Capture time is reported by the device; official issuance uses server time.
 */
export function formatOfflineInvoiceReference(createdAt: string, mutationId: string): string {
	if (
		typeof createdAt !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(createdAt)
	)
		throw new Error("A canonical UTC device creation timestamp is required.")
	const captured = new Date(createdAt)
	if (
		!Number.isFinite(captured.getTime()) ||
		captured.getUTCFullYear() < 1 ||
		captured.toISOString() !== createdAt
	)
		throw new Error("The device creation timestamp is invalid.")
	if (
		typeof mutationId !== "string" ||
		!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mutationId)
	)
		throw new Error("A valid offline operation UUID is required.")
	// The business reference displays Philippine time (UTC+08), independent of
	// the browser or server timezone. Store the original UTC instant separately.
	const local = new Date(captured.getTime() + 8 * 60 * 60 * 1000).toISOString()
	if (!/^\d{4}-/.test(local))
		throw new Error("The device creation timestamp is outside the supported range.")
	const date = local.slice(0, 10).replaceAll("-", "")
	const time = local.slice(11, 23).replaceAll(":", "").replace(".", "")
	return `OFF-${date}-${time}-${mutationId.replaceAll("-", "").toUpperCase()}`
}
