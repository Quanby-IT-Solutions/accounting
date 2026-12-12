import { createHash, randomBytes } from "node:crypto"
import { setTimeout as waitFor } from "node:timers/promises"

import {
	BirCasPreviewError,
	buildBirCasTransmissionDocuments,
} from "../document-archive/bir-cas-sales-data"
import {
	EIS_CERTIFICATION_ORIGIN,
	EIS_SCHEMA_PROFILE,
	loadEisCertificationConfig,
	type EisCertificationConfiguration,
	type EisCertificationSettings,
} from "./eis-config"
import {
	eisDecrypt,
	eisEncrypt,
	eisEncryptAuthentication,
	eisHmac,
	eisManilaDatetime,
	eisSignDocument,
} from "./eis-crypto"
import { buildEisDocuments } from "./eis-payload"
import {
	EIS_MAX_DOCUMENTS_PER_TRANSMISSION,
	EIS_MAX_LINE_ITEMS_PER_DOCUMENT,
} from "./eis-payload-limits"
import { isEisSubmissionInReportingScope } from "./eis-reporting-scope"
import { eisPayloadHash } from "./eis-repository"
import { isStandaloneEisAuthorized } from "./eis-standalone-policy"
import type {
	EisDocumentResult,
	EisDocumentUidPreparation,
	EisJob,
	EisTransport,
	EisTransportResult,
} from "./eis-types"

type Json = Record<string, unknown>
type Session = { token: string; key: string; expiry: number; fingerprint: string }
type WireResponse = { status: number; body: Json | null; retryAfterMs?: number }
type Options = {
	configuration?: () => EisCertificationConfiguration
	fetch?: typeof fetch
	now?: () => Date
	wait?: (delayMs: number, signal: AbortSignal) => Promise<void>
}
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const SANDBOX_REQUEST_INTERVAL_MS = 10_000
const ERROR_CODES = new Set([
	"E01",
	"E02",
	"E03",
	"E04",
	"E05",
	"E06",
	"E07",
	"E08",
	"E11",
	"E12",
	"E13",
	"E14",
	"E15",
	"E16",
	"E17",
	"E18",
	"E19",
	"E21",
	"E22",
	"E23",
	"E24",
	"E31",
	"E99",
])
const CONFIGURATION_ERRORS = new Set([
	"E01",
	"E02",
	"E04",
	"E05",
	"E06",
	"E07",
	"E08",
	"E12",
	"E13",
	"E23",
	"E24",
])
const object = (value: unknown): value is Json =>
	Boolean(value && typeof value === "object" && !Array.isArray(value))

function providerDatetime(value: unknown): string | undefined {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value))
		return undefined
	const date = new Date(`${value}+08:00`)
	return Number.isFinite(date.getTime()) && eisManilaDatetime(date) === value.replace(/[-T:]/g, "")
		? date.toISOString()
		: undefined
}

class TransportFailure extends Error {
	constructor(readonly result: EisTransportResult) {
		super(result.code)
	}
}

/** Certification only. No credentials, request bodies or provider messages are logged. */
export class CertificationEisTransport implements EisTransport {
	private readonly configuration: () => EisCertificationConfiguration
	private readonly fetcher: typeof fetch
	private readonly now: () => Date
	private readonly wait: NonNullable<Options["wait"]>
	private nextSandboxRequestAt = 0
	private session: Session | null = null
	private refreshSession = false
	constructor(options: Options = {}) {
		this.configuration = options.configuration ?? loadEisCertificationConfig
		this.fetcher = options.fetch ?? fetch
		this.now = options.now ?? (() => new Date())
		this.wait = options.wait ?? ((delayMs, signal) => waitFor(delayMs, undefined, { signal }))
	}

	createSubmitId(job: EisJob): string | null {
		try {
			const settings = this.settingsForJob(job)
			return `${settings.accreditationId}-${eisManilaDatetime(this.now()).slice(0, 8)}-${randomBytes(6).toString("hex")}`
		} catch (error) {
			if (error instanceof TransportFailure) return null
			throw error
		}
	}

	prepareDocumentUids(job: EisJob, submitId: string): EisDocumentUidPreparation {
		try {
			const { documentUids } = this.payloadForJob(job, submitId)
			return { kind: "ready", documentUids }
		} catch (error) {
			if (error instanceof TransportFailure) {
				const { kind, code } = error.result
				if (kind === "configuration_required" || kind === "needs_review") return { kind, code }
			}
			throw error
		}
	}

	async submit(job: EisJob, signal: AbortSignal): Promise<EisTransportResult> {
		return this.run(job, signal, "submit")
	}
	async inquire(job: EisJob, signal: AbortSignal): Promise<EisTransportResult> {
		return this.run(job, signal, "inquiry")
	}

	private async run(
		job: EisJob,
		signal: AbortSignal,
		action: "submit" | "inquiry"
	): Promise<EisTransportResult> {
		let invoiceRequestStarted = false
		try {
			const { settings, documents, documentUids, submitId } = this.payloadForJob(job, job.submitId)
			const assignedUids = [...(job.documentUids ?? [])].sort()
			if (
				(assignedUids.length > 0 ||
					(action === "submit" && settings.schemaProfile === EIS_SCHEMA_PROFILE)) &&
				(assignedUids.length !== documentUids.length ||
					assignedUids.some((uid, index) => uid !== documentUids[index]))
			) {
				return {
					kind: "needs_review",
					code: "EIS_DOCUMENT_UID_ASSIGNMENT_MISMATCH",
					ambiguous: false,
				}
			}
			const session = await this.authenticate(settings, signal)
			const path =
				action === "submit"
					? settings.submitPath
					: settings.inquiryPath.replace("{submitId}", submitId)
			const body =
				action === "submit"
					? {
							submitId,
							data: eisEncrypt(
								documents
									.map(document =>
										eisSignDocument(document, settings.keyId, settings.signingPrivateKey)
									)
									.join(","),
								session.key
							),
						}
					: undefined
			invoiceRequestStarted = action === "submit"
			const response = await this.request(
				settings,
				action === "submit" ? "POST" : "GET",
				path,
				session.key,
				signal,
				body,
				session.token
			)
			const error = this.responseError(response, action)
			if (error) {
				if (error.code === "EIS_REMOTE_E03") {
					this.session = null
					this.refreshSession = true
				}
				return error
			}
			if (action === "submit") {
				if (typeof response.body?.data !== "string")
					return { kind: "retry", code: "EIS_RECEIPT_INVALID", ambiguous: true }
				let receipt: unknown
				try {
					receipt = JSON.parse(eisDecrypt(response.body.data, session.key))
				} catch {
					return { kind: "retry", code: "EIS_RECEIPT_INVALID", ambiguous: true }
				}
				if (!this.validIdentity(receipt, settings, submitId))
					return { kind: "needs_review", code: "EIS_RECEIPT_IDENTITY_MISMATCH", ambiguous: true }
				return {
					kind: "pending",
					code: "EIS_RECEIVED_AWAITING_PROCESSING",
					remoteReference: receipt.ackId,
					providerRespondedAt: providerDatetime(receipt.responseDtm),
					httpStatus: response.status,
				}
			}
			return this.inquiryResult(
				response.body?.data,
				settings,
				submitId,
				documentUids,
				response.status
			)
		} catch (error) {
			if (error instanceof TransportFailure) return error.result
			return {
				kind: "retry",
				code: "EIS_NETWORK_OR_PROTOCOL_ERROR",
				ambiguous: invoiceRequestStarted || action === "inquiry",
			}
		}
	}

	private settingsForJob(job: EisJob): EisCertificationSettings {
		if (!isStandaloneEisAuthorized())
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_STANDALONE_APPROVAL_REQUIRED",
				ambiguous: false,
			})
		const { enabled, environment, ready, settings } = this.configuration()
		if (!enabled || environment !== "certification" || !ready || !settings)
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_CONFIGURATION_REQUIRED",
				ambiguous: false,
			})
		if (job.companyId !== settings.companyId || job.environment !== "certification")
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_COMPANY_ENVIRONMENT_MISMATCH",
				ambiguous: false,
			})
		if (!isEisSubmissionInReportingScope(settings.reportingScope, job.companyId, job.snapshot))
			throw new TransportFailure({
				kind: "needs_review",
				code: "EIS_REPORTING_SCOPE_MISMATCH",
				ambiguous: false,
			})
		return settings
	}

	private payloadForJob(job: EisJob, submitId: string | null) {
		const settings = this.settingsForJob(job)
		const review = (code: string): never => {
			throw new TransportFailure({ kind: "needs_review", code, ambiguous: false })
		}
		if (!submitId || !/^[A-Za-z0-9]{8}-\d{8}-[a-f0-9]{12}$/.test(submitId))
			return review("EIS_SUBMIT_ID_INVALID")
		if (submitId.slice(0, 8) !== settings.accreditationId)
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_ACCREDITATION_CHANGED",
				ambiguous: false,
			})
		let documents: Json[]
		try {
			documents = this.documentsForJob(job, settings)
		} catch (error) {
			if (error instanceof TransportFailure) throw error
			if (error instanceof BirCasPreviewError) return review(`EIS_${error.code}`)
			if (
				object(error) &&
				typeof error.code === "string" &&
				/^EIS_[A-Z0-9_]{1,100}$/.test(error.code)
			)
				return review(error.code)
			return review("EIS_PAYLOAD_REVIEW_REQUIRED")
		}
		if (!documents.length || documents.length > EIS_MAX_DOCUMENTS_PER_TRANSMISSION)
			return review("EIS_DOCUMENT_COUNT_INVALID")
		const documentUids = documents.map(({ ItemList, EisUniqueId, IssueDtm }) => {
			if (
				!Array.isArray(ItemList) ||
				ItemList.length < 1 ||
				ItemList.length > EIS_MAX_LINE_ITEMS_PER_DOCUMENT
			)
				return review("EIS_ITEM_COUNT_INVALID")
			if (
				typeof IssueDtm !== "string" ||
				!/^\d{8}$/.test(IssueDtm) ||
				typeof EisUniqueId !== "string" ||
				!/^\d{8}[A-Za-z0-9]{16}$/.test(EisUniqueId) ||
				!EisUniqueId.startsWith(`${IssueDtm}${settings.accreditationId}`)
			)
				return review("EIS_DOCUMENT_IDENTITIES_INVALID")
			return EisUniqueId
		})
		if (new Set(documentUids).size !== documentUids.length)
			return review("EIS_DOCUMENT_IDENTITIES_INVALID")
		return { settings, documents, documentUids: documentUids.sort(), submitId }
	}

	private documentsForJob(job: EisJob, settings: EisCertificationSettings): Json[] {
		const { snapshot } = job
		if (snapshot.profile !== settings.schemaProfile)
			throw new TransportFailure({
				kind: "needs_review",
				code: "EIS_PROFILE_INVALID",
				ambiguous: false,
			})
		if (settings.schemaProfile === "cas-v2.1")
			return buildEisDocuments(snapshot, settings.accreditationId)

		const { archive, archiveDocumentId } = snapshot
		if (
			snapshot.version !== 2 ||
			!object(archive) ||
			typeof archiveDocumentId !== "string" ||
			!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(archiveDocumentId)
		)
			throw new TransportFailure({
				kind: "needs_review",
				code: "EIS_ARCHIVE_SCOPE_INVALID",
				ambiguous: false,
			})
		if (eisPayloadHash(snapshot) !== job.payloadHash)
			throw new TransportFailure({
				kind: "needs_review",
				code: "EIS_PAYLOAD_HASH_MISMATCH",
				ambiguous: false,
			})
		return buildBirCasTransmissionDocuments(
			archive,
			{
				companyId: job.companyId,
				invoiceId: job.invoiceId,
				documentNumber: job.documentNo,
				documentId: archiveDocumentId,
			},
			settings.accreditationId
		)
	}

	private validIdentity(
		data: unknown,
		settings: EisCertificationSettings,
		submitId: string
	): data is Json & { ackId: string } {
		return (
			object(data) &&
			data.accreditationId === settings.accreditationId &&
			data.userId === settings.userId &&
			data.refSubmitId === submitId &&
			typeof data.ackId === "string" &&
			/^BIR-[A-Za-z0-9-]{1,120}$/.test(data.ackId)
		)
	}

	private inquiryResult(
		data: unknown,
		settings: EisCertificationSettings,
		submitId: string,
		expected: string[],
		status: number
	): EisTransportResult {
		if (!this.validIdentity(data, settings, submitId))
			return {
				kind: "needs_review",
				code: "EIS_RESULT_IDENTITY_MISMATCH",
				httpStatus: status,
				ambiguous: true,
			}
		const common = {
			remoteReference: data.ackId,
			providerRespondedAt: providerDatetime(data.responseDtm),
			httpStatus: status,
		}
		if (data.processStatusCode === "02")
			return { ...common, kind: "pending", code: "EIS_PROCESSING" }
		if (data.processStatusCode === "03") {
			if (data.failReasonStatusCode === "FRS001")
				return { ...common, kind: "not_found", code: "EIS_SUBMIT_NOT_FOUND", ambiguous: false }
			return {
				...common,
				kind: "needs_review",
				code:
					data.failReasonStatusCode === "FRS002"
						? "EIS_DECRYPTION_FAILED"
						: "EIS_PROCESSING_UNAVAILABLE",
				ambiguous: true,
			}
		}
		if (data.processStatusCode !== "01")
			return { ...common, kind: "needs_review", code: "EIS_RESULT_STATUS_UNKNOWN", ambiguous: true }
		// The BIR guide uses different spellings in its field table and examples.
		const records = data.processedDocuments ?? data.proccessdDocuments ?? data.processDocuments
		if (
			!Array.isArray(records) ||
			records.length !== expected.length ||
			data.totalCountQuantity !== expected.length ||
			!records.every(object)
		)
			return { ...common, kind: "needs_review", code: "EIS_RESULT_COUNT_MISMATCH", ambiguous: true }
		const byUid = new Map(records.map(record => [record.invoiceUid, record]))
		if (byUid.size !== expected.length || expected.some(uid => !byUid.has(uid)))
			return {
				...common,
				kind: "needs_review",
				code: "EIS_RESULT_DOCUMENT_MISMATCH",
				ambiguous: true,
			}
		const codes = expected.map(uid => byUid.get(uid)!.resultStatusCode)
		const successCount = codes.filter(code => code === "SUC001").length
		if (
			data.successCountQuantity !== successCount ||
			data.failCountQuantity !== expected.length - successCount
		)
			return { ...common, kind: "needs_review", code: "EIS_RESULT_COUNT_MISMATCH", ambiguous: true }
		const documentResults = expected.flatMap<EisDocumentResult>(uid => {
			const code = byUid.get(uid)!.resultStatusCode
			if (code === "SUC001") return [{ invoiceUid: uid, status: "accepted" as const, code }]
			if (typeof code === "string" && /^(SYN|ERR)\d{3}$/.test(code))
				return [{ invoiceUid: uid, status: "rejected" as const, code }]
			return []
		})
		if (codes.every(code => code === "SUC001"))
			return { ...common, kind: "accepted", code: "EIS_ACCEPTED", documentResults }
		if (successCount > 0)
			return {
				...common,
				kind: "needs_review",
				code: "EIS_PARTIALLY_ACCEPTED",
				documentResults,
				ambiguous: true,
			}
		const failed = codes.filter(code => code !== "SUC001")
		if (
			failed.some(code => typeof code !== "string" || !/^(SYN|ERR)\d{3}$/.test(code)) ||
			failed.includes("SYN003")
		)
			return {
				...common,
				kind: "needs_review",
				code: "EIS_RESULT_REVIEW_REQUIRED",
				documentResults,
				ambiguous: true,
			}
		return { ...common, kind: "rejected", code: `EIS_REJECTED_${failed[0]}`, documentResults }
	}

	private async authenticate(
		settings: EisCertificationSettings,
		signal: AbortSignal
	): Promise<Session> {
		const fingerprint = createHash("sha256")
			.update(
				JSON.stringify([
					settings.companyId,
					settings.accreditationId,
					settings.applicationId,
					settings.applicationKey,
					settings.userId,
					settings.password,
					settings.keyId,
				])
			)
			.digest("hex")
		if (
			this.session?.fingerprint === fingerprint &&
			this.session.expiry > this.now().getTime() + 60_000
		)
			return this.session
		const temporaryKey = randomBytes(24).toString("base64url")
		const encrypted = eisEncryptAuthentication(
			JSON.stringify({
				userId: settings.userId,
				password: settings.password,
				authKey: temporaryKey,
			}),
			settings.eisPublicKey
		)
		const response = await this.request(
			settings,
			"POST",
			settings.authPath,
			settings.applicationKey,
			signal,
			{ data: encrypted, forceRefreshToken: this.refreshSession }
		)
		const error = this.responseError(response, "authentication")
		if (error) throw new TransportFailure(error)
		let decrypted: unknown
		try {
			if (typeof response.body?.data !== "string") throw new Error("EIS_AUTH_RESPONSE_INVALID")
			decrypted = JSON.parse(eisDecrypt(response.body.data, temporaryKey))
		} catch {
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_AUTH_RESPONSE_INVALID",
				ambiguous: false,
			})
		}
		if (
			!object(decrypted) ||
			decrypted.accreditationId !== settings.accreditationId ||
			decrypted.userId !== settings.userId ||
			typeof decrypted.authToken !== "string" ||
			!/^[A-Z0-9]{32}$/.test(decrypted.authToken) ||
			typeof decrypted.sessionKey !== "string" ||
			!/^[\x20-\x7e]{32}$/.test(decrypted.sessionKey) ||
			typeof decrypted.tokenExpiry !== "string" ||
			!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(decrypted.tokenExpiry)
		)
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_AUTH_RESPONSE_INVALID",
				ambiguous: false,
			})
		const expiry = Date.parse(`${decrypted.tokenExpiry}+08:00`)
		if (!Number.isFinite(expiry) || expiry <= this.now().getTime() + 60_000)
			throw new TransportFailure({
				kind: "configuration_required",
				code: "EIS_TOKEN_EXPIRY_INVALID",
				ambiguous: false,
			})
		this.session = { token: decrypted.authToken, key: decrypted.sessionKey, expiry, fingerprint }
		this.refreshSession = false
		return this.session
	}

	private responseError(
		response: WireResponse,
		action: "submit" | "inquiry" | "authentication"
	): EisTransportResult | null {
		const { status, body, retryAfterMs } = response
		const common = { httpStatus: status, ...(retryAfterMs === undefined ? {} : { retryAfterMs }) }
		if (status === 429 || status >= 500)
			return {
				...common,
				kind: "retry",
				code: status === 429 ? "EIS_RATE_LIMITED" : "EIS_REMOTE_UNAVAILABLE",
				ambiguous: action === "submit",
			}
		if (body?.status === "0") {
			const rawCode = object(body.errorDetails) ? body.errorDetails.errorCode : undefined
			const code = typeof rawCode === "string" && ERROR_CODES.has(rawCode) ? rawCode : "UNKNOWN"
			if (code === "E14" && action === "submit")
				return { ...common, kind: "pending", code: "EIS_DUPLICATE_SUBMIT_ID", ambiguous: true }
			if (code === "E16" && action === "inquiry")
				return { ...common, kind: "pending", code: "EIS_RESULT_NOT_AVAILABLE", ambiguous: true }
			if (code === "E03")
				return { ...common, kind: "retry", code: "EIS_REMOTE_E03", ambiguous: false }
			if (code === "E19")
				return {
					...common,
					kind: "retry",
					code: "EIS_REMOTE_E19",
					retryAfterMs: Math.max(SANDBOX_REQUEST_INTERVAL_MS, retryAfterMs ?? 0),
					ambiguous: action === "submit",
				}
			if (CONFIGURATION_ERRORS.has(code))
				return {
					...common,
					kind: "configuration_required",
					code: `EIS_REMOTE_${code}`,
					ambiguous: false,
				}
			if (code === "E99")
				return { ...common, kind: "retry", code: "EIS_REMOTE_E99", ambiguous: action === "submit" }
			return {
				...common,
				kind: "needs_review",
				code: `EIS_REMOTE_${code}`,
				ambiguous: code === "UNKNOWN" || action === "inquiry",
			}
		}
		if (status === 401 || status === 403 || status === 404)
			return {
				...common,
				kind: "configuration_required",
				code: "EIS_ACCESS_OR_ENDPOINT_INVALID",
				ambiguous: action !== "authentication",
			}
		if (status < 200 || status >= 300 || body?.status !== "1")
			return {
				...common,
				kind: action === "submit" ? "retry" : "needs_review",
				code: "EIS_RESPONSE_INVALID",
				ambiguous: action !== "authentication",
			}
		return null
	}

	private async request(
		settings: EisCertificationSettings,
		method: "POST" | "GET",
		path: string,
		key: string,
		signal: AbortSignal,
		body?: Json,
		token?: string
	): Promise<WireResponse> {
		if (settings.schemaProfile === EIS_SCHEMA_PROFILE) {
			const now = this.now().getTime()
			const requestAt = Math.max(now, this.nextSandboxRequestAt)
			const delay = requestAt - now
			this.nextSandboxRequestAt = requestAt + SANDBOX_REQUEST_INTERVAL_MS
			if (delay > 0) await this.wait(delay, signal)
			signal.throwIfAborted()
			this.nextSandboxRequestAt = Math.max(
				this.nextSandboxRequestAt,
				this.now().getTime() + SANDBOX_REQUEST_INTERVAL_MS
			)
		}
		const datetime = eisManilaDatetime(this.now())
		const response = await this.fetcher(EIS_CERTIFICATION_ORIGIN + path, {
			method,
			redirect: "error",
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				"accreditationId": settings.accreditationId,
				"applicationId": settings.applicationId,
				"authorization": eisHmac(key, datetime, method, path),
				datetime,
				...(token ? { authToken: token } : {}),
			},
			...(body ? { body: JSON.stringify(body) } : {}),
			signal: AbortSignal.any([signal, AbortSignal.timeout(settings.timeoutMs)]),
		})
		const retryHeader = response.headers.get("retry-after")
		let retryAfterMs: number | undefined
		if (retryHeader) {
			const delay = /^\d+$/.test(retryHeader)
				? Number(retryHeader) * 1_000
				: Date.parse(retryHeader) - this.now().getTime()
			if (Number.isFinite(delay)) retryAfterMs = Math.max(1_000, Math.min(86_400_000, delay))
		}
		let parsed: unknown = null
		const reader = response.body?.getReader()
		if (reader) {
			let size = 0
			const chunks: Buffer[] = []
			try {
				for (;;) {
					const part = await reader.read()
					if (part.done) break
					size += part.value.byteLength
					if (size > MAX_RESPONSE_BYTES) {
						await reader.cancel()
						throw new Error("EIS_RESPONSE_LIMIT")
					}
					chunks.push(Buffer.from(part.value))
				}
				try {
					parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"))
				} catch {
					parsed = null
				}
			} finally {
				reader.releaseLock()
			}
		}
		return {
			status: response.status,
			body: object(parsed) ? parsed : null,
			...(retryAfterMs === undefined ? {} : { retryAfterMs }),
		}
	}
}
