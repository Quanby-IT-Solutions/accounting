import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { workspaceCompanySql } from "@/common/security/workspace-sql"

import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
	type CompanyIssuingScope,
} from "./bir-document-labels"
import type { DataSession } from "./types"

type RawRow = {
	issuingScope?: CompanyIssuingScope | null
	companyId?: string | null
	companyName?: string | null
}

function rowsFromResult(result: unknown): RawRow[] {
	if (Array.isArray(result)) return result as RawRow[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: RawRow[] }).rows ?? []) as RawRow[]
	}
	return []
}

export async function GET(session: DataSession): Promise<Response> {
	if (!session?.user?.id) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	try {
		const db = createDBClient()
		const [company] = rowsFromResult(
			await db.execute(sql`
				WITH target AS (
					SELECT ${workspaceCompanySql(session.user.id)} AS company_id
					FROM users
					WHERE id = ${session.user.id}
					LIMIT 1
				)
				SELECT
					c.id AS "companyId",
					c.legal_name AS "companyName",
					c.issuing_scope AS "issuingScope"
				FROM target t
				LEFT JOIN companies c ON c.id = t.company_id
				LIMIT 1
			`)
		)

		const issuingScope = company?.issuingScope ?? DEFAULT_ISSUING_SCOPE

		return Response.json({
			companyId: company?.companyId ?? null,
			companyName: company?.companyName ?? "",
			issuingScope,
			documentTitle: birDocumentTitleForScope(issuingScope),
			templateTitle: birTemplateTitleForScope(issuingScope),
		})
	} catch (error) {
		console.error("[setup/issuing-scope] Failed to load issuing scope.", error)
		return Response.json(
			{ message: "Unable to load your company. Please try again." },
			{ status: 500 }
		)
	}
}
