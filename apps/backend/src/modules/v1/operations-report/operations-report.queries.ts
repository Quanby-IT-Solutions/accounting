import { sql } from "drizzle-orm"

export function operationsReportQuery(
	companyId: string,
	startedAt: string,
	endedAt: string,
	includeManagedClients = false
) {
	const managedClients = includeManagedClients
		? sql`
			SELECT c.id AS company_id FROM public.companies c
			JOIN public.companies manager ON manager.id = c.managing_firm_company_id
			JOIN scope s ON s.company_id = manager.id
			WHERE manager.managing_firm_company_id IS NULL AND manager.workspace_status = 'active'
				AND c.workspace_type = 'business' AND c.workspace_status IN ('active', 'archived')
		`
		: sql`SELECT NULL::text AS company_id WHERE FALSE`
	return sql`
		WITH scope AS (
			SELECT ${companyId}::text AS company_id, ${startedAt}::timestamptz AS starts,
				${endedAt}::timestamptz AS ends
		), managed_clients AS (${managedClients}), period_invoices AS (
			SELECT DISTINCT d.company_id, d.invoice_id
			FROM public.transaction_documents d, scope s
			WHERE (d.company_id = s.company_id OR d.company_id IN (SELECT company_id FROM managed_clients))
				AND d.kind = 'invoice' AND d.event = 'invoice_posted'
				AND d.created_at >= s.starts AND d.created_at < s.ends
				AND NOT EXISTS (
					SELECT 1 FROM public.transaction_documents earlier
					WHERE earlier.company_id = d.company_id AND earlier.invoice_id = d.invoice_id
						AND earlier.kind = 'invoice' AND earlier.event = 'invoice_posted' AND earlier.created_at < s.starts
				)
		), invoice_activity AS (
			SELECT (COUNT(*) FILTER (WHERE p.company_id = s.company_id))::float8 AS "invoiceSnapshots",
				CASE WHEN ${includeManagedClients} THEN
					(COUNT(*) FILTER (WHERE p.company_id <> s.company_id))::float8
				END AS "managedClientInvoiceSnapshots"
			FROM period_invoices p CROSS JOIN scope s
		), managed_onboarding_activity AS (
			SELECT CASE WHEN ${includeManagedClients} THEN COUNT(*)::float8 END AS "managedClientsOnboarded"
			FROM public.company_onboarding_progress o JOIN managed_clients c ON c.company_id = o.company_id
			CROSS JOIN scope s
			WHERE o.finished_at >= (s.starts AT TIME ZONE 'UTC') AND o.finished_at < (s.ends AT TIME ZONE 'UTC')
		), incident_activity AS (
			SELECT COUNT(*)::float8 AS "incidents",
				(COUNT(*) FILTER (WHERE i.classification = 'security'))::float8 AS "securityIncidents",
				COUNT(i.discovered_at)::float8 AS "knownIncidentDiscoveryTimes",
				COUNT(contained.seconds)::float8 AS "observedIncidentContainments",
				AVG(contained.seconds)::float8 AS "incidentContainmentSeconds",
				(100.0 * COUNT(contained.seconds) / NULLIF(COUNT(*), 0))::float8 AS "incidentContainmentCoverage",
				COUNT(resolved.seconds)::float8 AS "observedIncidentResolutions",
				AVG(resolved.seconds)::float8 AS "incidentResolutionSeconds"
			FROM public.incident_reports i CROSS JOIN scope s
			LEFT JOIN LATERAL (
				SELECT EXTRACT(EPOCH FROM (i.contained_at - i.discovered_at)) AS seconds
				WHERE i.contained_at >= i.discovered_at AND i.contained_at < s.ends
					AND (i.ended_at IS NULL OR i.contained_at <= i.ended_at)
			) contained ON TRUE
			LEFT JOIN LATERAL (
				SELECT EXTRACT(EPOCH FROM (i.ended_at - i.discovered_at)) AS seconds
				WHERE i.ended_at >= i.discovered_at AND i.ended_at < s.ends
			) resolved ON TRUE
			WHERE i.company_id = s.company_id AND COALESCE(i.discovered_at, i.started_at) >= s.starts
				AND COALESCE(i.discovered_at, i.started_at) < s.ends
		), ticket_activity AS (
			SELECT COUNT(*)::float8 AS "tickets",
				COUNT(events.resolved_at)::float8 AS "observedTicketResolutions",
				AVG(EXTRACT(EPOCH FROM (events.resolved_at - t.created_at)))::float8 AS "ticketResolutionSeconds",
				COUNT(events.acknowledged_at)::float8 AS "observedTicketFirstResponses",
				AVG(EXTRACT(EPOCH FROM (events.acknowledged_at - t.created_at)))::float8 AS "firstSupportResponse",
				(100.0 * COUNT(events.acknowledged_at) / NULLIF(COUNT(*), 0))::float8 AS "supportResponseCoverage"
			FROM public.support_tickets t CROSS JOIN scope s
			LEFT JOIN LATERAL (
				SELECT MIN(a.created_at AT TIME ZONE 'UTC') FILTER (
						WHERE a.new_values->>'status' = 'resolved'
					) AS resolved_at,
					MIN(a.created_at AT TIME ZONE 'UTC') FILTER (
						WHERE a.new_values->>'status' = 'acknowledged'
					) AS acknowledged_at
				FROM public.audit_logs a
				WHERE a.company_id = t.company_id AND a.module = 'support'
					AND a.entity_name = 'Support ticket' AND a.entity_id = t.id::text
					AND a.action = 'update'
					AND a.new_values->>'status' IN ('resolved', 'acknowledged')
					AND a.created_at >= (t.created_at AT TIME ZONE 'UTC')
					AND a.created_at < (s.ends AT TIME ZONE 'UTC')
			) events ON TRUE
			WHERE t.company_id = s.company_id AND t.created_at >= s.starts AND t.created_at < s.ends
		), legacy_activity AS (
			SELECT COUNT(*)::float8 AS "legacyDispatches",
				COUNT(ack.seconds)::float8 AS "legacyAcceptances",
				(100.0 * COUNT(ack.seconds) / NULLIF(COUNT(*), 0))::float8 AS "legacyAcceptancePercent",
				AVG(ack.seconds)::float8 AS "legacyAcknowledgmentSeconds"
			FROM public.eis_submissions e CROSS JOIN scope s
			LEFT JOIN LATERAL (
				SELECT EXTRACT(EPOCH FROM (e.accepted_at - e.submitted_at)) AS seconds
				WHERE e.status = 'accepted' AND e.accepted_at >= e.submitted_at AND e.accepted_at < s.ends
			) ack ON TRUE
			WHERE e.company_id = s.company_id AND e.environment = 'certification'
				AND e.snapshot->>'profile' = 'cas-v2.1'
				AND e.submitted_at >= s.starts AND e.submitted_at < s.ends
		), certification_cohort AS (
			SELECT e.submitted_at, attempts.first_acknowledgment_at,
				CASE WHEN num_nonnulls(attempts.accepted_at, attempts.rejected_at) = 1
					THEN CASE WHEN attempts.accepted_at IS NOT NULL THEN 'accepted' ELSE 'rejected' END
				END AS outcome,
				CASE WHEN num_nonnulls(attempts.accepted_at, attempts.rejected_at) = 1
					THEN COALESCE(attempts.accepted_at, attempts.rejected_at)
				END AS validated_at
			FROM public.eis_submissions e CROSS JOIN scope s
			LEFT JOIN LATERAL (
				SELECT MIN(receipt.acknowledged_at) FILTER (
						WHERE receipt.acknowledgment_id ~ '^BIR-[A-Za-z0-9-]{1,120}$'
							AND receipt.acknowledged_at >= GREATEST(a.started_at, e.submitted_at)
							AND receipt.acknowledged_at <= a.completed_at
					) AS first_acknowledgment_at,
					MIN(a.completed_at) FILTER (WHERE a.status = 'accepted') AS accepted_at,
					MIN(a.completed_at) FILTER (WHERE a.status = 'rejected') AS rejected_at
				FROM public.eis_submission_attempts a
				-- The typed acknowledgment columns are absent in earlier schemas.
				CROSS JOIN LATERAL jsonb_to_record(to_jsonb(a))
					AS receipt(acknowledgment_id text, acknowledged_at timestamptz)
				WHERE a.company_id = e.company_id AND a.submission_id = e.id AND a.status <> 'started'
					AND a.completed_at >= GREATEST(a.started_at, e.submitted_at) AND a.completed_at < s.ends
			) attempts ON TRUE
			WHERE e.company_id = s.company_id AND e.environment = 'certification'
				AND e.snapshot->>'profile' = 'cas-v2.2'
				AND e.submitted_at >= s.starts AND e.submitted_at < s.ends
		), certification_activity AS (
			SELECT COUNT(*)::float8 AS "certificationDispatches",
				(COUNT(*) FILTER (WHERE outcome = 'accepted'))::float8 AS "certificationAccepted",
				(COUNT(*) FILTER (WHERE outcome = 'rejected'))::float8 AS "certificationRejected",
				(COUNT(*) FILTER (WHERE outcome IS NULL))::float8 AS "certificationUnresolved",
				(100.0 * (COUNT(*) FILTER (WHERE outcome = 'accepted')) / NULLIF(COUNT(*), 0))::float8
					AS "certificationAcceptancePercent",
				COUNT(first_acknowledgment_at)::float8 AS "certificationAcknowledgments",
				AVG(EXTRACT(EPOCH FROM (first_acknowledgment_at - submitted_at)))::float8
					AS "certificationAcknowledgmentSeconds",
				(COUNT(*) FILTER (WHERE validated_at >= first_acknowledgment_at))::float8
					AS "certificationAcknowledgmentProcessingCount",
				(AVG(EXTRACT(EPOCH FROM (validated_at - first_acknowledgment_at)))
					FILTER (WHERE validated_at >= first_acknowledgment_at))::float8
					AS "certificationAcknowledgmentProcessingSeconds",
				AVG(EXTRACT(EPOCH FROM (validated_at - submitted_at)))::float8 AS "certificationValidationSeconds"
			FROM certification_cohort
		), onboarding_activity AS (
			SELECT COUNT(*)::float8 AS "workspaceOnboarded"
			FROM public.company_onboarding_progress o, scope s
			WHERE o.company_id = s.company_id AND o.finished_at >= (s.starts AT TIME ZONE 'UTC')
				AND o.finished_at < (s.ends AT TIME ZONE 'UTC')
		), probe_activity AS (
			SELECT COUNT(*)::float8 AS "probeCount", MAX(p.observed_at) AS "lastProbeAt",
				AVG(p.database_query_ms)::float8 AS "databaseProbeLatency",
				MAX(p.database_connections)::float8 AS "peakProbeConnections",
				MAX(100.0 * p.database_connections / p.database_connection_limit)::float8 AS "peakConnectionUtilization",
				MAX(p.process_memory_bytes / 1048576.0)::float8 AS "peakProcessMemory",
				MAX(p.process_uptime_seconds)::float8 AS "maxProcessUptime"
			FROM public.operations_probe_samples p, scope s
			WHERE p.company_id = s.company_id AND p.observed_at >= s.starts AND p.observed_at < s.ends
		)
		SELECT * FROM invoice_activity CROSS JOIN incident_activity CROSS JOIN ticket_activity
			CROSS JOIN legacy_activity CROSS JOIN certification_activity CROSS JOIN onboarding_activity
			CROSS JOIN probe_activity CROSS JOIN managed_onboarding_activity
	`
}
