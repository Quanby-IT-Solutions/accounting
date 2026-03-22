import { Injectable } from "@nestjs/common"
import { and, desc, eq, gte, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	documentApprovals,
	gamActivityLogs,
	gamPageCollections,
	inventoryBatches,
	items,
	purchaseRequestItems,
	purchaseRequests,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SnapshotInput = V1Inputs["dashboard"]["roleSnapshot"]
type SnapshotOutput = V1Outputs["dashboard"]["roleSnapshot"]
type DashboardRole = SnapshotInput["role"]
type DashboardKpi = SnapshotOutput["kpis"][number]
type DashboardQueue = SnapshotOutput["queues"][number]
type DashboardRanking = NonNullable<SnapshotOutput["rankings"]>
type DashboardRoleSection = NonNullable<SnapshotOutput["roleSections"]>[number]
type DashboardDepMonthly = NonNullable<SnapshotOutput["depreciationMonthly"]>[number]

type ViewerContext = {
	id?: string | null
	email?: string | null
	role?: string | null
}

type IssuedItemRow = {
	id: string
	status: string
	requestedById: string | null
	requestedByEmail: string | null
	endUserActionStatus: string
	workflowStage: string
	batchAllocations: Array<{ expiryDate?: string }>
}

const TOP_N = 10
const PURCHASE_LOOKBACK_DAYS = 90
const NEAR_EXPIRY_DAYS = 30

function toArray(payload: unknown): Record<string, unknown>[] {
	return Array.isArray(payload)
		? payload.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null)
		: []
}

function normalizeStatus(value: unknown) {
	return String(value ?? "").trim()
}

function toNumber(value: unknown) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toDate(value: string | Date | null | undefined): Date | null {
	if (!value) return null
	const date = value instanceof Date ? value : new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

function monthLabel(value: Date) {
	return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`
}

function normalizeIssuedRows(rows: Record<string, unknown>[]): IssuedItemRow[] {
	return rows.map(row => {
		const workflow = (row.workflow as Record<string, unknown> | undefined) ?? {}
		const batchAllocationsRaw = Array.isArray(row.batchAllocations)
			? row.batchAllocations
			: []
		const batchAllocations = batchAllocationsRaw
			.filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
			.map(entry => ({
				expiryDate:
					typeof entry.expiryDate === "string" ? entry.expiryDate : undefined,
			}))

		return {
			id: String(row.id ?? ""),
			status: normalizeStatus(row.status),
			requestedById:
				typeof row.requestedById === "string" && row.requestedById.trim().length > 0
					? row.requestedById
					: null,
			requestedByEmail:
				typeof row.requestedByEmail === "string" && row.requestedByEmail.trim().length > 0
					? row.requestedByEmail.toLowerCase()
					: null,
			endUserActionStatus: normalizeStatus(row.endUserActionStatus),
			workflowStage: normalizeStatus(workflow.stage),
			batchAllocations,
		}
	})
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

	private async getNearExpirySummary() {
		const rows = await this.db
			.select({
				itemId: inventoryBatches.itemId,
				expiryDate: inventoryBatches.expiryDate,
				availableQty: inventoryBatches.availableQty,
			})
			.from(inventoryBatches)

		const now = Date.now()
		const nearExpiryItems = new Set<number>()
		const expiredItems = new Set<number>()

		for (const row of rows) {
			const availableQty = toNumber(row.availableQty)
			if (availableQty <= 0 || !row.expiryDate || !row.itemId) continue
			const days = Math.floor((row.expiryDate.getTime() - now) / (1000 * 60 * 60 * 24))
			if (days < 0) {
				expiredItems.add(row.itemId)
			} else if (days <= NEAR_EXPIRY_DAYS) {
				nearExpiryItems.add(row.itemId)
			}
		}

		return {
			nearExpiryItems: nearExpiryItems.size,
			expiredItems: expiredItems.size,
		}
	}

	private async getMostAvailableItems() {
		const rows = await this.db
			.select({
				itemId: items.id,
				stockNo: items.stockNo,
				description: items.description,
				availableQty: sql<number>`sum(${inventoryBatches.availableQty}::numeric)`,
			})
			.from(inventoryBatches)
			.innerJoin(items, eq(items.id, inventoryBatches.itemId))
			.groupBy(items.id, items.stockNo, items.description)
			.orderBy(desc(sql`sum(${inventoryBatches.availableQty}::numeric)`))

		const ranked = rows
			.filter(row => toNumber(row.availableQty) > 0)
			.map(row => ({
				key: `available-item-${row.itemId}`,
				label: row.description,
				value: toNumber(row.availableQty),
				subtitle: row.stockNo,
				href: "/supply/inventory-item",
			}))

		return {
			totalAvailableItems: ranked.length,
			top: ranked.slice(0, TOP_N),
		}
	}

	private async getMostPurchasedItems() {
		const start = new Date()
		start.setDate(start.getDate() - PURCHASE_LOOKBACK_DAYS)

		const rows = await this.db
			.select({
				itemId: purchaseRequestItems.itemId,
				manualStockNo: purchaseRequestItems.stockNo,
				manualDescription: purchaseRequestItems.itemDescription,
				quantity: purchaseRequestItems.quantity,
				catalogStockNo: items.stockNo,
				catalogDescription: items.description,
			})
			.from(purchaseRequestItems)
			.innerJoin(
				purchaseRequests,
				and(
					eq(purchaseRequests.id, purchaseRequestItems.purchaseRequestId),
					gte(purchaseRequests.createdAt, start),
				),
			)
			.leftJoin(items, eq(items.id, purchaseRequestItems.itemId))

		const aggregates = new Map<string, { label: string; subtitle?: string; qty: number }>()
		for (const row of rows) {
			const key = row.itemId
				? `catalog-${row.itemId}`
				: row.manualStockNo
					? `manual-stock-${row.manualStockNo}`
					: `manual-desc-${row.manualDescription ?? "unknown"}`
			const label = row.catalogDescription ?? row.manualDescription ?? "Unspecified item"
			const subtitle = row.catalogStockNo ?? row.manualStockNo ?? undefined
			const qty = toNumber(row.quantity)
			const prev = aggregates.get(key)
			aggregates.set(key, {
				label,
				subtitle,
				qty: (prev?.qty ?? 0) + qty,
			})
		}

		return [...aggregates.entries()]
			.map(([key, value]) => ({
				key,
				label: value.label,
				value: value.qty,
				subtitle: value.subtitle,
				href: "/reports/pr",
			}))
			.sort((a, b) => b.value - a.value)
			.slice(0, TOP_N)
	}

	private async getMonthlyDepreciationSeries() {
		const rows = await this.db
			.select({ itemId: inventoryBatches.itemId, trail: inventoryBatches.depreciationTrail })
			.from(inventoryBatches)

		const monthMap = new Map<string, { value: number; itemIds: Set<number> }>()
		for (const row of rows) {
			if (!Array.isArray(row.trail) || row.trail.length === 0 || !row.itemId) continue
			for (const entry of row.trail) {
				if (!entry || typeof entry !== "object") continue
				const typed = entry as { period?: string; runDate?: string; monthlyDepreciation?: number }
				const period = typeof typed.period === "string" && typed.period.trim().length > 0
					? typed.period
					: null
				const runDate = toDate(typed.runDate ?? null)
				const month = period ?? (runDate ? monthLabel(runDate) : null)
				if (!month) continue
				const monthly = toNumber(typed.monthlyDepreciation)
				const existing = monthMap.get(month) ?? { value: 0, itemIds: new Set<number>() }
				existing.value += monthly
				existing.itemIds.add(row.itemId)
				monthMap.set(month, existing)
			}
		}

		return [...monthMap.entries()]
			.map(([month, value]) => ({
				month,
				itemCount: value.itemIds.size,
				value: Number(value.value.toFixed(2)),
			}))
			.sort((a, b) => a.month.localeCompare(b.month))
	}

	private buildEnduserSnapshot(params: {
		generatedAt: string
		issuedRows: IssuedItemRow[]
		availableForRequestCount: number
		supplyNearExpiryItems: number
		submittedRisCount: number
		viewer: ViewerContext
		rankings: DashboardRanking
	}): SnapshotOutput {
		const { generatedAt, issuedRows, availableForRequestCount, supplyNearExpiryItems, submittedRisCount, viewer, rankings } = params
		const viewerId = viewer.id ?? null
		const viewerEmail = (viewer.email ?? "").toLowerCase()
		const myRows = issuedRows.filter(row => {
			if (viewerId && row.requestedById === viewerId) return true
			if (viewerEmail && row.requestedByEmail === viewerEmail) return true
			return false
		})
		const ownIssued = myRows.filter(row => row.status === "Issued").length
		const ownNearExpiry = myRows.filter(row => {
			if (row.status !== "Issued") return false
			return row.batchAllocations.some(allocation => {
				const expiry = toDate(allocation.expiryDate)
				if (!expiry) return false
				const days = Math.floor((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
				return days >= 0 && days <= NEAR_EXPIRY_DAYS
			})
		}).length
		const myPendingActions = myRows.filter(row => {
			return (
				row.endUserActionStatus === "Return Requested" ||
				row.endUserActionStatus === "Disposal Requested" ||
				row.endUserActionStatus === "Loss Reported" ||
				row.endUserActionStatus === "Damage Reported"
			)
		}).length

		return {
			role: "enduser",
			generatedAt,
			kpis: [
				{ key: "own_issued_items", label: "My Issued Items", value: ownIssued },
				{ key: "own_near_expiry", label: "My Near Expiry", value: ownNearExpiry, intent: ownNearExpiry > 0 ? "warn" : "good" },
				{ key: "available_for_request", label: "Available for Request", value: availableForRequestCount, intent: availableForRequestCount > 0 ? "good" : "warn" },
			],
			queues: [
				{ key: "my_requests", title: "My Open Item Requests", count: myPendingActions, href: "/enduser/my-items", description: "Return/disposal/lost/damaged requests waiting on Supply." },
				{ key: "ris_submitted", title: "Submitted RIS", count: submittedRisCount, href: "/reports/ris", description: "Requisition requests awaiting processing." },
				{ key: "near_expiry_supply", title: "Near Expiry Inventory", count: supplyNearExpiryItems, href: "/supply/batch-expiry-monitoring", description: "Inventory items currently near expiry." },
			],
			rankings,
		}
	}

	private buildSupplySnapshot(params: {
		generatedAt: string
		supplyIssuedRows: IssuedItemRow[]
		nearExpiryItems: number
		submittedRisCount: number
		pendingReturns: number
		rankings: DashboardRanking
	}): SnapshotOutput {
		const { generatedAt, supplyIssuedRows, nearExpiryItems, submittedRisCount, pendingReturns, rankings } = params
		const issuedCount = supplyIssuedRows.filter(row => row.status === "Issued").length
		return {
			role: "supply",
			generatedAt,
			kpis: [
				{ key: "near_expiry_items", label: "Near Expiry Items", value: nearExpiryItems, intent: nearExpiryItems > 0 ? "warn" : "good" },
				{ key: "issued_items", label: "Issued Items", value: issuedCount },
				{ key: "most_purchase_items", label: "Top Purchased (90d)", value: rankings.mostPurchasedItems.length },
				{ key: "most_available_items", label: "Top Available", value: rankings.mostAvailableItems.length },
			],
			queues: [
				{ key: "ris_queue", title: "RIS Approval Queue", count: submittedRisCount, href: "/reports/ris", description: "Submitted requisitions awaiting issue quantity and approval." },
				{ key: "delivery_queue", title: "Return Delivery Queue", count: pendingReturns, href: "/supply/delivery-tracking", description: "In-transit returns waiting for receipt confirmation." },
				{ key: "issued_tracker", title: "Issued Items Tracker", count: issuedCount, href: "/supply/issued-items", description: "Track issued item lifecycle actions." },
			],
			rankings,
		}
	}

	private buildAccountingSnapshot(params: {
		generatedAt: string
		depreciationMonthly: DashboardDepMonthly[]
	}): SnapshotOutput {
		const { generatedAt, depreciationMonthly } = params
		const latest = depreciationMonthly[depreciationMonthly.length - 1]
		const monthValue = latest?.value ?? 0
		const monthItemCount = latest?.itemCount ?? 0
		return {
			role: "accounting",
			generatedAt,
			kpis: [
				{ key: "month_dep_items", label: "Items Depreciated (Month)", value: monthItemCount, intent: monthItemCount > 0 ? "good" : "neutral" },
				{ key: "month_dep_value", label: "Depreciation Value (Month)", value: monthValue, intent: monthValue > 0 ? "good" : "neutral" },
				{ key: "tracked_months", label: "Tracked Months", value: depreciationMonthly.length },
			],
			queues: [
				{ key: "depreciation_queue", title: "Depreciation Tracking", count: depreciationMonthly.length, href: "/supply/depreciation", description: "Monthly depreciation ledger entries by period." },
				{ key: "compile_reports", title: "Compile Reports", count: depreciationMonthly.length, href: "/reports/compile-reports", description: "Accounting review and period packaging." },
			],
			depreciationMonthly,
		}
	}

	async roleSnapshot(input: SnapshotInput, viewer: ViewerContext = {}): Promise<SnapshotOutput> {
		const generatedAt = new Date().toISOString()
		const role: DashboardRole =
			input.role === "superadmin" ||
			input.role === "accounting" ||
			input.role === "supply" ||
			input.role === "inspection" ||
			input.role === "enduser"
				? input.role
				: "enduser"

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
				})
				.from(documentApprovals),
			this.db
				.select({ total: sql<number>`count(*)` })
				.from(gamActivityLogs),
			this.db
				.select({ total: sql<number>`count(*)` })
				.from(items),
		])

		const [supplyIssuedRowsRaw, returnRowsRaw, risRowsRaw, nearExpirySummary, availableItems, mostPurchasedItems, depreciationMonthly] = await Promise.all([
			this.getCollectionRows("supply-issued-items", "rows"),
			this.getCollectionRows("return-delivery-tracking", "rows"),
			this.getCollectionRows("reports-ris", "rows"),
			this.getNearExpirySummary(),
			this.getMostAvailableItems(),
			this.getMostPurchasedItems(),
			this.getMonthlyDepreciationSeries(),
		])

		const supplyIssuedRows = normalizeIssuedRows(supplyIssuedRowsRaw)
		const pendingReturns = returnRowsRaw.filter(
			row => normalizeStatus(row.status) === "In Transit" || normalizeStatus(row.deliveryStatus) === "In Transit",
		).length
		const submittedRisCount = risRowsRaw.filter(row => normalizeStatus(row.status) === "Submitted").length

		const rankings: DashboardRanking = {
			mostPurchasedItems: mostPurchasedItems,
			mostAvailableItems: availableItems.top,
		}

		const supplySnapshot = this.buildSupplySnapshot({
			generatedAt,
			supplyIssuedRows,
			nearExpiryItems: nearExpirySummary.nearExpiryItems,
			submittedRisCount,
			pendingReturns,
			rankings,
		})

		const enduserSnapshot = this.buildEnduserSnapshot({
			generatedAt,
			issuedRows: supplyIssuedRows,
			availableForRequestCount: availableItems.totalAvailableItems,
			supplyNearExpiryItems: nearExpirySummary.nearExpiryItems,
			submittedRisCount,
			viewer,
			rankings,
		})

		const accountingSnapshot = this.buildAccountingSnapshot({
			generatedAt,
			depreciationMonthly,
		})

		const inspectionSnapshot: DashboardRoleSection = {
			role: "inspection",
			title: "Inspection",
			kpis: [
				{ key: "inspection_in_review", label: "Approvals In Review", value: Number(approvalCounts[0]?.inReview ?? 0), intent: "warn" },
				{ key: "inspection_returns", label: "Returned Approvals", value: Number(approvalCounts[0]?.returned ?? 0), intent: "danger" },
			],
			queues: [
				{ key: "rpcsp_queue", title: "RPCSP Queue", count: 0, href: "/reports/rpcsp", description: "Semi-expendable physical count queue." },
				{ key: "rpcppe_queue", title: "RPCPPE Queue", count: 0, href: "/reports/rpcppe", description: "PPE physical count queue." },
			],
		}

		if (role === "supply") return supplySnapshot
		if (role === "enduser") return enduserSnapshot
		if (role === "accounting") return accountingSnapshot

		if (role === "superadmin") {
			const roleSections: DashboardRoleSection[] = [
				{ role: "supply", title: "Supply", kpis: supplySnapshot.kpis, queues: supplySnapshot.queues },
				{ role: "enduser", title: "End User", kpis: enduserSnapshot.kpis, queues: enduserSnapshot.queues },
				{ role: "accounting", title: "Accounting", kpis: accountingSnapshot.kpis, queues: accountingSnapshot.queues },
				inspectionSnapshot,
			]
			return {
				role,
				generatedAt,
				kpis: [
					{ key: "catalog_items", label: "Catalog Items", value: Number(itemCount[0]?.total ?? 0) },
					{ key: "submitted_pr", label: "Submitted PR", value: Number(prCounts[0]?.submitted ?? 0), intent: "warn" },
					{ key: "approved_pr", label: "Approved PR", value: Number(prCounts[0]?.approved ?? 0), intent: "good" },
					{ key: "activity_logs", label: "Activity Logs", value: Number(logCounts[0]?.total ?? 0) },
				],
				queues: [
					{ key: "approval_sequence", title: "Approval Sequence", count: Number(approvalCounts[0]?.inReview ?? 0), href: "/superadmin/approval-sequence", description: "Role-based approval routing status." },
					{ key: "audit_trails", title: "Audit Trails", count: Number(logCounts[0]?.total ?? 0), href: "/superadmin/audit-trails", description: "System-wide activities and events." },
				],
				rankings,
				depreciationMonthly,
				roleSections,
			}
		}

		// inspection fallback
		return {
			role: "inspection",
			generatedAt,
			kpis: inspectionSnapshot.kpis,
			queues: inspectionSnapshot.queues,
			rankings,
		}
	}
}
