export const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024

const supported = new Set([
	"application/pdf",
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/tiff",
])
const extensions: Record<string, string> = {
	pdf: "application/pdf",
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	tif: "image/tiff",
	tiff: "image/tiff",
}

export function paymentProofMimeType(file: Pick<File, "name" | "type">) {
	const type = file.type.toLowerCase()
	if (type === "image/jpg") return "image/jpeg"
	if (type === "image/x-tiff") return "image/tiff"
	if (!type || type === "application/octet-stream") {
		const extension = file.name.split(".").at(-1)?.toLowerCase() ?? ""
		return Object.hasOwn(extensions, extension) ? extensions[extension]! : ""
	}
	return type
}

export function validatePaymentProofFile(file: Pick<File, "name" | "type" | "size">) {
	if (!file.size) return "The payment proof file is empty. Choose another file."
	if (file.size > MAX_PAYMENT_PROOF_BYTES) return "The payment proof must be 5 MB or smaller."
	if (!supported.has(paymentProofMimeType(file)))
		return "Upload payment proof as PDF, JPG, PNG, WebP or TIFF."
	return null
}

export interface SavedPaymentProofAttachment {
	key: string
	fileName: string
	mimeType: string
	size: number
}

/** Reuse an acknowledged file when a payment confirmation needs to be retried. */
export function createPaymentProofAttachmentUploader(request: typeof fetch = fetch) {
	const uploads = new WeakMap<File, Promise<SavedPaymentProofAttachment>>()
	return async (file: File) => {
		const invalid = validatePaymentProofFile(file)
		if (invalid) throw new Error(invalid)
		const previous = uploads.get(file)
		if (previous) return previous
		const pending = (async () => {
			const mimeType = paymentProofMimeType(file)
			const normalized =
				file.type === mimeType
					? file
					: new File([file], file.name, {
							type: mimeType,
							lastModified: file.lastModified,
						})
			const body = new FormData()
			body.append("file", normalized)
			const response = await request("/upload/single?folder=payment-proofs", {
				method: "POST",
				body,
			})
			const payload = (await response.json().catch(() => null)) as {
				key?: unknown
				url?: unknown
				size?: unknown
				message?: string
				error?: { message?: string }
			} | null
			if (!response.ok)
				throw new Error(
					payload?.error?.message || payload?.message || "Payment proof upload failed."
				)
			if (
				!payload ||
				typeof payload.key !== "string" ||
				!/^companies\/[a-zA-Z0-9_-]{1,100}\/payment-proofs\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:png|jpg|webp|tif|pdf)$/.test(
					payload.key
				) ||
				payload.url !== `/upload/file?key=${encodeURIComponent(payload.key)}` ||
				payload.size !== file.size
			)
				throw new Error("The payment proof upload could not be confirmed. Please try again.")
			return { key: payload.key, fileName: file.name, mimeType, size: file.size }
		})()
		uploads.set(file, pending)
		try {
			return await pending
		} catch (error) {
			uploads.delete(file)
			throw error
		}
	}
}
