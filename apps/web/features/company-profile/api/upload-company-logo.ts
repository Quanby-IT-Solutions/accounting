import { getApiErrorMessage } from "@/core/lib/api-error"
import { getApiUrl } from "@/core/lib/utils"

export async function uploadCompanyLogo(file: File): Promise<string> {
	const apiUrl = getApiUrl()
	const preparation = await fetch(`${apiUrl}/setup/prepare-company-logo-upload`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({}),
	})
	const preparationPayload: unknown = await preparation.json().catch(() => null)
	if (!preparation.ok)
		throw new Error(
			getApiErrorMessage(
				preparationPayload,
				"Unable to prepare your company logo upload. Please try again."
			)
		)

	const data = new FormData()
	data.append("file", file)
	const response = await fetch(`${apiUrl}/upload/single?folder=profile`, {
		method: "POST",
		credentials: "include",
		body: data,
	})
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok)
		throw new Error(getApiErrorMessage(payload, "Logo upload failed. Please try again."))
	const url =
		typeof payload === "object" && payload !== null && "url" in payload ? payload.url : undefined
	if (typeof url !== "string" || !url.trim())
		throw new Error("The logo upload response did not include an image. Please try again.")
	return url
}
