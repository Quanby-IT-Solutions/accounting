import { readFileSync } from "node:fs"
import type * as NodeFs from "node:fs"

import { capturePostedInvoiceForEis } from "./eis-capture"
import { loadEisCertificationConfig, type EisCertificationConfiguration } from "./eis-config"
import { enqueueEisSubmission, PgEisRepository } from "./eis-repository"
import {
	isStandaloneEisAuthorized,
	STANDALONE_EIS_GATE_CONFIG,
	STANDALONE_EIS_POLICY,
} from "./eis-standalone-policy"
import { CertificationEisTransport } from "./eis-transport"
import type { EisJob, EisRepository, EisTransport } from "./eis-types"
import { EisWorker } from "./eis-worker"

// The production approval policy is deliberately NOT mocked in this file.
jest.mock("node:fs", () => ({
	...jest.requireActual<typeof NodeFs>("node:fs"),
	readFileSync: jest.fn(() => {
		throw new Error("Signing and credential files must stay unopened while gated")
	}),
}))

const job: EisJob = {
	id: "b8d1b910-ccf7-41cd-926f-52a376388e11",
	companyId: "synthetic-company",
	invoiceId: 1,
	documentNo: "BR-000001",
	eventType: "invoice_posted",
	environment: "certification",
	snapshot: { version: 1, profile: "cas-v2.1" },
	payloadHash: "existing-legacy-hash",
	submitId: "20146IT4-20261128-aabbccddeeff",
	submittedAt: "2026-11-28T07:30:00.000Z",
	reconciliationStartedAt: "2026-11-28T07:30:00.000Z",
	status: "awaiting_result",
	action: "inquiry",
	attemptCount: 1,
	retryCount: 0,
	reconcileRequired: true,
	leaseToken: "6f579386-114f-4da4-8820-c842300c912f",
	leaseUntil: "2026-11-28T07:31:30.000Z",
	createdAt: "2026-11-28T07:30:00.000Z",
}

beforeEach(() => jest.clearAllMocks())

it("requires both missing external approvals through an immutable code policy", () => {
	expect(STANDALONE_EIS_POLICY).toEqual({ schemaApproved: false, sandboxAuthorized: false })
	expect(Object.isFrozen(STANDALONE_EIS_POLICY)).toBe(true)
	expect(isStandaloneEisAuthorized()).toBe(false)
})

it("ignores legacy and claimed approval environment flags without loading key or credential material", () => {
	const env: NodeJS.ProcessEnv = {
		BIR_EIS_ENABLED: "true",
		BIR_EIS_ENVIRONMENT: "certification",
		BIR_EIS_ENDPOINTS_CONFIRMED: "true",
		BIR_EIS_CERTIFICATION_DATA_CONFIRMED: "true",
		BIR_EIS_SCHEMA_PROFILE: "cas-v2.1",
		BIR_EIS_COMPANY_ID: "synthetic-company",
		BIR_EIS_ACCREDITATION_ID: "20146IT4",
		BIR_EIS_APPLICATION_ID: "APPTEST1",
		BIR_EIS_APPLICATION_KEY: "synthetic-key",
		BIR_EIS_USER_ID: "synthetic-user",
		BIR_EIS_KEY_ID: "KeyPair1",
		BIR_EIS_PUBLIC_KEY_FILE: "/never-open/synthetic-public.pem",
		BIR_EIS_SIGNING_PRIVATE_KEY_FILE: "/never-open/synthetic-private.pem",
		BIR_STANDALONE_SCHEMA_APPROVAL: "true",
		BIR_STANDALONE_SANDBOX_AUTHORIZATION: "true",
	}
	Object.defineProperty(env, "BIR_EIS_PASSWORD", {
		get: () => {
			throw new Error("Credential must not be read while gated")
		},
	})
	expect(loadEisCertificationConfig(env)).toEqual({
		environment: "certification",
		enabled: true,
		ready: false,
		companyId: "synthetic-company",
		settings: null,
		missingConfig: [...STANDALONE_EIS_GATE_CONFIG],
	})
	expect(readFileSync).not.toHaveBeenCalled()
})

function injectedTransport() {
	const configuration = jest.fn((): EisCertificationConfiguration => ({
		environment: "certification",
		enabled: true,
		ready: true,
		companyId: job.companyId,
		missingConfig: [],
		// No key is needed: approval must be checked before inspecting this injected value.
		settings: {} as NonNullable<EisCertificationConfiguration["settings"]>,
	}))
	const fetcher = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
	const now = jest.fn(() => new Date("2026-11-28T07:30:00Z"))
	return {
		configuration,
		fetcher,
		now,
		transport: new CertificationEisTransport({ configuration, fetch: fetcher, now }),
	}
}

it("cannot allocate a submit ID through injected ready configuration", () => {
	const f = injectedTransport()
	expect(f.transport.createSubmitId({ ...job, submitId: null })).toBeNull()
	expect(f.configuration).not.toHaveBeenCalled()
	expect(f.now).not.toHaveBeenCalled()
	expect(f.fetcher).not.toHaveBeenCalled()
})

it.each(["submit", "inquire"] as const)(
	"cannot %s an old submission even with an existing submit ID and injected ready configuration",
	async action => {
		const f = injectedTransport()
		await expect(f.transport[action](job, new AbortController().signal)).resolves.toEqual({
			kind: "configuration_required",
			code: "EIS_STANDALONE_APPROVAL_REQUIRED",
			ambiguous: false,
		})
		expect(f.configuration).not.toHaveBeenCalled()
		expect(f.fetcher).not.toHaveBeenCalled()
	}
)

it("does not claim, prepare or finish queue work with an injected transport", async () => {
	const repository = {
		claim: jest.fn().mockResolvedValue(job),
		prepareSubmission: jest.fn(),
		finish: jest.fn(),
	} satisfies EisRepository
	const transport = {
		createSubmitId: jest.fn(),
		prepareDocumentUids: jest.fn(),
		submit: jest.fn(),
		inquire: jest.fn(),
	} satisfies EisTransport
	await expect(new EisWorker(repository, transport).process(job.companyId)).resolves.toBe(false)
	for (const method of Object.values(repository)) expect(method).not.toHaveBeenCalled()
	for (const method of Object.values(transport)) expect(method).not.toHaveBeenCalled()
})

it("pauses direct posted-invoice capture before any source SQL", async () => {
	const tx = { execute: jest.fn() }
	await expect(capturePostedInvoiceForEis(tx, job.invoiceId, null)).resolves.toBeNull()
	expect(tx.execute).not.toHaveBeenCalled()
})

it("pauses direct legacy outbox insertion without interpreting or persisting the payload", async () => {
	const tx = { execute: jest.fn() }
	await expect(
		enqueueEisSubmission(tx, {
			companyId: job.companyId,
			invoiceId: job.invoiceId,
			documentNo: job.documentNo,
			snapshot: job.snapshot,
		})
	).resolves.toBeNull()
	expect(tx.execute).not.toHaveBeenCalled()
})

it("keeps all direct repository mutation entrypoints read-only while gated", async () => {
	const tx = { execute: jest.fn() }
	const repository = new PgEisRepository(tx)
	await expect(repository.claim(job.companyId)).resolves.toBeNull()
	await expect(repository.prepareSubmission(job, job.submitId!, [])).resolves.toBe(false)
	await expect(
		repository.finish(job, {
			status: "accepted",
			code: "EIS_ACCEPTED",
			delayMs: null,
			reconcileRequired: false,
			incrementRetry: false,
		})
	).resolves.toBe(false)
	await expect(repository.retry(job.companyId, job.id, "synthetic-actor")).resolves.toBe(false)
	await expect(repository.resumeConfigured(job.companyId)).resolves.toBe(0)
	expect(tx.execute).not.toHaveBeenCalled()
})
