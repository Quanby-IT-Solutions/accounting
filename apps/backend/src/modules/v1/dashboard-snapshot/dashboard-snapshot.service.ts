import { Injectable } from "@nestjs/common"
import { and, desc, eq, gte, sql } from "drizzle-orm"

import { defaultAppRole, toAppRole, toLegacyAccessRole } from "@repo/contracts"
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
type DashboardRole = NonNullable<SnapshotInput["role"]>
type DashboardRanking = NonNullable<SnapshotOutput["rankings"]>
type DashboardRoleSection = NonNullable<SnapshotOutput["roleSections"]>[number]
type DashboardDepMonthly = NonNullable<SnapshotOutput["depreciationMonthly"]>[number]
type DashboardActivityItem = NonNullable<SnapshotOutput["myRecentActivity"]>[number]
type DashboardActionRequired = NonNullable<SnapshotOutput["myActionRequired"]>[number]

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
	requestedByName: string
	endUserActionStatus: string
	workflowStage: string
	batchAllocations: Array<{ expiryDate?: string }>
	stockNo: string
	description: string
	issuedAt?: string
}

const TOP_N = 10
const PURCHASE_LOOKBACK_DAYS = 90
const NEAR_EXPIRY_DAYS = 30

function toArray(payload: unknown): Record<string, unknown>[] {
	return Array.isArray(payload)
		? payload.filter(
				(row): row is Record<string, unknown> => typeof row === "object" && row !== null
			)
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
		const batchAllocationsRaw = Array.isArray(row.batchAllocations) ? row.batchAllocations : []
		const batchAllocations = batchAllocationsRaw
			.filter(
				(entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null
			)
			.map(entry => ({
				expiryDate: typeof entry.expiryDate === "string" ? entry.expiryDate : undefined,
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
			requestedByName:
				typeof row.requestedByName === "string" && row.requestedByName.trim().length > 0
					? row.requestedByName
					: "",
			endUserActionStatus: normalizeStatus(row.endUserActionStatus),
			workflowStage: normalizeStatus(workflow.stage),
			batchAllocations,
			stockNo: typeof row.stockNo === "string" ? row.stockNo : "",
			description: typeof row.description === "string" ? row.description : "",
			issuedAt: typeof row.issuedAt === "string" ? row.issuedAt : undefined,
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
			.where(
				and(
					eq(gamPageCollections.moduleKey, moduleKey),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)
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
					gte(purchaseRequests.createdAt, start)
				)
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
				const period =
					typeof typed.period === "string" && typed.period.trim().length > 0 ? typed.period : null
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
		const {
			generatedAt,
			issuedRows,
			availableForRequestCount,
			supplyNearExpiryItems,
			submittedRisCount,
			viewer,
			rankings,
		} = params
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

		// Build recent activity from my rows
		const myRecentActivity: DashboardActivityItem[] = myRows
			.sort((a, b) => {
				const dateA = toDate(a.issuedAt ?? "")?.getTime() ?? 0
				const dateB = toDate(b.issuedAt ?? "")?.getTime() ?? 0
				return dateB - dateA
			})
			.slice(0, 10)
			.map(row => {
				let activityType: DashboardActivityItem["type"] = "issued"
				if (row.endUserActionStatus === "Return Requested") activityType = "return-requested"
				else if (row.endUserActionStatus === "Disposal Requested")
					activityType = "disposal-requested"
				else if (row.endUserActionStatus === "Loss Reported") activityType = "lost-reported"
				else if (row.endUserActionStatus === "Damage Reported") activityType = "damage-reported"
				else if (row.status === "Returned") activityType = "return-received"

				return {
					id: row.id,
					type: activityType,
					title: row.description,
					description: `${row.stockNo} - ${activityType === "issued" ? "Issued to you" : `Status: ${row.endUserActionStatus || row.status}`}`,
					timestamp: row.issuedAt ?? generatedAt,
					status: row.status,
					href: "/enduser/my-items",
				}
			})

		// Build action required list
		const myActionRequired: DashboardActionRequired[] = myRows
			.filter(row => {
				if (row.status !== "Issued") return false
				const hasNearExpiry = row.batchAllocations.some(allocation => {
					const expiry = toDate(allocation.expiryDate)
					if (!expiry) return false
					const days = Math.floor((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
					return days >= 0 && days <= NEAR_EXPIRY_DAYS
				})
				const hasExpired = row.batchAllocations.some(allocation => {
					const expiry = toDate(allocation.expiryDate)
					if (!expiry) return false
					return expiry.getTime() < Date.now()
				})
				// Needs action if no action status yet and has expiry concern
				return !row.endUserActionStatus && (hasNearExpiry || hasExpired)
			})
			.map(row => {
				const hasExpired = row.batchAllocations.some(allocation => {
					const expiry = toDate(allocation.expiryDate)
					if (!expiry) return false
					return expiry.getTime() < Date.now()
				})
				const expiryDate = row.batchAllocations.find(a => a.expiryDate)?.expiryDate
				return {
					id: row.id,
					type: (hasExpired
						? "disposal-request"
						: "return-request") as DashboardActionRequired["type"],
					itemId: row.id,
					stockNo: row.stockNo,
					description: row.description,
					reason: hasExpired
						? "Item has expired and needs disposal"
						: "Item is nearing expiry, consider return",
					urgency: (hasExpired ? "critical" : "high") as DashboardActionRequired["urgency"],
					expiryDate,
					href: "/enduser/my-items",
				}
			})
			.slice(0, 5)

		return {
			role: "department_user",
			generatedAt,
			kpis: [
				{ key: "own_issued_items", label: "My Issued Items", value: ownIssued },
				{
					key: "own_near_expiry",
					label: "My Near Expiry",
					value: ownNearExpiry,
					intent: ownNearExpiry > 0 ? "warn" : "good",
				},
				{
					key: "available_for_request",
					label: "Available for Request",
					value: availableForRequestCount,
					intent: availableForRequestCount > 0 ? "good" : "warn",
				},
				{
					key: "my_pending_actions",
					label: "Pending Actions",
					value: myPendingActions,
					intent: myPendingActions > 0 ? "warn" : "good",
				},
			],
			queues: [
				{
					key: "my_requests",
					title: "My Open Item Requests",
					count: myPendingActions,
					href: "/enduser/my-items",
					description: "Return/disposal/lost/damaged requests waiting on Supply.",
				},
				{
					key: "ris_submitted",
					title: "Submitted RIS",
					count: submittedRisCount,
					href: "/reports/ris",
					description: "Requisition requests awaiting processing.",
				},
				{
					key: "near_expiry_supply",
					title: "Near Expiry Inventory",
					count: supplyNearExpiryItems,
					href: "/supply/batch-expiry-monitoring",
					description: "Inventory items currently near expiry.",
				},
			],
			rankings,
			myRecentActivity,
			myActionRequired,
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
		const {
			generatedAt,
			supplyIssuedRows,
			nearExpiryItems,
			submittedRisCount,
			pendingReturns,
			rankings,
		} = params
		const issuedCount = supplyIssuedRows.filter(row => row.status === "Issued").length
		return {
			role: "supply_property_officer",
			generatedAt,
			kpis: [
				{
					key: "near_expiry_items",
					label: "Near Expiry Items",
					value: nearExpiryItems,
					intent: nearExpiryItems > 0 ? "warn" : "good",
				},
				{ key: "issued_items", label: "Issued Items", value: issuedCount },
				{
					key: "most_purchase_items",
					label: "Top Purchased (90d)",
					value: rankings.mostPurchasedItems.length,
				},
				{
					key: "most_available_items",
					label: "Top Available",
					value: rankings.mostAvailableItems.length,
				},
			],
			queues: [
				{
					key: "ris_queue",
					title: "RIS Approval Queue",
					count: submittedRisCount,
					href: "/reports/ris",
					description: "Submitted requisitions awaiting issue quantity and approval.",
				},
				{
					key: "delivery_queue",
					title: "Return Delivery Queue",
					count: pendingReturns,
					href: "/supply/delivery-tracking",
					description: "In-transit returns waiting for receipt confirmation.",
				},
				{
					key: "issued_tracker",
					title: "Issued Items Tracker",
					count: issuedCount,
					href: "/supply/issued-items",
					description: "Track issued item lifecycle actions.",
				},
			],
			rankings,
			myRecentActivity: [],
			myActionRequired: [],
		}
	}

	private buildAccountingSnapshot(params: {
		role: DashboardRole
		generatedAt: string
		depreciationMonthly: DashboardDepMonthly[]
	}): SnapshotOutput {
		const { role, generatedAt, depreciationMonthly } = params
		const latest = depreciationMonthly[depreciationMonthly.length - 1]
		const monthValue = latest?.value ?? 0
		const monthItemCount = latest?.itemCount ?? 0
		return {
			role,
			generatedAt,
			kpis: [
				{
					key: "month_dep_items",
					label: "Items Depreciated (Month)",
					value: monthItemCount,
					intent: monthItemCount > 0 ? "good" : "neutral",
				},
				{
					key: "month_dep_value",
					label: "Depreciation Value (Month)",
					value: monthValue,
					intent: monthValue > 0 ? "good" : "neutral",
				},
				{ key: "tracked_months", label: "Tracked Months", value: depreciationMonthly.length },
			],
			queues: [
				{
					key: "depreciation_queue",
					title: "Depreciation Tracking",
					count: depreciationMonthly.length,
					href: "/supply/depreciation",
					description: "Monthly depreciation ledger entries by period.",
				},
				{
					key: "compile_reports",
					title: "Compile Reports",
					count: depreciationMonthly.length,
					href: "/reports/compile-reports",
					description: "Accounting review and period packaging.",
				},
			],
			depreciationMonthly,
			myRecentActivity: [],
			myActionRequired: [],
		}
	}

	private buildEnduserMenuData(params: {
		prRows: Record<string, unknown>[]
		risRows: Record<string, unknown>[]
		issuedRows: IssuedItemRow[]
		deliveryRows: Record<string, unknown>[]
		viewer: ViewerContext
	}) {
		const { prRows, risRows, issuedRows, deliveryRows, viewer } = params
		const viewerId = viewer.id ?? null
		const viewerEmail = (viewer.email ?? "").toLowerCase()

		// Purchase Request Summary
		const prStatusCounts = {
			total: prRows.length,
			draft: prRows.filter(r => normalizeStatus(r.status) === "Draft").length,
			submitted: prRows.filter(r => normalizeStatus(r.status) === "Submitted").length,
			approved: prRows.filter(r => normalizeStatus(r.status) === "Approved").length,
			issued: prRows.filter(r => normalizeStatus(r.status) === "Issued").length,
			cancelled: prRows.filter(r => normalizeStatus(r.status) === "Cancelled").length,
		}
		const prRecent = prRows.slice(0, 5).map(r => ({
			id: String(r.id ?? ""),
			department: String(r.department ?? ""),
			requestedBy: String(r.requestedBy ?? ""),
			itemDescription: String(r.itemDescription ?? ""),
			quantity: toNumber(r.quantity),
			status: normalizeStatus(r.status),
			createdAt: String(r.createdAt ?? ""),
		}))

		// RIS Summary
		const risStatusCounts = {
			total: risRows.length,
			submitted: risRows.filter(r => normalizeStatus(r.status) === "Submitted").length,
			approved: risRows.filter(r => normalizeStatus(r.status) === "Approved").length,
			issued: risRows.filter(r => normalizeStatus(r.status) === "Issued").length,
			returned: risRows.filter(r => normalizeStatus(r.status) === "Returned").length,
		}
		const risRecent = risRows.slice(0, 5).map(r => ({
			id: String(r.id ?? ""),
			risNo: String(r.risNo ?? ""),
			stockNo: String(r.stockNo ?? ""),
			description: String(r.description ?? ""),
			quantity: toNumber(r.quantity),
			status: normalizeStatus(r.status),
			createdAt: String(r.createdAt ?? ""),
		}))

		// Issued Items Summary (filtered for current user)
		const myIssuedRows = issuedRows.filter(row => {
			if (viewerId && row.requestedById === viewerId) return true
			if (viewerEmail && row.requestedByEmail === viewerEmail) return true
			return false
		})
		const issuedStatusCounts = {
			total: myIssuedRows.length,
			active: myIssuedRows.filter(r => r.status === "Issued" && !r.endUserActionStatus).length,
			returned: myIssuedRows.filter(r => r.status === "Returned").length,
			nearExpiry: myIssuedRows.filter(r => {
				if (r.status !== "Issued") return false
				return r.batchAllocations.some(a => {
					const expiry = toDate(a.expiryDate)
					if (!expiry) return false
					const days = Math.floor((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
					return days >= 0 && days <= NEAR_EXPIRY_DAYS
				})
			}).length,
			expired: myIssuedRows.filter(r => {
				if (r.status !== "Issued") return false
				return r.batchAllocations.some(a => {
					const expiry = toDate(a.expiryDate)
					if (!expiry) return false
					return expiry.getTime() < Date.now()
				})
			}).length,
		}
		const issuedRecent = myIssuedRows.slice(0, 5).map(r => ({
			id: r.id,
			risNo: r.stockNo,
			stockNo: r.stockNo,
			description: r.description,
			issuedQty: 0,
			status: r.status,
			issuedAt: r.issuedAt ?? "",
		}))

		// Delivery Tracking Summary
		const deliveryStatusCounts = {
			total: deliveryRows.length,
			inTransit: deliveryRows.filter(r => normalizeStatus(r.status) === "In Transit").length,
			received: deliveryRows.filter(r => normalizeStatus(r.status) === "Received by Supply").length,
			cancelled: deliveryRows.filter(r => normalizeStatus(r.status) === "Cancelled").length,
		}
		const deliveryRecent = deliveryRows.slice(0, 5).map(r => ({
			id: String(r.id ?? ""),
			returnNo: String(r.returnNo ?? ""),
			stockNo: String(r.stockNo ?? ""),
			description: String(r.description ?? ""),
			status: normalizeStatus(r.status),
			requestedAt: String(r.requestedAt ?? ""),
		}))

		return {
			purchaseRequests: {
				total: prStatusCounts.total,
				draft: prStatusCounts.draft,
				submitted: prStatusCounts.submitted,
				approved: prStatusCounts.approved,
				issued: prStatusCounts.issued,
				cancelled: prStatusCounts.cancelled,
				recent: prRecent,
			},
			ris: {
				total: risStatusCounts.total,
				submitted: risStatusCounts.submitted,
				approved: risStatusCounts.approved,
				issued: risStatusCounts.issued,
				returned: risStatusCounts.returned,
				recent: risRecent,
			},
			issuedItems: {
				total: issuedStatusCounts.total,
				active: issuedStatusCounts.active,
				returned: issuedStatusCounts.returned,
				nearExpiry: issuedStatusCounts.nearExpiry,
				expired: issuedStatusCounts.expired,
				recent: issuedRecent,
			},
			deliveries: {
				total: deliveryStatusCounts.total,
				inTransit: deliveryStatusCounts.inTransit,
				received: deliveryStatusCounts.received,
				cancelled: deliveryStatusCounts.cancelled,
				recent: deliveryRecent,
			},
		}
	}

	async roleSnapshot(input: SnapshotInput, viewer: ViewerContext = {}): Promise<SnapshotOutput> {
		const generatedAt = new Date().toISOString()
		const role = toAppRole(input.role) ?? defaultAppRole()
		const legacyRoleBucket = toLegacyAccessRole(role) ?? "enduser"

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
			this.db.select({ total: sql<number>`count(*)` }).from(gamActivityLogs),
			this.db.select({ total: sql<number>`count(*)` }).from(items),
		])

		const [
			prRowsRaw,
			supplyIssuedRowsRaw,
			returnRowsRaw,
			risRowsRaw,
			nearExpirySummary,
			availableItems,
			mostPurchasedItems,
			depreciationMonthly,
		] = await Promise.all([
			this.getCollectionRows("enduser-request-item", "rows"),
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
			row =>
				normalizeStatus(row.status) === "In Transit" ||
				normalizeStatus(row.deliveryStatus) === "In Transit"
		).length
		const submittedRisCount = risRowsRaw.filter(
			row => normalizeStatus(row.status) === "Submitted"
		).length

		const rankings: DashboardRanking = {
			mostPurchasedItems,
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

		const enduserMenuData = this.buildEnduserMenuData({
			prRows: prRowsRaw,
			risRows: risRowsRaw,
			issuedRows: supplyIssuedRows,
			deliveryRows: returnRowsRaw,
			viewer,
		})

		const accountingSnapshot = this.buildAccountingSnapshot({
			role: (role === "budget_officer" ||
			role === "treasury_collections_officer" ||
			role === "internal_auditor"
				? role
				: "accounting_officer") as DashboardRole,
			generatedAt,
			depreciationMonthly,
		})

		const inspectionSnapshot: DashboardRoleSection = {
			role: "inspection_officer",
			title: "Inspection",
			kpis: [
				{
					key: "inspection_in_review",
					label: "Approvals In Review",
					value: Number(approvalCounts[0]?.inReview ?? 0),
					intent: "warn",
				},
				{
					key: "inspection_returns",
					label: "Returned Approvals",
					value: Number(approvalCounts[0]?.returned ?? 0),
					intent: "danger",
				},
			],
			queues: [
				{
					key: "rpcsp_queue",
					title: "RPCSP Queue",
					count: 0,
					href: "/reports/rpcsp",
					description: "Semi-expendable physical count queue.",
				},
				{
					key: "rpcppe_queue",
					title: "RPCPPE Queue",
					count: 0,
					href: "/reports/rpcppe",
					description: "PPE physical count queue.",
				},
			],
		}

		if (legacyRoleBucket === "supply") {
			return {
				...supplySnapshot,
				role:
					role === "procurement_bac_officer" || role === "supply_property_officer"
						? role
						: "supply_property_officer",
			}
		}
		if (legacyRoleBucket === "enduser") {
			return {
				...enduserSnapshot,
				role: "department_user",
				enduserMenuData,
			}
		}
		if (legacyRoleBucket === "accounting") return accountingSnapshot

		if (role === "system_admin") {
			const roleSections: DashboardRoleSection[] = [
				{
					role: "supply_property_officer",
					title: "Supply and Property",
					kpis: supplySnapshot.kpis,
					queues: supplySnapshot.queues,
				},
				{
					role: "department_user",
					title: "Department User",
					kpis: enduserSnapshot.kpis,
					queues: enduserSnapshot.queues,
				},
				{
					role: "accounting_officer",
					title: "Accounting",
					kpis: accountingSnapshot.kpis,
					queues: accountingSnapshot.queues,
				},
				inspectionSnapshot,
			]
			return {
				role,
				generatedAt,
				kpis: [
					{ key: "catalog_items", label: "Catalog Items", value: Number(itemCount[0]?.total ?? 0) },
					{
						key: "submitted_pr",
						label: "Submitted PR",
						value: Number(prCounts[0]?.submitted ?? 0),
						intent: "warn",
					},
					{
						key: "approved_pr",
						label: "Approved PR",
						value: Number(prCounts[0]?.approved ?? 0),
						intent: "good",
					},
					{ key: "activity_logs", label: "Activity Logs", value: Number(logCounts[0]?.total ?? 0) },
				],
				queues: [
					{
						key: "approval_sequence",
						title: "Approval Sequence",
						count: Number(approvalCounts[0]?.inReview ?? 0),
						href: "/superadmin/approval-sequence",
						description: "Role-based approval routing status.",
					},
					{
						key: "audit_trails",
						title: "Audit Trails",
						count: Number(logCounts[0]?.total ?? 0),
						href: "/superadmin/audit-trails",
						description: "System-wide activities and events.",
					},
				],
				rankings,
				depreciationMonthly,
				roleSections,
				myRecentActivity: [],
				myActionRequired: [],
			}
		}

		// inspection fallback
		return {
			role: "inspection_officer",
			generatedAt,
			kpis: inspectionSnapshot.kpis,
			queues: inspectionSnapshot.queues,
			rankings,
			myRecentActivity: [],
			myActionRequired: [],
		}
	}
}
