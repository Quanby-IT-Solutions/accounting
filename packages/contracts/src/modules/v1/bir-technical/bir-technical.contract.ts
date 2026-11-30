import { oc } from "@orpc/contract"
import { z } from "zod"

const TAG = "BIR Technical"
const companyId = z.string().trim().min(1).max(80)
const file = z.object({
	filename: z.string(),
	mediaType: z.string(),
	contentBase64: z.string(),
	sha256: z.string(),
})

export const birTechnicalContract = {
	version: oc
		.route({ method: "GET", path: "/bir-technical/version", summary: "App version", tags: [TAG] })
		.output(
			z.object({
				version: z.string(),
				buildCommit: z.string(),
			})
		),
	listReleases: oc
		.route({
			method: "GET",
			path: "/bir-technical/releases",
			summary: "Release log",
			tags: [TAG],
		})
		.output(
			z.array(
				z.object({
					id: z.number(),
					version: z.string(),
					buildCommit: z.string().nullable(),
					classification: z.enum(["minor", "material"]),
					approver: z.string(),
					deployedAt: z.string(),
					notes: z.string().nullable(),
				})
			)
		),
	createRelease: oc
		.route({
			method: "POST",
			path: "/bir-technical/releases",
			summary: "Record a release",
			tags: [TAG],
		})
		.input(
			z.object({
				version: z.string().trim().min(1).max(40),
				classification: z.enum(["minor", "material"]),
				approver: z.string().trim().min(1).max(160),
				deployedAt: z.string().trim().min(1).max(40),
				notes: z.string().trim().max(4000).optional(),
			})
		)
		.output(z.object({ id: z.number() })),
	ownBillingReport: oc
		.route({
			method: "GET",
			path: "/bir-technical/own-billing",
			summary: "Separate Quanby own-billing invoices",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(
			z.object({
				ownCount: z.number(),
				clientCount: z.number(),
				invoices: z.array(
					z.object({
						id: z.number(),
						invoiceNo: z.string().nullable(),
						ownBilling: z.boolean(),
						netAmount: z.string(),
						transactionDate: z.string().nullable(),
					})
				),
			})
		),
	setOwnBilling: oc
		.route({
			method: "POST",
			path: "/bir-technical/own-billing",
			summary: "Mark an invoice as Quanby's own billing",
			tags: [TAG],
		})
		.input(z.object({ companyId, invoiceId: z.number().int().positive(), ownBilling: z.boolean() }))
		.output(z.object({ ok: z.boolean() })),
	transitionExport: oc
		.route({
			method: "GET",
			path: "/bir-technical/transition-export",
			summary: "Per-taxpayer transition package",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(file),
	recovery: oc
		.route({
			method: "GET",
			path: "/bir-technical/recovery",
			summary: "Recovery objectives",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(z.object({ rto: z.string(), rpo: z.string() })),
	saveRecovery: oc
		.route({
			method: "POST",
			path: "/bir-technical/recovery",
			summary: "Save recovery objectives",
			tags: [TAG],
		})
		.input(
			z.object({
				companyId,
				rto: z.string().trim().max(200),
				rpo: z.string().trim().max(200),
			})
		)
		.output(z.object({ ok: z.boolean() })),
	incidents: oc
		.route({
			method: "GET",
			path: "/bir-technical/incidents",
			summary: "Incident reports",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(
			z.array(
				z.object({
					id: z.number(),
					nature: z.string(),
					affectedSystems: z.string(),
					startedAt: z.string(),
					endedAt: z.string().nullable(),
					correctiveAction: z.string(),
					prevention: z.string(),
					reportingDeadline: z.string(),
				})
			)
		),
	createIncident: oc
		.route({
			method: "POST",
			path: "/bir-technical/incidents",
			summary: "Record an incident",
			tags: [TAG],
		})
		.input(
			z.object({
				companyId,
				nature: z.string().trim().min(1).max(500),
				affectedSystems: z.string().trim().min(1).max(500),
				startedAt: z.string().trim().min(1).max(40),
				endedAt: z.string().trim().max(40).optional(),
				correctiveAction: z.string().trim().min(1).max(4000),
				prevention: z.string().trim().min(1).max(4000),
			})
		)
		.output(z.object({ id: z.number(), reportingDeadline: z.string() })),
	incidentCsv: oc
		.route({
			method: "GET",
			path: "/bir-technical/incidents/csv",
			summary: "Incident CSV",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(file),
	incidentPdf: oc
		.route({
			method: "GET",
			path: "/bir-technical/incidents/pdf",
			summary: "Incident PDF",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(file),
	notices: oc
		.route({
			method: "GET",
			path: "/bir-technical/notices",
			summary: "Active platform notices",
			tags: [TAG],
		})
		.output(
			z.array(
				z.object({
					id: z.number(),
					kind: z.enum(["outage", "suspension", "transition"]),
					title: z.string(),
					body: z.string(),
					createdAt: z.string(),
				})
			)
		),
	createNotice: oc
		.route({
			method: "POST",
			path: "/bir-technical/notices",
			summary: "Broadcast a platform notice",
			tags: [TAG],
		})
		.input(
			z.object({
				kind: z.enum(["outage", "suspension", "transition"]),
				title: z.string().trim().min(1).max(160),
				body: z.string().trim().min(1).max(4000),
			})
		)
		.output(z.object({ id: z.number(), emailed: z.boolean() })),
	supportSettings: oc
		.route({
			method: "GET",
			path: "/bir-technical/support-settings",
			summary: "Support channels",
			tags: [TAG],
		})
		.output(z.object({ channels: z.string(), hours: z.string(), escalation: z.string() })),
	saveSupportSettings: oc
		.route({
			method: "POST",
			path: "/bir-technical/support-settings",
			summary: "Edit support channels",
			tags: [TAG],
		})
		.input(
			z.object({
				channels: z.string().trim().max(2000),
				hours: z.string().trim().max(2000),
				escalation: z.string().trim().max(4000),
			})
		)
		.output(z.object({ ok: z.boolean() })),
	tickets: oc
		.route({
			method: "GET",
			path: "/bir-technical/tickets",
			summary: "Support tickets",
			tags: [TAG],
		})
		.input(z.object({ companyId }))
		.output(
			z.array(
				z.object({
					id: z.number(),
					subject: z.string(),
					body: z.string(),
					status: z.string(),
					createdAt: z.string(),
				})
			)
		),
	createTicket: oc
		.route({
			method: "POST",
			path: "/bir-technical/tickets",
			summary: "Open a support ticket",
			tags: [TAG],
		})
		.input(
			z.object({
				companyId,
				subject: z.string().trim().min(1).max(160),
				body: z.string().trim().min(1).max(4000),
			})
		)
		.output(z.object({ id: z.number() })),
} as const
