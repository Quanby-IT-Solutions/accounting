import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const accounting = "apps/web/app/(site)/(workspace)/accounting"
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, name) => name })
const clone = value => JSON.parse(JSON.stringify(value))

function load(path, imports, DateClass = Date) {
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
			Date: DateClass,
			Error,
			URLSearchParams,
			fetch() {
				throw new Error("No direct application requests are allowed in this fixture.")
			},
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "@/core/lib/api-error") return load("apps/web/core/lib/api-error.ts", {})
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name === "next/link") return { __esModule: true, default: "Link" }
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name.startsWith("@/features/accounting-fmis/components/") ||
					name.startsWith("@/features/gam/components/") ||
					name.endsWith("/e-journal-export-button") ||
					name.endsWith("/ledger-book") ||
					name.endsWith("/subsidiary-ledger")
				)
					return names
				throw new Error(`Unexpected journal import: ${name}`)
			},
		}
	)
	return module.exports
}
const presets = load("apps/web/features/general-ledger/lib/manual-journal-presets.ts", {})

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	if (["Dialog", "CreateRecordModal"].includes(value.type) && !value.props.open) return [value]
	return [
		value,
		...nodes(value.props?.children),
		...nodes(value.props?.headerChildren),
		...nodes(value.props?.form),
		...nodes(value.props?.preview),
	]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	if (["Dialog", "CreateRecordModal"].includes(value.type) && !value.props.open) return ""
	return (
		text(value.props?.children) +
		text(value.props?.headerChildren) +
		text(value.props?.form) +
		text(value.props?.preview)
	)
}
const journal = () => ({
	id: 101,
	referenceNo: "GJ-TEST-0001",
	entryDate: "2026-01-01",
	description: "Verified synthetic source",
	period: "January 2026",
	periodId: 1,
	status: "Posted",
	isManual: false,
	reversedEntryId: null,
	totalDebit: "250.25",
	totalCredit: "250.25",
	source: { sourceModule: "sales-invoice", sourceReference: "SOURCE-42" },
	lines: [
		{
			id: 501,
			accountId: 1,
			accountCode: "1010",
			accountTitle: "Cash",
			debitAmount: "250.25",
			creditAmount: "0.00",
		},
		{
			id: 502,
			accountId: 2,
			accountCode: "4000",
			accountTitle: "Sales",
			debitAmount: "0.00",
			creditAmount: "250.25",
		},
	],
})
const generalJournal = (overrides = {}) => ({
	...journal(),
	isManual: true,
	source: { sourceModule: null, sourceReference: null },
	...overrides,
})
const ledger = () => ({
	accountId: 0,
	accountCode: "ALL",
	title: "All Accounts",
	normalBalance: "debit",
	beginningBalance: "0.00",
	totalDebit: "250.25",
	totalCredit: "250.25",
	endingBalance: "0.00",
	hasImbalanceWarning: false,
	lines: journal().lines.map((line, index) => ({
		...line,
		lineId: line.id,
		entryId: 101,
		entryDate: "2026-01-01",
		referenceNo: "GJ-TEST-0001",
		description: "Verified synthetic source",
		debit: line.debitAmount,
		credit: line.creditAmount,
		runningBalance: index ? "0.00" : "250.25",
		source: journal().source,
	})),
})
const accounts = [
	{ id: 1, accountCode: "1010", title: "Cash", accountName: "Cash" },
	{ id: 2, accountCode: "4000", title: "Sales", accountName: "Sales" },
]

function mount(
	page,
	{
		role = "accountant",
		entries = {},
		entriesByScope,
		accountQuery = {},
		periodQuery = {},
		ledgerQuery = {},
		sourceQuery = {},
		mutationErrors = {},
		now = "2026-01-01T17:00:00.000Z",
		search = "",
	} = {}
) {
	const state = [],
		dependencies = [],
		requests = [],
		mutations = [],
		messages = []
	let routeSearch = search
	let cursor = 0,
		effectIndex = 0,
		effects = [],
		tree
	const query = (kind, data, override) => ({
		data,
		isError: false,
		isLoading: false,
		isFetching: false,
		isRefetching: false,
		refetch: async () => {
			requests.push({ kind: `refetch-${kind}` })
			return { data }
		},
		...override,
	})
	const queries = {
		entries: query("entries", [page === "general-journal" ? generalJournal() : journal()], entries),
		scopedEntries: Object.fromEntries(
			Object.entries(entriesByScope ?? {}).map(([scope, overrides]) => [
				scope,
				query("entries", undefined, overrides),
			])
		),
		accounts: query("accounts", accounts, accountQuery),
		periods: query(
			"periods",
			[{ id: 1, label: "January 2026", status: "Open", fiscalYear: 2026 }],
			periodQuery
		),
		ledger: query("ledger", ledger(), ledgerQuery),
		sources: query("sources", { records: [] }, sourceQuery),
	}
	const react = {
		Suspense: "Suspense",
		useState(initial) {
			const slot = cursor++
			if (!Object.hasOwn(state, slot))
				state[slot] = typeof initial === "function" ? initial() : initial
			return [
				state[slot],
				value => {
					state[slot] = typeof value === "function" ? value(state[slot]) : value
				},
			]
		},
		useMemo: callback => callback(),
		useEffect(callback, values) {
			const slot = effectIndex++
			if (
				!dependencies[slot] ||
				values.some((value, index) => value !== dependencies[slot][index])
			) {
				dependencies[slot] = values
				effects.push(callback)
			}
		},
	}
	const mutation = kind => ({
		isPending: false,
		mutateAsync: async input => {
			mutations.push({ kind, input: clone(input) })
			if (mutationErrors[kind]) throw mutationErrors[kind]
			return { ...journal(), status: "Draft", referenceNo: "GJ-SAVED-0002" }
		},
	})
	const hooks = {
		useGlJournalEntriesQuery(input) {
			requests.push({ kind: "entries-input", input: clone(input) })
			return entriesByScope ? queries.scopedEntries[input?.journalScope ?? "all"] : queries.entries
		},
		useGlChartAccountsQuery: () => queries.accounts,
		useGlPeriodsQuery: () => queries.periods,
		useGlAccountLedgerQuery(input) {
			requests.push({ kind: "ledger-input", input: clone(input) })
			return queries.ledger
		},
		useGlLedgerBookQuery(input) {
			requests.push({ kind: "book-input", input: clone(input) })
			return { data: [], isLoading: false, isError: false, refetch: async () => ({ data: [] }) }
		},
		useCreateGlJournalEntryMutation: () => mutation("create"),
		useUpdateGlJournalEntryMutation: () => mutation("update"),
		usePostGlJournalEntryMutation: () => mutation("post"),
		useReverseGlJournalEntryMutation: () => mutation("reverse"),
		useReviewGlJournalEntryMutation: () => mutation("review"),
		useExportGlLedgerMutation: () => mutation("export"),
	}
	class FixedDate extends Date {
		constructor(...args) {
			super(...(args.length ? args : [now]))
		}
		static now() {
			return Date.parse(now)
		}
	}
	const { default: Page } = load(
		`${accounting}/${page}/page.tsx`,
		{
			"react": react,
			"next/navigation": { useSearchParams: () => new URLSearchParams({ search: routeSearch }) },
			"sonner": {
				toast: {
					success: message => messages.push(message),
					error: message => messages.push(message),
					message: message => messages.push(message),
				},
			},
			"@/core/lib/app-access": {
				extractAppRoleOrDefault: () => role,
				canAccessAnyCapability: () => true,
			},
			"@/core/lib/download-csv": { downloadCsv: () => {} },
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({ data: { user: { id: "fixture-user" } }, isPending: false }),
				},
			},
			"@/features/general-ledger/api/use-general-ledger": hooks,
			"@/features/general-ledger/lib/manual-journal-presets": {
				...presets,
				manualJournalPreset(...args) {
					requests.push({ kind: "preset-input", source: args[0] })
					throw new Error("Journal preparation must not apply retired source presets.")
				},
			},
			"@/features/looseleaf-books/api/use-looseleaf-books": {
				useLooseleafBooksQuery(input, enabled) {
					requests.push({ kind: "sources-input", input: clone(input), enabled })
					return queries.sources
				},
			},
			"@/features/accounting-fmis/accounting-modules": {
				ACCOUNTING_MODULES: [
					{
						slug: "general-ledger",
						title: "General Ledger",
						shortTitle: "General Ledger",
						category: "Books",
						accessCapability: "accounting.general_ledger",
					},
				],
				getAccountingCategorySlug: () => "books",
			},
		},
		FixedDate
	)
	const render = () => {
		cursor = effectIndex = 0
		tree = Page()
		while (tree?.type === "Suspense" || typeof tree?.type === "function") {
			tree = tree.type === "Suspense" ? tree.props.children : tree.type(tree.props)
		}
		for (const effect of effects.splice(0)) effect()
		return tree
	}
	render()
	const fixture = {
		render,
		queries,
		requests,
		mutations,
		messages,
		get tree() {
			return tree
		},
		nodes: () => nodes(tree),
		text: () => text(tree),
		modal: () => nodes(tree).find(node => node.type === "CreateRecordModal"),
		journalDialog: () =>
			nodes(tree).find(
				node =>
					node.type === "Dialog" &&
					node.props.open &&
					nodes(node).some(
						child =>
							child.type === "DialogTitle" && /^(New Journal|Edit Journal Entry)$/.test(text(child))
					)
			),
		setRouteSearch(value) {
			routeSearch = value
			render()
			render()
		},
		changeJournal(label, value) {
			const group = nodes(fixture.journalDialog()).find(
				node =>
					Array.isArray(node.props?.children) &&
					node.props.children.some(child => child?.type === "label" && text(child) === label)
			)
			assert.ok(group, label)
			const control = group.props.children.find(child =>
				["Input", "input", "select"].includes(child?.type)
			)
			assert.ok(control, label)
			control.props.onChange({ target: { value } })
			render()
		},
		journalLineControls(kind) {
			return nodes(fixture.journalDialog()).filter(node =>
				kind === "account"
					? node.type === "select" &&
						nodes(node).some(option => option.type === "option" && text(option) === "— Account —")
					: node.type === "Input" && node.props.placeholder === kind
			)
		},
		changeJournalLine(index, kind, value) {
			const control = fixture.journalLineControls(kind)[index]
			assert.ok(control, `${kind} line ${index + 1}`)
			control.props.onChange({ target: { value } })
			render()
		},
		async click(label) {
			const button = nodes(tree).find(node => node.type === "Button" && text(node) === label)
			assert.ok(button, label)
			assert.ok(!button.props.disabled, `${label} is enabled`)
			await button.props.onClick()
			render()
		},
		async submit() {
			await nodes(tree)
				.find(node => node.type === "form")
				.props.onSubmit({ preventDefault() {} })
			render()
		},
		change(label, value) {
			const form = fixture.modal().props.form
			const group = nodes(form).find(
				node =>
					Array.isArray(node.props?.children) &&
					node.props.children.some(
						child => ["label", "Label"].includes(child?.type) && text(child).trim() === label
					)
			)
			assert.ok(group, label)
			const control = group.props.children.find(child => ["Input", "Select"].includes(child?.type))
			assert.ok(control, label)
			if (control.type === "Select") control.props.onValueChange(value)
			else control.props.onChange({ target: { value } })
			render()
		},
	}
	return fixture
}

test("journal load failures show unavailable and a read-only retry instead of zero or a false empty register", async () => {
	const page = mount("general-journal", {
		entries: { data: undefined, isError: true, error: new Error("private SQL details") },
	})
	assert.match(page.text(), /Journal entries could not be loaded/)
	assert.doesNotMatch(page.text(), /No journal entries match|private SQL/)
	assert.equal(
		page.nodes().some(node => node.type === "FinanceSummaryStrip"),
		false
	)
	assert.match(
		page.nodes().find(node => node.type === "SourceDocumentToolbar").props.countLabel,
		/unavailable/
	)
	await page.click("Retry journal entries")
	assert.equal(page.requests.filter(request => request.kind === "refetch-entries").length, 1)
	assert.equal(page.mutations.length, 0)
})

test("failed journal refresh retains the persisted source, totals and Philippine date outside browser timezone", async () => {
	const prior = process.env.TZ
	process.env.TZ = "America/Los_Angeles"
	try {
		const page = mount("general-journal", { entries: { isError: true } })
		assert.match(page.text(), /Showing the last loaded records/)
		assert.match(page.text(), /GJ-TEST-0001/)
		assert.match(page.text(), /Jan 01, 2026/)
		assert.doesNotMatch(page.text(), /Dec 31, 2025/)
		assert.equal(
			page.nodes().find(node => node.type === "FinanceSummaryStrip").props.items[0].value,
			1
		)
		assert.equal(page.nodes().filter(node => node.type === "DataTableRowActions").length, 1)
	} finally {
		if (prior === undefined) delete process.env.TZ
		else process.env.TZ = prior
	}
})

test("journal dependency errors are actionable while saved entries remain visible", async () => {
	const page = mount("general-journal", {
		accountQuery: { data: undefined, isError: true },
		periodQuery: { data: undefined, isError: true },
	})
	assert.match(page.text(), /company accounts could not be loaded/)
	assert.match(page.text(), /posting periods could not be loaded/)
	assert.match(page.text(), /GJ-TEST-0001/)
	assert.equal(
		page.nodes().find(node => node.type === "Button" && text(node) === "New Journal").props
			.disabled,
		true
	)
	await page.click("Retry company accounts")
	await page.click("Retry posting periods")
	assert.equal(page.requests.filter(request => request.kind.startsWith("refetch-")).length, 2)
	assert.equal(page.mutations.length, 0)
})

test("ledger search, account and period filters each change the book that is on screen", async () => {
	const page = mount("general-ledger")
	const book = () => page.requests.filter(request => request.kind === "book-input").at(-1).input
	assert.equal(book().year, 2026)
	assert.equal(book().accountCode, undefined)
	assert.equal(book().month, undefined)
	assert.equal(book().search, undefined)
	assert.equal(book().hideInactive, true)
	const accountSelect = page.nodes().find(node => node.type === "select")
	assert.equal(accountSelect.props.value, "all")
	accountSelect.props.onChange({ target: { value: "1010" } })
	page.render()
	assert.equal(book().accountCode, "1010")
	assert.equal(book().hideInactive, false)
	const period = page
		.nodes()
		.find(
			node =>
				node.type === "Select" &&
				nodes(node).some(option => option.type === "SelectItem" && option.props.value === "2026-2")
		)
	period.props.onValueChange("2026-2")
	page.render()
	assert.equal(book().year, 2026)
	assert.equal(book().month, 2)
	assert.equal(book().accountCode, "1010")
	const searchInput = page
		.nodes()
		.find(node => node.type === "Input" && node.props.id === "general-ledger-entry-search")
	searchInput.props.onChange({ target: { value: "cash" } })
	page.render()
	assert.equal(book().search, "cash")
	assert.equal(book().month, 2)
	assert.equal(book().accountCode, "1010")
	const print = page
		.nodes()
		.find(node => node.type === "AccountingPdfButton" && text(node) === "Print PDF")
	assert.equal(print.props.filename, "general-ledger-1010-2026-02.pdf")
	const printPath = new URL(print.props.path, "https://accounting.test")
	assert.equal(printPath.pathname, "/general-ledger/book.pdf")
	assert.deepEqual(
		Object.fromEntries(printPath.searchParams),
		Object.fromEntries(Object.entries(book()).map(([key, value]) => [key, String(value)]))
	)
	await page.click("Clear search")
	assert.equal(book().search, undefined)
	assert.equal(book().accountCode, "1010")
	await page.submit()
	assert.equal(page.requests.filter(request => request.kind === "refetch-ledger").length, 0)
	await page.submit()
	assert.equal(page.requests.filter(request => request.kind === "refetch-ledger").length, 1)
	assert.equal(page.mutations.length, 0)
})

test("ledger failures distinguish unavailable from cached records and offer a read-only retry", async () => {
	const absent = mount("general-ledger", { ledgerQuery: { data: undefined, isError: true } })
	assert.match(absent.text(), /ledger could not be loaded/)
	assert.doesNotMatch(absent.text(), /No posted activity/)
	assert.ok(
		absent
			.nodes()
			.find(node => node.type === "FinanceSummaryStrip")
			.props.items.every(item => item.value === "—")
	)
	await absent.click("Retry ledger")
	assert.equal(absent.requests.filter(request => request.kind === "refetch-ledger").length, 1)
	const cached = mount("general-ledger", { ledgerQuery: { isError: true } })
	assert.match(cached.text(), /Showing the last loaded records/)
	assert.match(cached.text(), /GJ-TEST-0001/)
	assert.equal(
		cached
			.nodes()
			.filter(
				node =>
					node.type === "TableRow" &&
					node.props.children?.some?.(cell => text(cell) === "GJ-TEST-0001")
			).length,
		2
	)
	assert.equal(cached.mutations.length, 0)
})

test("ledger preparation uses Philippine today before 08:00 and preserves user-entered source date in its saved draft", async () => {
	const page = mount("general-ledger", {
		periodQuery: { data: [{ id: 9, label: "December 2025", status: "Open", fiscalYear: 2025 }] },
	})
	await page.click("New Journal Entry")
	const date = () =>
		nodes(page.modal().props.form).find(node => node.type === "Input" && node.props.type === "date")
			.props.value
	assert.equal(date(), "2026-01-02")
	page.change("GL Date", "2025-12-20")
	page.change("Period", "9")
	page.change("Brief Description / Explanation", "Reviewed synthetic accrual")
	page.change("Debit account", "1")
	page.change("Credit account", "2")
	page.change("Amount", "150.50")
	page.change("Notes", "Confirmed independent accrual")
	assert.equal(page.modal().props.createLabel, "Save Draft")
	await page.modal().props.onCreate()
	page.render()
	assert.equal(page.mutations.length, 1)
	assert.equal(page.mutations[0].kind, "create")
	assert.deepEqual(page.mutations[0].input, {
		entryDate: "2025-12-20",
		description: "Reviewed synthetic accrual",
		periodId: 9,
		currencyCode: "PHP",
		lines: [
			{
				accountId: 1,
				debitAmount: "150.50",
				creditAmount: "0.00",
				remarks: "Confirmed independent accrual",
			},
			{
				accountId: 2,
				debitAmount: "0.00",
				creditAmount: "150.50",
				remarks: "Confirmed independent accrual",
			},
		],
		notes: "Confirmed independent accrual",
		createdById: "fixture-user",
	})
	assert.equal(Object.hasOwn(page.mutations[0].input, "source"), false)
	assert.equal(
		page.requests.filter(
			request => request.kind === "sources-input" || request.kind === "preset-input"
		).length,
		0
	)
	assert.equal(page.modal().props.open, false)
	assert.match(page.text(), /Draft GJ-SAVED-0002 is saved/)
	assert.ok(
		page
			.nodes()
			.some(
				node =>
					node.type === "Link" &&
					node.props.href === "/accounting/general-journal?search=GJ-SAVED-0002"
			)
	)
	assert.match(page.messages.at(-1), /Draft .* saved/)
	assert.ok(!page.mutations.some(mutation => mutation.kind === "post"))
	await page.click("New Journal Entry")
	assert.equal(date(), "2026-01-02")
})

test("read-only ledger and journal users do not receive preparation or posting controls", async () => {
	for (const route of ["general-ledger", "general-journal"]) {
		const page = mount(route, {
			role: "cashier",
			entries: { data: [{ ...journal(), isManual: true, status: "Draft" }] },
		})
		assert.ok(
			!page
				.nodes()
				.some(
					node =>
						node.type === "Button" &&
						["New Journal Entry", "New Journal", "Chart of Accounts"].includes(text(node))
				)
		)
		const action = page.nodes().find(node => node.type === "DataTableRowActions")
		if (action) {
			action.props.onView(action.props.row)
			page.render()
		}
		assert.ok(
			!page
				.nodes()
				.some(
					node =>
						node.type === "Button" &&
						["Post", "Edit", "Submit for Review", "Reverse"].includes(text(node))
				)
		)
		assert.equal(page.mutations.length, 0)
	}
})

test("historical journal source labels remain readable after retiring source presets", () => {
	assert.deepEqual(Object.keys(presets), ["manualJournalSourceLabel"])
	for (const [source, label] of Object.entries({
		general: "General Journal",
		sales_book: "Sales Book Journal",
		cash_receipts: "Cash Receipts Journal",
		purchases_book: "Purchases Book Journal",
		cash_disbursements: "Cash Disbursement Journal",
	}))
		assert.equal(presets.manualJournalSourceLabel(source), label)
	const page = mount("general-journal", {
		entries: {
			data: [
				generalJournal({
					source: { sourceModule: "manual-general", sourceReference: "LEGACY-REFERENCE" },
				}),
			],
		},
	})
	assert.match(page.text(), /Manual · General Journal/)
	assert.match(page.text(), /LEGACY-REFERENCE/)
})

test("journal tables show the source record explanation for generated entries and the entered explanation for manual entries", () => {
	const page = mount("general-journal", {
		entries: {
			data: [
				{
					...journal(),
					description: "Apply PAY-2026-000016 to INV-3",
					sourceDescription: "Customer settlement for consulting services",
				},
			],
		},
	})
	assert.match(page.text(), /Customer settlement for consulting services/)
	assert.doesNotMatch(page.text(), /Apply PAY/)
	page.queries.entries.data = [
		{
			...journal(),
			isManual: true,
			description: "Explanation entered by the accountant",
			sourceDescription: "Source default must not replace this",
		},
	]
	page.render()
	assert.match(page.text(), /Explanation entered by the accountant/)
	assert.doesNotMatch(page.text(), /Source default must not replace this/)
	page.queries.entries.data = [{ ...journal(), sourceDescription: null }]
	page.render()
	assert.match(page.text(), /Verified synthetic source/)
})

test("general journal uses its own query scope and starts with two blank independent lines", async () => {
	const page = mount("general-journal", {
		sourceQuery: { data: undefined, isError: true },
	})
	assert.deepEqual(
		page.requests.filter(request => request.kind === "entries-input").map(request => request.input),
		[{ journalScope: "manual" }]
	)
	assert.equal(page.requests.filter(request => request.kind === "sources-input").length, 0)
	assert.doesNotMatch(page.text(), /Entry type|System entries|All entries/)
	assert.equal(
		page.nodes().some(node => node.type === "EJournalExportButton"),
		false
	)
	const chartLink = page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "Chart of Accounts")
	assert.equal(chartLink?.props.render?.type, "Link")
	assert.equal(chartLink.props.render.props.href, "/accounting/chart-of-accounts")
	await page.click("New Journal")
	assert.doesNotMatch(
		page.text(),
		/Manual journal source|Specific journal record|Source records could not be loaded/
	)
	assert.equal(page.requests.filter(request => request.kind === "sources-input").length, 0)
	assert.deepEqual(
		page.journalLineControls("account").map(control => control.props.value),
		["", ""]
	)
	assert.deepEqual(
		page.journalLineControls("Debit").map(control => control.props.value),
		["0.00", "0.00"]
	)
	assert.deepEqual(
		page.journalLineControls("Credit").map(control => control.props.value),
		["0.00", "0.00"]
	)
	assert.equal(page.mutations.length, 0)
})

function fillIndependentJournal(page, description = "Accrual entered by the accountant") {
	page.changeJournal("GL Date", "2026-01-01")
	page.changeJournal("Period", "1")
	page.changeJournal("Brief Description / Explanation", description)
	page.changeJournal("Notes (optional)", "Reviewed source evidence")
	page.changeJournalLine(0, "account", "1")
	page.changeJournalLine(1, "account", "2")
	page.changeJournalLine(0, "Debit", "123.45")
	page.changeJournalLine(1, "Credit", "123.45")
}

test("new general journal saves the typed explanation without a special-book source or automatic posting", async () => {
	const page = mount("general-journal")
	await page.click("New Journal")
	fillIndependentJournal(page)
	await page.click("Create Journal")
	assert.deepEqual(page.mutations, [
		{
			kind: "create",
			input: {
				entryDate: "2026-01-01",
				description: "Accrual entered by the accountant",
				periodId: 1,
				lines: [
					{ accountId: 1, debitAmount: "123.45", creditAmount: "0.00" },
					{ accountId: 2, debitAmount: "0.00", creditAmount: "123.45" },
				],
				notes: "Reviewed source evidence",
				createdById: "fixture-user",
			},
		},
	])
	assert.equal(page.journalDialog(), undefined)
	assert.match(page.messages.at(-1), /draft saved/)
	assert.equal(page.requests.filter(request => request.kind === "sources-input").length, 0)
	await page.click("New Journal")
	assert.deepEqual(
		page.journalLineControls("account").map(control => control.props.value),
		["", ""]
	)
	assert.deepEqual(
		page.journalLineControls("Debit").map(control => control.props.value),
		["0.00", "0.00"]
	)
})

test("editing an existing general draft keeps its recorded source and updates only editable journal facts", async () => {
	const original = generalJournal({
		id: 303,
		status: "Draft",
		description: "Original accrual explanation",
		source: {
			sourceModule: "general-ledger",
			sourceDocumentType: "manual-adjustment",
			sourceDocumentId: "REVIEWED-303",
			sourceReference: "SOURCE-REVIEW-303",
		},
	})
	const page = mount("general-journal", { entries: { data: [original] } })
	const action = page.nodes().find(node => node.type === "DataTableRowActions")
	action.props.onView(action.props.row)
	page.render()
	assert.match(page.text(), /SOURCE-REVIEW-303/)
	await page.click("Edit")
	assert.deepEqual(
		page.journalLineControls("account").map(control => control.props.value),
		["1", "2"]
	)
	page.changeJournal("Brief Description / Explanation", "Corrected independent accrual")
	await page.click("Save Changes")
	assert.equal(page.mutations.length, 1)
	assert.equal(page.mutations[0].kind, "update")
	assert.equal(page.mutations[0].input.id, 303)
	assert.equal(page.mutations[0].input.description, "Corrected independent accrual")
	assert.deepEqual(
		page.mutations[0].input.lines.map(line => [line.debitAmount, line.creditAmount]),
		[
			["250.25", "0.00"],
			["0.00", "250.25"],
		]
	)
	assert.equal(Object.hasOwn(page.mutations[0].input, "source"), false)
	assert.equal(Object.hasOwn(page.mutations[0].input, "sourceModule"), false)
	assert.equal(page.queries.entries.data[0].source, original.source)
	assert.equal(
		page.mutations.some(mutation => mutation.kind === "post"),
		false
	)
})

test("journal refresh and save failures retain entered independent facts for an unchanged retry", async () => {
	const mutationErrors = { create: new Error("Journal draft could not be saved.") }
	const page = mount("general-journal", { mutationErrors })
	await page.click("New Journal")
	fillIndependentJournal(page, "Retain this explanation after failure")
	page.queries.entries.isError = true
	page.render()
	await page.click("Retry journal entries")
	assert.deepEqual(
		page.journalLineControls("account").map(control => control.props.value),
		["1", "2"]
	)
	await page.click("Create Journal")
	assert.match(page.text(), /Journal draft could not be saved/)
	assert.ok(page.journalDialog())
	assert.ok(
		page
			.nodes()
			.some(
				node =>
					node.type === "Input" && node.props.value === "Retain this explanation after failure"
			)
	)
	assert.deepEqual(
		page.journalLineControls("Debit").map(control => control.props.value),
		["123.45", "0.00"]
	)
	delete mutationErrors.create
	await page.click("Create Journal")
	assert.equal(page.mutations.length, 2)
	assert.deepEqual(page.mutations[1], page.mutations[0])
	assert.equal(Object.hasOwn(page.mutations[1].input, "source"), false)
	assert.equal(page.requests.filter(request => request.kind === "sources-input").length, 0)
	assert.equal(page.requests.filter(request => request.kind === "refetch-entries").length, 1)
	assert.equal(page.journalDialog(), undefined)
})

test("ledger refetch retains a previously loaded account after it leaves active account options", async () => {
	const page = mount("general-ledger", {
		ledgerQuery: { data: { ...ledger(), accountId: 1, accountCode: "1010" } },
	})
	const accountSelect = page.nodes().find(node => node.type === "select")
	accountSelect.props.onChange({ target: { value: "1010" } })
	page.render()
	await page.submit()
	page.queries.accounts.data = []
	page.render()
	await page.submit()
	assert.equal(page.requests.filter(request => request.kind === "refetch-ledger").length, 1)
	assert.match(page.text(), /GJ-TEST-0001/)
	assert.ok(!page.messages.some(message => /Select an account/.test(message)))
})

test("both journal creation forms stay independent without reading special books or applying source presets", async () => {
	for (const route of ["general-journal", "general-ledger"]) {
		const page = mount(route, { sourceQuery: { data: undefined, isError: true } })
		await page.click(route === "general-journal" ? "New Journal" : "New Journal Entry")
		assert.doesNotMatch(
			page.text(),
			/Manual journal source|Specific journal record|Source records could not be loaded/
		)
		assert.equal(
			page.requests.filter(
				request => request.kind === "sources-input" || request.kind === "preset-input"
			).length,
			0
		)
		if (route === "general-ledger") {
			const selectors = nodes(page.modal().props.form).filter(node => node.type === "Select")
			assert.deepEqual(
				selectors.map(control => control.props.value),
				["", "", ""]
			)
			assert.equal(page.modal().props.disabled, false)
		}
		assert.equal(page.mutations.length, 0)
	}
})

test("ledger draft preparation requires a period, explanation, distinct accounts and positive amount", async () => {
	const page = mount("general-ledger")
	await page.click("New Journal Entry")
	const attempt = async expected => {
		await page.modal().props.onCreate()
		page.render()
		assert.equal(page.modal().props.error, expected)
		assert.equal(page.modal().props.open, true)
		assert.equal(page.mutations.length, 0)
	}
	await attempt("Select a posting period.")
	page.change("Period", "1")
	await attempt("Description is required.")
	page.change("Brief Description / Explanation", "Reviewed independent adjustment")
	await attempt("Select debit and credit accounts.")
	page.change("Debit account", "1")
	page.change("Credit account", "1")
	await attempt("Debit and credit accounts must be different.")
	page.change("Credit account", "2")
	page.change("Amount", "0")
	await attempt("Enter an amount greater than zero.")
	assert.equal(
		page.requests.filter(
			request => request.kind === "sources-input" || request.kind === "preset-input"
		).length,
		0
	)
})

test("ledger account and period lookup failures disable draft saving and retry without losing posted activity", async () => {
	const page = mount("general-ledger", {
		accountQuery: { data: undefined, isError: true },
		periodQuery: { data: undefined, isError: true },
	})
	assert.match(page.text(), /Company accounts could not load/)
	assert.match(page.text(), /Posting periods could not be loaded/)
	assert.match(page.text(), /GJ-TEST-0001/)
	await page.click("New Journal Entry")
	assert.equal(page.modal().props.disabled, true)
	await page.click("Reload GL accounts")
	await page.click("Retry posting periods")
	assert.equal(page.requests.filter(request => request.kind === "refetch-accounts").length, 1)
	assert.equal(page.requests.filter(request => request.kind === "refetch-periods").length, 1)
	assert.equal(page.mutations.length, 0)
})

test("failed ledger draft save preserves typed facts and retries the same source-free payload", async () => {
	const mutationErrors = { create: new Error("The journal draft could not be saved.") }
	const page = mount("general-ledger", { mutationErrors })
	await page.click("New Journal Entry")
	page.change("GL Date", "2026-01-01")
	page.change("Period", "1")
	page.change("Brief Description / Explanation", "Accrual to retain after failed save")
	page.change("Debit account", "1")
	page.change("Credit account", "2")
	page.change("Amount", "125.75")
	page.change("Notes", "Reviewed adjustment evidence")
	await page.modal().props.onCreate()
	page.render()
	assert.equal(page.modal().props.error, "The journal draft could not be saved.")
	assert.equal(page.modal().props.open, true)
	assert.ok(
		nodes(page.modal().props.form).some(
			node => node.type === "Input" && node.props.value === "Accrual to retain after failed save"
		)
	)
	assert.ok(
		nodes(page.modal().props.form).some(
			node => node.type === "Input" && node.props.value === "125.75"
		)
	)
	page.queries.ledger.isError = true
	page.render()
	await page.click("Retry ledger")
	assert.ok(
		nodes(page.modal().props.form).some(
			node => node.type === "Input" && node.props.value === "125.75"
		)
	)
	delete mutationErrors.create
	await page.modal().props.onCreate()
	page.render()
	assert.equal(page.mutations.length, 2)
	assert.deepEqual(page.mutations[1], page.mutations[0])
	assert.equal(Object.hasOwn(page.mutations[1].input, "source"), false)
	assert.equal(page.modal().props.open, false)
	assert.equal(page.requests.filter(request => request.kind === "refetch-ledger").length, 1)
	assert.equal(
		page.requests.filter(
			request => request.kind === "sources-input" || request.kind === "preset-input"
		).length,
		0
	)
	assert.equal(
		page.mutations.some(mutation => mutation.kind === "post"),
		false
	)
})

test("ledger deep links search visible movements while retaining all-source balances and queries", async () => {
	const salesLines = ledger().lines.map(line => ({ ...line, referenceNo: "SI-SOURCE-42" }))
	const purchaseLines = ledger().lines.map((line, index) => ({
		...line,
		lineId: 700 + index,
		entryId: 202,
		referenceNo: "AP-SOURCE-88",
		description: "Recorded supplier purchase",
		source: { sourceModule: "accounts-payable", sourceReference: "PURCHASE-EVIDENCE-88" },
	}))
	const page = mount("general-ledger", {
		search: "SI-SOURCE-42",
		ledgerQuery: {
			data: {
				...ledger(),
				totalDebit: "500.50",
				totalCredit: "500.50",
				lines: [...salesLines, ...purchaseLines],
			},
		},
	})
	const searchInput = () =>
		page
			.nodes()
			.find(node => node.type === "Input" && node.props.id === "general-ledger-entry-search")
	const rowsFor = reference =>
		page.nodes().filter(node => node.type === "TableRow" && text(node).includes(reference))
	const summary = () =>
		clone(page.nodes().find(node => node.type === "FinanceSummaryStrip").props.items)
	const originalSummary = summary()
	assert.equal(searchInput().props.value, "SI-SOURCE-42")
	assert.equal(rowsFor("SI-SOURCE-42").length, 2)
	assert.equal(rowsFor("AP-SOURCE-88").length, 0)
	assert.match(page.text(), /Balances cover the full selected ledger/)
	assert.match(originalSummary.find(item => item.label === "Total Debits").value, /500\.50/)
	assert.equal(page.nodes().find(node => node.type === "ModulePagination").props.totalItems, 2)
	assert.ok(page.nodes().some(node => node.type === "EJournalExportButton"))
	assert.ok(
		page.requests
			.filter(request => request.kind === "ledger-input")
			.every(request => Object.keys(request.input).length === 0)
	)

	await page.click("Clear search")
	assert.equal(searchInput().props.value, "")
	assert.equal(rowsFor("SI-SOURCE-42").length, 2)
	assert.equal(rowsFor("AP-SOURCE-88").length, 2)
	assert.equal(page.nodes().find(node => node.type === "ModulePagination").props.totalItems, 4)
	assert.deepEqual(summary(), originalSummary)

	page.setRouteSearch("AP-SOURCE-88")
	assert.equal(searchInput().props.value, "AP-SOURCE-88")
	assert.equal(rowsFor("SI-SOURCE-42").length, 0)
	assert.equal(rowsFor("AP-SOURCE-88").length, 2)
	searchInput().props.onChange({ target: { value: "purchase-evidence-88" } })
	page.render()
	assert.equal(rowsFor("AP-SOURCE-88").length, 2)
	assert.equal(rowsFor("SI-SOURCE-42").length, 0)
	page.setRouteSearch("ABSENT-SOURCE")
	assert.match(page.text(), /No ledger entries match this search/)
	assert.deepEqual(summary(), originalSummary)
	assert.ok(
		page.requests
			.filter(request => request.kind === "ledger-input")
			.every(request => Object.keys(request.input).length === 0)
	)
	assert.equal(page.mutations.length, 0)
})

test("manual journal query identity cannot reuse prior general or all-source cached records", () => {
	const manual = generalJournal({
		source: {
			sourceModule: "general-journal",
			sourceDocumentType: "manual-journal",
			sourceReference: "MANUAL-ENTRY-101",
		},
	})
	const page = mount("general-journal", {
		entriesByScope: {
			all: { data: [{ ...journal(), referenceNo: "ALL-SOURCE-POSTING" }] },
			general: { data: [{ ...journal(), referenceNo: "OLD-GENERAL-OPENING" }] },
			manual: { data: undefined, isError: true },
		},
	})
	assert.deepEqual(
		page.requests.filter(request => request.kind === "entries-input").map(request => request.input),
		[{ journalScope: "manual" }]
	)
	assert.match(page.text(), /Journal entries could not be loaded/)
	assert.doesNotMatch(page.text(), /ALL-SOURCE-POSTING|OLD-GENERAL-OPENING/)
	assert.equal(
		page.nodes().some(node => node.type === "FinanceSummaryStrip"),
		false
	)
	page.queries.scopedEntries.manual.data = [manual]
	page.queries.scopedEntries.manual.isError = false
	page.render()
	assert.match(page.text(), /GJ-TEST-0001/)
	assert.doesNotMatch(page.text(), /ALL-SOURCE-POSTING|OLD-GENERAL-OPENING/)
	assert.ok(
		page
			.nodes()
			.some(
				node =>
					node.type === "Link" &&
					node.props.href === "/accounting/general-journal" &&
					text(node) === "General Journal"
			)
	)
	assert.equal(
		page.nodes().find(node => node.type === "FinanceSummaryStrip").props.items[0].value,
		1
	)
	assert.match(page.tree.props.description, /Only manually prepared General Journal entries/)
	assert.equal(page.mutations.length, 0)
})

test("ledger amount columns stay on one line and long references wrap", () => {
	const referenceNo = `JE-SETUP-${"9d280f337c99971084461dd58ab9f1c6".repeat(2)}`
	const page = mount("general-ledger", {
		ledgerQuery: {
			data: {
				...ledger(),
				lines: ledger().lines.map(line => ({ ...line, referenceNo })),
			},
		},
	})
	const head = label =>
		page.nodes().find(node => node.type === "TableHead" && text(node).includes(label))
	for (const label of ["DEBIT", "CREDIT", "BALANCE", "ACTIONS"]) {
		assert.match(head(label).props.className, /whitespace-nowrap/)
		assert.match(head(label).props.className, /text-right/)
	}
	const reference = page
		.nodes()
		.find(node => node.type === "span" && node.props.title === referenceNo)
	assert.ok(reference)
	assert.match(reference.props.className, /wrap-anywhere/)
	assert.match(reference.props.className, /max-w-64/)
	assert.doesNotMatch(reference.props.className, /whitespace-nowrap/)
	const amount = page.nodes().find(node => node.type === "TableCell" && text(node) === "PHP 250.25")
	assert.match(amount.props.className, /whitespace-nowrap/)
	assert.match(amount.props.className, /tabular-nums/)
})
