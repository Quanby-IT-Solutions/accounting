import { BadRequestException, ConflictException } from "@nestjs/common"
import { createHash } from "node:crypto"

import type { DocumentSnapshot } from "./archive-types"

export const INVOICE_QR_RENDITION_EVENT = "invoice_qr_updated" as const
// Rendering changes require a new append-only copy of saved PDFs.
export const INVOICE_QR_RENDITION_VERSION = "invoice-qr-rendition-v7" as const
export const INVOICE_QR_ISSUED_STATUSES = [
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
] as const
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const object = (value: unknown): value is Record<string, unknown> =>
	Boolean(value && typeof value === "object" && !Array.isArray(value))

/** Stable authenticated destination, never a bearer link or a new invoice identity. */
export function invoiceDocumentQrUrl(invoiceId: number, frontendUrl = process.env.FRONTEND_URL) {
	if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0 || !frontendUrl?.trim()) return null
	try {
		const source = frontendUrl.trim()
		if (/[\u0000-\u0020\u007f\\]/.test(source)) return null
		const base = new URL(source)
		if (
			!/^https?:$/.test(base.protocol) ||
			base.username ||
			base.password ||
			base.search ||
			source.includes("#")
		)
			return null
		base.pathname = `${base.pathname.replace(/\/+/g, "/").replace(/\/+$/, "")}/accounting/sales-invoice/scan/${invoiceId}`
		return base.toString()
	} catch {
		return null
	}
}

export function requireInvoiceDocumentQrUrl(invoiceId: number, frontendUrl?: string) {
	const url = invoiceDocumentQrUrl(invoiceId, frontendUrl)
	if (!url)
		throw new BadRequestException(
			"Configure FRONTEND_URL as an HTTP(S) application URL without credentials, a query, or a fragment before saving invoice QR copies."
		)
	return url
}

function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
	if (object(value))
		return `{${Object.keys(value)
			.sort()
			.map(key => `${JSON.stringify(key)}:${canonical(value[key])}`)
			.join(",")}}`
	return JSON.stringify(value) ?? "null"
}
export function invoiceSnapshotHash(snapshot: unknown) {
	return createHash("sha256").update(canonical(snapshot)).digest("hex")
}

export class InvoiceQrSourceReviewError extends ConflictException {
	readonly code = "INVOICE_QR_SOURCE_REVIEW_REQUIRED"
	constructor() {
		super(
			"The saved issued invoice source needs review before adding a QR copy. Its original document has not been changed."
		)
	}
}

export type InvoiceQrSource = {
	id: string
	companyId: string
	invoiceId: number
	documentNumber: string
	event: string
	snapshot: DocumentSnapshot
}

/** Clone only frozen source facts. Never refresh seller, buyer, amounts, date or posting costs. */
export function buildInvoiceQrRendition(
	source: InvoiceQrSource,
	companyId: string,
	invoiceId: number,
	url: string,
	issuedStatus?: string
): DocumentSnapshot {
	const snapshot = source.snapshot
	if (
		!UUID.test(source.id) ||
		source.companyId !== companyId ||
		source.invoiceId !== invoiceId ||
		!object(snapshot) ||
		snapshot.version !== 1 ||
		!object(snapshot.receipt) ||
		!object(snapshot.template) ||
		snapshot.receipt.companyId !== companyId ||
		snapshot.receipt.documentNo !== source.documentNumber ||
		!source.documentNumber?.trim() ||
		snapshot.receipt.paymentDetails ||
		snapshot.payment ||
		(snapshot.receipt.isDraft === true &&
			(source.event !== "invoice_posted" ||
				!INVOICE_QR_ISSUED_STATUSES.includes(issuedStatus as never))) ||
		(source.event !== "invoice_posted" &&
			(snapshot.receipt.isDraft !== false ||
				!INVOICE_QR_ISSUED_STATUSES.includes(snapshot.receipt.documentStatus as never)))
	)
		throw new InvoiceQrSourceReviewError()
	if (
		snapshot.sourceIdentity &&
		(snapshot.sourceIdentity.companyId !== companyId ||
			snapshot.sourceIdentity.invoiceId !== invoiceId ||
			snapshot.sourceIdentity.paymentId !== null ||
			(snapshot.sourceIdentity.branchId !== null &&
				(!Number.isSafeInteger(snapshot.sourceIdentity.branchId) ||
					snapshot.sourceIdentity.branchId <= 0)))
	)
		throw new InvoiceQrSourceReviewError()
	const copy = JSON.parse(JSON.stringify(snapshot)) as DocumentSnapshot
	delete copy.eisSource
	delete copy.frozenCasPreview
	if (snapshot.receipt.isDraft === true) {
		copy.receipt.isDraft = false
		copy.receipt.documentStatus = issuedStatus
	}
	if (issuedStatus && ["voided", "refunded", "cancelled"].includes(issuedStatus))
		copy.receipt.documentStatus = issuedStatus
	copy.receipt.invoiceQrUrl = url
	copy.qrRendition = {
		protocol: INVOICE_QR_RENDITION_VERSION,
		sourceDocumentId: source.id,
		sourceSnapshotSha256: invoiceSnapshotHash(snapshot),
		invoiceQrUrl: url,
	}
	return copy
}
