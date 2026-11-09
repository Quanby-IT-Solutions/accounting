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
		"@tanstack/react-query": {
			useQuery: () => ({ data: null }),
			useMutation: () => ({ mutateAsync: async () => record }),
		},
		"sonner": { toast: { success() {}, error() {}, info() {} } },
		"@repo/contracts/bir-1604f": {
			afPeriod: year => ({ start: `${year}-01-01`, end: `${year}-12-31` }),
			afAlphalist() {},
			AfReviewSchema: { parse: value => value },
		},
		"@/services/better-auth/context/auth-provider": {
			useAuth: () => ({ session: { user: { id: "sample-user" } } }),
		},
		"@/services/orpc/client": {
			orpc: {
				birForms: {
					...mutations,
					afState: { queryOptions: () => ({ queryKey: ["annual-state"] }) },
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
		"./1604-f-source-review": {
			AnnualSourceReview: "AnnualReview",
			initialAnnualReview: () => ({}),
		},
	}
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
				resolve(root, "apps/web/app/(site)/(workspace)/accounting/bir-forms/1604-f-workspace.tsx"),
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
		tree = module.exports.Bir1604FWorkspace()
		return tree
	}
	return {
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
			nodes(tree, node => node.type === "Button" && text(node) === "Open")[0].props.onClick()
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
