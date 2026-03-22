import { Injectable } from "@nestjs/common"
import { and, eq, gt, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	documentApprovals,
	gamActivityLogs,
	gamPageCollections,
	inventoryBatches,
	items,
	purchaseRequests,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SnapshotInput = V1Inputs["dashboard"]["roleSnapshot"]
type SnapshotOutput = V1Outputs["dashboard"]["roleSnapshot"]

type DashboardRole = SnapshotInput["role"]

function toArray(payload: unknown): Record<string, unknown>[] {
	return Array.isArray(payload)
		? payload.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null)
		: []
}

function normalizeStatus(value: unknown) {
	return String(value ?? "").trim()
}

@Injectable()
export class DashboardSnapshotService {
	private readonly db = createDBClient()

	private async getCollectionRows(moduleKey: string, collectionKey = "rows") {
		const [collection] = await this.db
			.select({ payload: gamPageCollections.payload })
			.from(gamPageCollections)
			.where(and(eq(gamPageCollections.moduleKey, moduleKey), eq(gamPageCollections.collectionKey, collectionKey)))
			.limit(1)
		return toArray(collection?.payload)
	}

	private async getExpiryCounts() {
		const rows = await this.db
			.select({
				expiryDate: inventoryBatches.expiryDate,
				availableQty: inventoryBatches.availableQty,
			})
			.from(inventoryBatches)

		const now = Date.now()
		let expired = 0
		let nearExpiry = 0
		for (const row of rows) {
			const qty = Number(row.availableQty ?? 0)
			if (qty <= 0 || !row.expiryDate) continue
			const days = Math.floor((row.expiryDate.getTime() - now) / (1000 * 60 * 60 * 24))
			if (days < 0) expired += 1
			else if (days <= 30) nearExpiry += 1
		}
		return { expired, nearExpiry }
	}

	async roleSnapshot(input: SnapshotInput): Promise<SnapshotOutput> {
		const generatedAt = new Date().toISOString()

		const [prCounts, approvalCounts, logCounts, itemCount] = await Promise.all([
			this.db
				.select({
					total: sql<number>`count(*)`,
					submitted: sql<number>`count(*) filter (where ${purchaseRequests.status} = 'Submitted')`,
					approved: sql<number>`count(*) filter (where ${purchaseRequests.status} = 'Approved')`,
				})
				.from(purchaseRequests),
			this.db
				.select({
					inReview: sql<number>`count(*) filter (where ${documentApprovals.status} = 'InReview')`,
					returned: sql<number>`count(*) filter (where ${documentApprovals.status} = 'Returned')`,
					approved: sql<number>`count(*) filter (where ${documentApprovals.status} = 'Approved')`,
				})
				.from(documentApprovals),
			this.db
				.select({ total: sql<number>`count(*)` })
				.from(gamActivityLogs),
			this.db
				.select({ total: sql<number>`count(*)` })
				.from(items),
		])

		const [supplyIssuedRows, enduserIssuedRows, returnRows, risRows, wmrRows] = await Promise.all([
			this.getCollectionRows("supply-issued-items", "rows"),
			this.getCollectionRows("enduser-issued-items", "rows"),
			this.getCollectionRows("return-delivery-tracking", "rows"),
			this.getCollectionRows("reports-ris", "rows"),
			this.getCollectionRows("reports-wmr", "rows"),
		])

		const expiryCounts = await this.getExpiryCounts()

		const pendingReturns = returnRows.filter(
			row => normalizeStatus(row.status) === "In Transit" || normalizeStatus(row.deliveryStatus) === "In Transit",
		).length

		const pendingInspection = supplyIssuedRows.filter(row => {
			const workflow = (row.workflow as Record<string, unknown> | undefined) ?? {}
			const stage = String(workflow.stage ?? "")
			return stage === "for_inspection" || stage === "inspection_disposal_required"
		}).length

		const approvedRis = risRows.filter(row => normalizeStatus(row.status) === "Approved").length
		const submittedRis = risRows.filter(row => normalizeStatus(row.status) === "Submitted").length
		const submittedWmr = wmrRows.filter(row => normalizeStatus(row.status) === "Submitted").length

		const role = input.role
		if (role === "enduser") {
			const myIssued = enduserIssuedRows.filter(row => normalizeStatus(row.status) === "Issued").length
			const myPendingActions = enduserIssuedRows.filter(row => {
				const action = normalizeStatus(row.endUserActionStatus)
				return action === "Return Requested" || action === "Disposal Requested" || action === "Loss Reported" || action === "Damage Reported"
			}).length

			return {
				role,
				generatedAt,
				kpis: [
					{ key: "pr_submitted", label: "Submitted PR", value: Number(prCounts[0]?.submitted ?? 0) },
					{ key: "issued_items", label: "My Issued Items", value: myIssued },
					{ key: "near_expiry", label: "Near Expiry", value: expiryCounts.nearExpiry, intent: "warn" },
					{ key: "expired", label: "Expired", value: expiryCounts.expired, intent: "danger" },
				],
				queues: [
					{ key: "pending_requests", title: "Open Item Requests", count: myPendingActions, href: "/enduser/my-items", description: "Return/disposal/lost/damaged actions waiting on Supply." },
					{ key: "ris_submitted", title: "Submitted RIS", count: submittedRis, href: "/reports/ris", description: "Requisitions awaiting Supply processing." },
				],
			}
		}

		if (role === "inspection") {
			const disposalQueue = supplyIssuedRows.filter(row => {
				const workflow = (row.workflow as Record<string, unknown> | undefined) ?? {}
				return String(workflow.stage ?? "") === "inspection_disposal_required"
			}).length

			return {
				role,
				generatedAt,
				kpis: [
					{ key: "pending_inspection", label: "Pending Inspection", value: pendingInspection, intent: "warn" },
					{ key: "for_disposal", label: "For Disposal", value: disposalQueue, intent: "danger" },
					{ key: "approvals_in_review", label: "Approvals In Review", value: Number(approvalCounts[0]?.inReview ?? 0) },
				],
				queues: [
					{ key: "rpcsp_queue", title: "RPCSP Queue", count: pendingInspection, href: "/reports/rpcsp", description: "Semi-expendable items waiting for count." },
					{ key: "rpcppe_queue", title: "RPCPPE Queue", count: pendingInspection, href: "/reports/rpcppe", description: "PPE items waiting for count." },
					{ key: "iir_queue", title: "IIR Disposal Queue", count: disposalQueue, href: "/reports/iirup", description: "Inspection decision = For Disposal." },
				],
			}
		}

		if (role === "accounting") {
			const depRows = await this.db
				.select({ trail: inventoryBatches.depreciationTrail })
				.from(inventoryBatches)
			const posted = depRows.reduce((sum, row) => sum + (Array.isArray(row.trail) && row.trail.length > 0 ? 1 : 0), 0)
			const pending = depRows.length - posted
			return {
				role,
				generatedAt,
				kpis: [
					{ key: "dep_posted", label: "Depreciation Posted", value: posted, intent: "good" },
					{ key: "dep_pending", label: "Depreciation Pending", value: pending, intent: pending > 0 ? "warn" : "good" },
					{ key: "approvals_returned", label: "Returned Approvals", value: Number(approvalCounts[0]?.returned ?? 0), intent: "warn" },
				],
				queues: [
					{ key: "depreciation_queue", title: "Depreciation Tracking", count: pending, href: "/supply/depreciation", description: "Batches that still need monthly depreciation posting." },
					{ key: "compile_reports", title: "Compile Reports", count: Number(approvalCounts[0]?.inReview ?? 0), href: "/reports/compile-reports", description: "Review report packages and accounting checkpoints." },
				],
			}
		}

		if (role === "superadmin") {
			return {
				role,
				generatedAt,
				kpis: [
					{ key: "users_items", label: "Catalog Items", value: Number(itemCount[0]?.total ?? 0) },
					{ key: "approval_in_review", label: "Approvals In Review", value: Number(approvalCounts[0]?.inReview ?? 0), intent: "warn" },
					{ key: "approval_returned", label: "Approvals Returned", value: Number(approvalCounts[0]?.returned ?? 0), intent: "danger" },
					{ key: "activity_logs", label: "Activity Logs", value: Number(logCounts[0]?.total ?? 0) },
				],
				queues: [
					{ key: "approval_sequence", title: "Approval Sequence", count: Number(approvalCounts[0]?.inReview ?? 0), href: "/superadmin/approval-sequence", description: "Manage role routing and monitor bottlenecks." },
					{ key: "audit_trails", title: "Audit Trails", count: Number(logCounts[0]?.total ?? 0), href: "/superadmin/audit-trails", description: "Review system-wide actions and module activity." },
				],
			}
		}

		// supply default
		const pendingSupplyActions = supplyIssuedRows.filter(row => {
			const workflow = (row.workflow as Record<string, unknown> | undefined) ?? {}
			const owner = String(workflow.ownerRole ?? "")
			return owner === "supply"
		}).length

		const lowStock = await this.db
			.select({ total: sql<number>`count(*)` })
			.from(inventoryBatches)
			.where(gt(inventoryBatches.availableQty, "0"))

		return {
			role,
			generatedAt,
			kpis: [
				{ key: "pending_ris", label: "Pending RIS", value: submittedRis, intent: submittedRis > 0 ? "warn" : "good" },
				{ key: "issued_approved", label: "Approved RIS", value: approvedRis },
				{ key: "returns_in_transit", label: "Returns In Transit", value: pendingReturns, intent: pendingReturns > 0 ? "warn" : "neutral" },
				{ key: "near_expiry", label: "Near Expiry Lots", value: expiryCounts.nearExpiry, intent: "warn" },
				{ key: "wmr_submitted", label: "Submitted WMR", value: submittedWmr },
			],
			queues: [
				{ key: "ris_queue", title: "RIS Approval Queue", count: submittedRis, href: "/reports/ris", description: "Submitted requisitions awaiting issue quantity and approval." },
				{ key: "issued_actions", title: "Issued Item Actions", count: pendingSupplyActions, href: "/supply/issued-items", description: "Return/loss/damage/disposal requests to process." },
				{ key: "delivery_queue", title: "Return Delivery Queue", count: pendingReturns, href: "/supply/delivery-tracking", description: "In-transit returns waiting for receipt confirmation." },
				{ key: "stock_batches", title: "Tracked Inventory Batches", count: Number(lowStock[0]?.total ?? 0), href: "/supply/batch-expiry-monitoring", description: "Monitor batches and expiry risk." },
			],
		}
	}
}
