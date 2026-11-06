import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const now = "2026-11-06T03:00:00Z"
class Clock extends Date {
	constructor(...args) {
		super(...(args.length ? args : [now]))
	}
}
function load(path, modules = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Date: Clock,
			URLSearchParams,
			require(name) {
				if (name === "react/jsx-runtime") return require(name)
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected isolated 1701Q dependency: ${name}`)
			},
			...globals,
		}
	)
	return module.exports
}
const periods = load("apps/web/features/bir-compliance/lib/1701q-period.ts")
const { create1701QPeriod, latestCompleted1701QPeriod, parse1701QYear } = periods
const selected = create1701QPeriod(2026, 3)

test("defaults to the latest completed 1701Q quarter without ever selecting Q4", () => {
	assert.equal(latestCompleted1701QPeriod(new Date(now)).key, "2026-Q3")
	assert.equal(latestCompleted1701QPeriod(new Date("2027-02-01T00:00:00Z")).key, "2026-Q3")
	assert.equal(latestCompleted1701QPeriod(new Date("2026-05-01T00:00:00Z")).key, "2026-Q1")
	assert.equal(latestCompleted1701QPeriod(new Date("2026-08-01T00:00:00Z")).key, "2026-Q2")
})

test("quarter boundaries use Manila time including the annual rollover", () => {
	for (const [date, expected] of [
		["2026-03-31T15:59:59Z", "2025-Q3"],
		["2026-03-31T16:00:00Z", "2026-Q1"],
		["2026-06-30T16:00:00Z", "2026-Q2"],
		["2026-09-30T16:00:00Z", "2026-Q3"],
		["2026-12-31T16:00:00Z", "2026-Q3"],
	])
		assert.equal(latestCompleted1701QPeriod(new Date(date)).key, expected, date)
})

test("historical and maximum years retain exact calendar-quarter dates", () => {
	const historical = create1701QPeriod(1900, 1)
	assert.equal(historical.label, "1900 · Q1")
	assert.equal(historical.periodStart, "1900-01-01")
	assert.equal(historical.periodEnd, "1900-03-31")
	assert.equal(create1701QPeriod(2024, 1).periodEnd, "2024-03-31")
	assert.equal(create1701QPeriod(2024, 2).periodStart, "2024-04-01")
	assert.equal(create1701QPeriod(9999, 3).periodEnd, "9999-09-30")
})

test("a current 1701Q quarter is distinguished from future and completed periods", () => {
	const current = new Date("2026-08-01T00:00:00Z")
	assert.equal(create1701QPeriod(2026, 3, current).isInProgress, true)
	assert.equal(create1701QPeriod(2026, 3, current).isFuture, false)
	assert.equal(create1701QPeriod(2027, 1, current).isFuture, true)
	assert.equal(create1701QPeriod(2026, 2, current).isInProgress, false)
	assert.equal(selected.isInProgress, false)
})

test("incomplete years and Q4 cannot silently produce a 1701Q period", () => {
	for (const value of ["", "26", "202", "1899", "10000", "2026.5", "2e3", "-2026"])
		assert.equal(parse1701QYear(value), null, value)
	for (const value of ["1900", " 2026 ", "9999"]) assert.equal(parse1701QYear(value), Number(value))
	for (const year of [1899, 10000, NaN, Infinity, 2026.5])
		assert.throws(() => create1701QPeriod(year, 1), /return year/)
	for (const quarter of [0, 4, 5, NaN, 1.5])
		assert.throws(() => create1701QPeriod(2026, quarter), /annual income tax return/)
})

const setup = { companyId: "company-a", registeredBirForms: ["1701Q"] }
const actor = { session: { user: { id: "actor-a" } }, isLoading: false }
const source = "https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/7/102893"
const Button = ({ children, variant: _variant, size: _size, ...props }) =>
	React.createElement("button", props, children)
const Badge = ({ children }) => React.createElement("span", null, children)
const deadline = (due, extra = {}) => ({
	adjustedDueDate: due,
	baseDueDate: "2026-11-15",
	status: "adjusted_calculated",
	rule: "Third quarter: November 15 of the current taxable year.",
	explanation: "Weekend and applicable local holiday adjustments applied.",
	adjustments: [],
	warnings: ["Review local holiday applicability."],
	checkedThrough: "2026-11-06",
	companyRdo: "45",
	source: "https://bir-cdn.bir.gov.ph/local/pdf/1701Q%20Guide%20Jan%202018_copy.pdf",
	...extra,
})
function fixture({ state = setup, identity = actor, failure, response } = {}) {
	const cache = new Map()
	const requests = []
	const queries = []
	let retried = 0
	const { Bir1701QDeadlines } = load(
		"apps/web/features/bir-compliance/components/bir-1701q-deadlines.tsx",
		{
			"@tanstack/react-query": {
				useQuery(options) {
					queries.push(options)
					return {
						data: cache.get(JSON.stringify(options.queryKey)),
						isError: Boolean(failure),
						error: failure,
						refetch: () => retried++,
					}
				},
			},
			"@repo/contracts/bir-deadline-adjustments": {
				LOCAL_HOLIDAY_SCOPES: [{ id: "ncr", label: "National Capital Region (NCR)" }],
			},
			"@/app/(site)/(workspace)/accounting/components/setup-onboarding-context": {
				useSetupProgress: () => ({ state }),
			},
			"@/services/better-auth/context/auth-provider": { useAuth: () => identity },
			"@/core/components/ui/badge": { Badge },
			"@/core/components/ui/button": { Button },
			"../lib/1701q-period": periods,
		},
		{
			fetch: async (url, options) => {
				requests.push({ url, options })
				if (response) return response(url, options)
				return {
					ok: true,
					json: async () =>
						deadline("2026-11-19", {
							adjustments: [
								{ appliesTo: "filing", reason: "NCR special non-working days", source },
							],
						}),
				}
			},
		}
	)
	return {
		requests,
		get retried() {
			return retried
		},
		render(props = {}) {
			const tree = Bir1701QDeadlines({
				period: selected,
				locality: "",
				onLocalityChange() {},
				...props,
			})
			return { tree, html: renderToStaticMarkup(tree), query: queries.at(-1) }
		},
		async run(query, signal = new AbortController().signal) {
			const data = await query.queryFn({ signal })
			cache.set(JSON.stringify(query.queryKey), data)
		},
	}
}
function elements(tree, predicate) {
	const found = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node)) return
		if (predicate(node)) found.push(node)
		walk(node.props.children)
	}
	walk(tree)
	return found
}

test("deadline requests use the authenticated API and both channels for the exact selected quarter", async () => {
	const f = fixture()
	const { query } = f.render({ locality: "ncr", revision: 2 })
	assert.equal(query.enabled, true)
	for (const key of ["company-a", "actor-a", "2026-07-01", "2026-09-30", "ncr", 2])
		assert.ok(query.queryKey.includes(key))
	const signal = new AbortController().signal
	await f.run(query, signal)
	assert.equal(f.requests.length, 2)
	for (const { url, options } of f.requests) {
		const parsed = new URL(url, "http://localhost")
		assert.equal(parsed.pathname, "/api/v1/bir-filing/deadline")
		for (const [name, value] of Object.entries({
			formType: "1701Q",
			periodStart: "2026-07-01",
			periodEnd: "2026-09-30",
			fiscalYearEndMonth: "12",
			locality: "ncr",
		}))
			assert.equal(parsed.searchParams.get(name), value)
		assert.equal(parsed.searchParams.has("companyId"), false)
		assert.equal(options.cache, "no-store")
		assert.equal(options.signal, signal)
	}
	assert.deepEqual(
		f.requests.map(({ url }) => new URL(url, "http://localhost").searchParams.get("filingChannel")),
		["non_efps", "efps"]
	)
})

test("deadline cards render the supplied adjusted dates, rules and primary sources", async () => {
	const f = fixture()
	await f.run(f.render().query)
	const { html } = f.render()
	assert.match(html, /eBIRForms \/ non-eFPS/)
	assert.match(html, /eFPS/)
	assert.match(html, /November 19, 2026/)
	assert.match(html, /Base deadline: November 15, 2026/)
	assert.match(html, /NCR special non-working days/)
	assert.ok(html.includes(source))
	assert.match(html, /Rules checked through 2026-11-06/)
})

test("locality selection is visible outside collapsed rules and calls the parent callback", () => {
	let chosen
	const { tree, html } = fixture().render({
		onLocalityChange: value => {
			chosen = value
		},
	})
	const selector = elements(tree, node => node.type === "select")[0]
	assert.ok(selector)
	assert.equal(
		elements(elements(tree, node => node.type === "details")[0], node => node.type === "select")
			.length,
		0
	)
	selector.props.onChange({ target: { value: "ncr" } })
	assert.equal(chosen, "ncr")
	assert.match(html, /National Capital Region \(NCR\)/)
	assert.match(html, /Choose the applicable locality; local holidays can change this date/)
})

test("changing period or locality cannot display the previous query's deadline", async () => {
	const f = fixture()
	const old = f.render()
	await f.run(old.query)
	for (const props of [{ period: create1701QPeriod(2026, 2) }, { locality: "ncr" }]) {
		const next = f.render(props)
		assert.notEqual(JSON.stringify(next.query.queryKey), JSON.stringify(old.query.queryKey))
		assert.match(next.html, /Loading the filing deadlines/)
		assert.doesNotMatch(next.html, /November 19, 2026/)
	}
})

test("Q4, fiscal and short periods are rejected before any deadline request", () => {
	for (const props of [
		{ period: { ...selected, quarter: 4 } },
		{ fiscalYearEndMonth: 9 },
		{ period: { ...selected, periodStart: "2026-07-02" } },
		{ period: { ...selected, periodEnd: "2026-09-29" } },
	]) {
		const f = fixture()
		const result = f.render(props)
		assert.equal(result.query.enabled, false)
		assert.match(result.html, /role="alert"/)
		assert.match(result.html, /annual income tax return/)
		assert.equal(f.requests.length, 0)
	}
})

test("loading, invalid-year and unavailable-session states never invent a date", () => {
	assert.match(fixture().render().html, /Loading the filing deadlines/)
	const invalid = fixture().render({ period: null })
	assert.equal(invalid.query.enabled, false)
	assert.match(invalid.html, /Enter a valid year and quarter/)
	assert.doesNotMatch(invalid.html, /November 19, 2026/)
	for (const identity of [
		{ session: null, isLoading: false },
		{ ...actor, isLoading: true },
	])
		assert.equal(fixture({ identity }).render().query.enabled, false)
	assert.equal(fixture({ state: { ...setup, companyId: null } }).render().query.enabled, false)
})

test("deadline errors retain the server explanation and provide retry", async () => {
	const f = fixture({ failure: new Error("Review the registered filing start date.") })
	const { tree, html } = f.render()
	assert.match(html, /Review the registered filing start date/)
	elements(tree, node => node.type === Button)[0].props.onClick()
	assert.equal(f.retried, 1)
	const rejected = fixture({
		response: async () => ({ ok: false, json: async () => ({ message: "Form not registered." }) }),
	})
	await assert.rejects(rejected.run(rejected.render().query), /Form not registered/)
})

test("provisional or unavailable dates are labeled and never replaced by the base deadline", async () => {
	const f = fixture({
		response: async url => ({
			ok: true,
			json: async () =>
				new URL(url, "http://localhost").searchParams.get("filingChannel") === "efps"
					? deadline(null, { status: "not_applicable", explanation: "Before filing registration." })
					: deadline("2026-05-15", { status: "needs_review" }),
		}),
	})
	await f.run(f.render().query)
	const { html } = f.render()
	assert.match(html, /Provisional — verify applicability/)
	assert.match(html, /Past deadline/)
	assert.match(html, /Not applicable/)
	assert.match(html, /Before filing registration/)
	assert.equal(
		(html.match(/November 15, 2026/g) ?? []).length,
		2,
		"base date remains in rule details only"
	)
})
