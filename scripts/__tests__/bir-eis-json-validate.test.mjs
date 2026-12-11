import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const script = fileURLToPath(new URL("../bir-eis-json-validate.mjs", import.meta.url))
const syntheticSchema = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	title: "Synthetic invoice validation fixture",
	type: "object",
	properties: {
		issueDate: { type: "string", format: "date" },
		amount: { type: "string", pattern: "^[0-9]+\\.[0-9]{2}$" },
	},
	required: ["issueDate", "amount"],
	additionalProperties: false,
}
const payload = '{"issueDate":"2026-12-07","amount":"125.00"}'
const sha256 = value => createHash("sha256").update(value).digest("hex")

function validate(t, { schema = syntheticSchema, data = payload, digest } = {}) {
	const directory = mkdtempSync(join(tmpdir(), "qei-json-validate-"))
	t.after(() => rmSync(directory, { recursive: true, force: true }))
	const schemaPath = join(directory, "schema.json")
	const payloadPath = join(directory, "payload.json")
	const schemaBytes = JSON.stringify(schema)
	writeFileSync(schemaPath, schemaBytes)
	writeFileSync(payloadPath, data)

	const result = spawnSync(
		process.execPath,
		[
			script,
			"--schema",
			schemaPath,
			"--schema-sha256",
			digest ?? sha256(schemaBytes),
			"--payload",
			payloadPath,
		],
		{ encoding: "utf8", timeout: 5000 }
	)
	assert.ifError(result.error)
	assert.equal(result.stderr, "")
	return { status: result.status, report: JSON.parse(result.stdout) }
}

test("binds successful local validation to the exact schema and payload bytes", t => {
	const { status, report } = validate(t, { data: payload + "\n" })
	assert.equal(status, 0)
	assert.equal(report.valid, true)
	assert.equal(report.scope, "local-schema-validation")
	assert.equal(report.schemaSha256, sha256(JSON.stringify(syntheticSchema)))
	assert.equal(report.payloadSha256, sha256(payload + "\n"))
	assert.match(report.validator, /^ajv@/)
})

test("rejects a different schema digest", t => {
	const { status, report } = validate(t, { digest: "0".repeat(64) })
	assert.equal(status, 2)
	assert.equal(report.valid, false)
	assert.equal(report.error, "schema-digest-mismatch")
})

test("rejects an invalid calendar date without logging data values", t => {
	const data = '{"issueDate":"2026-02-30","amount":"125.00"}'
	const { status, report } = validate(t, { data })
	assert.equal(status, 1)
	assert.equal(report.valid, false)
	assert.equal(report.issues[0].keyword, "format")
	assert.ok(!JSON.stringify(report).includes("2026-02-30"))
})

test("rejects extra properties and mismatched numeric representations", t => {
	const extra = validate(t, { data: payload.replace("}", ',"private-data":"secret"}') })
	const numeric = validate(t, { data: payload.replace('"125.00"', "125") })
	assert.equal(extra.status, 1)
	assert.equal(extra.report.issues[0].keyword, "additionalProperties")
	assert.ok(!JSON.stringify(extra.report).includes("private-data"))
	assert.equal(numeric.status, 1)
	assert.equal(numeric.report.issues[0].keyword, "type")
})

test("rejects JSON with duplicate keys, including escaped equivalents", t => {
	const data = payload.replace("}", ',"\\u0061mount":"200.00"}')
	const { status, report } = validate(t, { data })
	assert.equal(status, 2)
	assert.equal(report.error, "invalid-payload-json")
})

test("rejects malformed UTF-8", t => {
	const { status, report } = validate(t, { data: Buffer.from([0x22, 0xff, 0x22]) })
	assert.equal(status, 2)
	assert.equal(report.error, "invalid-payload-json")
})

test("rejects numbers whose decimal value changes during parsing", t => {
	const schema = { $schema: syntheticSchema.$schema, type: "integer", const: 0 }
	const { status, report } = validate(t, { schema, data: "1e-400" })
	assert.equal(status, 2)
	assert.equal(report.error, "invalid-payload-json")
})

test("accepts equivalent decimal and exponent notation", t => {
	const schema = { $schema: syntheticSchema.$schema, type: "number", const: 125.25 }
	const { status, report } = validate(t, { schema, data: "12525.00e-2" })
	assert.equal(status, 0)
	assert.equal(report.valid, true)
})

test("requires an explicitly supported schema dialect", t => {
	const { status, report } = validate(t, { schema: { ...syntheticSchema, $schema: undefined } })
	assert.equal(status, 2)
	assert.equal(report.error, "unsupported-schema-dialect")
})

test("rejects unresolved schema references without a network resolver", t => {
	const schema = {
		...syntheticSchema,
		$ref: "https://schema.invalid/external.json",
	}
	const { status, report } = validate(t, { schema })
	assert.equal(status, 2)
	assert.equal(report.error, "schema-compilation-failed")
})
