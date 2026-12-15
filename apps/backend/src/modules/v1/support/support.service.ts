import {
	ForbiddenException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { isoTimestamp } from "@/common/dates/database-timestamp"
import {
	assertPlatformAdministrator,
	canWriteCompanyAccounting,
	isCompanyAdministrator,
	isPlatformAdministrator,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"

type TicketFields = { subject: string; body: string }
type ContactFields = { channels: string; hours: string; escalation: string }
type TicketRow = TicketFields & {
	id: string
	status: string
	createdAt: Date | string
	firstResponseAt: Date | string | null
	openedByCurrentUser: boolean
}

const pageSize = 50
const emptyContacts: ContactFields = { channels: "", hours: "", escalation: "" }

function canSubmitTicket(actor: CurrentActor) {
	return (
		actor.workspaceRole !== "viewer" &&
		(canWriteCompanyAccounting(actor) || isPlatformAdministrator(actor.id))
	)
}

function canResolveTicket(actor: CurrentActor) {
	return (
		actor.workspaceRole !== "viewer" &&
		(isCompanyAdministrator(actor) || isPlatformAdministrator(actor.id))
	)
}

@Injectable()
export class SupportService {
	private readonly db = createDBClient()

	async list(actorId: string, beforeId?: string) {
		const actor = await requireCompanyActor(actorId)
		const canResolve = canResolveTicket(actor)
		const author = canResolve ? sql`` : sql`AND created_by = ${actor.id}`
		const cursor = beforeId ? sql`AND id < ${beforeId}::bigint` : sql``
		const { rows: tickets } = await this.db.execute<TicketRow>(sql`
			SELECT id::text, subject, body, status, created_at AS "createdAt", response."firstResponseAt",
				created_by IS NOT DISTINCT FROM ${actor.id} AS "openedByCurrentUser"
			FROM public.support_tickets t
			LEFT JOIN LATERAL (
				SELECT MIN(a.created_at) AT TIME ZONE 'UTC' AS "firstResponseAt"
				FROM public.audit_logs a
				WHERE a.company_id = t.company_id AND a.module = 'support'
					AND a.entity_id = t.id::text AND a.entity_name = 'Support ticket'
					AND a.action = 'update' AND a.new_values->>'status' = 'acknowledged'
			) response ON TRUE
			WHERE company_id = ${actor.companyId} ${author} ${cursor}
			ORDER BY id DESC LIMIT ${pageSize + 1}
		`)
		const { rows: contacts } = await this.db.execute<ContactFields>(sql`
			SELECT channels, hours, escalation FROM public.support_settings WHERE id = 1
		`)
		const page = tickets.slice(0, pageSize)
		return {
			tickets: page.map(ticket => ({
				...ticket,
				createdAt: isoTimestamp(ticket.createdAt),
				firstResponseAt: ticket.firstResponseAt ? isoTimestamp(ticket.firstResponseAt) : null,
			})),
			nextCursor: tickets.length > pageSize ? page.at(-1)!.id : null,
			contacts: contacts[0] ?? emptyContacts,
			canSubmit: canSubmitTicket(actor),
			canResolve,
			canEditContacts: isPlatformAdministrator(actor.id),
		}
	}

	async create(actorId: string, input: TicketFields) {
		const actor = await requireCompanyActor(actorId)
		if (!canSubmitTicket(actor))
			throw new ForbiddenException("Ticket submission is unavailable for this account")
		return this.db.transaction(async transaction => {
			const lock = JSON.stringify(["support-ticket", actor.companyId, actor.id])
			await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`)
			const { rows: existing } = await transaction.execute<{ id: string }>(sql`
				SELECT id::text FROM public.support_tickets
				WHERE company_id = ${actor.companyId} AND created_by = ${actor.id}
					AND subject = ${input.subject} AND body = ${input.body} AND status = 'open'
				ORDER BY id DESC LIMIT 1
			`)
			if (existing[0]) return existing[0]

			const { rows } = await transaction.execute<{ id: string }>(sql`
				INSERT INTO public.support_tickets (company_id, subject, body, created_by)
				VALUES (${actor.companyId}, ${input.subject}, ${input.body}, ${actor.id})
				RETURNING id::text
			`)
			if (!rows[0]) throw new InternalServerErrorException("The support request could not be saved")
			return rows[0]
		})
	}

	async resolve(actorId: string, ticketId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canResolveTicket(actor))
			throw new ForbiddenException("Ticket resolution requires administrator access")
		const { rows } = await this.db.execute<{ id: string }>(sql`
			WITH resolved AS (
				UPDATE public.support_tickets SET status = 'resolved'
				WHERE company_id = ${actor.companyId} AND id = ${ticketId}::bigint AND status = 'open'
				RETURNING id
			)
			INSERT INTO public.audit_logs
				(company_id, user_id, user_name, action, module, entity_name, entity_id,
				 activity, old_values, new_values, created_at)
			SELECT ${actor.companyId}, ${actor.id}, ${actor.name}, 'update', 'support',
				'Support ticket', id::text, 'Resolved a support ticket',
				'{"status":"open"}'::jsonb, '{"status":"resolved"}'::jsonb, clock_timestamp() AT TIME ZONE 'UTC'
			FROM resolved
			RETURNING entity_id AS id
		`)
		if (rows[0]) return rows[0]
		const { rows: resolved } = await this.db.execute<{ id: string }>(sql`
			SELECT id::text FROM public.support_tickets
			WHERE company_id = ${actor.companyId} AND id = ${ticketId}::bigint AND status = 'resolved'
		`)
		if (!resolved[0]) throw new NotFoundException("Support ticket not found")
		return resolved[0]
	}

	async acknowledge(actorId: string, ticketId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canResolveTicket(actor))
			throw new ForbiddenException("Ticket acknowledgment requires administrator access")
		return this.db.transaction(async transaction => {
			const { rows } = await transaction.execute<{ id: string; status: string }>(sql`
				SELECT id::text, status FROM public.support_tickets
				WHERE company_id = ${actor.companyId} AND id = ${ticketId}::bigint
					AND created_by IS DISTINCT FROM ${actor.id}
				FOR UPDATE
			`)
			const ticket = rows[0]
			if (!ticket) throw new NotFoundException("Support ticket not found")
			const { rows: existing } = await transaction.execute<{ id: string }>(sql`
				SELECT entity_id AS id FROM public.audit_logs
				WHERE company_id = ${actor.companyId} AND entity_id = ${ticket.id}
					AND action = 'update' AND module = 'support' AND entity_name = 'Support ticket'
					AND new_values->>'status' = 'acknowledged'
				LIMIT 1
			`)
			if (existing[0]) return existing[0]
			if (ticket.status !== "open") throw new NotFoundException("Open support ticket not found")
			const { rows: acknowledged } = await transaction.execute<{ id: string }>(sql`
				INSERT INTO public.audit_logs
					(company_id, user_id, user_name, action, module, entity_name, entity_id,
					 activity, new_values, created_at)
				VALUES (${actor.companyId}, ${actor.id}, ${actor.name}, 'update', 'support',
					'Support ticket', ${ticket.id}, 'Acknowledged a support ticket',
					'{"status":"acknowledged"}'::jsonb, clock_timestamp() AT TIME ZONE 'UTC')
				RETURNING entity_id AS id
			`)
			if (!acknowledged[0])
				throw new InternalServerErrorException("The support acknowledgment could not be saved")
			return acknowledged[0]
		})
	}

	async updateContacts(actorId: string, input: ContactFields) {
		const actor = await assertPlatformAdministrator(actorId)
		await this.db.execute(sql`
			INSERT INTO public.support_settings (id, channels, hours, escalation, updated_by, updated_at)
			VALUES (1, ${input.channels}, ${input.hours}, ${input.escalation}, ${actor.id}, now())
			ON CONFLICT (id) DO UPDATE SET channels = EXCLUDED.channels, hours = EXCLUDED.hours,
				escalation = EXCLUDED.escalation, updated_by = EXCLUDED.updated_by, updated_at = now()
		`)
		return { saved: true }
	}
}
