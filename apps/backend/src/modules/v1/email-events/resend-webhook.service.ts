import { Injectable, Logger, Optional } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { z } from "zod"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { RealtimeBusService } from "@/common/realtime/realtime-bus.service"

/** Audit protocol of a provider event about a buyer invoice email (no schema change). */
export const BUYER_EMAIL_PROVIDER_PROTOCOL = "buyer-invoice-provider-event-v1"

/** Resend event types this app records, and the status each one means. */
export const PROVIDER_EVENT_STATUS = {
	"email.delivered": "delivered",
	"email.delivery_delayed": "delayed",
	"email.opened": "opened",
	"email.clicked": "opened",
	"email.bounced": "bounced",
	"email.complained": "complained",
	"email.failed": "bounced",
} as const

export type ProviderEmailStatus = (typeof PROVIDER_EVENT_STATUS)[keyof typeof PROVIDER_EVENT_STATUS]

const ResendEventSchema = z.object({
	type: z.string().max(100),
	created_at: z.string().max(100).optional(),
	data: z.object({ email_id: z.string().min(1).max(200) }).passthrough(),
})

function rows<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

@Injectable()
export class ResendWebhookService {
	private readonly logger = new Logger(ResendWebhookService.name)
	private readonly db = createDBClient()

	constructor(@Optional() private readonly realtime?: RealtimeBusService) {}

	/**
	 * Records one verified Resend event against the buyer invoice email it belongs to.
	 * Unknown types, other emails (password resets, two-factor codes) and repeats are ignored.
	 */
	async record(payload: unknown, deliveryId: string): Promise<"recorded" | "ignored"> {
		const parsed = ResendEventSchema.safeParse(payload)
		if (!parsed.success) return "ignored"
		const status = PROVIDER_EVENT_STATUS[parsed.data.type as keyof typeof PROVIDER_EVENT_STATUS]
		if (!status) return "ignored"
		const messageId = parsed.data.data.email_id
		const providerTime = Date.parse(parsed.data.created_at ?? "")
		const occurredAt = Number.isFinite(providerTime)
			? new Date(providerTime).toISOString()
			: new Date().toISOString()

		const companyId = await this.db.transaction(async tx => {
			const [attempt] = rows<{
				companyId: string
				branchId: number | null
				eventId: string
				salesInvoiceId: number
			}>(
				await tx.execute(sql`
				SELECT a.company_id AS "companyId", a.branch_id AS "branchId", a.entity_id AS "eventId",
					e.sales_invoice_id AS "salesInvoiceId"
				FROM audit_logs a
				JOIN invoice_delivery_events e ON e.id::text = a.entity_id AND e.company_id = a.company_id
				WHERE a.module = 'sales-invoice' AND a.entity_name = 'invoice_delivery_events'
					AND a.new_values->>'protocol' = 'buyer-invoice-delivery-v1'
					AND a.new_values->>'status' = 'sent'
					AND a.new_values->>'messageId' = ${messageId}
				ORDER BY a.id DESC LIMIT 1
			`)
			)
			if (!attempt) return null
			const [repeat] = rows<{ id: number }>(
				await tx.execute(sql`
				SELECT a.id FROM audit_logs a
				WHERE a.company_id = ${attempt.companyId} AND a.module = 'sales-invoice'
					AND a.entity_name = 'invoice_delivery_events' AND a.entity_id = ${attempt.eventId}
					AND a.new_values->>'protocol' = ${BUYER_EMAIL_PROVIDER_PROTOCOL}
					AND a.new_values->>'deliveryId' = ${deliveryId}
				LIMIT 1
			`)
			)
			if (repeat) return null
			await recordWorkspaceAudit(tx, {
				companyId: attempt.companyId,
				branchId: attempt.branchId,
				userId: null,
				action: "update",
				module: "sales-invoice",
				entityName: "invoice_delivery_events",
				entityId: attempt.eventId,
				activity: `Buyer invoice email ${status} (reported by the email provider)`,
				newValues: {
					protocol: BUYER_EMAIL_PROVIDER_PROTOCOL,
					salesInvoiceId: attempt.salesInvoiceId,
					attemptEventId: Number(attempt.eventId),
					messageId,
					providerEvent: parsed.data.type,
					status,
					deliveryId,
					occurredAt,
				},
			})
			return attempt.companyId
		})
		if (!companyId) return "ignored"
		try {
			this.realtime?.publish({
				companyId,
				moduleKey: "sales-invoices",
				collectionKey: "*",
				updatedAt: new Date().toISOString(),
				actorId: null,
			})
		} catch {
			this.logger.warn("Realtime update after an email provider event failed")
		}
		return "recorded"
	}
}
