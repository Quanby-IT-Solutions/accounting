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
				throw new Error(`Unexpected isolated 1701Q modal dependency: ${name}`)
			},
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
const Container = ({ children, showCloseButton: _showCloseButton, ...props }) =>
	React.createElement("div", props, children)
const Button = ({ children, variant: _variant, ...props }) =>
	React.createElement("button", props, children)
const Checkbox = ({ onCheckedChange, ...props }) =>
	React.createElement("input", {
		...props,
		type: "checkbox",
		onChange: event => onCheckedChange(event.target.checked),
	})
let fullscreenState = false
const { Bir1701QFormModal } = load(
	"apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-form-modal.tsx",
	{
		"react": {
			useState: initial => [fullscreenState || initial, () => {}],
			useEffect() {},
			useRef: initial => ({ current: initial }),
			useCallback: callback => callback,
		},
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
		"./1701q-model": model,
		"./1701q-pdf": { BIR_1701Q_TEMPLATE_URL: "/bir-forms/template.pdf" },
	}
)
function fixture(extra = {}) {
	const calls = []
	const props = {
		open: true,
		editing: false,
		form: model.createBlankBir1701QForm(),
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
	const tree = Bir1701QFormModal(props)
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

test("closing 1701Q removes a fullscreen PDF even before its state-reset effect runs", () => {
	fullscreenState = true
	try {
		const view = fixture({ open: false })
		assert.doesNotMatch(view.html, /<iframe|role="dialog"/)
	} finally {
		fullscreenState = false
	}
})

test("1701Q keeps the validated PDF visible alongside form errors and provides retry", () => {
	const view = fixture({ previewError: "Correct the highlighted fields." })
	assert.match(view.html, /Taxpayer name is required/)
	assert.match(view.html, /Correct the highlighted fields/)
	assert.match(
		view.html,
		/<iframe[^>]*title="BIR Form 1701Q PDF preview"[^>]*src="blob:verified-template"/
	)
	assert.match(view.html, /href="blob:verified-template" download="bir-form-1701q-blank.pdf"/)
	button(view, "Reload PDF preview").props.onClick()
	assert.deepEqual(view.calls, [["retry"]])
})
test("1701Q never uses an empty or direct PDF iframe when template loading fails", () => {
	const view = fixture({
		previewSource: "",
		blankPreviewSource: "",
		previewError: "Template unavailable.",
	})
	assert.doesNotMatch(view.html, /<iframe/)
	assert.match(view.html, /Reload the template to restore the PDF preview/)
	assert.equal(button(view, "Download Blank PDF").props.disabled, true)
})
test("1701Q exposes one managed return period and blocks outputs during identity loading", () => {
	const view = fixture({
		returnPeriodContent: React.createElement(
			"section",
			{ "aria-label": "Managed return period" },
			"2026 Q3 filing deadline"
		),
		isPreparing: true,
	})
	assert.match(view.html, /Managed return period/)
	assert.match(view.html, /2026 Q3 filing deadline/)
	assert.doesNotMatch(view.html, /id="1701q-year"|id="1701q-quarter-first"/)
	assert.equal(button(view, "Save Draft").props.disabled, true)
	assert.equal(button(view, "Fill & Download PDF").props.disabled, true)
})
