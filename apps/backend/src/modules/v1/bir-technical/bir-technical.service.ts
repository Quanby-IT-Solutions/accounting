import { ForbiddenException, Inject, Injectable, Optional } from "@nestjs/common"
import { sql } from "drizzle-orm"
import PDFDocument from "pdfkit"

import { createDBClient } from "@repo/db/client"

import {
	assertCompanyAccess,
	assertPlatformAdministrator,
	isCompanyAdministrator,
	isPlatformAdministrator,
	requireCurrentActor,
} from "@/common/security/actor-policy"

import { sha256, zipStored } from "./stored-zip"

type Row = Record<string, unknown>

function rows(result: unknown): Row[] {
	if (Array.isArray(result)) return result as Row[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: Row[] }).rows ?? []) as Row[]
	return []
}

function csv(records: Row[]) {
	if (!records.length) return ""
	const keys = Object.keys(records[0] ?? {})
	const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`
	return [
		keys.join(","),
		...records.map(record => keys.map(key => cell(record[key])).join(",")),
	].join("\n")
}

function deadline(startedAt: string) {
	return new Date(new Date(startedAt).getTime() + 24 * 60 * 60 * 1000).toISOString()
}

@Injectable()
export class BirTechnicalService {
	private readonly db: ReturnType<typeof createDBClient>

	// Optional injection keeps Nest from resolving the db argument; tests pass a mock.
	constructor(@Optional() @Inject("BIR_TECHNICAL_DB") db?: ReturnType<typeof createDBClient>) {
		this.db = db ?? createDBClient()
	}

	async version(actorId: string) {
		await requireCurrentActor(actorId)
		return {
			version: process.env.APP_VERSION || process.env.npm_package_version || "0.0.0",
			buildCommit: process.env.BUILD_COMMIT || process.env.GIT_COMMIT || "unspecified",
		}
	}

	async listReleases(actorId: string) {
		await assertPlatformAdministrator(actorId)
		return rows(
			await this.db.execute(sql`
				SELECT id, version, build_commit AS "buildCommit", classification, approver,
					deployed_at AS "deployedAt", notes
				FROM release_log ORDER BY deployed_at DESC, id DESC LIMIT 200
			`)
		).map(row => ({
			id: Number(row.id),
			version: String(row.version),
			buildCommit: row.buildCommit ? String(row.buildCommit) : null,
			classification: row.classification === "material" ? "material" : "minor",
			approver: String(row.approver),
			deployedAt: new Date(String(row.deployedAt)).toISOString(),
			notes: row.notes ? String(row.notes) : null,
		})) as {
			id: number
			version: string
			buildCommit: string | null
			classification: "minor" | "material"
			approver: string
			deployedAt: string
			notes: string | null
		}[]
	}

	async createRelease(
		actorId: string,
		input: {
			version: string
			classification: "minor" | "material"
			approver: string
			deployedAt: string
			notes?: string
		}
	) {
		const actor = await assertPlatformAdministrator(actorId)
		const version = await this.version(actorId)
		const inserted = rows(
			await this.db.execute(sql`
				INSERT INTO release_log (version, build_commit, classification, approver, deployed_at, notes, created_by)
				VALUES (${input.version}, ${version.buildCommit}, ${input.classification}, ${input.approver},
					${input.deployedAt}::timestamptz, ${input.notes ?? null}, ${actor.id})
				RETURNING id
			`)
		)
		return { id: Number(inserted[0]?.id) }
	}

	private async workspace(actorId: string, companyId: string) {
		const actor = await requireCurrentActor(actorId)
		if (isPlatformAdministrator(actor.id)) return actor
		await assertCompanyAccess(actorId, companyId)
		return actor
	}

	private async workspaceAdmin(actorId: string, companyId: string) {
		const actor = await requireCurrentActor(actorId)
		if (isPlatformAdministrator(actor.id)) return actor
		if (!isCompanyAdministrator(actor) || actor.companyId !== companyId)
			throw new ForbiddenException("A workspace administrator is required")
		return actor
	}

	async ownBillingReport(actorId: string, companyId: string) {
		await this.workspace(actorId, companyId)
		const invoices = rows(
			await this.db.execute(sql`
				SELECT id, invoice_no AS "invoiceNo", own_billing AS "ownBilling",
					net_amount::text AS "netAmount", transaction_date::text AS "transactionDate"
				FROM sales_invoice
				WHERE company_id = ${companyId}
				ORDER BY id DESC
				LIMIT 500
			`)
		).map(row => ({
			id: Number(row.id),
			invoiceNo: row.invoiceNo ? String(row.invoiceNo) : null,
			ownBilling: row.ownBilling === true,
			netAmount: String(row.netAmount ?? "0.00"),
			transactionDate: row.transactionDate ? String(row.transactionDate) : null,
		}))
		return {
			ownCount: invoices.filter(row => row.ownBilling).length,
			clientCount: invoices.filter(row => !row.ownBilling).length,
			invoices,
		}
	}

	async setOwnBilling(actorId: string, companyId: string, invoiceId: number, ownBilling: boolean) {
		await this.workspaceAdmin(actorId, companyId)
		await this.db.execute(sql`
			UPDATE sales_invoice SET own_billing = ${ownBilling}
			WHERE id = ${invoiceId} AND company_id = ${companyId}
		`)
		return { ok: true }
	}

	async transitionExport(actorId: string, companyId: string) {
		await this.workspaceAdmin(actorId, companyId)
		const invoices = rows(
			await this.db.execute(sql`
				SELECT id, invoice_no, own_billing, reference_invoice_no, net_amount::text,
					output_vat_amount::text, transaction_date::text, status
				FROM sales_invoice WHERE company_id = ${companyId} ORDER BY id
			`)
		)
		const lines = rows(
			await this.db.execute(sql`
				SELECT line.sales_invoice_id, line.line_no, line.description, line.quantity::text,
					line.unit_price::text, line.net_amount::text, line.output_vat_amount::text, line.tax_type
				FROM sales_invoice_line line
				JOIN sales_invoice invoice ON invoice.id = line.sales_invoice_id
				WHERE invoice.company_id = ${companyId}
				ORDER BY line.sales_invoice_id, line.line_no
			`)
		)
		const audit = rows(
			await this.db.execute(sql`
				SELECT id, action::text, module, entity_name, entity_id, activity, created_at::text
				FROM audit_logs WHERE company_id = ${companyId} ORDER BY id
			`)
		)
		const eis = rows(
			await this.db.execute(sql`
				SELECT id::text, invoice_id, document_no, status, payload_hash, created_at::text
				FROM eis_submissions WHERE company_id = ${companyId} ORDER BY created_at
			`)
		)
		const files = [
			{ name: "invoices.csv", body: csv(invoices) },
			{ name: "invoices.json", body: JSON.stringify(invoices) },
			{ name: "sales-lines.csv", body: csv(lines) },
			{ name: "sales-lines.json", body: JSON.stringify(lines) },
			{ name: "audit-trail.csv", body: csv(audit) },
			{ name: "audit-trail.json", body: JSON.stringify(audit) },
			{ name: "eis-submissions.csv", body: csv(eis) },
			{ name: "eis-submissions.json", body: JSON.stringify(eis) },
		]
		const manifest = files.map(file => `${sha256(file.body)}  ${file.name}`).join("\n")
		const zip = zipStored([...files, { name: "SHA256SUMS.txt", body: manifest }])
		return {
			filename: `transition-${companyId}.zip`,
			mediaType: "application/zip",
			contentBase64: zip.toString("base64"),
			sha256: sha256(zip),
		}
	}

	async recovery(actorId: string, companyId: string) {
		await this.workspace(actorId, companyId)
		const [row] = rows(
			await this.db.execute(sql`
				SELECT rto, rpo FROM recovery_objectives WHERE company_id = ${companyId}
			`)
		)
		return { rto: String(row?.rto ?? ""), rpo: String(row?.rpo ?? "") }
	}

	async saveRecovery(actorId: string, input: { companyId: string; rto: string; rpo: string }) {
		const actor = await this.workspaceAdmin(actorId, input.companyId)
		await this.db.execute(sql`
			INSERT INTO recovery_objectives (company_id, rto, rpo, updated_by, updated_at)
			VALUES (${input.companyId}, ${input.rto}, ${input.rpo}, ${actor.id}, now())
			ON CONFLICT (company_id) DO UPDATE
			SET rto = EXCLUDED.rto, rpo = EXCLUDED.rpo, updated_by = EXCLUDED.updated_by, updated_at = now()
		`)
		return { ok: true }
	}

	private async incidentRows(companyId: string) {
		return rows(
			await this.db.execute(sql`
				SELECT id, nature, affected_systems AS "affectedSystems", started_at AS "startedAt",
					ended_at AS "endedAt", corrective_action AS "correctiveAction", prevention
				FROM incident_reports WHERE company_id = ${companyId}
				ORDER BY started_at DESC, id DESC
			`)
		).map(row => ({
			id: Number(row.id),
			nature: String(row.nature),
			affectedSystems: String(row.affectedSystems),
			startedAt: new Date(String(row.startedAt)).toISOString(),
			endedAt: row.endedAt ? new Date(String(row.endedAt)).toISOString() : null,
			correctiveAction: String(row.correctiveAction),
			prevention: String(row.prevention),
			reportingDeadline: deadline(String(row.startedAt)),
		}))
	}

	async incidents(actorId: string, companyId: string) {
		await this.workspace(actorId, companyId)
		return this.incidentRows(companyId)
	}

	async createIncident(
		actorId: string,
		input: {
			companyId: string
			nature: string
			affectedSystems: string
			startedAt: string
			endedAt?: string
			correctiveAction: string
			prevention: string
		}
	) {
		const actor = await this.workspace(actorId, input.companyId)
		const inserted = rows(
			await this.db.execute(sql`
				INSERT INTO incident_reports
					(company_id, nature, affected_systems, started_at, ended_at, corrective_action, prevention, created_by)
				VALUES (${input.companyId}, ${input.nature}, ${input.affectedSystems}, ${input.startedAt}::timestamptz,
					${input.endedAt || null}::timestamptz, ${input.correctiveAction}, ${input.prevention}, ${actor.id})
				RETURNING id
			`)
		)
		return { id: Number(inserted[0]?.id), reportingDeadline: deadline(input.startedAt) }
	}

	async incidentCsv(actorId: string, companyId: string) {
		await this.workspace(actorId, companyId)
		const body = csv(await this.incidentRows(companyId))
		return {
			filename: "incident-reports.csv",
			mediaType: "text/csv",
			contentBase64: Buffer.from(body).toString("base64"),
			sha256: sha256(body),
		}
	}

	async incidentPdf(actorId: string, companyId: string) {
		await this.workspace(actorId, companyId)
		const incidents = await this.incidentRows(companyId)
		const body = await new Promise<Buffer>(resolve => {
			const document = new PDFDocument({ margin: 48 })
			const chunks: Buffer[] = []
			document.on("data", chunk => chunks.push(chunk as Buffer))
			document.on("end", () => resolve(Buffer.concat(chunks)))
			document.fontSize(16).text("Incident reports")
			document.moveDown()
			document
				.fontSize(10)
				.text("Report each incident to the BIR within 24 hours of the start time.")
			for (const incident of incidents) {
				document.moveDown()
				document.fontSize(12).text(incident.nature)
				document.fontSize(10).text(`Affected: ${incident.affectedSystems}`)
				document.text(`Start: ${incident.startedAt}`)
				document.text(`End: ${incident.endedAt ?? "Open"}`)
				document.text(`BIR reporting deadline: ${incident.reportingDeadline}`)
				document.text(`Corrective action: ${incident.correctiveAction}`)
				document.text(`Prevention: ${incident.prevention}`)
			}
			document.end()
		})
		return {
			filename: "incident-reports.pdf",
			mediaType: "application/pdf",
			contentBase64: body.toString("base64"),
			sha256: sha256(body),
		}
	}

	async notices(actorId: string) {
		await requireCurrentActor(actorId)
		return rows(
			await this.db.execute(sql`
				SELECT id, kind, title, body, created_at AS "createdAt"
				FROM platform_notices WHERE active = true
				ORDER BY created_at DESC LIMIT 20
			`)
		).map(row => ({
			id: Number(row.id),
			kind: row.kind as "outage" | "suspension" | "transition",
			title: String(row.title),
			body: String(row.body),
			createdAt: new Date(String(row.createdAt)).toISOString(),
		}))
	}

	async createNotice(
		actorId: string,
		input: { kind: "outage" | "suspension" | "transition"; title: string; body: string }
	) {
		const actor = await assertPlatformAdministrator(actorId)
		const inserted = rows(
			await this.db.execute(sql`
				INSERT INTO platform_notices (kind, title, body, created_by)
				VALUES (${input.kind}, ${input.title}, ${input.body}, ${actor.id})
				RETURNING id
			`)
		)
		return { id: Number(inserted[0]?.id), emailed: false }
	}

	async supportSettings(actorId: string) {
		await requireCurrentActor(actorId)
		const [row] = rows(
			await this.db.execute(
				sql`SELECT channels, hours, escalation FROM support_settings WHERE id = 1`
			)
		)
		return {
			channels: String(row?.channels ?? ""),
			hours: String(row?.hours ?? ""),
			escalation: String(row?.escalation ?? ""),
		}
	}

	async saveSupportSettings(
		actorId: string,
		input: { channels: string; hours: string; escalation: string }
	) {
		const actor = await assertPlatformAdministrator(actorId)
		await this.db.execute(sql`
			INSERT INTO support_settings (id, channels, hours, escalation, updated_by, updated_at)
			VALUES (1, ${input.channels}, ${input.hours}, ${input.escalation}, ${actor.id}, now())
			ON CONFLICT (id) DO UPDATE
			SET channels = EXCLUDED.channels, hours = EXCLUDED.hours, escalation = EXCLUDED.escalation,
				updated_by = EXCLUDED.updated_by, updated_at = now()
		`)
		return { ok: true }
	}

	async tickets(actorId: string, companyId: string) {
		await this.workspace(actorId, companyId)
		return rows(
			await this.db.execute(sql`
				SELECT id, subject, body, status, created_at AS "createdAt"
				FROM support_tickets WHERE company_id = ${companyId}
				ORDER BY created_at DESC, id DESC LIMIT 200
			`)
		).map(row => ({
			id: Number(row.id),
			subject: String(row.subject),
			body: String(row.body),
			status: String(row.status),
			createdAt: new Date(String(row.createdAt)).toISOString(),
		}))
	}

	async createTicket(actorId: string, input: { companyId: string; subject: string; body: string }) {
		const actor = await this.workspace(actorId, input.companyId)
		const inserted = rows(
			await this.db.execute(sql`
				INSERT INTO support_tickets (company_id, subject, body, created_by)
				VALUES (${input.companyId}, ${input.subject}, ${input.body}, ${actor.id})
				RETURNING id
			`)
		)
		return { id: Number(inserted[0]?.id) }
	}
}
