import { z } from "zod"

import { ApprovalRoleSchema } from "../approval-sequence/approval-sequence.schema.js"
import { defaultAppRole } from "../../../app-roles.js"

export const DashboardKpiSchema = z.object({
	key: z.string(),
	label: z.string(),
	value: z.union([z.number(), z.string()]),
	intent: z.enum(["neutral", "good", "warn", "danger"]).optional(),
	href: z.string().optional(),
})

export const DashboardQueueSchema = z.object({
	key: z.string(),
	title: z.string(),
	count: z.number(),
	href: z.string(),
	description: z.string().optional(),
})

export const DashboardRankItemSchema = z.object({
	key: z.string(),
	label: z.string(),
	value: z.number(),
	subtitle: z.string().optional(),
	href: z.string().optional(),
})

export const DashboardRankingsSchema = z.object({
	mostPurchasedItems: z.array(DashboardRankItemSchema).default([]),
	mostAvailableItems: z.array(DashboardRankItemSchema).default([]),
})

export const DashboardDepreciationMonthlySchema = z.object({
	month: z.string(),
	itemCount: z.number(),
	value: z.number(),
})

export const DashboardRoleSectionSchema = z.object({
	role: ApprovalRoleSchema,
	title: z.string(),
	kpis: z.array(DashboardKpiSchema).default([]),
	queues: z.array(DashboardQueueSchema).default([]),
})

export const DashboardActivityItemSchema = z.object({
	id: z.string(),
	type: z.enum(["issued", "return-requested", "return-received", "disposal-requested", "lost-reported", "damage-reported"]),
	title: z.string(),
	description: z.string(),
	timestamp: z.string(),
	status: z.string(),
	href: z.string().optional(),
})

export const DashboardActionRequiredSchema = z.object({
	id: z.string(),
	type: z.enum(["return-request", "disposal-request", "report-lost", "report-damage"]),
	itemId: z.string(),
	stockNo: z.string(),
	description: z.string(),
	reason: z.string(),
	urgency: z.enum(["low", "medium", "high", "critical"]),
	expiryDate: z.string().optional(),
	href: z.string(),
})

export const PurchaseRequestSummarySchema = z.object({
	total: z.number(),
	draft: z.number(),
	submitted: z.number(),
	approved: z.number(),
	issued: z.number(),
	cancelled: z.number(),
	recent: z.array(z.object({
		id: z.string(),
		department: z.string(),
		requestedBy: z.string(),
		itemDescription: z.string(),
		quantity: z.number(),
		status: z.string(),
		createdAt: z.string(),
	})).default([]),
})

export const RISSummarySchema = z.object({
	total: z.number(),
	submitted: z.number(),
	approved: z.number(),
	issued: z.number(),
	returned: z.number(),
	recent: z.array(z.object({
		id: z.string(),
		risNo: z.string(),
		stockNo: z.string(),
		description: z.string(),
		quantity: z.number(),
		status: z.string(),
		createdAt: z.string(),
	})).default([]),
})

export const IssuedItemsSummarySchema = z.object({
	total: z.number(),
	active: z.number(),
	returned: z.number(),
	nearExpiry: z.number(),
	expired: z.number(),
	recent: z.array(z.object({
		id: z.string(),
		risNo: z.string(),
		stockNo: z.string(),
		description: z.string(),
		issuedQty: z.number(),
		status: z.string(),
		issuedAt: z.string(),
	})).default([]),
})

export const DeliveryTrackingSummarySchema = z.object({
	total: z.number(),
	inTransit: z.number(),
	received: z.number(),
	cancelled: z.number(),
	recent: z.array(z.object({
		id: z.string(),
		returnNo: z.string(),
		stockNo: z.string(),
		description: z.string(),
		status: z.string(),
		requestedAt: z.string(),
	})).default([]),
})

export const EnduserMenuDataSchema = z.object({
	purchaseRequests: PurchaseRequestSummarySchema,
	ris: RISSummarySchema,
	issuedItems: IssuedItemsSummarySchema,
	deliveries: DeliveryTrackingSummarySchema,
})

export const RoleSnapshotInputSchema = z.object({
	role: ApprovalRoleSchema.default(defaultAppRole()),
})

export const DashboardSnapshotSchema = z.object({
	role: ApprovalRoleSchema,
	generatedAt: z.string(),
	kpis: z.array(DashboardKpiSchema),
	queues: z.array(DashboardQueueSchema),
	rankings: DashboardRankingsSchema.optional(),
	depreciationMonthly: z.array(DashboardDepreciationMonthlySchema).optional(),
	roleSections: z.array(DashboardRoleSectionSchema).optional(),
	myRecentActivity: z.array(DashboardActivityItemSchema).optional().default([]),
	myActionRequired: z.array(DashboardActionRequiredSchema).optional().default([]),
	enduserMenuData: EnduserMenuDataSchema.optional(),
})
