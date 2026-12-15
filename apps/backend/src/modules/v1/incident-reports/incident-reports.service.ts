import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { assertPlatformAdministrator } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type Inputs = V1Inputs["incidentReports"]
type Entry = V1Outputs["incidentReports"]["list"]["entries"][number]
type IncidentSignal = V1Outputs["incidentReports"]["signals"][number]
type IncidentRow = Omit<
	Entry,
	| "reportingDeadline"
	| "startedAt"
	| "createdAt"
	| "discoveredAt"
	| "containedAt"
	| "resolvedAt"
	| "resolutionRecordedAt"
> & {
	startedAt: Date | string
	createdAt: Date | string
	discoveredAt: Date | string | null
	containedAt: Date | string | null
	resolvedAt: Date | string | null
	resolutionRecordedAt: Date | string | null
}

const PAGE_SIZE = 30
const REPORT_WINDOW_MS = 24 * 60 * 60 * 1000
const INCIDENT_MODULE = "incident-response"
const INCIDENT_ENTITY = "incident-report"

@Injectable()
export class IncidentReportsService {
	private readonly db = createDBClient()

	private async workspace(actorId: string, companyId: string) {
		const actor = await assertPlatformAdministrator(actorId)
		if (actor.companyId !== companyId) throw new ForbiddenException("Company access denied")
		return actor
	}

	async signals(actorId: string, { companyId }: Inputs["signals"]) {
		await this.workspace(actorId, companyId)
		const { rows } = await this.db.execute<
			Omit<IncidentSignal, "sourceAt"> & { sourceAt: Date | string }
		>(sql`
			SELECT reference, source, "sourceAt" FROM (
				SELECT 'PDF-' || id::text AS reference, 'document-archive' AS source,
					created_at AS "sourceAt"
				FROM public.transaction_documents
				WHERE company_id = ${companyId} AND last_error_code IS NOT NULL AND status <> 'ready'
				UNION ALL
				SELECT 'DELIVERY-' || id::text AS reference, 'buyer-delivery' AS source,
					occurred_at AT TIME ZONE 'UTC' AS "sourceAt"
				FROM public.invoice_delivery_events
				WHERE company_id = ${companyId} AND status = 'failed'
				UNION ALL
				SELECT 'EIS-' || a.id::text AS reference,
					CASE
						WHEN a.status = 'rejected' THEN 'legacy-eis-rejection'
						WHEN a.status = 'retry' THEN 'legacy-eis-retry'
						WHEN a.status = 'configuration_required' THEN 'legacy-eis-configuration'
						WHEN a.code IN ('EIS_PAYLOAD_HASH_MISMATCH', 'EIS_RECEIPT_IDENTITY_MISMATCH')
							THEN 'legacy-eis-integrity'
						ELSE 'legacy-eis-review'
					END AS source,
					a.completed_at AS "sourceAt"
				FROM public.eis_submission_attempts a
				JOIN public.eis_submissions e ON e.id = a.submission_id AND e.company_id = a.company_id
				WHERE a.company_id = ${companyId} AND e.environment = 'certification'
					AND e.snapshot->>'profile' = 'cas-v2.1' AND a.completed_at IS NOT NULL
					AND a.status IN ('rejected', 'retry', 'needs_review', 'configuration_required')
				UNION ALL
				SELECT 'INCIDENT-' || r.id::text AS reference, 'reported-critical-incident' AS source,
					assessment.created_at AT TIME ZONE 'UTC' AS "sourceAt"
				FROM public.incident_reports r
				JOIN LATERAL (
					SELECT a.new_values->>'severity' AS severity, a.created_at
					FROM public.audit_logs a
					WHERE a.company_id = r.company_id AND a.module = ${INCIDENT_MODULE}
						AND a.entity_name = ${INCIDENT_ENTITY} AND a.entity_id = r.id::text
						AND a.action = 'update' AND a.new_values->>'stage' = 'assessment'
					ORDER BY a.id DESC LIMIT 1
				) assessment ON assessment.severity = 'critical'
				WHERE r.company_id = ${companyId} AND r.ended_at IS NULL
			) signals ORDER BY "sourceAt" DESC, reference LIMIT ${PAGE_SIZE}
		`)
		return rows.map(row => ({ ...row, sourceAt: new Date(row.sourceAt).toISOString() }))
	}

	async list(actorId: string, { companyId, beforeId }: Inputs["list"]) {
		await this.workspace(actorId, companyId)
		const before = beforeId ? sql`AND r.id < ${beforeId}::bigint` : sql``
		const { rows } = await this.db.execute<IncidentRow>(sql`
			SELECT r.id::text, r.classification AS category, r.nature, r.affected_systems AS "affectedSystems",
				r.started_at AS "startedAt", r.discovered_at AS "discoveredAt", r.ended_at AS "resolvedAt",
				r.contained_at AS "containedAt", r.created_at AS "createdAt", r.created_by AS "createdBy",
				r.resolved_by AS "resolvedBy", r.resolution_recorded_at AS "resolutionRecordedAt",
				NULLIF(r.corrective_action, '') AS "correctiveAction", NULLIF(r.prevention, '') AS prevention,
				assessment.new_values->>'severity' AS "assessmentSeverity",
				assessment.new_values->>'investigationFindings' AS "investigationFindings",
				assessment.new_values->>'investigationReference' AS "investigationReference",
				containment.new_values->>'containmentAction' AS "containmentAction"
			FROM public.incident_reports r
			LEFT JOIN LATERAL (
				SELECT a.new_values FROM public.audit_logs a
				WHERE a.company_id = r.company_id AND a.module = ${INCIDENT_MODULE}
					AND a.entity_name = ${INCIDENT_ENTITY} AND a.entity_id = r.id::text AND a.action = 'update'
					AND a.new_values->>'stage' = 'assessment'
				ORDER BY a.id DESC LIMIT 1
			) assessment ON TRUE
			LEFT JOIN LATERAL (
				SELECT a.new_values FROM public.audit_logs a
				WHERE a.company_id = r.company_id AND a.module = ${INCIDENT_MODULE}
					AND a.entity_name = ${INCIDENT_ENTITY} AND a.entity_id = r.id::text AND a.action = 'update'
					AND a.new_values->>'stage' = 'containment'
				ORDER BY a.id DESC LIMIT 1
			) containment ON TRUE
			WHERE r.company_id = ${companyId} ${before}
			ORDER BY r.id DESC LIMIT ${PAGE_SIZE + 1}
		`)
		const entries = rows.slice(0, PAGE_SIZE).map(row => ({
			...row,
			startedAt: new Date(row.startedAt).toISOString(),
			discoveredAt: row.discoveredAt ? new Date(row.discoveredAt).toISOString() : null,
			containedAt: row.containedAt ? new Date(row.containedAt).toISOString() : null,
			resolvedAt: row.resolvedAt ? new Date(row.resolvedAt).toISOString() : null,
			resolutionRecordedAt: row.resolutionRecordedAt
				? new Date(row.resolutionRecordedAt).toISOString()
				: null,
			createdAt: new Date(row.createdAt).toISOString(),
			reportingDeadline: row.discoveredAt
				? new Date(new Date(row.discoveredAt).getTime() + REPORT_WINDOW_MS).toISOString()
				: null,
		}))
		return { entries, nextCursor: rows.length > PAGE_SIZE ? entries.at(-1)!.id : null }
	}

	async create(actorId: string, input: Inputs["create"]) {
		const actor = await this.workspace(actorId, input.companyId)
		const { companyId, requestId, category, nature, affectedSystems, discoveredAt } = input
		if (Date.parse(discoveredAt) > Date.now()) {
			throw new BadRequestException("Discovery time cannot be in the future.")
		}
		const { rows } = await this.db.execute<{ id: string }>(sql`
			INSERT INTO public.incident_reports
				(company_id, request_id, classification, nature, affected_systems, started_at,
					discovered_at, corrective_action, prevention, created_by)
			VALUES (${companyId}, ${requestId}::uuid, ${category}, ${nature}, ${affectedSystems},
				${discoveredAt}::timestamptz, ${discoveredAt}::timestamptz, '', '', ${actor.id})
			ON CONFLICT (company_id, request_id) DO NOTHING
			RETURNING id::text
		`)
		if (rows[0]) return rows[0]

		const { rows: previous } = await this.db.execute<{ id: string }>(sql`
			SELECT id::text FROM public.incident_reports
			WHERE company_id = ${companyId} AND request_id = ${requestId}::uuid
				AND classification = ${category} AND nature = ${nature} AND affected_systems = ${affectedSystems}
				AND discovered_at = ${discoveredAt}::timestamptz AND created_by = ${actor.id}
		`)
		if (!previous[0]) throw new ConflictException("This request was used for a different report.")
		return previous[0]
	}

	async progress(actorId: string, { id, companyId, entry }: Inputs["progress"]) {
		const actor = await this.workspace(actorId, companyId)
		const containedAt = entry.stage === "containment" ? Date.parse(entry.containedAt) : null
		if (containedAt !== null && (!Number.isFinite(containedAt) || containedAt > Date.now()))
			throw new BadRequestException("Containment time cannot be in the future.")

		return this.db.transaction(async tx => {
			const {
				rows: [incident],
			} = await tx.execute<{
				discovery: Date | string
				containedAt: Date | string | null
				resolvedAt: Date | string | null
			}>(sql`
				SELECT COALESCE(discovered_at, started_at) AS discovery,
					contained_at AS "containedAt", ended_at AS "resolvedAt"
				FROM public.incident_reports
				WHERE company_id = ${companyId} AND id = ${id}::bigint FOR UPDATE
			`)
			if (!incident) throw new NotFoundException("Incident report not found.")
			const facts =
				entry.stage === "assessment"
					? { ...entry, investigationReference: entry.investigationReference ?? null }
					: entry
			const {
				rows: [prior],
			} = await tx.execute<{ same: boolean }>(sql`
				SELECT new_values @> ${JSON.stringify(facts)}::jsonb AS same FROM public.audit_logs
				WHERE company_id = ${companyId} AND module = ${INCIDENT_MODULE}
					AND entity_name = ${INCIDENT_ENTITY} AND entity_id = ${id}
					AND action = 'update' AND new_values->>'stage' = ${entry.stage}
				ORDER BY audit_logs.id DESC LIMIT 1
			`)
			if (prior?.same) return { id }
			if (incident.resolvedAt)
				throw new ConflictException("This incident has already been resolved.")
			if (containedAt !== null) {
				if (incident.containedAt)
					throw new ConflictException("Containment is already recorded for this incident.")
				if (containedAt < new Date(incident.discovery).getTime())
					throw new BadRequestException("Containment must follow discovery.")
				await tx.execute(sql`
					UPDATE public.incident_reports SET contained_at = ${new Date(containedAt).toISOString()}::timestamptz
					WHERE company_id = ${companyId} AND id = ${id}::bigint
				`)
			}
			await recordWorkspaceAudit(tx, {
				companyId,
				userId: actor.id,
				action: "update",
				module: INCIDENT_MODULE,
				entityName: INCIDENT_ENTITY,
				entityId: id,
				activity:
					entry.stage === "assessment"
						? "Recorded incident assessment"
						: "Recorded incident containment",
				newValues: facts,
			})
			return { id }
		})
	}

	async resolve(actorId: string, input: Inputs["resolve"]) {
		const actor = await this.workspace(actorId, input.companyId)
		const { id, companyId, containedAt, resolvedAt, correctiveAction, prevention } = input
		if (Date.parse(containedAt) > Date.parse(resolvedAt) || Date.parse(resolvedAt) > Date.now()) {
			throw new BadRequestException(
				"Resolution must follow containment and cannot be in the future."
			)
		}
		const { rows } = await this.db.execute<{ id: string }>(sql`
			UPDATE public.incident_reports
			SET contained_at = ${containedAt}::timestamptz, ended_at = ${resolvedAt}::timestamptz,
				corrective_action = ${correctiveAction}, prevention = ${prevention},
				resolved_by = ${actor.id}, resolution_recorded_at = NOW()
			WHERE company_id = ${companyId} AND id = ${id}::bigint AND ended_at IS NULL
				AND COALESCE(discovered_at, started_at) <= ${containedAt}::timestamptz
				AND (contained_at IS NULL OR contained_at = ${containedAt}::timestamptz)
			RETURNING id::text
		`)
		if (rows[0]) return rows[0]

		const { rows: previous } = await this.db.execute<{
			id: string
			resolved: boolean
			same: boolean
			hasContainment: boolean
		}>(sql`
			SELECT id::text, ended_at IS NOT NULL AS resolved, contained_at IS NOT NULL AS "hasContainment",
				(ended_at = ${resolvedAt}::timestamptz AND contained_at = ${containedAt}::timestamptz
					AND corrective_action = ${correctiveAction} AND prevention = ${prevention}
					AND resolved_by = ${actor.id}) AS same
			FROM public.incident_reports WHERE company_id = ${companyId} AND id = ${id}::bigint
		`)
		const current = previous[0]
		if (!current) throw new NotFoundException("Incident report not found.")
		if (current.same) return { id: current.id }
		if (current.resolved)
			throw new ConflictException("This incident already has a recorded resolution.")
		if (current.hasContainment)
			throw new ConflictException("Use the recorded containment time when resolving this incident.")
		throw new BadRequestException("Containment must follow discovery.")
	}
}
