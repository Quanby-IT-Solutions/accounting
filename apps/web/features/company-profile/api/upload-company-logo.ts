import { getApiErrorMessage } from "@/core/lib/api-error"
import { getApiUrl } from "@/core/lib/utils"

export type CompanyLogoUploadOptions = {
	folder?: "profile" | "receipt-template-logos"
	prepareCompany?: boolean
}

function logoUploadError(payload: unknown, fallback: string) {
	const message = getApiErrorMessage(payload, fallback)
	return new Error(message === "Internal server error" ? fallback : message)
}

async function normalizeLogoImage(file: File) {
	if (!file.size) throw new Error("Choose a non-empty PNG, JPG, or WebP image.")
	if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image no larger than 5 MB.")
	let header: Uint8Array
	try {
		header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
	} catch {
		throw new Error("Unable to read this image. Please choose it again.")
	}
	const startsWith = (signature: number[], offset = 0) =>
		signature.every((value, index) => header[offset + index] === value)
	const format = startsWith([137, 80, 78, 71, 13, 10, 26, 10])
		? { type: "image/png", extension: "png" }
		: startsWith([0xff, 0xd8, 0xff])
			? { type: "image/jpeg", extension: "jpg" }
			: startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8)
				? { type: "image/webp", extension: "webp" }
				: null
	if (!format) throw new Error("Choose a PNG, JPG, or WebP image.")
	// Browser MIME metadata can come from an incorrect filename extension.
	// Match the server's content checks and keep storage metadata ASCII-safe.
	return new File([file], `company-logo.${format.extension}`, { type: format.type })
}

export async function uploadCompanyLogo(
	file: File,
	{ folder = "profile", prepareCompany = true }: CompanyLogoUploadOptions = {}
): Promise<string> {
	const image = await normalizeLogoImage(file)
	const apiUrl = getApiUrl()
	if (prepareCompany) {
		const preparation = await fetch(`${apiUrl}/setup/prepare-company-logo-upload`, {
			method: "POST",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({}),
		})
		const preparationPayload: unknown = await preparation.json().catch(() => null)
		if (!preparation.ok)
			throw logoUploadError(
				preparationPayload,
				"Unable to prepare your company logo upload. Please try again."
			)
	}

	const data = new FormData()
	data.append("file", image)
	const response = await fetch(`${apiUrl}/upload/single?folder=${folder}`, {
		method: "POST",
		credentials: "include",
		body: data,
	})
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok) throw logoUploadError(payload, "Logo upload failed. Please try again.")
	const url =
		typeof payload === "object" && payload !== null && "url" in payload ? payload.url : undefined
	if (typeof url !== "string" || !url.trim())
		throw new Error("The logo upload response did not include an image. Please try again.")
	return url
}
