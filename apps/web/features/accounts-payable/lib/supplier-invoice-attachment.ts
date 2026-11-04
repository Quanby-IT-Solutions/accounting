export const MAX_SUPPLIER_INVOICE_BYTES = 5 * 1024 * 1024
const SUPPORTED_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/tiff",
	"application/pdf",
])
const EXTENSION_TYPES: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	tif: "image/tiff",
	tiff: "image/tiff",
	pdf: "application/pdf",
}

export function supplierInvoiceMimeType(file: Pick<File, "type" | "name">) {
	const mime = file.type.toLowerCase()
	if (mime === "image/x-tiff") return "image/tiff"
	if (mime === "image/jpg") return "image/jpeg"
	if (!mime || mime === "application/octet-stream")
		return EXTENSION_TYPES[file.name.split(".").at(-1)?.toLowerCase() || ""] || ""
	return mime
}

export function validateSupplierInvoiceFile(file: Pick<File, "name" | "type" | "size">) {
	if (!file.size) return "The supplier invoice file is empty. Choose another file."
	if (file.size > MAX_SUPPLIER_INVOICE_BYTES) return "The supplier invoice must be 5 MB or smaller."
	if (!SUPPORTED_TYPES.has(supplierInvoiceMimeType(file)))
		return "Upload the supplier invoice as PDF, JPG, PNG, WebP or TIFF."
	return null
}

export type SavedSupplierInvoiceAttachment = {
	key: string
	url: string
	size: number
	fileName: string
	mimeType: string
}

/** Reuse an acknowledged upload when saving its accounting record must be retried. */
export function createSupplierInvoiceAttachmentUploader(request: typeof fetch = fetch) {
	const uploads = new WeakMap<File, Promise<SavedSupplierInvoiceAttachment>>()
	return async (file: File) => {
		const invalid = validateSupplierInvoiceFile(file)
		if (invalid) throw new Error(invalid)
		const previous = uploads.get(file)
		if (previous) return previous
		const pending = (async () => {
			const mimeType = supplierInvoiceMimeType(file)
			const normalized =
				file.type === mimeType
					? file
					: new File([file], file.name, {
							type: mimeType,
							lastModified: file.lastModified,
						})
			const body = new FormData()
			body.append("file", normalized)
			const response = await request("/upload/single?folder=supplier-invoices", {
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
					payload?.error?.message || payload?.message || "Supplier invoice upload failed."
				)
			if (
				!payload ||
				typeof payload.key !== "string" ||
				!/^companies\/[a-zA-Z0-9_-]{1,100}\/supplier-invoices\/[a-f0-9-]{36}\.(?:png|jpg|webp|tif|pdf)$/.test(
					payload.key
				) ||
				payload.url !== `/upload/file?key=${encodeURIComponent(payload.key)}` ||
				payload.size !== file.size
			)
				throw new Error(
					"The supplier invoice upload could not be confirmed. Please upload it again."
				)
			return { key: payload.key, url: payload.url, size: file.size, fileName: file.name, mimeType }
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
