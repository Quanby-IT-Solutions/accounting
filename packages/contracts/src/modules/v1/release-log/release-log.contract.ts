import { oc } from "@orpc/contract"
import { z } from "zod"

const classification = z.enum(["minor", "material"])
const releaseId = z
	.string()
	.regex(/^[1-9]\d{0,18}$/)
	.refine(id => id.length < 19 || id <= "9223372036854775807")
const timestamp = z.iso.datetime({ offset: true })

export const materialChangeImpactLabels = {
	architecture: "System architecture",
	functionality: "Core functionality",
	data_model: "Data model",
	interface: "Interfaces",
	hosting: "Hosting or cloud environment",
	encryption: "Encryption",
	authentication: "Authentication",
	data_location: "Data location",
	security: "Security",
	integrity: "Integrity",
	interoperability: "Interoperability",
	reliability: "Reliability",
	bir_access: "BIR access",
} as const

export type MaterialChangeImpact = keyof typeof materialChangeImpactLabels
const impacts = Object.keys(materialChangeImpactLabels) as MaterialChangeImpact[]
const materialReview = z.object({
	impacts: z
		.array(z.enum(impacts))
		.min(1)
		.max(impacts.length)
		.refine(values => new Set(values).size === values.length, "Select each impact only once."),
	approvalReference: z.string().trim().min(1).max(500),
	approvedAt: timestamp,
	verificationReference: z.string().trim().min(1).max(500),
})

const releaseEntry = z.object({
	id: releaseId,
	version: z.string(),
	buildCommit: z.string().nullable(),
	classification,
	approver: z.string(),
	deployedAt: timestamp,
	notes: z.string().nullable(),
	createdBy: z.string().nullable(),
	createdAt: timestamp,
	materialReview: materialReview.nullable(),
})
const newRelease = z.object({
	version: z.string().trim().min(1).max(80),
	buildCommit: z.string().trim().min(1).max(128),
	approver: z.string().trim().min(1).max(160),
	deployedAt: timestamp,
	notes: z.string().trim().min(1).max(2000),
})

export const releaseLogContract = {
	list: oc
		.route({ method: "GET", path: "/release-log", tags: ["Release log"] })
		.input(z.object({ beforeId: releaseId.optional() }))
		.output(z.object({ entries: z.array(releaseEntry), nextCursor: releaseId.nullable() })),
	create: oc
		.route({ method: "POST", path: "/release-log", tags: ["Release log"] })
		.input(
			z.discriminatedUnion("classification", [
				newRelease.extend({ classification: z.literal("minor") }),
				newRelease.extend({ classification: z.literal("material"), materialReview }),
			])
		)
		.output(z.object({ id: releaseId })),
}
