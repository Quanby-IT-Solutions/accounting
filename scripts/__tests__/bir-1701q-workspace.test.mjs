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
class Clock extends Date {
	constructor(...args) {
		super(...(args.length ? args : ["2026-11-06T03:00:00Z"]))
	}
}
const settle = async () => {
	for (let i = 0; i < 30; i++) await Promise.resolve()
}
const json = value => JSON.parse(JSON.stringify(value))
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
			AbortController,
			structuredClone,
			require(name) {
				if (name === "react/jsx-runtime") return jsx
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected 1701Q dependency: ${name}`)
			},
			...globals,
		},
		{ filename }
	)
	return module.exports
}
const arithmetic = load("apps/web/features/bir-compliance/lib/tax-arithmetic.ts", {
	"./contact-number": load("apps/web/features/bir-compliance/lib/contact-number.ts"),
})
const model = load("apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-model.ts", {
	"@/features/bir-compliance/lib/tax-arithmetic": arithmetic,
})
const periods = load("apps/web/features/bir-compliance/lib/1701q-period.ts")
const drafts = load("apps/web/features/bir-compliance/lib/form-draft.ts")
function hooks() {
	const slots = []
	let index = 0,
		effects = []
	const same = (a, b) => a && a.length === b.length && b.every((item, i) => Object.is(item, a[i]))
	return {
		begin() {
			index = 0
		},
		useState(initial) {
			const i = index++
			if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial
			return [
				slots[i],
				value => {
					slots[i] = typeof value === "function" ? value(slots[i]) : value
				},
			]
		},
		useRef(initial) {
			return (slots[index++] ??= { current: initial })
		},
		useEffect(callback, dependencies) {
			const i = index++,
				previous = slots[i]
			if (!same(previous?.dependencies, dependencies)) {
				const entry = { dependencies }
				slots[i] = entry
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
}
const Container = ({ children }) => React.createElement("div", null, children)
const Button = ({ children, variant: _variant, size: _size, ...props }) =>
	React.createElement("button", props, children)
const Modal = props =>
	React.createElement(
		"section",
		{ "data-modal-open": props.open },
		props.open ? props.returnPeriodContent : null
	)
const Deadlines = ({ period }) =>
	React.createElement("section", { "data-deadline-period": period?.key }, "Filing deadline")
function nodes(tree, predicate) {
	const result = []
	function visit(node) {
		if (Array.isArray(node)) return node.forEach(visit)
		if (!React.isValidElement(node)) return
		if (predicate(node)) result.push(node)
		visit(node.props.children)
		visit(node.props.headerChildren)
		visit(node.props.returnPeriodContent)
	}
	visit(tree)
	return result
}
const label = node =>
	typeof node === "string"
		? node
		: Array.isArray(node)
			? node.map(label).join("")
			: React.isValidElement(node)
				? label(node.props.children)
				: ""
const button = (tree, value) =>
	nodes(tree, node => node.type === Button && label(node) === value)[0]
function saved(extra = {}) {
	const blank = model.createBlankBir1701QForm()
	return {
		id: 9,
		companyId: "company-a",
		formType: "1701Q",
		branchId: null,
		formNumber: "SAVED-1701Q",
		status: "draft",
		reportRunId: null,
		periodStart: "2026-07-01",
		periodEnd: "2026-09-30",
		formData: {
			...blank,
			year: "2026",
			quarter: "third",
			taxpayer: { ...blank.taxpayer, name: "SAVED TAXPAYER" },
		},
		...extra,
	}
}
function fixture({ records = [], identity, templateFailures = 0, buildFailure = false } = {}) {
	const state = hooks(),
		calls = [],
		persisted = [],
		loads = [],
		builds = [],
		notices = [],
		revoked = [],
		timers = new Map()
	const setup = { companyId: "company-a", registeredBirForms: ["1701Q"] },
		auth = { session: { user: { id: "actor-a" } } }
	let nextBlob = 1,
		nextTimer = 1
	class PreviewURL extends URL {
		static createObjectURL() {
			return `blob:1701q-${nextBlob++}`
		}
		static revokeObjectURL(url) {
			revoked.push(url)
		}
	}
	const component = load(
		"apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-workspace.tsx",
		{
			"react": state,
			"sonner": {
				toast: Object.fromEntries(
					["error", "success", "warning"].map(kind => [
						kind,
						message => notices.push({ kind, message }),
					])
				),
			},
			"@/core/components/psms-module-page": {
				PsmsModulePage: ({ children, headerChildren }) =>
					React.createElement("main", null, headerChildren, children),
			},
			"@/core/components/ui/badge": { Badge: Container },
			"@/core/components/ui/button": { Button },
			"@/core/components/ui/row-actions-menu": { RowActionsMenu: ({ children }) => children },
			"@/core/components/ui/input": { Input: props => React.createElement("input", props) },
			"@/core/components/ui/label": {
				Label: ({ children, ...props }) => React.createElement("label", props, children),
			},
			"@/core/components/ui/record-table-viewport": { RecordTableViewport: Container },
			"@/services/better-auth/context/auth-provider": { useAuth: () => auth },
			"../components/setup-onboarding-context": { useSetupProgress: () => ({ state: setup }) },
			"@/features/accounting-fmis/bir-form-catalog": {
				getBirFormCatalogEntry: () => ({ title: "BIR Form 1701Q" }),
			},
			"@/features/bir-compliance/api/use-bir-form-workspace": {
				useBirFormWorkspace: formType => {
					assert.equal(formType, "1701Q")
					return {
						persistedRecords: records,
						recordsQuery: { isPending: false, isError: false, refetch() {} },
						isSaving: false,
						persistDraft: async input => {
							persisted.push(input)
							return { id: input.id ?? 100 }
						},
						prefillMutation: {
							mutateAsync: async input => {
								calls.push(input)
								return identity
									? identity(input)
									: {
											supported: false,
											reportRun: null,
											formData: {
												taxpayerName: "REGISTERED TAXPAYER",
												taxpayerTin: "12345678900000",
												registeredAddress: "123 TEST STREET",
												zipCode: "1200",
												emailAddress: "taxpayer@example.com",
												rdoCode: "045",
												taxpayerGraduated: { sales: "999999999" },
											},
										}
							},
						},
					}
				},
			},
			"@/features/bir-compliance/components/bir-1701q-deadlines": { Bir1701QDeadlines: Deadlines },
			"@/features/bir-compliance/lib/1701q-period": periods,
			"@/features/bir-compliance/lib/form-draft": drafts,
			"./1701q-model": model,
			"./1701q-form-modal": { Bir1701QFormModal: Modal },
			"./1701q-pdf": {
				BIR_1701Q_TEMPLATE_URL: "/bir-forms/template.pdf",
				loadBir1701QTemplate: async signal => {
					loads.push(signal)
					if (templateFailures-- > 0) throw new Error("Template transport unavailable")
					return new ArrayBuffer(8)
				},
				buildBlankBir1701Q: async () => new Uint8Array(8),
				buildFilledBir1701Q: async form => {
					builds.push(form)
					if (buildFailure) throw new Error("The filled PDF could not be rendered")
					return new Uint8Array(8)
				},
				pdf1701QBlobFromBytes: bytes => new Blob([bytes], { type: "application/pdf" }),
			},
		},
		{
			URL: PreviewURL,
			crypto: { randomUUID: () => "test-reference" },
			window: {
				setTimeout(callback) {
					const id = nextTimer++
					timers.set(id, callback)
					return id
				},
				clearTimeout(id) {
					timers.delete(id)
				},
			},
		}
	)
	const render = () => {
		state.begin()
		const tree = component.Bir1701QWorkspace()
		return {
			tree,
			html: renderToStaticMarkup(tree),
			modal: nodes(tree, node => node.type === Modal)[0].props,
		}
	}
	const mount = async () => {
		render()
		await state.flush()
		render()
		await state.flush()
		return render()
	}
	const create = async () => {
		button(render().tree, "Create BIR Form 1701Q").props.onClick()
		await settle()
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
		create,
		flush: state.flush,
		runTimers,
		calls,
		persisted,
		loads,
		builds,
		notices,
		revoked,
		setup,
		auth,
		...component,
	}
}

test("return period and filing deadline live inside Create rather than above the saved table", async () => {
	const f = fixture()
	const before = await f.mount()
	assert.doesNotMatch(before.html, /aria-label="1701Q return period"|data-deadline-period/)
	const created = await f.create()
	assert.equal(created.modal.open, true)
	assert.match(created.html, /aria-label="1701Q return period"/)
	assert.match(created.html, /data-deadline-period="2026-Q3"/)
	assert.match(created.html, /Q4 is reported through the annual/)
	assert.equal(f.calls.length, 1)
	assert.deepEqual(json(f.calls[0]), {
		formType: "1701Q",
		periodStart: "2026-07-01",
		periodEnd: "2026-09-30",
	})
})

test("identity prefill maps into nested taxpayer fields and never imports financial values", async () => {
	const f = fixture()
	await f.mount()
	const { modal } = await f.create()
	assert.equal(modal.form.taxpayer.name, "REGISTERED TAXPAYER")
	assert.equal(modal.form.taxpayer.tin, "12345678900000")
	assert.equal(modal.form.taxpayerGraduated.sales, "")
	assert.equal(modal.form.taxpayerCredits.currentQuarterWithheld, "")
	assert.equal(modal.form.spouse.name, "")
})

test("late identity responses preserve taxpayer edits and entered financial amounts", async () => {
	let finish
	const f = fixture({
		identity: () =>
			new Promise(resolve => {
				finish = resolve
			}),
	})
	await f.mount()
	const initial = await f.create()
	initial.modal.onFormChange({
		...initial.modal.form,
		taxpayer: { ...initial.modal.form.taxpayer, name: "USER EDIT" },
		taxpayerGraduated: { ...initial.modal.form.taxpayerGraduated, sales: "1000" },
	})
	finish({ formData: { taxpayerName: "LATE NAME", taxpayerTin: "12345678900000" } })
	await settle()
	const { form } = f.render().modal
	assert.equal(form.taxpayer.name, "USER EDIT")
	assert.equal(form.taxpayer.tin, "12345678900000")
	assert.equal(form.taxpayerGraduated.sales, "1000")
})

test("changing quarter clears financial inputs and updates the deadline while keeping identity", async () => {
	const f = fixture()
	await f.mount()
	let { modal } = await f.create()
	modal.onFormChange({
		...modal.form,
		taxpayer: { ...modal.form.taxpayer, name: "MANUALLY CORRECTED TAXPAYER" },
		taxpayerGraduated: { ...modal.form.taxpayerGraduated, sales: "1000" },
		taxpayerCredits: { ...modal.form.taxpayerCredits, previousQuarterPayments: "200" },
	})
	modal = f.render().modal
	modal.onFormChange({ ...modal.form, quarter: "second" })
	await settle()
	const next = f.render()
	assert.equal(next.modal.form.quarter, "second")
	assert.equal(next.modal.form.taxpayer.name, "MANUALLY CORRECTED TAXPAYER")
	assert.equal(next.modal.form.taxpayerGraduated.sales, "")
	assert.equal(next.modal.form.taxpayerCredits.previousQuarterPayments, "")
	assert.match(next.html, /data-deadline-period="2026-Q2"/)
	assert.equal(f.calls.at(-1).periodStart, "2026-04-01")
})

test("saved drafts retain nested data and lock their printed period", async () => {
	const record = saved({
		formData: {
			year: "2026",
			quarter: "third",
			taxpayer: { name: "SAVED", tin: "12345678900000" },
			taxpayerCredits: { previousQuarterPayments: "200" },
		},
	})
	const f = fixture({ records: [record] })
	await f.mount()
	button(f.render().tree, "Open form").props.onClick()
	let { modal } = f.render()
	assert.equal(modal.form.taxpayer.name, "SAVED")
	assert.equal(modal.form.taxpayer.tin, "12345678900000")
	assert.equal(modal.form.taxpayerCredits.previousQuarterPayments, "200")
	assert.equal(modal.form.taxpayerCredits.currentQuarterWithheld, "")
	assert.equal(
		nodes(modal.returnPeriodContent, node => node.props.id === "income-return-year")[0].props
			.disabled,
		true
	)
	modal.onFormChange({ ...modal.form, quarter: "second" })
	assert.equal(f.render().modal.form.quarter, "third")
	assert.equal(f.calls.length, 0)
})

test("reviewed returns are read-only and cannot be changed or saved", async () => {
	const f = fixture({ records: [saved({ status: "reviewed" })] })
	await f.mount()
	button(f.render().tree, "Open form").props.onClick()
	const { modal } = f.render()
	assert.equal(modal.readOnly, true)
	modal.onFormChange({ ...modal.form, taxpayer: { ...modal.form.taxpayer, name: "FORGED" } })
	modal.onSave()
	await settle()
	assert.equal(f.render().modal.form.taxpayer.name, "SAVED TAXPAYER")
	assert.equal(f.persisted.length, 0)
})

test("saving uses the selected quarter metadata and preserves manually entered income", async () => {
	const f = fixture()
	await f.mount()
	let { modal } = await f.create()
	modal.onFormChange({
		...modal.form,
		taxpayerGraduated: { ...modal.form.taxpayerGraduated, sales: "1000" },
	})
	modal = f.render().modal
	modal.onSave()
	await settle()
	assert.equal(f.persisted.length, 1)
	assert.equal(f.persisted[0].periodStart, "2026-07-01")
	assert.equal(f.persisted[0].periodEnd, "2026-09-30")
	assert.equal(f.persisted[0].filingYear, 2026)
	assert.equal(f.persisted[0].formData.taxpayerGraduated.sales, "1000")
	assert.equal(f.persisted[0].reportRunId, undefined)
})

test("a template failure exposes retry and a validated blank blob remains available after reload", async () => {
	const f = fixture({ templateFailures: 1 })
	let result = await f.mount()
	assert.equal(result.modal.previewError, "Template transport unavailable")
	result.modal.onRetryPreview()
	f.render()
	await f.flush()
	f.render()
	await f.flush()
	result = f.render()
	assert.match(result.modal.blankPreviewSource, /^blob:1701q-/)
	assert.equal(result.modal.previewError, null)
	assert.equal(f.loads.length, 2)
})

test("a failed filled preview retains the valid blank blob and a recoverable error", async () => {
	const f = fixture({ buildFailure: true })
	await f.mount()
	await f.create()
	f.render()
	await f.flush()
	await f.runTimers()
	const { modal } = f.render()
	assert.match(modal.blankPreviewSource, /^blob:1701q-/)
	assert.equal(modal.previewSource, modal.blankPreviewSource)
	assert.equal(modal.previewError, "The filled PDF could not be rendered")
})
