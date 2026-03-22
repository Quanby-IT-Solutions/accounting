import type { Dispatch, SetStateAction } from "react"

import {
	applyInspectionDecisionToIssuedRows,
	linkReportToIssuedRows,
	type IssuedReportCode,
	type IssuedWorkflow,
	type IssuedWorkflowInspectionDecision,
} from "@/features/gam/workflows/issued-item-workflow"

export type IssuedWorkflowCollectionRow = {
	id: string
	category: string
	status: "Issued" | "Returned"
	endUserActionStatus?: "Return Requested" | "Disposal Requested" | "Loss Reported" | "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	workflow?: Partial<IssuedWorkflow> | null
}

export type WorkflowNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

type SetRows<T extends IssuedWorkflowCollectionRow> = Dispatch<SetStateAction<T[]>>
type SetNotifications = Dispatch<SetStateAction<WorkflowNotification[]>>

export function createWorkflowNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function linkIssuedReportToWorkflowCollections<T extends IssuedWorkflowCollectionRow>(params: {
	issuedItemId: string
	reportCode: IssuedReportCode
	reportNo?: string
	setSupplyIssuedRows: SetRows<T>
	setEnduserIssuedRows: SetRows<T>
	setNotifications: SetNotifications
	notificationAudience?: WorkflowNotification["audience"]
}) {
	const linkedAt = new Date().toISOString()
	params.setSupplyIssuedRows(prev =>
		linkReportToIssuedRows(prev, params.issuedItemId, {
			reportCode: params.reportCode,
			reportNo: params.reportNo,
			createdAt: linkedAt,
		}) as T[]
	)
	params.setEnduserIssuedRows(prev =>
		linkReportToIssuedRows(prev, params.issuedItemId, {
			reportCode: params.reportCode,
			reportNo: params.reportNo,
			createdAt: linkedAt,
		}) as T[]
	)
	params.setNotifications(prev => [
		{
			id: createWorkflowNotificationId(),
			title: `Workflow: ${params.reportCode} Created`,
			message: `${params.reportCode} ${params.reportNo ?? ""} linked to issued item ${params.issuedItemId}.`.trim(),
			createdAt: linkedAt,
			audience: params.notificationAudience ?? "all",
			readByRoles: [],
		},
		...prev,
	].slice(0, 300))
}

export function applyInspectionDecisionToWorkflowCollections<T extends IssuedWorkflowCollectionRow>(params: {
	issuedItemId: string
	decision: IssuedWorkflowInspectionDecision
	setSupplyIssuedRows: SetRows<T>
	setEnduserIssuedRows: SetRows<T>
	setNotifications: SetNotifications
	notificationAudience?: WorkflowNotification["audience"]
}) {
	const decisionAt = new Date().toISOString()
	params.setSupplyIssuedRows(prev =>
		applyInspectionDecisionToIssuedRows(prev, params.issuedItemId, params.decision, decisionAt) as T[]
	)
	params.setEnduserIssuedRows(prev =>
		applyInspectionDecisionToIssuedRows(prev, params.issuedItemId, params.decision, decisionAt) as T[]
	)
	params.setNotifications(prev => [
		{
			id: createWorkflowNotificationId(),
			title: "Workflow: Inspection Decision",
			message: `Inspection decision "${params.decision}" set for issued item ${params.issuedItemId}.`,
			createdAt: decisionAt,
			audience: params.notificationAudience ?? "all",
			readByRoles: [],
		},
		...prev,
	].slice(0, 300))
}
