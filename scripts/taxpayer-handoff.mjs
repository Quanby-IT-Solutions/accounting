import {
	constants,
	createCipheriv,
	createDecipheriv,
	createHash,
	createPrivateKey,
	createPublicKey,
	privateDecrypt,
	publicEncrypt,
	randomBytes,
	sign,
	verify,
} from "node:crypto"
import { readFileSync, statSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"

import { verifyTaxpayerExport } from "./taxpayer-export-verify.mjs"

const MAGIC = Buffer.from("QUANBY-TAXPAYER-HANDOFF-1\n")
const RECEIPT_FORMAT = "quanby-taxpayer-handoff-receipt-v1"
const MAX_EXPORT_BYTES = 48 * 1024 * 1024
const MAX_HEADER_BYTES = 8 * 1024
const SIGNATURE_BYTES = 64
const TAG_BYTES = 16
const CHALLENGE_BYTES = 32
const MAX_ENVELOPE_BYTES = MAX_EXPORT_BYTES + MAX_HEADER_BYTES + 256
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const SHA256 = /^[a-f0-9]{64}$/
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/
const OAEP = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }

const hash = bytes => createHash("sha256").update(bytes).digest("hex")
const json = value => Buffer.from(JSON.stringify(value))

function requireFact(condition, reason) {
	if (!condition) throw new Error(reason)
}

export function keyFingerprint(publicKey) {
	const key = createPublicKey(publicKey)
	return hash(key.export({ format: "der", type: "spki" }))
}

function pinKey(pem, algorithm, expected, isPrivate = false) {
	const key = isPrivate ? createPrivateKey(pem) : createPublicKey(pem)
	const publicKey = isPrivate ? createPublicKey(key) : key
	requireFact(key.asymmetricKeyType === algorithm, "wrong-key-algorithm")
	if (algorithm === "rsa") {
		const bits = key.asymmetricKeyDetails?.modulusLength
		requireFact(bits >= 3072 && bits <= 4096, "rsa-key-size-out-of-range")
	}
	const fingerprint = hash(publicKey.export({ format: "der", type: "spki" }))
	requireFact(SHA256.test(expected) && fingerprint === expected, "key-fingerprint-mismatch")
	return key
}

function verifyScope({ companyId, approvalRef, exportSha256 }) {
	requireFact(TOKEN.test(companyId ?? ""), "invalid-company-id")
	requireFact(TOKEN.test(approvalRef ?? ""), "invalid-approval-reference")
	requireFact(SHA256.test(exportSha256 ?? ""), "invalid-export-digest")
}

function decodeBase64(value, length) {
	requireFact(typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value), "invalid-binary-field")
	const bytes = Buffer.from(value, "base64url")
	requireFact(bytes.toString("base64url") === value, "invalid-binary-field")
	if (length !== undefined) requireFact(bytes.length === length, "invalid-binary-field")
	return bytes
}

function timeIsValid(value) {
	return typeof value === "string" && ISO_TIME.test(value) && Number.isFinite(Date.parse(value))
}

export function sealTaxpayerHandoff(exportBytes, scope, keys) {
	verifyScope(scope)
	requireFact(exportBytes.length <= MAX_EXPORT_BYTES, "export-too-large")
	verifyTaxpayerExport(exportBytes, scope.exportSha256, scope.companyId, { requireArchive: true })
	const sender = pinKey(keys.sender, "ed25519", keys.senderFingerprint, true)
	const recipient = pinKey(keys.recipientEncryption, "rsa", keys.recipientEncryptionFingerprint)
	pinKey(keys.recipientSigning, "ed25519", keys.recipientSigningFingerprint)
	requireFact(
		keys.senderFingerprint !== keys.recipientSigningFingerprint,
		"distinct-signers-required"
	)

	const sessionKey = randomBytes(32)
	const challenge = randomBytes(CHALLENGE_BYTES)
	const iv = randomBytes(12)
	const header = json({
		companyId: scope.companyId,
		approvalRef: scope.approvalRef,
		exportSha256: scope.exportSha256,
		sealedAt: new Date().toISOString(),
		senderFingerprint: keys.senderFingerprint,
		recipientEncryptionFingerprint: keys.recipientEncryptionFingerprint,
		recipientSigningFingerprint: keys.recipientSigningFingerprint,
		challengeSha256: hash(challenge),
		iv: iv.toString("base64url"),
		wrappedKey: publicEncrypt({ ...OAEP, key: recipient }, sessionKey).toString("base64url"),
	})
	const headerLength = Buffer.alloc(4)
	headerLength.writeUInt32BE(header.length)
	const cipher = createCipheriv("aes-256-gcm", sessionKey, iv)
	cipher.setAAD(header)
	const body = Buffer.concat([
		MAGIC,
		headerLength,
		header,
		cipher.update(challenge),
		cipher.update(exportBytes),
		cipher.final(),
		cipher.getAuthTag(),
	])
	return Buffer.concat([body, sign(null, body, sender)])
}

function readEnvelope(envelope, scope, keys) {
	verifyScope(scope)
	requireFact(
		envelope.length > MAGIC.length + 4 + TAG_BYTES + SIGNATURE_BYTES + CHALLENGE_BYTES &&
			envelope.length <= MAX_ENVELOPE_BYTES &&
			envelope.subarray(0, MAGIC.length).equals(MAGIC),
		"invalid-envelope"
	)
	const sender = pinKey(keys.sender, "ed25519", keys.senderFingerprint)
	const body = envelope.subarray(0, -SIGNATURE_BYTES)
	requireFact(
		verify(null, body, sender, envelope.subarray(-SIGNATURE_BYTES)),
		"invalid-sender-signature"
	)
	const headerStart = MAGIC.length + 4
	const headerLength = body.readUInt32BE(MAGIC.length)
	const headerEnd = headerStart + headerLength
	requireFact(
		headerLength > 0 &&
			headerLength <= MAX_HEADER_BYTES &&
			headerEnd < body.length - TAG_BYTES - CHALLENGE_BYTES,
		"invalid-envelope-header"
	)
	const headerBytes = body.subarray(headerStart, headerEnd)
	const header = JSON.parse(headerBytes.toString("utf8"))
	requireFact(json(header).equals(headerBytes), "invalid-envelope-header")
	requireFact(
		header.companyId === scope.companyId &&
			header.approvalRef === scope.approvalRef &&
			header.exportSha256 === scope.exportSha256 &&
			header.senderFingerprint === keys.senderFingerprint &&
			SHA256.test(keys.recipientEncryptionFingerprint) &&
			header.recipientEncryptionFingerprint === keys.recipientEncryptionFingerprint &&
			SHA256.test(keys.recipientSigningFingerprint) &&
			header.recipientSigningFingerprint === keys.recipientSigningFingerprint &&
			keys.recipientSigningFingerprint !== keys.senderFingerprint &&
			SHA256.test(header.challengeSha256) &&
			timeIsValid(header.sealedAt),
		"handoff-scope-mismatch"
	)
	return {
		header,
		headerBytes,
		ciphertext: body.subarray(headerEnd, -TAG_BYTES),
		tag: body.subarray(-TAG_BYTES),
	}
}

function receiptFacts(envelope, scope, header, challenge, verifiedAt) {
	return {
		format: RECEIPT_FORMAT,
		companyId: scope.companyId,
		approvalRef: scope.approvalRef,
		exportSha256: scope.exportSha256,
		envelopeSha256: hash(envelope),
		senderFingerprint: header.senderFingerprint,
		recipientEncryptionFingerprint: header.recipientEncryptionFingerprint,
		recipientSigningFingerprint: header.recipientSigningFingerprint,
		challenge,
		verifiedAt,
	}
}

export function openTaxpayerHandoff(envelope, scope, keys) {
	const { header, headerBytes, ciphertext, tag } = readEnvelope(envelope, scope, keys)
	const recipient = pinKey(
		keys.recipientEncryption,
		"rsa",
		keys.recipientEncryptionFingerprint,
		true
	)
	const signer = pinKey(keys.recipientSigning, "ed25519", keys.recipientSigningFingerprint, true)
	const sessionKey = privateDecrypt({ ...OAEP, key: recipient }, decodeBase64(header.wrappedKey))
	const decipher = createDecipheriv("aes-256-gcm", sessionKey, decodeBase64(header.iv, 12))
	decipher.setAAD(headerBytes)
	decipher.setAuthTag(tag)
	const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
	const challenge = plaintext.subarray(0, CHALLENGE_BYTES)
	requireFact(hash(challenge) === header.challengeSha256, "handoff-challenge-mismatch")
	const exportBytes = plaintext.subarray(CHALLENGE_BYTES)
	requireFact(exportBytes.length <= MAX_EXPORT_BYTES, "export-too-large")
	const report = verifyTaxpayerExport(exportBytes, scope.exportSha256, scope.companyId, {
		requireArchive: true,
	})
	const facts = receiptFacts(
		envelope,
		scope,
		header,
		challenge.toString("base64url"),
		new Date().toISOString()
	)
	const signature = sign(null, json(facts), signer).toString("base64url")
	return { exportBytes, receipt: json({ ...facts, signature }), report }
}

export function verifyTaxpayerHandoffReceipt(envelope, receipt, scope, keys) {
	const { header } = readEnvelope(envelope, scope, keys)
	const signer = pinKey(keys.recipientSigning, "ed25519", keys.recipientSigningFingerprint)
	requireFact(receipt.length <= MAX_HEADER_BYTES, "receipt-too-large")
	const received = JSON.parse(receipt.toString("utf8"))
	requireFact(timeIsValid(received.verifiedAt), "invalid-receipt-time")
	const challenge = decodeBase64(received.challenge, CHALLENGE_BYTES)
	requireFact(hash(challenge) === header.challengeSha256, "handoff-challenge-mismatch")
	const signature = decodeBase64(received.signature, SIGNATURE_BYTES)
	const facts = receiptFacts(envelope, scope, header, received.challenge, received.verifiedAt)
	requireFact(
		json({ ...facts, signature: received.signature }).equals(receipt),
		"receipt-scope-mismatch"
	)
	requireFact(verify(null, json(facts), signer, signature), "invalid-recipient-signature")
	const { challenge: _, ...evidence } = facts
	return { receiptVerified: true, ...evidence }
}

function readFile(path, limit) {
	const stat = statSync(path)
	requireFact(stat.isFile() && stat.size <= limit, "invalid-or-oversize-file")
	const bytes = readFileSync(path)
	requireFact(bytes.length <= limit, "invalid-or-oversize-file")
	return bytes
}

function writeNew(path, bytes) {
	writeFileSync(path, bytes, { flag: "wx", mode: 0o600 })
}

const scopeFlags = ["company-id", "approval-ref", "export-sha256"]
const keyFlags = [
	"sender-key",
	"sender-fingerprint",
	"recipient-encryption-fingerprint",
	"recipient-signing-key",
	"recipient-signing-fingerprint",
]
const commands = {
	"fingerprint": ["public-key"],
	"seal": [...scopeFlags, ...keyFlags, "recipient-encryption-key", "export", "envelope"],
	"open": [...scopeFlags, ...keyFlags, "recipient-encryption-key", "envelope", "export", "receipt"],
	"verify-receipt": [...scopeFlags, ...keyFlags, "envelope", "receipt"],
}

function main([command, ...args]) {
	requireFact(Object.hasOwn(commands, command), "use-fingerprint-seal-open-or-verify-receipt")
	const options = Object.fromEntries(commands[command].map(key => [key, { type: "string" }]))
	const { values } = parseArgs({ args, options })
	requireFact(
		commands[command].every(key => values[key]),
		"missing-required-option"
	)
	const pem = key => readFile(values[key], MAX_HEADER_BYTES)
	if (command === "fingerprint") return { fingerprint: keyFingerprint(pem("public-key")) }
	const scope = {
		companyId: values["company-id"],
		approvalRef: values["approval-ref"],
		exportSha256: values["export-sha256"],
	}
	const keys = {
		sender: pem("sender-key"),
		senderFingerprint: values["sender-fingerprint"],
		recipientEncryption: values["recipient-encryption-key"]
			? pem("recipient-encryption-key")
			: undefined,
		recipientEncryptionFingerprint: values["recipient-encryption-fingerprint"],
		recipientSigning: pem("recipient-signing-key"),
		recipientSigningFingerprint: values["recipient-signing-fingerprint"],
	}
	if (command === "seal") {
		const envelope = sealTaxpayerHandoff(readFile(values.export, MAX_EXPORT_BYTES), scope, keys)
		writeNew(values.envelope, envelope)
		return { sealed: true, ...scope, envelopeSha256: hash(envelope) }
	}
	const envelope = readFile(values.envelope, MAX_ENVELOPE_BYTES)
	if (command === "open") {
		const { exportBytes, receipt, report } = openTaxpayerHandoff(envelope, scope, keys)
		writeNew(values.export, exportBytes)
		writeNew(values.receipt, receipt)
		return { receivedAndVerified: true, ...scope, ...report, envelopeSha256: hash(envelope) }
	}
	return verifyTaxpayerHandoffReceipt(
		envelope,
		readFile(values.receipt, MAX_HEADER_BYTES),
		scope,
		keys
	)
}

if (import.meta.main) {
	try {
		console.log(JSON.stringify(main(process.argv.slice(2)), null, 2))
	} catch (error) {
		process.exitCode = 1
		const reason =
			error instanceof Error && /^[a-z]+(?:-[a-z0-9]+)+$/.test(error.message)
				? error.message
				: "handoff-file-or-key-error"
		console.log(JSON.stringify({ valid: false, error: reason }))
	}
}
