import { createHash } from "node:crypto"
import { z } from "zod"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

export const offlineSyncSchema = z
	.object({
		companyId: z.string().trim().min(1).max(200),
		mutationId: z.uuid().transform(value => value.toLowerCase()),
		kind: z.literal("sales-draft"),
		createdAt: z.string().optional(),
		offlineReference: z.string().max(55).optional(),
		/** RON-356 (additive, optional): the phone's device ID, recorded on a number change. */
		deviceId: z.string().trim().min(1).max(64).optional(),
		payload: z.record(z.string(), z.unknown()),
	})
	.strict()
	.superRefine((input, ctx) => {
		if (input.createdAt === undefined && input.offlineReference === undefined) return
		if (!input.createdAt || !input.offlineReference) {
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
	kind: "sales-draft"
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
	kind: "sales-draft",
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
