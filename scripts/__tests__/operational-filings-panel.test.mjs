import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import test from "node:test"
import ts from "typescript"

const source = await readFile(
	new URL("../../apps/web/features/operations-report/operational-filings.tsx", import.meta.url),
	"utf8"
)
const compiled = ts.transpileModule(source, {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
		jsx: ts.JsxEmit.ReactJSX,
	},
}).outputText

const payload = '{"name":"Quanby · audit package"}\n'
const sha256 = createHash("sha256").update(payload).digest("hex")
const period = { companyId: "fixture-company", from: "2026-10-01", to: "2026-10-05" }
const prepared = {
	id: "11111111-1111-4111-8111-111111111111",
	from: period.from,
	to: period.to,
	generatedAt: "2026-10-06T01:00:00.001Z",
	sha256,
	receipt: null,
}
const file = { filename: "esp-operational-report.json", payload, sha256 }
const tree = (type, props) => ({ type, props })

function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}

function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value && typeof value === "object") return text(value.props?.children)
	return typeof value === "string" ? value : ""
}

function fixture({ prepare, download, record, publish, fresh = true } = {}) {
	const slots = []
	const queries = []
	const calls = []
	const downloads = []
	const navigator = { onLine: true }
	let cleanup
	let index = 0
	let data = { filings: [prepared] }
	let latestBlob
	const orpc = {
		operationsReport: {
			filings: { queryOptions: ({ input }) => ({ input }) },
			prepareFiling: { call: action("prepare", prepare ?? (() => prepared)) },
			filingPackage: { call: action("download", download ?? (() => file)) },
			publishFiling: {
				call: action(
					"publish",
					publish ??
						(() => ({
							...prepared,
							delivery: { publishedAt: "2026-10-06T06:00:00.000Z", firstAcknowledgedAt: null },
						}))
				),
			},
			recordFilingReceipt: {
				call: action(
					"record",
					record ??
						(input => ({
							...prepared,
							receipt: { ...input, recordedAt: "2026-10-06T01:10:00.000Z" },
						}))
				),
			},
		},
	}
	function action(name, result) {
		return async (input, options) => {
			calls.push({ name, input, signal: options.signal })
			return result(input)
		}
	}
	const imports = {
		"react": {
			useState(initial) {
				const slot = index++
				if (!Object.hasOwn(slots, slot)) slots[slot] = initial
				return [
					slots[slot],
					next => {
						slots[slot] = next
					},
				]
			},
			useRef(initial) {
				const slot = index++
				return (slots[slot] ??= { current: initial })
			},
			useLayoutEffect(effect) {
				cleanup ??= effect()
			},
		},
		"react/jsx-runtime": { jsx: tree, jsxs: tree },
		"@tanstack/react-query": {
			useQuery(options) {
				queries.push(options)
				return { data, isFetchedAfterMount: fresh, isError: false }
			},
			useQueryClient: () => ({
				setQueryData(_key, update) {
					data = update(data)
				},
				async invalidateQueries() {},
			}),
		},
		"@/core/components/ui/button": { Button: "button" },
		"@/core/components/ui/input": { Input: "input" },
		"@/core/lib/api-error": { getApiErrorMessage: (error, fallback) => error?.message ?? fallback },
		"@/services/orpc/client": { orpc },
	}
	const exports = {}
	new Function(
		"require",
		"exports",
		"navigator",
		"window",
		"document",
		"URL",
		"FormData",
		"crypto",
		compiled
	)(
		name => {
			if (Object.hasOwn(imports, name)) return imports[name]
			throw new Error(`Unexpected import ${name}`)
		},
		exports,
		navigator,
		{ addEventListener() {}, removeEventListener() {}, setTimeout: effect => effect() },
		{
			createElement: () => ({
				click() {
					downloads.push({ filename: this.download, blob: latestBlob })
				},
			}),
		},
		{
			createObjectURL: blob => {
				latestBlob = blob
				return "blob:operational-report"
			},
			revokeObjectURL() {},
		},
		class FormData {
			constructor(form) {
				this.fields = form.fields
			}
			get(name) {
				return this.fields[name] ?? null
			}
		},
		{
			randomUUID: () => crypto.randomUUID(),
			subtle: { digest: async (_algorithm, bytes) => createHash("sha256").update(bytes).digest() },
		}
	)
	function render() {
		index = 0
		return exports.OperationalFilings({ ...period, userId: "fixture-user", canPrepare: true })
	}
	render()
	return { calls, downloads, queries, navigator, render, close: () => cleanup() }
}

function formEvent(fields) {
	return { preventDefault() {}, currentTarget: { fields, reset() {} } }
}

function button(panel, title) {
	return nodes(panel).find(node => node.type === "button" && text(node) === title)
}

const flush = () => new Promise(resolve => setImmediate(resolve))

test("report preparation preserves the request ID after an uncertain response and scopes the saved package to the applied period", async () => {
	let first = true
	const f = fixture({
		prepare() {
			if (first) {
				first = false
				throw new Error("Response lost")
			}
			return prepared
		},
	})
	const props = nodes(f.render()).find(node => node.type === "form").props
	const event = formEvent({ financialSustainabilityReference: "FIN-REVIEW-2026" })
	await props.onSubmit(event)
	assert.match(text(f.render()), /Response lost/)
	await props.onSubmit(event)
	assert.deepEqual(f.calls[0].input, f.calls[1].input)
	assert.deepEqual(f.calls[0].input, {
		...period,
		financialSustainabilityReference: "FIN-REVIEW-2026",
		requestId: f.calls[0].input.requestId,
	})
	assert.match(text(f.render()), /Filing package saved/)
	assert.deepEqual(f.queries.at(-1).queryKey, [
		"operations-report-filings",
		"fixture-user",
		period.companyId,
		period.from,
		period.to,
	])
	assert.deepEqual(f.queries.at(-1).meta, { storeOffline: false })
})

test("saved report download uses the exact checksummed bytes and suppresses mismatches and stale responses", async () => {
	const f = fixture()
	button(f.render(), "Download package JSON").props.onClick()
	await flush()
	assert.equal(f.downloads[0]?.filename, file.filename)
	assert.equal(await f.downloads[0]?.blob.text(), payload)
	assert.deepEqual(
		f.calls.map(call => call.name),
		["download"]
	)

	const mismatch = fixture({ download: () => ({ ...file, payload: "changed package" }) })
	button(mismatch.render(), "Download package JSON").props.onClick()
	await flush()
	assert.equal(mismatch.downloads.length, 0)
	assert.match(text(mismatch.render()), /checksum verification/)

	let resolve
	const stale = fixture({
		download: () =>
			new Promise(done => {
				resolve = done
			}),
	})
	button(stale.render(), "Download package JSON").props.onClick()
	stale.close()
	resolve(file)
	await flush()
	assert.equal(stale.calls[0].signal.aborted, true)
	assert.equal(stale.downloads.length, 0)
})

test("records a receipt against the selected report and converts the Philippine date to UTC", async () => {
	const f = fixture()
	const form = nodes(f.render()).filter(node => node.type === "form")[1]
	const values = {
		channel: "Approved BIR channel",
		receiptReference: "EXTERNAL-REF-42",
		evidenceReference: "FILE-42",
	}
	form.props.onSubmit(formEvent({ ...values, submittedAt: "2026-10-06T08:59:59" }))
	await flush()
	assert.match(text(f.render()), /between package preparation and now/)
	assert.equal(f.calls.length, 0)
	form.props.onSubmit(formEvent({ ...values, submittedAt: "2026-10-06T09:03:02.123" }))
	await flush()
	assert.deepEqual(f.calls[0].input, {
		...values,
		companyId: period.companyId,
		id: prepared.id,
		submittedAt: "2026-10-06T01:03:02.123Z",
	})
	assert.match(text(f.render()), /Receipt recorded/)
	assert.match(text(f.render()), /EXTERNAL-REF-42/)
})

test("a cached filing record is withheld until the active period's live listing is verified", () => {
	const stale = fixture({ fresh: false })
	assert.equal(button(stale.render(), "Download package JSON"), undefined)
	assert.doesNotMatch(text(stale.render()), new RegExp(prepared.id))
	assert.equal(button(stale.render(), "Prepare filing package").props.disabled, true)
})

test("the administrator shares an exact package only by confirming and sees the portal receipt separately", async () => {
	const f = fixture({
		publish: () => ({
			...prepared,
			delivery: {
				publishedAt: "2026-10-06T06:00:00.000Z",
				firstAcknowledgedAt: "2026-10-06T06:01:00.000Z",
			},
		}),
	})
	assert.match(text(f.render()), /Share with BIR Monitoring/)
	assert.equal(f.calls.length, 0)
	button(f.render(), "Confirm sharing").props.onClick()
	await flush()
	assert.deepEqual(f.calls[0].input, { id: prepared.id, companyId: period.companyId, sha256 })
	assert.match(text(f.render()), /Shared with BIR Monitoring/)
	assert.match(text(f.render()), /Portal receipt acknowledged/)
	assert.match(text(f.render()), /Record external receipt/)
	assert.equal(button(f.render(), "Confirm sharing"), undefined)

	const mismatch = fixture({
		publish: () => ({
			...prepared,
			sha256: "c".repeat(64),
			delivery: { publishedAt: "2026-10-06T06:00:00.000Z", firstAcknowledgedAt: null },
		}),
	})
	button(mismatch.render(), "Confirm sharing").props.onClick()
	await flush()
	assert.match(text(mismatch.render()), /Refresh the package list to verify sharing/)
	assert.equal(button(mismatch.render(), "Confirm sharing").props.disabled, false)
})

test("the Operations Report page admits filing controls only in the active home administrator workspace", async () => {
	const pageSource = await readFile(
		new URL(
			"../../apps/web/app/(site)/(workspace)/accounting/operations-report/page.tsx",
			import.meta.url
		),
		"utf8"
	)
	const code = ts.transpileModule(pageSource, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}).outputText
	const homeAdmin = {
		id: "fixture-admin",
		isPlatformAdmin: true,
		isAdmin: true,
		companyId: "home",
		homeCompanyId: "home",
		isClientWorkspace: false,
	}
	for (const [overrides, expected] of [
		[{}, true],
		[{ isAdmin: false }, false],
		[{ isClientWorkspace: true }, false],
		[{ companyId: "client" }, false],
	]) {
		const exports = {}
		const imports = {
			"react/jsx-runtime": { jsx: tree, jsxs: tree },
			"next/link": { default: "Link" },
			"next/navigation": {
				redirect() {
					throw new Error("Unexpected redirect")
				},
			},
			"@/services/better-auth/auth-server": {
				getSession: async () => ({ user: { ...homeAdmin, ...overrides } }),
			},
			"@/features/operations-report/operations-report": { OperationsReport: "OperationsReport" },
		}
		new Function("require", "exports", code)(name => {
			if (Object.hasOwn(imports, name)) return imports[name]
			throw new Error(`Unexpected import ${name}`)
		}, exports)
		const page = await exports.default()
		assert.equal(page.type, "OperationsReport")
		assert.equal(page.props.canFile, expected)
	}
})
