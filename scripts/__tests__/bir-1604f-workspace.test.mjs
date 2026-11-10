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
const settle = async () => {
	for (let i = 0; i < 25; i++) await Promise.resolve()
}
function hooks() {
	const slots = []
	let cursor = 0,
		effects = []
	const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
	return {
		begin() {
			cursor = 0
		},
		useState(initial) {
			const index = cursor++
			if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial
			return [
				slots[index],
				value => {
					slots[index] = typeof value === "function" ? value(slots[index]) : value
				},
			]
		},
		useRef(initial) {
			const index = cursor++
			if (!(index in slots)) slots[index] = { current: initial }
			return slots[index]
		},
		useMemo(fn, deps) {
			const index = cursor++
			if (!same(slots[index]?.deps, deps)) slots[index] = { deps, value: fn() }
			return slots[index].value
		},
		useEffect(fn, deps) {
			const index = cursor++,
				previous = slots[index]
			if (same(previous?.deps, deps)) return
			const current = { deps }
			slots[index] = current
			effects.push(() => {
				previous?.cleanup?.()
				current.cleanup = fn()
			})
		},
		async flush() {
			const pending = effects
			effects = []
			pending.forEach(fn => fn())
			await settle()
		},
		unmount() {
			slots.forEach(slot => slot?.cleanup?.())
		},
	}
}
function nodes(tree, predicate) {
	const found = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node)) return
		if (predicate(node)) found.push(node)
		walk(node.props.children)
		walk(node.props.headerChildren)
	}
	walk(tree)
	return found
}
function text(node) {
	return Array.isArray(node)
		? node.map(text).join("")
		: React.isValidElement(node)
			? text(node.props.children)
			: typeof node === "string"
				? node
				: ""
}
function fixture(options = {}) {
	const formKey = options.formKey ?? "1604-f"
	const component = {
		"0619-f": "Bir0619FWorkspace",
		"1601-fq": "Bir1601FQWorkspace",
		"1604-f": "Bir1604FWorkspace",
	}[formKey]
	const prefillCalls = []
	const react = hooks(),
		timers = new Map(),
		created = [],
		revoked = [],
		loadCalls = [],
		buildCalls = []
	let timer = 0,
		tree
	const template = new ArrayBuffer(8)
	const blank = () => ({
		year: "2026",
		quarter: "4",
		monthOf: "2026-10",
		taxTypeCode: "WF",
		tin: "12345678900000",
		schedule1: [],
		schedule2: [],
		schedule3: [],
		schedule4: [],
		schedule5: [],
		schedule6: [],
	})
	const record = {
		id: 7,
		formNumber: "1604-F-SAMPLE",
		taxpayerName: "SAMPLE COMPANY",
		filingYear: 2026,
		status: "draft",
		formData: blank(),
	}
	const controls = {}
	for (const name of [
		"Button",
		"Dialog",
		"DialogContent",
		"DialogDescription",
		"DialogHeader",
		"DialogTitle",
		"Input",
		"RecordTableViewport",
		"PsmsModulePage",
	])
		controls[name] = name
	const pdf = {
		BIR_1604_F_TEMPLATE_URL: "/bir-forms/1604-F-Jan-2018-Final-2.pdf",
		loadBir1604FTemplate: async signal => {
			loadCalls.push(signal)
			return options.load ? options.load(signal, loadCalls.length) : template
		},
		buildFilledBir1604F: async (form, bytes) => {
			buildCalls.push({ form, bytes })
			if (form.invalid)
				throw new Error("The field is too long. Shorten it before generating the PDF.")
			return new Uint8Array([1, 2, 3])
		},
		pdfBlobFromBytes: bytes => ({ bytes }),
	}
	const context = React.createContext(false)
	const mutations = new Proxy({}, { get: () => ({ mutationOptions: () => ({}) }) })
	const modules = {
		react,
		"react/jsx-runtime": jsx,
		"next/link": { default: "Link" },
		"@hugeicons/core-free-icons": {},
		"@hugeicons/react": { HugeiconsIcon: "Icon" },
		"@/core/components/ui/dropdown-menu": { DropdownMenuItem: "DropdownMenuItem" },
		"./bir-form-row-actions": { BirFormRowActions: "BirFormRowActions" },
		"./fwt-books-review": { FwtBooksReview: "BooksReview" },
		"./fwt-auto-fill-panel": { FwtAutoFillPanel: "AutoFillPanel" },
		"@tanstack/react-query": {
			useQuery: query => ({ data: query?.queryKey?.[0] === "forms" ? [] : null }),
			useMutation: () => ({
				mutateAsync: async input => {
					if (input.autoFillPreview) {
						prefillCalls.push(input)
						return options.prefill
							? options.prefill(input)
							: {
									supported: true,
									formData: {
										tin: "98765432100000",
										withholdingAgentName: "Autofilled Company",
										wmf20Amount: "500.00",
										regularTaxRows: [{ taxWithheld: "500.00" }],
										schedule4: [{ actualTaxWithheld: "500.00" }],
										autoFillIssues: [],
									},
								}
					}
					return record
				},
			}),
		},
		"sonner": { toast: { success() {}, error() {}, info() {} } },
		"@repo/contracts/bir-1604f": {
			afPeriod: year => ({ start: `${year}-01-01`, end: `${year}-12-31` }),
			afAlphalist() {},
			AfReviewSchema: { parse: value => value },
		},
		"@repo/contracts/bir-0619f": {
			fwtPeriod: month => ({ start: `${month}-01`, end: `${month}-31` }),
			fwtTax: () => "0.00",
		},
		"@repo/contracts/bir-1601fq": {
			fqPeriod: (year, quarter) => ({
				start: `${year}-${String(Number(quarter) * 3 - 2).padStart(2, "0")}-01`,
				end: `${year}-${String(Number(quarter) * 3).padStart(2, "0")}-31`,
			}),
			fqTotals: () => ({ withheld: "0.00" }),
		},
		"@/features/accounting-fmis/bir-form-catalog": {
			getBirFormCatalogEntry: () => ({ title: "0619-F", formNo: "0619-F" }),
		},
		"../components/table-skeleton-rows": { TableSkeletonRows: "Skeleton" },
		"@/services/better-auth/context/auth-provider": {
			useAuth: () => ({ session: { user: { id: "sample-user" } } }),
		},
		"@/services/orpc/client": {
			orpc: {
				birForms: {
					...mutations,
					afState: { queryOptions: () => ({ queryKey: ["annual-state"] }) },
					fwtState: { queryOptions: () => ({ queryKey: ["monthly-state"] }) },
					fqState: { queryOptions: () => ({ queryKey: ["quarterly-state"] }) },
					list: { queryOptions: () => ({ queryKey: ["forms"] }) },
					fwtRule: mutations.fwtRule,
					fwtEvent: mutations.fwtEvent,
					fwtRemittance: mutations.fwtRemittance,
					fqReview: mutations.fqReview,
					prefill: mutations.prefill,
					save: mutations.save,
					setStatus: mutations.setStatus,
					export: mutations.export,
				},
			},
		},
		"@/features/bir-compliance/api/use-bir-compliance": {
			useBirFormsQuery: () => ({ data: [record], refetch: async () => {} }),
		},
		"./1604-f-form-modal": { Bir1604FFormModal: "AnnualModal", Bir1604FGeneratedContext: context },
		"./1604-f-model": {
			createBlankBir1604FForm: blank,
			calculateSchedule4Total: () => 0,
			calculateSchedule5Total: () => 0,
		},
		"./1604-f-pdf": pdf,
		"./0619-f-form-modal": { Bir0619FFormModal: "AnnualModal" },
		"./1601-fq-form-modal": {
			Bir1601FQFormModal: "AnnualModal",
			Bir1601FQGeneratedContext: context,
		},
		"./0619-f-model": {
			createBlankBir0619FForm: blank,
			calculateTotalRemittance: () => 0,
			formatMoney: String,
			monthOfLabel: () => "Month",
		},
		"./1601-fq-model": { createBlankBir1601FQForm: blank },
		"./0619-f-pdf": {
			BIR_0619_F_TEMPLATE_URL: "/0619.pdf",
			buildFilledBir0619F: pdf.buildFilledBir1604F,
			pdfBlobFromBytes: pdf.pdfBlobFromBytes,
		},
		"./1601-fq-pdf": {
			BIR_1601_FQ_TEMPLATE_URL: "/1601.pdf",
			buildFilledBir1601FQ: pdf.buildFilledBir1604F,
			pdfBlobFromBytes: pdf.pdfBlobFromBytes,
		},
		"./1604-f-source-review": {
			AnnualSourceReview: "AnnualReview",
			initialAnnualReview: () => ({}),
		},
	}
	const hookModule = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/app/(site)/(workspace)/accounting/bir-forms/use-fwt-auto-fill.ts"),
				"utf8"
			),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{ module: hookModule, exports: hookModule.exports, require: () => react, Error }
	)
	modules["./use-fwt-auto-fill"] = hookModule.exports
	for (const [path, names] of [
		["@/core/components/psms-module-page", ["PsmsModulePage"]],
		["@/core/components/ui/button", ["Button"]],
		[
			"@/core/components/ui/dialog",
			["Dialog", "DialogContent", "DialogDescription", "DialogHeader", "DialogTitle"],
		],
		["@/core/components/ui/input", ["Input"]],
		["@/core/components/ui/record-table-viewport", ["RecordTableViewport"]],
	])
		modules[path] = Object.fromEntries(names.map(name => [name, controls[name]]))
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(
					root,
					`apps/web/app/(site)/(workspace)/accounting/bir-forms/${formKey}-workspace.tsx`
				),
				"utf8"
			),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			require: name => {
				if (!(name in modules) && name.startsWith("@/core/components/"))
					return new Proxy({}, { get: (_target, key) => String(key) })
				if (!(name in modules)) throw new Error(`Unexpected dependency ${name}`)
				return modules[name]
			},
			AbortController,
			Error,
			URL: {
				createObjectURL: blob => {
					const url = `blob:sample-${created.length}`
					created.push({ url, blob })
					return url
				},
				revokeObjectURL: url => revoked.push(url),
			},
			setTimeout: fn => {
				const id = ++timer
				timers.set(id, fn)
				return id
			},
			clearTimeout: id => timers.delete(id),
		}
	)
	function render() {
		react.begin()
		tree = module.exports[component]()
		return tree
	}
	return {
		prefillCalls,
		loadCalls,
		buildCalls,
		template,
		created,
		revoked,
		render,
		async update() {
			render()
			await react.flush()
			render()
			await react.flush()
			return render()
		},
		modal() {
			return nodes(tree, node => node.type === "AnnualModal")[0].props
		},
		open() {
			nodes(
				tree,
				node => node.type === "DropdownMenuItem" && text(node) === "Open"
			)[0].props.onClick()
		},
		create() {
			nodes(
				tree,
				node => node.type === "Button" && text(node).startsWith("Create BIR Form")
			)[0].props.onClick()
		},
		async timers() {
			const current = [...timers.values()]
			timers.clear()
			current.forEach(fn => fn())
			await settle()
		},
		unmount() {
			react.unmount()
		},
	}
}

for (const formKey of ["0619-f", "1601-fq", "1604-f"]) {
	test(`${formKey}: Create opens the editor immediately and fills its PDF without a Generate click`, async () => {
		const app = fixture({ formKey })
		app.render()
		app.create()
		app.render()
		assert.equal(app.modal().open, true)
		assert.equal(app.modal().isAutoFilling, true)
		assert.equal(app.prefillCalls.length, 1)
		assert.equal(app.prefillCalls[0].autoFillPreview, true)
		assert.equal(app.prefillCalls[0].completenessConfirmed, undefined)
		const tree = await app.update()
		assert.equal(nodes(tree, node => node.type === "Dialog" && node.props.open).length, 0)
		assert.equal(app.modal().form.withholdingAgentName, "Autofilled Company")
		assert.equal(app.modal().form.tin, "98765432100000")
		assert.equal(app.modal().disableActions, true)
		await app.timers()
		await app.update()
		assert.equal(app.buildCalls.at(-1).form.withholdingAgentName, "Autofilled Company")
		assert.match(app.modal().previewSource, /^blob:/)
		app.unmount()
	})
	test(`${formKey}: a later period response cannot be overwritten by an earlier autofill`, async () => {
		const pending = []
		const app = fixture({ formKey, prefill: () => new Promise(resolve => pending.push(resolve)) })
		app.render()
		app.create()
		await app.update()
		const input = nodes(app.modal().autoFillPanel.props.children, node => node.type === "Input")[0]
		input.props.onChange({ target: { value: formKey === "0619-f" ? "2026-11" : "2027" } })
		await app.update()
		assert.equal(pending.length, 2)
		pending[1]({ supported: true, formData: { withholdingAgentName: "Latest period" } })
		await app.update()
		pending[0]({ supported: true, formData: { withholdingAgentName: "Stale period" } })
		await app.update()
		assert.equal(app.modal().form.withholdingAgentName, "Latest period")
		app.unmount()
	})
	test(`${formKey}: closing the editor discards a pending autofill response`, async () => {
		let resolveFill
		const app = fixture({
			formKey,
			prefill: () =>
				new Promise(resolve => {
					resolveFill = resolve
				}),
		})
		app.render()
		app.create()
		await app.update()
		app.modal().onOpenChange(false)
		await app.update()
		resolveFill({ supported: true, formData: { withholdingAgentName: "Late response" } })
		await app.update()
		assert.equal(app.modal().open, false)
		assert.notEqual(app.modal().form.withholdingAgentName, "Late response")
		app.unmount()
	})
}

test("autofill errors remain in the open form and Refresh retries", async () => {
	let attempts = 0
	const app = fixture({
		prefill: async () => {
			if (++attempts === 1) throw new Error("Sources unavailable")
			return {
				supported: false,
				formData: {
					withholdingAgentName: "Company",
					autoFillIssues: ["Review missing payee status"],
				},
			}
		},
	})
	app.render()
	app.create()
	await app.update()
	assert.equal(app.modal().open, true)
	assert.equal(app.modal().autoFillPanel.props.issues[0], "Sources unavailable")
	app.modal().autoFillPanel.props.onRefresh()
	await app.update()
	assert.equal(app.modal().form.withholdingAgentName, "Company")
	assert.equal(app.modal().autoFillPanel.props.issues[0], "Review missing payee status")
	app.unmount()
})

test("annual PDF template loads once per open and edits reuse its validated bytes", async () => {
	const app = fixture()
	app.render()
	app.open()
	await app.update()
	assert.equal(app.loadCalls.length, 1)
	assert.match(app.modal().blankPreviewSource, /^blob:/)
	await app.timers()
	await app.update()
	assert.equal(app.buildCalls.length, 1)
	assert.equal(app.buildCalls[0].bytes, app.template)
	assert.notEqual(app.modal().previewSource, app.modal().blankPreviewSource)
	app.modal().onFormChange({ ...app.modal().form, year: "2025" })
	await app.update()
	await app.timers()
	await app.update()
	assert.equal(app.loadCalls.length, 1)
	assert.equal(app.buildCalls.length, 2)
	assert.equal(app.buildCalls[1].bytes, app.template)
	app.unmount()
})

test("failed field preview retains a valid blank blob and retry reloads the template", async () => {
	const app = fixture()
	app.render()
	app.open()
	await app.update()
	await app.timers()
	await app.update()
	app.modal().onFormChange({ ...app.modal().form, invalid: true })
	await app.update()
	await app.timers()
	await app.update()
	assert.match(app.modal().previewError, /too long.*Shorten/)
	assert.equal(app.modal().previewSource, app.modal().blankPreviewSource)
	app.modal().onReloadPreview()
	await app.update()
	assert.equal(app.loadCalls.length, 2)
	assert.match(app.modal().blankPreviewSource, /^blob:/)
	app.unmount()
	assert.ok(app.revoked.includes(app.created.at(-1).url))
})

test("closing the editor aborts pending template load and suppresses late URLs", async () => {
	let resolveLoad
	const app = fixture({
		load: () =>
			new Promise(resolve => {
				resolveLoad = resolve
			}),
	})
	app.render()
	app.open()
	await app.update()
	app.modal().onOpenChange(false)
	await app.update()
	assert.equal(app.loadCalls[0].aborted, true)
	resolveLoad(new ArrayBuffer(8))
	await app.update()
	assert.equal(app.created.length, 0)
	assert.equal(app.buildCalls.length, 0)
	app.unmount()
})
