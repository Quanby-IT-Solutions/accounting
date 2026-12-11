import { oc } from "@orpc/contract"
import { z } from "zod"

const companyId = z.string().min(1).max(256)
const period = z.object({ companyId, from: z.iso.date(), to: z.iso.date() })
const referenceCode = z
	.string()
	.trim()
	.regex(
		/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
		"Enter an internal reference code of up to 64 characters."
	)
const metric = z.object({
	key: z.string(),
	label: z.string(),
	value: z.number().nonnegative().nullable(),
	unit: z.enum(["count", "seconds", "milliseconds", "mebibytes", "percent"]),
	evidence: z.string(),
})
const receiptReference = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9][A-Za-z0-9 ._:/-]*$/)
const filingChannel = z
	.string()
	.trim()
	.min(1)
	.max(80)
	.regex(/^[\p{L}\p{N}][\p{L}\p{N} ._:/&()-]*$/u)
const sha256 = z.string().regex(/^[a-f0-9]{64}$/)
const filingId = z.object({ companyId, id: z.uuid() })
const receipt = z.object({
	channel: filingChannel,
	receiptReference,
	evidenceReference: referenceCode,
	submittedAt: z.iso.datetime(),
	recordedAt: z.iso.datetime(),
})
const delivery = z.object({
	publishedAt: z.iso.datetime(),
	firstAcknowledgedAt: z.iso.datetime().nullable(),
})
const filing = period.omit({ companyId: true }).extend({
	id: z.uuid(),
	generatedAt: z.iso.datetime(),
	sha256,
	receipt: receipt.nullable(),
	delivery: delivery.optional(),
})

export const operationsReportContract = {
	report: oc
		.route({ method: "GET", path: "/operations-report", tags: ["Operations report"] })
		.input(period)
		.output(
			period.extend({
				generatedAt: z.iso.datetime(),
				lastProbeAt: z.iso.datetime().nullable(),
				metrics: z.array(metric),
			})
		),
	capture: oc
		.route({ method: "POST", path: "/operations-report/probe", tags: ["Operations report"] })
		.input(z.object({ companyId, requestId: z.uuid() }))
		.output(z.object({ observedAt: z.iso.datetime() })),
	recordExercise: oc
		.route({ method: "POST", path: "/operations-report/exercises", tags: ["Operations report"] })
		.input(
			z.object({
				companyId,
				requestId: z.uuid(),
				exerciseType: z.enum(["continuity", "backup", "failover", "recovery", "incident-response"]),
				performedOn: z.iso.date(),
				result: z.enum(["pass", "partial", "fail"]),
				planVersion: referenceCode,
				evidenceReference: referenceCode,
			})
		)
		.output(z.object({ id: z.number().int().positive() })),
	prepareFiling: oc
		.route({ method: "POST", path: "/operations-report/filings", tags: ["Operations report"] })
		.input(
			period.extend({
				requestId: z.uuid(),
				financialSustainabilityReference: referenceCode.optional(),
			})
		)
		.output(filing),
	filings: oc
		.route({ method: "GET", path: "/operations-report/filings", tags: ["Operations report"] })
		.input(period)
		.output(z.object({ filings: z.array(filing) })),
	filingPackage: oc
		.route({
			method: "GET",
			path: "/operations-report/filings/{id}/package",
			tags: ["Operations report"],
		})
		.input(filingId)
		.output(z.object({ filename: z.string(), payload: z.string(), sha256 })),
	recordFilingReceipt: oc
		.route({
			method: "POST",
			path: "/operations-report/filings/{id}/receipt",
			tags: ["Operations report"],
		})
		.input(filingId.extend(receipt.omit({ recordedAt: true }).shape))
		.output(filing),
	publishFiling: oc
		.route({
			method: "POST",
			path: "/operations-report/filings/{id}/publish",
			tags: ["Operations report"],
		})
		.input(filingId.extend({ sha256 }))
		.output(filing.extend({ delivery })),
}
