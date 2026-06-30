import { NextResponse } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
	type CompanyIssuingScope,
} from "@/core/lib/bir-document-labels"
import { getSession } from "@/services/better-auth/auth-server"

export const dynamic = "force-dynamic"

type RawRow = {
	issuingScope?: CompanyIssuingScope | null
	companyId?: string | null
}

function rowsFromResult(result: unknown): RawRow[] {
	if (Array.isArray(result)) return result as RawRow[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: RawRow[] }).rows ?? []) as RawRow[]
	}
	return []
}

export async function GET() {
	const session = await getSession()
	if (!session?.user?.id) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const [company] = rowsFromResult(
			await db.execute(sql`
				WITH target AS (
					SELECT COALESCE(
						(SELECT company_id FROM users WHERE id = ${session.user.id} LIMIT 1),
						(SELECT id FROM companies ORDER BY created_at ASC LIMIT 1)
					) AS company_id
				)
				SELECT
					c.id AS "companyId",
					c.issuing_scope AS "issuingScope"
				FROM target t
				LEFT JOIN companies c ON c.id = t.company_id
				LIMIT 1
			`)
		)

		const issuingScope = company?.issuingScope ?? DEFAULT_ISSUING_SCOPE

		return NextResponse.json({
			companyId: company?.companyId ?? null,
			issuingScope,
			documentTitle: birDocumentTitleForScope(issuingScope),
			templateTitle: birTemplateTitleForScope(issuingScope),
		})
	} catch (error) {
		console.error("[setup/issuing-scope] Failed to load issuing scope.", error)
		const issuingScope = DEFAULT_ISSUING_SCOPE
		return NextResponse.json({
			companyId: null,
			issuingScope,
			documentTitle: birDocumentTitleForScope(issuingScope),
			templateTitle: birTemplateTitleForScope(issuingScope),
		})
	}
}
