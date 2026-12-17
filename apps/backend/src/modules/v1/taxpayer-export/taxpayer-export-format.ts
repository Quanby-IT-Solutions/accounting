import { PayloadTooLargeException } from "@nestjs/common"
import { createHash } from "node:crypto"

export const TAXPAYER_EXPORT_FORMAT = "quanby-taxpayer-invoice-export"
export const TAXPAYER_EXPORT_LIMIT = 48 * 1024 * 1024
export const TAXPAYER_EXPORT_SECTION_ROW_LIMIT = 40_000
export const TAXPAYER_EXPORT_FILE_LIMIT = 20 * 1024 * 1024
export type TaxpayerExportMode = "complete" | "records"

export function sha256(bytes: string | Buffer) {
	return createHash("sha256").update(bytes).digest("hex")
}

export function exportTooLarge() {
	return new PayloadTooLargeException({
		code: "TAXPAYER_EXPORT_TOO_LARGE",
		message:
			"This company's records exceed the download limit. Request a supported transfer of the full dataset.",
	})
}

type Section = {
	name: string
	count: number
	byteSize: number
	sha256: string
}

export class TaxpayerExportPackage {
	private readonly sections = new Map<string, { details: Section; bytes: Buffer }>()
	private readonly unavailable: string[] = []
	private byteCount = 0

	constructor(private readonly limit = TAXPAYER_EXPORT_LIMIT) {}

	get availableBytes() {
		return this.limit - this.byteCount
	}

	add(name: string, count: number, rows: string) {
		const bytes = Buffer.from(rows, "utf8")
		if (bytes.length > this.availableBytes) throw exportTooLarge()
		this.sections.set(name, {
			details: { name, count, byteSize: bytes.length, sha256: sha256(bytes) },
			bytes,
		})
		this.byteCount += bytes.length
	}

	/** An empty section this database has no table for, named in the manifest. */
	addUnavailable(name: string) {
		this.add(name, 0, "[]")
		this.unavailable.push(name)
	}

	finish(companyId: string, capturedAt: string, mode: TaxpayerExportMode = "complete") {
		const manifest = {
			format: TAXPAYER_EXPORT_FORMAT,
			version: 1,
			companyId,
			capturedAt,
			...(mode === "records"
				? {
						mode,
						scope: { type: "company", companyId },
						pdfEvidenceIncluded: false,
					}
				: {}),
			sections: Array.from(this.sections.values(), section => section.details),
			sectionEncoding: "The SHA-256 covers the exact UTF-8 JSON array bytes in the data member.",
			binaryEncoding: "PDF bytes are base64 encoded. Verify the SHA-256 after decoding.",
			exclusions: [
				"Credentials, buyer access tokens, infrastructure settings and storage locations",
				"Network addresses and browser identifiers in audit events",
				"Unregistered files and external links outside the invoice archive",
				...(mode === "records"
					? [
							"PDF file contents are excluded from this records-only export; archive metadata and recorded hashes remain included.",
						]
					: []),
				...this.unavailable.map(
					name =>
						`Section ${name} is empty because this installation's database has no table for it.`
				),
			],
		}
		const chunks: Buffer[] = [Buffer.from(`{"manifest":${JSON.stringify(manifest)},"data":{`)]
		for (const [name, { bytes }] of this.sections) {
			if (chunks.length > 1) chunks.push(Buffer.from(","))
			chunks.push(Buffer.from(`${JSON.stringify(name)}:`), bytes)
		}
		chunks.push(Buffer.from("}}\n"))
		const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
		if (size > this.limit) throw exportTooLarge()
		return Buffer.concat(chunks, size)
	}
}
