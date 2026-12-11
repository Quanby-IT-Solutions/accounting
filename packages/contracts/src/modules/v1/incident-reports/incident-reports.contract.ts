import { oc } from "@orpc/contract"
import { z } from "zod"

const timestamp = z.iso.datetime({ offset: true })
const companyId = z.string().min(1).max(256)
const incidentId = z
	.string()
	.regex(/^[1-9]\d{0,18}$/)
	.refine(id => id.length < 19 || id <= "9223372036854775807")
const category = z.enum(["security", "integrity", "availability", "transmission", "other"])
const severity = z.enum(["low", "moderate", "high", "critical"])
const evidenceReference = z
	.string()
	.trim()
	.regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/)
const incidentEntry = z.object({
	id: incidentId,
	category: category.nullable(),
	nature: z.string(),
	affectedSystems: z.string(),
	discoveredAt: timestamp.nullable(),
	startedAt: timestamp,
	containedAt: timestamp.nullable(),
	resolvedAt: timestamp.nullable(),
	reportingDeadline: timestamp.nullable(),
	correctiveAction: z.string().nullable(),
	prevention: z.string().nullable(),
	createdAt: timestamp,
	createdBy: z.string().nullable(),
	resolvedBy: z.string().nullable(),
	resolutionRecordedAt: timestamp.nullable(),
	assessmentSeverity: severity.nullable(),
	investigationFindings: z.string().nullable(),
	investigationReference: z.string().nullable(),
	containmentAction: z.string().nullable(),
})
const result = z.object({ id: incidentId })

export const incidentReportsContract = {
	signals: oc
		.route({ method: "GET", path: "/incident-reports/signals", tags: ["Incident reports"] })
		.input(z.object({ companyId }))
		.output(
			z.array(
				z.object({
					reference: z.string(),
					source: z.enum([
						"document-archive",
						"buyer-delivery",
						"legacy-eis-rejection",
						"legacy-eis-retry",
						"legacy-eis-review",
						"legacy-eis-integrity",
						"legacy-eis-configuration",
						"reported-critical-incident",
					]),
					sourceAt: timestamp,
				})
			)
		),
	list: oc
		.route({ method: "GET", path: "/incident-reports", tags: ["Incident reports"] })
		.input(z.object({ companyId, beforeId: incidentId.optional() }))
		.output(z.object({ entries: z.array(incidentEntry), nextCursor: incidentId.nullable() })),
	create: oc
		.route({ method: "POST", path: "/incident-reports", tags: ["Incident reports"] })
		.input(
			z.object({
				companyId,
				requestId: z.uuid(),
				category,
				nature: z.string().trim().min(1).max(2000),
				affectedSystems: z.string().trim().min(1).max(1000),
				discoveredAt: timestamp,
			})
		)
		.output(result),
	progress: oc
		.route({ method: "POST", path: "/incident-reports/{id}/progress", tags: ["Incident reports"] })
		.input(
			z.object({
				id: incidentId,
				companyId,
				entry: z.discriminatedUnion("stage", [
					z.object({
						stage: z.literal("assessment"),
						severity,
						investigationFindings: z.string().trim().min(1).max(3000),
						investigationReference: evidenceReference.optional(),
					}),
					z.object({
						stage: z.literal("containment"),
						containedAt: timestamp,
						containmentAction: z.string().trim().min(1).max(3000),
					}),
				]),
			})
		)
		.output(result),
	resolve: oc
		.route({ method: "POST", path: "/incident-reports/{id}/resolve", tags: ["Incident reports"] })
		.input(
			z.object({
				id: incidentId,
				companyId,
				containedAt: timestamp,
				resolvedAt: timestamp,
				correctiveAction: z.string().trim().min(1).max(3000),
				prevention: z.string().trim().min(1).max(3000),
			})
		)
		.output(result),
}
