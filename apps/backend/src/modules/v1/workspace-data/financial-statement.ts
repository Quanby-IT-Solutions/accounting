import { and, asc, desc, eq, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	financialStatementAnnotations,
	financialStatementLines,
	financialStatementRuns,
} from "@repo/db/schema"

import { workspaceCompanySql } from "@/common/security/workspace-sql"

import type { DataSession } from "./types"

type RunRow = typeof financialStatementRuns.$inferSelect
type LineRow = typeof financialStatementLines.$inferSelect
type AnnotationRow = typeof financialStatementAnnotations.$inferSelect

function toDateString(value: Date) {
	return value.toISOString().slice(0, 10)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function toMoney(value: string | number | null | undefined) {
	const amount = Number(value ?? 0)
	const safe = Number.isFinite(amount) ? amount : 0
	return safe.toFixed(2)
}

function runNo(row: Pick<RunRow, "id" | "runNo">) {
	return row.runNo ?? `FS-${String(row.id).padStart(6, "0")}`
}

function mapRun(row: RunRow) {
	return {
		id: row.id,
		runNo: runNo(row),
		companyId: row.companyId,
		statementType: row.statementType,
		periodId: row.periodId,
		fiscalYear: row.fiscalYear,
		periodLabel: row.periodLabel,
		periodStart: toDateString(row.periodStart),
		periodEnd: toDateString(row.periodEnd),
		isComparative: row.isComparative,
		comparativePeriodId: row.comparativePeriodId,
		comparativeFiscalYear: row.comparativeFiscalYear,
		comparativePeriodLabel: row.comparativePeriodLabel,
		status: row.status,
		trialBalanceRunId: row.trialBalanceRunId,
		trialBalanceVariance: toMoney(row.trialBalanceVariance),
		isTrialBalanceBalanced: row.isTrialBalanceBalanced,
		netAmount: toMoney(row.netAmount),
		comparativeNetAmount: toMoney(row.comparativeNetAmount),
		sourceEntryCount: row.sourceEntryCount,
		sourceLineCount: row.sourceLineCount,
		outputPath: row.outputPath,
		exportFormat: row.exportFormat,
		notes: row.notes,
		reopenReason: row.reopenReason,
		amendReason: row.amendReason,
		generatedById: row.generatedById,
		generatedAt: row.generatedAt.toISOString(),
		reviewedById: row.reviewedById,
		reviewedAt: toTimestamp(row.reviewedAt),
		approvedById: row.approvedById,
		approvedAt: toTimestamp(row.approvedAt),
		exportedById: row.exportedById,
		exportedAt: toTimestamp(row.exportedAt),
		archivedById: row.archivedById,
		archivedAt: toTimestamp(row.archivedAt),
	}
}

function mapLine(row: LineRow, periodId: number | null) {
	return {
		id: row.id,
		lineNo: row.lineNo,
		section: row.section,
		label: row.label,
		accountId: row.accountId,
		accountCode: row.accountCode,
		classification: row.classification,
		normalBalance: row.normalBalance,
		amount: toMoney(row.amount),
		comparativeAmount: toMoney(row.comparativeAmount),
		variance: toMoney(row.variance),
		isSubtotal: row.isSubtotal,
		isTotal: row.isTotal,
		ledgerDrillDown: { accountId: row.accountId, periodId },
	}
}

function mapAnnotation(row: AnnotationRow) {
	return {
		id: row.id,
		financialStatementRunId: row.financialStatementRunId,
		userId: row.userId,
		authorName: row.authorName,
		comment: row.comment,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	}
}

export async function GET(
	session: DataSession,
	_request: Request,
	{ params }: { params: Promise<{ id: string }> }
): Promise<Response> {
	if (!session) {
		return Response.json({ message: "Authentication required." }, { status: 401 })
	}

	const { id: rawId } = await params
	const id = Number(rawId)

	if (!Number.isInteger(id) || id <= 0) {
		return Response.json({ message: "Invalid financial statement run id." }, { status: 400 })
	}

	try {
		const db = createDBClient()
		const [run] = await db
			.select()
			.from(financialStatementRuns)
			.where(
				and(
					eq(financialStatementRuns.id, id),
					sql`${financialStatementRuns.companyId} = ${workspaceCompanySql(session.user.id)}`
				)
			)
			.limit(1)

		if (!run) {
			return Response.json(
				{ message: `Financial statement run #${id} not found.` },
				{ status: 404 }
			)
		}

		const [lines, annotations] = await Promise.all([
			db
				.select()
				.from(financialStatementLines)
				.where(eq(financialStatementLines.financialStatementRunId, id))
				.orderBy(asc(financialStatementLines.lineNo)),
			db
				.select()
				.from(financialStatementAnnotations)
				.where(eq(financialStatementAnnotations.financialStatementRunId, id))
				.orderBy(
					desc(financialStatementAnnotations.createdAt),
					desc(financialStatementAnnotations.id)
				),
		])

		return Response.json({
			...mapRun(run),
			lines: lines.map(line => mapLine(line, run.periodId)),
			annotations: annotations.map(mapAnnotation),
		})
	} catch (error) {
		console.error("[financial-statements/run]", error)
		return Response.json({ message: "Failed to load the statement." }, { status: 500 })
	}
}
