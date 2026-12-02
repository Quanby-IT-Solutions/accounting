import { BadRequestException, ConflictException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { z } from "zod"

export type InvoiceMemoKind = "quantity_return" | "price_reduction"
const requestFields = {
	requestId: z.uuid().nullable(),
	requestHash: z
		.string()
		.regex(/^[a-f0-9]{64}$/)
		.nullable(),
}
const CreditMetadataSchema = z
	.object({
		protocol: z.literal("invoice-credit-v1"),
		requestReason: z.string().optional(),
		memoKind: z.enum(["quantity_return", "price_reduction"]),
		...requestFields,
		humanNotes: z.string().nullable(),
	})
	.strict()
const RefundMetadataSchema = z
	.object({
		protocol: z.literal("invoice-refund-v1"),
		linkedReturnRef: z.string().min(1).nullable().optional(),
		...requestFields,
		reason: z.string(),
		humanNotes: z.string().nullable(),
	})
	.strict()
export type CreditMetadata = z.infer<typeof CreditMetadataSchema>
export type RefundMetadata = z.infer<typeof RefundMetadataSchema>
function decode(value: string | null | undefined, protocol: string): unknown {
	if (!value?.trim().startsWith("{")) return null
	try {
		const parsed = JSON.parse(value)
		return parsed?.protocol === protocol ? parsed : null
	} catch {
		return null
	}
}
export function creditMetadata(notes: string | null | undefined): CreditMetadata {
	const raw = decode(notes, "invoice-credit-v1")
	if (!raw)
		return {
			protocol: "invoice-credit-v1",
			memoKind: "quantity_return",
			requestId: null,
			requestHash: null,
			humanNotes: notes || null,
		}
	const parsed = CreditMetadataSchema.safeParse(raw)
	if (!parsed.success) throw new BadRequestException("The saved credit memo metadata needs review.")
	return parsed.data
}
export function encodeCreditMetadata(metadata: CreditMetadata) {
	return JSON.stringify(CreditMetadataSchema.parse(metadata))
}
export function refundMetadata(reason: string): RefundMetadata | null {
	const raw = decode(reason.replace(/^\[REJECTED\]\s*/i, ""), "invoice-refund-v1")
	if (!raw) return null
	const parsed = RefundMetadataSchema.safeParse(raw)
	if (!parsed.success) throw new BadRequestException("The saved refund metadata needs review.")
	return parsed.data
}
export function encodeRefundMetadata(metadata: RefundMetadata, rejected = false) {
	return `${rejected ? "[REJECTED] " : ""}${JSON.stringify(RefundMetadataSchema.parse(metadata))}`
}
export function humanRefundReason(reason: string) {
	return refundMetadata(reason)?.reason ?? reason.replace(/^\[REJECTED\]\s*/i, "").trim()
}
function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
	if (value && typeof value === "object")
		return `{${Object.entries(value)
			.filter(([, v]) => v !== undefined)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
			.join(",")}}`
	return JSON.stringify(value) ?? "null"
}
export function creditRequestHash(payload: unknown) {
	return createHash("sha256").update(canonical(payload)).digest("hex")
}
export function assertSameCreditRequest(savedHash: string | null, requestedHash: string) {
	if (!savedHash || savedHash !== requestedHash)
		throw new ConflictException(
			"This request ID is already bound to different invoice credit details. Use a new request ID for a new request."
		)
}
