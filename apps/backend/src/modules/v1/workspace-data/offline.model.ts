import { createHash } from "node:crypto"
import { z } from "zod"

import type { AppCapability } from "@repo/contracts"
import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { parseAccountingRecord } from "./accounting-records.model"

export const offlineMutationKinds = ["sales-draft", "schedule", "backup-plan"] as const
export type OfflineMutationKind = (typeof offlineMutationKinds)[number]

export const offlineSyncSchema = z
	.object({
		companyId: z.string().trim().min(1).max(200),
		mutationId: z.uuid().transform(value => value.toLowerCase()),
		kind: z.enum(offlineMutationKinds),
		createdAt: z.string().optional(),
		offlineReference: z.string().max(55).optional(),
		payload: z.record(z.string(), z.unknown()),
	})
	.strict()
	.superRefine((input, ctx) => {
		if (input.createdAt === undefined && input.offlineReference === undefined) return
		if (input.kind !== "sales-draft" || !input.createdAt || !input.offlineReference) {
			ctx.addIssue({
				code: "custom",
				message: "Offline invoice provenance requires a sales draft, creation time and reference.",
			})
			return
		}
		try {
			if (
				formatOfflineInvoiceReference(input.createdAt, input.mutationId) !== input.offlineReference
			)
				throw new Error("Offline reference does not match the draft creation time and ID.")
		} catch {
			ctx.addIssue({
				code: "custom",
				message: "Invalid offline invoice creation time or reference.",
			})
		}
	})

export type OfflineInvoiceMetadata = {
	offlineReference: string
	offlineCreatedAt: string
}

export type OfflineSyncResult = {
	mutationId: string
	kind: OfflineMutationKind
	recordId: string
	referenceNo: string
	syncedAt: string
	offlineReference?: string
	offlineCreatedAt?: string
}

export type OfflineMutationIdentity = {
	userId: string
	companyId: string
	mutationId: string
	requestHash: string
	offlineReference?: string
	offlineCreatedAt?: string
}

export const offlinePermissions: Record<
	OfflineMutationKind,
	{
		route: string
		capability: AppCapability
	}
> = {
	"sales-draft": { route: "/accounting/sales-invoice", capability: "sales.invoice_receipt" },
	"schedule": { route: "/accounting/schedules", capability: "accounting.financial_statements" },
	"backup-plan": {
		route: "/accounting/backup-disaster-recovery",
		capability: "compliance.backup_dr",
	},
}

/** Stable object ordering makes retries independent of JSON property order. */
export function canonicalOfflineJson(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonicalOfflineJson).join(",")}]`
	if (value && typeof value === "object") {
		return `{${Object.entries(value)
			.filter(([, item]) => item !== undefined)
			.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
			.map(([key, item]) => `${JSON.stringify(key)}:${canonicalOfflineJson(item)}`)
			.join(",")}}`
	}
	return JSON.stringify(value) ?? "null"
}

export function offlineRequestHash(
	userId: string,
	companyId: string,
	mutationId: string,
	kind: OfflineMutationKind,
	payload: unknown,
	metadata?: OfflineInvoiceMetadata
) {
	return createHash("sha256")
		.update(
			canonicalOfflineJson({
				version: 1,
				userId,
				companyId,
				mutationId,
				kind,
				payload,
				...(metadata ? { offlineInvoice: metadata } : {}),
			})
		)
		.digest("hex")
}

export function offlineReceiptKey(
	identity: Pick<OfflineMutationIdentity, "userId" | "companyId" | "mutationId">
) {
	return createHash("sha256")
		.update(
			canonicalOfflineJson({
				userId: identity.userId,
				companyId: identity.companyId,
				mutationId: identity.mutationId,
			})
		)
		.digest("hex")
}

export function offlinePlanModule(kind: Exclude<OfflineMutationKind, "sales-draft">) {
	return kind === "schedule" ? "schedules" : "backup-disaster-recovery"
}

export function parseOfflinePlan(
	kind: Exclude<OfflineMutationKind, "sales-draft">,
	input: unknown
) {
	const fields = parseAccountingRecord(offlinePlanModule(kind), input)
	if (fields.id || fields.updatedAt) throw new Error("Offline sync only creates new records.")
	if (kind === "schedule" && !["Draft", "Scheduled"].includes(fields.status ?? "")) {
		throw new Error("Offline schedules must be Draft or Scheduled. Complete or file them online.")
	}
	if (kind === "backup-plan" && fields.status !== "Scheduled") {
		throw new Error("Offline backup plans must be Scheduled. Record execution evidence online.")
	}
	return fields
}

export function offlineLeaseExpiresAt(sessionExpiry: unknown, now = new Date()) {
	const maximum = now.getTime() + 24 * 60 * 60 * 1000
	const expiry =
		sessionExpiry instanceof Date
			? sessionExpiry.getTime()
			: typeof sessionExpiry === "string" || typeof sessionExpiry === "number"
				? new Date(sessionExpiry).getTime()
				: maximum
	if (!Number.isFinite(expiry) || expiry <= now.getTime())
		throw new Error("Your session has expired. Sign in again.")
	return new Date(Math.min(expiry, maximum)).toISOString()
}
