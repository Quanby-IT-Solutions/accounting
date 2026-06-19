import { NextRequest, NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { companies, documentSeries, users } from "@repo/db/schema"

import { getSession } from "@/services/better-auth/auth-server"

export const dynamic = "force-dynamic"

type RawRow = Record<string, unknown>

async function resolveCompanyId(userId: string): Promise<string | null> {
	const db = createDBClient()
	const result = await db.execute(sql`
		SELECT COALESCE(
			(SELECT company_id FROM users WHERE id = ${userId} LIMIT 1),
			(SELECT id FROM companies ORDER BY created_at ASC LIMIT 1)
		) AS company_id
	`)
	const rows = Array.isArray(result)
		? (result as RawRow[])
		: ((result as { rows?: RawRow[] }).rows ?? [])
	return (rows[0]?.company_id as string | null) ?? null
}

export async function GET() {
	const session = await getSession()
	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)

		if (!companyId) {
			return NextResponse.json({ message: "Company not found." }, { status: 404 })
		}

		const series = await db
			.select()
			.from(documentSeries)
			.where(eq(documentSeries.companyId, companyId))
			.orderBy(documentSeries.createdAt)

		return NextResponse.json({ series })
	} catch (error) {
		console.error("[setup/document-series GET]", error)
		return NextResponse.json({ message: "Failed to load document series." }, { status: 500 })
	}
}

type SeriesDocType =
	| "invoice"
	| "sales_invoice"
	| "service_invoice"
	| "billing_invoice"
	| "payment_receipt"

const VALID_DOC_TYPES: SeriesDocType[] = [
	"invoice",
	"sales_invoice",
	"service_invoice",
	"billing_invoice",
	"payment_receipt",
]

export async function POST(request: NextRequest) {
	const session = await getSession()
	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)

		if (!companyId) {
			return NextResponse.json({ message: "Company not found." }, { status: 404 })
		}

		const body = (await request.json()) as {
			terminalId?: number
			branchId?: number
			documentType?: string
			documentTitle?: string
			prefix?: string
			startNo?: number
			nextNo?: number
			endNo?: number
			atpNo?: string
			ptuNo?: string
			dateIssued?: string
			isVat?: boolean
			isPrimary?: boolean
			notes?: string
		}

		if (!body.prefix?.trim()) {
			return NextResponse.json({ message: "prefix is required." }, { status: 400 })
		}
		if (body.endNo == null) {
			return NextResponse.json({ message: "end_no is required." }, { status: 400 })
		}
		if (!body.documentType) {
			return NextResponse.json({ message: "document_type is required." }, { status: 400 })
		}
		if (!VALID_DOC_TYPES.includes(body.documentType as SeriesDocType)) {
			return NextResponse.json(
				{ message: `document_type must be one of: ${VALID_DOC_TYPES.join(", ")}.` },
				{ status: 400 }
			)
		}

		const startNo = body.startNo ?? 1
		const nextNo = body.nextNo ?? startNo
		const endNo = body.endNo

		if (startNo > nextNo || nextNo > endNo) {
			return NextResponse.json(
				{ message: "Invalid range: start_no <= next_no <= end_no is required." },
				{ status: 400 }
			)
		}

		// Primary terminal-bound production series require ATP and PTU references.
		const isPrimary = body.isPrimary !== false
		if (isPrimary && body.terminalId && (!body.atpNo?.trim() || !body.ptuNo?.trim())) {
			return NextResponse.json(
				{ message: "Primary terminal invoice series require atp_no and ptu_no." },
				{ status: 400 }
			)
		}

		const [created] = await db
			.insert(documentSeries)
			.values({
				companyId,
				branchId: body.branchId,
				terminalId: body.terminalId,
				documentType: body.documentType as SeriesDocType,
				documentTitle: body.documentTitle,
				prefix: body.prefix.trim(),
				startNo,
				nextNo,
				endNo,
				atpNo: body.atpNo,
				ptuNo: body.ptuNo,
				dateIssued: body.dateIssued,
				isVat: body.isVat ?? true,
				isPrimary,
				status: "active",
				isActive: true,
				notes: body.notes,
			})
			.returning()

		return NextResponse.json({ series: created }, { status: 201 })
	} catch (error: unknown) {
		// Neon HTTP driver wraps PG errors: top-level is a query error, PG code is in .cause
		const pgError = error as { code?: string; cause?: { code?: string } }
		const causeStr = String((pgError.cause as Error | undefined)?.message ?? "")
		if (
			pgError.code === "23505" ||
			pgError.cause?.code === "23505" ||
			causeStr.includes("duplicate key") ||
			causeStr.includes("unique constraint")
		) {
			return NextResponse.json(
				{
					message:
						"An active series already exists for this terminal and document type.",
				},
				{ status: 409 }
			)
		}
		console.error("[setup/document-series POST]", error)
		return NextResponse.json({ message: "Failed to create document series." }, { status: 500 })
	}
}

export async function PATCH(request: NextRequest) {
	const session = await getSession()
	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()

		const body = (await request.json()) as {
			id?: number
			nextNo?: number
			notes?: string
		}

		if (!body.id) {
			return NextResponse.json({ message: "id is required." }, { status: 400 })
		}

		const [current] = await db
			.select()
			.from(documentSeries)
			.where(eq(documentSeries.id, body.id))

		if (!current) {
			return NextResponse.json({ message: "Series not found." }, { status: 404 })
		}

		// Prevent lowering next_no below the current value (consumed floor protection).
		// next_no represents the next unconsumed number; everything below it is already issued.
		if (body.nextNo !== undefined && body.nextNo < current.nextNo) {
			return NextResponse.json(
				{ message: "Cannot lower next_no below the highest consumed number." },
				{ status: 400 }
			)
		}

		const updates: {
			updatedAt: Date
			nextNo?: number
			status?: "active" | "inactive" | "archived" | "exhausted"
			isActive?: boolean
			notes?: string
		} = { updatedAt: new Date() }

		if (body.nextNo !== undefined) {
			updates.nextNo = body.nextNo
			if (body.nextNo > current.endNo) {
				updates.status = "exhausted"
				updates.isActive = false
			}
		}

		if (body.notes !== undefined) {
			updates.notes = body.notes
		}

		const [updated] = await db
			.update(documentSeries)
			.set(updates)
			.where(eq(documentSeries.id, body.id))
			.returning()

		return NextResponse.json({ series: updated })
	} catch (error) {
		console.error("[setup/document-series PATCH]", error)
		return NextResponse.json({ message: "Failed to update document series." }, { status: 500 })
	}
}

export async function DELETE(request: NextRequest) {
	const session = await getSession()
	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const { searchParams } = new URL(request.url)
	const rawId = searchParams.get("id")
	if (!rawId || isNaN(Number(rawId))) {
		return NextResponse.json({ message: "id query parameter is required." }, { status: 400 })
	}
	const id = Number(rawId)

	try {
		const db = createDBClient()

		const [current] = await db
			.select()
			.from(documentSeries)
			.where(eq(documentSeries.id, id))

		if (!current) {
			return NextResponse.json({ message: "Series not found." }, { status: 404 })
		}

		// A series with consumed numbers (next_no advanced past start_no) cannot be
		// hard-deleted — the audit trail would be lost. Archive it instead.
		if (current.nextNo > current.startNo) {
			return NextResponse.json(
				{
					message:
						"Series has consumed numbers and cannot be deleted. Archive it instead.",
				},
				{ status: 409 }
			)
		}

		await db.delete(documentSeries).where(eq(documentSeries.id, id))

		return NextResponse.json({ message: "Series deleted." })
	} catch (error) {
		console.error("[setup/document-series DELETE]", error)
		return NextResponse.json({ message: "Failed to delete document series." }, { status: 500 })
	}
}
