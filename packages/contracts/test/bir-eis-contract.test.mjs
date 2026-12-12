import assert from "node:assert/strict"
import test from "node:test"

import {
	BirEisHealthSchema,
	BirEisIdInputSchema,
	BirEisListInputSchema,
	BirEisSubmissionDetailSchema,
	BirEisSubmissionSchema,
} from "../dist/modules/v1/bir-eis/bir-eis.schema.js"

const id = "e4f156d2-657c-4b01-80a9-b49a8d0a1320"
const time = "2026-11-28T07:30:45.123Z"
const submission = {
	id,
	invoiceId: 42,
	documentNo: "000042",
	environment: "certification",
	status: "awaiting_result",
	attemptCount: 1,
	nextRetryAt: null,
	submitId: "test-submit-id",
	submittedAt: time,
	acceptedAt: null,
	lastError: null,
	createdAt: time,
	updatedAt: time,
	canRetry: false,
}

test("EIS contracts expose certification status without admitting a production environment", () => {
	assert.equal(BirEisSubmissionSchema.parse(submission).status, "awaiting_result")
	assert.equal(BirEisSubmissionSchema.parse(submission).acceptedAt, null)
	assert.equal(
		BirEisSubmissionSchema.safeParse({ ...submission, environment: "production" }).success,
		false
	)
	assert.equal(
		BirEisSubmissionSchema.safeParse({ ...submission, status: "delivered" }).success,
		false
	)
})

test("EIS query and retry inputs cannot select another company or author a submission outcome", () => {
	assert.deepEqual(BirEisListInputSchema.parse({ invoiceId: 42, status: "rejected" }), {
		invoiceId: 42,
		status: "rejected",
	})
	assert.equal(
		BirEisListInputSchema.safeParse({ invoiceId: 42, companyId: "other-company" }).success,
		false
	)
	assert.equal(BirEisListInputSchema.safeParse({ invoiceId: -1 }).success, false)
	assert.deepEqual(BirEisIdInputSchema.parse({ id }), { id })
	for (const extra of [
		{ status: "accepted" },
		{ canRetry: true },
		{ environment: "production" },
		{ actorId: "other-user" },
	]) {
		assert.equal(BirEisIdInputSchema.safeParse({ id, ...extra }).success, false)
	}
})

test("health output and submission records strip undeclared credentials and upstream payloads", () => {
	const health = BirEisHealthSchema.parse({
		integrationStatus: "gated",
		gateReasons: [
			"Approved standalone schema unavailable",
			"Authorized sandbox access unavailable",
		],
		environment: "certification",
		enabled: false,
		ready: false,
		missingConfig: ["BIR_EIS_CERT_APPLICATION_ID"],
		password: "test-private-value",
	})
	assert.equal(health.password, undefined)
	assert.deepEqual(health.missingConfig, ["BIR_EIS_CERT_APPLICATION_ID"])
	const record = BirEisSubmissionSchema.parse({
		...submission,
		rawResponse: { secret: "test-private-value" },
		invoiceSnapshot: { buyer: "private" },
	})
	assert.equal(record.rawResponse, undefined)
	assert.equal(record.invoiceSnapshot, undefined)
})

test("attempt history has explicit operation and HTTP outcome without raw request or response bodies", () => {
	const detail = BirEisSubmissionDetailSchema.parse({
		...submission,
		attempts: [
			{
				id,
				action: "inquiry",
				attemptNo: 1,
				status: "awaiting_result",
				httpStatus: 200,
				startedAt: time,
				completedAt: time,
				error: null,
				resultCode: "EIS_RECEIVED_AWAITING_PROCESSING",
				acknowledgmentId: "BIR-20261128153045-LOCAL",
				acknowledgedAt: time,
				providerRespondedAt: time,
				requestBody: { password: "test-private-value" },
			},
		],
	})
	assert.equal(detail.attempts[0].action, "inquiry")
	assert.equal(detail.attempts[0].requestBody, undefined)
	assert.equal(detail.attempts[0].resultCode, "EIS_RECEIVED_AWAITING_PROCESSING")
	assert.equal(detail.attempts[0].acknowledgmentId, "BIR-20261128153045-LOCAL")
	assert.equal(detail.attempts[0].acknowledgedAt, time)
	assert.equal(detail.attempts[0].providerRespondedAt, time)
	assert.deepEqual(detail.attempts[0].documentResults, [])
	assert.equal(
		detail.status,
		"awaiting_result",
		"HTTP 200 does not change the stored acceptance state"
	)
})

test("partial document outcomes remain distinct from the overall submission state", () => {
	const detail = BirEisSubmissionDetailSchema.parse({
		...submission,
		status: "needs_review",
		attempts: [
			{
				id,
				action: "inquiry",
				attemptNo: 1,
				status: "needs_review",
				httpStatus: 200,
				startedAt: time,
				completedAt: time,
				error: "EIS_PARTIALLY_ACCEPTED",
				documentResults: [
					{ invoiceUid: "VATABLE-UID", status: "accepted", code: "EIS_ACCEPTED" },
					{ invoiceUid: "EXEMPT-UID", status: "rejected", code: "EIS_REJECTED" },
				],
			},
		],
	})
	assert.equal(detail.status, "needs_review")
	assert.deepEqual(
		detail.attempts[0].documentResults.map(result => result.status),
		["accepted", "rejected"]
	)
})

test("standalone health cannot claim ready while the integration is gated", () => {
	const health = {
		environment: "certification",
		enabled: true,
		ready: false,
		integrationStatus: "gated",
		gateReasons: ["Approved schema pending"],
		missingConfig: [],
	}
	assert.equal(BirEisHealthSchema.safeParse(health).success, true)
	for (const changes of [
		{ ready: true },
		{ integrationStatus: "approved" },
		{ gateReasons: [] },
		{ integrationStatus: undefined },
	])
		assert.equal(BirEisHealthSchema.safeParse({ ...health, ...changes }).success, false)
})
