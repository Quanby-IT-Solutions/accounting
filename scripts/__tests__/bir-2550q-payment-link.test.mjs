import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = ts.transpileModule(
	readFileSync(
		resolve(root, "apps/web/app/(site)/(workspace)/accounting/bir-forms/2550q-workspace.tsx"),
		"utf8"
	),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
			esModuleInterop: true,
		},
	}
).outputText
const nodes = value =>
	Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...Object.values(value.props ?? {}).flatMap(nodes)]
			: []

test("2550Q offers linked payment navigation only for finalized consolidated forms without creating or marking payments", () => {
	let writes = 0
	const records = ["finalized", "submitted", "generated", "draft", "reviewed", "voided"].map(
		(status, index) => ({
			id: index + 1,
			formNumber: `FORM-${index + 1}`,
			branchId: null,
			reportRunId: 1001 + index,
			status,
			formData: {},
		})
	)
	records.push(
		{
			id: 7,
			formNumber: "LEGACY",
			branchId: null,
			reportRunId: null,
			status: "finalized",
			formData: {},
		},
		{
			id: 8,
			formNumber: "BRANCH",
			branchId: 9,
			reportRunId: 1008,
			status: "finalized",
			formData: {},
		},
		{
			id: 9,
			formNumber: "INVALID",
			branchId: null,
			reportRunId: 0,
			status: "finalized",
			formData: {},
		}
	)
	const component = new Proxy({}, { get: (_, name) => String(name) })
	const module = { exports: {} }
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "react/jsx-runtime")
				return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
			if (name === "react")
				return {
					useState: initial => [typeof initial === "function" ? initial() : initial, () => {}],
					useRef: value => ({ current: value }),
					useEffect() {},
				}
			if (name === "next/link") return { __esModule: true, default: "Link" }
			if (name === "sonner") return { toast: {} }
			if (name === "@repo/contracts/bir-2550q")
				return {
					normalizeVatReturn: value => value,
					vatReturnIssues: () => ({}),
					mergeVatPurchaseReviews: rows => rows,
				}
			if (name.endsWith("/bir-form-catalog"))
				return {
					getBirFormCatalogEntry: () => ({ title: "Quarterly VAT Return", formNo: "2550Q" }),
				}
			if (name.endsWith("/use-bir-compliance"))
				return { use2550QPreviewQuery: () => ({ isFetching: false, isError: false }) }
			if (name.endsWith("/use-bir-form-workspace"))
				return {
					useBirFormWorkspace: () => ({
						persistedRecords: records,
						recordsQuery: { isLoading: false },
						prefillMutation: {
							mutateAsync: () => {
								writes++
							},
						},
						persistDraft: () => {
							writes++
						},
					}),
				}
			if (name.endsWith("/use-validated-bir-source"))
				return { useValidatedBirSource: () => ({ ready: false, reason: null }) }
			if (name.endsWith("/form-draft")) return { hasInvalidDraftFields: () => false }
			if (name === "./2550q-model")
				return {
					createSystemGeneratedBir2550QForm: () => ({
						individualSignatory: {},
						nonIndividualSignatory: {},
					}),
					calculateBir2550Q: () => ({ netVatPayable: 0, totalAmountPayable: 0 }),
					formatMoney: value => String(value ?? 0),
					quarterLabel: () => "Q1",
				}
			if (name === "./2550q-pdf") return { BIR_2550Q_TEMPLATE_URL: "/template.pdf" }
			if (
				name.startsWith("@/core/components/") ||
				name === "../components/table-skeleton-rows" ||
				name === "./2550q-form-modal"
			)
				return component
			throw new Error(`Unexpected 2550Q workspace import: ${name}`)
		},
	})
	const tree = module.exports.Bir2550QWorkspace()
	const links = nodes(tree).filter(node => node.type === "Link")
	assert.deepEqual(
		links.map(node => node.props.href),
		["/accounting/bir-forms/0605?reportRunId=1001", "/accounting/bir-forms/0605?reportRunId=1002"]
	)
	assert.equal(nodes(tree).filter(node => node.props?.children === "Create payment form").length, 2)
	assert.equal(
		nodes(tree).filter(node => node.props?.children === "Open").length,
		9,
		"existing record opening remains available"
	)
	assert.equal(
		writes,
		0,
		"payment links must only navigate, without generating or changing records"
	)
})
