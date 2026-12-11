import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	keyFingerprint,
	openTaxpayerHandoff,
	sealTaxpayerHandoff,
	verifyTaxpayerHandoffReceipt,
} from "../taxpayer-handoff.mjs"

const script = fileURLToPath(new URL("../taxpayer-handoff.mjs", import.meta.url))
const hash = data => createHash("sha256").update(data).digest("hex")
const encoding = {
	privateKeyEncoding: { type: "pkcs8", format: "pem" },
	publicKeyEncoding: { type: "spki", format: "pem" },
}
const sender = generateKeyPairSync("ed25519", encoding)
const recipientSigning = generateKeyPairSync("ed25519", encoding)
const unrelated = generateKeyPairSync("ed25519", encoding)
const recipientEncryption = generateKeyPairSync("rsa", { ...encoding, modulusLength: 3072 })
const fingerprints = {
	senderFingerprint: keyFingerprint(sender.publicKey),
	recipientEncryptionFingerprint: keyFingerprint(recipientEncryption.publicKey),
	recipientSigningFingerprint: keyFingerprint(recipientSigning.publicKey),
}
const senderKeys = {
	...fingerprints,
	sender: sender.privateKey,
	recipientEncryption: recipientEncryption.publicKey,
	recipientSigning: recipientSigning.publicKey,
}
const receivingKeys = {
	...fingerprints,
	sender: sender.publicKey,
	recipientEncryption: recipientEncryption.privateKey,
	recipientSigning: recipientSigning.privateKey,
}
const reviewKeys = {
	...fingerprints,
	sender: sender.publicKey,
	recipientSigning: recipientSigning.publicKey,
}

function sample({ recordsOnly = false } = {}) {
	const pdf = Buffer.from("%PDF-1.7\nSynthetic fixture\n")
	const pdfs = recordsOnly
		? []
		: [{ byteSize: pdf.length, sha256: hash(pdf), base64: pdf.toString("base64") }]
	const arrays = {
		invoices: '[{"id":1,"buyer":"Private fixture buyer","amount":90071992547409.90}]',
		pdfs: JSON.stringify(pdfs),
	}
	const manifest = {
		format: "quanby-taxpayer-invoice-export",
		version: 1,
		companyId: "fixture-taxpayer",
		...(recordsOnly ? { mode: "records", pdfEvidenceIncluded: false } : {}),
		sections: Object.entries(arrays).map(([name, data]) => ({
			name,
			count: name === "pdfs" ? pdfs.length : 1,
			byteSize: Buffer.byteLength(data),
			sha256: hash(data),
		})),
	}
	const bytes = Buffer.from(
		`{"manifest":${JSON.stringify(manifest)},"data":{"invoices":${arrays.invoices},"pdfs":${arrays.pdfs}}}\n`
	)
	return {
		bytes,
		scope: { companyId: manifest.companyId, approvalRef: "APPROVAL-01", exportSha256: hash(bytes) },
	}
}

test("decrypts exact audited export bytes and verifies an independently signed and bound receipt", () => {
	const { bytes, scope } = sample()
	const envelope = sealTaxpayerHandoff(bytes, scope, senderKeys)
	assert.equal(envelope.includes("Private fixture buyer"), false)
	assert.notDeepEqual(sealTaxpayerHandoff(bytes, scope, senderKeys), envelope)
	const opened = openTaxpayerHandoff(envelope, scope, receivingKeys)
	assert.deepEqual(opened.exportBytes, bytes)
	assert.equal(opened.report.pdfs, 1)
	const receipt = verifyTaxpayerHandoffReceipt(envelope, opened.receipt, scope, reviewKeys)
	assert.equal(receipt.receiptVerified, true)
	assert.equal(receipt.exportSha256, scope.exportSha256)
	assert.equal(receipt.envelopeSha256, hash(envelope))
	assert.equal(receipt.recipientSigningFingerprint, fingerprints.recipientSigningFingerprint)
	assert.equal(Object.hasOwn(receipt, "challenge"), false)
})

test("rejects mismatched audit scope, changed bytes, and an unexpected sender or recipient key", () => {
	const { bytes, scope } = sample()
	assert.throws(
		() => sealTaxpayerHandoff(bytes, { ...scope, companyId: "other" }, senderKeys),
		/export-company-mismatch/
	)
	assert.throws(
		() => sealTaxpayerHandoff(bytes, { ...scope, exportSha256: "0".repeat(64) }, senderKeys),
		/export-digest-mismatch/
	)
	const envelope = sealTaxpayerHandoff(bytes, scope, senderKeys)
	assert.throws(
		() => openTaxpayerHandoff(envelope, { ...scope, approvalRef: "other" }, receivingKeys),
		/handoff-scope-mismatch/
	)
	const altered = Buffer.from(envelope)
	altered[altered.length - 90] ^= 1
	assert.throws(
		() => openTaxpayerHandoff(altered, scope, receivingKeys),
		/invalid-sender-signature/
	)
	assert.throws(
		() => openTaxpayerHandoff(envelope, scope, { ...receivingKeys, sender: unrelated.publicKey }),
		/key-fingerprint-mismatch/
	)
	assert.throws(
		() =>
			openTaxpayerHandoff(envelope, scope, {
				...receivingKeys,
				recipientSigning: unrelated.privateKey,
			}),
		/key-fingerprint-mismatch/
	)
	assert.throws(() =>
		openTaxpayerHandoff(envelope, scope, {
			...receivingKeys,
			recipientEncryption: recipientEncryption.publicKey,
		})
	)
})

test("rejects a records-only export even when its audited digest matches", () => {
	const { bytes, scope } = sample({ recordsOnly: true })
	assert.throws(() => sealTaxpayerHandoff(bytes, scope, senderKeys), /complete-archive-required/)
})

test("rejects reused, altered, challenge-free, and sender-signed receipts", () => {
	const { bytes, scope } = sample()
	const envelope = sealTaxpayerHandoff(bytes, scope, senderKeys)
	const secondEnvelope = sealTaxpayerHandoff(bytes, scope, senderKeys)
	const opened = openTaxpayerHandoff(envelope, scope, receivingKeys)
	assert.throws(
		() => verifyTaxpayerHandoffReceipt(secondEnvelope, opened.receipt, scope, reviewKeys),
		/handoff-challenge-mismatch/
	)
	const { signature, ...facts } = JSON.parse(opened.receipt)
	const forge = (facts, privateKey) =>
		Buffer.from(
			JSON.stringify({
				...facts,
				signature: sign(null, Buffer.from(JSON.stringify(facts)), privateKey).toString("base64url"),
			})
		)
	assert.throws(
		() =>
			verifyTaxpayerHandoffReceipt(envelope, forge(facts, sender.privateKey), scope, reviewKeys),
		/invalid-recipient-signature/
	)
	assert.throws(
		() =>
			verifyTaxpayerHandoffReceipt(
				envelope,
				forge(
					{ ...facts, challenge: randomBytes(32).toString("base64url") },
					recipientSigning.privateKey
				),
				scope,
				reviewKeys
			),
		/handoff-challenge-mismatch/
	)
	assert.throws(
		() =>
			verifyTaxpayerHandoffReceipt(
				envelope,
				Buffer.from(JSON.stringify({ ...facts, exportSha256: "0".repeat(64), signature })),
				scope,
				reviewKeys
			),
		/receipt-scope-mismatch/
	)
})

test("CLI seals, opens and verifies using local files and refuses to overwrite existing evidence", () => {
	const directory = mkdtempSync(join(tmpdir(), "taxpayer-handoff-test-"))
	try {
		const { bytes, scope } = sample()
		const file = name => join(directory, name)
		for (const [name, data] of Object.entries({
			"export.json": bytes,
			"sender-private.pem": sender.privateKey,
			"sender-public.pem": sender.publicKey,
			"encryption-public.pem": recipientEncryption.publicKey,
			"encryption-private.pem": recipientEncryption.privateKey,
			"signing-public.pem": recipientSigning.publicKey,
			"signing-private.pem": recipientSigning.privateKey,
		}))
			writeFileSync(file(name), data, { mode: 0o600 })
		const invoke = (command, args, status = 0) => {
			const result = spawnSync(process.execPath, [script, command, ...args], { encoding: "utf8" })
			assert.equal(result.status, status, result.stdout + result.stderr)
			return JSON.parse(result.stdout)
		}
		const common = [
			"--company-id",
			scope.companyId,
			"--approval-ref",
			scope.approvalRef,
			"--export-sha256",
			scope.exportSha256,
			"--envelope",
			file("sealed.qhandoff"),
			"--sender-fingerprint",
			fingerprints.senderFingerprint,
			"--recipient-encryption-fingerprint",
			fingerprints.recipientEncryptionFingerprint,
			"--recipient-signing-fingerprint",
			fingerprints.recipientSigningFingerprint,
		]
		const sealArgs = [
			...common,
			"--export",
			file("export.json"),
			"--sender-key",
			file("sender-private.pem"),
			"--recipient-encryption-key",
			file("encryption-public.pem"),
			"--recipient-signing-key",
			file("signing-public.pem"),
		]
		assert.equal(invoke("seal", sealArgs).sealed, true)
		const originalEnvelope = readFileSync(file("sealed.qhandoff"))
		assert.equal(invoke("seal", sealArgs, 1).valid, false)
		assert.deepEqual(readFileSync(file("sealed.qhandoff")), originalEnvelope)
		const receipt = ["--receipt", file("receipt.json"), "--sender-key", file("sender-public.pem")]
		assert.equal(
			invoke("open", [
				...common,
				...receipt,
				"--export",
				file("received.json"),
				"--recipient-encryption-key",
				file("encryption-private.pem"),
				"--recipient-signing-key",
				file("signing-private.pem"),
			]).receivedAndVerified,
			true
		)
		assert.deepEqual(readFileSync(file("received.json")), bytes)
		assert.equal(statSync(file("received.json")).mode & 0o777, 0o600)
		assert.equal(
			invoke("verify-receipt", [
				...common,
				...receipt,
				"--recipient-signing-key",
				file("signing-public.pem"),
			]).receiptVerified,
			true
		)
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
})
