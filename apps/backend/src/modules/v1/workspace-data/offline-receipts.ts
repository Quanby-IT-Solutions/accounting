import { ConflictException, InternalServerErrorException } from "@nestjs/common"
import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"
import type { DBClient } from "@repo/db/client"
import { gamPageCollections } from "@repo/db/schema"

import {
	offlineReceiptKey,
	type OfflineMutationIdentity,
	type OfflineSyncResult,
} from "./offline.model"

type Transaction = Parameters<Parameters<DBClient["transaction"]>[0]>[0]
export const OFFLINE_RECEIPT_MODULE = "offline-sync-receipts"

const receiptSchema = z.object({
	version: z.literal(1),
	requestHash: z.string().regex(/^[a-f0-9]{64}$/),
	result: z
		.object({
			mutationId: z.uuid(),
			kind: z.enum(["sales-draft", "schedule", "backup-plan"]),
			recordId: z.string().min(1),
			referenceNo: z.string().min(1),
			syncedAt: z.iso.datetime(),
			offlineReference: z.string().max(55).optional(),
			offlineCreatedAt: z.string().optional(),
		})
		.superRefine((result, ctx) => {
			if (result.offlineReference === undefined && result.offlineCreatedAt === undefined) return
			try {
				if (
					result.kind !== "sales-draft" ||
					!result.offlineCreatedAt ||
					formatOfflineInvoiceReference(result.offlineCreatedAt, result.mutationId) !==
						result.offlineReference
				)
					throw new Error("Invalid offline invoice provenance.")
			} catch {
				ctx.addIssue({ code: "custom", message: "Invalid offline invoice provenance." })
			}
		}),
})

export async function findOfflineReceipt(
	db: DBClient | Transaction,
	identity: OfflineMutationIdentity
) {
	const [row] = await db
		.select({ payload: gamPageCollections.payload })
		.from(gamPageCollections)
		.where(
			and(
				eq(gamPageCollections.moduleKey, OFFLINE_RECEIPT_MODULE),
				eq(gamPageCollections.collectionKey, offlineReceiptKey(identity))
			)
		)
		.limit(1)
	if (!row) return null
	const receipt = receiptSchema.safeParse(row.payload)
	if (!receipt.success)
		throw new InternalServerErrorException("The offline sync receipt could not be verified.")
	if (
		receipt.data.result.kind !== "sales-draft" ||
		receipt.data.requestHash !== identity.requestHash
	) {
		throw new ConflictException(
			"This offline operation was already used with different details. Keep the original operation or create a new draft."
		)
	}
	return { ...receipt.data.result, kind: "sales-draft" as const }
}

/** Must be called inside the transaction creating the business record. */
export async function writeOfflineReceipt(
	tx: Transaction,
	identity: OfflineMutationIdentity,
	result: OfflineSyncResult
) {
	await tx.insert(gamPageCollections).values({
		moduleKey: OFFLINE_RECEIPT_MODULE,
		collectionKey: offlineReceiptKey(identity),
		payload: { version: 1, requestHash: identity.requestHash, result },
		updatedBy: identity.userId,
	})
	return result
}
