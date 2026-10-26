import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const repoRoot = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(repoRoot, "package.json"))("typescript")
const filename = resolve(
	repoRoot,
	"apps/web/app/(site)/(workspace)/accounting/components/company-registered-taxes.tsx"
)
const jsx = (type, props) => (typeof type === "function" ? type(props) : { type, props })
const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
		jsx: ts.JsxEmit.ReactJSX,
	},
}).outputText
const module = { exports: {} }
vm.runInNewContext(
	compiled,
	{
		module,
		exports: module.exports,
		crypto: { randomUUID },
		require(name) {
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name.startsWith("@/core/components/ui/")) return new Proxy({}, { get: (_, key) => key })
			throw new Error(`Unexpected registered taxes import: ${name}`)
		},
	},
	{ filename }
)
const { CompanyRegisteredTaxesEditor, CompanyRegisteredTaxesPreview } = module.exports

function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}

function text(value) {
	if (Array.isArray(value)) return value.map(text).join(" ")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	return text(value.props?.children)
}

const fieldLabels = {
	taxType: "Tax Type",
	formType: "Form Type",
	filingStartDate: "Filing Start Date",
	filingFrequency: "Filing Frequency",
	filingDueDate: "Filing Due Date",
}
const firstEntry = {
	taxType: "Sample registered tax A",
	formType: "Sample form A",
	filingStartDate: "2020-01-15",
	filingFrequency: "Sample periodic frequency",
	filingDueDate: "Follow the filing instructions printed on this sample certificate.",
}
const secondEntry = {
	taxType: "Sample registered tax B",
	formType: "Sample form B",
	filingStartDate: "2021-06-25",
	filingFrequency: "Sample annual frequency",
	filingDueDate: "A separate sample instruction for the second registered tax.",
}

function mount(initialValue = "", disabled = false) {
	let value = initialValue
	let tree
	const changes = []
	const view = {
		changes,
		get value() {
			return value
		},
		get rows() {
			return JSON.parse(value || "[]")
		},
		get tree() {
			return tree
		},
		render() {
			tree = CompanyRegisteredTaxesEditor({
				id: "registered-taxes",
				value,
				disabled,
				onChange(next) {
					changes.push(next)
					value = next
				},
			})
		},
		addButton() {
			return nodes(tree).find(
				node => node.type === "Button" && text(node).includes("Add registered tax")
			)
		},
		add() {
			view.addButton().props.onClick()
			view.render()
		},
		field(rowIndex, label) {
			const row = nodes(tree).filter(node => node.type === "fieldset")[rowIndex]
			assert.ok(row, `Expected registered tax entry ${rowIndex + 1}`)
			const labelNode = nodes(row).find(node => node.type === "Label" && text(node) === label)
			assert.ok(labelNode, `Expected accessible label ${label}`)
			return nodes(row).find(node => node.props?.id === labelNode.props.htmlFor)
		},
		edit(rowIndex, field, nextValue) {
			view.field(rowIndex, fieldLabels[field]).props.onChange({ target: { value: nextValue } })
			view.render()
		},
		remove(rowIndex) {
			const row = nodes(tree).filter(node => node.type === "fieldset")[rowIndex]
			const button = nodes(row).find(node => node.type === "Button")
			assert.match(
				button.props["aria-label"],
				new RegExp(`Remove registered tax entry ${rowIndex + 1}`)
			)
			button.props.onClick()
			view.render()
		},
	}
	view.render()
	return view
}

test("registered taxes can be added, edited, and removed without losing another entry", () => {
	const view = mount()
	assert.match(text(view.tree), /No registered tax entries added/)
	view.add()
	for (const [field, value] of Object.entries(firstEntry)) view.edit(0, field, value)
	const firstId = view.rows[0].id
	view.add()
	for (const [field, value] of Object.entries(secondEntry)) view.edit(1, field, value)
	const [first, second] = view.rows
	assert.ok(first.id)
	assert.ok(second.id)
	assert.notEqual(first.id, second.id)
	assert.equal(first.id, firstId)
	assert.deepEqual(first, { id: firstId, ...firstEntry })
	assert.deepEqual(second, { id: second.id, ...secondEntry })

	view.edit(0, "filingFrequency", "Revised sample frequency")
	assert.deepEqual(view.rows[0], { ...first, filingFrequency: "Revised sample frequency" })
	assert.deepEqual(view.rows[1], second)
	view.remove(0)
	assert.deepEqual(view.rows, [second])
	for (const [field, value] of Object.entries(secondEntry))
		assert.equal(view.field(0, fieldLabels[field]).props.value, value)
})

test("disabled registered taxes reject add, edit, and remove handler calls", () => {
	const saved = JSON.stringify([{ id: "entry-a", ...firstEntry }])
	const view = mount(saved, true)
	assert.equal(view.addButton().props.disabled, true)
	view.add()
	for (const field of Object.keys(fieldLabels)) {
		assert.equal(view.field(0, fieldLabels[field]).props.disabled, true)
		view.edit(0, field, "Attempted change")
	}
	view.remove(0)
	assert.deepEqual(view.changes, [])
	assert.equal(view.value, saved)
})

test("malformed saved entries show an alert and remain unchanged", () => {
	for (const saved of [
		'{"taxType":',
		JSON.stringify({ taxType: "Unexpected object" }),
		JSON.stringify([{ id: "incomplete", taxType: "An entry missing saved columns" }]),
		JSON.stringify([
			{ id: "duplicate", ...firstEntry },
			{ id: "duplicate", ...secondEntry },
		]),
	]) {
		const view = mount(saved)
		const alert = nodes(view.tree).find(node => node.props?.role === "alert")
		assert.ok(alert)
		assert.match(text(alert), /saved data has not changed/)
		assert.equal(view.addButton().props.disabled, true)
		view.add()
		assert.deepEqual(view.changes, [])
		assert.equal(view.value, saved)
		assert.ok(
			nodes(CompanyRegisteredTaxesPreview({ value: saved })).some(
				node => node.props?.role === "alert"
			)
		)
	}
})

test("registered tax preview presents certificate labels and values instead of raw JSON", () => {
	const saved = JSON.stringify([
		{ id: "entry-a", ...firstEntry },
		{ id: "entry-b", ...secondEntry },
	])
	const tree = CompanyRegisteredTaxesPreview({ value: saved })
	const rendered = text(tree)
	for (const label of Object.values(fieldLabels)) assert.ok(rendered.includes(label))
	for (const entry of [firstEntry, secondEntry])
		for (const value of Object.values(entry)) assert.ok(rendered.includes(value))
	assert.ok(!rendered.includes(saved))
	assert.doesNotMatch(rendered, /"(?:taxType|filingDueDate)":/)
	assert.ok(!rendered.includes("entry-a"))
	assert.equal(nodes(tree).filter(node => node.type === "section").length, 2)
})

test("registered tax editor stops adding entries at its supported capacity", () => {
	const rows = Array.from({ length: 50 }, (_, index) => ({
		id: `entry-${index}`,
		...firstEntry,
	}))
	const saved = JSON.stringify(rows)
	const view = mount(saved)
	assert.equal(view.addButton().props.disabled, true)
	view.add()
	assert.deepEqual(view.changes, [])
	assert.equal(view.value, saved)
	assert.match(text(view.tree), /Maximum of 50/)
})
