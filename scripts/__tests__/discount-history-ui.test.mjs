import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, key) => key })
function load(path, imports = {}) {
	if (path === "packages/contracts/src/receipt-template.ts")
		return loadContractModule("receipt-template.ts")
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
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (
					name.startsWith("@/core/components/") ||
					name.endsWith("/module-loading-skeleton") ||
					name.endsWith("/finance-summary-strip")
				)
					return names
				throw new Error(`Unexpected discount history import: ${name}`)
			},
			fetch() {
				throw new Error("History UI tests cannot access a network.")
			},
		}
	)
	return module.exports
}
const receipt = load("packages/contracts/src/receipt-template.ts")
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [
		value,
		...nodes(value.props?.children),
		...nodes(value.props?.headerChildren),
		...nodes(value.props?.render),
	]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === undefined || value === null || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}
const record = (id, discountType, status, rate, amount, vatImpactAmount = "0.00") => ({
	id,
	discountType,
	status,
	rate,
	amount,
	vatImpactAmount,
	discountCode: `DISC-${id}`,
	salesInvoiceId: 100 + id,
	saleReference: `INV-${id}`,
	receiptNo: `INV-${id}`,
	createdAt: "2026-11-28T01:00:00Z",
	customerName: "Recorded customer",
	beneficiaryName: "Recorded beneficiary",
	beneficiaryIdNo: `ID-${id}`,
	beneficiaryEvidence: "Saved evidence",
	discountBasis: "Saved basis",
	referenceNo: `REF-${id}`,
	isPostedLocked: status === "applied",
})
const history = [
	record(1, "national_athlete_coach", "applied", "0.1000", "224.00", "26.88"),
	record(2, "solo_parent", "pending_approval", "0.1000", "100.00"),
	record(3, "senior_citizen", "reversed", "0.0500", "50.00"),
]
function mount(records = history) {
	const states = [],
		calls = [],
		queries = []
	let index = 0,
		tree
	const mutation = kind => () => ({
		isPending: false,
		mutateAsync: async payload => {
			assert.ok(
				["reject", "reverse"].includes(kind),
				"new statutory adjustments cannot be written here"
			)
			calls.push({ kind, payload })
			return {}
		},
	})
	const Page = load("apps/web/app/(site)/(workspace)/accounting/discounts/page.tsx", {
		"react": {
			useMemo: callback => callback(),
			useState(initial) {
				const slot = index++
				if (!Object.hasOwn(states, slot)) states[slot] = initial
				return [
					states[slot],
					value => {
						states[slot] = typeof value === "function" ? value(states[slot]) : value
					},
				]
			},
		},
		"next/link": { __esModule: true, default: "Link" },
		"@repo/contracts/receipt-template": receipt,
		"@/core/lib/app-access": {
			canAccessAnyCapability: () => true,
			extractAppRoleOrDefault: () => "company_admin",
		},
		"@/services/better-auth/auth-client": {
			authClient: { useSession: () => ({ data: { user: { id: "test-user" } }, isPending: false }) },
		},
		"@/features/accounting-fmis/accounting-modules": {
			ACCOUNTING_MODULES: [
				{
					slug: "discounts",
					title: "Discounts",
					shortTitle: "Discounts",
					category: "Sales",
					accessCapability: "sales.discounts",
				},
			],
			getAccountingCategorySlug: () => "sales",
		},
		"@/features/discounts/api/use-discounts": {
			useDiscountsQuery(input) {
				queries.push(input)
				return { data: records, isError: false, isLoading: false }
			},
			useDiscountQuery: id => ({
				data: records.find(record => record.id === id),
				isLoading: false,
			}),
			useCreateDiscountMutation: mutation("create"),
			useUpdateDiscountMutation: mutation("update"),
			useApproveDiscountMutation: mutation("approve"),
			useRejectDiscountMutation: mutation("reject"),
			useReverseDiscountMutation: mutation("reverse"),
		},
		"../components/accounting-record-load-error": {
			AccountingRecordLoadError: "AccountingRecordLoadError",
		},
		"../components/record-pagination": {
			RecordPagination: "RecordPagination",
			useRecordPagination: records => ({ pageItems: records }),
		},
	}).default
	function render() {
		index = 0
		tree = Page()
	}
	render()
	return {
		render,
		calls,
		queries,
		nodes: () => nodes(tree),
		text: () => text(tree),
		actions: () => nodes(tree).filter(node => node.type === "DataTableRowActions"),
	}
}

test("discount history directs new discounts to invoices without offering create, edit or approve actions", () => {
	const page = mount()
	assert.ok(page.nodes().some(node => node.props.href === "/accounting/sales-invoice"))
	assert.match(page.text(), /ordinary invoice line discounts for regular promotions/)
	assert.match(page.text(), /Verify statutory benefits by item/)
	assert.equal(
		page
			.nodes()
			.some(
				node =>
					node.type === "Button" &&
					/Add Discounts|Create Discount|Update Discount|Approve/.test(text(node))
			),
		false
	)
	assert.equal(
		page.nodes().some(node => node.type === "SelectItem"),
		false
	)
	for (const action of page.actions()) {
		assert.equal(action.props.onEdit, undefined)
		assert.equal(
			action.props.customActions.some(action => action.label === "Approve"),
			false
		)
	}
	assert.equal(page.calls.length, 0)
})

test("legacy detail retains its recorded type, rate, amount and VAT adjustment without a blanket exemption claim", () => {
	const page = mount()
	page.actions()[0].props.onView(history[0])
	page.render()
	assert.match(page.text(), /Discount Type: National Athlete \/ Coach/)
	assert.match(page.text(), /Recorded Rate: 10%/)
	assert.match(page.text(), /Amount: PHP 224\.00/)
	assert.match(page.text(), /Recorded VAT Adjustment: PHP 26\.88/)
	assert.doesNotMatch(page.text(), /20% discount \+ VAT exemption|Senior Citizen - 20%/)
	assert.equal(history[0].discountType, "national_athlete_coach")
	assert.equal(history[0].rate, "0.1000")
	assert.equal(history[0].amount, "224.00")
	assert.equal(page.calls.length, 0)
})

test("history preserves status/search filters and only reject/reverse mutation paths", async () => {
	const page = mount()
	const actions = page.actions()
	assert.deepEqual(
		Array.from(actions[0].props.customActions, action => action.label),
		["Reverse"]
	)
	assert.deepEqual(
		Array.from(actions[1].props.customActions, action => action.label),
		["Reject"]
	)
	assert.deepEqual(
		Array.from(actions[2].props.customActions, action => action.label),
		[]
	)
	await actions[1].props.customActions[0].onClick(history[1])
	await actions[0].props.customActions[0].onClick(history[0])
	assert.deepEqual(
		page.calls.map(call => [call.kind, call.payload.id]),
		[
			["reject", 2],
			["reverse", 1],
		]
	)
	page
		.nodes()
		.find(node => node.type === "Button" && text(node) === "pending approval")
		.props.onClick()
	page.render()
	assert.equal(page.queries.at(-1).status, "pending_approval")
	page
		.nodes()
		.find(node => node.type === "Input")
		.props.onChange({ target: { value: "DISC-1" } })
	page.render()
	assert.equal(page.queries.at(-1).search, "DISC-1")
	assert.equal(page.calls.length, 2)
})
