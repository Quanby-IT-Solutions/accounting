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
const now = "2026-11-09T00:00:00Z"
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
			Error,
			URLSearchParams,
			AbortController,
			structuredClone,
			require(name) {
				if (name === "react/jsx-runtime") return jsx
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected 2307 dependency: ${name}`)
			},
			...globals,
		}
	)
	return module.exports
}
const model = load("apps/web/app/(site)/(workspace)/accounting/bir-forms/2307-model.ts")
const periods = load("apps/web/features/bir-compliance/lib/2551q-period.ts")
const certificatePeriods = load("apps/web/features/bir-2307/lib/certificate-period.ts", {
	"@/features/bir-compliance/lib/2551q-period": periods,
})
const settle = async () => {
	for (let index = 0; index < 30; index++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	const promise = new Promise(yes => {
		resolve = yes
	})
	return { promise, resolve }
}
function hooks() {
	const slots = []
	let cursor = 0
	let effects = []
	const same = (a, b) =>
		a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
	const api = {
		begin() {
			cursor = 0
		},
		useState(initial) {
			const at = cursor++
			if (!(at in slots)) slots[at] = typeof initial === "function" ? initial() : initial
			return [
				slots[at],
				value => {
					slots[at] = typeof value === "function" ? value(slots[at]) : value
				},
			]
		},
		useRef(initial) {
			const at = cursor++
			return (slots[at] ??= { current: initial })
		},
		useMemo(callback, deps) {
			const at = cursor++
			if (!same(slots[at]?.deps, deps)) slots[at] = { deps, value: callback() }
			return slots[at].value
		},
		useCallback(callback, deps) {
			return api.useMemo(() => callback, deps)
		},
		useEffect(callback, deps) {
			const at = cursor++
			const previous = slots[at]
			if (same(previous?.deps, deps)) return
			const current = { deps }
			slots[at] = current
			effects.push(() => {
				previous?.cleanup?.()
				current.cleanup = callback()
			})
		},
		async flush() {
			const current = effects
			effects = []
			current.forEach(callback => callback())
			await settle()
		},
		unmount() {
			slots.forEach(slot => slot?.cleanup?.())
		},
	}
	return api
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
	if (Array.isArray(node)) return node.map(text).join("")
	if (React.isValidElement(node)) return text(node.props.children)
	return typeof node === "string" || typeof node === "number" ? String(node) : ""
}
const Button = "Button",
	Modal = "CertificateModal"
function completed(direction = "sales") {
	return {
		...model.createDefaultBir2307FormData(direction),
		periodFrom: "2026-10-01",
		periodTo: "2026-12-31",
		payeeName: "Payee Company",
		payeeTin: "12345678900000",
		payeeAddress: "Manila",
		payorName: "Payor Company",
		payorTin: "98765432100000",
		payorAddress: "Makati",
		incomeRows: [
			{
				incomePayment: "Professional services",
				atc: "WI010",
				firstMonth: "1000",
				secondMonth: "0",
				thirdMonth: "0",
				taxWithheld: "50",
			},
		],
		ewtConfirmed: true,
		evidenceReference: "Actual signed certificate / payment support",
	}
}
function saved(id = 7, direction = "sales", extra = {}) {
	return {
		id,
		companyId: "company-a",
		formType: "2307",
		formNumber: `2307-${direction}-${id}-server`,
		filingYear: 2026,
		periodStart: "2026-10-01",
		periodEnd: "2026-12-31",
		status: "draft",
		formData: {
			...completed(direction),
			cwtVersion: 1,
			direction,
			year: 2026,
			quarter: 4,
			certificateReference: "",
			sourceIds: [11],
			sourceHash: "a".repeat(64),
			sourceSnapshots: [{ id: 11, reference: "SI-000011" }],
		},
		...extra,
	}
}
const sourceRows = [
	{
		id: 11,
		reference: "SI-000011",
		date: "2026-10-09",
		partyId: 1,
		partyName: "Customer One",
		partyTin: "111111111",
		partyAddress: "Manila",
		incomeAmount: "1120.00",
		withholdingAmount: "12.00",
	},
	{
		id: 12,
		reference: "SI-000012",
		date: "2026-10-10",
		partyId: 2,
		partyName: "Customer Two",
		partyTin: "222222222",
		partyAddress: "Makati",
		incomeAmount: "2240.00",
		withholdingAmount: "24.00",
	},
]

function fixture({
	direction = "sales",
	viewer = false,
	records = [],
	pendingPrefill,
	detailRecord,
	failPdf = false,
} = {}) {
	let runtime = hooks()
	let mountedKey
	let identity = { userId: "actor-a", companyId: "company-a" }
	const calls = { prefill: [], save: [], status: [], output: [], pdf: [], download: [], events: [] }
	const timers = new Map()
	const urls = []
	const revoked = []
	let nextTimer = 0
	let currentRecords = records
	let currentDetail = detailRecord
	let lastSources
	const modules = {
		"react": Object.fromEntries(
			["useState", "useRef", "useMemo", "useCallback", "useEffect"].map(name => [
				name,
				(...args) => runtime[name](...args),
			])
		),
		"@/core/components/psms-module-page": { PsmsModulePage: "Page" },
		"@/core/components/ui/badge": { Badge: "Badge" },
		"@/core/components/ui/button": { Button },
		"@/core/components/ui/checkbox": { Checkbox: "Checkbox" },
		"@/core/components/ui/input": { Input: "Input" },
		"@/core/components/ui/label": { Label: "Label" },
		"@/services/realtime/workspace-context": { useRealtimeWorkspace: () => identity },
		"@/services/better-auth/context/auth-provider": {
			useAuth: () => ({
				session: {
					user: {
						id: identity.userId,
						role: "accountant",
						isReadOnlyWorkspace: viewer,
						workspaceRole: viewer ? "viewer" : "accountant",
					},
				},
			}),
		},
		"@/app/(site)/(workspace)/accounting/bir-forms/2307-model": model,
		"@/app/(site)/(workspace)/accounting/bir-forms/2307-pdf": {
			loadBir2307Template: async () => new Uint8Array([37, 80, 68, 70]).buffer,
			pdf2307BlobFromBytes: bytes => ({ bytes }),
			generateBir2307Pdf: async (form, options = {}) => {
				calls.pdf.push({ form: structuredClone(form), options })
				calls.events.push(options.preview ? "preview" : "strict-pdf")
				if (failPdf && !options.preview)
					throw new Error("Payor name does not fit the official PDF.")
				return new Uint8Array([37, 80, 68, 70])
			},
		},
		"../lib/certificate-period": certificatePeriods,
		"./bir-2307-modal": { Bir2307Modal: Modal },
		"../api/use-bir-2307": {
			useBir2307List: () => ({
				data: currentRecords,
				isPending: false,
				isError: false,
				refetch() {},
			}),
			useBir2307Detail: (_direction, id, enabled) => ({
				data: enabled
					? (currentDetail ?? currentRecords.find(record => record.id === id))
					: undefined,
				isFetching: false,
				isError: false,
				refetch() {},
			}),
			useBir2307Sources: (input, enabled) => {
				lastSources = { input, enabled }
				return {
					data: { sources: sourceRows, warnings: ["Actual EWT amounts require review."] },
					isPending: false,
					isError: false,
					refetch() {},
				}
			},
			useBir2307Mutations: () => ({
				prefill: {
					mutateAsync: async input => {
						calls.prefill.push(structuredClone(input))
						if (pendingPrefill) return pendingPrefill.promise
						const data = model.createDefaultBir2307FormData(direction)
						data.periodFrom = periods.create2551QPeriod(input.year, input.quarter).periodStart
						data.periodTo = periods.create2551QPeriod(input.year, input.quarter).periodEnd
						data[direction === "sales" ? "payeeName" : "payorName"] = "Current Company"
						return {
							formData: data,
							sourceIds: input.sourceIds,
							sourceHash: "a".repeat(64),
							warnings: ["Review actual tax withheld."],
						}
					},
				},
				save: {
					mutateAsync: async input => {
						calls.save.push(structuredClone(input))
						calls.events.push("save")
						const record = saved(input.id ?? 80, direction, {
							formData: {
								...structuredClone(input.formData),
								direction,
								year: input.year,
								quarter: input.quarter,
								sourceIds: input.sourceIds,
								sourceHash: input.sourceHash,
								certificateReference: input.certificateReference,
							},
							periodStart: input.formData.periodFrom,
							periodEnd: input.formData.periodTo,
						})
						currentRecords = [record]
						currentDetail = record
						return record
					},
				},
				status: {
					mutateAsync: async input => {
						calls.status.push(input)
						calls.events.push("status")
						return saved(input.id, direction, { status: input.status })
					},
				},
				output: {
					mutateAsync: async input => {
						calls.output.push(input)
						calls.events.push("output")
						return saved(input.id, direction, {
							formData: {
								...saved(input.id, direction).formData,
								payorName: "Persisted output snapshot",
							},
						})
					},
				},
			}),
		},
	}
	const api = load("apps/web/features/bir-2307/components/bir-2307-workspace.tsx", modules, {
		URL: {
			createObjectURL: () => {
				const url = `blob:certificate-${urls.length + 1}`
				urls.push(url)
				return url
			},
			revokeObjectURL: value => revoked.push(value),
		},
		window: {
			setTimeout: (callback, delay) => {
				const id = ++nextTimer
				timers.set(id, { callback, delay })
				return id
			},
			clearTimeout: id => timers.delete(id),
			confirm: () => true,
		},
		document: {
			createElement: () => {
				const anchor = {
					click() {
						calls.download.push({ href: anchor.href, filename: anchor.download })
					},
				}
				return anchor
			},
		},
	})
	let tree
	function render() {
		const outer = api.Bir2307Workspace({ direction })
		if (mountedKey !== outer.key) {
			if (mountedKey) runtime.unmount()
			runtime = hooks()
			mountedKey = outer.key
		}
		runtime.begin()
		tree = outer.type(outer.props)
		return tree
	}
	const modal = () => elements(tree, node => node.type === Modal)[0].props
	return {
		calls,
		render,
		modal,
		urls,
		revoked,
		get tree() {
			return tree
		},
		get sourcesQuery() {
			return lastSources
		},
		async flush() {
			await runtime.flush()
			render()
			await runtime.flush()
			render()
		},
		press(name) {
			const button = elements(tree, node => node.type === Button && text(node) === name)[0]
			assert.ok(button, name)
			button.props.onClick()
		},
		change(id, value) {
			const field = elements(tree, node => node.props.id === id)[0]
			assert.ok(field, id)
			field.props.onChange({ target: { value } })
			render()
		},
		async preview() {
			for (const [id, timer] of [...timers])
				if (timer.delay === 180) {
					timers.delete(id)
					timer.callback()
				}
			await settle()
			render()
		},
		setIdentity(value) {
			identity = value
			render()
		},
		unmount() {
			runtime.unmount()
		},
	}
}

test("Create opens a blank quarter modal without saving or fabricating certificate figures", async () => {
	const f = fixture()
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	await f.flush()
	assert.equal(f.modal().open, true)
	assert.equal(f.modal().prepared, false)
	assert.equal(f.modal().quarter, 4)
	assert.equal(f.modal().form.incomeRows[0].taxWithheld, "")
	assert.equal(f.calls.prefill.length, 0)
	assert.equal(f.calls.save.length, 0)
	assert.ok(elements(f.modal().preparationControls, node => node.props.id === "cwt-quarter").length)
	assert.ok(
		!elements(
			f.tree.props.children.filter(node => node?.type !== Modal),
			node => node.props.id === "cwt-quarter"
		).length,
		"no outside-quarter filter"
	)
	f.modal().onSave()
	f.modal().onDownload()
	await settle()
	assert.equal(f.calls.save.length, 0)
	f.unmount()
})

test("quarter/year validation controls read-only prefill and resets unsupported manual amounts", async () => {
	const f = fixture({ direction: "purchases" })
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	f.change("cwt-year", "202")
	assert.equal(f.sourcesQuery.enabled, false)
	assert.equal(
		elements(
			f.modal().preparationControls,
			node => node.type === Button && text(node) === "Start manual certificate"
		).length,
		0
	)
	assert.equal(f.calls.prefill.length, 0)
	f.change("cwt-year", "2025")
	f.change("cwt-quarter", "2")
	f.press("Start manual certificate")
	await settle()
	f.render()
	assert.deepEqual(f.calls.prefill[0], {
		direction: "purchases",
		year: 2025,
		quarter: 2,
		sourceIds: [],
	})
	assert.equal(f.modal().prepared, true)
	assert.equal(f.modal().form.payorName, "Current Company")
	assert.equal(f.modal().form.incomeRows[0].firstMonth, "")
	f.modal().onFormChange({
		...completed("purchases"),
		periodFrom: "2025-04-01",
		periodTo: "2025-06-30",
	})
	f.render()
	f.change("cwt-quarter", "3")
	assert.equal(f.modal().prepared, false)
	assert.equal(f.modal().form.incomeRows[0].taxWithheld, "")
	assert.equal(f.modal().form.evidenceReference, "")
	f.unmount()
})

test("source selection preserves invoice serials and prevents mixed counterparties without inferring EWT", async () => {
	const f = fixture()
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	let choices = elements(f.modal().preparationControls, node => node.type === "Checkbox")
	choices[0].props.onCheckedChange(true)
	f.render()
	choices = elements(f.modal().preparationControls, node => node.type === "Checkbox")
	assert.equal(choices[1].props.disabled, true)
	f.press("Load selected sources")
	await settle()
	f.render()
	assert.deepEqual(f.calls.prefill[0].sourceIds, [11])
	assert.equal(f.modal().form.incomeRows[0].taxWithheld, "")
	assert.match(text(f.modal().preparationControls), /SI-000011/)
	f.unmount()
})

test("closing or changing tenants suppresses a late preparation result", async () => {
	for (const action of ["close", "tenant"]) {
		const pending = deferred()
		const f = fixture({ pendingPrefill: pending })
		f.render()
		f.press("Create 2307 certificate")
		f.render()
		f.press("Start manual certificate")
		f.render()
		if (action === "close") {
			f.modal().onOpenChange(false)
			f.render()
			f.press("Create 2307 certificate")
			f.render()
		} else f.setIdentity({ userId: "actor-b", companyId: "company-b" })
		pending.resolve({
			formData: completed(),
			sourceIds: [11],
			sourceHash: "a".repeat(64),
			warnings: [],
		})
		await settle()
		f.render()
		assert.equal(f.modal().prepared, false)
		assert.equal(f.modal().form.payorName, "")
		assert.equal(f.modal().busy, false)
		if (action === "tenant") assert.equal(f.modal().open, false)
		f.unmount()
	}
})

test("saving an incomplete draft is explicit, once-only and does not advance review status", async () => {
	const f = fixture()
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	f.press("Start manual certificate")
	await settle()
	f.render()
	f.modal().onSave()
	f.modal().onSave()
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 1)
	assert.equal(f.calls.status.length, 0)
	assert.equal(f.modal().internalNumber, "2307-sales-80-server")
	assert.equal(f.modal().status, "draft")
	f.unmount()
})

test("saved reviewed certificates are immutable and finalize without resaving to draft", async () => {
	const record = saved(7, "sales", { status: "reviewed" })
	const f = fixture({ records: [record] })
	f.render()
	f.press("Open")
	f.render()
	await f.flush()
	assert.equal(f.modal().prepared, true)
	assert.equal(f.modal().readOnly, true)
	assert.equal(f.modal().internalNumber, record.formNumber)
	f.modal().onSave()
	assert.equal(f.calls.save.length, 0)
	f.modal().onStatus("finalized")
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 0)
	assert.equal(f.calls.status[0].status, "finalized")
	assert.deepEqual(f.calls.events.slice(0, 2), ["strict-pdf", "status"])
	f.unmount()
})

test("PDF preflight failure cannot save, audit output or lock a certificate", async () => {
	const f = fixture({ records: [saved()], failPdf: true })
	f.render()
	f.press("Open")
	f.render()
	await f.flush()
	f.modal().onStatus("reviewed")
	await settle()
	f.render()
	assert.match(f.modal().error, /does not fit/)
	assert.equal(f.calls.status.length, 0)
	f.modal().onDownload()
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 0)
	assert.equal(f.calls.output.length, 0)
	assert.equal(f.calls.download.length, 0)
	f.unmount()
})

test("saved viewer download uses only read-authorized output and the exact persisted snapshot", async () => {
	const f = fixture({ viewer: true, records: [saved()] })
	f.render()
	assert.equal(
		elements(f.tree, node => node.type === Button && text(node) === "Create 2307 certificate")
			.length,
		0
	)
	f.press("Open")
	f.render()
	await f.flush()
	assert.equal(f.modal().canWrite, false)
	f.modal().onStatus("voided")
	assert.equal(f.calls.status.length, 0)
	f.modal().onDownload()
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 0)
	assert.equal(f.calls.output.length, 1)
	assert.equal(f.calls.pdf.at(-1).form.payorName, "Persisted output snapshot")
	assert.equal(f.calls.download[0].filename, "2307-sales-7-server.pdf")
	assert.equal(f.calls.status.length, 0)
	f.unmount()
})

test("list isolates company/direction and labels submitted certificates as received or issued", () => {
	for (const direction of ["sales", "purchases"]) {
		const f = fixture({
			direction,
			records: [
				saved(1, direction, { status: "submitted" }),
				saved(2, direction === "sales" ? "purchases" : "sales"),
				saved(3, direction, { companyId: "company-other" }),
			],
		})
		f.render()
		assert.match(
			text(f.tree.props.children),
			new RegExp(direction === "sales" ? "Received" : "Issued")
		)
		assert.equal(
			elements(f.tree.props.children, node => node.type === Button && text(node) === "Open").length,
			1
		)
		assert.doesNotMatch(text(f.tree.props.children), /Submitted/)
		f.unmount()
	}
})

test("furnishing guidance uses the 20th after quarter close, including December rollover", () => {
	assert.equal(certificatePeriods.bir2307FurnishingDate("2026", 1), "2026-04-20")
	assert.equal(certificatePeriods.bir2307FurnishingDate("2026", 3), "2026-10-20")
	assert.equal(certificatePeriods.bir2307FurnishingDate("2026", 4), "2027-01-20")
	assert.equal(certificatePeriods.bir2307FurnishingDate("202", 4), null)
	assert.equal(certificatePeriods.bir2307FurnishingDate("9999", 4), null)
	const f = fixture()
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	assert.match(text(f.modal().preparationControls), /January 20, 2027/)
	assert.match(text(f.modal().preparationControls), /not a BIR return filing deadline/)
	f.unmount()
})

function modalFixture(overrides = {}) {
	const runtime = hooks()
	const calls = { changed: [], closed: [] }
	const names = values => Object.fromEntries(values.map(value => [value, value]))
	const { Bir2307Modal } = load("apps/web/features/bir-2307/components/bir-2307-modal.tsx", {
		"react": { useState: (...args) => runtime.useState(...args) },
		"@/core/components/ui/badge": names(["Badge"]),
		"@/core/components/ui/button": names(["Button"]),
		"@/core/components/ui/card": names(["Card", "CardContent", "CardHeader", "CardTitle"]),
		"@/core/components/ui/checkbox": names(["Checkbox"]),
		"@/core/components/ui/dialog": names([
			"Dialog",
			"DialogContent",
			"DialogDescription",
			"DialogFooter",
			"DialogHeader",
			"DialogTitle",
		]),
		"@/core/components/ui/input": names(["Input"]),
		"@/core/components/ui/label": names(["Label"]),
		"@/core/components/ui/textarea": names(["Textarea"]),
		"@/app/(site)/(workspace)/accounting/bir-forms/2307-model": model,
		"../lib/certificate-period": certificatePeriods,
	})
	const props = {
		open: true,
		direction: "sales",
		form: completed(),
		onFormChange: value => calls.changed.push(value),
		reference: "",
		onReferenceChange() {},
		internalNumber: "2307-S-actual",
		statusLabel: "Draft",
		quarter: 4,
		prepared: true,
		readOnly: false,
		canWrite: true,
		busy: false,
		isPreparing: false,
		onOpenChange: value => calls.closed.push(value),
		onSave() {},
		onDownload() {},
		onStatus() {},
		status: "draft",
		preparationControls: null,
		errors: {},
		error: null,
		notice: null,
		previewSource: "blob:verified-official-pdf",
		blankPreviewSource: "blob:blank",
		previewError: null,
		onRetryPreview() {},
		...overrides,
	}
	return {
		calls,
		props,
		render() {
			runtime.begin()
			return Bir2307Modal(props)
		},
	}
}

test("real modal tolerates invalid typed amounts and keeps a valid blank preview visible with an error", () => {
	const form = completed()
	form.incomeRows[0].taxWithheld = "-"
	const f = modalFixture({
		form,
		previewError: "Review the entered amount.",
		previewSource: "blob:blank",
	})
	const tree = f.render()
	assert.match(text(tree), /Review amount/)
	assert.equal(elements(tree, node => node.type === "iframe")[0].props.src, "blob:blank")
	assert.match(text(tree), /Review the entered amount/)
})

test("real modal has functioning fullscreen and resets confirmation when certificate fields change", () => {
	const f = modalFixture()
	let tree = f.render()
	elements(tree, node => node.type === Button && text(node) === "Fullscreen")[0].props.onClick()
	tree = f.render()
	assert.match(elements(tree, node => node.type === "DialogContent")[0].props.className, /h-dvh/)
	assert.equal(elements(tree, node => node.type === "iframe").length, 1)
	assert.ok(elements(tree, node => node.type === Button && text(node) === "Exit fullscreen").length)
	elements(
		tree,
		node =>
			node.props["aria-label"] ===
			"Income payments subject to expanded withholding, row 1, Tax withheld"
	)[0].props.onChange({ target: { value: "60.00" } })
	assert.equal(f.calls.changed[0].ewtConfirmed, false)
	assert.equal(f.calls.changed[0].incomeRows[0].taxWithheld, "60.00")
})

test("viewer modal never renders status or void actions and pending read-only preparation can close", () => {
	for (const status of ["draft", "reviewed", "finalized", "submitted"]) {
		const tree = modalFixture({ status, canWrite: false, readOnly: true }).render()
		const labels = elements(tree, node => node.type === Button).map(text)
		assert.ok(
			!labels.some(label => /Mark reviewed|Finalize certificate|Record as|^Void$/.test(label))
		)
	}
	const preparation = modalFixture({ busy: true, isPreparing: true })
	const tree = preparation.render()
	assert.equal(
		elements(tree, node => node.type === Button && text(node) === "Close")[0].props.disabled,
		false
	)
	tree.props.onOpenChange(false)
	assert.deepEqual(preparation.calls.closed, [false])
})

test("2307 query caches are bound to actor, company, direction and selected quarter", () => {
	let identity = { userId: "actor-a", companyId: "company-a" }
	let actor = "actor-a"
	const queries = []
	const query = method => ({
		queryOptions: ({ input }) => ({ queryKey: ["orpc", "birForms", method, input] }),
	})
	const methods = Object.fromEntries(
		["ewtList", "ewtGet", "ewtSources"].map(method => [method, query(method)])
	)
	const hooks = load("apps/web/features/bir-2307/api/use-bir-2307.ts", {
		"@tanstack/react-query": {
			useQuery: options => {
				queries.push(options)
				return options
			},
		},
		"@/services/better-auth/context/auth-provider": {
			useAuth: () => ({ session: actor ? { user: { id: actor } } : null, isLoading: false }),
		},
		"@/services/realtime/workspace-context": { useRealtimeWorkspace: () => identity },
		"@/services/orpc/client": { orpc: { birForms: methods } },
	})
	const a = hooks.useBir2307Sources({ direction: "sales", year: 2026, quarter: 3 }, true)
	const b = hooks.useBir2307Sources({ direction: "purchases", year: 2026, quarter: 4 }, true)
	assert.notEqual(JSON.stringify(a.queryKey), JSON.stringify(b.queryKey))
	assert.equal(a.enabled, true)
	identity = { userId: "actor-b", companyId: "company-b" }
	actor = "actor-b"
	const other = hooks.useBir2307Sources({ direction: "sales", year: 2026, quarter: 3 }, true)
	assert.notEqual(JSON.stringify(a.queryKey), JSON.stringify(other.queryKey))
	actor = "stale-actor"
	assert.equal(hooks.useBir2307List("sales").enabled, false)
	identity = { userId: "actor-b", companyId: null }
	assert.equal(hooks.useBir2307List("sales").enabled, false)
})

test("new certificate route grants inherit BIR Forms access while keeping sales and purchases distinct", () => {
	const routes = load("packages/contracts/src/app-routes.ts")
	for (const direction of ["sales", "purchases"]) {
		const path = `/accounting/bir-forms/2307-${direction}`
		assert.equal(routes.isRouteAllowedByUser(path, ["/accounting/bir-forms"]), true)
		assert.equal(routes.isRouteAllowedByUser(path, [path]), true)
		assert.equal(
			routes.isRouteAllowedByUser(path, [
				`/accounting/bir-forms/2307-${direction === "sales" ? "purchases" : "sales"}`,
			]),
			false
		)
	}
})
