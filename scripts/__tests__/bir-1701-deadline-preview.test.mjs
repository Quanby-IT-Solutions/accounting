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
const plain = value => JSON.parse(JSON.stringify(value))
function load(path, modules = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Error,
			URLSearchParams,
			AbortController,
			require(name) {
				if (name === "react/jsx-runtime") return require(name)
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected deadline preview import: ${name}`)
			},
			...globals,
		}
	)
	return module.exports
}
const base = load("packages/contracts/src/bir-filing.ts")
const rules = load("packages/contracts/src/bir-deadline-adjustments.ts", {
	"./bir-filing.js": base,
})
function elements(tree, predicate) {
	const found = []
	function visit(node) {
		if (Array.isArray(node)) return node.forEach(visit)
		if (!React.isValidElement(node)) return
		if (predicate(node)) found.push(node)
		visit(node.props.children)
	}
	visit(tree)
	return found
}
const text = value =>
	Array.isArray(value)
		? value.map(text).join("")
		: React.isValidElement(value)
			? text(value.props.children)
			: value == null || typeof value === "boolean"
				? ""
				: String(value)
const reply = (data, status = 200) => ({ ok: status < 400, json: async () => data })
const deferred = () => {
	let resolve
	const promise = new Promise(accept => {
		resolve = accept
	})
	return { promise, resolve }
}
function fixture({
	formType = "1701",
	now = "2026-11-06T03:00:00Z",
	registrations = [
		{ formType: "1701", filingStartDate: "2024-01-01" },
		{ formType: "2550Q", filingStartDate: "2024-01-01" },
	],
	response,
} = {}) {
	class Clock extends Date {
		constructor(...args) {
			super(...(args.length ? args : [now]))
		}
		static now() {
			return new Date(now).getTime()
		}
	}
	const slots = [],
		cache = new Map(),
		fetching = new Set(),
		requests = [],
		queries = []
	const setup = { companyId: "company-a", registeredBirForms: registrations }
	const identity = { session: { user: { id: "actor-a" } }, isLoading: false }
	let cursor = 0,
		tree,
		currentQuery,
		retries = 0,
		retryRequest
	async function run(query = currentQuery, signal = new AbortController().signal) {
		assert.equal(query.enabled, true, "only an enabled period may request a deadline")
		const key = JSON.stringify(query.queryKey)
		fetching.add(key)
		try {
			const data = await query.queryFn({ signal })
			cache.set(key, { data })
			return data
		} catch (error) {
			cache.set(key, { error })
			throw error
		} finally {
			fetching.delete(key)
		}
	}
	const { BirDeadlinePreview } = load(
		"apps/web/features/bir-compliance/bir-deadline-preview.tsx",
		{
			"react": {
				useState(initial) {
					const i = cursor++
					if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial
					return [
						slots[i],
						next => {
							slots[i] = typeof next === "function" ? next(slots[i]) : next
						},
					]
				},
			},
			"@tanstack/react-query": {
				useQuery(query) {
					currentQuery = query
					queries.push(query)
					const key = JSON.stringify(query.queryKey),
						entry = cache.get(key)
					return {
						...entry,
						isError: Boolean(entry?.error),
						isFetching: fetching.has(key) || Boolean(query.enabled && !entry),
						refetch: () => {
							retries++
							retryRequest = run(query).catch(() => {})
							return retryRequest
						},
					}
				},
			},
			"@repo/contracts/bir-deadline-adjustments": rules,
			"@/app/(site)/(workspace)/accounting/components/setup-onboarding-context": {
				useSetupProgress: () => ({ state: setup }),
			},
			"@/services/better-auth/context/auth-provider": { useAuth: () => identity },
			"./bir-deadline-preview.module.css": {
				default: new Proxy({}, { get: (_, key) => String(key) }),
				__esModule: true,
			},
		},
		{
			Date: Clock,
			fetch: async (url, options = {}) => {
				assert.equal(options.method ?? "GET", "GET", "a deadline preview cannot write records")
				const request = {
					url,
					options,
					params: new URL(url, "https://frontend.invalid").searchParams,
				}
				requests.push(request)
				if (response) {
					const custom = await response(request)
					if (custom) return custom
				}
				const input = Object.fromEntries(request.params)
				input.fiscalYearEndMonth = Number(input.fiscalYearEndMonth)
				try {
					return reply(
						rules.calculateAdjustedBirDeadline(input, setup.registeredBirForms, { rdoCode: "048" })
					)
				} catch (error) {
					return reply({ message: error.message }, 400)
				}
			},
		}
	)
	function render() {
		cursor = 0
		tree = BirDeadlinePreview({ formType })
		return { tree, html: renderToStaticMarkup(tree), query: currentQuery }
	}
	function control(label) {
		const field = elements(
			tree,
			node => node.type === "label" && text(node).trim().startsWith(label)
		)[0]
		assert.ok(field, `Missing deadline field: ${label}`)
		return elements(field, node => ["input", "select"].includes(node.type))[0]
	}
	render()
	return {
		setup,
		identity,
		requests,
		queries,
		run,
		render,
		control,
		get retries() {
			return retries
		},
		change(label, value) {
			control(label).props.onChange({ target: { value } })
			return render()
		},
		async retry() {
			const button = elements(tree, node => node.type === "button" && /retry/i.test(text(node)))[0]
			assert.ok(button, "deadline errors expose a retry action")
			await button.props.onClick()
			await retryRequest
			return render()
		},
	}
}
function dates(tree) {
	return elements(tree, node => node.type === "time").map(node => node.props.dateTime)
}

test("1701 immediately derives its Manila tax year and reads both filing-channel alternatives without assigning one", async () => {
	const f = fixture(),
		first = f.render()
	assert.equal(f.control("Tax year").props.value, "2026")
	assert.equal(f.control("Filing channel").props.value, "unknown")
	assert.match(first.html, /Both filing channels/)
	assert.equal(
		elements(first.tree, node => node.type === "input" && node.props.type === "date").length,
		0
	)
	assert.equal(first.query.enabled, true)
	assert.equal(first.query.staleTime, 0)
	for (const item of ["company-a", "actor-a", "1701", "2026-01-01", "2026-12-31", "unknown"])
		assert.ok(first.query.queryKey.includes(item))
	const signal = new AbortController().signal,
		data = await f.run(first.query, signal)
	assert.deepEqual(plain(data.map(item => item.channel)), ["non_efps", "efps"])
	assert.equal(f.requests.length, 2)
	for (const request of f.requests) {
		assert.equal(
			new URL(request.url, "https://frontend.invalid").pathname,
			"/api/v1/bir-filing/deadline"
		)
		assert.equal(request.params.get("formType"), "1701")
		assert.equal(request.params.get("periodStart"), "2026-01-01")
		assert.equal(request.params.get("periodEnd"), "2026-12-31")
		assert.equal(request.params.get("fiscalYearEndMonth"), "12")
		assert.equal(request.params.has("companyId"), false)
		assert.equal(request.options.signal, signal)
		assert.equal(request.options.cache, "no-store")
	}
	assert.equal(f.control("Filing channel").props.value, "unknown")
	const rendered = f.render()
	assert.match(rendered.html, /April 15, 2027/)
	assert.ok(dates(rendered.tree).includes("2027-04-15"))
	assert.ok(data.every(item => item.deadline.finalDueDate === null))
	assert.match(rendered.html, /provisional|needs review/i)
})

test("the default tax year follows Philippine New Year rather than the UTC calendar", () => {
	for (const [now, year] of [
		["2026-12-31T15:59:59Z", "2026"],
		["2026-12-31T16:00:00Z", "2027"],
	]) {
		const f = fixture({ now }),
			view = f.render()
		assert.equal(f.control("Tax year").props.value, year)
		assert.ok(view.query.queryKey.includes(`${year}-01-01`))
		assert.ok(view.query.queryKey.includes(`${year}-12-31`))
	}
})

test("the real CY2025 extension displays its adjusted deadline and statutory base separately", async () => {
	const f = fixture()
	const next = f.change("Tax year", "2025"),
		data = await f.run(next.query)
	assert.ok(
		data.every(
			item =>
				item.deadline.baseDueDate === "2026-04-15" && item.deadline.adjustedDueDate === "2026-05-15"
		)
	)
	const view = f.render()
	assert.match(view.html, /May 15, 2026/)
	assert.match(view.html, /Base filing deadline: 2026-04-15/)
	assert.ok(dates(view.tree).includes("2026-05-15"))
	assert.match(view.html, /RMC 30-2026/)
})

test("uncovered due years show only the statutory base with an explicit review status", async () => {
	const f = fixture(),
		next = f.change("Tax year", "2027"),
		data = await f.run(next.query)
	assert.ok(
		data.every(
			item =>
				item.deadline.baseDueDate === "2028-04-15" &&
				item.deadline.adjustedDueDate === null &&
				item.deadline.status === "needs_review"
		)
	)
	const view = f.render()
	assert.match(view.html, /April 15, 2028/)
	assert.ok(dates(view.tree).includes("2028-04-15"))
	assert.match(view.html, /Needs review/i)
	assert.match(view.html, /2025-2027 only/)
})

test("incomplete and unsupported years disable requests and never retain the preceding year's date", async () => {
	const f = fixture()
	await f.run()
	f.render()
	for (const invalid of ["", "202", "1899", "2026.5", "2e3", "9999", "10000"]) {
		const view = f.change("Tax year", invalid)
		assert.equal(view.query.enabled, false, invalid)
		assert.equal(dates(view.tree).length, 0, invalid)
	}
	assert.equal(f.requests.length, 2)
})

test("a late previous-year response and changes of locality or authenticated workspace cannot replace current results", async () => {
	const pending = deferred()
	const f = fixture({
		response: async request => {
			if (request.params.get("periodEnd") === "2026-12-31") await pending.promise
		},
	})
	const old = f.render(),
		running = f.run(old.query)
	const next = f.change("Tax year", "2025")
	assert.notEqual(JSON.stringify(next.query.queryKey), JSON.stringify(old.query.queryKey))
	assert.equal(dates(next.tree).length, 0)
	await f.run(next.query)
	assert.match(f.render().html, /May 15, 2026/)
	pending.resolve()
	await running
	assert.doesNotMatch(f.render().html, /April 15, 2027/)
	const local = f.change("Local holiday scope", "ncr")
	assert.ok(local.query.queryKey.includes("ncr"))
	assert.equal(dates(local.tree).length, 0)
	await f.run(local.query)
	assert.ok(f.requests.slice(-2).every(request => request.params.get("locality") === "ncr"))
	f.identity.session.user.id = "actor-b"
	assert.equal(dates(f.render().tree).length, 0)
	assert.ok(f.render().query.queryKey.includes("actor-b"))
	f.setup.companyId = "company-b"
	assert.equal(dates(f.render().tree).length, 0)
	assert.ok(f.render().query.queryKey.includes("company-b"))
	f.setup.registeredBirForms = [{ formType: "1701", filingStartDate: "2025-01-01" }]
	assert.ok(JSON.stringify(f.render().query.queryKey).includes("2025-01-01"))
})

test("an explicit channel selection narrows the preview without inventing a company setting", async () => {
	const f = fixture(),
		before = plain(f.setup)
	const selected = f.change("Filing channel", "efps"),
		data = await f.run(selected.query)
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].params.get("filingChannel"), "efps")
	assert.deepEqual(plain(data.map(item => item.channel)), ["efps"])
	assert.deepEqual(plain(f.setup), before)
})

test("registration start-date and historical-period guards remain visible instead of inventing a date", async () => {
	for (const { registrations, year, expected } of [
		{
			registrations: [{ formType: "1701" }],
			year: "2026",
			expected: /unambiguous filing start date/,
		},
		{
			registrations: [{ formType: "1701", filingStartDate: "2026-05-01" }],
			year: "2026",
			expected: /Registration begins during this period/,
		},
		{
			registrations: [{ formType: "1701", filingStartDate: "2026-01-01" }],
			year: "2025",
			expected: /before the registered filing start date/,
		},
		{
			registrations: [{ formType: "1701", filingStartDate: "2020-01-01" }],
			year: "2023",
			expected: /Historical periods before 2024/,
		},
	]) {
		const f = fixture({ registrations }),
			view = f.change("Tax year", year)
		await f.run(view.query)
		const result = f.render()
		assert.equal(dates(result.tree).length, 0)
		assert.match(result.html, expected)
	}
})

test("deadline read errors expose retry and unauthenticated or unassigned states do not request dates", async () => {
	let failed = true
	const f = fixture({
		response: () => (failed ? reply({ message: "Deadline service unavailable." }, 503) : undefined),
	})
	await assert.rejects(f.run(), /Deadline service unavailable/)
	assert.match(f.render().html, /Deadline service unavailable/)
	failed = false
	const retried = await f.retry()
	assert.equal(f.retries, 1)
	assert.match(retried.html, /April 15, 2027/)
	for (const modify of [
		f => {
			f.identity.session = null
		},
		f => {
			f.identity.isLoading = true
		},
		f => {
			f.setup.companyId = ""
		},
	]) {
		const absent = fixture()
		modify(absent)
		assert.equal(absent.render().query.enabled, false)
		assert.equal(absent.requests.length, 0)
	}
	const unregistered = fixture({
		registrations: [{ formType: "2550Q", filingStartDate: "2024-01-01" }],
	})
	await assert.rejects(unregistered.run(), /not registered/)
	assert.match(unregistered.render().html, /not registered/)
	assert.equal(dates(unregistered.render().tree).length, 0)
})

test("other forms retain blank manual period fields and a single unknown-channel request", async () => {
	const f = fixture({ formType: "2550Q" }),
		first = f.render()
	assert.equal(first.query.enabled, false)
	assert.equal(f.control("Period start").props.value, "")
	assert.equal(f.control("Period end").props.value, "")
	assert.equal(f.control("Filing channel").props.value, "unknown")
	assert.equal(
		elements(first.tree, node => node.type === "input" && node.props.type === "number").length,
		0
	)
	f.change("Period start", "2026-01-01")
	const selected = f.change("Period end", "2026-03-31"),
		data = await f.run(selected.query)
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].params.get("filingChannel"), "unknown")
	assert.equal(data[0].channel, "unknown")
	assert.equal(data[0].deadline.baseDueDate, null)
	assert.match(f.render().html, /Select the filing channel/)
})
