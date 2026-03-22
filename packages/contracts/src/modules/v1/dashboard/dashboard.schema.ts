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

export const RoleSnapshotInputSchema = z.object({
	role: ApprovalRoleSchema,
})

export const DashboardSnapshotSchema = z.object({
	role: ApprovalRoleSchema,
	generatedAt: z.string(),
	kpis: z.array(DashboardKpiSchema),
	queues: z.array(DashboardQueueSchema),
})
