import { BadRequestException, ForbiddenException, PayloadTooLargeException } from "@nestjs/common"

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
export const MAX_GENERATED_INVOICE_PDF_BYTES = 20 * 1024 * 1024

/** Persisted generated PDFs can include embedded logos and fonts. */
export function maxStoredFileBytes(key: string): number {
	return /^invoices\/[a-zA-Z0-9_-]{1,100}\/[1-9]\d*\/service-invoice\.pdf$/.test(key) ||
		/^documents\/[a-zA-Z0-9_-]{1,100}\/[1-9]\d*\/(?:invoice|payment-receipt|refund-receipt)\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.pdf$/.test(
			key
		)
		? MAX_GENERATED_INVOICE_PDF_BYTES
		: MAX_UPLOAD_BYTES
}
export const MAX_UPLOAD_BATCH_BYTES = 20 * 1024 * 1024
export const UPLOAD_FOLDERS = [
	"profile",
	"signatures",
	"receipt-template-logos",
	"supplier-invoices",
	"payment-proofs",
	"supplier-documents",
] as const
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number]

export function resolveUploadFolder(folder = "profile"): UploadFolder {
	if (!UPLOAD_FOLDERS.includes(folder as UploadFolder))
		throw new BadRequestException("Invalid upload purpose")
	return folder as UploadFolder
}

export function companyStoragePrefix(companyId: string) {
	if (!/^[a-zA-Z0-9_-]{1,100}$/.test(companyId))
		throw new ForbiddenException("Invalid company assignment")
	return `companies/${companyId}/`
}

/** Exact prefix boundaries prevent company-id prefix and path-normalization attacks. */
export function assertCompanyStorageKey(key: string, companyId: string, actorId?: string) {
	const prefix = companyStoragePrefix(companyId)
	if (
		!key.startsWith(prefix) ||
		key.length > 512 ||
		key.includes("\\") ||
		/[\u0000-\u0020%?#]/.test(key)
	)
		throw new ForbiddenException("File access denied")
	const parts = key.slice(prefix.length).split("/")
	const shared =
		parts.length === 2 &&
		[
			"profile",
			"receipt-template-logos",
			"supplier-invoices",
			"payment-proofs",
			"supplier-documents",
		].includes(parts[0] ?? "")
	const personal =
		parts.length === 4 &&
		parts[0] === "users" &&
		Boolean(actorId) &&
		parts[1] === actorId &&
		parts[2] === "signatures"
	if (
		(!shared && !personal) ||
		!/^[a-f0-9-]{36}\.(?:png|jpg|webp|pdf|tif)$/.test(parts.at(-1) ?? "")
	)
		throw new ForbiddenException("File access denied")
	if (
		parts[0] === "payment-proofs" &&
		!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:png|jpg|webp|pdf|tif)$/.test(
			parts[1] ?? ""
		)
	)
		throw new ForbiddenException("File access denied")
	if (
		/\.(?:pdf|tif)$/.test(parts.at(-1) ?? "") &&
		!["supplier-invoices", "payment-proofs", "supplier-documents"].includes(parts[0] ?? "")
	)
		throw new ForbiddenException("File access denied")

	return key
}

export function detectUploadType(buffer: Buffer): { mime: string; extension: string } | null {
	if (
		buffer.length >= 8 &&
		buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
	)
		return { mime: "image/png", extension: "png" }
	if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
		return { mime: "image/jpeg", extension: "jpg" }
	if (
		buffer.length >= 12 &&
		buffer.toString("ascii", 0, 4) === "RIFF" &&
		buffer.toString("ascii", 8, 12) === "WEBP"
	)
		return { mime: "image/webp", extension: "webp" }
	if (
		buffer.length >= 8 &&
		(buffer.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2a, 0])) ||
			buffer.subarray(0, 4).equals(Buffer.from([0x4d, 0x4d, 0, 0x2a])))
	)
		return { mime: "image/tiff", extension: "tif" }
	if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-")
		return { mime: "application/pdf", extension: "pdf" }
	return null
}

export function validateUpload(
	file: Express.Multer.File | undefined,
	purpose: UploadFolder,
	maxBytes = MAX_UPLOAD_BYTES
) {
	if (!file?.buffer?.length) throw new BadRequestException("No file provided")
	if (file.buffer.length > maxBytes || file.size !== file.buffer.length)
		throw new PayloadTooLargeException(`Files must be ${maxBytes / 1024 / 1024} MB or smaller`)
	const detected = detectUploadType(file.buffer)
	if (
		!detected ||
		detected.mime !== file.mimetype ||
		(!["supplier-invoices", "payment-proofs"].includes(purpose) &&
			["pdf", "tif"].includes(detected.extension) &&
			!(purpose === "supplier-documents" && detected.extension === "pdf"))
	)
		throw new BadRequestException(
			"Use a PNG, JPEG or WebP image; supplier documents also accept PDF, and supplier invoices or payment proofs accept PDF or TIFF"
		)
	// Reject active PDF actions. Files are downloaded as attachments, never served
	// as application HTML; SVG/HTML/JS and MIME/extension tricks are not accepted.
	if (
		detected.extension === "pdf" &&
		/\/(?:JavaScript|JS|OpenAction|AA|Launch|RichMedia|EmbeddedFile)\b/i.test(
			file.buffer.toString("latin1")
		)
	)
		throw new BadRequestException("Active PDF content is not supported")
	return detected
}

/** Per-process budgets supplement the ingress size limit; never trust a client IP header. */
export class UploadBudget {
	private readonly entries = new Map<string, { start: number; requests: number; bytes: number }>()
	consume(companyId: string, bytes: number, now = Date.now()) {
		for (const [key, value] of this.entries)
			if (now - value.start >= 60_000) this.entries.delete(key)
		const value = this.entries.get(companyId) ?? { start: now, requests: 0, bytes: 0 }
		if (value.requests >= 20 || value.bytes + bytes > 50 * 1024 * 1024)
			throw new PayloadTooLargeException("Upload budget exceeded. Try again in a minute")
		value.requests++
		value.bytes += bytes
		this.entries.set(companyId, value)
	}
}
