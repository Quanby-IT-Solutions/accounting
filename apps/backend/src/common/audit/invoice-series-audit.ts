import { recordWorkspaceAudit } from "./record-workspace-audit"

type SeriesFacts = {
	documentType: string
	prefix: string
	startNo: number
	nextNo: number
	endNo: number
	branchCode?: string | null
	isPrimary?: boolean
	isVat?: boolean
	isActive?: boolean
	status?: string
	documentTitle?: string | null
	atpNo?: string | null
	ptuNo?: string | null
	atpValidUntil?: string | null
	looseLeafPermitValidUntil?: string | null
}

function values(row: SeriesFacts | null) {
	if (!row) return null
	const {
		documentType,
		prefix,
		startNo,
		nextNo,
		endNo,
		branchCode,
		isPrimary,
		isVat,
		isActive,
		status,
		documentTitle,
		atpNo,
		ptuNo,
		atpValidUntil,
		looseLeafPermitValidUntil,
	} = row
	return {
		documentType,
		prefix,
		startNo,
		nextNo,
		endNo,
		branchCode,
		isPrimary,
		isVat,
		isActive,
		status,
		documentTitle,
		atpNo,
		ptuNo,
		atpValidUntil,
		looseLeafPermitValidUntil,
	}
}

export async function recordInvoiceSeriesAudit(
	tx: Parameters<typeof recordWorkspaceAudit>[0],
	input: {
		companyId: string
		branchId?: number | null
		terminalId?: number | null
		source?: "branch"
		userId: string
		id: number
		action: "create" | "update" | "delete"
		before: SeriesFacts | null
		after: SeriesFacts | null
	}
) {
	const verb = { create: "Created", update: "Updated", delete: "Deleted" }[input.action]
	await recordWorkspaceAudit(tx, {
		companyId: input.companyId,
		branchId: input.branchId,
		terminalId: input.terminalId,
		userId: input.userId,
		action: input.action,
		module: "invoice-series",
		entityName: input.source === "branch" ? "branch_document_series" : "document_series",
		entityId: String(input.id),
		activity: `${verb} invoice document series ${input.id}`,
		oldValues: values(input.before),
		newValues: values(input.after),
	})
}
