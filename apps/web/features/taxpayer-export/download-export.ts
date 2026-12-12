import { getApiErrorMessage } from "@/core/lib/api-error"

export type ExportMode = "records" | "archive"

export async function downloadVerifiedExport(
	response: Response,
	mode: ExportMode,
	signal: AbortSignal
) {
	if (!response.ok) {
		const error: unknown = await response.json().catch(() => null)
		throw new Error(getApiErrorMessage(error, "The taxpayer export could not be prepared."))
	}
	const filename = /filename="?([a-zA-Z0-9_-]+\.json)"?/i.exec(
		response.headers.get("content-disposition") ?? ""
	)?.[1]
	if (
		!filename ||
		!response.headers.get("content-type")?.startsWith("application/json") ||
		response.headers.get("X-QAcctg-Offline-Data") === "1"
	) {
		throw new Error("The server did not return a live export attachment.")
	}
	if (mode === "records" && response.headers.get("x-export-mode") !== "records")
		throw new Error("The server did not return a records-only export.")

	const bytes = await response.arrayBuffer()
	const digest = await crypto.subtle.digest("SHA-256", bytes)
	const sha256 = Array.from(new Uint8Array(digest), value =>
		value.toString(16).padStart(2, "0")
	).join("")
	if (sha256 !== response.headers.get("x-export-sha256"))
		throw new Error("The downloaded bytes failed the export checksum. Try again.")
	signal.throwIfAborted()
	const url = URL.createObjectURL(new Blob([bytes], { type: "application/json" }))
	const link = document.createElement("a")
	link.href = url
	link.download = filename
	link.click()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
	return sha256
}
