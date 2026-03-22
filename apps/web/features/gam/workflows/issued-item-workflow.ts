export type IssuedWorkflowOwnerRole = "enduser" | "supply" | "inspection" | "closed"

export type IssuedWorkflowStage =
	| "issued"
	| "assigned"
	| "return_requested"
	| "disposal_requested"
	| "loss_reported"
	| "damage_reported"
	| "in_transit"
	| "returned_received"
	| "for_inspection"
	| "inspection_counted"
	| "inspection_disposal_required"
	| "closed_active"
	| "closed_disposed"
	| "closed_returned"

export type IssuedWorkflowInspectionDecision = "Still Active" | "For Disposal"

export type IssuedWorkflowAssignmentType = "assign-employee" | "assign-capital-asset"

export type IssuedWorkflowAssignment = {
	type: IssuedWorkflowAssignmentType
	assignedToName: string
	assignedToId?: string | null
	assignedByName: string
	assignedAt: string
	sourceDocNo?: string
	note?: string
}

export type IssuedReportCode =
	| "RPCI"
	| "WMR"
	| "RRSP"
	| "ITR"
	| "RLSDDSP"
	| "PTR"
	| "RLSDDP"
	| "RPCSP"
	| "RPCPPE"
	| "IIRUSP"
	| "IIRUP"

export type IssuedWorkflow = {
	stage: IssuedWorkflowStage
	ownerRole: IssuedWorkflowOwnerRole
	assignment?: IssuedWorkflowAssignment | null
	reportRefs: Partial<Record<IssuedReportCode, string>>
	inspectionDecision?: IssuedWorkflowInspectionDecision
	closedAt?: string
}

export type IssuedEndUserActionStatus =
	| "Return Requested"
	| "Disposal Requested"
	| "Loss Reported"
	| "Damage Reported"

export type IssuedRowLike = {
	category: string
	status: "Issued" | "Returned"
	endUserActionStatus?: IssuedEndUserActionStatus
	endUserActionAt?: string
	endUserActionNote?: string
	workflow?: Partial<IssuedWorkflow> | null
}

export type EndUserWorkflowAction =
	| "request-return"
	| "request-disposal"
	| "report-lost"
	| "report-damaged"

export type SupplyWorkflowAction =
	| "assign-employee"
	| "assign-capital-asset"
	| "open-rpci"
	| "open-wmr"
	| "open-rrsp"
	| "open-itr"
	| "open-rlsddsp"
	| "open-ptr"
	| "open-rlsddp"

export type InspectionWorkflowAction =
	| "open-rpcsp"
	| "open-rpcppe"
	| "open-iirusp"
	| "open-iirup"

function normalize(value: string) {
	return value.trim().toLowerCase()
}

export function isSuppliesCategory(category: string) {
	return normalize(category).includes("supply")
}

export function isSemiExpendableCategory(category: string) {
	return normalize(category).includes("semi")
}

export function isPpeCategory(category: string) {
	return normalize(category).includes("ppe")
}

export function resolveFlowType(
	category: string
): "supplies" | "semi-expendable" | "ppe" | "other" {
	if (isSuppliesCategory(category)) return "supplies"
	if (isSemiExpendableCategory(category)) return "semi-expendable"
	if (isPpeCategory(category)) return "ppe"
	return "other"
}

function deriveLegacyStage(row: IssuedRowLike): IssuedWorkflowStage {
	if (row.status === "Returned") return "closed_returned"
	if (row.endUserActionStatus === "Return Requested") return "return_requested"
	if (row.endUserActionStatus === "Disposal Requested") return "disposal_requested"
	if (row.endUserActionStatus === "Loss Reported") return "loss_reported"
	if (row.endUserActionStatus === "Damage Reported") return "damage_reported"
	return "issued"
}

function deriveDefaultOwnerRole(
	category: string,
	stage: IssuedWorkflowStage
): IssuedWorkflowOwnerRole {
	if (stage === "closed_active" || stage === "closed_disposed" || stage === "closed_returned")
		return "closed"
	if (stage === "for_inspection" || stage === "inspection_counted" || stage === "inspection_disposal_required")
		return "inspection"
	if (
		stage === "return_requested" ||
		stage === "disposal_requested" ||
		stage === "loss_reported" ||
		stage === "damage_reported" ||
		stage === "in_transit" ||
		stage === "returned_received"
	)
		return "supply"
	if (stage === "assigned") return "enduser"
	return isSuppliesCategory(category) ? "enduser" : "supply"
}

function workflowStageFromAction(action: EndUserWorkflowAction): IssuedWorkflowStage {
	if (action === "request-return") return "return_requested"
	if (action === "request-disposal") return "disposal_requested"
	if (action === "report-lost") return "loss_reported"
	return "damage_reported"
}

function legacyActionFromStage(
	stage: IssuedWorkflowStage,
	existing?: IssuedEndUserActionStatus
): IssuedEndUserActionStatus | undefined {
	if (stage === "return_requested" || stage === "in_transit" || stage === "returned_received" || stage === "closed_returned") {
		return "Return Requested"
	}
	if (stage === "disposal_requested") return "Disposal Requested"
	if (stage === "loss_reported") return "Loss Reported"
	if (stage === "damage_reported") return "Damage Reported"
	return existing
}

function legacyStatusFromStage(
	stage: IssuedWorkflowStage,
	existing: "Issued" | "Returned"
): "Issued" | "Returned" {
	if (
		stage === "returned_received" ||
		stage === "closed_disposed" ||
		stage === "closed_returned"
	)
		return "Returned"
	if (stage === "closed_active") return "Issued"
	return existing
}

function syncLegacyFields<T extends IssuedRowLike>(row: T): T & { workflow: IssuedWorkflow } {
	const workflow = normalizeWorkflow(row)
	const nextStatus = legacyStatusFromStage(workflow.stage, row.status)
	const nextAction = legacyActionFromStage(workflow.stage, row.endUserActionStatus)

	return {
		...row,
		status: nextStatus,
		endUserActionStatus: nextAction,
		workflow,
	}
}

export function normalizeWorkflow(row: IssuedRowLike): IssuedWorkflow {
	const stage =
		row.workflow?.stage && isWorkflowStage(row.workflow.stage)
			? row.workflow.stage
			: deriveLegacyStage(row)

	const ownerRole =
		row.workflow?.ownerRole && isWorkflowOwnerRole(row.workflow.ownerRole)
			? row.workflow.ownerRole
			: deriveDefaultOwnerRole(row.category, stage)

	return {
		stage,
		ownerRole,
		assignment: row.workflow?.assignment ?? null,
		reportRefs: row.workflow?.reportRefs ?? {},
		inspectionDecision:
			row.workflow?.inspectionDecision === "Still Active" ||
			row.workflow?.inspectionDecision === "For Disposal"
				? row.workflow.inspectionDecision
				: undefined,
		closedAt: row.workflow?.closedAt,
	}
}

function isWorkflowStage(value: unknown): value is IssuedWorkflowStage {
	return typeof value === "string" && [
		"issued",
		"assigned",
		"return_requested",
		"disposal_requested",
		"loss_reported",
		"damage_reported",
		"in_transit",
		"returned_received",
		"for_inspection",
		"inspection_counted",
		"inspection_disposal_required",
		"closed_active",
		"closed_disposed",
		"closed_returned",
	].includes(value)
}

function isWorkflowOwnerRole(value: unknown): value is IssuedWorkflowOwnerRole {
	return value === "enduser" || value === "supply" || value === "inspection" || value === "closed"
}

export function createInitialIssuedWorkflow(category: string): IssuedWorkflow {
	return {
		stage: "issued",
		ownerRole: isSuppliesCategory(category) ? "enduser" : "supply",
		assignment: null,
		reportRefs: {},
	}
}

export function ensureIssuedItemWorkflow<T extends IssuedRowLike>(
	row: T
): T & { workflow: IssuedWorkflow } {
	return syncLegacyFields({
		...row,
		workflow: normalizeWorkflow(row),
	})
}

export function ensureIssuedItemWorkflowRows<T extends IssuedRowLike>(
	rows: T[]
): Array<T & { workflow: IssuedWorkflow }> {
	return rows.map(ensureIssuedItemWorkflow)
}

export function applyIssuedItemAssignment<T extends IssuedRowLike>(
	row: T,
	input: {
		type: IssuedWorkflowAssignmentType
		assignedToName: string
		assignedToId?: string | null
		assignedByName: string
		assignedAt?: string
		sourceDocNo?: string
		note?: string
	}
): T & { workflow: IssuedWorkflow } {
	const base = ensureIssuedItemWorkflow(row)
	const assignment: IssuedWorkflowAssignment = {
		type: input.type,
		assignedToName: input.assignedToName,
		assignedToId: input.assignedToId ?? null,
		assignedByName: input.assignedByName,
		assignedAt: input.assignedAt ?? new Date().toISOString(),
		sourceDocNo: input.sourceDocNo,
		note: input.note,
	}
	return syncLegacyFields({
		...base,
		workflow: {
			...base.workflow,
			stage: "assigned",
			ownerRole: "enduser",
			assignment,
		},
	})
}

export function applyIssuedItemEndUserAction<T extends IssuedRowLike>(
	row: T,
	action: EndUserWorkflowAction,
	note: string,
	actionAt = new Date().toISOString()
): T & { workflow: IssuedWorkflow } {
	const base = ensureIssuedItemWorkflow(row)
	const stage = workflowStageFromAction(action)
	const actionStatus = legacyActionFromStage(stage)
	return syncLegacyFields({
		...base,
		endUserActionStatus: actionStatus,
		endUserActionAt: actionAt,
		endUserActionNote: note,
		workflow: {
			...base.workflow,
			stage,
			ownerRole: "supply",
			closedAt: undefined,
		},
	})
}

export function markIssuedItemReturnInTransit<T extends IssuedRowLike>(
	row: T
): T & { workflow: IssuedWorkflow } {
	const base = ensureIssuedItemWorkflow(row)
	return syncLegacyFields({
		...base,
		workflow: {
			...base.workflow,
			stage: "in_transit",
			ownerRole: "supply",
			closedAt: undefined,
		},
	})
}

export function markIssuedItemReturnReceived<T extends IssuedRowLike>(
	row: T,
	receiveNote: string,
	receiveAt = new Date().toISOString()
): T & { workflow: IssuedWorkflow } {
	const base = ensureIssuedItemWorkflow(row)
	return syncLegacyFields({
		...base,
		status: "Returned",
		endUserActionStatus: "Return Requested",
		endUserActionAt: receiveAt,
		endUserActionNote: receiveNote,
		workflow: {
			...base.workflow,
			stage: "returned_received",
			ownerRole: "supply",
			closedAt: undefined,
		},
	})
}

export function applyInspectionDecision<T extends IssuedRowLike>(
	row: T,
	decision: IssuedWorkflowInspectionDecision,
	decisionAt = new Date().toISOString()
): T & { workflow: IssuedWorkflow } {
	const base = ensureIssuedItemWorkflow(row)
	if (decision === "Still Active") {
		return syncLegacyFields({
			...base,
			workflow: {
				...base.workflow,
				stage: "closed_active",
				ownerRole: "closed",
				inspectionDecision: decision,
				closedAt: decisionAt,
			},
		})
	}
	return syncLegacyFields({
		...base,
		workflow: {
			...base.workflow,
			stage: "inspection_disposal_required",
			ownerRole: "inspection",
			inspectionDecision: decision,
			closedAt: undefined,
		},
	})
}

export function applyIssuedItemReportLink<T extends IssuedRowLike>(
	row: T,
	input: {
		reportCode: IssuedReportCode
		reportNo?: string
		createdAt?: string
	}
): T & { workflow: IssuedWorkflow } {
	const base = ensureIssuedItemWorkflow(row)
	const createdAt = input.createdAt ?? new Date().toISOString()
	const reportNo = input.reportNo?.trim() || `${input.reportCode}-${createdAt.slice(0, 10)}`
	const reportRefs = { ...base.workflow.reportRefs, [input.reportCode]: reportNo }

	let stage = base.workflow.stage
	let ownerRole: IssuedWorkflowOwnerRole = base.workflow.ownerRole
	let closedAt = base.workflow.closedAt

	if (isSuppliesCategory(base.category)) {
		if (input.reportCode === "WMR") {
			stage = "closed_disposed"
			ownerRole = "closed"
			closedAt = createdAt
		} else if (input.reportCode === "RPCI") {
			const isReturnFlow =
				base.workflow.stage === "returned_received" ||
				base.workflow.stage === "in_transit" ||
				base.endUserActionStatus === "Return Requested"
			stage = isReturnFlow ? "closed_returned" : "closed_active"
			ownerRole = "closed"
			closedAt = createdAt
		}
	} else if (isSemiExpendableCategory(base.category)) {
		if (input.reportCode === "RRSP" || input.reportCode === "ITR" || input.reportCode === "RLSDDSP") {
			stage = "for_inspection"
			ownerRole = "inspection"
			closedAt = undefined
		} else if (input.reportCode === "RPCSP") {
			stage = "inspection_counted"
			ownerRole = "inspection"
			closedAt = undefined
		} else if (input.reportCode === "IIRUSP") {
			stage = "closed_disposed"
			ownerRole = "closed"
			closedAt = createdAt
		}
	} else if (isPpeCategory(base.category)) {
		if (input.reportCode === "PTR" || input.reportCode === "RLSDDP") {
			stage = "for_inspection"
			ownerRole = "inspection"
			closedAt = undefined
		} else if (input.reportCode === "RPCPPE") {
			stage = "inspection_counted"
			ownerRole = "inspection"
			closedAt = undefined
		} else if (input.reportCode === "IIRUP") {
			stage = "closed_disposed"
			ownerRole = "closed"
			closedAt = createdAt
		}
	}

	return syncLegacyFields({
		...base,
		workflow: {
			...base.workflow,
			stage,
			ownerRole,
			closedAt,
			reportRefs,
		},
	})
}

export function getAllowedEndUserWorkflowActions(
	row: IssuedRowLike,
	expiryRisk: "No Expiry" | "Healthy" | "Near Expiry" | "Expired"
): EndUserWorkflowAction[] {
	const item = ensureIssuedItemWorkflow(row)
	if (item.status === "Returned") return []

	if (isSuppliesCategory(item.category)) {
		if (item.workflow.stage !== "issued" && item.workflow.stage !== "assigned") return []
		if (expiryRisk === "Expired") {
			return ["request-disposal", "report-lost", "report-damaged"]
		}
		return ["request-return", "report-lost", "report-damaged"]
	}

	if (item.workflow.stage !== "assigned") return []
	return ["request-return", "report-lost", "report-damaged"]
}

export function getAllowedSupplyWorkflowActions(row: IssuedRowLike): SupplyWorkflowAction[] {
	const item = ensureIssuedItemWorkflow(row)

	if (isSuppliesCategory(item.category)) {
		const actions: SupplyWorkflowAction[] = []
		if (item.workflow.stage === "disposal_requested" || item.workflow.stage === "damage_reported") {
			actions.push("open-wmr")
		}
		if (
			item.workflow.stage === "return_requested" ||
			item.workflow.stage === "in_transit" ||
			item.workflow.stage === "returned_received" ||
			item.workflow.stage === "loss_reported" ||
			item.workflow.stage === "damage_reported" ||
			item.workflow.stage === "issued"
		) {
			actions.push("open-rpci")
		}
		return actions
	}

	if (isSemiExpendableCategory(item.category)) {
		const actions: SupplyWorkflowAction[] = []
		if (item.workflow.stage === "issued") actions.push("assign-employee")
		if (
			item.workflow.stage === "assigned" ||
			item.workflow.stage === "return_requested" ||
			item.workflow.stage === "in_transit" ||
			item.workflow.stage === "returned_received"
		) {
			actions.push("open-rrsp")
		}
		if (item.workflow.stage === "assigned") actions.push("open-itr")
		if (
			item.workflow.stage === "assigned" ||
			item.workflow.stage === "loss_reported" ||
			item.workflow.stage === "damage_reported"
		) {
			actions.push("open-rlsddsp")
		}
		return actions
	}

	if (isPpeCategory(item.category)) {
		const actions: SupplyWorkflowAction[] = []
		if (item.workflow.stage === "issued") actions.push("assign-capital-asset")
		if (
			item.workflow.stage === "assigned" ||
			item.workflow.stage === "return_requested" ||
			item.workflow.stage === "in_transit" ||
			item.workflow.stage === "returned_received"
		) {
			actions.push("open-ptr")
		}
		if (
			item.workflow.stage === "assigned" ||
			item.workflow.stage === "loss_reported" ||
			item.workflow.stage === "damage_reported"
		) {
			actions.push("open-rlsddp")
		}
		return actions
	}

	return []
}

export function getAllowedInspectionWorkflowActions(
	row: IssuedRowLike
): InspectionWorkflowAction[] {
	const item = ensureIssuedItemWorkflow(row)
	if (isSemiExpendableCategory(item.category)) {
		if (item.workflow.stage === "for_inspection") return ["open-rpcsp"]
		if (item.workflow.stage === "inspection_disposal_required") return ["open-iirusp"]
		return []
	}
	if (isPpeCategory(item.category)) {
		if (item.workflow.stage === "for_inspection") return ["open-rpcppe"]
		if (item.workflow.stage === "inspection_disposal_required") return ["open-iirup"]
		return []
	}
	return []
}

export function isWorkflowReportLinked(row: IssuedRowLike, reportCode: IssuedReportCode): boolean {
	const item = ensureIssuedItemWorkflow(row)
	return Boolean(item.workflow.reportRefs[reportCode])
}

export function linkReportToIssuedRows<T extends IssuedRowLike & { id: string }>(
	rows: T[],
	issuedItemId: string,
	input: {
		reportCode: IssuedReportCode
		reportNo?: string
		createdAt?: string
	}
): Array<T & { workflow: IssuedWorkflow }> {
	return rows.map(row =>
		row.id === issuedItemId
			? applyIssuedItemReportLink(row, input)
			: ensureIssuedItemWorkflow(row)
	)
}

export function applyInspectionDecisionToIssuedRows<T extends IssuedRowLike & { id: string }>(
	rows: T[],
	issuedItemId: string,
	decision: IssuedWorkflowInspectionDecision,
	decisionAt = new Date().toISOString()
): Array<T & { workflow: IssuedWorkflow }> {
	return rows.map(row =>
		row.id === issuedItemId
			? applyInspectionDecision(row, decision, decisionAt)
			: ensureIssuedItemWorkflow(row)
	)
}
