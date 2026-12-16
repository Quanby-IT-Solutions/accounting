import { ForbiddenException } from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"

import { customers, salesInvoices } from "@repo/db/schema"

import type { PageAccessRequirement } from "@/common/security/require-any-page"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs } from "@/config/contract-types"

/**
 * The invoice register (INV-1): `salesInvoices.list` with `limit`. Paged,
 * filtered and searched in the query, with each row's source and buyer name.
 * The list without `limit` is unchanged.
 */
export type RegisterInput = NonNullable<V1Inputs["salesInvoices"]["list"]>
export type InvoiceSource = "electronic" | "draft" | "historical" | "manual"

/** The pages that open the register on the web: Invoice, or the credit-memo workspace. */
export const REGISTER_PAGES: PageAccessRequirement = {
	routes: ["/accounting/sales-invoice", "/accounting/credit-memo"],
}

export const isRegisterRequest = (input: RegisterInput) => input.limit !== undefined

/**
 * Register mode needs the Invoice or Credit Memo page grant (owner decision,
 * INV-1). A refusal is audited, then answered 403. The unpaged list is a
 * shared read and is not checked here.
 */
export async function assertRegisterAccess(actorId: string) {
	const actor = getWorkspaceActor(actorId)
	if (!actor) throw new ForbiddenException("The invoice register needs a workspace.")
	// Loaded here, not at the top: page-access pulls in the contract package,
	// and the service's other importers (and their specs) must not.
	const { assertActionPageAccess } = await import("@/common/security/page-access")
	const { recordPageDenial } = await import("@/common/security/audit-page-denial")
	try {
		await assertActionPageAccess(actor, REGISTER_PAGES, {})
	} catch (error) {
		if (error instanceof ForbiddenException)
			await recordPageDenial(
				actor,
				REGISTER_PAGES,
				{ method: "GET", path: "/api/v1/sales-invoice-official-receipt/invoices" },
				{ module: "sales-invoices", entityName: "Invoice register" }
			)
		throw error
	}
}

/** A paper (manual) invoice carries a manual serial. */
const manualSerial = sql`coalesce(to_jsonb(${salesInvoices})->>'manual_serial', '') <> ''`
const historical = sql`${salesInvoices.recordOrigin} = 'historical'`

/** The source rule, in SQL, for the `source` filter. */
export function sourceCondition(source: InvoiceSource): SQL {
	switch (source) {
		case "historical":
			return historical
		case "manual":
			return sql`(NOT (${historical}) AND ${manualSerial})`
		case "draft":
			return sql`(NOT (${historical}) AND NOT (${manualSerial}) AND ${salesInvoices.status} = 'draft')`
		case "electronic":
			return sql`(NOT (${historical}) AND NOT (${manualSerial}) AND ${salesInvoices.status} <> 'draft')`
	}
}

/** The same rule for a loaded invoice. */
export function invoiceSourceOf(invoice: {
	recordOrigin?: string | null
	manualSerial?: string | null
	status: string
}): InvoiceSource {
	if (invoice.recordOrigin === "historical") return "historical"
	if (invoice.manualSerial?.trim()) return "manual"
	if (invoice.status === "draft") return "draft"
	return "electronic"
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, match => `\\${match}`)

/** A number an older draft still holds is not its own (`draftHoldsNoNumber`). */
const heldByDraft = sql`(${salesInvoices.status}::text = 'draft'
	AND ${salesInvoices.recordOrigin} <> 'historical'
	AND coalesce(to_jsonb(${salesInvoices})->>'manual_serial', '') = ''
	AND ${salesInvoices.transactionNo} NOT LIKE 'OFFLINE-ISSUE-%')`

/**
 * The register's filters as SQL: issue date in Philippine calendar days (as
 * the invoice report), source, and search over the same fields as the list
 * plus the buyer's name.
 */
export function registerConditions(input: RegisterInput): SQL[] {
	const conditions: SQL[] = []
	if (input.from) conditions.push(sql`${salesInvoices.transactionDate} >= ${input.from}::date`)
	if (input.to)
		conditions.push(sql`${salesInvoices.transactionDate} < (${input.to}::date + interval '1 day')`)
	if (input.source) conditions.push(sourceCondition(input.source))
	const search = input.search?.trim().toLowerCase()
	if (search) {
		const like = `%${escapeLike(search)}%`
		conditions.push(sql`(
			lower(concat_ws(' ', ${salesInvoices.transactionNo},
				CASE WHEN ${heldByDraft} THEN NULL ELSE ${salesInvoices.receiptNo} END,
				CASE WHEN ${heldByDraft} THEN NULL ELSE ${salesInvoices.invoiceNo} END, ${salesInvoices.status}::text,
				coalesce(${salesInvoices.customerId}::text, ''),
				coalesce(${salesInvoices.sourceCustomerName}, ''))) LIKE ${like} ESCAPE '\\'
			OR EXISTS (SELECT 1 FROM ${customers} WHERE ${customers.id} = ${salesInvoices.customerId}
				AND lower(${customers.name}) LIKE ${like} ESCAPE '\\')
		)`)
	}
	return conditions
}
