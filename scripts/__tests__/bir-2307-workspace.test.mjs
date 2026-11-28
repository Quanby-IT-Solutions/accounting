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
const certificateState = load("apps/web/features/bir-2307/lib/certificate-state.ts", {
	"@/app/(site)/(workspace)/accounting/bir-forms/2307-model": model,
})
const allocationApi = load("apps/web/features/bir-2307/lib/book-allocations.ts", {
	"@/app/(site)/(workspace)/accounting/bir-forms/2307-model": model,
	"./certificate-state": certificateState,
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
	Modal = "CertificateModal",
	Automatic = "AutomaticPreparation"
function completed(direction = "sales") {
	return {
		...model.createDefaultBir2307FormData(direction),
		periodFrom: "2026-10-01",
		periodTo: "2026-12-31",
		payeeName: "Payee Company",
		payeeTin: direction === "sales" ? "12345678900000" : "11111111100000",
		payeeAddress: "Manila",
		payorName: "Payor Company",
		payorTin: direction === "sales" ? "11111111100000" : "98765432100000",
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
		updatedAt: "2026-11-09T00:00:00.000Z",
		formData: {
			...completed(direction),
			cwtVersion: 1,
			direction,
			year: 2026,
			quarter: 4,
			certificateReference: "",
			sourceIds: [11],
			sourceHash: "a".repeat(64),
			sourceSnapshots: [{ ...sourceRows[0] }],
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
	sourceData = sourceRows,
	prefillResult,
	saveResult,
	pendingSave,
	pendingStatus,
	pendingOutput,
	bookLines = [],
	autofillGroups = [],
	pendingAutofill,
	autofillError,
} = {}) {
	let runtime = hooks()
	let mountedKey
	let identity = { userId: "actor-a", companyId: "company-a" }
	const calls = {
		prefill: [],
		save: [],
		status: [],
		output: [],
		pdf: [],
		download: [],
		events: [],
		autofill: [],
	}
	const timers = new Map()
	const urls = []
	const revoked = []
	let nextTimer = 0
	let currentRecords = records
	let currentDetail = detailRecord
	let currentSources = sourceData
	let currentBooks = bookLines
	let lastSources
	let lastAutofill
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
		"@/core/components/ui/row-actions-menu": { RowActionsMenu: "RowActionsMenu" },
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
				if ((typeof failPdf === "function" ? failPdf(form) : failPdf) && !options.preview)
					throw new Error("Payor name does not fit the official PDF.")
				return new Uint8Array([37, 80, 68, 70])
			},
		},
		"../lib/certificate-period": certificatePeriods,
		"../lib/certificate-state": certificateState,
		"../lib/book-allocations": allocationApi,
		"./book-allocation-review": { BookAllocationReview: "BookAllocationReview" },
		"./bir-2307-modal": { Bir2307Modal: Modal },
		"./automatic-preparation": { AutomaticPreparation: Automatic },
		"../api/use-bir-2307": {
			useBir2307Autofill: (input, enabled) => {
				lastAutofill = { input, enabled }
				return {
					data: { groups: autofillGroups, warnings: [] },
					isPending: false,
					isFetching: false,
					isError: Boolean(autofillError),
					error: autofillError,
					refetch: async () => {
						calls.autofill.push(structuredClone(input))
						if (pendingAutofill) return pendingAutofill.promise
						return {
							data: { groups: autofillGroups, warnings: [] },
							isError: Boolean(autofillError),
						}
					},
				}
			},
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
					data: { sources: currentSources, warnings: ["Actual EWT amounts require review."] },
					isPending: false,
					isError: false,
					refetch() {},
				}
			},
			useBir2307BookLines: () => ({
				data: { lines: currentBooks },
				isPending: false,
				isError: false,
				refetch() {},
			}),
			useBir2307Mutations: () => ({
				prefill: {
					mutateAsync: async input => {
						calls.prefill.push(structuredClone(input))
						if (pendingPrefill) return pendingPrefill.promise
						if (prefillResult)
							return {
								bookAllocations: input.bookAllocations ?? [],
								bookSnapshots: currentBooks.filter(line =>
									input.bookAllocations?.some(row => row.journalLineId === line.id)
								),
								...(await prefillResult(input)),
							}
						const data = model.createDefaultBir2307FormData(direction)
						data.periodFrom = periods.create2551QPeriod(input.year, input.quarter).periodStart
						data.periodTo = periods.create2551QPeriod(input.year, input.quarter).periodEnd
						data[direction === "sales" ? "payeeName" : "payorName"] = "Current Company"
						const own = direction === "sales" ? "payee" : "payor"
						const other = direction === "sales" ? "payor" : "payee"
						data[`${own}Tin`] = direction === "sales" ? "12345678900000" : "98765432100000"
						data[`${own}Address`] = "Manila"
						data[`${own}ZipCode`] = "1000"
						const first = currentSources.find(source => input.sourceIds.includes(source.id))
						if (first)
							Object.assign(data, {
								[`${other}Name`]: first.partyName,
								[`${other}Tin`]: first.partyTin,
								[`${other}Address`]: first.partyAddress,
							})
						return {
							bookAllocations: input.bookAllocations ?? [],
							bookSnapshots: currentBooks.filter(line =>
								input.bookAllocations?.some(row => row.journalLineId === line.id)
							),
							formData: data,
							sourceIds: input.sourceIds,
							sourceSnapshots: currentSources.filter(source => input.sourceIds.includes(source.id)),
							sourceHash: "a".repeat(64),
							warnings: ["Review actual tax withheld."],
						}
					},
				},
				save: {
					mutateAsync: async input => {
						calls.save.push(structuredClone(input))
						calls.events.push("save")
						if (pendingSave) return pendingSave.promise
						if (saveResult) return saveResult(input)
						const record = saved(input.id ?? 80, direction, {
							updatedAt: "2026-11-09T01:00:00.000Z",
							formData: {
								...structuredClone(input.formData),
								direction,
								year: input.year,
								quarter: input.quarter,
								sourceIds: input.sourceIds,
								sourceHash: input.sourceHash,
								certificateReference: input.certificateReference,
								bookAllocations: input.bookAllocations ?? [],
								bookSnapshots: currentBooks.filter(line =>
									input.bookAllocations?.some(row => row.journalLineId === line.id)
								),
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
						if (pendingStatus) return pendingStatus.promise
						return saved(input.id, direction, { status: input.status })
					},
				},
				output: {
					mutateAsync: async input => {
						calls.output.push(input)
						calls.events.push("output")
						if (pendingOutput) return pendingOutput.promise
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
		automatic: () => elements(tree, node => node.type === Automatic)[0]?.props,
		urls,
		revoked,
		get tree() {
			return tree
		},
		get sourcesQuery() {
			return lastSources
		},
		get autofillQuery() {
			return lastAutofill
		},
		async flush() {
			await runtime.flush()
			render()
			await runtime.flush()
			render()
		},
		press(name, index = 0) {
			const button = elements(tree, node => node.type === Button && text(node) === name)[index]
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
		setSources(value) {
			currentSources = value
			render()
		},
		setBookLines(value) {
			currentBooks = value
			render()
		},
		setDetail(value) {
			currentDetail = value
		},
		unmount() {
			runtime.unmount()
		},
	}
}

function automaticGroup(key, { direction = "sales", source = sourceRows[0], ...extra } = {}) {
	return {
		key,
		partyName: source.partyName,
		partyTin: source.partyTin,
		ready: true,
		missingFacts: [],
		existingCertificateIds: [],
		prefill: {
			automatic: true,
			formData: { ...completed(direction), ewtConfirmed: false },
			sourceIds: [source.id],
			sourceHash: "a".repeat(64),
			sourceSnapshots: [source],
			bookAllocations: [],
			bookSnapshots: [],
			warnings: [],
		},
		...extra,
	}
}

test("automatic preparation saves every ready party as a draft without manual mapping or status changes", async () => {
	for (const direction of ["sales", "purchases"]) {
		const groups = [
			automaticGroup("first", { direction }),
			automaticGroup("new-unclaimed", {
				direction,
				source: sourceRows[1],
				existingCertificateIds: [7],
			}),
			automaticGroup("blocked", {
				direction,
				ready: false,
				missingFacts: ["Actual withholding posting is missing."],
			}),
		]
		const f = fixture({ direction, autofillGroups: groups })
		f.render()
		assert.equal(f.autofillQuery.enabled, true)
		assert.equal(f.modal().open, false)
		f.automatic().onPrepare()
		f.automatic().onPrepare()
		await settle()
		f.render()
		assert.equal(f.calls.save.length, 2, "double clicks do not duplicate a batch")
		assert.deepEqual(
			f.calls.save.map(value => value.sourceIds),
			[[11], [12]]
		)
		for (const input of f.calls.save) {
			assert.equal(input.automatic, true)
			assert.equal(input.direction, direction)
			assert.equal(input.formData.ewtConfirmed, false)
			assert.equal(input.formData.payorSignature, undefined)
		}
		assert.equal(f.calls.prefill.length, 0)
		assert.equal(f.calls.status.length, 0)
		assert.equal(f.calls.output.length, 0)
		assert.match(f.automatic().notice, /2 drafts prepared/)
		assert.equal(f.automatic().busy, false)
		f.unmount()
	}
})

test("blocked automatic groups open known facts with blank withholding without saving or downloading", async () => {
	const group = automaticGroup("missing-withholding", {
		ready: false,
		missingFacts: ["No actual dedicated EWT posting."],
	})
	group.prefill.formData.incomeRows[0].taxWithheld = ""
	const f = fixture({ autofillGroups: [group] })
	f.render()
	f.automatic().onPreview(group)
	f.render()
	await f.flush()
	assert.equal(f.modal().open, true)
	assert.equal(f.modal().prepared, true)
	assert.equal(f.modal().readOnly, true)
	assert.equal(f.modal().previewOnly, true)
	assert.equal(f.modal().form.incomeRows[0].atc, "WI010")
	assert.equal(f.modal().form.incomeRows[0].firstMonth, "1000")
	assert.equal(f.modal().form.incomeRows[0].taxWithheld, "")
	assert.match(text(f.modal().preparationControls), /No actual dedicated EWT posting/)
	f.modal().onSave()
	f.modal().onDownload()
	await settle()
	assert.equal(f.calls.save.length, 0)
	assert.equal(f.calls.status.length, 0)
	assert.equal(f.calls.output.length, 0)
	f.unmount()
})

test("automatic preparation reports partial failures and keeps successful drafts", async () => {
	const f = fixture({
		autofillGroups: [automaticGroup("one"), automaticGroup("two", { source: sourceRows[1] })],
		saveResult: input => {
			if (input.sourceIds[0] === 11) throw new Error("Source facts changed. Refresh transactions.")
			return saved(90)
		},
	})
	f.render()
	f.automatic().onPrepare()
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 2)
	assert.match(f.automatic().notice, /1 draft prepared/)
	assert.match(f.automatic().error, /Customer One: Source facts changed/)
	assert.equal(f.automatic().busy, false)
	assert.equal(f.calls.status.length, 0)
	f.unmount()
})

test("changing workspace cancels remaining automatic draft saves after a pending read", async () => {
	const pending = deferred()
	const f = fixture({ autofillGroups: [automaticGroup("one")], pendingAutofill: pending })
	f.render()
	await f.flush()
	f.automatic().onPrepare()
	f.render()
	f.setIdentity({ userId: "actor-b", companyId: "company-b" })
	pending.resolve({ data: { groups: [automaticGroup("one")], warnings: [] }, isError: false })
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 0)
	assert.equal(f.automatic().busy, false)
	f.unmount()
})

test("automatic quarter selection supports historical years and disables an invalid period", () => {
	const f = fixture()
	f.render()
	f.automatic().onYearChange("2023")
	f.automatic().onQuarterChange(2)
	f.render()
	assert.deepEqual({ ...f.autofillQuery.input }, { direction: "sales", year: 2023, quarter: 2 })
	assert.equal(f.autofillQuery.enabled, true)
	f.automatic().onYearChange("202")
	f.render()
	assert.equal(f.autofillQuery.enabled, false)
	assert.equal(f.automatic().validPeriod, false)
	f.unmount()
})

test("automatic panel displays known ATCs and bases but distinguishes unreconciled invoice withholding", () => {
	const { AutomaticPreparation } = load(
		"apps/web/features/bir-2307/components/automatic-preparation.tsx",
		{
			"@/core/components/ui/badge": { Badge: "Badge" },
			"@/core/components/ui/button": { Button },
			"@/core/components/ui/input": { Input: "Input" },
			"@/core/components/ui/label": { Label: "Label" },
			"../lib/certificate-period": certificatePeriods,
		}
	)
	const group = automaticGroup("blocked", {
		ready: false,
		missingFacts: ["Actual EWT posting is missing."],
		existingCertificateIds: [7],
		recordedWithholdingAmount: "50.00",
	})
	group.prefill.formData.incomeRows[0].taxWithheld = ""
	let opened
	const props = {
		direction: "sales",
		year: "2026",
		quarter: 4,
		groups: [group],
		warnings: [],
		validPeriod: true,
		loading: false,
		refreshing: false,
		busy: false,
		error: null,
		notice: null,
		onPreview: value => {
			opened = value
		},
	}
	const tree = AutomaticPreparation(props)
	assert.match(text(tree), /ATC WI010/)
	assert.match(text(tree), /Oct 1000/)
	assert.match(text(tree), /Recorded invoice withholding: 50.00.*not reconciled/)
	assert.match(text(tree), /Tax withheld Needs source facts/)
	assert.match(text(tree), /Missing source facts/)
	assert.doesNotMatch(text(tree), /Existing certificate/)
	assert.doesNotMatch(text(tree), /Tax withheld ₱0/)
	const prepare = elements(
		tree,
		node => node.type === Button && text(node) === "Prepare all ready drafts (0)"
	)[0]
	assert.equal(prepare.props.disabled, true)
	elements(
		tree,
		node => node.type === Button && text(node) === "Review filled form"
	)[0].props.onClick()
	assert.equal(opened, group)
	const ready = AutomaticPreparation({
		...props,
		groups: [automaticGroup("matched", { recordedWithholdingAmount: "50.00" })],
	})
	assert.match(text(ready), /Ready to prepare/)
	assert.match(text(ready), /Tax withheld ₱50\.00/)
	assert.doesNotMatch(text(ready), /Recorded invoice withholding|not reconciled/)
	for (const recordedWithholdingAmount of ["0.00", null]) {
		const missing = AutomaticPreparation({
			...props,
			groups: [{ ...group, recordedWithholdingAmount }],
		})
		assert.doesNotMatch(text(missing), /Recorded invoice withholding|not reconciled/)
	}
})

test("changing workspace during an automatic save stops the remaining party saves", async () => {
	const pending = deferred()
	const f = fixture({
		autofillGroups: [automaticGroup("one"), automaticGroup("two", { source: sourceRows[1] })],
		pendingSave: pending,
	})
	f.render()
	await f.flush()
	f.automatic().onPrepare()
	await settle()
	assert.equal(f.calls.save.length, 1)
	f.setIdentity({ userId: "actor-b", companyId: "company-b" })
	pending.resolve(saved())
	await settle()
	f.render()
	assert.equal(f.calls.save.length, 1)
	assert.equal(f.automatic().busy, false)
	f.unmount()
})

test("viewers cannot prepare automatic drafts and saved existing certificates can be opened", async () => {
	const viewer = fixture({ viewer: true })
	viewer.render()
	assert.equal(viewer.autofillQuery.enabled, false)
	assert.equal(viewer.automatic(), undefined)
	viewer.unmount()
	const f = fixture({
		records: [saved(7)],
		autofillGroups: [automaticGroup("existing", { ready: false, existingCertificateIds: [7] })],
	})
	f.render()
	f.automatic().onOpenExisting(7)
	f.render()
	await f.flush()
	assert.equal(f.modal().open, true)
	assert.equal(f.modal().internalNumber, "2307-sales-7-server")
	assert.equal(f.calls.save.length, 0)
	f.unmount()
})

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
		bookAllocations: [],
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
	assert.equal(f.calls.status[0].expectedUpdatedAt, record.updatedAt)
	assert.equal(
		elements(f.tree, node => node.type === Button && text(node) === "Refresh source details")
			.length,
		0
	)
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
	assert.equal(f.calls.output[0].expectedUpdatedAt, saved().updatedAt)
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

test("automatic source previews keep draft saving and completed PDF downloads disabled", () => {
	const form = completed()
	form.incomeRows[0].taxWithheld = ""
	const f = modalFixture({
		previewOnly: true,
		readOnly: true,
		canWrite: false,
		internalNumber: null,
		form,
	})
	const tree = f.render()
	const footer = elements(tree, node => node.type === "tfoot")[0]
	assert.equal(text(elements(footer, node => node.type === "td")[4]), "—")
	assert.match(text(tree), /Missing withholding facts stay blank/)
	for (const label of ["Save draft", "Download PDF"]) {
		const button = elements(tree, node => node.type === Button && text(node) === label)[0]
		assert.equal(button.props.disabled, true)
	}
	assert.equal(
		elements(
			tree,
			node =>
				node.type === Button && /Mark reviewed|Finalize certificate|Record as/.test(text(node))
		).length,
		0
	)
})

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
		["ewtList", "ewtGet", "ewtSources", "ewtBookLines", "ewtAutofill"].map(method => [
			method,
			query(method),
		])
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
	const booksA = hooks.useBir2307BookLines({ direction: "sales", year: 2026, quarter: 3 }, true)
	assert.equal(booksA.enabled, true)
	const autoA = hooks.useBir2307Autofill({ direction: "sales", year: 2026, quarter: 3 }, true)
	const autoOtherQuarter = hooks.useBir2307Autofill(
		{ direction: "sales", year: 2025, quarter: 2 },
		true
	)
	assert.notEqual(JSON.stringify(autoA.queryKey), JSON.stringify(autoOtherQuarter.queryKey))
	identity = { userId: "actor-b", companyId: "company-b" }
	actor = "actor-b"
	const other = hooks.useBir2307Sources({ direction: "sales", year: 2026, quarter: 3 }, true)
	assert.notEqual(JSON.stringify(a.queryKey), JSON.stringify(other.queryKey))
	const booksB = hooks.useBir2307BookLines({ direction: "sales", year: 2026, quarter: 3 }, true)
	assert.notEqual(JSON.stringify(booksA.queryKey), JSON.stringify(booksB.queryKey))
	const autoB = hooks.useBir2307Autofill({ direction: "sales", year: 2026, quarter: 3 }, true)
	assert.notEqual(JSON.stringify(autoA.queryKey), JSON.stringify(autoB.queryKey))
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

function sourceCheckbox(f, reference) {
	return elements(
		f.tree,
		node => node.type === "Checkbox" && node.props["aria-label"] === `Select source ${reference}`
	)[0]
}
async function openSaved(f, index = 0) {
	f.render()
	f.press("Open", index)
	f.render()
	await f.flush()
}

for (const direction of ["sales", "purchases"]) {
	test(`${direction} saved draft refresh preserves entered certificate data and waits for explicit save`, async () => {
		const record = saved(7, direction)
		const f = fixture({ direction, records: [record] })
		await openSaved(f)
		assert.equal(f.sourcesQuery.enabled, true)
		const entered = {
			...f.modal().form,
			payorSignatoryName: "Reviewed signer",
			evidenceReference: "Verified manual evidence",
			incomeRows: [
				{ ...f.modal().form.incomeRows[0], firstMonth: "2600.25", taxWithheld: "130.01" },
			],
		}
		f.modal().onFormChange(entered)
		f.render()
		f.press("Refresh source details")
		await settle()
		f.render()
		assert.deepEqual(f.calls.prefill[0].sourceIds, [11])
		assert.equal(f.calls.save.length, 0)
		assert.deepEqual(f.modal().form.incomeRows, entered.incomeRows)
		assert.equal(f.modal().form.payorSignatoryName, entered.payorSignatoryName)
		assert.equal(f.modal().form.evidenceReference, entered.evidenceReference)
		assert.equal(f.modal().form.ewtConfirmed, false)
		assert.match(f.modal().notice, /explicitly save/)
		f.modal().onSave()
		await settle()
		f.render()
		assert.equal(f.calls.save[0].expectedUpdatedAt, record.updatedAt)
		assert.deepEqual(f.calls.save[0].formData.incomeRows, entered.incomeRows)
		assert.equal(f.calls.status.length, 0)
		f.unmount()
	})

	test(`${direction} unsaved manual amounts cannot move to another invoice counterparty`, async () => {
		const f = fixture({ direction })
		f.render()
		f.press("Create 2307 certificate")
		f.render()
		f.press("Start manual certificate")
		await settle()
		f.render()
		f.modal().onFormChange(completed(direction))
		f.render()
		const different = sourceCheckbox(f, "SI-000012")
		assert.equal(different.props.disabled, true)
		different.props.onCheckedChange(true)
		f.render()
		assert.equal(sourceCheckbox(f, "SI-000012").props.checked, false)
		assert.deepEqual(structuredClone(f.modal().form.incomeRows), completed(direction).incomeRows)
		assert.equal(f.calls.prefill.length, 1)
		f.unmount()
	})

	test(`${direction} printed TIN pins identity when saved source snapshot has no TIN`, async () => {
		const record = saved(7, direction)
		record.formData.sourceSnapshots[0].partyTin = ""
		const changed = { ...sourceRows[0], partyTin: "333333333" }
		const f = fixture({ direction, records: [record], sourceData: [changed] })
		await openSaved(f)
		f.press("Refresh source details")
		await settle()
		f.render()
		assert.equal(f.calls.prefill.length, 0)
		assert.match(f.modal().error, /same counterparty/)
		assert.equal(f.modal().form[direction === "sales" ? "payorTin" : "payeeTin"], "11111111100000")
		assert.deepEqual(structuredClone(f.modal().form.incomeRows), completed(direction).incomeRows)
		f.unmount()
	})
}

test("deleted sources can be explicitly replaced by same-party invoices without discarding manual rows", async () => {
	const replacement = { ...sourceRows[0], id: 13, reference: "SI-000013" }
	const f = fixture({ records: [saved()], sourceData: [replacement, sourceRows[1]] })
	await openSaved(f)
	assert.match(
		text(f.modal().preparationControls),
		/invoice ID 11 is not in the current eligible list/
	)
	assert.equal(sourceCheckbox(f, "SI-000012").props.disabled, true)
	sourceCheckbox(f, replacement.reference).props.onCheckedChange(true)
	f.render()
	assert.equal(f.modal().sourceRefreshPending, true)
	f.modal().onSave()
	await settle()
	assert.equal(f.calls.save.length, 0)
	f.press("Remove unavailable source 11")
	f.render()
	f.press("Refresh source details")
	await settle()
	f.render()
	assert.deepEqual(f.calls.prefill[0].sourceIds, [13])
	assert.deepEqual(structuredClone(f.modal().form.incomeRows), completed().incomeRows)
	assert.equal(f.modal().sourceRefreshPending, false)
	assert.equal(f.calls.save.length, 0)
	f.unmount()
})

test("explicit manual detach retains certificate evidence and amounts and resets confirmation", async () => {
	const f = fixture({ records: [saved()], sourceData: [] })
	await openSaved(f)
	f.press("Remove unavailable source 11")
	f.render()
	f.press("Use manual evidence instead")
	await settle()
	f.render()
	assert.deepEqual(f.calls.prefill[0].sourceIds, [])
	assert.deepEqual(structuredClone(f.modal().form.incomeRows), completed().incomeRows)
	assert.equal(f.modal().form.evidenceReference, completed().evidenceReference)
	assert.equal(f.modal().form.ewtConfirmed, false)
	assert.equal(f.calls.save.length, 0)
	f.unmount()
})

test("canonical party matching preserves nonzero legacy branch codes and rejects different taxpayers", () => {
	const party = partyTin => ({ partyId: null, partyName: "Same party", partyTin })
	assert.equal(certificateState.canonicalCertificateTin("987-654-321-123"), "98765432100123")
	assert.equal(
		certificateState.sameCertificateParty(party("987654321123"), party("98765432100123")),
		true
	)
	assert.equal(
		certificateState.sameCertificateParty(party("987654321"), party("98765432100000")),
		true
	)
	assert.equal(
		certificateState.sameCertificateParty(party("987654321123"), party("98765432112300")),
		false
	)
	assert.equal(
		certificateState.sameCertificateParty(
			{ ...party("111111111"), partyId: 1 },
			{ ...party("222222222"), partyId: 1 }
		),
		false
	)
	assert.equal(certificateState.canonicalCertificateTin("000000000"), null)
	assert.equal(
		certificateState.printableCertificateSignature({ ...completed(), payorTin: "987654321123" }),
		certificateState.printableCertificateSignature({ ...completed(), payorTin: "98765432100123" })
	)
})

for (const direction of ["sales", "purchases"]) {
	for (const changed of [
		{ partyId: 2, partyTin: "" },
		{ partyId: 1, partyTin: "333333333" },
		{ partyId: null, partyTin: "" },
	]) {
		test(`${direction} refresh verifies returned identity instead of cached party ${JSON.stringify(changed)}`, async () => {
			const other = direction === "sales" ? "payor" : "payee"
			const f = fixture({
				direction,
				records: [saved(7, direction)],
				prefillResult: input => ({
					formData: {
						...completed(direction),
						[`${other}Name`]: "Changed counterparty",
						[`${other}Tin`]: changed.partyTin,
					},
					sourceIds: input.sourceIds,
					sourceHash: "b".repeat(64),
					sourceSnapshots: [{ ...sourceRows[0], ...changed }],
					warnings: [],
				}),
			})
			await openSaved(f)
			f.press("Refresh source details")
			await settle()
			f.render()
			assert.equal(f.calls.prefill.length, 1)
			assert.match(f.modal().error, /counterparty does not match/)
			assert.equal(f.modal().form[`${other}Tin`], "11111111100000")
			assert.deepEqual(structuredClone(f.modal().form.incomeRows), completed(direction).incomeRows)
			assert.equal(f.calls.save.length, 0)
			f.unmount()
		})
	}
}

test("source refresh displays freshly verified serials instead of cached invoice references", async () => {
	const f = fixture({
		records: [saved()],
		prefillResult: input => ({
			formData: completed(),
			sourceIds: input.sourceIds,
			sourceHash: "b".repeat(64),
			sourceSnapshots: [{ ...sourceRows[0], reference: "SI-CORRECTED-000011" }],
			warnings: [],
		}),
	})
	await openSaved(f)
	f.press("Refresh source details")
	await settle()
	f.render()
	assert.match(text(f.modal().preparationControls), /Linked source references: SI-CORRECTED-000011/)
	assert.equal(f.modal().form.ewtConfirmed, false)
	assert.equal(f.calls.save.length, 0)
	f.unmount()
})

test("repeated refresh cannot lose a known printed TIN after the master returns a blank TIN", async () => {
	let refreshes = 0
	const f = fixture({
		records: [saved()],
		prefillResult: input => {
			const tin = ++refreshes === 1 ? "" : "333333333"
			return {
				formData: { ...completed(), payorTin: tin },
				sourceIds: input.sourceIds,
				sourceHash: "b".repeat(64),
				sourceSnapshots: [{ ...sourceRows[0], partyTin: tin }],
				warnings: [],
			}
		},
	})
	await openSaved(f)
	f.press("Refresh source details")
	await settle()
	f.render()
	assert.equal(f.modal().form.payorTin, "11111111100000")
	f.press("Refresh source details")
	await settle()
	f.render()
	assert.match(f.modal().error, /counterparty does not match/)
	assert.equal(f.modal().form.payorTin, "11111111100000")
	assert.deepEqual(structuredClone(f.modal().form.incomeRows), completed().incomeRows)
	f.unmount()
})

for (const action of ["review", "download"]) {
	test(`server-updated printed details cannot silently ${action} an unseen persisted snapshot`, async () => {
		const f = fixture({
			records: [saved()],
			saveResult: input =>
				saved(input.id, "sales", {
					updatedAt: "2026-11-09T02:00:00.000Z",
					formData: {
						...input.formData,
						direction: "sales",
						year: 2026,
						quarter: 4,
						sourceIds: input.sourceIds,
						sourceHash: input.sourceHash,
						payeeName: "New registered legal name",
					},
				}),
		})
		await openSaved(f)
		f.modal().onFormChange({
			...f.modal().form,
			evidenceReference: "New evidence explicitly reviewed",
		})
		f.render()
		if (action === "review") f.modal().onStatus("reviewed")
		else f.modal().onDownload()
		await settle()
		f.render()
		assert.equal(f.calls.save.length, 1)
		assert.equal(f.calls.status.length, 0)
		assert.equal(f.calls.output.length, 0)
		assert.equal(f.calls.download.length, 0)
		assert.equal(f.modal().form.payeeName, "New registered legal name")
		assert.equal(f.modal().form.ewtConfirmed, false)
		assert.match(f.modal().error, /Registered details changed/)
		f.unmount()
	})
}

test("cosmetic TIN normalization preflights the exact returned snapshot without false review reset", async () => {
	const f = fixture({
		records: [saved()],
		saveResult: input =>
			saved(input.id, "sales", {
				updatedAt: "2026-11-09T02:00:00.000Z",
				formData: {
					...input.formData,
					direction: "sales",
					year: 2026,
					quarter: 4,
					sourceIds: input.sourceIds,
					sourceHash: input.sourceHash,
					payorTin: "11111111100000",
				},
			}),
	})
	await openSaved(f)
	f.modal().onFormChange({ ...f.modal().form, payorTin: "111-111-111-000" })
	f.render()
	f.modal().onStatus("reviewed")
	await settle()
	f.render()
	assert.deepEqual(f.calls.events.slice(0, 4), ["strict-pdf", "save", "strict-pdf", "status"])
	assert.equal(f.calls.status[0].expectedUpdatedAt, "2026-11-09T02:00:00.000Z")
	assert.equal(f.calls.pdf[1].form.payorTin, "11111111100000")
	f.unmount()
})

test("revision conflicts preserve edits until an explicit saved-certificate reload", async () => {
	const f = fixture({
		records: [saved()],
		saveResult: async () => {
			throw new Error("This certificate changed. Reload before saving.")
		},
	})
	await openSaved(f)
	f.modal().onFormChange({ ...f.modal().form, evidenceReference: "Keep this unsaved evidence" })
	f.render()
	f.modal().onSave()
	await settle()
	f.render()
	assert.equal(f.calls.save[0].expectedUpdatedAt, saved().updatedAt)
	assert.equal(f.modal().form.evidenceReference, "Keep this unsaved evidence")
	assert.match(f.modal().error, /certificate changed/)
	const latest = saved(7, "sales", { updatedAt: "2026-11-09T03:00:00.000Z" })
	latest.formData.evidenceReference = "Another administrator's saved evidence"
	f.setDetail(latest)
	f.press("Reload saved certificate")
	f.render()
	await f.flush()
	assert.equal(f.modal().form.evidenceReference, latest.formData.evidenceReference)
	f.unmount()
})

for (const phase of ["save", "status", "output"]) {
	test(`late ${phase} responses cannot update or download a different certificate`, async () => {
		const pending = deferred()
		const f = fixture({
			records: [saved(7), saved(8)],
			...(phase === "save"
				? { pendingSave: pending }
				: phase === "status"
					? { pendingStatus: pending }
					: { pendingOutput: pending, viewer: true }),
		})
		await openSaved(f)
		if (phase === "save") f.modal().onSave()
		else if (phase === "status") f.modal().onStatus("reviewed")
		else f.modal().onDownload()
		await settle()
		f.setIdentity({ userId: "actor-b", companyId: "company-a" })
		f.press("Open", 1)
		f.render()
		await f.flush()
		assert.equal(f.modal().internalNumber, "2307-sales-8-server")
		pending.resolve(saved(7, "sales", { status: phase === "status" ? "reviewed" : "draft" }))
		await settle()
		f.render()
		assert.equal(f.modal().internalNumber, "2307-sales-8-server")
		assert.equal(f.calls.download.length, 0)
		assert.equal(f.modal().notice, null)
		f.unmount()
	})
}

function actualBookLine(direction = "sales", overrides = {}) {
	return {
		id: 501,
		entryId: 301,
		date: "2026-10-11",
		reference: "GJ-EWT-301",
		accountId: 91,
		accountCode: direction === "sales" ? "1350" : "2150",
		accountName:
			direction === "sales"
				? "Creditable withholding receivable"
				: "Creditable withholding payable",
		debitAmount: direction === "sales" ? "37.50" : "0.00",
		creditAmount: direction === "purchases" ? "37.50" : "0.00",
		customerId: direction === "sales" ? 1 : null,
		supplierId: direction === "purchases" ? 1 : null,
		partyTin: "111111111",
		partyName: "Customer One",
		sourceId: 11,
		...overrides,
	}
}
function actualAllocation(overrides = {}) {
	return {
		sourceId: 11,
		journalLineId: 501,
		section: "income",
		atc: "WI010",
		incomePayment: "Verified service payment",
		taxBase: "800.00",
		recognitionDate: "2026-10-11",
		confirmed: true,
		...overrides,
	}
}
function bookPanel(f) {
	return elements(f.tree, node => node.type === "BookAllocationReview")[0]?.props
}
function bookPrefill(direction, lines) {
	return input => ({
		formData: {
			...completed(direction),
			ewtConfirmed: false,
			incomeRows: input.bookAllocations.length
				? [
						{
							incomePayment: "Verified service payment",
							atc: "WI010",
							firstMonth: "800.00",
							secondMonth: "0.00",
							thirdMonth: "0.00",
							taxWithheld: "37.50",
						},
					]
				: [],
		},
		sourceIds: input.sourceIds,
		sourceHash: (input.bookAllocations.length ? "b" : "a").repeat(64),
		sourceSnapshots: sourceRows.filter(source => input.sourceIds.includes(source.id)),
		bookAllocations: input.bookAllocations,
		bookSnapshots: lines.filter(line =>
			input.bookAllocations.some(allocation => allocation.journalLineId === line.id)
		),
		warnings: [],
	})
}
async function generateFromBook(direction = "sales") {
	const line = actualBookLine(direction)
	const f = fixture({ direction, bookLines: [line], prefillResult: bookPrefill(direction, [line]) })
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	sourceCheckbox(f, "SI-000011").props.onCheckedChange(true)
	f.render()
	f.change("cwt-amount-source", "books")
	bookPanel(f).onChange(allocationApi.draftBookAllocations([actualAllocation()], [line]))
	f.render()
	f.press("Autofill from reviewed books")
	await settle()
	f.render()
	return { f, line }
}

for (const direction of ["sales", "purchases"]) {
	test(`${direction} reviewed-book autofill consumes backend rows and preserves actual posted tax provenance`, async () => {
		const { f, line } = await generateFromBook(direction)
		assert.equal(f.modal().prepared, true)
		assert.equal(f.modal().financialRowsLocked, true)
		assert.equal(
			f.modal().form.incomeRows[0].taxWithheld,
			"37.50",
			"actual book tax differs from the invoice adjustment and a guessed rate"
		)
		assert.equal(f.modal().form.incomeRows[0].firstMonth, "800.00")
		assert.equal(f.modal().form.ewtConfirmed, false)
		assert.deepEqual(f.calls.prefill[0].bookAllocations, [actualAllocation()])
		assert.equal(
			Object.hasOwn(f.calls.prefill[0].bookAllocations[0], "reviewedLineSignature"),
			false
		)
		assert.equal(f.calls.save.length, 0)
		assert.equal(f.calls.status.length, 0)
		assert.equal(f.modal().sourceRefreshPending, false)
		assert.equal(bookPanel(f).lines[0].id, line.id)
		f.modal().onSave()
		await settle()
		f.render()
		assert.deepEqual(f.calls.save[0].bookAllocations, [actualAllocation()])
		assert.equal(
			f.modal().financialRowsLocked,
			true,
			"saved book mode survives normalized response"
		)
		f.unmount()
	})
}

test("editing reviewed metadata blocks saving until explicit regeneration and confirmation", async () => {
	const { f } = await generateFromBook()
	bookPanel(f).onChange([
		{
			...bookPanel(f).drafts[0],
			taxBase: "900.00",
			confirmed: false,
			reviewedLineSignature: undefined,
		},
	])
	f.render()
	assert.equal(f.modal().sourceRefreshPending, true)
	f.modal().onSave()
	await settle()
	assert.equal(f.calls.save.length, 0)
	f.press("Autofill from reviewed books")
	await settle()
	f.render()
	assert.equal(f.calls.prefill.length, 1)
	assert.match(f.modal().error, /confirm the current posted line/)
	f.unmount()
})

test("explicit manual switch clears allocations after refreshing the hash and keeps displayed amounts", async () => {
	const { f } = await generateFromBook()
	const generated = structuredClone(f.modal().form.incomeRows)
	f.change("cwt-amount-source", "manual")
	assert.equal(f.modal().sourceRefreshPending, true)
	assert.equal(f.modal().financialRowsLocked, true)
	f.modal().onSave()
	await settle()
	assert.equal(f.calls.save.length, 0)
	f.press("Apply manual amounts")
	await settle()
	f.render()
	assert.deepEqual(f.calls.prefill.at(-1).bookAllocations, [])
	assert.equal(f.modal().financialRowsLocked, false)
	assert.deepEqual(structuredClone(f.modal().form.incomeRows), generated)
	assert.equal(f.modal().form.ewtConfirmed, false)
	f.modal().onSave()
	await settle()
	assert.deepEqual(f.calls.save.at(-1).bookAllocations, [])
	f.unmount()
})

test("missing book lines and unreviewed facts never generate a zero or estimated certificate", async () => {
	const f = fixture()
	f.render()
	f.press("Create 2307 certificate")
	f.render()
	sourceCheckbox(f, "SI-000011").props.onCheckedChange(true)
	f.render()
	f.change("cwt-amount-source", "books")
	assert.match(text(f.modal().preparationControls), /No eligible actual withholding postings/)
	bookPanel(f).onChange([actualAllocation()])
	f.render()
	f.press("Autofill from reviewed books")
	await settle()
	f.render()
	assert.equal(f.calls.prefill.length, 0)
	assert.equal(f.calls.save.length, 0)
	assert.equal(f.modal().prepared, false)
	assert.match(f.modal().error, /eligible invoice and posted withholding journal line/)
	f.unmount()
})

test("changed book facts require current-line reconfirmation, while JSON property order does not", async () => {
	const { f, line } = await generateFromBook()
	f.setBookLines([Object.fromEntries(Object.entries(line).reverse())])
	assert.equal(f.modal().sourceRefreshPending, false)
	f.setBookLines([{ ...line, debitAmount: "42.00" }])
	assert.equal(f.modal().sourceRefreshPending, true)
	f.press("Autofill from reviewed books")
	await settle()
	f.render()
	assert.equal(f.calls.prefill.length, 1)
	assert.match(f.modal().error, /Changed book facts require confirmation again/)
	f.unmount()
})

test("book allocation validation blocks duplicate lines, missing invoice coverage and mismatched sources", () => {
	const line = actualBookLine()
	const draft = allocationApi.draftBookAllocations([actualAllocation()], [line])[0]
	assert.throws(
		() => allocationApi.reviewedBookAllocations([draft, draft], [sourceRows[0]], [line], "sales"),
		/only once/
	)
	assert.throws(
		() => allocationApi.reviewedBookAllocations([draft], sourceRows, [line], "sales"),
		/every selected invoice/
	)
	assert.throws(
		() =>
			allocationApi.reviewedBookAllocations(
				[{ ...draft, sourceId: 12 }],
				[sourceRows[1]],
				[line],
				"sales"
			),
		/different source or counterparty/
	)
	assert.throws(
		() =>
			allocationApi.reviewedBookAllocations(
				[{ ...draft, recognitionDate: "2026-11-11" }],
				[sourceRows[0]],
				[line],
				"sales"
			),
		/posted business date/
	)
	assert.throws(
		() =>
			allocationApi.reviewedBookAllocations(
				[{ ...draft, taxBase: "" }],
				[sourceRows[0]],
				[line],
				"sales"
			),
		/positive withholding base/
	)
})

test("book-generated financial row handlers are locked while supporting evidence remains editable", () => {
	const f = modalFixture({ financialRowsLocked: true })
	const tree = f.render()
	const amount = elements(
		tree,
		node => node.type === "Input" && node.props["aria-label"]?.includes("Tax withheld")
	)[0]
	amount.props.onChange({ target: { value: "999" } })
	assert.equal(f.calls.changed.length, 0)
	const evidence = elements(
		tree,
		node => node.type === "Textarea" && node.props.id === "cwt-evidence"
	)[0]
	evidence.props.onChange({ target: { value: "Verified book support" } })
	assert.equal(f.calls.changed.length, 1)
	assert.equal(f.calls.changed[0].evidenceReference, "Verified book support")
})

test("actual allocation panel binds the recognition date and confirmation to the chosen current book line", () => {
	const { BookAllocationReview } = load(
		"apps/web/features/bir-2307/components/book-allocation-review.tsx",
		{
			"@/core/components/ui/button": { Button },
			"@/core/components/ui/checkbox": { Checkbox: "Checkbox" },
			"@/core/components/ui/input": { Input: "Input" },
			"@/core/components/ui/label": { Label: "Label" },
			"../lib/book-allocations": allocationApi,
		}
	)
	const line = actualBookLine()
	let drafts = [allocationApi.blankBookAllocation(11)]
	const props = {
		drafts,
		onChange: value => {
			drafts = value
			props.drafts = value
		},
		sources: [sourceRows[0]],
		lines: [line],
		direction: "sales",
	}
	let tree = BookAllocationReview(props)
	elements(tree, node => node.props.id === "cwt-book-line-0")[0].props.onChange({
		target: { value: "501" },
	})
	assert.equal(drafts[0].recognitionDate, line.date)
	assert.equal(drafts[0].confirmed, false)
	tree = BookAllocationReview(props)
	elements(tree, node => node.type === "Checkbox")[0].props.onCheckedChange(true)
	assert.equal(drafts[0].reviewedLineSignature, allocationApi.bookFactsSignature(line))
	tree = BookAllocationReview(props)
	elements(tree, node => node.props.id === "cwt-book-base-0")[0].props.onChange({
		target: { value: "800" },
	})
	assert.equal(drafts[0].confirmed, false)
	assert.equal(drafts[0].reviewedLineSignature, undefined)
	assert.match(text(tree), /Actual tax-side amount PHP 37.50/)
	tree = BookAllocationReview(props)
	elements(tree, node => node.type === "Checkbox")[0].props.onCheckedChange(true)
	tree = BookAllocationReview(props)
	elements(
		tree,
		node => node.type === Button && text(node) === "Use recorded pre-VAT base"
	)[0].props.onClick()
	assert.equal(drafts[0].taxBase, sourceRows[0].incomeAmount)
	assert.equal(drafts[0].confirmed, false)
	assert.equal(drafts[0].reviewedLineSignature, undefined)
	assert.match(text(tree), /mixed payments may need a smaller base/)
})
