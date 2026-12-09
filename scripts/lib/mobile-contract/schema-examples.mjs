/**
 * FND-1. Deterministic examples and field semantics from JSON Schema.
 *
 * The contract schemas carry no examples, so the mobile artifact derives one
 * from each schema. The values are fixed (no clock, no randomness) so that two
 * runs over the same contract produce byte-identical files and the PR diff
 * only shows real changes.
 *
 * Semantics follow the shared screen rules: money is a decimal string (P05),
 * business dates are `YYYY-MM-DD` Asia/Manila days (P06), instants are ISO
 * date-times, UUIDs, enums and nullability are named.
 */

export const SAMPLE = Object.freeze({
	uuid: "00000000-0000-4000-8000-000000000001",
	businessDate: "2026-12-09",
	dateTime: "2026-12-09T01:30:00.000Z",
	money: "1250.00",
	email: "buyer@example.com",
	url: "https://example.com/resource",
	invoiceNumber: "000123",
})

const BUSINESS_DATE_PATTERN = "^\\d{4}-\\d{2}-\\d{2}$"
// A field name that ENDS in one of these words holds an amount
// (`unitPrice`, `outputVat`, `withholdingTax`, `creditLimit`). Matching the
// ending, not a substring, keeps `discountBeneficiaryAddress` or `taxCode` out.
const MONEY_NAME =
	/(amount|total|price|vat|tax|discount|balance|subtotal|gross|net|cost|fee|refund|payable|withholding|cwt|change|tendered|income|creditlimit|sales)$/i
// Decimal-looking names that are not money even with a 2-decimal pattern.
const NOT_MONEY_NAME = /(quantity|qty|litres|liters|kg|rate|percent|percentage)/i

/** True when a string pattern accepts a 2-decimal amount and rejects 3 decimals. */
function isMoneyPattern(pattern) {
	try {
		const regex = new RegExp(pattern)
		return regex.test("1250.00") && !regex.test("1250.000") && !regex.test("abc")
	} catch {
		return false
	}
}

// Values tried, in order, against a `pattern` with no better sample.
const PATTERN_CANDIDATES = [
	"1250.00",
	"1.5",
	"1",
	"12.0000",
	"2026-12-09",
	"000123",
	"00000",
	"000-000-000-00000",
	"00000000-0000-4000-8000-000000000001",
	"#1A2B3C",
	"EXAMPLE",
	"example",
	"example-1",
]

const MAX_DEPTH = 12

function resolveRef(schema, root) {
	let current = schema
	const seen = new Set()
	while (current && typeof current.$ref === "string") {
		if (seen.has(current.$ref)) return {}
		seen.add(current.$ref)
		const path = current.$ref.replace(/^#\//, "").split("/").map(decodeURIComponent)
		let target = root
		for (const part of path) target = target?.[part]
		current = target ?? {}
	}
	return current ?? {}
}

/** The non-null branches of a schema and whether null is allowed. */
function splitNullable(schema) {
	const variants = schema.anyOf ?? schema.oneOf
	if (Array.isArray(variants)) {
		const nonNull = variants.filter(variant => variant?.type !== "null")
		return { nullable: nonNull.length !== variants.length, variants: nonNull }
	}
	if (Array.isArray(schema.type) && schema.type.includes("null")) {
		const types = schema.type.filter(type => type !== "null")
		return {
			nullable: true,
			variants: [{ ...schema, type: types.length === 1 ? types[0] : types }],
		}
	}
	return { nullable: schema.nullable === true, variants: [schema] }
}

function leafName(path) {
	const parts = path.split(".").filter(part => part !== "[]")
	return parts.at(-1) ?? ""
}

/** Classify one non-null string or number schema at a field path. */
export function classifyField(schema, path) {
	const name = leafName(path)
	const type = Array.isArray(schema.type) ? schema.type[0] : schema.type
	if (schema.enum || schema.const !== undefined) return "enum"
	if (type === "string") {
		if (schema.format === "uuid") return "uuid"
		if (schema.format === "date-time") return "iso-date-time"
		if (schema.format === "date" || schema.pattern === BUSINESS_DATE_PATTERN) return "business-date"
		if (
			!NOT_MONEY_NAME.test(name) &&
			typeof schema.pattern === "string" &&
			isMoneyPattern(schema.pattern)
		)
			return "money"
		if (MONEY_NAME.test(name) && !NOT_MONEY_NAME.test(name) && !schema.pattern) return "money"
		if (/(date|day)$/i.test(name)) return "date-string"
		if (/At$/.test(name)) return "iso-date-time"
		return "string"
	}
	if (
		(type === "number" || type === "integer") &&
		MONEY_NAME.test(name) &&
		!NOT_MONEY_NAME.test(name)
	)
		return "money-as-number"
	return type ?? "unknown"
}

function sampleString(schema, path) {
	const kind = classifyField(schema, path)
	if (kind === "uuid") return SAMPLE.uuid
	if (kind === "iso-date-time") return SAMPLE.dateTime
	if (kind === "business-date" || kind === "date-string") return SAMPLE.businessDate
	if (kind === "money") return SAMPLE.money
	if (schema.format === "email") return SAMPLE.email
	if (schema.format === "uri" || schema.format === "url") return SAMPLE.url
	const name = leafName(path)
	if (/(receipt|invoice|document|serial)(no|number)$/i.test(name)) return SAMPLE.invoiceNumber
	if (typeof schema.pattern === "string") {
		try {
			const regex = new RegExp(schema.pattern)
			const match = PATTERN_CANDIDATES.find(candidate => regex.test(candidate))
			if (match !== undefined) return match
		} catch {
			// not a JavaScript-compatible pattern
		}
		return `<${name || "value"} matching ${schema.pattern}>`
	}
	const minimum = typeof schema.minLength === "number" ? schema.minLength : 0
	const base = name ? `example ${name}` : "example"
	return base.length >= minimum ? base : base.padEnd(minimum, "x")
}

function sampleNumber(schema) {
	const integer = schema.type === "integer"
	let value = integer ? 1 : 1.5
	if (typeof schema.minimum === "number" && value < schema.minimum) value = schema.minimum
	if (typeof schema.exclusiveMinimum === "number" && value <= schema.exclusiveMinimum)
		value = schema.exclusiveMinimum + 1
	if (typeof schema.maximum === "number" && value > schema.maximum) value = schema.maximum
	return value
}

/** A deterministic example value for a JSON Schema. Nullable fields get a non-null example. */
export function sampleFromSchema(input, root = input, path = "", depth = 0) {
	const schema = resolveRef(input ?? {}, root)
	if (depth > MAX_DEPTH) return null
	if (schema.examples?.length) return schema.examples[0]
	if (schema.example !== undefined) return schema.example
	if (schema.const !== undefined) return schema.const
	if (Array.isArray(schema.enum)) return schema.enum.find(value => value !== null) ?? null
	if (schema.default !== undefined && schema.default !== null && typeof schema.default !== "object")
		return schema.default
	if (Array.isArray(schema.allOf))
		return schema.allOf.reduce((merged, part) => {
			const value = sampleFromSchema(part, root, path, depth + 1)
			return value && typeof value === "object" && !Array.isArray(value)
				? { ...merged, ...value }
				: merged
		}, {})
	const { variants } = splitNullable(schema)
	if (variants.length === 0) return null
	const chosen = resolveRef(variants[0], root)
	if (chosen !== schema) return sampleFromSchema(chosen, root, path, depth + 1)
	const type = Array.isArray(schema.type) ? schema.type[0] : schema.type
	if (type === "object" || schema.properties) {
		const result = {}
		for (const [key, value] of Object.entries(schema.properties ?? {}))
			result[key] = sampleFromSchema(value, root, path ? `${path}.${key}` : key, depth + 1)
		return result
	}
	if (type === "array") return [sampleFromSchema(schema.items ?? {}, root, `${path}.[]`, depth + 1)]
	if (type === "string") return sampleString(schema, path)
	if (type === "number" || type === "integer") return sampleNumber(schema)
	if (type === "boolean") return true
	if (type === "null") return null
	return {}
}

/**
 * Field semantics for a schema: which paths are money, dates, UUIDs, enums,
 * nullable or optional. Paths use `.` and `[]` for array items.
 */
export function describeSemantics(input, root = input) {
	const result = {
		money: [],
		moneyAsNumber: [],
		businessDates: [],
		dateStrings: [],
		dateTimes: [],
		uuids: [],
		enums: {},
		nullable: [],
		optional: [],
	}
	const visit = (raw, path, depth, seen) => {
		if (depth > MAX_DEPTH || raw === undefined) return
		if (typeof raw?.$ref === "string") {
			if (seen.has(raw.$ref)) return
			seen = new Set(seen).add(raw.$ref)
		}
		const schema = resolveRef(raw, root)
		const { nullable, variants } = splitNullable(schema)
		if (nullable && path) result.nullable.push(path)
		for (const variant of variants) {
			if (variant.$ref) {
				visit(variant, path, depth + 1, seen)
				continue
			}
			if (Array.isArray(variant.allOf))
				for (const part of variant.allOf) visit(part, path, depth + 1, seen)
			const type = Array.isArray(variant.type) ? variant.type[0] : variant.type
			if (type === "object" || variant.properties) {
				const required = new Set(variant.required ?? [])
				for (const [key, value] of Object.entries(variant.properties ?? {})) {
					const child = path ? `${path}.${key}` : key
					if (!required.has(key)) result.optional.push(child)
					visit(value, child, depth + 1, seen)
				}
				continue
			}
			if (type === "array") {
				visit(variant.items ?? {}, `${path}.[]`, depth + 1, seen)
				continue
			}
			if (!path) continue
			const kind = classifyField(variant, path)
			if (kind === "money") result.money.push(path)
			else if (kind === "money-as-number") result.moneyAsNumber.push(path)
			else if (kind === "business-date") result.businessDates.push(path)
			else if (kind === "date-string") result.dateStrings.push(path)
			else if (kind === "iso-date-time") result.dateTimes.push(path)
			else if (kind === "uuid") result.uuids.push(path)
			else if (kind === "enum") result.enums[path] = variant.enum ?? [variant.const]
		}
	}
	visit(input ?? {}, "", 0, new Set())
	for (const key of Object.keys(result))
		if (Array.isArray(result[key])) result[key] = [...new Set(result[key])].sort()
	return result
}
