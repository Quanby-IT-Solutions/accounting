import { createHash } from "node:crypto"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import {
	canonicalOfflineJson,
	offlineLeaseExpiresAt,
	offlineReceiptKey,
	offlineRequestHash,
	offlineSyncSchema,
} from "./offline.model"

describe("offline operation identity and safety", () => {
	const mutationId = "b8d1b910-ccf7-41cd-926f-52a376388e11"
	const createdAt = "2026-11-28T07:30:45.123Z"
	const offlineReference = formatOfflineInvoiceReference(createdAt, mutationId)
	const draft = { customerId: 1 }

	it("canonicalizes nested property order without changing array order", () => {
		expect(canonicalOfflineJson({ z: [{ b: 2, a: 1 }], a: "x" })).toBe(
			canonicalOfflineJson({ a: "x", z: [{ a: 1, b: 2 }] })
		)
		expect(canonicalOfflineJson([1, 2])).not.toBe(canonicalOfflineJson([2, 1]))
	})

	it("binds the operation hash to user, company, UUID and full payload", () => {
		const hash = (user = "u", company = "c", id = mutationId, data = draft) =>
			offlineRequestHash(user, company, id, "sales-draft", data)
		const original = hash()
		expect(original).toMatch(/^[a-f0-9]{64}$/)
		expect(hash("other")).not.toBe(original)
		expect(hash("u", "other")).not.toBe(original)
		expect(hash("u", "c", "different")).not.toBe(original)
		expect(hash("u", "c", mutationId, { customerId: 2 })).not.toBe(original)
	})

	it("uses one receipt key across kinds, scoped to the company and user", () => {
		const key = offlineReceiptKey({ userId: "u", companyId: "c", mutationId })
		expect(key).toBe(offlineReceiptKey({ companyId: "c", mutationId, userId: "u" }))
		expect(key).not.toBe(offlineReceiptKey({ userId: "other", companyId: "c", mutationId }))
		expect(key).not.toBe(offlineReceiptKey({ userId: "u", companyId: "other", mutationId }))
	})

	it("keeps the legacy request hash byte-compatible and binds new capture metadata separately", () => {
		const legacy = createHash("sha256")
			.update(
				canonicalOfflineJson({
					version: 1,
					userId: "u",
					companyId: "c",
					mutationId,
					kind: "sales-draft",
					payload: draft,
				})
			)
			.digest("hex")
		expect(offlineRequestHash("u", "c", mutationId, "sales-draft", draft)).toBe(legacy)
		const metadata = { offlineReference, offlineCreatedAt: createdAt }
		const stamped = offlineRequestHash("u", "c", mutationId, "sales-draft", draft, metadata)
		expect(stamped).not.toBe(legacy)
		expect(
			offlineRequestHash("u", "c", mutationId, "sales-draft", draft, {
				...metadata,
				offlineCreatedAt: "2026-11-28T07:30:45.124Z",
			})
		).not.toBe(stamped)
		expect(
			offlineRequestHash("u", "c", mutationId, "sales-draft", draft, {
				...metadata,
				offlineReference: `${offlineReference}0`,
			})
		).not.toBe(stamped)
	})

	it("accepts matching sales-only capture provenance without upgrading legacy envelopes", () => {
		const envelope = { companyId: "c", mutationId, kind: "sales-draft", payload: {} }
		expect(offlineSyncSchema.parse(envelope)).not.toHaveProperty("createdAt")
		expect(offlineSyncSchema.parse({ ...envelope, createdAt, offlineReference })).toEqual({
			...envelope,
			createdAt,
			offlineReference,
		})
	})

	it.each([
		{ createdAt },
		{ offlineReference },
		{ createdAt, offlineReference: "OFF-20261128-153045123-00000000000040008000000000000000" },
		{ createdAt: "2026-11-28T07:30:45Z", offlineReference },
		{ createdAt, offlineReference, kind: "schedule" },
		{ createdAt, offlineReference, kind: "backup-plan" },
	])("rejects incomplete, conflicting, or non-sales capture provenance %j", metadata => {
		expect(
			offlineSyncSchema.safeParse({
				companyId: "c",
				mutationId,
				kind: "sales-draft",
				payload: {},
				...metadata,
			}).success
		).toBe(false)
	})

	it("limits offline session leases to the current session or 24 hours", () => {
		const now = new Date("2026-10-17T01:00:00.000Z")
		expect(offlineLeaseExpiresAt("2026-10-17T03:00:00.000Z", now)).toBe("2026-10-17T03:00:00.000Z")
		expect(offlineLeaseExpiresAt("2026-11-01T00:00:00.000Z", now)).toBe("2026-10-18T01:00:00.000Z")
		expect(() => offlineLeaseExpiresAt("2026-10-17T00:00:00.000Z", now)).toThrow("expired")
		expect(() => offlineLeaseExpiresAt("invalid", now)).toThrow("expired")
	})

	it("accepts only known create operation kinds and UUIDs", () => {
		expect(
			offlineSyncSchema.parse({
				companyId: "c",
				mutationId: mutationId.toUpperCase(),
				kind: "sales-draft",
				payload: draft,
			}).mutationId
		).toBe(mutationId)
		expect(() =>
			offlineSyncSchema.parse({
				companyId: "c",
				mutationId: "arbitrary",
				kind: "sales-draft",
				payload: draft,
			})
		).toThrow()
		expect(() =>
			offlineSyncSchema.parse({ companyId: "c", mutationId, kind: "payment", payload: {} })
		).toThrow()
	})
})
