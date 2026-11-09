import { and, desc, eq, inArray, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { documentSeries } from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"

import type { DataSession } from "./types"

type SeriesDocType =
	"invoice" | "sales_invoice" | "service_invoice" | "billing_invoice" | "payment_receipt"

const VALID_DOC_TYPES: SeriesDocType[] = [
	"invoice",
	"sales_invoice",
	"service_invoice",
	"billing_invoice",
	"payment_receipt",
]

type RawRow = Record<string, unknown>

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

// Resolve the primary active invoice series for the company and document type.
// Used by sales posting to find the current series before issuing a number.
export async function GET(session: DataSession, request: Request): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	const { searchParams } = new URL(request.url)
	const documentType = searchParams.get("documentType")

	if (!documentType) {
		return Response.json({ message: "documentType is required." }, { status: 400 })
	}
	if (!VALID_DOC_TYPES.includes(documentType as SeriesDocType)) {
		return Response.json(
			{ message: `documentType must be one of: ${VALID_DOC_TYPES.join(", ")}.` },
			{ status: 400 }
		)
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)

		if (!companyId) {
			return Response.json({ message: "Company not found." }, { status: 404 })
		}

		// Include exhausted series so we can return a clear 409 rather than a misleading 404.
		// Active series take priority; exhausted series are the fallback when nothing active exists.
		const [series] = await db
			.select()
			.from(documentSeries)
			.where(
				and(
					eq(documentSeries.companyId, companyId),
					inArray(documentSeries.documentType, [documentType as SeriesDocType, "invoice"]),
					eq(documentSeries.isPrimary, true),
					sql`${documentSeries.status} IN ('active', 'exhausted')`
				)
			)
			.orderBy(
				desc(documentSeries.isActive),
				sql`CASE WHEN ${documentSeries.documentType} = ${documentType} THEN 0 ELSE 1 END`,
				desc(documentSeries.createdAt)
			)
			.limit(1)

		if (!series) {
			return Response.json(
				{ message: "No active primary series found for this company and document type." },
				{ status: 404 }
			)
		}

		if (!series.isActive || series.status === "exhausted" || series.nextNo > series.endNo) {
			return Response.json(
				{ message: "Invoice series is exhausted. Create a new series before posting." },
				{ status: 409 }
			)
		}

		return Response.json({ series })
	} catch (error) {
		console.error("[setup/document-series/resolve GET]", error)
		return Response.json({ message: "Failed to resolve document series." }, { status: 500 })
	}
}
