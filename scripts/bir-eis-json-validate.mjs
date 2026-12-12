import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"
import Ajv from "ajv"
import addFormats from "ajv-formats"
import Ajv2019 from "ajv/dist/2019.js"
import Ajv2020 from "ajv/dist/2020.js"
import ajvPackage from "ajv/package.json" with { type: "json" }
import { visit } from "jsonc-parser"

const dialects = new Map([
	["http://json-schema.org/draft-07/schema", Ajv],
	["https://json-schema.org/draft/2019-09/schema", Ajv2019],
	["https://json-schema.org/draft/2020-12/schema", Ajv2020],
])

const report = {
	scope: "local-schema-validation",
	validator: `ajv@${ajvPackage.version}`,
	valid: false,
}

function finish(exitCode, detail = {}) {
	process.exitCode = exitCode
	console.log(JSON.stringify({ ...report, ...detail }, null, 2))
}

function sha256(bytes) {
	return createHash("sha256").update(bytes).digest("hex")
}

function normalizeDecimal(literal) {
	const [coefficient, exponent = "0"] = literal.toLowerCase().split("e")
	const [integer, fraction = ""] = coefficient.replace(/^-/, "").split(".")
	const digits = (integer + fraction).replace(/^0+/, "")
	if (!digits) return "0"

	let end = digits.length
	while (digits[end - 1] === "0") end--
	const power = Number(exponent) - fraction.length + digits.length - end
	const sign = coefficient.startsWith("-") ? "-" : ""
	return `${sign}${digits.slice(0, end)}e${power}`
}

function readUniqueJson(bytes) {
	const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
	const value = JSON.parse(source, (_key, entry, context) => {
		if (
			typeof entry === "number" &&
			(!Number.isFinite(entry) ||
				(Number.isInteger(entry) && !Number.isSafeInteger(entry)) ||
				normalizeDecimal(context.source) !== normalizeDecimal(String(entry)))
		) {
			throw new Error("Unsafe JSON number")
		}
		return entry
	})
	const keys = []
	visit(source, {
		onObjectBegin: () => keys.push(new Set()),
		onObjectProperty: key => {
			const objectKeys = keys.at(-1)
			if (objectKeys.has(key)) throw new Error("Duplicate JSON key")
			objectKeys.add(key)
		},
		onObjectEnd: () => keys.pop(),
	})
	return value
}

function main() {
	let args
	try {
		args = parseArgs({
			options: {
				"schema": { type: "string" },
				"schema-sha256": { type: "string" },
				"payload": { type: "string" },
			},
		}).values
	} catch {
		return finish(2, { error: "invalid-arguments" })
	}

	const expectedDigest = args["schema-sha256"]?.toLowerCase()
	if (!args.schema || !args.payload || !/^[a-f0-9]{64}$/.test(expectedDigest ?? "")) {
		return finish(2, { error: "schema-payload-and-sha256-required" })
	}

	let schemaBytes
	try {
		schemaBytes = readFileSync(args.schema)
	} catch {
		return finish(2, { error: "schema-read-failed" })
	}
	report.schemaSha256 = sha256(schemaBytes)
	if (report.schemaSha256 !== expectedDigest) {
		return finish(2, { error: "schema-digest-mismatch" })
	}

	let schema
	try {
		schema = readUniqueJson(schemaBytes)
	} catch {
		return finish(2, { error: "invalid-schema-json" })
	}

	const dialect = typeof schema?.$schema === "string" && schema.$schema.replace(/#$/, "")
	const Validator = dialects.get(dialect)
	if (!Validator) return finish(2, { error: "unsupported-schema-dialect" })
	report.schemaDialect = dialect

	let validate
	try {
		const validator = new Validator({
			strictSchema: true,
			strictNumbers: true,
			strictTypes: false,
			strictTuples: false,
			logger: false,
			ownProperties: true,
		})
		addFormats(validator)
		validate = validator.compile(schema)
	} catch {
		return finish(2, { error: "schema-compilation-failed" })
	}
	if (validate.$async) return finish(2, { error: "asynchronous-schema-unsupported" })

	let payloadBytes
	try {
		payloadBytes = readFileSync(args.payload)
	} catch {
		return finish(2, { error: "payload-read-failed" })
	}
	report.payloadSha256 = sha256(payloadBytes)

	let payload
	try {
		payload = readUniqueJson(payloadBytes)
	} catch {
		return finish(2, { error: "invalid-payload-json" })
	}

	try {
		if (validate(payload)) return finish(0, { valid: true })
		return finish(1, {
			issues: validate.errors.map(({ keyword, schemaPath }) => ({ keyword, schemaPath })),
		})
	} catch {
		return finish(2, { error: "validation-failed" })
	}
}

main()
