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
const { renderToStaticMarkup } = require("react-dom/server")
function load(path, modules = {}) {
	const filename = resolve(root, path)
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "react/jsx-runtime") return require(name)
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected isolated 2551Q modal dependency: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports
}
const arithmetic = load("apps/web/features/bir-compliance/lib/tax-arithmetic.ts", {
	"./contact-number": load("apps/web/features/bir-compliance/lib/contact-number.ts"),
})
const model = load("apps/web/app/(site)/(workspace)/accounting/bir-forms/2551q-model.ts", {
	"@/features/bir-compliance/lib/tax-arithmetic": arithmetic,
})
const Container = ({ children, ...props }) => React.createElement("div", props, children)
const Button = ({ children, variant: _variant, ...props }) =>
	React.createElement("button", props, children)
const Checkbox = ({ onCheckedChange, ...props }) =>
	React.createElement("input", {
		...props,
		type: "checkbox",
		onChange: event => onCheckedChange(event.target.checked),
	})
const { Bir2551QFormModal } = load(
	"apps/web/app/(site)/(workspace)/accounting/bir-forms/2551q-form-modal.tsx",
	{
		"react": { useState: initial => [initial, () => {}] },
		"@/core/components/ui/button": { Button },
		"@/core/components/ui/card": Object.fromEntries(
			["Card", "CardContent", "CardDescription", "CardHeader", "CardTitle"].map(name => [
				name,
				Container,
			])
		),
		"@/core/components/ui/checkbox": { Checkbox },
		"@/core/components/ui/dialog": {
			Dialog: ({ children, open }) =>
				open ? React.createElement("section", { role: "dialog" }, children) : null,
			...Object.fromEntries(
				["DialogContent", "DialogDescription", "DialogFooter", "DialogHeader", "DialogTitle"].map(
					name => [name, Container]
				)
			),
		},
		"@/core/components/ui/input": { Input: props => React.createElement("input", props) },
		"@/core/components/ui/label": {
			Label: ({ children, ...props }) => React.createElement("label", props, children),
		},
		"@/features/bir-compliance/components/bir-validation-summary": {
			BirValidationSummary: ({ errors }) =>
				React.createElement(
					"ul",
					null,
					...Object.values(errors).map((error, index) =>
						React.createElement("li", { key: index }, error)
					)
				),
		},
		"@/features/bir-compliance/lib/tax-arithmetic": arithmetic,
		"./2551q-model": model,
		"./2551q-pdf": { BIR_2551Q_TEMPLATE_URL: "/bir-forms/template.pdf" },
	}
)
function fixture(extra = {}) {
	const calls = []
	const props = {
		open: true,
		editing: false,
		form: model.createBlankBir2551QForm(),
		onFormChange() {},
		onOpenChange: value => calls.push(["open", value]),
		onSave: () => calls.push(["save"]),
		onDownload: () => calls.push(["download"]),
		isGenerating: false,
		previewSource: "blob:verified-template",
		blankPreviewSource: "blob:verified-template",
		previewError: null,
		onRetryPreview: () => calls.push(["retry"]),
		...extra,
	}
	const tree = Bir2551QFormModal(props)
	const buttons = []
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk)
		if (!React.isValidElement(node)) return
		if (node.type === Button) buttons.push(node)
		walk(node.props.children)
	}
	walk(tree)
	return { html: renderToStaticMarkup(tree), tree, calls, buttons }
}
const button = (view, label) => view.buttons.find(node => node.props.children === label)

test("the verified blank PDF remains visible alongside validation and source errors", () => {
	const view = fixture({ previewError: "Prepare the selected quarter before downloading." })
	assert.match(view.html, /Taxpayer name is required/)
	assert.match(view.html, /Prepare the selected quarter before downloading/)
	assert.match(
		view.html,
		/<iframe[^>]*title="BIR Form 2551Q PDF preview"[^>]*src="blob:verified-template"/
	)
	assert.match(view.html, /href="blob:verified-template" download="bir-form-2551q-blank.pdf"/)
	button(view, "Reload PDF preview").props.onClick()
	assert.deepEqual(view.calls, [["retry"]])
})

test("missing PDF bytes show an actionable reload state without an empty iframe", () => {
	const view = fixture({
		previewSource: "",
		blankPreviewSource: "",
		previewError: "The PDF template could not be loaded.",
	})
	assert.doesNotMatch(view.html, /<iframe/)
	assert.match(view.html, /Reload the template to restore the PDF preview/)
	assert.equal(button(view, "Reload PDF preview").props.disabled, undefined)
})

test("period and report loading controls stay enabled while unprepared form edits and outputs are blocked", () => {
	const controls = React.createElement(
		"section",
		{ "aria-label": "Return period and source report" },
		React.createElement("input", { id: "test-modal-quarter", value: "Q3", readOnly: true })
	)
	const view = fixture({
		preparationControls: controls,
		preparationRequired: true,
		downloadDisabled: false,
	})
	assert.match(view.html, /id="test-modal-quarter"/)
	assert.doesNotMatch(view.html, /id="percentage-quarter-first"|id="percentage-year-month"/)
	assert.ok(view.html.indexOf('id="test-modal-quarter"') < view.html.indexOf("<fieldset disabled"))
	assert.equal(button(view, "Save Draft").props.disabled, true)
	assert.equal(button(view, "Fill & Download PDF").props.disabled, true)
	assert.match(view.html, /<iframe/)
})

test("preparing a report blocks save and filled download while allowing cancellation", () => {
	const view = fixture({ isPreparing: true, preparationRequired: false })
	assert.equal(button(view, "Save Draft").props.disabled, true)
	assert.equal(button(view, "Fill & Download PDF").props.disabled, true)
	assert.equal(button(view, "Cancel").props.disabled, false)
	button(view, "Cancel").props.onClick()
	assert.deepEqual(view.calls, [["open", false]])
})

test("prepared editable forms allow save and download while a read-only saved form blocks changes", () => {
	const prepared = fixture({
		sourceGenerated: true,
		preparationRequired: false,
		downloadDisabled: false,
	})
	assert.equal(button(prepared, "Save Draft").props.disabled, false)
	assert.equal(button(prepared, "Fill & Download PDF").props.disabled, false)
	const saved = fixture({ editing: true, readOnly: true, sourceGenerated: true })
	assert.match(saved.html, /This saved return is read-only/)
	assert.equal(button(saved, "Save Draft").props.disabled, true)
	assert.match(saved.html, /<iframe/)
})
