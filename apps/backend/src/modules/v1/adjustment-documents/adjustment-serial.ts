import { BadRequestException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"
import {
	adjustmentSerialCollidesWithInvoice,
	adjustmentSeriesFor,
	formatAdjustmentSerial,
	nextAdjustmentSerial,
	type AdjustmentDocumentKind,
} from "@repo/contracts/src/adjustment-series"
import { DATABASE_UPDATE_MESSAGE } from "@repo/db/schema-capability"

const HEAD_OFFICE = "00000"

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

function pgCode(error: unknown) {
	const codes = new Set<string>()
	let current: unknown = error
	for (let depth = 0; current && depth < 4; depth += 1) {
		if (typeof current === "object" && current && "code" in current) {
			const code = (current as { code?: unknown }).code
			if (typeof code === "string") codes.add(code)
		}
		current = typeof current === "object" && current && "cause" in current ? current.cause : null
	}
	return codes
}

async function relationExists(
	tx: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
	name: string
) {
	const [row] = rowsOf<{ rel: unknown }>(
		await tx.execute(sql`SELECT to_regclass(${`public.${name}`}) AS rel`)
	)
	return row?.rel !== null && row?.rel !== undefined
}

function branchScope(code: string | null | undefined) {
	const value = (code ?? "").trim()
	return /^\d{5}$/.test(value) && value !== HEAD_OFFICE ? value : ""
}

export async function allocateAdjustmentSerial(
	tx: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
	input: {
		companyId: string
		branchId: number | null
		documentType: AdjustmentDocumentKind
		invoiceNumbers: string[]
	}
) {
	const series = adjustmentSeriesFor(input.documentType)
	if (!series) throw new BadRequestException("This adjustment has no serial series.")
	const lockKey = `adjustment-serial:${input.companyId}:${series.code}`
	await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`)

	let scope = ""
	if (input.branchId !== null && (await relationExists(tx, "branches"))) {
		const [branch] = rowsOf<{ code: string | null }>(
			await tx.execute(sql`
				SELECT code FROM branches
				WHERE id = ${input.branchId} AND company_id = ${input.companyId}
				LIMIT 1
			`)
		)
		scope = branchScope(branch?.code)
	}

	let digits = 6
	if (await relationExists(tx, "companies")) {
		const [company] = rowsOf<{ digits: number | string | null }>(
			await tx.execute(sql`
				SELECT invoice_number_digits AS digits FROM companies WHERE id = ${input.companyId} LIMIT 1
			`)
		)
		digits = normalizeInvoiceNumberDigits(Number(company?.digits))
	}

	const [issued] = rowsOf<{ maxNo: number | string | null }>(
		await tx.execute(sql`
			SELECT COALESCE(MAX(n), 0) AS "maxNo" FROM (
				SELECT series_no AS n
				FROM adjustment_documents
				WHERE company_id = ${input.companyId}
					AND series_code = ${series.code}
					AND COALESCE(series_scope, '') = ${scope}
					AND series_no IS NOT NULL
				UNION ALL
				SELECT substring(document_no FROM '([0-9]+)$')::bigint
				FROM adjustment_documents
				WHERE company_id = ${input.companyId}
					AND document_type::text = ${input.documentType}
					AND series_no IS NULL
					AND ${scope} = ''
					AND document_no ~ '^ADJ-[0-9]{4}-[0-9]+$'
			) issued
		`)
	)
	const issuedMax = Number(issued?.maxNo ?? 0)

	let configuredNext = 1
	let endNo = 999_999_999_999
	let seriesRow: { id: number; table: "document_series" | "branch_document_series" } | null = null
	const useBranch = scope !== "" && (await relationExists(tx, "branch_document_series"))
	if (useBranch) {
		const [branchSeries] = rowsOf<{ id: number; nextNo: number | string; endNo: number | string }>(
			await tx.execute(sql`
				SELECT id, next_no AS "nextNo", end_no AS "endNo"
				FROM branch_document_series
				WHERE company_id = ${input.companyId}
					AND branch_code = ${scope}
					AND document_type = ${series.seriesType}
					AND is_active = true
				LIMIT 1
				FOR UPDATE
			`)
		)
		if (branchSeries) {
			configuredNext = Number(branchSeries.nextNo)
			endNo = Number(branchSeries.endNo)
			seriesRow = { id: branchSeries.id, table: "branch_document_series" }
		}
	}
	if (!seriesRow && (await relationExists(tx, "document_series"))) {
		const [companySeries] = rowsOf<{ id: number; nextNo: number | string; endNo: number | string }>(
			await tx.execute(sql`
				SELECT id, next_no AS "nextNo", end_no AS "endNo"
				FROM document_series
				WHERE company_id = ${input.companyId}
					AND document_type = ${series.seriesType}::series_doc_type
					AND is_primary = true
					AND is_active = true
					AND status = 'active'
				ORDER BY created_at
				LIMIT 1
				FOR UPDATE
			`)
		)
		if (companySeries) {
			configuredNext = Number(companySeries.nextNo)
			endNo = Number(companySeries.endNo)
			seriesRow = { id: companySeries.id, table: "document_series" }
			scope = ""
		}
	}

	const serial = nextAdjustmentSerial(configuredNext, issuedMax)
	if (serial > endNo)
		throw new BadRequestException(`${series.label.replace(/ No\.$/, "")} series is exhausted.`)
	let documentNo: string
	try {
		documentNo = formatAdjustmentSerial(series.prefix, serial, digits)
	} catch (error) {
		throw new BadRequestException(
			error instanceof Error ? error.message : "Invalid adjustment serial."
		)
	}
	if (adjustmentSerialCollidesWithInvoice(documentNo, input.invoiceNumbers))
		throw new BadRequestException("Adjustment serial number reuses an invoice serial.")

	if (seriesRow?.table === "document_series") {
		await tx.execute(sql`
			UPDATE document_series
			SET next_no = ${serial + 1}, updated_at = now()
			WHERE id = ${seriesRow.id} AND company_id = ${input.companyId}
		`)
	} else if (seriesRow?.table === "branch_document_series") {
		await tx.execute(sql`
			UPDATE branch_document_series
			SET next_no = ${serial + 1}, prefix = ${series.prefix}, updated_at = now()
			WHERE id = ${seriesRow.id} AND company_id = ${input.companyId}
		`)
	} else if (await relationExists(tx, "document_series")) {
		try {
			await tx.execute(sql`
				INSERT INTO document_series (
					company_id, document_type, document_title, prefix,
					start_no, next_no, end_no, is_vat, is_primary, status, is_active, notes
				) VALUES (
					${input.companyId}, ${series.seriesType}::series_doc_type, ${series.title}, ${series.prefix},
					1, ${serial + 1}, 999999999999, true, true, 'active', true,
					'Dedicated adjustment serial. Existing ADJ numbers were not renumbered.'
				)
			`)
			scope = ""
		} catch (error) {
			if (pgCode(error).has("22P02") || pgCode(error).has("42704"))
				throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
			throw error
		}
	}

	return {
		documentNo,
		seriesCode: series.code,
		seriesNo: serial,
		seriesScope: scope,
		label: series.label,
	}
}
