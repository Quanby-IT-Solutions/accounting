import { sql } from "drizzle-orm"

import type { PooledDBClient } from "@repo/db/client"

export const CURRENT_RECORD_EVENT = "current_record_preserved"

export interface PreservationOptions {
	expectedDatabase: string
	apply: boolean
	companyId?: string
	allCompanies: boolean
	actorId?: string
}
type InvoiceReference = { id: number; companyId: string }
type Scope = Pick<PreservationOptions, "companyId">
export interface PreservationInventory {
	invoices: number
	alreadyArchived: number
	eligible: number
}
export interface PreservationResult extends PreservationInventory {
	mode: "preview" | "apply"
	queued: number
	skipped: number
}
export interface PreservationRepository {
	databaseName(): Promise<string>
	compatibleSchema(): Promise<boolean>
	inventory(scope: Scope): Promise<PreservationInventory>
	candidates(scope: Scope, afterId: number): Promise<InvoiceReference[]>
	preserve(invoice: InvoiceReference, actorId: string): Promise<"queued" | "skipped">
}

export class PreservationError extends Error {
	constructor(
		readonly code: string,
		readonly progress?: { queued: number; skipped: number }
	) {
		super(code)
	}
}

/** Explicit target and scope selection are never inferred from a private URL. */
export function parsePreservationArguments(args: string[]): PreservationOptions {
	const options: PreservationOptions = {
		expectedDatabase: "",
		apply: false,
		allCompanies: false,
	}
	const seen = new Set<string>()
	for (let index = 0; index < args.length; index++) {
		const flag = args[index]!
		if (seen.has(flag)) throw new PreservationError("PRESERVATION_INVALID_ARGUMENTS")
		seen.add(flag)
		if (flag === "--apply") options.apply = true
		else if (flag === "--all-companies") options.allCompanies = true
		else if (["--expected-database", "--company-id", "--actor-id"].includes(flag)) {
			const value = args[++index]
			if (!value || value.startsWith("--"))
				throw new PreservationError("PRESERVATION_INVALID_ARGUMENTS")
			if (flag === "--expected-database") options.expectedDatabase = value
			if (flag === "--company-id") options.companyId = value
			if (flag === "--actor-id") options.actorId = value
		} else throw new PreservationError("PRESERVATION_INVALID_ARGUMENTS")
	}
	validateOptions(options)
	return options
}

function validateOptions(options: PreservationOptions) {
	if (!/^[a-zA-Z0-9_-]{1,63}$/.test(options.expectedDatabase))
		throw new PreservationError("PRESERVATION_EXPLICIT_DATABASE_REQUIRED")
	for (const value of [options.companyId, options.actorId])
		if (
			value !== undefined &&
			(!value.trim() || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value))
		)
			throw new PreservationError("PRESERVATION_INVALID_ARGUMENTS")
	if (options.companyId && options.allCompanies)
		throw new PreservationError("PRESERVATION_AMBIGUOUS_SCOPE")
	if (options.apply && !options.companyId && !options.allCompanies)
		throw new PreservationError("PRESERVATION_EXPLICIT_SCOPE_REQUIRED")
	if (options.apply && !options.actorId) throw new PreservationError("PRESERVATION_ACTOR_REQUIRED")
}

/** Queues current invoice documents only. It never manufactures historical receipts. */
export async function preserveCurrentInvoices(
	options: PreservationOptions,
	repository: PreservationRepository
): Promise<PreservationResult> {
	validateOptions(options)
	if ((await repository.databaseName()) !== options.expectedDatabase)
		throw new PreservationError("PRESERVATION_UNEXPECTED_DATABASE")
	if (!(await repository.compatibleSchema()))
		throw new PreservationError("PRESERVATION_ARCHIVE_SCHEMA_REQUIRED")
	const inventory = await repository.inventory(options)
	const result: PreservationResult = {
		...inventory,
		mode: options.apply ? "apply" : "preview",
		queued: 0,
		skipped: 0,
	}
	if (!options.apply) return result
	let afterId = 0
	try {
		while (true) {
			const batch = await repository.candidates(options, afterId)
			if (!batch.length) break
			for (const invoice of batch) {
				if (
					!Number.isSafeInteger(invoice.id) ||
					invoice.id <= afterId ||
					(options.companyId && invoice.companyId !== options.companyId)
				)
					throw new PreservationError("PRESERVATION_INVALID_CANDIDATE")
				afterId = invoice.id
				const status = await repository.preserve(invoice, options.actorId!)
				if (status === "queued") result.queued++
				else result.skipped++
			}
		}
		return result
	} catch {
		throw new PreservationError("PRESERVATION_APPLY_STOPPED", {
			queued: result.queued,
			skipped: result.skipped,
		})
	}
}

const rows = (result: unknown): Record<string, any>[] =>
	Array.isArray(result) ? result : ((result as { rows?: Record<string, any>[] })?.rows ?? [])

/** Row locking coordinates independent runs and normal invoice source changes. */
export function createPreservationRepository(
	db: PooledDBClient,
	captureInvoice: (
		transaction: any,
		invoiceId: number,
		event: string,
		actorId?: string
	) => Promise<string | null>,
	compatibleSchema: () => Promise<boolean>
): PreservationRepository {
	const scopeCondition = (scope: Scope) =>
		scope.companyId ? sql`i.company_id=${scope.companyId}` : sql`true`
	return {
		databaseName: async () =>
			String(rows(await db.execute(sql`SELECT current_database() AS name`))[0]?.name ?? ""),
		compatibleSchema,
		inventory: async scope => {
			const result = rows(
				await db.execute(sql`
				SELECT count(*)::integer AS invoices,
				 count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.transaction_documents d WHERE d.invoice_id=i.id AND d.company_id=i.company_id AND d.kind='invoice'))::integer AS archived
				FROM public.sales_invoices i WHERE ${scopeCondition(scope)}
			`)
			)[0]
			const invoices = Number(result?.invoices ?? 0),
				alreadyArchived = Number(result?.archived ?? 0)
			return { invoices, alreadyArchived, eligible: invoices - alreadyArchived }
		},
		candidates: async (scope, afterId) =>
			rows(
				await db.execute(sql`
			SELECT i.id,i.company_id AS "companyId" FROM public.sales_invoices i
			WHERE ${scopeCondition(scope)} AND i.id>${afterId}
			 AND NOT EXISTS(SELECT 1 FROM public.transaction_documents d WHERE d.invoice_id=i.id AND d.company_id=i.company_id AND d.kind='invoice')
			ORDER BY i.id LIMIT 100
		`)
			).map(row => ({ id: Number(row.id), companyId: String(row.companyId) })),
		preserve: (invoice, actorId) =>
			db.transaction(async tx => {
				await tx.execute(sql`SET LOCAL statement_timeout='15000'`)
				await tx.execute(sql`SET LOCAL lock_timeout='3000'`)
				const current = rows(
					await tx.execute(sql`
				SELECT id FROM public.sales_invoices WHERE id=${invoice.id} AND company_id=${invoice.companyId} FOR UPDATE
			`)
				)[0]
				if (!current) return "skipped"
				const existing = rows(
					await tx.execute(sql`
				SELECT id FROM public.transaction_documents WHERE invoice_id=${invoice.id} AND company_id=${invoice.companyId} AND kind='invoice' LIMIT 1
			`)
				)[0]
				if (existing) return "skipped"
				const archiveId = await captureInvoice(tx, invoice.id, CURRENT_RECORD_EVENT, actorId)
				return archiveId ? "queued" : "skipped"
			}),
	}
}
