import { constants, createHmac, generateKeyPairSync, privateDecrypt, verify } from "node:crypto"

import {
	EIS_CERTIFICATION_ORIGIN,
	type EisCertificationConfiguration,
	type EisCertificationSettings,
} from "./eis-config"
import { eisDecrypt, eisEncrypt, eisHmac, eisManilaDatetime, eisSignDocument } from "./eis-crypto"
import { buildEisDocuments } from "./eis-payload"
import { CertificationEisTransport } from "./eis-transport"
import type { EisJob } from "./eis-types"

// Test-only module replacement exercises retained legacy mechanics, not standalone approval.
jest.mock("./eis-standalone-policy", () => ({ isStandaloneEisAuthorized: () => true }))
jest.mock("./eis-payload", () => ({ buildEisDocuments: jest.fn() }))

const pair = generateKeyPairSync("rsa", { modulusLength: 2048 })
const now = new Date("2026-11-28T07:30:45Z")
const sessionKey = "1234567890ABCDEFGHIJKLMNOPQRSTUV"
const submitId = "20146IT4-20261128-012345abcdef"
const document = {
	CompInvoiceId: "000010",
	IssueDtm: "20261128",
	EisUniqueId: "2026112820146IT40000000A",
	Amount: 100,
	ItemList: [{ Qty: 1, SalesAmt: 100 }],
}
const settings: EisCertificationSettings = {
	schemaProfile: "cas-v2.1",
	companyId: "synthetic-company",
	reportingScope: { companyId: "synthetic-company", ownBillingOnly: false },
	accreditationId: "20146IT4",
	applicationId: "TESTAPP1",
	applicationKey: "application-test-key",
	userId: "synthetic-test-user",
	password: "synthetic-test-password",
	keyId: "KeyPair1",
	eisPublicKey: pair.publicKey,
	signingPrivateKey: pair.privateKey,
	authPath: "/api/authentication",
	submitPath: "/v2/invoices",
	inquiryPath: "/invoice_result/{submitId}",
	timeoutMs: 20_000,
}
const configuration = (): EisCertificationConfiguration => ({
	environment: "certification",
	enabled: true,
	ready: true,
	missingConfig: [],
	companyId: settings.companyId,
	settings,
})
const job = (values: Partial<EisJob> = {}): EisJob => ({
	id: "83cbe54b-64b8-4774-9ea3-7c9d79c64dfc",
	companyId: settings.companyId,
	invoiceId: 10,
	documentNo: "000010",
	eventType: "invoice_posted",
	environment: "certification",
	snapshot: { version: 1, profile: "cas-v2.1" },
	payloadHash: "synthetic-hash",
	submitId,
	submittedAt: null,
	reconciliationStartedAt: null,
	status: "sending",
	action: "submit",
	attemptCount: 1,
	retryCount: 0,
	reconcileRequired: true,
	leaseToken: "4b854c09-edba-4a3e-b8c5-d6ed5e4475fd",
	leaseUntil: "2026-11-28T07:32:45Z",
	createdAt: now.toISOString(),
	...values,
})
const response = (body: unknown, status = 200, headers?: RequestInit["headers"]) =>
	new Response(JSON.stringify(body), { status, headers })
const identity = () => ({
	accreditationId: settings.accreditationId,
	userId: settings.userId,
	refSubmitId: submitId,
	ackId: "BIR-20261128153045-ABCDE",
})

/** Independent simulated BIR RSA decoding; no auth/submission HTTP requests are made. */
function authenticationResponse(input: string | URL | Request, init?: RequestInit): Response {
	expect(String(input)).toBe(`${EIS_CERTIFICATION_ORIGIN}/api/authentication`)
	const headers = new Headers(init?.headers)
	expect(headers.get("authorization")).toBe(
		eisHmac(settings.applicationKey, "20261128153045", "POST", settings.authPath)
	)
	const request = JSON.parse(String(init?.body))
	const encoded = privateDecrypt(
		{ key: pair.privateKey, padding: constants.RSA_NO_PADDING },
		Buffer.from(request.data, "base64")
	)
	expect(encoded.subarray(0, 2)).toEqual(Buffer.from([0, 2]))
	const separator = encoded.indexOf(0, 2)
	expect(separator).toBeGreaterThanOrEqual(10)
	const auth = JSON.parse(encoded.subarray(separator + 1).toString("utf8"))
	expect(auth.userId).toBe(settings.userId)
	expect(auth.password).toBe(settings.password)
	expect(auth.authKey).toHaveLength(32)
	return response({
		status: "1",
		data: eisEncrypt(
			JSON.stringify({
				accreditationId: settings.accreditationId,
				userId: settings.userId,
				authToken: "A".repeat(32),
				sessionKey,
				tokenExpiry: "2026-11-28T21:30:45",
			}),
			auth.authKey
		),
	})
}

function transport(
	operation: (input: string | URL | Request, init?: RequestInit) => Response | Promise<Response>
) {
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		if (String(input).endsWith(settings.authPath)) return authenticationResponse(input, init)
		return operation(input, init)
	}) as jest.MockedFunction<typeof fetch>
	return {
		fetcher,
		client: new CertificationEisTransport({ configuration, fetch: fetcher, now: () => now }),
	}
}

describe("legacy CAS fixture cryptography (not standalone approval)", () => {
	it("uses Manila time and the published base64 HMAC over the actual path", () => {
		expect(eisManilaDatetime(now)).toBe("20261128153045")
		expect(eisHmac("test-key", "20261128153045", "POST", "/v2/invoices")).toBe(
			`Bearer ${createHmac("sha256", "test-key").update("20261128153045POST/v2/invoices").digest("base64")}`
		)
	})
	it("matches a fixed AES-CBC interoperability vector and rejects invalid key/ciphertext", () => {
		expect(eisEncrypt("BIR interoperability fixture", sessionKey)).toBe(
			"oTG5MJ1A8oEuuI64KPIf+otOYA3H2y985Nde4iqYywo="
		)
		expect(eisDecrypt(eisEncrypt("BIR interoperability fixture", sessionKey), sessionKey)).toBe(
			"BIR interoperability fixture"
		)
		expect(() => eisEncrypt("data", "short")).toThrow("EIS_SESSION_KEY_INVALID")
		expect(() => eisDecrypt("invalid!", sessionKey)).toThrow("EIS_CIPHERTEXT_INVALID")
	})
	it("creates a compact RS256 JWS verified independently with the public key", () => {
		const [header, payload, signature] = eisSignDocument(
			document,
			settings.keyId,
			pair.privateKey
		).split(".")
		expect(JSON.parse(Buffer.from(header!, "base64url").toString())).toEqual({
			alg: "RS256",
			kid: settings.keyId,
		})
		expect(JSON.parse(Buffer.from(payload!, "base64url").toString())).toEqual(document)
		expect(
			verify(
				"RSA-SHA256",
				Buffer.from(`${header}.${payload}`),
				pair.publicKey,
				Buffer.from(signature!, "base64url")
			)
		).toBe(true)
	})
})

describe("legacy CAS transport mechanics (not standalone approval)", () => {
	beforeEach(() => {
		jest.mocked(buildEisDocuments).mockReset().mockReturnValue([document])
	})
	it("performs no network calls when configuration or company binding is missing", async () => {
		const fetcher = jest.fn()
		const client = new CertificationEisTransport({
			configuration: () => ({ ...configuration(), ready: false, settings: null }),
			fetch: fetcher,
		})
		expect(client.createSubmitId(job())).toBeNull()
		expect((await client.submit(job(), new AbortController().signal)).kind).toBe(
			"configuration_required"
		)
		const bound = new CertificationEisTransport({ configuration, fetch: fetcher })
		expect(bound.createSubmitId(job({ companyId: "different-company" }))).toBeNull()
		expect(
			(await bound.inquire(job({ companyId: "different-company" }), new AbortController().signal))
				.code
		).toBe("EIS_COMPANY_ENVIRONMENT_MISMATCH")
		expect(fetcher).not.toHaveBeenCalled()
	})
	it("generates stable-format client IDs without making requests", () => {
		const { client, fetcher } = transport(() => response({}))
		expect(client.createSubmitId(job())).toMatch(/^20146IT4-20261128-[a-f0-9]{12}$/)
		expect(fetcher).not.toHaveBeenCalled()
	})
	it("authenticates and submits signed/encrypted documents but treats the receiving ACK as pending", async () => {
		const { client, fetcher } = transport((input, init) => {
			expect(String(input)).toBe(`${EIS_CERTIFICATION_ORIGIN}/v2/invoices`)
			expect(init?.redirect).toBe("error")
			const headers = new Headers(init?.headers)
			expect(headers.get("authToken")).toBe("A".repeat(32))
			expect(headers.get("authorization")).toBe(
				eisHmac(sessionKey, "20261128153045", "POST", "/v2/invoices")
			)
			const posted = JSON.parse(String(init?.body))
			expect(posted.submitId).toBe(submitId)
			const [head, body, signature] = eisDecrypt(posted.data, sessionKey).split(".")
			expect(
				verify(
					"RSA-SHA256",
					Buffer.from(`${head}.${body}`),
					pair.publicKey,
					Buffer.from(signature!, "base64url")
				)
			).toBe(true)
			expect(JSON.parse(Buffer.from(body!, "base64url").toString())).toEqual(document)
			return response({ status: "1", data: eisEncrypt(JSON.stringify(identity()), sessionKey) })
		})
		expect(await client.submit(job(), new AbortController().signal)).toMatchObject({
			kind: "pending",
			code: "EIS_RECEIVED_AWAITING_PROCESSING",
		})
		expect(fetcher).toHaveBeenCalledTimes(2)
	})
	it("enforces the 100-document wire limit before authentication", async () => {
		const documents = Array.from({ length: 101 }, (_, index) => ({
			...document,
			EisUniqueId: `2026112820146IT4${String(index).padStart(8, "0")}`,
		}))
		const { client, fetcher } = transport((_input, init) => {
			const wireBody = JSON.parse(String(init?.body))
			expect(wireBody.submitId).toBe(submitId)
			const signedDocuments = eisDecrypt(wireBody.data, sessionKey).split(",")
			expect(signedDocuments).toHaveLength(100)
			const sentUids = signedDocuments.map(signed => {
				const payload = signed.split(".")[1]!
				return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).EisUniqueId
			})
			expect(sentUids).toEqual(documents.slice(0, 100).map(item => item.EisUniqueId))
			return response({ status: "1", data: eisEncrypt(JSON.stringify(identity()), sessionKey) })
		})
		jest.mocked(buildEisDocuments).mockReturnValue(documents)
		await expect(client.submit(job(), new AbortController().signal)).resolves.toMatchObject({
			kind: "needs_review",
			code: "EIS_DOCUMENT_COUNT_INVALID",
			ambiguous: false,
		})
		expect(fetcher).not.toHaveBeenCalled()

		jest.mocked(buildEisDocuments).mockReturnValue(documents.slice(0, 100))
		await expect(client.submit(job(), new AbortController().signal)).resolves.toMatchObject({
			kind: "pending",
			code: "EIS_RECEIVED_AWAITING_PROCESSING",
		})
		expect(fetcher).toHaveBeenCalledTimes(2)
	})
	it("checks each outbound JSON line count before authentication or signing", async () => {
		const maxLines = Array.from({ length: 1_000 }, () => ({ Qty: 1, SalesAmt: 1 }))
		const maxDocument = { ...document, ItemList: maxLines }
		const { client, fetcher } = transport((_input, init) => {
			const encrypted = JSON.parse(String(init?.body)).data
			const payload = eisDecrypt(encrypted, sessionKey).split(".")[1]!
			const sent = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
			expect(sent.ItemList).toHaveLength(1_000)
			return response({ status: "1", data: eisEncrypt(JSON.stringify(identity()), sessionKey) })
		})

		jest.mocked(buildEisDocuments).mockReturnValue([
			maxDocument,
			{
				...document,
				EisUniqueId: "2026112820146IT40000000B",
				ItemList: [...maxLines, maxLines[0]],
			},
		])
		await expect(client.submit(job(), new AbortController().signal)).resolves.toMatchObject({
			kind: "needs_review",
			code: "EIS_ITEM_COUNT_INVALID",
			ambiguous: false,
		})
		expect(fetcher).not.toHaveBeenCalled()

		jest.mocked(buildEisDocuments).mockReturnValue([maxDocument])
		await expect(client.submit(job(), new AbortController().signal)).resolves.toMatchObject({
			kind: "pending",
			code: "EIS_RECEIVED_AWAITING_PROCESSING",
		})
		expect(fetcher).toHaveBeenCalledTimes(2)
	})
	it("holds duplicate document identities before authentication", async () => {
		jest.mocked(buildEisDocuments).mockReturnValue([document, { ...document, Amount: 500 }])
		const { client, fetcher } = transport(() => response({}))
		await expect(client.submit(job(), new AbortController().signal)).resolves.toMatchObject({
			kind: "needs_review",
			code: "EIS_DOCUMENT_IDENTITIES_INVALID",
			ambiguous: false,
		})
		expect(fetcher).not.toHaveBeenCalled()
	})
	it.each([
		"2026112720146IT40000000A",
		"20261128OTHERID10000000A",
		"2026112820146IT4000000-A",
		"2026112820146IT40000000",
	])(
		"rejects mismatched or malformed document identity %s before authentication",
		async EisUniqueId => {
			jest.mocked(buildEisDocuments).mockReturnValue([{ ...document, EisUniqueId }])
			const { client, fetcher } = transport(() => response({}))
			await expect(client.submit(job(), new AbortController().signal)).resolves.toMatchObject({
				kind: "needs_review",
				code: "EIS_DOCUMENT_IDENTITIES_INVALID",
			})
			expect(fetcher).not.toHaveBeenCalled()
		}
	)
	it("reconciles a duplicate submit response by querying the original ID until a terminal result", async () => {
		const operation = jest
			.fn<Response, [input: string | URL | Request, init?: RequestInit]>()
			.mockImplementationOnce((input, init) => {
				expect(String(input)).toBe(`${EIS_CERTIFICATION_ORIGIN}${settings.submitPath}`)
				expect(init?.method).toBe("POST")
				expect(JSON.parse(String(init?.body)).submitId).toBe(submitId)
				return response({ status: "0", errorDetails: { errorCode: "E14" } })
			})
			.mockImplementationOnce(() => response({ status: "0", errorDetails: { errorCode: "E16" } }))
			.mockImplementationOnce(() =>
				response({
					status: "1",
					data: {
						...identity(),
						processStatusCode: "01",
						totalCountQuantity: 1,
						successCountQuantity: 1,
						failCountQuantity: 0,
						processedDocuments: [{ invoiceUid: document.EisUniqueId, resultStatusCode: "SUC001" }],
					},
				})
			)
		const { client, fetcher } = transport(operation)
		const signal = new AbortController().signal
		await expect(client.submit(job(), signal)).resolves.toMatchObject({
			kind: "pending",
			code: "EIS_DUPLICATE_SUBMIT_ID",
			ambiguous: true,
		})
		await expect(client.inquire(job({ action: "inquiry" }), signal)).resolves.toMatchObject({
			kind: "pending",
			code: "EIS_RESULT_NOT_AVAILABLE",
			ambiguous: true,
		})
		await expect(client.inquire(job({ action: "inquiry" }), signal)).resolves.toMatchObject({
			kind: "accepted",
			documentResults: [{ invoiceUid: document.EisUniqueId, status: "accepted", code: "SUC001" }],
		})
		expect(fetcher).toHaveBeenCalledTimes(4)
		const inquiryUrl = `${EIS_CERTIFICATION_ORIGIN}/invoice_result/${submitId}`
		expect(operation.mock.calls.slice(1).map(([url, init]) => [String(url), init?.method])).toEqual(
			[
				[inquiryUrl, "GET"],
				[inquiryUrl, "GET"],
			]
		)
	})
	it("accepts only a final, matching success result and reuses an unexpired authentication session", async () => {
		const { client, fetcher } = transport((input, init) => {
			expect(String(input)).toBe(`${EIS_CERTIFICATION_ORIGIN}/invoice_result/${submitId}`)
			expect(init?.method).toBe("GET")
			return response({
				status: "1",
				data: {
					...identity(),
					processStatusCode: "01",
					totalCountQuantity: 1,
					successCountQuantity: 1,
					failCountQuantity: 0,
					processedDocuments: [{ invoiceUid: document.EisUniqueId, resultStatusCode: "SUC001" }],
				},
			})
		})
		expect((await client.inquire(job(), new AbortController().signal)).kind).toBe("accepted")
		expect((await client.inquire(job(), new AbortController().signal)).kind).toBe("accepted")
		expect(fetcher).toHaveBeenCalledTimes(3)
	})
	it.each([
		["wrong submission", { refSubmitId: "20146IT4-20261128-ffffffffffff" }],
		["wrong company application", { accreditationId: "12345678" }],
		[
			"wrong invoice",
			{ processedDocuments: [{ invoiceUid: "different", resultStatusCode: "SUC001" }] },
		],
		["wrong counts", { successCountQuantity: 0 }],
		[
			"unknown result code",
			{
				processedDocuments: [{ invoiceUid: document.EisUniqueId, resultStatusCode: "S001" }],
				successCountQuantity: 0,
				failCountQuantity: 1,
			},
		],
	])("never accepts %s results", async (_name, invalid) => {
		const { client } = transport(() =>
			response({
				status: "1",
				data: {
					...identity(),
					processStatusCode: "01",
					totalCountQuantity: 1,
					successCountQuantity: 1,
					failCountQuantity: 0,
					processedDocuments: [{ invoiceUid: document.EisUniqueId, resultStatusCode: "SUC001" }],
					...invalid,
				},
			})
		)
		expect((await client.inquire(job(), new AbortController().signal)).kind).toBe("needs_review")
	})
	it("handles mixed CAS invoices as multiple signed documents and requires all results", async () => {
		const second = { ...document, EisUniqueId: "2026112820146IT40000000B" }
		jest.mocked(buildEisDocuments).mockReturnValue([document, second])
		const { client } = transport(() =>
			response({
				status: "1",
				data: {
					...identity(),
					processStatusCode: "01",
					totalCountQuantity: 2,
					successCountQuantity: 1,
					failCountQuantity: 1,
					processedDocuments: [
						{ invoiceUid: document.EisUniqueId, resultStatusCode: "SUC001" },
						{ invoiceUid: second.EisUniqueId, resultStatusCode: "SYN004" },
					],
				},
			})
		)
		expect(await client.inquire(job(), new AbortController().signal)).toMatchObject({
			kind: "needs_review",
			code: "EIS_PARTIALLY_ACCEPTED",
			documentResults: [
				{ invoiceUid: document.EisUniqueId, status: "accepted", code: "SUC001" },
				{ invoiceUid: second.EisUniqueId, status: "rejected", code: "SYN004" },
			],
		})
	})
	it("records a definitive rejection only when every document was rejected", async () => {
		const { client } = transport(() =>
			response({
				status: "1",
				data: {
					...identity(),
					processStatusCode: "01",
					totalCountQuantity: 1,
					successCountQuantity: 0,
					failCountQuantity: 1,
					processedDocuments: [{ invoiceUid: document.EisUniqueId, resultStatusCode: "SYN004" }],
				},
			})
		)
		expect(await client.inquire(job(), new AbortController().signal)).toMatchObject({
			kind: "rejected",
			code: "EIS_REJECTED_SYN004",
			documentResults: [{ invoiceUid: document.EisUniqueId, status: "rejected", code: "SYN004" }],
		})
	})
	it("only authorizes resend for an explicit, identity-bound FRS001 result", async () => {
		const { client } = transport(() =>
			response({
				status: "1",
				data: { ...identity(), processStatusCode: "03", failReasonStatusCode: "FRS001" },
			})
		)
		expect(await client.inquire(job(), new AbortController().signal)).toMatchObject({
			kind: "not_found",
			ambiguous: false,
		})
		const missing = transport(() =>
			response(
				{
					status: "0",
					errorDetails: { errorCode: "E15", errorMessage: "sensitive provider message" },
				},
				404
			)
		).client
		expect((await missing.inquire(job(), new AbortController().signal)).kind).toBe("needs_review")
	})
	it("retains uncertainty after a dropped invoice request without exposing errors", async () => {
		const { client } = transport(() => {
			throw new Error("password=do-not-log-this")
		})
		expect(await client.submit(job(), new AbortController().signal)).toEqual({
			kind: "retry",
			code: "EIS_NETWORK_OR_PROTOCOL_ERROR",
			ambiguous: true,
		})
	})
	it("honours Retry-After and never changes the receiving HTTP200 into acceptance", async () => {
		const { client } = transport(() => response({ status: "0" }, 429, { "Retry-After": "90" }))
		expect(await client.submit(job(), new AbortController().signal)).toMatchObject({
			kind: "retry",
			retryAfterMs: 90_000,
			ambiguous: true,
		})
		const received = transport(() => response({ status: "1" })).client
		expect(await received.submit(job(), new AbortController().signal)).toMatchObject({
			kind: "retry",
			code: "EIS_RECEIPT_INVALID",
			ambiguous: true,
		})
	})
	it("does not reuse stable submission IDs under different accreditation credentials", async () => {
		const { client, fetcher } = transport(() => response({}))
		expect(
			(
				await client.submit(
					job({ submitId: "12345678-20261128-012345abcdef" }),
					new AbortController().signal
				)
			).code
		).toBe("EIS_ACCREDITATION_CHANGED")
		expect(fetcher).not.toHaveBeenCalled()
	})
	it("reuses the same mapped EIS IDs after a failed attempt and correlates the final result", async () => {
		const actual = jest.requireActual<{ buildEisDocuments: typeof buildEisDocuments }>(
			"./eis-payload"
		)
		jest.mocked(buildEisDocuments).mockImplementation(actual.buildEisDocuments)
		const source = {
			version: 1,
			profile: "cas-v2.1",
			invoice: {
				id: 25,
				documentNo: "000001",
				transactionDate: now.toISOString(),
				sellerVatRegistrationType: "vat",
				netAmount: "1820.00",
				outputVatAmount: "120.00",
				vatableAmount: "1000.00",
				vatExemptAmount: "200.00",
				zeroRatedAmount: "500.00",
				withholdingTax: "0.00",
			},
			seller: {
				tin: "123-456-789-00000",
				branchCode: "00000",
				registeredName: "Certification Test Seller",
				businessName: "Test Seller",
				email: "seller@example.test",
				address: "Test Address",
				ptuNo: "TEST-PTU",
			},
			buyer: {
				tin: "987-654-321-00000",
				name: "Certification Test Buyer",
				email: "buyer@example.test",
				address: "Test Buyer Address",
			},
			lines: [
				["vatable", "1000.00", "120.00"],
				["vat_exempt", "200.00", "0.00"],
				["zero_rated", "500.00", "0.00"],
			].map(([taxType, revenueAmount, outputVatAmount]) => ({
				description: `Test ${taxType} item`,
				unit: "EA",
				quantity: "1.0000",
				taxType,
				revenueAmount,
				outputVatAmount,
				eisNetBase: revenueAmount,
				eisNetDiscount: "0.00",
				eisDiscountCategory: "regular",
			})),
		}
		const documents = actual.buildEisDocuments(source, settings.accreditationId)
		let submissionCount = 0
		const { client } = transport((_input, init) => {
			if (init?.method === "POST") {
				submissionCount += 1
				const sent = JSON.parse(String(init.body))
				expect(sent.submitId).toBe(submitId)
				const tokens = eisDecrypt(sent.data, sessionKey).split(",")
				expect(tokens).toHaveLength(3)
				expect(
					tokens.map(token => JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()))
				).toEqual(documents)
				if (submissionCount === 1)
					return response({ status: "0", errorDetails: { errorCode: "E03" } })
				return response({ status: "1", data: eisEncrypt(JSON.stringify(identity()), sessionKey) })
			}
			return response({
				status: "1",
				data: {
					...identity(),
					processStatusCode: "01",
					totalCountQuantity: 3,
					successCountQuantity: 3,
					failCountQuantity: 0,
					processedDocuments: [...documents]
						.reverse()
						.map(item => ({ invoiceUid: item.EisUniqueId, resultStatusCode: "SUC001" })),
				},
			})
		})
		const sourceJob = job({ invoiceId: 25, snapshot: source })
		await expect(client.submit(sourceJob, new AbortController().signal)).resolves.toMatchObject({
			kind: "retry",
			code: "EIS_REMOTE_E03",
			ambiguous: false,
		})
		const retryJob = { ...sourceJob, attemptCount: 2, retryCount: 1 }
		expect((await client.submit(retryJob, new AbortController().signal)).kind).toBe("pending")
		expect((await client.inquire(sourceJob, new AbortController().signal)).kind).toBe("accepted")
		expect(submissionCount).toBe(2)
	})
})
