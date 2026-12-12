import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { visit } from "jsonc-parser"

const digestPattern = /^[a-f0-9]{64}$/
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")

// Use token offsets to hash the source JSON, including whitespace and decimal
// literals that reserialization would change.
function findSectionSpans(source) {
	const sections = new Map()
	const arrays = []
	const objectKeys = []
	visit(source, {
		onObjectBegin: () => objectKeys.push(new Set()),
		onObjectEnd: () => objectKeys.pop(),
		onObjectProperty: name => {
			const keys = objectKeys.at(-1)
			if (keys.has(name)) throw new Error("duplicate-json-key")
			keys.add(name)
		},
		onArrayBegin: (start, _length, _line, _column, path) => {
			const segments = path()
			const name = segments.length === 2 && segments[0] === "data" ? segments[1] : undefined
			arrays.push({ start, name })
		},
		onArrayEnd: (end, length) => {
			const { start, name } = arrays.pop()
			if (name !== undefined) sections.set(name, { start, end: end + length })
		},
	})
	return sections
}

export function verifyTaxpayerExport(
	bytes,
	expectedSha256,
	expectedCompanyId,
	{ requireArchive = false } = {}
) {
	const exportSha256 = sha256(bytes)
	if (expectedSha256 !== undefined && exportSha256 !== expectedSha256) {
		throw new Error("export-digest-mismatch")
	}
	const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
	const packageData = JSON.parse(source)
	const manifest = packageData?.manifest
	const data = packageData?.data
	if (
		manifest?.format !== "quanby-taxpayer-invoice-export" ||
		manifest.version !== 1 ||
		!Array.isArray(manifest.sections) ||
		!data ||
		Array.isArray(data) ||
		typeof data !== "object" ||
		!Array.isArray(data.pdfs)
	) {
		throw new Error("unsupported-export-format")
	}
	if (expectedCompanyId !== undefined && manifest.companyId !== expectedCompanyId) {
		throw new Error("export-company-mismatch")
	}
	if (requireArchive && (manifest.mode === "records" || manifest.pdfEvidenceIncluded === false)) {
		throw new Error("complete-archive-required")
	}

	const spans = findSectionSpans(source)
	const expectedNames = new Set(manifest.sections.map(section => section?.name))
	if (
		expectedNames.size !== manifest.sections.length ||
		spans.size !== expectedNames.size ||
		Object.keys(data).length !== expectedNames.size
	) {
		throw new Error("section-manifest-mismatch")
	}
	for (const details of manifest.sections) {
		const span = spans.get(details?.name)
		if (
			!span ||
			!Array.isArray(data[details.name]) ||
			data[details.name].length !== details.count
		) {
			throw new Error("section-manifest-mismatch")
		}
		const section = Buffer.from(source.slice(span.start, span.end), "utf8")
		if (section.length !== details.byteSize || sha256(section) !== details.sha256) {
			throw new Error("section-integrity-failed")
		}
	}
	for (const pdf of data.pdfs) {
		if (typeof pdf?.base64 !== "string") throw new Error("pdf-integrity-failed")
		const decoded = Buffer.from(pdf.base64, "base64")
		if (
			decoded.length !== pdf.byteSize ||
			decoded.toString("base64") !== pdf.base64 ||
			sha256(decoded) !== pdf.sha256
		)
			throw new Error("pdf-integrity-failed")
	}
	return {
		sha256: exportSha256,
		expectedDigestVerified: expectedSha256 !== undefined,
		sections: spans.size,
		pdfs: data.pdfs.length,
	}
}

if (import.meta.main) {
	try {
		const { values } = parseArgs({
			options: { file: { type: "string" }, sha256: { type: "string" } },
		})
		const expectedSha256 = values.sha256?.toLowerCase()
		if (!values.file || (expectedSha256 !== undefined && !digestPattern.test(expectedSha256))) {
			throw new Error("provide-file-and-optional-sha256")
		}
		const report = verifyTaxpayerExport(readFileSync(values.file), expectedSha256)
		console.log(JSON.stringify({ valid: true, ...report }, null, 2))
	} catch (error) {
		process.exitCode = 1
		const code =
			error instanceof Error && /^[a-z]+(?:-[a-z0-9]+)+$/.test(error.message)
				? error.message
				: "cannot-read-export"
		console.log(JSON.stringify({ valid: false, error: code }))
	}
}
