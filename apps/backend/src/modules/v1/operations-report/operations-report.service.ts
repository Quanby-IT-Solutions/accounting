import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	InternalServerErrorException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { isoTimestamp } from "@/common/dates/database-timestamp"
import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"
import { assertPlatformAdministrator } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { readOperationsAvailability } from "./operations-availability"
import { operationsReportQuery } from "./operations-report.queries"

type Inputs = V1Inputs["operationsReport"]
type Metric = V1Outputs["operationsReport"]["report"]["metrics"][number]
type ReportRow = {
	invoiceSnapshots: number
	managedClientInvoiceSnapshots: number | null
	managedClientsOnboarded: number | null
	incidents: number
	securityIncidents: number
	knownIncidentDiscoveryTimes: number
	observedIncidentContainments: number
	incidentContainmentSeconds: number | null
	incidentContainmentCoverage: number | null
	observedIncidentResolutions: number
	incidentResolutionSeconds: number | null
	tickets: number
	observedTicketResolutions: number
	ticketResolutionSeconds: number | null
	observedTicketFirstResponses: number
	firstSupportResponse: number | null
	supportResponseCoverage: number | null
	legacyDispatches: number
	legacyAcceptances: number
	legacyAcceptancePercent: number | null
	legacyAcknowledgmentSeconds: number | null
	certificationDispatches: number
	certificationAccepted: number
	certificationRejected: number
	certificationUnresolved: number
	certificationAcceptancePercent: number | null
	certificationAcknowledgments: number
	certificationAcknowledgmentSeconds: number | null
	certificationAcknowledgmentProcessingCount: number
	certificationAcknowledgmentProcessingSeconds: number | null
	certificationValidationSeconds: number | null
	workspaceOnboarded: number
	probeCount: number
	lastProbeAt: Date | string | null
	databaseProbeLatency: number | null
	peakProbeConnections: number | null
	peakConnectionUtilization: number | null
	peakProcessMemory: number | null
	maxProcessUptime: number | null
}

const HOUR = 60 * 60 * 1000
const DAY = HOUR * 24

@Injectable()
export class OperationsReportService {
	private readonly db = createDBClient()

	private async workspace(actorId: string, companyId: string) {
		const actor = await assertPlatformAdministrator(actorId)
		if (actor.companyId !== companyId) throw new ForbiddenException("Company access denied")
		return actor
	}

	async report(actorId: string, { companyId, from, to }: Inputs["report"]) {
		const actor = await this.workspace(actorId, companyId)
		const includeManagedClients =
			actor.isAdmin === true &&
			actor.isClientWorkspace !== true &&
			(actor.homeCompanyId ?? actor.companyId) === companyId
		const now = Date.now()
		const startedAt = Date.parse(`${from}T00:00:00+08:00`)
		const endDay = Date.parse(`${to}T00:00:00+08:00`)
		if (
			!Number.isFinite(startedAt) ||
			!Number.isFinite(endDay) ||
			endDay < startedAt ||
			endDay > now ||
			endDay - startedAt >= 366 * DAY
		) {
			throw new BadRequestException("Choose a nonfuture reporting period of up to 366 days.")
		}
		const { rows } = await this.db.execute<ReportRow>(
			operationsReportQuery(
				companyId,
				new Date(startedAt).toISOString(),
				new Date(Math.min(now, endDay + DAY)).toISOString(),
				includeManagedClients
			)
		)
		const row = rows[0]
		if (!row) throw new InternalServerErrorException("Operations data is unavailable")
		const metrics: Metric[] = []
		const add = (
			key: keyof Omit<ReportRow, "lastProbeAt">,
			label: string,
			evidence: string,
			unit: Metric["unit"] = "count"
		) => {
			metrics.push({ key, label, evidence, unit, value: row[key] })
		}
		add(
			"invoiceSnapshots",
			"Archived posted invoices",
			"Invoices whose first retained posting snapshot falls in the reporting period."
		)
		add(
			"workspaceOnboarded",
			"Workspace setup completion",
			"Recorded completion of this workspace’s setup."
		)
		if (includeManagedClients) {
			add(
				"managedClientInvoiceSnapshots",
				"Managed client posted invoices",
				"First retained postings across directly managed active and archived client workspaces."
			)
			add(
				"managedClientsOnboarded",
				"Managed client onboarding completions",
				"Recorded setup completions during the period across directly managed active and archived client workspaces."
			)
		}
		add(
			"incidents",
			"Recorded incidents",
			"Discovered during the period. Uses incident start for older records missing discovery time."
		)
		add("securityIncidents", "Recorded security incidents", "Incidents classified as security.")
		add(
			"knownIncidentDiscoveryTimes",
			"Incidents with discovery times",
			"Records containing a recorded discovery timestamp."
		)
		add(
			"observedIncidentContainments",
			"Incidents with measured containment",
			"Incidents in the period with a recorded containment time on or after discovery and before period end."
		)
		add(
			"incidentContainmentSeconds",
			"Mean incident containment time",
			"Elapsed time from discovery to containment for the incidents with both timestamps.",
			"seconds"
		)
		add(
			"incidentContainmentCoverage",
			"Incident containment coverage",
			"Share of all recorded incidents in the period with measured containment.",
			"percent"
		)
		add(
			"observedIncidentResolutions",
			"Incidents with measured resolution",
			"Records with both discovery and resolution times by period end."
		)
		add(
			"incidentResolutionSeconds",
			"Mean incident resolution time",
			"Discovery to recorded resolution for those measured.",
			"seconds"
		)
		add("tickets", "Opened support tickets", "Workspace support tickets opened during the period.")
		add(
			"observedTicketFirstResponses",
			"Tickets with a recorded first response",
			"Tickets opened during the period and acknowledged by an administrator by period end."
		)
		add(
			"firstSupportResponse",
			"Mean first support response time",
			"Ticket creation to the first administrator acknowledgment recorded in Support.",
			"seconds"
		)
		add(
			"supportResponseCoverage",
			"Taxpayer support first-response coverage",
			"Share of support tickets opened during the period with a recorded administrator acknowledgment by period end.",
			"percent"
		)
		add(
			"observedTicketResolutions",
			"Tickets with measured resolution",
			"Tickets opened during the period whose resolution audit event exists by period end."
		)
		add(
			"ticketResolutionSeconds",
			"Mean support resolution time",
			"Ticket creation to its first recorded resolution.",
			"seconds"
		)
		add(
			"legacyDispatches",
			"Legacy certification dispatch records",
			"Historical CAS v2.1 certification records with a dispatch timestamp."
		)
		add(
			"legacyAcceptances",
			"Legacy certification accepted records",
			"Historical CAS v2.1 dispatches from the period with recorded acceptance by period end."
		)
		add(
			"legacyAcceptancePercent",
			"Legacy certification acceptance rate",
			"Recorded acceptances by period end as a share of the historical CAS v2.1 dispatch records.",
			"percent"
		)
		add(
			"legacyAcknowledgmentSeconds",
			"Mean legacy acknowledgment time",
			"Recorded dispatch to acceptance among those legacy certification records.",
			"seconds"
		)
		add(
			"certificationDispatches",
			"CAS v2.2 certification submissions prepared",
			"Unique submissions first prepared for dispatch during the period, including those without a confirmed receipt."
		)
		add(
			"certificationAccepted",
			"CAS v2.2 certification submissions accepted",
			"Prepared submissions with an accepted validation outcome recorded by period end."
		)
		add(
			"certificationRejected",
			"CAS v2.2 certification submissions rejected",
			"Prepared submissions with a rejected validation outcome recorded by period end."
		)
		add(
			"certificationUnresolved",
			"CAS v2.2 certification submissions unresolved",
			"Prepared submissions awaiting a definitive validation outcome or requiring review at period end."
		)
		add(
			"certificationAcceptancePercent",
			"CAS v2.2 certification acceptance rate",
			"Accepted submissions by period end as a share of all submissions first prepared during the period.",
			"percent"
		)
		add(
			"certificationAcknowledgments",
			"CAS v2.2 certification submissions with acknowledgments",
			"Prepared submissions with at least one recorded provider acknowledgment from a receipt or inquiry by period end."
		)
		add(
			"certificationAcknowledgmentSeconds",
			"Mean CAS v2.2 certification acknowledgment time",
			"First dispatch preparation to the first locally retained provider acknowledgment.",
			"seconds"
		)
		add(
			"certificationAcknowledgmentProcessingCount",
			"CAS v2.2 certification submissions with measured post-acknowledgment validation",
			"Prepared submissions with both a first retained acknowledgment and a definitive result at or after that acknowledgment."
		)
		add(
			"certificationAcknowledgmentProcessingSeconds",
			"Mean CAS v2.2 certification post-acknowledgment validation interval",
			"First locally retained acknowledgment to final validation, including the wait for the provider result.",
			"seconds"
		)
		add(
			"certificationValidationSeconds",
			"Mean CAS v2.2 certification validation turnaround",
			"First dispatch preparation to the retained accepted or rejected validation result.",
			"seconds"
		)
		add(
			"probeCount",
			"Saved database probes",
			"Successful on-demand samples saved from this workspace."
		)
		add(
			"databaseProbeLatency",
			"Mean database probe latency",
			"Application round-trip for the successful database probe query.",
			"milliseconds"
		)
		add(
			"peakProbeConnections",
			"Highest observed database connections",
			"Shared PostgreSQL client connections at an observed sample."
		)
		add(
			"peakConnectionUtilization",
			"Highest observed connection use",
			"Observed shared client connections as a share of configured PostgreSQL connections.",
			"percent"
		)
		add(
			"peakProcessMemory",
			"Highest observed API process memory",
			"Resident memory of the sampling API process at an observed sample.",
			"mebibytes"
		)
		add(
			"maxProcessUptime",
			"Longest observed API process uptime",
			"Process age at a successful sample.",
			"seconds"
		)
		const availability =
			endDay + DAY <= now
				? await readOperationsAvailability(process.env.OPERATIONS_UPTIME_REPORTS_DIRECTORY, {
						companyId,
						from,
						to,
					})
				: null
		const monitorEvidence = availability
			? `Independent monitor ${availability.monitorId}, every ${availability.cadenceSeconds} s. ` +
				`${availability.healthy} healthy, ${availability.failed} failed, ${availability.missed} missed of ${availability.expected} checks.`
			: "Independent health evidence is available for completed periods with a matching monitor export."
		metrics.push({
			key: "availability",
			label: "Sampled service availability",
			unit: "percent",
			value: availability?.availabilityPercent ?? null,
			evidence: availability?.missed
				? `${monitorEvidence} Availability requires complete coverage.`
				: monitorEvidence,
		})
		if (availability) {
			const ingressEvidence = `Successful ingress health checks from ${availability.monitorId} (${availability.healthyLatencyMs.sampleCount} observed).`
			const addReading = (
				key: string,
				label: string,
				value: number | null,
				unit: Metric["unit"]
			) => {
				metrics.push({
					key,
					label,
					value,
					unit,
					evidence: unit === "milliseconds" ? ingressEvidence : monitorEvidence,
				})
			}
			addReading(
				"availabilityCoverage",
				"Health check coverage",
				availability.coveragePercent,
				"percent"
			)
			addReading(
				"availabilityHealthyChecks",
				"Healthy ingress checks",
				availability.healthy,
				"count"
			)
			addReading("availabilityFailedChecks", "Failed ingress checks", availability.failed, "count")
			addReading("availabilityMissedChecks", "Missed ingress checks", availability.missed, "count")
			addReading(
				"ingressMeanLatency",
				"Mean ingress health latency",
				availability.healthyLatencyMs.mean,
				"milliseconds"
			)
			addReading(
				"ingressP95Latency",
				"95th-percentile ingress health latency",
				availability.healthyLatencyMs.p95,
				"milliseconds"
			)
		}
		metrics.push({
			key: "standaloneTransmission",
			label: "Standalone BIR transmission",
			unit: "count",
			value: null,
			evidence: "No verified standalone submission and acknowledgment source is available.",
		})
		return {
			companyId,
			from,
			to,
			generatedAt: new Date(now).toISOString(),
			lastProbeAt: row.lastProbeAt ? isoTimestamp(row.lastProbeAt) : null,
			metrics,
		}
	}

	async capture(actorId: string, { companyId, requestId }: Inputs["capture"]) {
		await this.workspace(actorId, companyId)
		const started = performance.now()
		const { rows: readings } = await this.db.execute<{
			connections: number
			connectionLimit: number
		}>(sql`
			SELECT COUNT(*)::integer AS connections,
				current_setting('max_connections')::integer AS "connectionLimit"
			FROM pg_catalog.pg_stat_activity WHERE backend_type = 'client backend'
		`)
		const queryMs = performance.now() - started
		const readingsRow = readings[0]
		if (!readingsRow)
			throw new InternalServerErrorException("The database probe did not return a reading")
		const { rows } = await this.db.execute<{ observedAt: Date | string }>(sql`
			INSERT INTO public.operations_probe_samples
				(company_id, request_id, database_query_ms, database_connections,
					database_connection_limit, process_memory_bytes, process_uptime_seconds)
			VALUES (${companyId}, ${requestId}::uuid, ${queryMs}, ${readingsRow.connections},
				${readingsRow.connectionLimit}, ${process.memoryUsage.rss()}, ${process.uptime()})
			ON CONFLICT (company_id, request_id) DO NOTHING
			RETURNING observed_at AS "observedAt"
		`)
		if (rows[0]) return { observedAt: isoTimestamp(rows[0].observedAt) }
		const { rows: existing } = await this.db.execute<{ observedAt: Date | string }>(sql`
			SELECT observed_at AS "observedAt" FROM public.operations_probe_samples
			WHERE company_id = ${companyId} AND request_id = ${requestId}::uuid
		`)
		if (!existing[0])
			throw new InternalServerErrorException("The probe sample could not be retrieved")
		return { observedAt: isoTimestamp(existing[0].observedAt) }
	}

	async recordExercise(
		actorId: string,
		{ companyId, requestId, ...details }: Inputs["recordExercise"]
	) {
		await this.workspace(actorId, companyId)
		parsePhilippineBusinessDate(details.performedOn, "Exercise completion date")

		return this.db.transaction(async tx => {
			// Serialize retry and duplicate checks with the append to the company audit log.
			await tx.execute(sql`
				SELECT pg_advisory_xact_lock(hashtextextended(${`continuity-exercise:${companyId}`}, 0))
			`)
			const facts = JSON.stringify(details)
			const { rows } = await tx.execute<{ id: number; sameFacts: boolean }>(sql`
				SELECT id, new_values @> ${facts}::jsonb AS "sameFacts"
				FROM public.audit_logs
				WHERE company_id = ${companyId} AND module = 'continuity-exercise'
					AND entity_name = 'continuity-exercise' AND action = 'create'
					AND (entity_id = ${requestId} OR new_values @> ${facts}::jsonb)
				ORDER BY (entity_id = ${requestId}) DESC NULLS LAST, id
				LIMIT 1
			`)
			if (rows[0]) {
				if (!rows[0].sameFacts)
					throw new ConflictException("This request already recorded different exercise details.")
				return { id: rows[0].id }
			}

			const id = await recordWorkspaceAudit(tx, {
				companyId,
				userId: actorId,
				action: "create",
				module: "continuity-exercise",
				entityName: "continuity-exercise",
				entityId: requestId,
				activity: "Recorded a completed continuity exercise",
				newValues: details,
			})
			if (!id) throw new InternalServerErrorException("The exercise could not be recorded.")
			return { id }
		})
	}
}
