import { HttpException } from "@nestjs/common"
import { and, desc, eq, inArray, sql } from "drizzle-orm"

import {
	fiveDigitBranchCode,
	HEAD_OFFICE_SERIES_CODE,
	seriesBranchCode,
} from "@repo/contracts/bir-functional"
import { createDBClient } from "@repo/db/client"
import { documentSeries } from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import { SERIES_DOC_TYPES, seriesLookupOrder, type SeriesDocType } from "./series-doc-types"
import type { DataSession } from "./types"

type RawRow = Record<string, unknown>
const INVOICE_TYPES = new Set([
	"invoice",
	"sales_invoice",
	"service_invoice",
	"commercial_invoice",
])

function rowsOf(result: unknown): RawRow[] {
	return Array.isArray(result) ? result : ((result as { rows?: RawRow[] } | null)?.rows ?? [])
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

// Read the allocator's branch/company series without consuming a number. Issuance
// rechecks the actual counter under its transaction lock; this is a preview only.
export async function GET(session: DataSession, request: Request): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	const { searchParams } = new URL(request.url)
	const documentType = searchParams.get("documentType")

	if (!documentType) {
		return Response.json({ message: "documentType is required." }, { status: 400 })
	}
	if (!SERIES_DOC_TYPES.includes(documentType as SeriesDocType)) {
		return Response.json(
			{ message: `documentType must be one of: ${SERIES_DOC_TYPES.join(", ")}.` },
			{ status: 400 }
		)
	}

	try {
		const db = createDBClient()
		const companyId = await resolveCompanyId(session.user.id)

		if (!companyId) {
			return Response.json({ message: "Company not found." }, { status: 404 })
		}
		let selectedBranchId: number | null = null
		if (INVOICE_TYPES.has(documentType)) {
			const scope = await requireCompanyBranchScope(session.user.id, {}, db)
			if (scope.companyId !== companyId)
				return Response.json({ message: "Company not found." }, { status: 404 })
			selectedBranchId = scope.branchId
			if (selectedBranchId !== null) {
				const [branch] = rowsOf(
					await db.execute(sql`
					SELECT id, company_id AS "companyId", name, address,
						CASE WHEN is_head_office THEN '000' ELSE COALESCE(NULLIF(to_jsonb(b)->>'series_code', ''), code) END AS code,
						to_jsonb(b)->>'tin_branch_suffix' AS "tinBranchSuffix", rdo_code AS "rdoCode"
					FROM branches b WHERE id=${selectedBranchId} AND company_id=${companyId}
						AND is_active=true AND status='active' LIMIT 1
				`)
				)
				if (!branch || branch.companyId !== companyId || branch.id !== selectedBranchId)
					return Response.json(
						{ message: "Branch not found in this company workspace." },
						{ status: 404 }
					)
				const code =
					typeof branch.code === "string" && branch.code.trim()
						? seriesBranchCode(branch.code)
						: null
				if (!code)
					return Response.json(
						{
							message:
								"The selected branch has no valid invoice series code. Review its branch settings.",
						},
						{ status: 409 }
					)
				if (code !== HEAD_OFFICE_SERIES_CODE) {
					if (!(await schemaCapability(db)).birFunctional)
						return Response.json(
							{ source: "branch", message: DATABASE_UPDATE_MESSAGE },
							{ status: 409 }
						)
					const storedCode = fiveDigitBranchCode(code)
					const matches = rowsOf(
						await db.execute(sql`
						SELECT id FROM branches AS alias WHERE company_id=${companyId}
							AND (code IN (${code}, ${storedCode}) OR to_jsonb(alias)->>'series_code' IN (${code}, ${storedCode}))
						LIMIT 2
					`)
					)
					if (matches.length !== 1 || matches[0]?.id !== selectedBranchId)
						return Response.json(
							{
								source: "branch",
								message:
									"The selected branch has ambiguous series codes. Review its branch settings.",
							},
							{ status: 409 }
						)
					// Match the same canonical document type as invoice allocation; do not
					// borrow a sales/company series for a missing commercial/service series.
					const exactType =
						documentType === "service_invoice" || documentType === "commercial_invoice"
							? documentType
							: "sales_invoice"
					const candidates = rowsOf(
						await db.execute(sql`
						SELECT id, company_id AS "companyId", branch_code AS "branchCode", document_type AS "documentType",
							prefix, start_no AS "startNo", next_no AS "nextNo", end_no AS "endNo", is_active AS "isActive",
							to_jsonb(s)->>'atp_no' AS "atpNo", to_jsonb(s)->>'ptu_no' AS "ptuNo",
							to_jsonb(s)->>'atp_issued_at' AS "atpIssuedAt", to_jsonb(s)->>'date_issued' AS "dateIssued"
						FROM branch_document_series s
						WHERE company_id=${companyId} AND branch_code IN (${code}, ${storedCode})
							AND document_type=${exactType} AND is_active=true ORDER BY id LIMIT 2
					`)
					)
					if (candidates.length > 1)
						return Response.json(
							{
								source: "branch",
								message: "Multiple active series match this branch. Review its numbering settings.",
							},
							{ status: 409 }
						)
					const [series] = candidates
					if (!series)
						return Response.json(
							{
								source: "branch",
								message:
									"This branch has no invoice series for this document type. Add one in Branch Settings before issuing an invoice.",
							},
							{ status: 404 }
						)
					const startNo = Number(series.startNo)
					const nextNo = Number(series.nextNo)
					const endNo = Number(series.endNo)
					if (
						![startNo, nextNo, endNo].every(value => Number.isSafeInteger(value) && value > 0) ||
						startNo > endNo ||
						nextNo < startNo
					)
						return Response.json(
							{
								source: "branch",
								message: "The branch invoice range needs review in Branch Settings.",
							},
							{ status: 409 }
						)
					if (nextNo > endNo)
						return Response.json(
							{
								source: "branch",
								message:
									"The branch invoice series is exhausted. Review its range in Branch Settings before issuing an invoice.",
							},
							{ status: 409 }
						)
					return Response.json({
						series: {
							...series,
							companyId,
							branchId: selectedBranchId,
							branchCode: code,
							branchName: branch.name,
							branchAddress: branch.address,
							tinBranchSuffix: branch.tinBranchSuffix,
							rdoCode: branch.rdoCode,
							documentType: exactType,
							prefix: String(series.prefix ?? "").trim(),
							startNo,
							nextNo,
							endNo,
							isPrimary: true,
							status: "active",
							source: "branch",
						},
					})
				}
			}
		}

		// Include exhausted series so we can return a clear 409 rather than a misleading 404.
		// Active series take priority; exhausted series are the fallback when nothing active exists.
		const [series] = await db
			.select()
			.from(documentSeries)
			.where(
				and(
					eq(documentSeries.companyId, companyId),
					inArray(documentSeries.documentType, seriesLookupOrder(documentType as SeriesDocType)),
					eq(documentSeries.isPrimary, true),
					sql`${documentSeries.status} IN ('active', 'exhausted')`
				)
			)
			.orderBy(
				desc(documentSeries.isActive),
				sql`CASE
					WHEN ${documentSeries.documentType} = ${documentType} THEN 0
					WHEN ${documentType} = 'commercial_invoice' AND ${documentSeries.documentType} = 'sales_invoice' THEN 1
					ELSE 2
				END`,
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

		return Response.json({
			series:
				selectedBranchId === null ? series : { ...series, branchId: selectedBranchId, prefix: "" },
		})
	} catch (error) {
		if (error instanceof HttpException)
			return Response.json({ message: error.message }, { status: error.getStatus() })
		console.error("[setup/document-series/resolve GET]", error)
		return Response.json({ message: "Failed to resolve document series." }, { status: 500 })
	}
}
