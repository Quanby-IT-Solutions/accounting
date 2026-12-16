import { BadRequestException } from "@nestjs/common"
import { and, eq, inArray, sql } from "drizzle-orm"

import { MAX_INVOICE_SERIAL, normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"
import { adjustmentSeriesByType } from "@repo/contracts/src/adjustment-series"
import { createDBClient } from "@repo/db/client"
import { documentSeries } from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { recordInvoiceSeriesAudit } from "@/common/audit/invoice-series-audit"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import {
	assertValidPrintedSeriesNamespace,
	printedSeriesNamespacesCollide,
} from "@/modules/v1/einvoice-functional/branch-series-policy"

import { SERIES_DOC_TYPES, type SeriesDocType } from "./series-doc-types"
import type { DataSession } from "./types"

type RawRow = Record<string, unknown>

const INVOICE_SERIES_TYPES = [
	"invoice",
	"sales_invoice",
	"service_invoice",
	"billing_invoice",
	"commercial_invoice",
]
function rowsOf(result: unknown): RawRow[] {
	if (Array.isArray(result)) return result
	return (result as { rows?: RawRow[] } | null)?.rows ?? []
}

/**
 * The company series numbers the head office. Branches number their invoices
 * independently (RR 18-2012), so their ranges are not compared.
 */
async function assertCompanyInvoiceNamespace(
	tx: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
	companyId: string,
	range: { startNo: number; endNo: number },
	excludeId?: number
) {
	const [company] = rowsOf(
		await tx.execute(sql`
		SELECT invoice_number_digits AS digits FROM companies WHERE id = ${companyId}
	`)
	)
	const digits = normalizeInvoiceNumberDigits(Number(company?.digits))
	const peers = rowsOf(
		await tx.execute(sql`
		SELECT '' AS prefix, start_no AS "startNo", end_no AS "endNo"
		FROM document_series
		WHERE company_id = ${companyId} AND document_type::text IN ('invoice', 'sales_invoice', 'service_invoice', 'billing_invoice', 'commercial_invoice')
			AND is_primary = true AND (${excludeId ?? null}::integer IS NULL OR id <> ${excludeId ?? null})
	`)
	).flatMap(row => {
		const startNo = Number(row.startNo)
		const storedEnd = Number(row.endNo)
		if (
			!Number.isSafeInteger(startNo) ||
			!Number.isSafeInteger(storedEnd) ||
			startNo < 1 ||
			storedEnd < startNo
		)
			throw new BadRequestException(
				"A saved invoice series range requires review before changing numbering."
			)
		const endNo = Math.min(storedEnd, 10 ** digits - 1)
		return startNo <= endNo ? [{ prefix: String(row.prefix ?? ""), startNo, endNo, digits }] : []
	})
	// Company invoice allocation prints the numeric body, ignoring document_series.prefix.
	// Retired ranges remain peers because their already-issued numbers cannot be reused.
	const candidate = { prefix: "", ...range, digits }
	assertValidPrintedSeriesNamespace(candidate)
	if (peers.some(peer => printedSeriesNamespacesCollide(candidate, peer)))
		throw new BadRequestException(
			"This range overlaps another invoice number range in your company, such as the one for another invoice type. Use numbers that do not overlap."
		)
}

function seriesId(value: unknown): number | null {
	const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value
	return typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null
}

async function resolveCompanyId(userId: string): Promise<string | null> {
	const scoped = getWorkspaceActor(userId)
	if (scoped) return scoped.companyId
	const db = createDBClient()
	const result = await db.execute(sql`
		SELECT company_id
		FROM users
		WHERE id = ${userId}
		LIMIT 1
	`)
	const rows = Array.isArray(result)
		? (result as RawRow[])
		: ((result as { rows?: RawRow[] }).rows ?? [])
	return (rows[0]?.company_id as string | null) ?? null
}

export async function GET(session: DataSession): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)

		if (!companyId) {
			return Response.json({ message: "Company not found." }, { status: 404 })
		}

		const series = await db
			.select()
			.from(documentSeries)
			.where(eq(documentSeries.companyId, companyId))
			.orderBy(documentSeries.createdAt)

		return Response.json({ series })
	} catch (error) {
		console.error("[setup/document-series GET]", error)
		return Response.json({ message: "Failed to load document series." }, { status: 500 })
	}
}

const FOOTER_FIELDS = [
	"atpNo",
	"atpIssuedAt",
	"atpValidUntil",
	"looseLeafPermitNo",
	"looseLeafPermitIssuedAt",
	"looseLeafPermitValidUntil",
] as const
type FooterUpdates = Partial<Record<(typeof FOOTER_FIELDS)[number], string | null>>

function parseFooterFields(
	body: Record<string, unknown>
): { values: FooterUpdates } | { error: string } {
	const values: FooterUpdates = {}
	for (const key of FOOTER_FIELDS) {
		if (body[key] === undefined) continue
		if (body[key] !== null && typeof body[key] !== "string")
			return { error: `${key} must be text.` }
		const value = typeof body[key] === "string" ? body[key].trim() : ""
		values[key] = value || null
		if (
			value &&
			(key === "atpIssuedAt" ||
				key === "atpValidUntil" ||
				key === "looseLeafPermitIssuedAt" ||
				key === "looseLeafPermitValidUntil")
		) {
			const date = new Date(`${value}T00:00:00Z`)
			if (
				!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
				value.startsWith("0000-") ||
				!Number.isFinite(date.getTime()) ||
				date.toISOString().slice(0, 10) !== value
			)
				return { error: `${key} must be a valid date in YYYY-MM-DD format.` }
		}
	}
	return { values }
}

function footerDateError(values: FooterUpdates): string | null {
	if (
		(values.looseLeafPermitIssuedAt || values.looseLeafPermitValidUntil) &&
		!values.looseLeafPermitNo?.trim()
	)
		return "The loose-leaf permit date requires its permit number."
	if ((values.atpIssuedAt || values.atpValidUntil) && !values.atpNo?.trim())
		return "The Authority to Print date requires its ATP number."
	if (values.looseLeafPermitValidUntil && !values.looseLeafPermitIssuedAt)
		return "Enter the loose-leaf permit date issued with its Valid Until date."
	if (values.atpValidUntil && !values.atpIssuedAt)
		return "Enter the Authority to Print date issued with its Valid Until date."
	if (
		values.looseLeafPermitIssuedAt &&
		values.looseLeafPermitValidUntil &&
		values.looseLeafPermitValidUntil < values.looseLeafPermitIssuedAt
	)
		return "Loose-leaf permit Valid Until cannot be earlier than the date issued."
	if (values.atpIssuedAt && values.atpValidUntil && values.atpValidUntil < values.atpIssuedAt)
		return "ATP Valid Until cannot be earlier than the date issued."
	return null
}

export async function POST(session: DataSession, request: Request): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)

		if (!companyId) {
			return Response.json({ message: "Company not found." }, { status: 404 })
		}

		const payload: unknown = await request.json().catch(() => null)
		if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
			return Response.json({ message: "Enter valid invoice numbering details." }, { status: 400 })
		}
		const body = payload as Record<string, unknown>
		const footer = parseFooterFields(body)
		if ("error" in footer) return Response.json({ message: footer.error }, { status: 400 })
		const footerError = footerDateError(footer.values)
		if (footerError) return Response.json({ message: footerError }, { status: 400 })
		const documentType = typeof body.documentType === "string" ? body.documentType.trim() : ""
		if (!documentType) {
			return Response.json({ message: "document_type is required." }, { status: 400 })
		}
		if (!SERIES_DOC_TYPES.includes(documentType as SeriesDocType)) {
			return Response.json(
				{ message: `document_type must be one of: ${SERIES_DOC_TYPES.join(", ")}.` },
				{ status: 400 }
			)
		}

		for (const [key, label] of [
			["startNo", "Starting number"],
			["nextNo", "Next unused number"],
			["endNo", "Last number"],
		] as const) {
			const value = body[key]
			if (
				typeof value !== "number" ||
				!Number.isSafeInteger(value) ||
				value < 1 ||
				value > MAX_INVOICE_SERIAL
			) {
				return Response.json(
					{
						message: `${label} must be a whole number from 1 to 999,999,999,999.`,
					},
					{ status: 400 }
				)
			}
		}
		const startNo = body.startNo as number
		const nextNo = body.nextNo as number
		const endNo = body.endNo as number

		if (startNo > endNo) {
			return Response.json(
				{ message: "Starting number cannot be greater than the last number in the range." },
				{ status: 400 }
			)
		}
		if (nextNo < startNo || nextNo > endNo) {
			return Response.json(
				{
					message: `Next unused number (${nextNo}) must be between ${startNo} and ${endNo}. If the range is fully used, configure a new range.`,
				},
				{ status: 400 }
			)
		}
		const adjustmentSeries = adjustmentSeriesByType(documentType)
		const text: Partial<
			Record<"documentTitle" | "prefix" | "atpNo" | "ptuNo" | "dateIssued" | "notes", string>
		> = {}
		for (const key of [
			"documentTitle",
			"prefix",
			"atpNo",
			"ptuNo",
			"dateIssued",
			"notes",
		] as const) {
			if (body[key] === undefined || body[key] === null) continue
			if (typeof body[key] !== "string") {
				return Response.json({ message: `${key} must be text.` }, { status: 400 })
			}
			text[key] = (body[key] as string).trim() || undefined
		}
		if (text.dateIssued) {
			const date = new Date(`${text.dateIssued}T00:00:00Z`)
			if (
				!/^\d{4}-\d{2}-\d{2}$/.test(text.dateIssued) ||
				!Number.isFinite(date.getTime()) ||
				date.toISOString().slice(0, 10) !== text.dateIssued
			) {
				return Response.json(
					{ message: "Date issued must be a valid date in YYYY-MM-DD format." },
					{ status: 400 }
				)
			}
		}
		for (const key of ["isVat", "isPrimary"] as const) {
			if (body[key] !== undefined && typeof body[key] !== "boolean") {
				return Response.json({ message: `${key} must be true or false.` }, { status: 400 })
			}
		}
		const isPrimary = body.isPrimary !== false
		// ATP and PTU are client registration references when applicable, not
		// interchangeable supplier accreditation details or universal prerequisites.

		return await db.transaction(async tx => {
			await tx.execute(
				sql`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice-series-config:${companyId}`}, 0))`
			)
			let retired: (typeof documentSeries.$inferSelect)[] = []
			if (isPrimary) {
				const current = await tx
					.select()
					.from(documentSeries)
					.where(
						and(
							eq(documentSeries.companyId, companyId),
							eq(documentSeries.documentType, documentType as SeriesDocType),
							eq(documentSeries.isPrimary, true),
							eq(documentSeries.isActive, true)
						)
					)
					.for("update")
				const exhausted = current.filter(
					series => series.status === "exhausted" || series.nextNo > series.endNo
				)
				if (exhausted.length !== current.length) {
					return Response.json(
						{
							message:
								"An active primary series already exists for this company and document type.",
						},
						{ status: 409 }
					)
				}
				if (exhausted.length) {
					const previousEnd = Math.max(...exhausted.map(series => series.endNo))
					if (startNo <= previousEnd) {
						return Response.json(
							{
								message: `The new range must start after ${previousEnd} to avoid reusing invoice numbers.`,
							},
							{ status: 400 }
						)
					}
				}
				if (INVOICE_SERIES_TYPES.includes(documentType))
					await assertCompanyInvoiceNamespace(tx, companyId, { startNo, endNo })
				retired = exhausted.map(series => ({ ...series }))
			}

			if (adjustmentSeries) {
				const issued = await tx.execute(sql`
					SELECT COALESCE(MAX(series_no), 0) AS max_no
					FROM adjustment_documents
					WHERE company_id = ${companyId}
						AND series_code = ${adjustmentSeries.code}
						AND COALESCE(series_scope, '') = ''
				`)
				const issuedRows = Array.isArray(issued)
					? (issued as Record<string, unknown>[])
					: ((issued as { rows?: Record<string, unknown>[] }).rows ?? [])
				const issuedMax = Number(issuedRows[0]?.max_no ?? 0)
				if (nextNo <= issuedMax) {
					return Response.json(
						{
							message: `Next unused number must continue after ${issuedMax}. Existing adjustment numbers stay in place.`,
						},
						{ status: 400 }
					)
				}
			}
			const ready = await schemaCapability(tx)
			if (
				(footer.values.atpValidUntil || footer.values.looseLeafPermitValidUntil) &&
				!ready.birFunctional
			) {
				return Response.json({ message: DATABASE_UPDATE_MESSAGE }, { status: 409 })
			}
			const { atpValidUntil, looseLeafPermitValidUntil, ...storedFooter } = footer.values
			if (retired.length) {
				// Issuing the final number can leave the exhausted row active until the next range is saved.
				await tx
					.update(documentSeries)
					.set({ status: "exhausted", isActive: false, updatedAt: new Date() })
					.where(
						and(
							eq(documentSeries.companyId, companyId),
							eq(documentSeries.documentType, documentType as SeriesDocType),
							inArray(
								documentSeries.id,
								retired.map(series => series.id)
							)
						)
					)
				for (const before of retired)
					await recordInvoiceSeriesAudit(tx, {
						companyId,
						userId: session.user.id,
						id: before.id,
						action: "update",
						before,
						after: { ...before, status: "exhausted", isActive: false },
					})
			}
			const [created] = await tx
				.insert(documentSeries)
				.values({
					companyId,
					branchId: null,
					terminalId: null,
					documentType: documentType as SeriesDocType,
					documentTitle: adjustmentSeries?.title ?? text.documentTitle,
					prefix: adjustmentSeries?.prefix ?? text.prefix ?? "",
					startNo,
					nextNo,
					endNo,
					atpNo: text.atpNo,
					...storedFooter,
					ptuNo: text.ptuNo,
					dateIssued: text.dateIssued,
					isVat: (body.isVat as boolean | undefined) ?? true,
					isPrimary,
					status: "active",
					isActive: true,
					notes: text.notes,
				})
				.returning()
			if (
				created &&
				ready.birFunctional &&
				(atpValidUntil !== undefined || looseLeafPermitValidUntil !== undefined)
			) {
				await tx.execute(sql`
					UPDATE document_series
					SET atp_valid_until = ${atpValidUntil ?? null}::date,
						loose_leaf_permit_valid_until = ${looseLeafPermitValidUntil ?? null}::date
					WHERE id = ${created.id}
				`)
			}

			if (!created) throw new Error("Document series was not saved.")
			await recordInvoiceSeriesAudit(tx, {
				companyId,
				userId: session.user.id,
				id: created.id,
				action: "create",
				before: null,
				after: { ...created, atpValidUntil, looseLeafPermitValidUntil },
			})
			return Response.json({ series: created }, { status: 201 })
		})
	} catch (error: unknown) {
		if (error instanceof BadRequestException)
			return Response.json({ message: error.message }, { status: 400 })
		// Neon HTTP driver wraps PG errors: top-level is a query error, PG code is in .cause
		const pgError = error as { code?: string; cause?: { code?: string } }
		const causeStr = String((pgError.cause as Error | undefined)?.message ?? "")
		if (
			pgError.code === "23505" ||
			pgError.cause?.code === "23505" ||
			causeStr.includes("duplicate key") ||
			causeStr.includes("unique constraint")
		) {
			return Response.json(
				{
					message: "An active primary series already exists for this company and document type.",
				},
				{ status: 409 }
			)
		}
		console.error("[setup/document-series POST]", error)
		return Response.json({ message: "Failed to create document series." }, { status: 500 })
	}
}

export async function PATCH(session: DataSession, request: Request): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)
		if (!companyId) {
			return Response.json({ message: "Company not found." }, { status: 404 })
		}
		const payload: unknown = await request.json().catch(() => null)
		if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
			return Response.json({ message: "Enter valid invoice numbering details." }, { status: 400 })
		}
		const body = payload as Record<string, unknown>
		const footer = parseFooterFields(body)
		if ("error" in footer) return Response.json({ message: footer.error }, { status: 400 })
		const id = seriesId(body.id)
		if (!id) {
			return Response.json({ message: "A valid series id is required." }, { status: 400 })
		}
		if (
			body.nextNo !== undefined &&
			(typeof body.nextNo !== "number" ||
				!Number.isSafeInteger(body.nextNo) ||
				body.nextNo < 1 ||
				body.nextNo > MAX_INVOICE_SERIAL)
		) {
			return Response.json(
				{ message: "Next unused number must be a whole number from 1 to 999,999,999,999." },
				{ status: 400 }
			)
		}
		if (body.notes !== undefined && typeof body.notes !== "string") {
			return Response.json({ message: "notes must be text." }, { status: 400 })
		}
		const nextNo = body.nextNo as number | undefined
		const notes = body.notes as string | undefined
		const ownedSeries = and(eq(documentSeries.id, id), eq(documentSeries.companyId, companyId))

		return await db.transaction(async tx => {
			await tx.execute(
				sql`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice-series-config:${companyId}`}, 0))`
			)
			const [current] = await tx.select().from(documentSeries).where(ownedSeries).for("update")
			if (!current) {
				return Response.json({ message: "Series not found in your company." }, { status: 404 })
			}
			const updatesAtp =
				footer.values.atpNo !== undefined ||
				footer.values.atpIssuedAt !== undefined ||
				footer.values.atpValidUntil !== undefined
			const footerError = footerDateError({
				...(updatesAtp ? { atpNo: current.atpNo, atpIssuedAt: current.atpIssuedAt } : {}),
				looseLeafPermitNo: current.looseLeafPermitNo,
				looseLeafPermitIssuedAt: current.looseLeafPermitIssuedAt,
				...footer.values,
			})
			if (footerError) return Response.json({ message: footerError }, { status: 400 })
			// Read the cursor while locked so a concurrently issued number cannot be reused.
			if (nextNo !== undefined && nextNo < current.nextNo) {
				return Response.json(
					{ message: "Cannot lower next_no below the highest consumed number." },
					{ status: 400 }
				)
			}
			const ready = await schemaCapability(tx)
			const pendingValidity = Boolean(
				footer.values.atpValidUntil || footer.values.looseLeafPermitValidUntil
			)
			if (pendingValidity && !ready.birFunctional) {
				return Response.json({ message: DATABASE_UPDATE_MESSAGE }, { status: 409 })
			}
			const { atpValidUntil, looseLeafPermitValidUntil, ...storedFooter } = footer.values
			let endNo: number | undefined
			if (body.endNo !== undefined) {
				if (
					typeof body.endNo !== "number" ||
					!Number.isSafeInteger(body.endNo) ||
					body.endNo < 1 ||
					body.endNo > MAX_INVOICE_SERIAL
				) {
					return Response.json(
						{ message: "Last number must be a whole number from 1 to 999,999,999,999." },
						{ status: 400 }
					)
				}
				endNo = body.endNo
			}
			const updates: FooterUpdates & {
				updatedAt: Date
				nextNo?: number
				endNo?: number
				status?: "exhausted"
				isActive?: boolean
				notes?: string
			} = { updatedAt: new Date(), ...storedFooter }
			if (nextNo !== undefined) {
				updates.nextNo = nextNo
				if (nextNo > (endNo ?? current.endNo)) {
					updates.status = "exhausted"
					updates.isActive = false
				}
			}
			if (endNo !== undefined) {
				const cursor = nextNo ?? current.nextNo
				if (endNo < cursor) {
					return Response.json(
						{ message: "Last number cannot be lower than the next unused number." },
						{ status: 400 }
					)
				}
				updates.endNo = endNo
				if (
					endNo !== current.endNo &&
					current.isPrimary &&
					INVOICE_SERIES_TYPES.includes(current.documentType)
				)
					await assertCompanyInvoiceNamespace(
						tx,
						companyId,
						{ startNo: current.startNo, endNo },
						current.id
					)
			}
			if (notes !== undefined) updates.notes = notes.trim()

			const [updated] = await tx.update(documentSeries).set(updates).where(ownedSeries).returning()
			if (!updated) {
				return Response.json({ message: "Series not found in your company." }, { status: 404 })
			}
			if (
				ready.birFunctional &&
				(atpValidUntil !== undefined || looseLeafPermitValidUntil !== undefined)
			) {
				await tx.execute(sql`
					UPDATE document_series
					SET atp_valid_until = ${atpValidUntil ?? null}::date,
						loose_leaf_permit_valid_until = ${looseLeafPermitValidUntil ?? null}::date
					WHERE id = ${id} AND company_id = ${companyId}
				`)
			}

			await recordInvoiceSeriesAudit(tx, {
				companyId,
				branchId: current.branchId,
				terminalId: current.terminalId,
				userId: session.user.id,
				id,
				action: "update",
				before: current,
				after: { ...updated, atpValidUntil, looseLeafPermitValidUntil },
			})
			return Response.json({ series: updated })
		})
	} catch (error) {
		if (error instanceof BadRequestException)
			return Response.json({ message: error.message }, { status: 400 })
		console.error("[setup/document-series PATCH]", error)
		return Response.json({ message: "Failed to update document series." }, { status: 500 })
	}
}

export async function DELETE(session: DataSession, request: Request): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	const { searchParams } = new URL(request.url)
	const id = seriesId(searchParams.get("id"))
	if (!id) {
		return Response.json({ message: "A valid series id is required." }, { status: 400 })
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)
		if (!companyId) {
			return Response.json({ message: "Company not found." }, { status: 404 })
		}
		const ownedSeries = and(eq(documentSeries.id, id), eq(documentSeries.companyId, companyId))

		return await db.transaction(async tx => {
			const [current] = await tx.select().from(documentSeries).where(ownedSeries).for("update")
			if (!current) {
				return Response.json({ message: "Series not found in your company." }, { status: 404 })
			}
			// Hold the same row lock used by invoice allocation until deletion completes.
			if (current.nextNo > current.startNo) {
				return Response.json(
					{
						message: "Series has consumed numbers and cannot be deleted. Archive it instead.",
					},
					{ status: 409 }
				)
			}
			await tx.delete(documentSeries).where(ownedSeries)
			await recordInvoiceSeriesAudit(tx, {
				companyId,
				branchId: current.branchId,
				terminalId: current.terminalId,
				userId: session.user.id,
				id,
				action: "delete",
				before: current,
				after: null,
			})

			return Response.json({ message: "Series deleted." })
		})
	} catch (error) {
		console.error("[setup/document-series DELETE]", error)
		return Response.json({ message: "Failed to delete document series." }, { status: 500 })
	}
}
