import {
	constants,
	createCipheriv,
	createDecipheriv,
	createHmac,
	generateKeyPairSync,
	privateDecrypt,
	verify,
} from "node:crypto"

import { birCasSalesInvoiceSchema } from "../document-archive/bir-cas-sales-data.schema"
import { EIS_CERTIFICATION_ORIGIN } from "./eis-config"
import { eisPayloadHash } from "./eis-repository"
import { CertificationEisTransport } from "./eis-transport"
import type { EisJob } from "./eis-types"

// A synthetic certification peer is injected into the transport. The release gate
// stays closed and the test does not open a network connection.
jest.mock("./eis-standalone-policy", () => ({ isStandaloneEisAuthorized: () => true }))

const companyId = "synthetic-cas-company"
const invoiceId = 10
const documentNo = "CAS-000010"
const now = new Date("2026-12-09T07:30:45Z")
const accreditationId = "20987654"
const submitId = `${accreditationId}-20261209-012345abcdef`
const sessionKey = "1234567890ABCDEFGHIJKLMNOPQRSTUV"
const authToken = "A".repeat(32)
const acknowledgement = {
	accreditationId,
	userId: "synthetic-certification-user",
	refSubmitId: submitId,
	ackId: "BIR-20261209153045-LOCAL",
	responseDtm: "2026-12-09T15:30:56",
}

function expectedUids(day: string, id: number, classes = [1, 2, 3]) {
	return classes.map(
		taxClass =>
			`${day}${accreditationId}${(id * 4 + taxClass).toString(36).toUpperCase().padStart(8, "0")}`
	)
}

const archive = {
	version: 1,
	receipt: { companyId, documentNo, isDraft: false, isElectronicInvoice: true },
	eisSource: {
		version: 1,
		profile: "issued-invoice-sales-reporting-v1",
		invoice: {
			id: invoiceId,
			companyId,
			documentNo,
			documentType: "sales_invoice",
			transactionDate: now.toISOString(),
			sellerVatRegistrationType: "vat",
			netAmount: "179.50",
			outputVatAmount: "12.00",
			vatableAmount: "100.00",
			vatExemptAmount: "25.00",
			zeroRatedAmount: "42.50",
			withholdingTax: "4.25",
			withholdingTaxAllocation: { vatable: "3.00", zero_rated: "0.75", vat_exempt: "0.50" },
		},
		seller: {
			tin: "123-456-789-00000",
			branchCode: "00000",
			registeredName: "Synthetic Certification Seller",
			businessName: "Synthetic Seller",
			email: "",
			address: "Synthetic Seller Address",
			ptuNo: "TEST-PTU",
		},
		buyer: { name: "Synthetic Buyer", tin: "", email: "", address: "" },
		lines: [
			["vatable", "100.00", "12.00"],
			["vat_exempt", "25.00", "0.00"],
			["zero_rated", "42.50", "0.00"],
		].map(([taxType, revenueAmount, outputVatAmount], index) => ({
			lineNo: index + 1,
			description: `Synthetic line ${index + 1}`,
			unit: "EA",
			quantity: "1.00",
			taxType,
			revenueAmount,
			outputVatAmount,
			eisNetBase: revenueAmount,
			eisNetDiscount: "0.00",
			eisTaxSales: revenueAmount,
		})),
	},
}

const snapshot = {
	version: 2,
	profile: "cas-v2.2",
	archiveDocumentId: "f5214480-6ad3-4ebd-82b1-14653c237c26",
	archive,
}

function encryptReply(body: unknown, secret: string) {
	const key = Buffer.from(secret, "utf8")
	const cipher = createCipheriv("aes-256-cbc", key, key.subarray(0, 16))
	return Buffer.concat([cipher.update(JSON.stringify(body), "utf8"), cipher.final()]).toString(
		"base64"
	)
}

const peer = generateKeyPairSync("rsa", { modulusLength: 2048 })
const signer = generateKeyPairSync("rsa", { modulusLength: 2048 })
const settings = {
	companyId,
	reportingScope: { companyId, ownBillingOnly: false },
	accreditationId,
	schemaProfile: "cas-v2.2" as const,
	applicationId: "SYNTHETIC_APP",
	applicationKey: "synthetic-application-key",
	userId: acknowledgement.userId,
	password: "synthetic-local-password",
	keyId: "SyntheticKey1",
	eisPublicKey: peer.publicKey,
	signingPrivateKey: signer.privateKey,
	authPath: "/api/authentication",
	submitPath: "/api/invoices",
	inquiryPath: "/api/invoice_result/{submitId}",
	timeoutMs: 5_000,
}
const job: EisJob = {
	id: "83cbe54b-64b8-4774-9ea3-7c9d79c64dfc",
	companyId,
	invoiceId,
	documentNo,
	eventType: "invoice_posted",
	environment: "certification",
	snapshot,
	payloadHash: eisPayloadHash(snapshot),
	documentUids: expectedUids("20261209", invoiceId),
	submitId,
	submittedAt: now.toISOString(),
	reconciliationStartedAt: now.toISOString(),
	status: "sending",
	action: "submit",
	attemptCount: 1,
	retryCount: 0,
	reconcileRequired: true,
	leaseToken: "4b854c09-edba-4a3e-b8c5-d6ed5e4475fd",
	leaseUntil: "2026-12-09T07:32:45Z",
	createdAt: now.toISOString(),
}

function createTransport(
	fetcher: typeof fetch,
	certificationId = accreditationId,
	ownBillingOnly = false
) {
	let clock = now.getTime()
	return new CertificationEisTransport({
		configuration: () => ({
			environment: "certification",
			companyId,
			enabled: true,
			ready: true,
			missingConfig: [],
			settings: {
				...settings,
				accreditationId: certificationId,
				reportingScope: { companyId, ownBillingOnly },
			},
		}),
		fetch: fetcher,
		now: () => new Date(clock),
		wait: async delayMs => {
			clock += delayMs
		},
	})
}

function authenticationReply(init?: RequestInit, forceRefresh = false) {
	const { data, forceRefreshToken } = JSON.parse(String(init?.body))
	expect(forceRefreshToken).toBe(forceRefresh)
	const decrypted = privateDecrypt(
		{ key: peer.privateKey, padding: constants.RSA_NO_PADDING },
		Buffer.from(data, "base64")
	)
	const separator = decrypted.indexOf(0, 2)
	expect(decrypted.subarray(0, 2)).toEqual(Buffer.from([0, 2]))
	expect(separator).toBeGreaterThanOrEqual(10)
	const credential = JSON.parse(decrypted.subarray(separator + 1).toString())
	expect(credential).toMatchObject({ userId: settings.userId, password: settings.password })
	expect(credential.authKey).toHaveLength(32)
	return Response.json({
		status: "1",
		data: encryptReply(
			{
				accreditationId,
				userId: settings.userId,
				authToken: forceRefresh ? "B".repeat(32) : authToken,
				sessionKey,
				tokenExpiry: "2026-12-09T21:30:45",
			},
			credential.authKey
		),
	})
}

function submittedDocuments(init?: RequestInit, expectedSubmitId = submitId) {
	const posted = JSON.parse(String(init?.body))
	expect(Object.keys(posted).sort()).toEqual(["data", "submitId"])
	expect(posted.submitId).toBe(expectedSubmitId)
	const key = Buffer.from(sessionKey)
	const decipher = createDecipheriv("aes-256-cbc", key, key.subarray(0, 16))
	const signed = decipher.update(posted.data, "base64", "utf8") + decipher.final("utf8")
	return signed.split(",").map(token => {
		const [header, payload, signature] = token.split(".")
		expect(JSON.parse(Buffer.from(header!, "base64url").toString())).toEqual({
			alg: "RS256",
			kid: settings.keyId,
		})
		expect(
			verify(
				"RSA-SHA256",
				Buffer.from(`${header}.${payload}`),
				signer.publicKey,
				Buffer.from(signature!, "base64url")
			)
		).toBe(true)
		return birCasSalesInvoiceSchema.parse(JSON.parse(Buffer.from(payload!, "base64url").toString()))
	})
}

it("sends separate CAS v2.2 records for all three tax classes and matches each final result", async () => {
	const invoiceUids = [
		`20261209${accreditationId}00000015`,
		`20261209${accreditationId}00000016`,
		`20261209${accreditationId}00000017`,
	]
	const inquiryPath = `/api/invoice_result/${submitId}`
	let inquiries = 0
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(input)).pathname
		if (path === settings.authPath) return authenticationReply(init)
		if (path === settings.submitPath) {
			return Response.json({ status: "1", data: encryptReply(acknowledgement, sessionKey) })
		}
		expect(path).toBe(inquiryPath)
		inquiries += 1
		if (inquiries === 2) {
			return Response.json({ status: "0", errorDetails: { errorCode: "E19" } })
		}
		return Response.json({
			status: "1",
			data: {
				...acknowledgement,
				...(inquiries === 1
					? { processStatusCode: "02" }
					: {
							processStatusCode: "01",
							totalCountQuantity: 3,
							successCountQuantity: 3,
							failCountQuantity: 0,
							processedDocuments: [...invoiceUids].reverse().map(invoiceUid => ({
								invoiceUid,
								resultStatusCode: "SUC001",
							})),
						}),
			},
		})
	})
	const transport = createTransport(fetcher)
	const signal = new AbortController().signal
	expect(transport.prepareDocumentUids({ ...job, documentUids: undefined }, submitId)).toEqual({
		kind: "ready",
		documentUids: invoiceUids,
	})
	expect(fetcher).not.toHaveBeenCalled()
	await expect(transport.submit(job, signal)).resolves.toMatchObject({
		kind: "pending",
		code: "EIS_RECEIVED_AWAITING_PROCESSING",
		remoteReference: acknowledgement.ackId,
		providerRespondedAt: "2026-12-09T07:30:56.000Z",
	})
	const inquiryJob = { ...job, action: "inquiry" as const }
	await expect(transport.inquire(inquiryJob, signal)).resolves.toMatchObject({
		kind: "pending",
		code: "EIS_PROCESSING",
	})
	await expect(transport.inquire(inquiryJob, signal)).resolves.toMatchObject({
		kind: "retry",
		code: "EIS_REMOTE_E19",
		retryAfterMs: 10_000,
		ambiguous: false,
	})
	expect(fetcher).toHaveBeenCalledTimes(4)
	await expect(transport.inquire(inquiryJob, signal)).resolves.toMatchObject({
		kind: "accepted",
		code: "EIS_ACCEPTED",
		remoteReference: acknowledgement.ackId,
		providerRespondedAt: "2026-12-09T07:30:56.000Z",
		documentResults: invoiceUids.map(invoiceUid => ({
			invoiceUid,
			status: "accepted",
			code: "SUC001",
		})),
	})
	expect(fetcher.mock.calls.map(([input, init]) => [String(input), init?.method])).toEqual([
		[`${EIS_CERTIFICATION_ORIGIN}${settings.authPath}`, "POST"],
		[`${EIS_CERTIFICATION_ORIGIN}${settings.submitPath}`, "POST"],
		[`${EIS_CERTIFICATION_ORIGIN}${inquiryPath}`, "GET"],
		[`${EIS_CERTIFICATION_ORIGIN}${inquiryPath}`, "GET"],
		[`${EIS_CERTIFICATION_ORIGIN}${inquiryPath}`, "GET"],
	])
	const expectedTimes = [
		"20261209153045",
		"20261209153055",
		"20261209153105",
		"20261209153115",
		"20261209153125",
	]
	for (const [index, [input, init]] of fetcher.mock.calls.entries()) {
		const headers = new Headers(init?.headers)
		const digest = createHmac("sha256", index === 0 ? settings.applicationKey : sessionKey)
			.update(`${expectedTimes[index]}${init?.method}${new URL(String(input)).pathname}`)
			.digest("base64")
		expect(headers.get("datetime")).toBe(expectedTimes[index])
		expect(headers.get("accreditationId")).toBe(accreditationId)
		expect(headers.get("applicationId")).toBe(settings.applicationId)
		expect(headers.get("authorization")).toBe(`Bearer ${digest}`)
		expect(headers.get("authToken")).toBe(index === 0 ? null : authToken)
		expect(init?.redirect).toBe("error")
		if (init?.method === "GET") expect(init.body).toBeUndefined()
	}
	const documents = submittedDocuments(fetcher.mock.calls[1]?.[1])
	expect(documents).toMatchObject([
		{
			CompInvoiceId: documentNo,
			EisUniqueId: invoiceUids[0],
			TransClass: "01",
			ItemList: [{ NetSales: 100 }],
			VATAmt: 12,
			WithholdIncome: 3,
			NetAmtPay: 109,
		},
		{
			CompInvoiceId: documentNo,
			EisUniqueId: invoiceUids[1],
			TransClass: "02",
			ItemList: [{ NetSales: 42.5 }],
			VATAmt: 0,
			WithholdIncome: 0.75,
			NetAmtPay: 41.75,
		},
		{
			CompInvoiceId: documentNo,
			EisUniqueId: invoiceUids[2],
			TransClass: "03",
			ItemList: [{ NetSales: 25 }],
			VATAmt: 0,
			WithholdIncome: 0.5,
			NetAmtPay: 24.5,
		},
	])
	expect(documents.reduce((total, document) => total + document.WithholdIncome, 0)).toBe(4.25)
	expect(documents.reduce((total, document) => total + document.NetAmtPay, 0)).toBe(175.25)
})

it("recognizes a missing submission only from a matching BIR inquiry result", async () => {
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(input)).pathname
		if (path === settings.authPath) return authenticationReply(init)
		expect(init?.method).toBe("GET")
		expect(path).toBe(`/api/invoice_result/${submitId}`)
		return Response.json({
			status: "1",
			data: { ...acknowledgement, processStatusCode: "03", failReasonStatusCode: "FRS001" },
		})
	})
	await expect(
		createTransport(fetcher).inquire({ ...job, action: "inquiry" }, new AbortController().signal)
	).resolves.toMatchObject({ kind: "not_found", code: "EIS_SUBMIT_NOT_FOUND", ambiguous: false })
	expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "GET"])
})

it("retains mixed validation outcomes from the BIR inquiry example's processDocuments field", async () => {
	const uids = expectedUids("20261209", invoiceId)
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		if (new URL(String(input)).pathname === settings.authPath) return authenticationReply(init)
		return Response.json({
			status: "1",
			data: {
				...acknowledgement,
				processStatusCode: "01",
				totalCountQuantity: 3,
				successCountQuantity: 2,
				failCountQuantity: 1,
				processDocuments: uids.map((invoiceUid, index) => ({
					invoiceUid,
					resultStatusCode: index === 1 ? "ERR005" : "SUC001",
					description: "Synthetic provider description",
				})),
			},
		})
	})
	const result = await createTransport(fetcher).inquire(
		{ ...job, action: "inquiry" },
		new AbortController().signal
	)
	expect(result).toMatchObject({ kind: "needs_review", code: "EIS_PARTIALLY_ACCEPTED" })
	expect(result.documentResults).toEqual([
		{ invoiceUid: uids[0], status: "accepted", code: "SUC001" },
		{ invoiceUid: uids[1], status: "rejected", code: "ERR005" },
		{ invoiceUid: uids[2], status: "accepted", code: "SUC001" },
	])
})

it("allows only explicitly classified ESP own billing under the provider's EIS account", async () => {
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(input)).pathname
		if (path === settings.authPath) return authenticationReply(init)
		expect(path).toBe(settings.submitPath)
		return Response.json({ status: "1", data: encryptReply(acknowledgement, sessionKey) })
	})
	const transport = createTransport(fetcher, accreditationId, true)
	const signal = new AbortController().signal
	expect(transport.createSubmitId(job)).toBeNull()
	await expect(transport.submit(job, signal)).resolves.toMatchObject({
		kind: "needs_review",
		code: "EIS_REPORTING_SCOPE_MISMATCH",
	})
	await expect(
		transport.submit({ ...job, companyId: "onboarded-client" }, signal)
	).resolves.toMatchObject({
		kind: "configuration_required",
		code: "EIS_COMPANY_ENVIRONMENT_MISMATCH",
	})
	expect(fetcher).not.toHaveBeenCalled()
	const ownBilling = { ...snapshot, ownBilling: true }
	await expect(
		transport.submit(
			{ ...job, snapshot: ownBilling, payloadHash: eisPayloadHash(ownBilling) },
			signal
		)
	).resolves.toMatchObject({ kind: "pending" })
	expect(fetcher).toHaveBeenCalledTimes(2)
})

it("refreshes an invalid token and preserves the assigned EIS Unique IDs on retry", async () => {
	const issueInstant = "2026-12-07T16:00:00.000Z"
	const previousInstant = "2026-12-07T15:59:59.999Z"
	function queuedInvoice(id: number, date: string, localDay: string, requestId: string) {
		const invoiceNumber = `CAS-${String(id).padStart(6, "0")}`
		const identifierSuffix = String(id).padStart(12, "0")
		const issued = {
			...snapshot,
			archiveDocumentId: `f5214480-6ad3-4ebd-82b1-${identifierSuffix}`,
			archive: {
				...archive,
				receipt: { ...archive.receipt, documentNo: invoiceNumber },
				eisSource: {
					...archive.eisSource,
					invoice: {
						...archive.eisSource.invoice,
						id,
						documentNo: invoiceNumber,
						transactionDate: date,
					},
				},
			},
		}
		return {
			...job,
			id: `83cbe54b-64b8-4774-9ea3-${identifierSuffix}`,
			invoiceId: id,
			documentNo: invoiceNumber,
			snapshot: issued,
			payloadHash: eisPayloadHash(issued),
			documentUids: expectedUids(localDay, id),
			submitId: requestId,
		}
	}
	let sent = 0
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(input)).pathname
		if (path === settings.authPath) return authenticationReply(init, sent > 0)
		expect(path).toBe(settings.submitPath)
		sent += 1
		expect(new Headers(init?.headers).get("authToken")).toBe(
			sent === 1 ? authToken : "B".repeat(32)
		)
		if (sent === 1) return Response.json({ status: "0", errorDetails: { errorCode: "E03" } })
		const { submitId: refSubmitId } = JSON.parse(String(init?.body))
		return Response.json({
			status: "1",
			data: encryptReply({ ...acknowledgement, refSubmitId }, sessionKey),
		})
	})
	const transport = createTransport(fetcher)
	const signal = new AbortController().signal
	const original = queuedInvoice(invoiceId, issueInstant, "20261208", submitId)
	const adjacent = queuedInvoice(
		invoiceId + 1,
		issueInstant,
		"20261208",
		`${accreditationId}-20261209-012345abcdee`
	)
	const previous = queuedInvoice(
		invoiceId - 1,
		previousInstant,
		"20261207",
		`${accreditationId}-20261209-012345abcded`
	)
	await expect(transport.submit(original, signal)).resolves.toMatchObject({
		kind: "retry",
		code: "EIS_REMOTE_E03",
		ambiguous: false,
	})
	await expect(
		transport.submit({ ...original, attemptCount: 2, retryCount: 1 }, signal)
	).resolves.toMatchObject({ kind: "pending" })
	await expect(transport.submit(adjacent, signal)).resolves.toMatchObject({ kind: "pending" })
	await expect(transport.submit(previous, signal)).resolves.toMatchObject({ kind: "pending" })
	const posts = fetcher.mock.calls
		.filter(([input]) => new URL(String(input)).pathname === settings.submitPath)
		.map(([, init]) => init)
	expect(posts).toHaveLength(4)
	const originalDocuments = submittedDocuments(posts[0])
	expect(submittedDocuments(posts[1])).toEqual(originalDocuments)
	const adjacentDocuments = submittedDocuments(posts[2], adjacent.submitId)
	const previousDocuments = submittedDocuments(posts[3], previous.submitId)
	for (const [documents, date] of [
		[originalDocuments, "20261208"],
		[adjacentDocuments, "20261208"],
		[previousDocuments, "20261207"],
	] as const) {
		expect(documents.map(document => document.TransClass)).toEqual(["01", "02", "03"])
		for (const document of documents) {
			expect(document.IssueDtm).toBe(date)
			expect(document.EisUniqueId).toMatch(new RegExp(`^${date}${accreditationId}[A-Z0-9]{8}$`))
		}
	}
	const sameDayControls = [...originalDocuments, ...adjacentDocuments].map(document =>
		document.EisUniqueId.slice(16)
	)
	expect(new Set(sameDayControls).size).toBe(6)
})

it("sends a Non-VAT seller’s percentage-tax and exempt lines together in class 03 with withholding", async () => {
	const nonVatSnapshot = {
		...snapshot,
		archive: {
			...archive,
			eisSource: {
				...archive.eisSource,
				invoice: {
					...archive.eisSource.invoice,
					sellerVatRegistrationType: "non_vat",
					netAmount: "75.00",
					outputVatAmount: "0.00",
					vatableAmount: "0.00",
					vatExemptAmount: "75.00",
					zeroRatedAmount: "0.00",
					withholdingTax: "2.25",
					withholdingTaxAllocation: null,
				},
				lines: [
					{
						...archive.eisSource.lines[0],
						taxType: "non_vat",
						revenueAmount: "50.00",
						outputVatAmount: "0.00",
						eisNetBase: "50.00",
						eisTaxSales: "50.00",
					},
					archive.eisSource.lines[1],
				],
			},
		},
	}
	const fetcher = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(input)).pathname
		if (path === settings.authPath) return authenticationReply(init)
		expect(path).toBe(settings.submitPath)
		return Response.json({ status: "1", data: encryptReply(acknowledgement, sessionKey) })
	})
	await expect(
		createTransport(fetcher).submit(
			{
				...job,
				snapshot: nonVatSnapshot,
				payloadHash: eisPayloadHash(nonVatSnapshot),
				documentUids: expectedUids("20261209", invoiceId, [3]),
			},
			new AbortController().signal
		)
	).resolves.toMatchObject({ kind: "pending", remoteReference: acknowledgement.ackId })
	expect(fetcher).toHaveBeenCalledTimes(2)
	expect(submittedDocuments(fetcher.mock.calls[1]?.[1])).toMatchObject([
		{
			TransClass: "03",
			SellerInfo: { Type: "1" },
			ItemList: [{ NetSales: 50 }, { NetSales: 25 }],
			TotNetSalesAftDisct: 75,
			VATAmt: 0,
			WithholdIncome: 2.25,
			NetAmtPay: 72.75,
		},
	])
})

it.each<{ reason: string; altered: EisJob; code: string }>([
	{
		reason: "a mismatched document number",
		altered: { ...job, documentNo: "DIFFERENT-000010" },
		code: "EIS_BIR_CAS_SOURCE_REVIEW",
	},
	{
		reason: "a mismatched snapshot checksum",
		altered: { ...job, payloadHash: eisPayloadHash({ not: "this invoice" }) },
		code: "EIS_PAYLOAD_HASH_MISMATCH",
	},
	{
		reason: "a missing durable EIS ID assignment",
		altered: { ...job, documentUids: undefined },
		code: "EIS_DOCUMENT_UID_ASSIGNMENT_MISMATCH",
	},
	{
		reason: "an assigned EIS ID belonging to a different invoice",
		altered: { ...job, documentUids: expectedUids("20261209", invoiceId + 1) },
		code: "EIS_DOCUMENT_UID_ASSIGNMENT_MISMATCH",
	},
])("rejects $reason before authenticating", async ({ altered, code }) => {
	const fetcher = jest.fn(async () => Response.error())
	await expect(
		createTransport(fetcher).submit(altered, new AbortController().signal)
	).resolves.toMatchObject({
		kind: "needs_review",
		code,
		ambiguous: false,
	})
	expect(fetcher).not.toHaveBeenCalled()
})

it.each(["20QNB654", "00QPREVW"])(
	"rejects certification ID %s before authenticating",
	async certificationId => {
		const fetcher = jest.fn(async () => Response.error())
		const input = { ...job, submitId: `${certificationId}-20261209-012345abcdef` }
		await expect(
			createTransport(fetcher, certificationId).submit(input, new AbortController().signal)
		).resolves.toMatchObject({
			kind: "needs_review",
			code: "EIS_BIR_CAS_CERTIFICATION_ID_INVALID",
			ambiguous: false,
		})
		expect(fetcher).not.toHaveBeenCalled()
	}
)
