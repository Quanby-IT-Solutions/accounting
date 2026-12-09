import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { describe, it } from "node:test"
import { pathToFileURL } from "node:url"

import { formatOfflineInvoiceReference } from "../../packages/contracts/dist/offline-invoice.js"
import {
	assertLoopbackOrigin,
	boundedProbeBody,
	buildFamilyIndex,
	buildOrpcContract,
	diffArtifacts,
	discoverWebAdapters,
	hasChanges,
	MAX_PROBE_BODY_BYTES,
	parseOpenapiDocument,
	probeTargets,
	renderDiffMarkdown,
	routeShape,
} from "../lib/mobile-contract/artifact.mjs"
import { FAMILIES, OFFLINE_REFERENCE_EXAMPLE } from "../lib/mobile-contract/families.mjs"
import {
	classifyField,
	describeSemantics,
	SAMPLE,
	sampleFromSchema,
} from "../lib/mobile-contract/schema-examples.mjs"

const root = path.resolve(import.meta.dirname, "../..")
const backendRequire = createRequire(path.join(root, "apps/backend/package.json"))
const load = specifier => import(pathToFileURL(backendRequire.resolve(specifier)).href)

async function realOrpc() {
	const [{ v1Contract }, { paymentsContract }, { ZodToJsonSchemaConverter }] = await Promise.all([
		import("../../packages/contracts/dist/index.js"),
		import("../../packages/contracts/dist/modules/v1/payments/payments.contract.js"),
		load("@orpc/zod/zod4"),
	])
	const converter = new ZodToJsonSchemaConverter()
	return buildOrpcContract(
		[
			{ name: "v1", router: v1Contract },
			{ name: "payments", router: paymentsContract, prefix: "/v1" },
		],
		async (schema, strategy) => (await converter.convert(schema, { strategy }))[1]
	)
}

/** Family titles from the "API family map" table in guide §7. */
function guideFamilyTitles() {
	const guide = readFileSync(path.join(root, "docs/mobile-app-implementation-handoff.md"), "utf8")
	const section = guide.split("### API family map")[1].split("\n### ")[0]
	return section
		.split("\n")
		.filter(
			line => line.startsWith("| ") && !line.startsWith("| Family") && !line.startsWith("| ---")
		)
		.map(line => line.split("|")[1].trim())
}

function valuesAt(example, dottedPath) {
	let current = [example]
	for (const part of dottedPath.split(".")) {
		current = current.flatMap(value => {
			if (part === "[]") return Array.isArray(value) ? value : []
			return value && typeof value === "object" && part in value ? [value[part]] : []
		})
	}
	return current
}

describe("FND-1 family map", () => {
	it("covers exactly the families in guide §7", () => {
		assert.deepEqual(FAMILIES.map(family => family.title).sort(), guideFamilyTitles().sort())
	})

	it("names only contract procedures that exist, with examples, semantics and errors for every operation", async () => {
		const orpc = await realOrpc()
		const index = buildFamilyIndex({ families: FAMILIES, orpc, openapi: { paths: {} } })
		for (const family of index.families) {
			assert.ok(family.operations.length > 0, `${family.title} has operations`)
			for (const operation of family.operations) {
				assert.ok(operation.response, `${operation.id} response`)
				assert.ok(
					operation.response.example !== undefined &&
						(operation.response.example !== null || operation.id === "auth.getSession"),
					`${operation.id} response example`
				)
				assert.ok(operation.errors.length >= 1, `${operation.id} error examples`)
				if (operation.request?.semantics) {
					for (const moneyPath of operation.request.semantics.money)
						for (const value of valuesAt(operation.request.example, moneyPath))
							if (value !== null)
								assert.equal(
									typeof value,
									"string",
									`${operation.id} ${moneyPath} is a decimal string`
								)
				}
				if (operation.response.semantics) {
					for (const moneyPath of operation.response.semantics.money)
						for (const value of valuesAt(operation.response.example, moneyPath))
							if (value !== null)
								assert.equal(
									typeof value,
									"string",
									`${operation.id} ${moneyPath} is a decimal string`
								)
				}
			}
		}
	})

	it("marks the unmounted collection contract as gated", async () => {
		const orpc = await realOrpc()
		const index = buildFamilyIndex({ families: FAMILIES, orpc, openapi: { paths: {} } })
		const collection = index.families.find(family => family.key === "collection")
		assert.ok(collection.operations.every(operation => operation.status === "gated"))
		assert.equal(
			collection.operations.find(operation => operation.id === "payments.list").path,
			"/api/v1/payments"
		)
	})

	it("names money that arrives as a JSON number instead of hiding it (P05)", async () => {
		const orpc = await realOrpc()
		const index = buildFamilyIndex({ families: FAMILIES, orpc, openapi: { paths: {} } })
		const draft = index.families.find(family => family.key === "draft-pdf").operations[0]
		assert.ok(draft.request.semantics.moneyAsNumber.includes("receipt.grossAmount"))
		const invoice = index.families.find(family => family.key === "invoice")
		const create = invoice.operations.find(operation => operation.id === "salesInvoices.create")
		assert.deepEqual(create.request.semantics.moneyAsNumber, [])
		assert.ok(create.request.semantics.money.includes("lineItems.[].unitPrice"))
		assert.ok(create.request.semantics.businessDates.includes("transactionDate"))
		assert.ok(!create.request.semantics.money.includes("discountBeneficiaryAddress"))
	})

	it("uses an offline reference that the shared formatter would produce", () => {
		assert.equal(
			formatOfflineInvoiceReference(SAMPLE.dateTime, SAMPLE.uuid),
			OFFLINE_REFERENCE_EXAMPLE
		)
	})
})

describe("FND-1 web-only adapters", () => {
	const adapters = discoverWebAdapters(path.join(root, "apps/web/app"))

	it("marks every Next.js adapter web-only, not for mobile", () => {
		assert.ok(adapters.length > 0)
		for (const adapter of adapters) {
			assert.equal(adapter.status, "web-only")
			assert.equal(adapter.note, "web-only, not for mobile")
			assert.ok(adapter.methods.length > 0, `${adapter.path} methods`)
		}
	})

	it("excludes the transparent /api/v1 proxy and the service worker", () => {
		assert.ok(!adapters.some(adapter => adapter.path.includes("[...path]")))
		assert.ok(!adapters.some(adapter => adapter.path.includes("offline-worker")))
	})

	it("names the backend path an alias forwards to", () => {
		const customers = adapters.find(adapter => adapter.path === "/api/v1/customers")
		assert.deepEqual(customers.methods, ["GET", "POST"])
		assert.equal(customers.forwardsTo, "/api/v1/workspace-data/customers")
		const checklist = adapters.find(adapter => adapter.path === "/api/setup/checklist")
		assert.equal(checklist.forwardsTo, "/api/v1/workspace-data/checklist")
	})

	it("attaches adapters to their family", async () => {
		const orpc = await realOrpc()
		const index = buildFamilyIndex({
			families: FAMILIES,
			orpc,
			openapi: { paths: {} },
			webAdapters: adapters,
		})
		const setup = index.families.find(family => family.key === "setup-state")
		assert.ok(setup.webOnly.some(adapter => adapter.path === "/api/setup/save-step"))
		assert.equal(index.webOnly.length, adapters.length)
	})
})

describe("FND-1 schema examples", () => {
	it("gives nullable fields a value and lists them as nullable", () => {
		const schema = {
			type: "object",
			properties: {
				readyAt: { anyOf: [{ type: "string", format: "date-time" }, { type: "null" }] },
			},
			required: ["readyAt"],
		}
		assert.deepEqual(sampleFromSchema(schema), { readyAt: SAMPLE.dateTime })
		const semantics = describeSemantics(schema)
		assert.deepEqual(semantics.nullable, ["readyAt"])
		assert.deepEqual(semantics.dateTimes, ["readyAt"])
		assert.deepEqual(semantics.optional, [])
	})

	it("names UUIDs, enums, business dates and money", () => {
		const schema = {
			type: "object",
			properties: {
				id: { type: "string", format: "uuid" },
				kind: { type: "string", enum: ["invoice", "refund-receipt"] },
				transactionDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
				netAmount: { type: "string" },
				taxCode: { type: "string" },
				quantity: { type: "string", pattern: "^\\d+(?:\\.\\d{1,2})?$" },
			},
		}
		const semantics = describeSemantics(schema)
		assert.deepEqual(semantics.uuids, ["id"])
		assert.deepEqual(semantics.enums, { kind: ["invoice", "refund-receipt"] })
		assert.deepEqual(semantics.businessDates, ["transactionDate"])
		assert.deepEqual(semantics.money, ["netAmount"])
		assert.equal(semantics.optional.length, 6)
		const example = sampleFromSchema(schema)
		assert.equal(example.netAmount, SAMPLE.money)
		assert.equal(example.kind, "invoice")
		assert.match(example.quantity, /^\d+(?:\.\d{1,2})?$/)
	})

	it("flags numeric money and ignores look-alike names", () => {
		assert.equal(classifyField({ type: "number" }, "receipt.grossAmount"), "money-as-number")
		assert.equal(classifyField({ type: "integer" }, "limit"), "integer")
		assert.equal(classifyField({ type: "string" }, "discountBeneficiaryAddress"), "string")
		assert.equal(
			classifyField({ type: "string", pattern: "^\\d+(?:\\.\\d{1,2})?$" }, "annualIncome"),
			"money"
		)
		assert.equal(
			classifyField(
				{ type: "string", pattern: "^\\d+(?:\\.\\d{1,6})?$" },
				"keroseneRemainingLitres"
			),
			"string"
		)
	})

	it("is deterministic", () => {
		const schema = {
			type: "object",
			properties: {
				at: { type: "string", format: "date-time" },
				id: { type: "string", format: "uuid" },
			},
		}
		assert.deepEqual(sampleFromSchema(schema), sampleFromSchema(schema))
	})
})

describe("FND-1 probing", () => {
	it("recognises Express's not-found body for any path", () => {
		const notFound = route => ({
			success: false,
			error: { code: "NOT_FOUND", message: `Cannot ${route}` },
			timestamp: "t",
		})
		assert.equal(
			routeShape(notFound("GET /api/v1/payments"), "GET", "/api/v1/payments"),
			routeShape(notFound("GET /api/v1/fnd1-no-such-route"), "GET", "/api/v1/fnd1-no-such-route")
		)
		const unauthorized = {
			success: false,
			error: { code: "UNAUTHORIZED", message: "Unauthorized" },
			timestamp: "t",
		}
		assert.notEqual(
			routeShape(unauthorized, "GET", "/api/v1/invoice-credits"),
			routeShape(notFound("GET /api/v1/fnd1-no-such-route"), "GET", "/api/v1/fnd1-no-such-route")
		)
	})

	it("fills path parameters with typed values", async () => {
		const orpc = await realOrpc()
		const targets = probeTargets(FAMILIES, orpc)
		assert.ok(
			targets.some(
				target =>
					target.url === "/api/v1/accounting/documents/00000000-0000-4000-8000-000000000001/content"
			)
		)
		assert.ok(targets.every(target => !target.url.includes("{")))
		assert.equal(new Set(targets.map(target => target.key)).size, targets.length)
	})
})

describe("FND-1 diff", () => {
	const artifact = (output, extra = {}) => ({
		openapi: { paths: { "/v1/x": {} } },
		orpc: {
			procedures: { "invoiceCredits.listCreditMemos": { input: { type: "object" }, output } },
		},
		families: {
			families: [
				{
					title: "Credits",
					operations: [
						{
							id: "invoiceCredits.listCreditMemos",
							transport: "orpc",
							method: "GET",
							path: "/api/v1/invoice-credits",
							status: "mobile",
							mounted: true,
							...extra,
						},
					],
				},
			],
			webOnly: [],
		},
	})

	it("reports nothing when the artifacts match", () => {
		const diff = diffArtifacts(artifact({ type: "array" }), artifact({ type: "array" }))
		assert.equal(hasChanges(diff), false)
		assert.match(renderDiffMarkdown(diff), /No change to any mobile-used operation/)
	})

	it("shows a changed response schema in the summary", () => {
		const diff = diffArtifacts(artifact({ type: "array" }), artifact({ type: "object" }))
		assert.equal(diff.changed.length, 1)
		assert.deepEqual(diff.changed[0].fields, ["response"])
		const markdown = renderDiffMarkdown(diff, { baseCommit: "aaa", headCommit: "bbb" })
		assert.match(markdown, /### Changed operations/)
		assert.match(
			markdown,
			/`invoiceCredits.listCreditMemos` \| Credits \| `GET \/api\/v1\/invoice-credits` \| response schema/
		)
		assert.match(markdown, /Base `aaa` → head `bbb`/)
	})

	it("shows an operation that stopped being mounted", () => {
		const diff = diffArtifacts(
			artifact({ type: "array" }),
			artifact({ type: "array" }, { mounted: false })
		)
		assert.deepEqual(diff.changed[0].fields, ["mounted"])
	})

	it("shows added and removed operations", () => {
		const base = artifact({ type: "array" })
		const head = structuredClone(base)
		head.families.families[0].operations[0].id = "invoiceCredits.renamed"
		const diff = diffArtifacts(base, head)
		assert.equal(diff.added.length, 1)
		assert.equal(diff.removed.length, 1)
		assert.match(renderDiffMarkdown(diff), /### Added operations[\s\S]*### Removed operations/)
	})
})

describe("FND-1 inputs from the local backend", () => {
	it("accepts only loopback http origins", () => {
		assert.equal(assertLoopbackOrigin("http://127.0.0.1:3917"), "http://127.0.0.1:3917")
		assert.throws(() => assertLoopbackOrigin("http://example.com:3000"), /non-loopback/)
		assert.throws(() => assertLoopbackOrigin("https://127.0.0.1:3917"), /non-loopback/)
	})

	it("parses a served OpenAPI 3 document and rejects anything else", () => {
		const good = { openapi: "3.1.1", info: { title: "API" }, paths: { "/v1/health": {} } }
		assert.deepEqual(parseOpenapiDocument(JSON.stringify(good)), good)
		assert.throws(() => parseOpenapiDocument(""), /empty/)
		assert.throws(() => parseOpenapiDocument("<html>"), SyntaxError)
		assert.throws(() => parseOpenapiDocument(JSON.stringify([good])), /not a JSON object/)
		assert.throws(
			() => parseOpenapiDocument(JSON.stringify({ ...good, openapi: "2.0" })),
			/OpenAPI 3/
		)
		assert.throws(
			() => parseOpenapiDocument(JSON.stringify({ ...good, paths: { x: {} } })),
			/invalid path key/
		)
	})

	it("records probe bodies as JSON or text, and never more than the cap", () => {
		assert.deepEqual(boundedProbeBody('{"success":false}'), { success: false })
		assert.equal(boundedProbeBody("Unauthorized"), "Unauthorized")
		const huge = "x".repeat(MAX_PROBE_BODY_BYTES + 1)
		assert.deepEqual(boundedProbeBody(huge), { truncated: true, bytes: MAX_PROBE_BODY_BYTES + 1 })
	})
})
