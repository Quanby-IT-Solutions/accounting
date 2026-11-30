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
const jsx = require("react/jsx-runtime")
const { renderToStaticMarkup } = require("react-dom/server")
const fixedNow = "2026-11-06T03:00:00Z"
class Clock extends Date {
	constructor(...args) {
		super(...(args.length ? args : [fixedNow]))
	}
	static now() {
		return new Date(fixedNow).getTime()
	}
}
function load(path, modules = {}, globals = {}) {
	const filename = resolve(root, path)
	const emitted = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
			esModuleInterop: true,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		emitted,
		{
			module,
			exports: module.exports,
			Date: Clock,
			Error,
			URL,
			URLSearchParams,
			AbortController,
			structuredClone,
			require(name) {
				if (name === "react/jsx-runtime") return jsx
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected isolated 2551Q dependency: ${name}`)
			},
			...globals,
		},
		{ filename }
	)
	return module.exports
}
const periods = load("apps/web/features/bir-compliance/lib/2551q-period.ts")
const quarter = periods.create2551QPeriod(2026, 3)
const json = value => JSON.parse(JSON.stringify(value))
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
const Button = ({ children, variant: _variant, size: _size, ...props }) =>
	React.createElement("button", props, children)
const Badge = ({ children }) => React.createElement("span", null, children)
const setup = { companyId: "company-a", registeredBirForms: ["2551Q"] }
const auth = { session: { user: { id: "actor-a" } }, isLoading: false }
const circular = "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20115-2026%20redacted.pdf"
function deadline(due, extra = {}) {
	return {
		adjustedDueDate: due,
		baseDueDate: "2026-10-25",
		status: "adjusted_calculated",
		rule: "25 days after the taxable quarter ends.",
		explanation: "Weekend and applicable extension adjustments applied.",
		adjustments: [],
		warnings: ["Review unlisted local holidays."],
		checkedThrough: "2026-10-28",
		companyRdo: "45",
		source: "https://www.bir.gov.ph/2551Q",
		...extra,
	}
}
function deadlineFixture({ state = setup, identity = auth, response, failure } = {}) {
	const queries = []
	const requests = []
	const cache = new Map()
	const refetch = []
	const component = load(
		"apps/web/features/bir-compliance/components/bir-2551q-deadlines.tsx",
		{
			"@tanstack/react-query": {
				useQuery(options) {
					queries.push(options)
					return {
						data: cache.get(JSON.stringify(options.queryKey)),
						isError: Boolean(failure),
						error: failure,
						refetch: () => refetch.push(true),
					}
				},
			},
			"@repo/contracts/bir-deadline-adjustments": {
				LOCAL_HOLIDAY_SCOPES: [{ id: "quezon-city", label: "Quezon City, NCR" }],
			},
			"@/app/(site)/(workspace)/accounting/components/setup-onboarding-context": {
				useSetupProgress: () => ({ state }),
			},
			"@/services/better-auth/context/auth-provider": { useAuth: () => identity },
			"@/core/components/ui/badge": { Badge },
			"@/core/components/ui/button": { Button },
		},
		{
			fetch: async (url, options) => {
				requests.push({ url, options })
				if (response) return response(url, options)
				const efps = new URL(url, "http://localhost").searchParams.get("filingChannel") === "efps"
				return {
					ok: true,
					json: async () =>
						deadline(efps ? "2026-10-29" : "2026-10-26", {
							adjustments: efps
								? [{ appliesTo: "filing", reason: "RMC 115-2026 eFPS extension", source: circular }]
								: [],
						}),
				}
			},
		}
	)
	const render = (props = {}) => {
		const tree = component.Bir2551QDeadlines({
			period: quarter,
			locality: "",
			onLocalityChange() {},
			...props,
		})
		return { tree, html: renderToStaticMarkup(tree), query: queries.at(-1) }
	}
	const run = async (query, signal = new AbortController().signal) => {
		const result = await query.queryFn({ signal })
		cache.set(JSON.stringify(query.queryKey), result)
		return result
	}
	return { render, run, requests, queries, refetch }
}
function elements(tree, predicate) {
	const found = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node)) return
		if (predicate(node)) found.push(node)
		walk(node.props.children)
		walk(node.props.headerChildren)
		walk(node.props.preparationControls)
	}
	walk(tree)
	return found
}
function text(node) {
	if (node === null || node === undefined || typeof node === "boolean") return ""
	if (Array.isArray(node)) return node.map(text).join("")
	if (React.isValidElement(node)) return text(node.props.children)
	return String(node)
}

test("deadline queries request both filing channels for the selected period and authenticated scope", async () => {
	const f = deadlineFixture()
	const { query } = f.render({ locality: "quezon-city", revision: 2 })
	assert.equal(query.enabled, true)
	assert.ok(query.queryKey.includes("company-a"))
	assert.ok(query.queryKey.includes("actor-a"))
	assert.ok(query.queryKey.includes("2026-07-01"))
	assert.ok(query.queryKey.includes("2026-09-30"))
	assert.ok(query.queryKey.includes("quezon-city"))
	const signal = new AbortController().signal
	await f.run(query, signal)
	assert.equal(f.requests.length, 2)
	for (const request of f.requests) {
		const url = new URL(request.url, "http://localhost")
		assert.equal(url.pathname, "/api/v1/bir-filing/deadline")
		assert.equal(url.searchParams.get("formType"), "2551Q")
		assert.equal(url.searchParams.get("periodStart"), "2026-07-01")
		assert.equal(url.searchParams.get("periodEnd"), "2026-09-30")
		assert.equal(url.searchParams.get("fiscalYearEndMonth"), "12")
		assert.equal(url.searchParams.get("locality"), "quezon-city")
		assert.equal(
			url.searchParams.has("companyId"),
			false,
			"server resolves the company from session"
		)
		assert.equal(request.options.signal, signal)
		assert.equal(request.options.cache, "no-store")
		assert.equal(request.options.method ?? "GET", "GET")
	}
	assert.deepEqual(
		f.requests.map(r => new URL(r.url, "http://localhost").searchParams.get("filingChannel")),
		["non_efps", "efps"]
	)
})

test("deadline cards show channel-specific dates, the extension source and past-deadline status", async () => {
	const f = deadlineFixture()
	await f.run(f.render().query)
	const { html } = f.render()
	assert.match(html, /eBIRForms \/ non-eFPS/)
	assert.match(html, /October 26, 2026/)
	assert.match(html, /eFPS/)
	assert.match(html, /October 29, 2026/)
	assert.match(html, /Past deadline/)
	assert.match(html, /RMC 115-2026 eFPS extension/)
	assert.ok(html.includes(circular))
	assert.match(html, /Base deadline: October 25, 2026/)
})

test("changing the quarter requests new dates without presenting the previous quarter's cached deadline", async () => {
	const f = deadlineFixture()
	const old = f.render()
	await f.run(old.query)
	const next = f.render({ period: periods.create2551QPeriod(2026, 4) })
	assert.notDeepEqual(json(next.query.queryKey), json(old.query.queryKey))
	assert.match(next.html, /Loading the filing deadlines/)
	assert.doesNotMatch(next.html, /October 26, 2026|October 29, 2026/)
	await f.run(next.query)
	assert.equal(
		new URL(f.requests[2].url, "http://localhost").searchParams.get("periodEnd"),
		"2026-12-31"
	)
})

test("saved fiscal deadlines use actual period dates and the saved fiscal year end in their request and cache key", async () => {
	const f = deadlineFixture()
	const calendar = f.render().query
	const fiscal = f.render({
		period: { ...quarter, label: "FY 2026 · Q4" },
		fiscalYearEndMonth: 9,
	}).query
	assert.notDeepEqual(json(fiscal.queryKey), json(calendar.queryKey))
	await f.run(fiscal)
	for (const request of f.requests) {
		const params = new URL(request.url, "http://localhost").searchParams
		assert.equal(params.get("periodStart"), "2026-07-01")
		assert.equal(params.get("periodEnd"), "2026-09-30")
		assert.equal(params.get("fiscalYearEndMonth"), "9")
	}
})

test("deadline loading, invalid-year and unavailable-session states never invent a deadline", () => {
	const loading = deadlineFixture().render()
	assert.match(loading.html, /role="status"/)
	assert.match(loading.html, /Loading the filing deadlines/)
	const invalid = deadlineFixture().render({ period: null })
	assert.equal(invalid.query.enabled, false)
	assert.match(invalid.html, /Enter a valid year and quarter/)
	assert.doesNotMatch(invalid.html, /October 26, 2026/)
	for (const identity of [
		{ session: null, isLoading: false },
		{ ...auth, isLoading: true },
	])
		assert.equal(deadlineFixture({ identity }).render().query.enabled, false)
	assert.equal(
		deadlineFixture({ state: { ...setup, companyId: null } }).render().query.enabled,
		false
	)
})

test("deadline errors expose retry and HTTP failures preserve the server explanation", async () => {
	const f = deadlineFixture({
		failure: new Error("Please review the registered filing start date."),
	})
	const { tree, html } = f.render()
	assert.match(html, /role="alert"/)
	assert.match(html, /Please review the registered filing start date/)
	elements(tree, node => node.type === Button && text(node) === "Retry deadline")[0].props.onClick()
	assert.equal(f.refetch.length, 1)
	const rejected = deadlineFixture({
		response: async () => ({ ok: false, json: async () => ({ message: "Form not registered." }) }),
	})
	await assert.rejects(rejected.run(rejected.render().query), /Form not registered/)
})

test("provisional and not-applicable deadline results are labeled without substituting a base date", async () => {
	const f = deadlineFixture({
		response: async url => ({
			ok: true,
			json: async () =>
				new URL(url, "http://localhost").searchParams.get("filingChannel") === "efps"
					? deadline(null, {
							status: "not_applicable",
							explanation: "Before the company's filing start.",
						})
					: deadline("2026-10-26", { status: "needs_review" }),
		}),
	})
	await f.run(f.render().query)
	const { html } = f.render()
	assert.match(html, /Provisional — verify applicability/)
	assert.match(html, /Not applicable/)
	assert.match(html, /Before the company&#x27;s filing start/)
})

function hooks() {
	const slots = []
	let index = 0
	let effects = []
	const unchanged = (a, b) =>
		a && a.length === b.length && b.every((value, i) => Object.is(value, a[i]))
	const runtime = {
		begin() {
			index = 0
		},
		useState(initial) {
			const position = index++
			if (!(position in slots))
				slots[position] = typeof initial === "function" ? initial() : initial
			return [
				slots[position],
				value => {
					slots[position] = typeof value === "function" ? value(slots[position]) : value
				},
			]
		},
		useRef(initial) {
			const position = index++
			return (slots[position] ??= { current: initial })
		},
		useMemo(callback, dependencies) {
			const position = index++
			if (!unchanged(slots[position]?.dependencies, dependencies))
				slots[position] = { dependencies, value: callback() }
			return slots[position].value
		},
		useCallback(callback, dependencies) {
			return runtime.useMemo(() => callback, dependencies)
		},
		useEffect(callback, dependencies) {
			const position = index++
			const previous = slots[position]
			if (!unchanged(previous?.dependencies, dependencies)) {
				const entry = { dependencies }
				slots[position] = entry
				effects.push(() => {
					previous?.cleanup?.()
					entry.cleanup = callback()
				})
			}
		},
		async flush() {
			const pending = effects
			effects = []
			pending.forEach(callback => callback())
			await settle()
		},
	}
	return runtime
}
const Container = ({ children }) => React.createElement("div", null, children)
const Select = Container
const Input = props => React.createElement("input", props)
const Modal = props =>
	React.createElement(
		"section",
		{ "data-modal-open": props.open },
		props.open ? props.preparationControls : null
	)
const Deadlines = ({ period }) =>
	React.createElement("section", { "data-deadline-period": period?.key })
const arithmetic = load("apps/web/features/bir-compliance/lib/tax-arithmetic.ts", {
	"./contact-number": load("apps/web/features/bir-compliance/lib/contact-number.ts"),
})
const realModel = load("apps/web/app/(site)/(workspace)/accounting/bir-forms/2551q-model.ts", {
	"@/features/bir-compliance/lib/tax-arithmetic": arithmetic,
})
function generated(id, year = 2026, quarterNumber = 3, status = "generated") {
	return {
		id,
		companyId: "company-a",
		branchId: null,
		reportType: "2551Q",
		...periods.create2551QPeriod(year, quarterNumber),
		status,
		summary: { calculationVersion: "exact-cent-v2", sourceCount: 1, percentageTaxDue: "30.00" },
		generatedAt: "2026-11-06T00:00:00Z",
	}
}
function saved(id, reportId = null, extra = {}) {
	return {
		id,
		branchId: null,
		formNumber: `SAVED-FORM-${id}`,
		status: "draft",
		reportRunId: reportId,
		periodStart: "2026-07-01",
		periodEnd: "2026-09-30",
		formData: {
			...realModel.createBlankBir2551QForm(),
			taxpayerName: "Test taxpayer",
			quarter: "third",
		},
		...extra,
	}
}
function workspaceFixture({
	reports = [],
	records = [],
	prepare,
	generate,
	reportTransition,
	regime = "non_vat",
	profileFailures = 0,
	templateFailures = 0,
	buildFailure = false,
	initialReportRunId,
} = {}) {
	const state = hooks()
	const preparations = [],
		generations = [],
		reportActions = [],
		navigations = [],
		persisted = [],
		notices = [],
		queryInputs = [],
		loads = [],
		builds = [],
		revoked = [],
		sourceChecks = []
	const timers = new Map()
	let generatingReport = false
	let pendingReportAction = null
	let nextTimer = 1,
		nextBlob = 1
	class PreviewURL extends URL {
		static createObjectURL() {
			return `blob:2551q-${nextBlob++}`
		}
		static revokeObjectURL(value) {
			revoked.push(value)
		}
	}
	const output = input => ({
		supported: true,
		reportRun: { id: input.reportRunId, summary: { sourceCount: 1 } },
		formData: {
			...realModel.createBlankBir2551QForm(),
			yearEndedYear: input.periodStart.slice(0, 4),
			quarter: ["first", "second", "third", "fourth"][
				Math.floor((Number(input.periodStart.slice(5, 7)) - 1) / 3)
			],
			scheduleRows: [{ atc: "PT010", taxableAmount: "1000.00", taxRate: "3", taxDue: "30.00" }],
		},
	})
	const transitionReport = async (kind, input) => {
		reportActions.push({ kind, input })
		pendingReportAction = kind
		try {
			const current = reports.find(report => report.id === input.id) ?? generated(input.id)
			const updated = reportTransition
				? await reportTransition(kind, input)
				: {
						...current,
						status:
							kind === "review" ? "reviewed" : kind === "finalize" ? "finalized" : "submitted",
					}
			reports = reports.map(report => (report.id === updated.id ? updated : report))
			return updated
		} finally {
			pendingReportAction = null
		}
	}
	const model = { ...realModel, validateBir2551QForm: () => ({}) }
	const component = load(
		"apps/web/app/(site)/(workspace)/accounting/bir-forms/2551q-workspace.tsx",
		{
			"react": state,
			"sonner": {
				toast: Object.fromEntries(
					["warning", "error", "success"].map(kind => [
						kind,
						(...args) => notices.push({ kind, args }),
					])
				),
			},
			"@/core/components/psms-module-page": {
				PsmsModulePage: ({ children, headerChildren }) =>
					React.createElement("main", null, headerChildren, children),
			},
			"@/core/components/ui/badge": { Badge },
			"@/core/components/ui/button": { Button },
			"@/core/components/ui/card": { Card: Container, CardContent: Container },
			"@/core/components/ui/row-actions-menu": { RowActionsMenu: ({ children }) => children },
			"@/core/components/ui/input": { Input },
			"@/core/components/ui/label": {
				Label: ({ children, ...props }) => React.createElement("label", props, children),
			},
			"@/core/components/ui/record-table-viewport": { RecordTableViewport: Container },
			"@/core/components/ui/select": {
				Select,
				SelectContent: Container,
				SelectItem: Container,
				SelectTrigger: Container,
				SelectValue: Container,
			},
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
			"@/features/accounting-fmis/bir-form-catalog": {
				getBirFormCatalogEntry: () => ({ title: "BIR Form 2551Q", formNo: "2551Q" }),
			},
			"@/features/bir-compliance/api/use-bir-compliance": {
				useReviewBirReportMutation: () => ({
					isPending: pendingReportAction === "review",
					mutateAsync: input => transitionReport("review", input),
				}),
				useFinalizeBirReportMutation: () => ({
					isPending: pendingReportAction === "finalize",
					mutateAsync: input => transitionReport("finalize", input),
				}),
				useSetBirReportStatusMutation: () => ({
					isPending: pendingReportAction === "submitted",
					mutateAsync: input => transitionReport("submitted", input),
				}),
				useGenerateBirReportMutation() {
					return {
						isPending: generatingReport,
						async mutateAsync(input) {
							generations.push(input)
							generatingReport = true
							try {
								return generate
									? await generate(input)
									: generated(
											71,
											Number(input.periodStart.slice(0, 4)),
											Math.ceil(Number(input.periodStart.slice(5, 7)) / 3)
										)
							} finally {
								generatingReport = false
							}
						},
					}
				},
				useBirReportsQuery(input) {
					queryInputs.push(input)
					return { data: reports, isPending: false, isError: false, isFetching: false }
				},
			},
			"@/features/bir-compliance/api/use-bir-form-workspace": {
				useBirFormWorkspace: () => ({
					persistedRecords: records,
					recordsQuery: { isPending: false, isError: false, isFetching: false },
					persistDraft: async input => {
						persisted.push(input)
						return { id: input.id ?? 100 }
					},
					prefillMutation: {
						isPending: false,
						mutateAsync: async input => {
							preparations.push(input)
							return prepare ? prepare(input) : output(input)
						},
					},
					isSaving: false,
				}),
			},
			"@/features/bir-compliance/api/use-validated-bir-source": {
				useValidatedBirSource: () => ({
					ready: true,
					reason: null,
					verify: async () => {
						sourceChecks.push(true)
						return true
					},
				}),
			},
			"@/features/bir-compliance/components/bir-2551q-deadlines": {
				Bir2551QDeadlines: Deadlines,
				format2551QDate: value =>
					new Intl.DateTimeFormat("en-PH", {
						timeZone: "Asia/Manila",
						month: "long",
						day: "numeric",
						year: "numeric",
					}).format(new Date(`${value}T00:00:00+08:00`)),
			},
			"@/features/bir-compliance/lib/2551q-period": periods,
			"@/features/bir-compliance/lib/form-draft": load(
				"apps/web/features/bir-compliance/lib/form-draft.ts"
			),
			"../components/setup-onboarding-context": { useSetupProgress: () => ({ state: setup }) },
			"../components/table-skeleton-rows": { TableSkeletonRows: () => null },
			"./2551q-form-modal": { Bir2551QFormModal: Modal },
			"./2551q-model": model,
			"./2551q-pdf": {
				BIR_2551Q_TEMPLATE_URL: "/template.pdf",
				BIR_2551Q_OVERLAY_REVISION: 1,
				loadBir2551QTemplate: async signal => {
					loads.push(signal)
					if (templateFailures-- > 0) throw new Error("The PDF template could not be loaded.")
					return new ArrayBuffer(8)
				},
				pdf2551QBlobFromBytes: bytes => new Blob([bytes], { type: "application/pdf" }),
				buildFilledBir2551Q: async form => {
					builds.push(form)
					if (buildFailure) throw new Error("The filled PDF could not be rendered.")
					return new Uint8Array(8)
				},
			},
		},
		{
			URL: PreviewURL,
			crypto: { randomUUID: () => "test-form-reference" },
			window: {
				location: { assign: value => navigations.push(value) },
				setTimeout(callback) {
					const id = nextTimer++
					timers.set(id, callback)
					return id
				},
				clearTimeout(id) {
					timers.delete(id)
				},
			},
			fetch: async url => ({
				ok: !(url.includes("company-profile") && profileFailures-- > 0),
				json: async () => ({ records: [{ businessTaxRegime: regime }] }),
			}),
		}
	)
	const render = () => {
		state.begin()
		const tree = component.Bir2551QWorkspace({ initialReportRunId })
		return { tree, html: renderToStaticMarkup(tree) }
	}
	const mount = async () => {
		render()
		await state.flush()
		render()
		await state.flush()
		return render()
	}
	const runTimers = async () => {
		const pending = [...timers.values()]
		timers.clear()
		pending.forEach(callback => callback())
		await settle()
	}
	return {
		render,
		mount,
		flush: state.flush,
		runTimers,
		preparations,
		generations,
		reportActions,
		navigations,
		persisted,
		notices,
		queryInputs,
		loads,
		builds,
		revoked,
		sourceChecks,
		output,
	}
}
const byId = (tree, id) => elements(tree, node => node.props.id === id)[0]
const button = (tree, label) =>
	elements(tree, node => node.type === Button && text(node) === label)[0]
const modal = view => elements(view.tree, node => node.type === Modal)[0].props
const select = (tree, id) => elements(tree, node => node.type === Select && byId(node, id))[0]
const loadButton = tree =>
	button(tree, "Load BIR report") ?? button(tree, "Reload linked BIR report")
async function openCreate(f) {
	const view = await f.mount()
	button(view.tree, "Create BIR Form 2551Q").props.onClick()
	return f.render()
}
function reportButton(tree, id) {
	const row = elements(
		tree,
		node => node.type === "tr" && text(node).startsWith(`BIR 2551Q #${id}`)
	)[0]
	return button(row, "Open form")
}

test("the table mirrors generated BIR Reports across all quarters and never lists standalone forms", async () => {
	const f = workspaceFixture({
		reports: [
			generated(31),
			generated(32, 2026, 2),
			generated(33, 2025, 3),
			{ ...generated(34), reportType: "2550Q" },
		],
		records: [saved(99)],
	})
	const view = await f.mount()
	for (const id of [31, 32, 33]) assert.match(view.html, new RegExp(`BIR 2551Q #${id}`))
	assert.doesNotMatch(
		view.html,
		/BIR 2551Q #34|SAVED-FORM-99|percentage-return-year|2551Q return period/
	)
	assert.deepEqual(json(f.queryInputs[0]), { reportType: "2551Q" })
	assert.equal(modal(view).open, false)
})

test("report 26 retains the BIR Reports period, status, source count and computed tax", async () => {
	const report = {
		...generated(26, 2026, 3, "finalized"),
		summary: { calculationVersion: "exact-cent-v2", sourceCount: 7, percentageTaxDue: "123.45" },
	}
	const independent = saved(99, null, {
		formData: {
			...realModel.createBlankBir2551QForm(),
			scheduleRows: [{ atc: "PT010", taxableAmount: "50000", taxRate: "3", taxDue: "1500" }],
		},
	})
	const f = workspaceFixture({ reports: [report], records: [independent] })
	const view = await f.mount()
	const row = elements(
		view.tree,
		node => node.type === "tr" && text(node).startsWith("BIR 2551Q #26")
	)[0]
	const cells = elements(row, node => node.type === "td").map(text)
	assert.deepEqual(cells.slice(0, 5), [
		"BIR 2551Q #26",
		"July 1, 2026 – September 30, 2026",
		"finalized",
		"7",
		"123.45",
	])
	assert.doesNotMatch(view.html, /SAVED-FORM-99|1,500\.00/)
})

test("Create opens a blank modal with its own period and deadline without preparing or persisting anything", async () => {
	const f = workspaceFixture({ reports: [generated(31)] })
	const view = await openCreate(f)
	const props = modal(view)
	assert.equal(props.open, true)
	assert.equal(props.preparationRequired, true)
	assert.ok(byId(props.preparationControls, "percentage-return-year"))
	assert.match(renderToStaticMarkup(props.preparationControls), /data-deadline-period="2026-Q3"/)
	assert.equal(props.previewSource, "blob:2551q-1")
	assert.equal(props.blankPreviewSource, "blob:2551q-1")
	assert.deepEqual(f.preparations, [])
	assert.deepEqual(f.persisted, [])
})

test("save and filled download are blocked before an explicit report load even when the empty source guard reports ready", async () => {
	const f = workspaceFixture({ reports: [generated(31)] })
	const props = modal(await openCreate(f))
	assert.equal(props.downloadDisabled, true)
	await props.onSave()
	await props.onDownload()
	assert.equal(f.persisted.length, 0)
	assert.equal(f.sourceChecks.length, 0)
	assert.equal(f.builds.length, 0)
	assert.equal(f.notices.filter(notice => notice.kind === "error").length, 2)
})

test("the modal loads the chosen existing report with its exact period and creates no separate report", async () => {
	const f = workspaceFixture({
		reports: [generated(31), generated(32, 2026, 2), generated(33, 2026, 2, "finalized")],
	})
	let view = await openCreate(f)
	select(view.tree, "percentage-return-quarter").props.onValueChange("2")
	view = f.render()
	select(view.tree, "percentage-source-report").props.onValueChange("33")
	view = f.render()
	loadButton(view.tree).props.onClick()
	await settle()
	const props = modal(f.render())
	assert.deepEqual(json(f.preparations), [
		{ formType: "2551Q", reportRunId: 33, periodStart: "2026-04-01", periodEnd: "2026-06-30" },
	])
	assert.equal(props.form.quarter, "second")
	assert.equal(props.sourceGenerated, true)
	assert.equal(props.preparationRequired, false)
	assert.equal(props.downloadDisabled, false)
	assert.equal(f.persisted.length, 0)
})

test("a quarter with no eligible report generates only through an explicit protected action, then loads its exact snapshot", async () => {
	const f = workspaceFixture({
		reports: [
			generated(31, 2026, 2),
			generated(32, 2026, 3, "voided"),
			{ ...generated(33), branchId: 5 },
		],
	})
	let view = await openCreate(f)
	assert.match(view.html, /No consolidated 2551Q report has been generated for this quarter/)
	assert.doesNotMatch(
		view.html,
		/accounting\/bir-reports|Open BIR Reports|Generate.*in BIR Reports/
	)
	assert.equal(loadButton(view.tree).props.disabled, true)
	assert.equal(button(view.tree, "Generate report").props.disabled, false)
	assert.equal(f.generations.length, 0)
	assert.equal(f.preparations.length, 0)
	assert.equal(reportButton(view.tree, 32).props.disabled, true)
	assert.equal(reportButton(view.tree, 33).props.disabled, true)
	button(view.tree, "Generate report").props.onClick()
	await settle()
	view = f.render()
	assert.deepEqual(json(f.generations), [
		{ reportType: "2551Q", periodStart: "2026-07-01", periodEnd: "2026-09-30" },
	])
	assert.match(view.html, /BIR 2551Q #71/)
	assert.equal(loadButton(view.tree).props.disabled, false)
	assert.equal(modal(view).preparationRequired, true)
	assert.equal(modal(view).downloadDisabled, true)
	assert.equal(f.preparations.length, 0)
	assert.equal(f.persisted.length, 0)
	loadButton(view.tree).props.onClick()
	await settle()
	assert.deepEqual(json(f.preparations), [
		{ formType: "2551Q", reportRunId: 71, periodStart: "2026-07-01", periodEnd: "2026-09-30" },
	])
	assert.equal(modal(f.render()).sourceGenerated, true)
	assert.equal(f.persisted.length, 0)
})

test("source generation failure stays visible and permits an explicit unchanged retry", async () => {
	let attempts = 0
	const f = workspaceFixture({
		generate: async () => {
			if (++attempts === 1) throw new Error("Posted percentage-tax sources need review.")
			return generated(72)
		},
	})
	let view = await openCreate(f)
	button(view.tree, "Generate report").props.onClick()
	await settle()
	view = f.render()
	assert.match(view.html, /Posted percentage-tax sources need review/)
	assert.match(view.html, /Review Tax Configuration/)
	assert.equal(loadButton(view.tree).props.disabled, true)
	assert.equal(f.preparations.length, 0)
	button(view.tree, "Generate report").props.onClick()
	await settle()
	view = f.render()
	assert.doesNotMatch(view.html, /Posted percentage-tax sources need review/)
	assert.match(view.html, /BIR 2551Q #72/)
	assert.deepEqual(json(f.generations[1]), json(f.generations[0]))
	assert.equal(f.persisted.length, 0)
})

test("invalid or future periods cannot generate a report and VAT workspaces remain read-only", async () => {
	const f = workspaceFixture()
	let view = await openCreate(f)
	for (const year of ["", "202", "2027"]) {
		byId(view.tree, "percentage-return-year").props.onChange({ target: { value: year } })
		view = f.render()
		const action = button(view.tree, "Generate report")
		assert.equal(action.props.disabled, true)
		action.props.onClick()
		await settle()
		assert.equal(f.generations.length, 0)
	}
	const vat = workspaceFixture({ regime: "vat" })
	view = await vat.mount()
	assert.equal(button(view.tree, "Create BIR Form 2551Q").props.disabled, true)
	button(view.tree, "Create BIR Form 2551Q").props.onClick()
	view = vat.render()
	assert.equal(button(view.tree, "Generate report"), undefined)
	assert.equal(vat.generations.length, 0)
})

test("generation rejects foreign, wrong-period, branch and voided report responses", async () => {
	for (const patch of [
		{ companyId: "other-company" },
		{ periodStart: "2026-04-01", periodEnd: "2026-06-30" },
		{ branchId: 5 },
		{ status: "voided" },
		{ reportType: "2550Q" },
	]) {
		const f = workspaceFixture({ generate: async () => ({ ...generated(73), ...patch }) })
		const view = await openCreate(f)
		button(view.tree, "Generate report").props.onClick()
		await settle()
		const next = f.render()
		assert.match(next.html, /does not match this company/)
		assert.doesNotMatch(next.html, /BIR 2551Q #73/)
		assert.equal(loadButton(next.tree).props.disabled, true)
		assert.equal(f.preparations.length, 0)
		assert.equal(f.persisted.length, 0)
	}
})

test("period changes and modal close ignore late generation responses and prevent duplicate in-flight clicks", async () => {
	for (const action of ["period", "close"]) {
		let resolve
		const pending = new Promise(done => {
			resolve = done
		})
		const f = workspaceFixture({ generate: () => pending })
		let view = await openCreate(f)
		const generate = button(view.tree, "Generate report")
		generate.props.onClick()
		generate.props.onClick()
		assert.equal(f.generations.length, 1)
		view = f.render()
		assert.equal(button(view.tree, "Generating report…").props.disabled, true)
		if (action === "period") select(view.tree, "percentage-return-quarter").props.onValueChange("2")
		else modal(view).onOpenChange(false)
		resolve(generated(74))
		await settle()
		view = f.render()
		assert.doesNotMatch(view.html, /BIR 2551Q #74/)
		assert.equal(f.preparations.length, 0)
		assert.equal(f.persisted.length, 0)
		assert.equal(modal(view).preparationRequired, true)
	}
})

test("the report register excludes cached records from another company", async () => {
	const f = workspaceFixture({
		reports: [generated(31), { ...generated(99), companyId: "other-company" }],
	})
	const view = await f.mount()
	assert.match(view.html, /BIR 2551Q #31/)
	assert.doesNotMatch(view.html, /BIR 2551Q #99/)
})

test("changing an unsaved quarter clears its loaded snapshot and manual amounts while the table remains unchanged", async () => {
	const f = workspaceFixture({ reports: [generated(31), generated(32, 2026, 2)] })
	let view = await openCreate(f)
	loadButton(view.tree).props.onClick()
	await settle()
	view = f.render()
	let props = modal(view)
	props.onFormChange({
		...props.form,
		creditablePercentageTaxWithheld: "50.00",
		taxPaidPreviously: "20.00",
		surcharge: "5.00",
	})
	view = f.render()
	select(view.tree, "percentage-return-quarter").props.onValueChange("2")
	view = f.render()
	props = modal(view)
	assert.equal(props.preparationRequired, true)
	assert.equal(props.sourceGenerated, false)
	assert.equal(props.form.quarter, "second")
	for (const field of ["creditablePercentageTaxWithheld", "taxPaidPreviously", "surcharge"])
		assert.equal(props.form[field], "")
	assert.ok(props.form.scheduleRows.every(row => row.taxableAmount === "" && row.taxDue === ""))
	assert.equal(props.downloadDisabled, true)
	assert.match(view.html, /BIR 2551Q #31/)
	assert.match(view.html, /BIR 2551Q #32/)
})

test("reloading the same linked report refreshes source amounts while preserving entered credits and penalties", async () => {
	let calls = 0
	const f = workspaceFixture({
		reports: [generated(26)],
		prepare(input) {
			const result = f.output(input)
			return {
				...result,
				formData: {
					...result.formData,
					scheduleRows: [
						{
							atc: "PT010",
							taxableAmount: ++calls === 1 ? "1000.00" : "2000.00",
							taxRate: "3",
							taxDue: calls === 1 ? "30.00" : "60.00",
						},
					],
				},
			}
		},
	})
	let view = await openCreate(f)
	loadButton(view.tree).props.onClick()
	await settle()
	view = f.render()
	let props = modal(view)
	props.onFormChange({
		...props.form,
		creditablePercentageTaxWithheld: "5.00",
		taxPaidPreviously: "4.00",
		surcharge: "3.00",
	})
	view = f.render()
	loadButton(view.tree).props.onClick()
	await settle()
	props = modal(f.render())
	assert.equal(f.preparations.length, 2)
	assert.ok(f.preparations.every(input => input.reportRunId === 26))
	assert.equal(props.form.scheduleRows[0].taxableAmount, "2000.00")
	assert.equal(props.form.scheduleRows[0].taxDue, "60.00")
	assert.equal(props.form.creditablePercentageTaxWithheld, "5.00")
	assert.equal(props.form.taxPaidPreviously, "4.00")
	assert.equal(props.form.surcharge, "3.00")
})

test("period changes and closing the modal suppress stale report-load responses", async () => {
	for (const close of [false, true]) {
		let resolve
		const pending = new Promise(complete => {
			resolve = complete
		})
		const f = workspaceFixture({ reports: [generated(31)], prepare: () => pending })
		let view = await openCreate(f)
		loadButton(view.tree).props.onClick()
		await settle()
		if (close) modal(view).onOpenChange(false)
		else byId(view.tree, "percentage-return-year").props.onChange({ target: { value: "2025" } })
		resolve(f.output({ reportRunId: 31, periodStart: "2026-07-01" }))
		await settle()
		view = f.render()
		assert.equal(modal(view).open, !close)
		assert.equal(modal(view).preparationRequired, true)
		if (!close) assert.equal(modal(view).form.yearEndedYear, "2025")
	}
})

test("row opening and report deep links select the existing run without implicitly loading it", async () => {
	const f = workspaceFixture({ reports: [generated(31)] })
	let view = await f.mount()
	reportButton(view.tree, 31).props.onClick()
	view = f.render()
	assert.equal(modal(view).open, true)
	assert.match(view.html, /BIR 2551Q #31 · generated/)
	assert.equal(f.preparations.length, 0)
	const linked = workspaceFixture({ reports: [generated(31)], initialReportRunId: 31 })
	const deepLink = await linked.mount()
	assert.equal(modal(deepLink).open, true)
	assert.equal(linked.preparations.length, 0)
})

test("an invalid or voided report deep link stays blocked", async () => {
	for (const reports of [[], [generated(31, 2026, 3, "voided")]]) {
		const f = workspaceFixture({ reports, initialReportRunId: 31 })
		const view = await f.mount()
		assert.equal(modal(view).open, false)
		assert.match(view.html, /report is unavailable/)
		assert.equal(f.preparations.length, 0)
	}
})

test("saved linked forms open by report identity with their fiscal period and credits preserved", async () => {
	const fiscal = saved(4, 31, {
		formData: {
			...realModel.createBlankBir2551QForm(),
			periodType: "fiscal",
			yearEndedMonth: "09",
			yearEndedYear: "2026",
			quarter: "fourth",
			taxPaidPreviously: "42.00",
		},
	})
	const f = workspaceFixture({ reports: [generated(31)], records: [fiscal, saved(99)] })
	let view = await f.mount()
	reportButton(view.tree, 31).props.onClick()
	view = f.render()
	const props = modal(view)
	assert.equal(props.editing, true)
	assert.equal(props.form.periodType, "fiscal")
	assert.equal(props.form.quarter, "fourth")
	assert.equal(props.form.taxPaidPreviously, "42.00")
	assert.equal(byId(props.preparationControls, "percentage-return-year"), undefined)
	assert.match(view.html, /FY 2026 · Q4/)
	assert.match(view.html, /July 1, 2026 – September 30, 2026/)
	assert.doesNotMatch(view.html, /October 1, 2026 – December 31, 2026/)
	const deadlines = elements(props.preparationControls, node => node.type === Deadlines)[0]
	assert.equal(deadlines.props.fiscalYearEndMonth, 9)
	assert.equal(deadlines.props.period.periodStart, "2026-07-01")
	assert.equal(f.preparations.length, 0)
})

test("report loading failures remain in the modal with recovery links and clear after changing the period", async () => {
	const f = workspaceFixture({
		reports: [generated(31)],
		prepare: async () => {
			throw new Error("This source report needs review.")
		},
	})
	let view = await openCreate(f)
	loadButton(view.tree).props.onClick()
	await settle()
	view = f.render()
	assert.match(view.html, /This source report needs review/)
	assert.match(view.html, /Review Tax Configuration/)
	byId(view.tree, "percentage-return-year").props.onChange({ target: { value: "2025" } })
	assert.doesNotMatch(f.render().html, /This source report needs review/)
})

test("blank PDF bytes are loaded once and retry revokes the previous blob without using the public template URL as the iframe", async () => {
	const f = workspaceFixture()
	let view = await openCreate(f)
	assert.equal(f.loads.length, 1)
	assert.equal(modal(view).previewSource, "blob:2551q-1")
	modal(view).onRetryPreview()
	f.render()
	await f.flush()
	view = f.render()
	assert.equal(f.loads.length, 2)
	assert.equal(f.loads[0].aborted, true)
	assert.ok(f.revoked.includes("blob:2551q-1"))
	assert.equal(modal(view).blankPreviewSource, "blob:2551q-2")
})

test("opening Create keeps a template-load error visible until retry supplies verified bytes", async () => {
	const f = workspaceFixture({ templateFailures: 1 })
	let view = await openCreate(f)
	assert.equal(modal(view).previewSource, "")
	assert.equal(modal(view).previewError, "The PDF template could not be loaded.")
	modal(view).onRetryPreview()
	f.render()
	await f.flush()
	view = f.render()
	assert.equal(modal(view).previewError, null)
	assert.equal(modal(view).previewSource, "blob:2551q-1")
})

test("a failed filled-preview render falls back to the valid blank blob and exposes the error", async () => {
	const f = workspaceFixture({ reports: [generated(31)], buildFailure: true })
	let view = await openCreate(f)
	loadButton(view.tree).props.onClick()
	await settle()
	f.render()
	await f.flush()
	await f.runTimers()
	view = f.render()
	assert.equal(modal(view).previewSource, "blob:2551q-1")
	assert.equal(modal(view).previewError, "The filled PDF could not be rendered.")
})

test("a failed company-profile read blocks Create and retries without claiming tax setup is missing", async () => {
	const f = workspaceFixture({ profileFailures: 1 })
	let view = await f.mount()
	assert.match(view.html, /Unable to load Company Profile/)
	assert.doesNotMatch(view.html, /Business tax registration is not configured/)
	assert.equal(button(view.tree, "Create BIR Form 2551Q").props.disabled, true)
	button(view.tree, "Retry Company Profile").props.onClick()
	f.render()
	await f.flush()
	view = f.render()
	assert.equal(button(view.tree, "Create BIR Form 2551Q").props.disabled, false)
})

function reportAction(tree, id, label) {
	const row = elements(
		tree,
		node => node.type === "tr" && text(node).startsWith(`BIR 2551Q #${id}`)
	)[0]
	return row ? button(row, label) : undefined
}

test("2551Q rows keep review, finalize and actual-submission actions explicit and open payment drafts from exact finalized reports", async () => {
	const f = workspaceFixture({
		reports: [
			generated(80, 2026, 3, "draft"),
			generated(81),
			generated(82, 2026, 3, "reviewed"),
			generated(83, 2026, 3, "finalized"),
			generated(84, 2026, 3, "submitted"),
			generated(85, 2026, 3, "voided"),
		],
	})
	let view = await f.mount()
	assert.equal(f.reportActions.length, 0)
	assert.equal(f.navigations.length, 0)
	for (const id of [80, 81]) assert.ok(reportAction(view.tree, id, "Review"))
	assert.ok(reportAction(view.tree, 82, "Finalize"))
	assert.ok(reportAction(view.tree, 83, "Mark Submitted"))
	assert.ok(reportAction(view.tree, 83, "Create payment form"))
	assert.ok(reportAction(view.tree, 84, "Create payment form"))
	assert.equal(reportAction(view.tree, 81, "Create payment form"), undefined)
	assert.equal(reportAction(view.tree, 85, "Review"), undefined)
	assert.equal(reportAction(view.tree, 85, "Create payment form"), undefined)
	assert.ok(reportAction(view.tree, 81, "Open form"))
	for (const [id, label] of [
		[80, "Review"],
		[81, "Review"],
		[82, "Finalize"],
		[83, "Mark Submitted"],
	]) {
		reportAction(view.tree, id, label).props.onClick()
		await settle()
		view = f.render()
	}
	assert.deepEqual(json(f.reportActions), [
		{ kind: "review", input: { id: 80 } },
		{ kind: "review", input: { id: 81 } },
		{ kind: "finalize", input: { id: 82 } },
		{ kind: "submitted", input: { id: 83, status: "submitted" } },
	])
	assert.equal(reportAction(view.tree, 80, "Review"), undefined)
	assert.ok(reportAction(view.tree, 80, "Finalize"))
	assert.ok(reportAction(view.tree, 82, "Mark Submitted"))
	assert.equal(reportAction(view.tree, 83, "Mark Submitted"), undefined)
	reportAction(view.tree, 84, "Create payment form").props.onClick()
	assert.deepEqual(f.navigations, ["/accounting/bir-forms/0605?reportRunId=84"])
	assert.equal(f.persisted.length, 0)
	assert.equal(f.preparations.length, 0)
	assert.equal(f.generations.length, 0)
})

test("report lifecycle controls share a pending guard and show rejected transitions without changing saved status", async () => {
	let reject
	const pending = new Promise((_resolve, fail) => {
		reject = fail
	})
	const f = workspaceFixture({
		reports: [
			generated(81),
			generated(82, 2026, 3, "reviewed"),
			generated(83, 2026, 3, "finalized"),
		],
		reportTransition: () => pending,
	})
	let view = await f.mount()
	const review = reportAction(view.tree, 81, "Review")
	const finalize = reportAction(view.tree, 82, "Finalize")
	review.props.onClick()
	review.props.onClick()
	finalize.props.onClick()
	assert.equal(f.reportActions.length, 1)
	view = f.render()
	for (const [id, label] of [
		[81, "Review"],
		[82, "Finalize"],
		[83, "Mark Submitted"],
		[83, "Create payment form"],
		[81, "Open form"],
	])
		assert.equal(reportAction(view.tree, id, label).props.disabled, true)
	reportAction(view.tree, 83, "Create payment form").props.onClick()
	assert.equal(f.navigations.length, 0)
	reject(new Error("Source report has changed. Review the current records."))
	await settle()
	view = f.render()
	assert.match(view.html, /Source report has changed/)
	assert.equal(reportAction(view.tree, 81, "Review").props.disabled, false)
	assert.equal(reportAction(view.tree, 81, "Finalize"), undefined)
	assert.equal(f.reportActions.length, 1)
	assert.equal(f.persisted.length, 0)
})

test("foreign and branch reports cannot expose lifecycle or payment actions, and VAT history stays read-only", async () => {
	for (const regime of ["non_vat", "vat"]) {
		const f = workspaceFixture({
			regime,
			reports: [
				{ ...generated(90, 2026, 3, "finalized"), companyId: "other-company" },
				{ ...generated(91, 2026, 3, "finalized"), branchId: 5 },
				generated(92, 2026, 3, "finalized"),
			],
		})
		const view = await f.mount()
		assert.equal(reportAction(view.tree, 90, "Create payment form"), undefined)
		assert.equal(reportAction(view.tree, 91, "Create payment form"), undefined)
		assert.equal(reportAction(view.tree, 91, "Mark Submitted"), undefined)
		if (regime === "vat") {
			assert.equal(reportAction(view.tree, 92, "Create payment form"), undefined)
			assert.equal(reportAction(view.tree, 92, "Mark Submitted"), undefined)
		} else assert.ok(reportAction(view.tree, 92, "Create payment form"))
		assert.equal(f.reportActions.length, 0)
		assert.equal(f.navigations.length, 0)
	}
})
