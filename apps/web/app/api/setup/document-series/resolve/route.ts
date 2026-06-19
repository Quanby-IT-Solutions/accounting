import { NextRequest, NextResponse } from "next/server"
import { and, desc, eq, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { documentSeries } from "@repo/db/schema"

import { getSession } from "@/services/better-auth/auth-server"

export const dynamic = "force-dynamic"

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

// Resolve the primary active invoice series for a terminal and document type.
// Used by sales posting to find the current series before issuing a number.
export async function GET(request: NextRequest) {
	const session = await getSession()
	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const { searchParams } = new URL(request.url)
	const rawTerminalId = searchParams.get("terminalId")
	const documentType = searchParams.get("documentType")

	if (!rawTerminalId || isNaN(Number(rawTerminalId))) {
		return NextResponse.json({ message: "terminalId is required." }, { status: 400 })
	}
	if (!documentType) {
		return NextResponse.json({ message: "documentType is required." }, { status: 400 })
	}
	if (!VALID_DOC_TYPES.includes(documentType as SeriesDocType)) {
		return NextResponse.json(
			{ message: `documentType must be one of: ${VALID_DOC_TYPES.join(", ")}.` },
			{ status: 400 }
		)
	}

	try {
		const db = createDBClient()
		const terminalId = Number(rawTerminalId)

		// Include exhausted series so we can return a clear 409 rather than a misleading 404.
		// Active series take priority; exhausted series are the fallback when nothing active exists.
		const [series] = await db
			.select()
			.from(documentSeries)
			.where(
				and(
					eq(documentSeries.terminalId, terminalId),
					eq(documentSeries.documentType, documentType as SeriesDocType),
					eq(documentSeries.isPrimary, true),
					sql`${documentSeries.status} IN ('active', 'exhausted')`
				)
			)
			.orderBy(desc(documentSeries.isActive), desc(documentSeries.createdAt))
			.limit(1)

		if (!series) {
			return NextResponse.json(
				{ message: "No active primary series found for this terminal and document type." },
				{ status: 404 }
			)
		}

		if (!series.isActive || series.status === "exhausted" || series.nextNo > series.endNo) {
			return NextResponse.json(
				{ message: "Invoice series is exhausted. Create a new series before posting." },
				{ status: 409 }
			)
		}

		return NextResponse.json({ series })
	} catch (error) {
		console.error("[setup/document-series/resolve GET]", error)
		return NextResponse.json({ message: "Failed to resolve document series." }, { status: 500 })
	}
}
