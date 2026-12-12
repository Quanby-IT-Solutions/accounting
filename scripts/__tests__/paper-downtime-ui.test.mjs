import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, key) => key })
const paths = {
	manual: "apps/web/app/(site)/(workspace)/accounting/manual-invoices/page.tsx",
	blocks: "apps/web/app/(site)/(workspace)/accounting/offline-official-numbers/page.tsx",
	report:
		"apps/web/app/(site)/(workspace)/accounting/reports/invoices-issued-during-downtime/page.tsx",
}
function load(path, imports = {}, globals = {}) {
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
			Error,
			...globals,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (
					name.startsWith("@/core/components/") ||
					name.endsWith("/finance-summary-strip") ||
					name.endsWith("/source-document-toolbar")
				)
					return names
				throw new Error(`Unexpected paper recovery import: ${name}`)
			},
		}
	)
	return module.exports
}
const reportContract = load("packages/contracts/src/downtime-invoice-report.ts")
const apiError = load("apps/web/core/lib/api-error.ts")
const existingManual = {
	id: 1,
	manualSerial: "PAPER-OLD-001",
	invoiceNo: "RECORDED-001",
	transactionDate: "2026-11-28",
	downtimeFrom: "2026-11-28",
	downtimeTo: "2026-11-28",
	downtimeReason: "Recorded interruption",
	status: "paid",
	grossAmount: "112",
	netAmount: "112",
}
const existingBlock = {
	id: 3,
	deviceId: "stored-device",
	branchCode: "00000",
	documentType: "sales_invoice",
	startNo: 101,
	endNo: 120,
	nextNo: 105,
	unused: 16,
}
const paperRow = {
	id: "paper:1",
	source: "paper",
	provisionalNumber: "BOOKLET-001",
	finalNumber: null,
	offlineCreatedAt: "2026-11-28",
	syncedAt: null,
	deviceId: null,
	issuedBy: "Recorder",
	customerName: "Buyer",
	customerTin: "",
	vatable: "100",
	vat: "12",
	exempt: "0",
	zeroRated: "0",
	total: "112",
	status: "recorded",
	noticeNumber: null,
}
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children), ...nodes(value.props?.headerChildren)]
			: []
}
function text(value) {
	return Array.isArray(value)
		? value.map(text).join(" ")
		: !value || typeof value === "boolean"
			? ""
			: typeof value === "object"
				? `${text(value.props?.children)} ${text(value.props?.headerChildren)}`
				: String(value)
}
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve()
}

async function fixture({
	page = "report",
	online = true,
	user = { id: "user-a", companyId: "company-a", isAdmin: true, role: "company_admin" },
	rows = [paperRow],
	onRecord,
	onClipboard,
	clipboardFails = false,
	queryState = {},
} = {}) {
	const states = [],
		deps = [],
		cleanups = [],
		writes = [],
		mutationOptions = [],
		reads = [],
		downloads = [],
		clipboard = [],
		listeners = new Map()
	const storage = new Map([["qacctg.official-number-block", JSON.stringify(existingBlock)]])
	const initialStorage = JSON.stringify([...storage])
	let index = 0,
		effectIndex = 0,
		effects = [],
		tree
	const navigator = {
		onLine: online,
		clipboard: {
			async writeText(value) {
				clipboard.push(value)
				if (clipboardFails) throw new Error("Clipboard permission denied")
				await onClipboard?.(value)
			},
		},
	}
	const hooks = {
		useState(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot))
				states[slot] = typeof initial === "function" ? initial() : initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
				},
			]
		},
		useRef(initial) {
			const slot = index++
			if (!Object.hasOwn(states, slot)) states[slot] = { current: initial }
			return states[slot]
		},
		useEffect(callback, next) {
			const slot = effectIndex++
			if (!deps[slot] || next.some((value, i) => value !== deps[slot][i])) {
				deps[slot] = next
				effects.push(() => {
					cleanups[slot]?.()
					cleanups[slot] = callback()
				})
			}
		},
	}
	const endpoints = [
		"schemaStatus",
		"manualInvoices",
		"offlineBlocks",
		"downtimeInvoices",
		"downtimeInvoiceExport",
		"recordDowntimePaperInvoice",
	]
	const orpc = {
		einvoiceFunctional: Object.fromEntries(
			endpoints.map(action => [
				action,
				{
					queryOptions: ({ input } = {}) => ({ action, input, queryKey: [action, input] }),
					mutationOptions: () => ({ action }),
				},
			])
		),
	}
	const data = {
		schemaStatus: { birFunctional: true },
		manualInvoices: [existingManual],
		offlineBlocks: [existingBlock],
		downtimeInvoices: {
			rows,
			totals: {
				count: rows.length,
				vatable: "100",
				vat: "12",
				exempt: "0",
				zeroRated: "0",
				total: "112",
			},
		},
	}
	const queryClient = {
		async fetchQuery(options) {
			reads.push(options)
			return {
				filename: `downtime.${options.input.format}`,
				contentType: "application/pdf",
				bodyBase64: Buffer.from("mock-report").toString("base64"),
			}
		},
	}
	const Page = load(
		paths[page],
		{
			"react": hooks,
			"@repo/contracts/downtime-invoice-report": reportContract,
			"@/core/lib/api-error": apiError,
			"@/core/lib/app-access": { extractAppRoleOrDefault: value => value?.role ?? "company_admin" },
			"@/services/better-auth/auth-client": {
				authClient: { useSession: () => ({ data: user ? { user } : null, isPending: false }) },
			},
			"@/services/orpc/client": { orpc },
			"@/services/tanstack-query/query-client": { getQueryClient: () => queryClient },
			"@tanstack/react-query": {
				useQueryClient: () => queryClient,
				useQuery(options) {
					return {
						data: data[options.action],
						isLoading: false,
						isPending: false,
						isError: false,
						isFetching: false,
						...queryState[options.action],
						async refetch() {
							reads.push(options)
							await queryState[options.action]?.refetch?.()
						},
					}
				},
				useMutation(options) {
					mutationOptions.push(options)
					assert.equal(
						options.action,
						"recordDowntimePaperInvoice",
						"only report-only evidence recording is permitted"
					)
					return {
						isPending: false,
						async mutateAsync(body) {
							writes.push(structuredClone(body))
							return onRecord?.(body) ?? { id: 1, bookletSerial: body.bookletSerial, total: "112" }
						},
					}
				},
			},
		},
		{
			navigator,
			Uint8Array,
			Blob,
			atob,
			URL: { createObjectURL: () => "blob:downtime-report", revokeObjectURL() {} },
			document: {
				createElement() {
					return {
						click() {
							downloads.push(this.download)
						},
					}
				},
			},
			window: {
				location: { origin: "https://workspace.example.test" },
				addEventListener: (name, callback) => listeners.set(name, callback),
				removeEventListener: name => listeners.delete(name),
				print() {
					reads.push({ action: "print" })
				},
				localStorage: {
					getItem: key => storage.get(key) ?? null,
					setItem: (key, value) => storage.set(key, value),
					removeItem: key => storage.delete(key),
				},
			},
		}
	).default
	function render() {
		index = effectIndex = 0
		tree = Page()
		for (const callback of effects.splice(0)) callback()
	}
	async function flush() {
		for (let i = 0; i < 5; i++) {
			await settle()
			render()
		}
	}
	render()
	await flush()
	return {
		writes,
		reads,
		mutationOptions,
		downloads,
		clipboard,
		storage,
		initialStorage,
		navigator,
		render,
		flush,
		text: () => text(tree),
		nodes: () => nodes(tree),
		input(id, value) {
			const field = nodes(tree).find(node => node.props.id === id)
			assert.ok(field, `${id} exists`)
			field.props.onChange({ target: { value } })
			render()
		},
		field(id) {
			return nodes(tree).find(node => node.props.id === id)
		},
		button(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node).trim() === label)
			assert.ok(button, `${label} exists`)
			return button
		},
		async click(label) {
			const button = this.button(label)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
		async submit() {
			const form = nodes(tree).find(node => node.props["data-testid"] === "paper-evidence-form")
			assert.ok(form)
			form.props.onSubmit({ preventDefault() {} })
			await flush()
		},
		setOnline(value) {
			navigator.onLine = value
			listeners.get(value ? "online" : "offline")?.()
			render()
		},
		row(id) {
			return nodes(tree).find(node => node.props["data-testid"] === `downtime-row-${id}`)
		},
		async copyRow(id) {
			const button = nodes(tree).find(
				node => node.props["data-testid"] === `paper-copy-button-${id}`
			)
			assert.ok(button)
			assert.notEqual(button.props.disabled, true)
			button.props.onClick()
			await flush()
		},
	}
}

test("initial paper and reserved number reads show table skeletons while filters remain accessible", async () => {
	for (const { page, query, columnCount, readyControl } of [
		{ page: "manual", query: "schemaStatus", columnCount: 8, readyControl: "Filter" },
		{ page: "manual", query: "manualInvoices", columnCount: 8, readyControl: "Filter" },
		{ page: "blocks", query: "offlineBlocks", columnCount: 7, readyControl: "Refresh history" },
		{ page: "report", query: "downtimeInvoices", columnCount: 16, readyControl: "Apply" },
	]) {
		const view = await fixture({
			page,
			queryState: { [query]: { data: undefined, isLoading: true, isPending: true } },
		})
		const skeleton = view.nodes().find(node => node.type === "DataTableSkeleton")
		assert.equal(skeleton?.props.columnCount, columnCount)
		assert.equal(skeleton?.props.showPagination, false)
		assert.ok(
			view.nodes().some(node => node.type === "Button" && text(node).trim() === readyControl)
		)
	}
})

test("manual invoice posting is gated while existing serials, dates and history remain readable", async () => {
	const page = await fixture({ page: "manual" })
	assert.match(page.text(), /Paper invoice posting is gated/)
	assert.match(page.text(), /PAPER-OLD-001/)
	assert.match(page.text(), /2026-11-28/)
	assert.match(page.text(), /RECORDED-001/)
	assert.equal(
		page.nodes().some(node => node.props.id === "manual-serial"),
		false
	)
	assert.equal(
		page.nodes().some(node => node.type === "Button" && /Post manual invoice/.test(text(node))),
		false
	)
	assert.equal(
		page.nodes().find(node => node.type === "a").props.href,
		"/accounting/reports/invoices-issued-during-downtime"
	)
	assert.equal(page.mutationOptions.length, 0)
	assert.equal(page.writes.length, 0)
})

test("reserved numbers are historical-only with no allocation, storage update or issuance instruction", async () => {
	const page = await fixture({ page: "blocks" })
	assert.match(page.text(), /Historical reserved invoice numbers/)
	assert.match(page.text(), /stored-device/)
	assert.match(page.text(), /101.*120/)
	assert.match(page.text(), /local OFF draft references/)
	assert.doesNotMatch(
		page.text(),
		/Reserve block|Disconnect to issue|last invoice this device has synced|reserving|Numbers to reserve/
	)
	await page.click("Refresh history")
	assert.equal(page.reads[0].action, "offlineBlocks")
	assert.equal(page.mutationOptions.length, 0)
	assert.equal(JSON.stringify([...page.storage]), page.initialStorage)
})

test("paper register begins with a blank original date and sends date-only evidence without financial facts", async () => {
	const page = await fixture()
	assert.equal(page.field("paper-issued").props.type, "date")
	assert.equal(page.field("paper-issued").props.value, "")
	assert.equal(page.field("paper-issued").props.required, true)
	await page.click("Record paper evidence")
	page.input("booklet-sn", "PAPER-0123")
	page.input("paper-issued", "2024-02-29")
	page.input("paper-vatable", "100")
	page.input("paper-vat", "12")
	await page.submit()
	assert.equal(page.writes.length, 1)
	const body = page.writes[0]
	assert.equal(body.issuedDate, "2024-02-29")
	assert.equal(body.bookletSerial, "PAPER-0123")
	for (const key of [
		"issuedAt",
		"transactionDate",
		"salesType",
		"amountPaid",
		"invoiceNo",
		"journalEntryId",
		"paymentMethod",
	])
		assert.equal(Object.hasOwn(body, key), false, `${key} is not inferred`)
	assert.equal(page.field("paper-issued").props.value, "")
	assert.equal(
		page.field("paper-copy-url").props.value,
		"https://workspace.example.test/api/v1/einvoice/downtime-paper-invoices/1/copy"
	)
	assert.match(page.text(), /original date\s*2024-02-29.*Use that date in the register filters/)
	assert.equal(page.clipboard.length, 0, "saving evidence never writes the clipboard automatically")
	assert.ok(
		page.mutationOptions.every(
			options => options.retry === false && options.networkMode === "always"
		)
	)
	assert.match(page.text(), /no new electronic number, journal or payment is created/)
})

for (const date of ["", "2025-02-29", "2026-04-31"]) {
	test(`an absent or invalid original paper date cannot fall back to today: ${date || "blank"}`, async () => {
		const page = await fixture()
		page.input("booklet-sn", "PAPER-0123")
		page.input("paper-issued", date)
		await page.submit()
		assert.equal(page.writes.length, 0)
		assert.match(
			page.text(),
			/original date printed on the paper invoice.*Do not substitute today's date/
		)
	})
}

test("date-only rows say time not recorded while explicit legacy timestamps retain Philippine time", async () => {
	const page = await fixture({
		rows: [
			paperRow,
			{
				...paperRow,
				id: "legacy:2",
				provisionalNumber: "PAPER-WITH-TIME",
				offlineCreatedAt: "2026-11-28T02:15:00.000Z",
			},
		],
	})
	assert.match(page.text(), /2026-11-28 \(time not recorded\)/)
	assert.match(page.text(), /10:15:00/)
	assert.equal(page.text().match(/time not recorded/g).length, 1)
})

for (const restriction of [
	{ online: false },
	{
		user: {
			id: "viewer",
			companyId: "company-a",
			isAdmin: true,
			isReadOnlyWorkspace: true,
			workspaceRole: "viewer",
		},
	},
	{ user: { id: "staff", companyId: "company-a", isAdmin: false, role: "company_admin" } },
]) {
	test(`paper evidence writes are blocked for ${JSON.stringify(restriction)} without hiding report history`, async () => {
		const page = await fixture(restriction)
		assert.equal(page.button("Record paper evidence").props.disabled, true)
		page.input("booklet-sn", "PAPER-0123")
		page.input("paper-issued", "2026-11-28")
		await page.submit()
		assert.equal(page.writes.length, 0)
		assert.match(page.text(), /BOOKLET-001/)
		assert.equal(page.button("CSV").props.disabled, undefined)
		assert.equal(page.button("PDF").props.disabled, undefined)
	})
}

test("an assigned accountant can record evidence without an administrator grant", async () => {
	const page = await fixture({
		user: { id: "accountant", companyId: "company-a", isAdmin: false, role: "accountant" },
	})
	page.input("booklet-sn", "PAPER-0123")
	page.input("paper-issued", "2026-11-28")
	await page.submit()
	assert.equal(page.writes.length, 1)
})

test("a lost paper record response preserves serial/date/payload and retries only on explicit action", async () => {
	const page = await fixture({
		onRecord: async () => {
			throw new Error("Response could not be confirmed")
		},
	})
	page.input("booklet-sn", "PAPER-0123")
	page.input("paper-issued", "2026-11-28")
	page.input("paper-details", "Original paper details")
	await page.submit()
	assert.equal(page.writes.length, 1)
	assert.equal(page.field("booklet-sn").props.value, "PAPER-0123")
	assert.equal(page.field("paper-issued").props.value, "2026-11-28")
	assert.match(page.text(), /Refresh the register before retrying this same serial and details/)
	const original = JSON.stringify(page.writes[0])
	await page.click("Refresh register")
	assert.equal(page.writes.length, 1)
	await page.submit()
	assert.equal(page.writes.length, 2)
	assert.equal(JSON.stringify(page.writes[1]), original)
})

test("a rejected paper payload can be corrected through the explicit review and edit action", async () => {
	const page = await fixture({
		onRecord: async body => {
			if (body.total === "not-money") throw new Error("Enter a valid paper invoice total.")
			return { id: 1, bookletSerial: body.bookletSerial, total: body.total }
		},
	})
	page.input("booklet-sn", "PAPER-0123")
	page.input("paper-issued", "2026-11-28")
	page.input("paper-total", "not-money")
	await page.submit()
	assert.equal(page.writes.length, 1)
	assert.match(page.text(), /Enter a valid paper invoice total/)
	await page.click("Edit after reviewing register")
	assert.equal(page.writes.length, 1, "reviewing and unlocking a form is not another submission")
	assert.equal(page.field("booklet-sn").props.value, "PAPER-0123")
	assert.equal(page.field("paper-issued").props.value, "2026-11-28")
	page.input("paper-total", "112")
	await page.submit()
	assert.equal(page.writes.length, 2)
	assert.equal(page.writes[1].bookletSerial, "PAPER-0123")
	assert.equal(page.writes[1].total, "112")
})

test("rapid submit and a connection loss before dispatch cannot create extra paper requests", async () => {
	let done
	const response = new Promise(resolve => {
		done = resolve
	})
	const page = await fixture({ onRecord: () => response })
	page.input("booklet-sn", "PAPER-0123")
	page.input("paper-issued", "2026-11-28")
	const form = page.nodes().find(node => node.props["data-testid"] === "paper-evidence-form")
	form.props.onSubmit({ preventDefault() {} })
	form.props.onSubmit({ preventDefault() {} })
	await page.flush()
	assert.equal(page.writes.length, 1)
	assert.equal(page.button("Saving…").props.disabled, true)
	done({ id: 1 })
	await page.flush()
	page.input("booklet-sn", "PAPER-0124")
	page.input("paper-issued", "2026-11-28")
	page.navigator.onLine = false
	await page.submit()
	assert.equal(page.writes.length, 1)
	assert.match(page.text(), /never queued offline/)
})

test("viewers can export the existing report without a financial or evidence write", async () => {
	const page = await fixture({
		user: { id: "viewer", companyId: "company-a", isReadOnlyWorkspace: true },
	})
	await page.click("CSV")
	await page.click("PDF")
	assert.deepEqual(page.downloads, ["downtime.csv", "downtime.pdf"])
	assert.equal(page.writes.length, 0)
})

test("only a verified paper-register identifier offers an authenticated non-posting copy despite numeric source collisions", async () => {
	const page = await fixture({
		rows: [
			{ ...paperRow, id: "paper:11", paperRecordId: 11 },
			{ ...paperRow, id: "manual:11", paperRecordId: null, provisionalNumber: "LEGACY-MANUAL-11" },
			{
				...paperRow,
				id: "offline:11",
				source: "offline",
				paperRecordId: 11,
				provisionalNumber: "OFF-REFERENCE",
			},
			...[-1, 0, 1.5, "11"].map((id, index) => ({
				...paperRow,
				id: `invalid:${index}`,
				paperRecordId: id,
			})),
		],
	})
	const actual = page.row("paper:11")
	const view = nodes(actual).find(node => node.type === "a")
	assert.equal(view.props.href, "/api/v1/einvoice/downtime-paper-invoices/11/copy")
	assert.equal(view.props.target, "_blank")
	assert.ok(view.props.rel.includes("noopener"))
	assert.match(text(view), /View non-posting copy/)
	for (const id of [
		"manual:11",
		"offline:11",
		"invalid:0",
		"invalid:1",
		"invalid:2",
		"invalid:3",
	]) {
		assert.equal(
			nodes(page.row(id)).some(
				node => node.type === "a" || node.props["data-testid"]?.startsWith("paper-copy-button")
			),
			false
		)
	}
	assert.match(page.text(), /paper original remains authoritative/)
	assert.match(page.text(), /generated from saved source facts, not an original scan/)
	assert.equal(page.writes.length, 0)
})

test("copying a paper source link uses the signed-in origin with no token mint, invoice, journal or payment mutation", async () => {
	const page = await fixture({ rows: [{ ...paperRow, id: "paper:11", paperRecordId: 11 }] })
	await page.copyRow("paper:11")
	assert.deepEqual(page.clipboard, [
		"https://workspace.example.test/api/v1/einvoice/downtime-paper-invoices/11/copy",
	])
	assert.equal(page.field("paper-copy-url").props.value, page.clipboard[0])
	assert.equal(page.field("paper-copy-url").props.readOnly, true)
	assert.match(page.text(), /recipient must sign in and have access to this paper record/)
	assert.equal(page.writes.length, 0)
	assert.equal(page.reads.length, 0)
})

test("clipboard rejection leaves the selected paper's authenticated URL selectable for manual copy", async () => {
	const page = await fixture({
		clipboardFails: true,
		rows: [{ ...paperRow, id: "paper:12", paperRecordId: 12 }],
	})
	await page.copyRow("paper:12")
	assert.match(
		page.text(),
		/Clipboard access was unavailable.*Select and copy the authenticated link below/
	)
	assert.equal(
		page.field("paper-copy-url").props.value,
		"https://workspace.example.test/api/v1/einvoice/downtime-paper-invoices/12/copy"
	)
	let selected = false
	page.field("paper-copy-url").props.onFocus({
		target: {
			select() {
				selected = true
			},
		},
	})
	assert.equal(selected, true)
	assert.equal(page.writes.length, 0)
})

test("rapid row changes cannot replace the selected paper link while clipboard permission is pending", async () => {
	let finish
	const pending = new Promise(resolve => {
		finish = resolve
	})
	const page = await fixture({
		rows: [
			{ ...paperRow, id: "paper:11", paperRecordId: 11, provisionalNumber: "BOOKLET-A" },
			{ ...paperRow, id: "paper:12", paperRecordId: 12, provisionalNumber: "BOOKLET-B" },
		],
		onClipboard: url => (url.includes("/11/") ? pending : undefined),
	})
	const first = nodes(page.row("paper:11")).find(node => node.type === "Button")
	const second = nodes(page.row("paper:12")).find(node => node.type === "Button")
	first.props.onClick()
	second.props.onClick()
	await page.flush()
	assert.equal(page.clipboard.length, 1)
	assert.match(page.field("paper-copy-url").props.value, /\/11\/copy$/)
	assert.equal(
		nodes(page.row("paper:12")).find(node => node.type === "Button").props.disabled,
		true
	)
	finish()
	await page.flush()
	await page.copyRow("paper:12")
	assert.equal(page.clipboard.length, 2)
	assert.match(page.field("paper-copy-url").props.value, /\/12\/copy$/)
	assert.match(page.text(), /Paper source copy:\s*BOOKLET-B/)
	assert.equal(page.writes.length, 0)
})

test("a pending clipboard result cannot restore the selected source link after the active company changes", async () => {
	let finish
	const pending = new Promise(resolve => {
		finish = resolve
	})
	const user = { id: "user-a", companyId: "company-a", isAdmin: true }
	const page = await fixture({
		user,
		rows: [{ ...paperRow, id: "paper:11", paperRecordId: 11 }],
		onClipboard: () => pending,
	})
	const oldView = nodes(page.row("paper:11")).find(node => node.type === "a")
	nodes(page.row("paper:11"))
		.find(node => node.type === "Button")
		.props.onClick()
	await page.flush()
	user.companyId = "company-b"
	page.render()
	await page.flush()
	let prevented = false
	oldView.props.onClick({
		preventDefault() {
			prevented = true
		},
	})
	assert.equal(prevented, true)
	assert.equal(page.field("paper-copy-url"), undefined)
	finish()
	await page.flush()
	assert.equal(page.field("paper-copy-url"), undefined)
	assert.equal(page.clipboard.length, 1)
	assert.equal(page.writes.length, 0)
})

test("the confirmed new paper record remains selected when an earlier clipboard request resolves late", async () => {
	let finish
	const pending = new Promise(resolve => {
		finish = resolve
	})
	const page = await fixture({
		rows: [{ ...paperRow, id: "paper:11", paperRecordId: 11 }],
		onClipboard: () => pending,
	})
	nodes(page.row("paper:11"))
		.find(node => node.type === "Button")
		.props.onClick()
	await page.flush()
	page.input("booklet-sn", "NEW-PAPER-1")
	page.input("paper-issued", "2024-02-29")
	await page.submit()
	assert.match(page.field("paper-copy-url").props.value, /\/1\/copy$/)
	finish()
	await page.flush()
	assert.match(page.field("paper-copy-url").props.value, /\/1\/copy$/)
	assert.match(page.text(), /Paper source copy:\s*NEW-PAPER-1/)
	assert.equal(page.clipboard.length, 1)
	assert.equal(page.writes.length, 1, "only the deliberate paper evidence request is written")
})

test("a saved paper result with an invalid identifier cannot expose a source copy link", async () => {
	const page = await fixture({
		onRecord: async () => ({ id: 0, bookletSerial: "PAPER-1", total: "112" }),
	})
	page.input("booklet-sn", "PAPER-1")
	page.input("paper-issued", "2026-11-28")
	await page.submit()
	assert.equal(page.field("paper-copy-url"), undefined)
	assert.equal(page.clipboard.length, 0)
})

test("a confirmed paper save cannot expose the old company's link after the active scope changes", async () => {
	let finish
	const response = new Promise(resolve => {
		finish = resolve
	})
	const user = { id: "user-a", companyId: "company-a", isAdmin: true }
	const page = await fixture({ user, onRecord: () => response })
	page.input("booklet-sn", "PAPER-1")
	page.input("paper-issued", "2026-11-28")
	page
		.nodes()
		.find(node => node.props["data-testid"] === "paper-evidence-form")
		.props.onSubmit({ preventDefault() {} })
	await page.flush()
	user.companyId = "company-b"
	page.render()
	await page.flush()
	finish({ id: 1, bookletSerial: "PAPER-1", total: "112" })
	await page.flush()
	assert.equal(page.field("paper-copy-url"), undefined)
	assert.equal(page.clipboard.length, 0)
	assert.equal(page.writes.length, 1)
})

test("offline paper-copy actions cannot open a cached copy or write a clipboard link", async () => {
	const page = await fixture({
		online: false,
		rows: [{ ...paperRow, id: "paper:11", paperRecordId: 11 }],
	})
	assert.equal(
		nodes(page.row("paper:11")).some(node => node.type === "a"),
		false
	)
	const button = nodes(page.row("paper:11")).find(node => node.type === "Button")
	assert.equal(button.props.disabled, true)
	button.props.onClick()
	await page.flush()
	assert.equal(page.clipboard.length, 0)
	assert.equal(page.field("paper-copy-url"), undefined)
	assert.equal(page.writes.length, 0)
})

test("a disconnect immediately before clicking an existing copy anchor prevents its navigation", async () => {
	const page = await fixture({ rows: [{ ...paperRow, id: "paper:11", paperRecordId: 11 }] })
	const view = nodes(page.row("paper:11")).find(node => node.type === "a")
	page.navigator.onLine = false
	let prevented = false
	view.props.onClick({
		preventDefault() {
			prevented = true
		},
	})
	await page.flush()
	assert.equal(prevented, true)
	assert.match(page.text(), /Connect to view the authenticated paper source copy/)
	assert.equal(page.writes.length, 0)
})

test("authorized viewers can copy source links while paper posting and new electronic issuance stay gated", async () => {
	const page = await fixture({
		user: { id: "viewer", companyId: "company-a", isReadOnlyWorkspace: true },
		rows: [{ ...paperRow, id: "paper:11", paperRecordId: 11 }],
	})
	await page.copyRow("paper:11")
	assert.equal(page.clipboard.length, 1)
	assert.equal(page.button("Record paper evidence").props.disabled, true)
	assert.match(page.text(), /Financial replacement and new electronic issuance remain gated/)
	assert.equal(page.writes.length, 0)
})
