import { z } from "zod"

import { ApprovalRoleSchema } from "../approval-sequence/approval-sequence.schema.js"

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

export const RoleSnapshotInputSchema = z.object({
	role: ApprovalRoleSchema,
})

export const DashboardSnapshotSchema = z.object({
	role: ApprovalRoleSchema,
	generatedAt: z.string(),
	kpis: z.array(DashboardKpiSchema),
	queues: z.array(DashboardQueueSchema),
	rankings: DashboardRankingsSchema.optional(),
	depreciationMonthly: z.array(DashboardDepreciationMonthlySchema).optional(),
	roleSections: z.array(DashboardRoleSectionSchema).optional(),
})
