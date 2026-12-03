import { sql } from "drizzle-orm"

import type { PooledDBClient } from "@repo/db/client"

import type { InvoiceQrRefreshResult } from "./document-archive.service"
import { InvoiceQrSourceReviewError } from "./invoice-qr-rendition"

export type InvoiceQrBulkOptions = {
	expectedDatabase: string
	companyId: string
	actorId: string
	apply: boolean
}
export type InvoiceQrInventory = {
	issuedInvoices: number
	withStoredSource: number
	missingStoredSource: number
}
export type InvoiceQrBulkResult = InvoiceQrInventory & {
	mode: "preview" | "apply"
	created: number
	existing: number
	ready: number
	pending: number
	needsReview: number
}
export interface InvoiceQrBulkRepository {
	databaseName(): Promise<string>
	compatibleSchema(): Promise<boolean>
	inventory(companyId: string): Promise<InvoiceQrInventory>
	candidates(companyId: string, afterId: number): Promise<number[]>
	refresh(companyId: string, invoiceId: number, actorId: string): Promise<InvoiceQrRefreshResult>
}
export class InvoiceQrBulkError extends Error {
	constructor(
		readonly code: string,
		readonly progress?: InvoiceQrBulkResult
	) {
		super(code)
	}
}
function validate(options: InvoiceQrBulkOptions) {
	if (!/^[A-Za-z0-9_-]{1,63}$/.test(options.expectedDatabase))
		throw new InvoiceQrBulkError("INVOICE_QR_EXPLICIT_DATABASE_REQUIRED")
	for (const field of [options.companyId, options.actorId]) {
		if (
			typeof field !== "string" ||
			!field.trim() ||
			field.length > 200 ||
			/[\u0000-\u001f\u007f]/.test(field)
		)
			throw new InvoiceQrBulkError("INVOICE_QR_EXPLICIT_COMPANY_AND_OPERATOR_REQUIRED")
	}
}
export function parseInvoiceQrBulkArguments(args: string[]): InvoiceQrBulkOptions {
	const options: InvoiceQrBulkOptions = {
		expectedDatabase: "",
		companyId: "",
		actorId: "",
		apply: false,
	}
	const seen = new Set<string>()
	for (let i = 0; i < args.length; i++) {
		const flag = args[i]!
		if (seen.has(flag)) throw new InvoiceQrBulkError("INVOICE_QR_INVALID_ARGUMENTS")
		seen.add(flag)
		if (flag === "--apply") {
			options.apply = true
			continue
		}
		if (!["--expected-database", "--company-id", "--actor-id"].includes(flag))
			throw new InvoiceQrBulkError("INVOICE_QR_INVALID_ARGUMENTS")
		const value = args[++i]
		if (!value || value.startsWith("--"))
			throw new InvoiceQrBulkError("INVOICE_QR_INVALID_ARGUMENTS")
		if (flag === "--expected-database") options.expectedDatabase = value
		if (flag === "--company-id") options.companyId = value
		if (flag === "--actor-id") options.actorId = value
	}
	validate(options)
	return options
}

/** Explicit document-only operation. Source invoice facts and original archive rows are untouched. */
export async function refreshCompanyInvoiceQr(
	options: InvoiceQrBulkOptions,
	repository: InvoiceQrBulkRepository
): Promise<InvoiceQrBulkResult> {
	validate(options)
	if ((await repository.databaseName()) !== options.expectedDatabase)
		throw new InvoiceQrBulkError("INVOICE_QR_UNEXPECTED_DATABASE")
	if (!(await repository.compatibleSchema()))
		throw new InvoiceQrBulkError("INVOICE_QR_ARCHIVE_SCHEMA_REQUIRED")
	const inventory = await repository.inventory(options.companyId)
	const result: InvoiceQrBulkResult = {
		...inventory,
		mode: options.apply ? "apply" : "preview",
		created: 0,
		existing: 0,
		ready: 0,
		pending: 0,
		needsReview: 0,
	}
	if (!options.apply) return result
	let afterId = 0
	try {
		while (true) {
			const batch = await repository.candidates(options.companyId, afterId)
			if (!batch.length) break
			for (const invoiceId of batch) {
				if (!Number.isSafeInteger(invoiceId) || invoiceId <= afterId)
					throw new InvoiceQrBulkError("INVOICE_QR_INVALID_CANDIDATE")
				afterId = invoiceId
				try {
					const saved = await repository.refresh(options.companyId, invoiceId, options.actorId)
					if (saved.invoiceId !== invoiceId)
						throw new InvoiceQrBulkError("INVOICE_QR_INVALID_RESULT")
					if (saved.created) result.created++
					else result.existing++
					if (saved.status === "ready") result.ready++
					else result.pending++
				} catch (error) {
					if (error instanceof InvoiceQrSourceReviewError) result.needsReview++
					else throw error
				}
			}
		}
		return result
	} catch {
		throw new InvoiceQrBulkError("INVOICE_QR_APPLY_STOPPED", result)
	}
}

const rows = (result: unknown): Record<string, any>[] =>
	Array.isArray(result) ? result : ((result as { rows?: Record<string, any>[] })?.rows ?? [])
export function createInvoiceQrBulkRepository(
	db: PooledDBClient,
	refresh: InvoiceQrBulkRepository["refresh"],
	compatibleSchema: () => Promise<boolean>
): InvoiceQrBulkRepository {
	const eligible = sql`i.status IN ('posted','paid','partially_paid','voided','refunded','cancelled')
		AND i.record_origin<>'historical' AND nullif(btrim(i.manual_serial),'') IS NULL`
	return {
		databaseName: async () =>
			String(rows(await db.execute(sql`SELECT current_database() AS name`))[0]?.name ?? ""),
		compatibleSchema,
		inventory: async companyId => {
			const row = rows(
				await db.execute(sql`
				SELECT count(*)::integer AS issued,
				count(*) FILTER (WHERE EXISTS(SELECT 1 FROM transaction_documents d WHERE d.company_id=i.company_id AND d.invoice_id=i.id AND d.kind='invoice' AND d.event<>'invoice_qr_updated'))::integer AS archived
				FROM sales_invoice i WHERE i.company_id=${companyId} AND ${eligible}
			`)
			)[0]
			const issuedInvoices = Number(row?.issued ?? 0),
				withStoredSource = Number(row?.archived ?? 0)
			return {
				issuedInvoices,
				withStoredSource,
				missingStoredSource: issuedInvoices - withStoredSource,
			}
		},
		candidates: async (companyId, afterId) =>
			rows(
				await db.execute(sql`
			SELECT i.id FROM sales_invoice i WHERE i.company_id=${companyId} AND i.id>${afterId} AND ${eligible}
			ORDER BY i.id LIMIT 100
		`)
			).map(row => Number(row.id)),
		refresh,
	}
}
