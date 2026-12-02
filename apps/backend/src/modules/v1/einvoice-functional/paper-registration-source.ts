import { BadRequestException, ConflictException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { z } from "zod"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"

export function paperStoredTimestamp(value: Date | string | null | undefined) {
	if (!value) return null
	const date = value instanceof Date ? value : new Date(value)
	return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export const PAPER_PROTOCOL = "paper-downtime-registration-v1"
const PaperFactsSchema = z
	.object({
		companyId: z.string().min(1),
		bookletSerial: z.string().min(1).max(40),
		sourceDatePrecision: z.enum(["date", "timestamp"]),
		sourceIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
		issuedAt: z.string(),
		deviceId: z.string().max(64).nullable(),
		customerName: z.string().max(160).nullable(),
		customerTin: z.string().max(40).nullable(),
		humanDetails: z.string().max(500).nullable(),
		vatable: z.string(),
		vat: z.string(),
		exempt: z.string(),
		zeroRated: z.string(),
		total: z.string(),
	})
	.strict()
export type PaperFacts = z.infer<typeof PaperFactsSchema>
export const PaperEnvelopeSchema = z
	.object({
		protocol: z.literal(PAPER_PROTOCOL),
		version: z.literal(1),
		requestHash: z.string().regex(/^[a-f0-9]{64}$/),
		facts: PaperFactsSchema,
		recordedBy: z.object({ userId: z.string(), userName: z.string().nullable() }).strict(),
	})
	.strict()
export const paperHash = (facts: PaperFacts) =>
	createHash("sha256").update(JSON.stringify(facts)).digest("hex")
export const nullablePaperText = (value: unknown) =>
	typeof value === "string" && value.trim() ? value.trim() : null
export function paperMoney(value: unknown): string {
	const source = value === undefined || value === null || value === "" ? "0" : String(value)
	if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(source))
		throw new BadRequestException(
			"Paper invoice amounts must be nonnegative amounts with at most two decimal places."
		)
	const [whole, fraction = ""] = source.split(".")
	return `${BigInt(whole!)}.${fraction.padEnd(2, "0")}`
}
export const paperCents = (value: string) => BigInt(value.replace(".", ""))
export function readPaperEnvelope(details: unknown) {
	if (typeof details !== "string" || !details.trim().startsWith("{")) return null
	let raw: unknown
	try {
		raw = JSON.parse(details)
	} catch {
		if (details.includes("paper-downtime-registration-"))
			throw new ConflictException("The saved paper invoice evidence needs review.")
		return null
	}
	if (
		raw &&
		typeof raw === "object" &&
		"protocol" in raw &&
		typeof raw.protocol === "string" &&
		raw.protocol.startsWith("paper-downtime-registration-") &&
		raw.protocol !== PAPER_PROTOCOL
	)
		throw new ConflictException("The saved paper invoice evidence version needs review.")
	if (!raw || typeof raw !== "object" || !("protocol" in raw) || raw.protocol !== PAPER_PROTOCOL)
		return null
	const parsed = PaperEnvelopeSchema.safeParse(raw)
	if (!parsed.success || paperHash(parsed.data.facts) !== parsed.data.requestHash)
		throw new ConflictException(
			"The saved paper invoice evidence needs review; it was not changed."
		)
	const facts = parsed.data.facts
	try {
		const amounts = [facts.vatable, facts.vat, facts.exempt, facts.zeroRated, facts.total]
		if (
			amounts.some(value => paperMoney(value) !== value) ||
			paperCents(facts.total) <= 0n ||
			amounts.slice(0, 4).reduce((sum, value) => sum + paperCents(value), 0n) !==
				paperCents(facts.total)
		)
			throw new Error("Paper amounts do not reconcile")
	} catch {
		throw new ConflictException("The saved paper invoice amounts need review.")
	}
	const issuedAt = paperStoredTimestamp(facts.issuedAt)
	const date = new Date(`${facts.sourceIssueDate}T00:00:00+08:00`)
	if (
		!issuedAt ||
		issuedAt !== facts.issuedAt ||
		!Number.isFinite(date.getTime()) ||
		philippineDateOnly(date) !== facts.sourceIssueDate ||
		philippineDateOnly(new Date(issuedAt)) !== facts.sourceIssueDate ||
		(facts.sourceDatePrecision === "date" && date.toISOString() !== issuedAt)
	)
		throw new ConflictException("The saved paper invoice source date needs review.")
	return parsed.data
}

export function savedPaperFacts(
	row: Record<string, unknown>,
	requestedPrecision: PaperFacts["sourceDatePrecision"]
): PaperFacts {
	const envelope = readPaperEnvelope(row.details)
	if (
		envelope &&
		(envelope.recordedBy.userId !== row.user_id ||
			envelope.recordedBy.userName !== (row.user_name ?? null))
	)
		throw new ConflictException(
			"The saved paper invoice recorder evidence needs review; it was not changed."
		)
	if (!envelope && requestedPrecision === "date")
		throw new ConflictException(
			"This legacy paper invoice has no recorded date precision. Review its original evidence before retrying; it was not changed."
		)
	const issuedAt = paperStoredTimestamp(row.issued_at as Date | string)
	if (!issuedAt) throw new ConflictException("The saved paper invoice date needs review.")
	const savedMoney = (value: unknown) => {
		try {
			return paperMoney(value)
		} catch {
			throw new ConflictException(
				"The saved paper invoice amounts need review; they were not changed."
			)
		}
	}
	const facts: PaperFacts = {
		companyId: String(row.company_id),
		bookletSerial: String(row.booklet_serial),
		sourceDatePrecision: envelope?.facts.sourceDatePrecision ?? "timestamp",
		sourceIssueDate: envelope?.facts.sourceIssueDate ?? philippineDateOnly(new Date(issuedAt)),
		issuedAt,
		deviceId: nullablePaperText(row.device_id),
		customerName: nullablePaperText(row.customer_name),
		customerTin: nullablePaperText(row.customer_tin),
		humanDetails: envelope ? envelope.facts.humanDetails : nullablePaperText(row.details),
		vatable: savedMoney(row.vatable_amount),
		vat: savedMoney(row.vat_amount),
		exempt: savedMoney(row.exempt_amount),
		zeroRated: savedMoney(row.zero_rated_amount),
		total: savedMoney(row.total_amount),
	}
	if (envelope && paperHash(facts) !== envelope.requestHash)
		throw new ConflictException("The saved paper invoice facts need review; they were not changed.")
	return facts
}

export type SavedPaperSource = Omit<PaperFacts, "sourceDatePrecision" | "sourceIssueDate"> & {
	id: number
	sourceDatePrecision: "date" | "timestamp" | "legacy_unknown"
	sourceIssueDate: string | null
	recordedBy: { userId: string | null; userName: string | null }
	recordedAt: string | null
	sourceHash: string | null
	evidence: "verified_server_envelope" | "legacy_record"
}

/** Stored paper facts only. This does not reconstruct seller identity or create an invoice. */
export function savedPaperSource(row: Record<string, unknown>): SavedPaperSource {
	const id = Number(row.id)
	if (
		!Number.isSafeInteger(id) ||
		id <= 0 ||
		typeof row.company_id !== "string" ||
		!row.company_id.trim() ||
		typeof row.booklet_serial !== "string" ||
		!row.booklet_serial.trim()
	)
		throw new ConflictException("The saved paper invoice source identity needs review.")
	const envelope = readPaperEnvelope(row.details)
	const facts = savedPaperFacts(row, envelope?.facts.sourceDatePrecision ?? "timestamp")
	const recordedAt = paperStoredTimestamp(row.created_at as Date | string | null)
	if (row.created_at && !recordedAt)
		throw new ConflictException("The paper registration timestamp needs review.")
	return {
		...facts,
		id,
		sourceDatePrecision: envelope?.facts.sourceDatePrecision ?? "legacy_unknown",
		sourceIssueDate: envelope?.facts.sourceIssueDate ?? null,
		recordedBy: {
			userId: envelope?.recordedBy.userId ?? nullablePaperText(row.user_id),
			userName: envelope?.recordedBy.userName ?? nullablePaperText(row.user_name),
		},
		recordedAt,
		sourceHash: envelope?.requestHash ?? null,
		evidence: envelope ? "verified_server_envelope" : "legacy_record",
	}
}
