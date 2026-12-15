import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { isoTimestamp } from "@/common/dates/database-timestamp"
import {
	isPlatformAdministrator,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"

type NoticeKind = "outage" | "suspension" | "transition"
type PublishNotice = { requestId: string; kind: NoticeKind; title: string; body: string }
type Notice = {
	id: string
	kind: NoticeKind
	title: string
	body: string
	active: boolean
	createdAt: Date | string
	acknowledgedAt: Date | string | null
	receiptCount: number | null
}
type Receipt = { acknowledgedAt: Date | string }

const pageSize = 50

function canPublishNotices(actor: CurrentActor) {
	return actor.workspaceRole !== "viewer" && isPlatformAdministrator(actor.id)
}

async function requirePublisher(actorId: string) {
	const actor = await requireCompanyActor(actorId)
	if (!canPublishNotices(actor))
		throw new ForbiddenException("Platform administrator access is required")
	return actor
}

@Injectable()
export class ServiceNoticesService {
	private readonly db = createDBClient()

	async list(actorId: string, beforeId?: string) {
		const actor = await requireCompanyActor(actorId)
		const canPublish = canPublishNotices(actor)
		const active = canPublish ? sql`` : sql`AND n.active`
		const cursor = beforeId ? sql`AND n.id < ${beforeId}::bigint` : sql``
		const receiptCount = canPublish
			? sql`(SELECT count(*)::integer FROM public.service_notice_receipts
				WHERE notice_id = n.id AND company_id = n.company_id)`
			: sql`NULL`
		const { rows } = await this.db.execute<Notice>(sql`
			SELECT n.id::text, n.kind, n.title, n.body, n.active, n.created_at AS "createdAt",
				r.acknowledged_at AS "acknowledgedAt", ${receiptCount} AS "receiptCount"
			FROM public.platform_notices n
			LEFT JOIN public.service_notice_receipts r
				ON r.notice_id = n.id AND r.company_id = n.company_id AND r.user_id = ${actor.id}
			WHERE n.company_id = ${actor.companyId} ${active} ${cursor}
			ORDER BY n.id DESC LIMIT ${pageSize + 1}
		`)
		const entries = rows.slice(0, pageSize).map(notice => ({
			...notice,
			createdAt: isoTimestamp(notice.createdAt),
			acknowledgedAt: notice.acknowledgedAt ? isoTimestamp(notice.acknowledgedAt) : null,
		}))
		return { entries, canPublish, nextCursor: rows.length > pageSize ? entries.at(-1)!.id : null }
	}

	async publish(actorId: string, input: PublishNotice) {
		const actor = await requirePublisher(actorId)
		const { rows } = await this.db.execute<{ id: string }>(sql`
			WITH published AS (
				INSERT INTO public.platform_notices (company_id, request_id, kind, title, body, created_by)
				VALUES (${actor.companyId}, ${input.requestId}::uuid, ${input.kind}, ${input.title}, ${input.body}, ${actor.id})
				ON CONFLICT (company_id, request_id) DO NOTHING
				RETURNING id, kind
			)
			INSERT INTO public.audit_logs
				(company_id, user_id, user_name, action, module, entity_name, entity_id, activity, new_values, created_at)
			SELECT ${actor.companyId}, ${actor.id}, ${actor.name}, 'create', 'service-notices',
				'Service notice', id::text, 'Published an in-app service notice',
				jsonb_build_object('kind', kind, 'active', true), now()
			FROM published RETURNING entity_id AS id
		`)
		if (rows[0]) return rows[0]
		const { rows: prior } = await this.db.execute<{ id: string }>(sql`
			SELECT id::text FROM public.platform_notices
			WHERE company_id = ${actor.companyId} AND request_id = ${input.requestId}::uuid
				AND kind = ${input.kind} AND title = ${input.title} AND body = ${input.body}
				AND created_by = ${actor.id} AND active
		`)
		if (!prior[0]) throw new ConflictException("This publication request is already recorded")
		return prior[0]
	}

	async acknowledge(actorId: string, noticeId: string) {
		const actor = await requireCompanyActor(actorId)
		const { rows } = await this.db.execute<Receipt>(sql`
			INSERT INTO public.service_notice_receipts (notice_id, company_id, user_id)
			SELECT id, company_id, ${actor.id} FROM public.platform_notices
			WHERE id = ${noticeId}::bigint AND company_id = ${actor.companyId} AND active
			FOR SHARE
			ON CONFLICT (notice_id, user_id) DO NOTHING
			RETURNING acknowledged_at AS "acknowledgedAt"
		`)
		if (rows[0]) return { acknowledgedAt: isoTimestamp(rows[0].acknowledgedAt) }
		const { rows: prior } = await this.db.execute<Receipt>(sql`
			SELECT r.acknowledged_at AS "acknowledgedAt"
			FROM public.service_notice_receipts r
			JOIN public.platform_notices n ON n.id = r.notice_id AND n.company_id = r.company_id
			WHERE r.notice_id = ${noticeId}::bigint AND r.company_id = ${actor.companyId}
				AND r.user_id = ${actor.id} AND n.active
		`)
		if (!prior[0]) throw new NotFoundException("Service notice not found")
		return { acknowledgedAt: isoTimestamp(prior[0].acknowledgedAt) }
	}

	async withdraw(actorId: string, noticeId: string) {
		const actor = await requirePublisher(actorId)
		const { rows } = await this.db.execute<{ id: string }>(sql`
			WITH withdrawn AS (
				UPDATE public.platform_notices SET active = false
				WHERE id = ${noticeId}::bigint AND company_id = ${actor.companyId} AND active
				RETURNING id
			)
			INSERT INTO public.audit_logs
				(company_id, user_id, user_name, action, module, entity_name, entity_id,
				 activity, old_values, new_values, created_at)
			SELECT ${actor.companyId}, ${actor.id}, ${actor.name}, 'update', 'service-notices',
				'Service notice', id::text, 'Withdrew an in-app service notice',
				'{"active":true}'::jsonb, '{"active":false}'::jsonb, now()
			FROM withdrawn RETURNING entity_id AS id
		`)
		if (rows[0]) return rows[0]
		const { rows: prior } = await this.db.execute<{ id: string }>(sql`
			SELECT id::text FROM public.platform_notices
			WHERE id = ${noticeId}::bigint AND company_id = ${actor.companyId} AND NOT active
		`)
		if (!prior[0]) throw new NotFoundException("Service notice not found")
		return prior[0]
	}
}
