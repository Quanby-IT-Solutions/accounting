import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const accounting = "apps/web/app/(site)/(workspace)/accounting"
const jsx = (type, props) => ({ type, props })
const clone = value => JSON.parse(JSON.stringify(value))
function load(
	path,
	modules = {},
	fetch = () => {
		throw new Error("Unexpected request")
	}
) {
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
			fetch,
			Error,
			console,
			require(name) {
				if (name === "@repo/contracts/product-identity")
					return load("packages/contracts/src/product-identity.ts")
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (Object.hasOwn(modules, name)) return modules[name]
				if (name.endsWith(".module.css"))
					return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name.startsWith("next/")
				)
					return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return module.exports
}
const progress = load("apps/web/core/lib/setup-progress.ts")
const apiError = load("apps/web/core/lib/api-error.ts")
const receiptTemplate = load("packages/contracts/src/receipt-template.ts")
const appRoutes = loadContractModule("app-routes.ts")
const platformDirectoryRoutes = [
	"/accounting/client-workspaces",
	appRoutes.RELEASE_LOG_ROUTE,
	appRoutes.INCIDENT_REPORTS_ROUTE,
	appRoutes.OPERATIONS_REPORT_ROUTE,
]
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	return text(value.props?.children)
}
function hooks() {
	const states = [],
		deps = []
	let index = 0,
		effectIndex = 0,
		effects = []
	return {
		api: {
			useState(initial) {
				const key = index++
				if (!(key in states)) states[key] = typeof initial === "function" ? initial() : initial
				return [
					states[key],
					value => {
						states[key] = typeof value === "function" ? value(states[key]) : value
					},
				]
			},
			useMemo: callback => callback(),
			useCallback: callback => callback,
			useEffect(callback, dependencies) {
				const key = effectIndex++
				if (!deps[key] || dependencies?.some((value, i) => value !== deps[key][i])) {
					deps[key] = dependencies
					effects.push(callback)
				}
			},
			createContext: () => ({ Provider: "Provider" }),
		},
		render(component, props) {
			index = effectIndex = 0
			const tree = component(props)
			for (const callback of effects.splice(0)) callback()
			return tree
		},
	}
}
async function settle() {
	for (let i = 0; i < 30; i++) await Promise.resolve()
}

function navigationFixture({
	pathname = "/accounting/company-profile",
	state = clone(progress.EMPTY_SETUP_PROGRESS),
	failure = false,
} = {}) {
	const runtime = hooks(),
		calls = []
	const modules = load(`${accounting}/components/setup-step-navigation.tsx`, {
		"react": runtime.api,
		"next/navigation": {
			usePathname: () => pathname,
			useRouter: () => ({
				push: href => calls.push(["push", href]),
				refresh: () => calls.push(["refresh"]),
			}),
		},
		"@/core/lib/setup-progress": progress,
		"./setup-onboarding-context": {
			useSetupProgress: () => ({
				state,
				skipStep: async step => {
					calls.push(["skip", step])
					if (failure) throw new Error("Your setup could not be saved.")
					return state
				},
				finishOnboarding: async () => calls.push(["finish"]),
			}),
		},
	})
	return { ...runtime, ...modules, calls }
}

test("invoice onboarding retains legacy progress without requiring financial setup", () => {
	const state = progress.normalizeSetupProgress({
		companyId: "my-company",
		isComplete: false,
		onboardingFinished: true,
		skippedSteps: ["company", "tax", "opening"],
		setupSteps: { accounts: true },
	})
	assert.equal(state.onboardingFinished, true)
	assert.equal(state.isComplete, false)
	assert.equal(progress.setupStepStatus(state, "accounts"), "Saved")
	assert.equal(progress.setupStepStatus(state, "company"), "Skipped — needs setup")
	assert.equal(progress.setupStepStatus(state, "template"), "Needs setup")
	assert.deepEqual(clone(progress.pendingSetupRoutes(state)), [
		"/accounting/company-profile",
		"/accounting/tax-configuration",
		"/accounting/receipt-template",
	])
	state.setupSteps.tax = true
	assert.equal(progress.setupStepStatus(state, "tax"), "Saved")
	assert.ok(!progress.pendingSetupRoutes(state).includes("/accounting/tax-configuration"))
})

test("later wizard steps stay accessible without saving company, with truthful progress", async () => {
	const fixture = navigationFixture()
	let tree = fixture.render(fixture.SetupStepNavigation, {})
	assert.ok(
		!nodes(tree).some(node => node.type === "HugeiconsIcon"),
		"visiting later routes must not imply saved steps"
	)
	const target = nodes(tree).find(node => node.props?.href === "/accounting/receipt-template")
	assert.ok(target, "the template must be navigable immediately")
	target.props.onClick({ preventDefault() {} })
	await settle()
	assert.deepEqual(fixture.calls, [
		["skip", "company"],
		["push", "/accounting/receipt-template"],
		["refresh"],
	])
	tree = fixture.render(fixture.SetupStepNavigation, {})
	assert.ok(text(tree).includes("Needs setup"))
})

test("failed skip keeps the current page and exposes the server error", async () => {
	const fixture = navigationFixture({ failure: true })
	const target = nodes(fixture.render(fixture.SetupStepNavigation, {})).find(
		node => node.props?.href === "/accounting/tax-configuration"
	)
	target.props.onClick({ preventDefault() {} })
	await settle()
	assert.deepEqual(fixture.calls, [["skip", "company"]])
	assert.match(
		text(fixture.render(fixture.SetupStepNavigation, {})),
		/Your setup could not be saved/
	)
})

test("saved wizard steps navigate without being marked skipped", async () => {
	const state = clone(progress.EMPTY_SETUP_PROGRESS)
	state.setupSteps.company = true
	const fixture = navigationFixture({ state })
	nodes(fixture.render(fixture.SetupStepNavigation, {}))
		.find(node => node.props?.href === "/accounting/receipt-template")
		.props.onClick({ preventDefault() {} })
	await settle()
	assert.deepEqual(fixture.calls, [["push", "/accounting/receipt-template"], ["refresh"]])
})

for (const [index, step] of progress.SETUP_FLOW_STEPS.entries())
	test(`the ${step.key} step can be skipped independently`, async () => {
		const fixture = navigationFixture({ pathname: step.href })
		const tree = fixture.render(fixture.SkipSetupStepButton, { step: step.key })
		await nodes(tree)
			.find(node => node.type === "Button")
			.props.onClick()
		assert.deepEqual(fixture.calls, [
			["skip", step.key],
			...(step.key === "template" ? [["finish"]] : []),
			["push", progress.SETUP_FLOW_STEPS[index + 1]?.href ?? "/dashboard"],
			["refresh"],
		])
	})

test("progress provider uses company-scoped explicit skip and finish mutations and read-only refresh", async () => {
	const runtime = hooks(),
		requests = []
	const state = {
		...clone(progress.EMPTY_SETUP_PROGRESS),
		companyId: "company-17",
		skippedSteps: ["company"],
		onboardingFinished: true,
	}
	const { SetupOnboardingProvider } = load(
		`${accounting}/components/setup-onboarding-context.tsx`,
		{
			"react": runtime.api,
			"@/core/lib/setup-progress": progress,
			"@/core/lib/api-error": apiError,
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
		},
		async (url, options = {}) => {
			requests.push([url, options.method ?? "GET", options.body ? JSON.parse(options.body) : null])
			return { ok: true, json: async () => state }
		}
	)
	const context = runtime.render(SetupOnboardingProvider, { active: true }).props.value
	assert.deepEqual(requests, [], "rendering the provider cannot provision or seed records")
	const skipped = await context.skipStep("company")
	assert.equal(skipped.companyId, "company-17")
	assert.equal(skipped.isComplete, false)
	await context.finishOnboarding()
	assert.deepEqual(requests, [
		["/api/v1/setup/skip-step", "POST", { step: "company" }],
		["/api/v1/setup/state", "GET", null],
		["/api/v1/setup/finish-onboarding", "POST", null],
		["/api/v1/setup/state", "GET", null],
	])
})

async function templateFixture(
	companyDraft,
	storedTemplate,
	{
		savedVatRegistrationType,
		uploadLogo = async () => "/upload/file?key=new-template-logo",
		role = "company_admin",
		pathname = "/accounting/receipt-template",
		onboarding = true,
		readOnlyWorkspace = false,
		companyId: scopedCompanyId,
		templateResponsesByType = {},
		typed,
	} = {}
) {
	const runtime = hooks(),
		requests = [],
		requestedTemplateTypes = [],
		logoUploads = [],
		mutations = [],
		skipped = [],
		routed = [],
		refreshes = []
	const defaults = {
		...receiptTemplate.DEFAULT_RECEIPT_TEMPLATE,
		templateType: "vat_invoice",
		brandName: "",
		brandSubtitle: "",
		logoUrl: "",
		logoAlt: "",
		sellerRegisteredName: "",
		sellerTin: "",
		sellerAddress: "",
		documentTitle: "Sales Invoice",
		accentColor: "#204888",
		footerHtml: "Sample footer",
		showVatBreakdown: true,
		showDraftBadge: true,
	}
	const query = {
		isSuccess: Boolean(storedTemplate),
		isFetching: false,
		isError: false,
		data: storedTemplate
			? { ...defaults, id: 7, companyId: "company-a", ...storedTemplate }
			: undefined,
		refetch: async () => undefined,
	}
	const access = { data: { canWrite: false }, isError: false, isFetching: false }
	const companyScope = scopedCompanyId ?? (storedTemplate ? query.data.companyId : null)
	const typedQueries = Object.fromEntries(
		Object.entries(templateResponsesByType).map(([type, value]) => [
			type,
			{
				...query,
				...value,
				data: Object.hasOwn(value, "data")
					? value.data === undefined
						? undefined
						: { ...defaults, id: 7, companyId: companyScope, templateType: type, ...value.data }
					: query.data,
			},
		])
	)
	const { ReceiptTemplateEditor } = load(
		"apps/web/features/sales-invoice-official-receipt/components/receipt-template-editor.tsx",
		{
			"@/core/lib/utils": { cn: (...values) => values.join(" ") },
			"./receipt-document": { ReceiptDocument: "ReceiptDocument" },
			"../lib/receipt-template": receiptTemplate,
		}
	)
	function renderUi(value) {
		if (Array.isArray(value)) return value.map(renderUi)
		if (!value || typeof value !== "object") return value
		if (typeof value.type === "function") return renderUi(value.type(value.props))
		return { ...value, props: { ...value.props, children: renderUi(value.props?.children) } }
	}
	const { default: Page } = load(
		`${accounting}/receipt-template/page.tsx`,
		{
			"react": runtime.api,
			"next/navigation": {
				usePathname: () => pathname,
				useRouter: () => ({
					push: href => routed.push(href),
					refresh: () => refreshes.push("refresh"),
				}),
			},
			"@/core/lib/app-access": {
				canAccessAnyCapability: () => true,
				extractAppRoleOrDefault: () => role,
			},
			"@/core/lib/bir-document-labels": {
				birDocumentTitleForScope: () => "Sales Invoice",
				birTemplateTitleForScope: title => `${title} Template`,
				DEFAULT_ISSUING_SCOPE: "goods_and_services",
				normalizeIssuingScope: value => value ?? "goods_and_services",
			},
			"@/core/lib/setup-progress": progress,
			"@/core/lib/utils": { cn: (...values) => values.join(" "), getApiUrl: () => "/api/v1" },
			"@/features/company-profile/api/upload-company-logo": {
				uploadCompanyLogo: async (file, options) => {
					logoUploads.push({ file, options })
					return uploadLogo(file, options)
				},
			},
			"@/services/better-auth/auth-client": {
				authClient: {
					useSession: () => ({
						data: { user: { id: "current-user", isReadOnlyWorkspace: readOnlyWorkspace } },
						isPending: false,
					}),
				},
			},
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
			"@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt": {
				useReceiptTemplateQuery: (_companyId, _enabled, requestedType = "vat_invoice") => {
					requestedTemplateTypes.push(requestedType)
					return typedQueries[requestedType] ?? query
				},
				useUpdateReceiptTemplateMutation: () => ({
					isPending: false,
					mutateAsync: async input => {
						mutations.push(input)
						const savedQuery = typedQueries[input.templateType] ?? query
						savedQuery.isSuccess = true
						savedQuery.data = {
							...input,
							id: 1,
							...(savedVatRegistrationType !== undefined
								? { sellerVatRegistrationType: savedVatRegistrationType }
								: {}),
						}
						return savedQuery.data
					},
				}),
			},
			"@/features/sales-invoice-official-receipt/components/invoice-series-setup": {
				InvoiceFooterSettings: "InvoiceFooterSettings",
			},
			"@/features/sales-invoice-official-receipt/components/receipt-template-editor": {
				ReceiptTemplateEditor,
			},
			"@/features/branch-workspaces/components/branch-workspaces-provider": {
				useOptionalBranchWorkspaces: () => ({ identity: { companyId: companyScope } }),
			},
			"@tanstack/react-query": { useQuery: () => access },
			"@/services/orpc/client": {
				orpc: { einvoiceFunctional: { branchDirectory: { queryOptions: () => ({}) } } },
			},
			"@/features/sales-invoice-official-receipt/lib/receipt-template": {
				...receiptTemplate,
				DEFAULT_RECEIPT_TEMPLATE: defaults,
				RECEIPT_TEMPLATE_ACCENT_COLOR: "#000000",
			},
			"../components/setup-loading-skeleton": { SetupLoadingSkeleton: "SetupLoadingSkeleton" },
			"../components/setup-module-page": { SetupOnboardingShell: "SetupOnboardingShell" },
			"../components/setup-step-navigation": { SkipSetupStepButton: "SkipSetupStepButton" },
			"../components/setup-onboarding-context": {
				useSetupOnboardingMode: () => onboarding,
				useSetupProgress: () => ({
					state: clone(progress.EMPTY_SETUP_PROGRESS),
					drafts: companyDraft ? { company: companyDraft } : {},
					typed,
					keepTyped() {},
					skipStep: async step => {
						skipped.push(step)
						return { companyId: "new-company" }
					},
					refresh: async () => null,
					finishOnboarding: async () => undefined,
				}),
			},
		},
		async (url, options = {}) => {
			requests.push([url, options.method ?? "GET"])
			return {
				ok: true,
				json: async () => ({
					companyId: companyScope,
					companyName: "",
					issuingScope: "goods_and_services",
				}),
			}
		}
	)
	let tree
	for (let index = 0; index < 6; index++) {
		tree = renderUi(runtime.render(Page))
		await settle()
	}
	return {
		requests,
		requestedTemplateTypes,
		logoUploads,
		mutations,
		skipped,
		routed,
		refreshes,
		editor: () => nodes(runtime.render(Page)).find(node => node.type === ReceiptTemplateEditor),
		access,
		async reloadType(type, patch) {
			Object.assign(typedQueries[type], patch)
			if (patch.data)
				typedQueries[type].data = {
					...defaults,
					id: 7,
					companyId: companyScope,
					templateType: type,
					...patch.data,
				}
			for (let index = 0; index < 5; index++) {
				tree = renderUi(runtime.render(Page))
				await settle()
			}
			return tree
		},
		beginLogoUpload(file) {
			const editor = nodes(runtime.render(Page)).find(node => node.type === ReceiptTemplateEditor)
			assert.ok(editor)
			const pending = editor.props.onLogoUpload(file)
			tree = renderUi(runtime.render(Page))
			return pending
		},
		render() {
			tree = renderUi(runtime.render(Page))
			return tree
		},
		async reloadTemplate(patch) {
			query.data = { ...query.data, ...patch }
			for (let index = 0; index < 3; index++) {
				tree = renderUi(runtime.render(Page))
				await settle()
			}
			return tree
		},
		tree,
		field: id => nodes(tree).find(node => node.props?.id === id),
		button: label => nodes(tree).find(node => node.type === "Button" && text(node) === label),
	}
}

test("the registration label follows the saved company profile and keeps unsaved design edits", async () => {
	const fixture = await templateFixture(undefined, {
		brandName: "Saved brand",
		sellerVatRegistrationType: "vat",
	})
	assert.match(text(fixture.render()), /Your company is VAT registered/)
	fixture.editor().props.onTemplateChange({ brandName: "Edited brand" })
	const tree = await fixture.reloadTemplate({ sellerVatRegistrationType: "non_vat" })
	assert.match(text(tree), /Your company is Non-VAT/)
	assert.doesNotMatch(text(tree), /Your company is VAT registered/)
	assert.equal(fixture.editor().props.template.brandName, "Edited brand")
	assert.equal(fixture.editor().props.hasUnsavedChanges, true)
	fixture.editor().props.onReset()
	fixture.render()
	assert.equal(fixture.editor().props.template.sellerVatRegistrationType, "non_vat")
	assert.equal(fixture.editor().props.hasUnsavedChanges, false)
})

test("a registration chosen but not saved in Company Profile is explained, not contradicted", async () => {
	const stored = { brandName: "Saved brand", sellerVatRegistrationType: "vat" }
	const label = async typed => text((await templateFixture(undefined, stored, { typed })).render())
	const unsaved = await label({ company: { businessTaxRegime: "Non-VAT" } })
	assert.match(unsaved, /You chose Non-VAT in Company Profile, but it is not saved yet/)
	assert.doesNotMatch(unsaved, /Your company is VAT registered/)
	const same = await label({ company: { businessTaxRegime: "VAT registered" } })
	assert.match(same, /Your company is VAT registered/)
})

test("Invoice Setup starts read-only and reuses the existing editor without company-wide footer controls", async () => {
	const fixture = await templateFixture(
		undefined,
		{
			brandName: "Verified business",
			sellerVatRegistrationType: "vat",
		},
		{ pathname: "/accounting/invoice-setup", onboarding: false }
	)
	const tree = fixture.render()
	assert.equal(
		nodes(tree).find(node => node.type === "PsmsModulePage").props.title,
		"Invoice Setup"
	)
	assert.doesNotMatch(text(tree), /Current workspace|Set up your invoices/i)
	assert.equal(
		nodes(tree).some(node => node.type === "InvoiceFooterSettings"),
		false
	)
	const editor = fixture.editor().props
	assert.equal(editor.readOnly, true)
	assert.equal(editor.canSaveTemplate, false)
	assert.equal(editor.receipt.vatableSales, 1428.57)
	assert.equal(editor.receipt.outputVat, 171.43)
	assert.equal(editor.receipt.branchName, "")
	editor.onTemplateChange({ brandName: "Blocked brand" })
	editor.onDocumentTitleChange("Service Invoice")
	editor.onReset()
	await editor.onLogoUpload(new File(["sample"], "sample.png"))
	await editor.onSave()
	assert.equal(fixture.editor().props.template.brandName, "Verified business")
	assert.equal(fixture.editor().props.documentTitle, "Sales Invoice")
	assert.deepEqual(fixture.mutations, [])
	assert.deepEqual(fixture.logoUploads, [])
})

test("verified Invoice Setup write access uses the existing save path and can be revoked", async () => {
	const fixture = await templateFixture(
		undefined,
		{
			brandName: "Verified business",
			sellerVatRegistrationType: "vat",
			invoiceNumberDigits: 8,
		},
		{ pathname: "/accounting/invoice-setup", onboarding: false }
	)
	fixture.access.data.canWrite = true
	fixture.render()
	assert.equal(fixture.editor().props.readOnly, false)
	fixture.editor().props.onTemplateChange({ brandName: "Edited business" })
	fixture.render()
	await fixture.editor().props.onSave()
	assert.equal(fixture.mutations.length, 1)
	assert.equal(fixture.mutations[0].companyId, "company-a")
	assert.equal(fixture.mutations[0].brandName, "Edited business")
	fixture.access.data.canWrite = false
	fixture.render()
	assert.equal(fixture.editor().props.readOnly, true)
	fixture.editor().props.onTemplateChange({ brandName: "Blocked later" })
	await fixture.editor().props.onSave()
	assert.equal(fixture.mutations.length, 1)
	assert.equal(fixture.editor().props.template.brandName, "Edited business")
	assert.deepEqual(fixture.skipped, [])
	fixture.access.data.canWrite = true
	fixture.access.isFetching = true
	assert.equal(fixture.editor().props.readOnly, true)
	fixture.access.isFetching = false
	fixture.access.isError = true
	assert.equal(fixture.editor().props.readOnly, true)
})

for (const readOnlyWorkspace of [false, true]) {
	test(`Invoice Setup ${readOnlyWorkspace ? "read-only session overrides verified writes" : "non-admin stays read-only without verified writes"}`, async () => {
		const fixture = await templateFixture(
			undefined,
			{
				brandName: "Verified business",
				sellerVatRegistrationType: "vat",
			},
			{
				pathname: "/accounting/invoice-setup",
				onboarding: false,
				readOnlyWorkspace,
				role: "accountant",
			}
		)
		fixture.access.data.canWrite = readOnlyWorkspace
		fixture.render()
		assert.equal(fixture.editor().props.readOnly, true)
		await fixture.editor().props.onSave()
		assert.deepEqual(fixture.mutations, [])
	})
}

test("Invoice Setup resolves the company's Non-VAT format before showing any legacy VAT branding", async () => {
	const correct = {
		id: null,
		brandName: "Keystar",
		sellerRegisteredName: "Kishine Padios",
		sellerVatRegistrationType: "non_vat",
	}
	const fixture = await templateFixture(
		{
			tradeName: "Retained other client",
			legalName: "Other client legal",
			businessTaxRegime: "VAT registered",
		},
		{
			brandName: "4M-JAR",
			sellerRegisteredName: "4M-JAR",
			sellerVatRegistrationType: "non_vat",
		},
		{
			pathname: "/accounting/invoice-setup",
			onboarding: false,
			templateResponsesByType: {
				non_vat_invoice: { data: correct },
				non_vat_mixed_invoice: { data: correct },
			},
		}
	)
	let preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.templateType, "non_vat_invoice")
	assert.equal(preview.props.template.brandName, "Keystar")
	assert.equal(preview.props.receipt.outputVat, 0)
	assert.equal(preview.props.receipt.nonVatSales, 1600)
	assert.equal(preview.props.receipt.exemptSales, 0)
	assert.equal(preview.props.receipt.branchName, "")
	assert.equal(preview.props.receipt.sellerBranchCode, "")
	fixture.access.data.canWrite = true
	fixture.render()
	fixture.editor().props.onTemplateTypeChange("non_vat_mixed_invoice")
	await fixture.reloadType("non_vat_mixed_invoice", {})
	preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.templateType, "non_vat_mixed_invoice")
	assert.equal(preview.props.receipt.nonVatSales, 800)
	assert.equal(preview.props.receipt.exemptSales, 800)
	assert.equal(preview.props.receipt.outputVat, 0)
	assert.deepEqual(fixture.mutations, [])
})

test("Invoice Setup waits for its correct typed template rather than hydrating stale VAT branding", async () => {
	const fixture = await templateFixture(
		undefined,
		{
			brandName: "4M-JAR",
			sellerVatRegistrationType: "non_vat",
		},
		{
			pathname: "/accounting/invoice-setup",
			onboarding: false,
			templateResponsesByType: { non_vat_invoice: { isFetching: true, data: undefined } },
		}
	)
	assert.equal(fixture.editor(), undefined)
	await fixture.reloadType("non_vat_invoice", {
		isFetching: false,
		data: { brandName: "Keystar", sellerVatRegistrationType: "non_vat" },
	})
	assert.equal(fixture.editor().props.template.brandName, "Keystar")
	assert.deepEqual(fixture.mutations, [])
})

for (const wrong of [{ companyId: "another-company" }, { templateType: "non_vat_invoice" }]) {
	test(`Invoice Setup rejects a template with mismatched ${Object.keys(wrong)[0]}`, async () => {
		const fixture = await templateFixture(
			undefined,
			{
				brandName: "Wrong template",
				sellerVatRegistrationType: "vat",
				...wrong,
			},
			{ pathname: "/accounting/invoice-setup", onboarding: false, companyId: "company-a" }
		)
		assert.equal(fixture.editor(), undefined)
		assert.ok(fixture.button("Retry"))
		assert.deepEqual(fixture.mutations, [])
	})
}

for (const existingCompany of [false, true]) {
	test(`template logo upload ${existingCompany ? "uses the existing accountant workspace" : "prepares its first company"} through the validated helper`, async () => {
		let finishUpload
		const pending = new Promise(resolve => {
			finishUpload = resolve
		})
		const fixture = await templateFixture(
			existingCompany ? undefined : { logoUrl: "/saved-old-logo.png" },
			existingCompany
				? { brandName: "Existing client", logoUrl: "/saved-old-logo.png" }
				: undefined,
			{ role: "accountant", uploadLogo: () => pending }
		)
		const file = new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], "logo.png")
		const upload = fixture.beginLogoUpload(file)
		assert.equal(
			fixture.logoUploads.length,
			1,
			"valid images with no declared MIME reach shared validation"
		)
		assert.equal(fixture.logoUploads[0].file, file)
		assert.deepEqual(clone(fixture.logoUploads[0].options), {
			folder: "receipt-template-logos",
			prepareCompany: !existingCompany,
		})
		assert.equal(fixture.field("receipt-logo-file").props.disabled, true)
		assert.equal(fixture.field("receipt-logo-file").props.accept, "image/png,image/jpeg,image/webp")
		assert.match(text(fixture.render()), /Uploading/)
		assert.equal(
			nodes(fixture.render()).find(node => node.type === "ReceiptDocument").props.template.logoUrl,
			"/saved-old-logo.png"
		)
		finishUpload("/upload/file?key=validated-template-logo")
		await upload
		const preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
		assert.equal(preview.props.template.logoUrl, "/upload/file?key=validated-template-logo")
		assert.equal(fixture.field("receipt-logo-file").props.disabled, false)
		assert.deepEqual(fixture.requests, [["/api/setup/issuing-scope", "GET"]])
		assert.deepEqual(fixture.mutations, [], "uploading a logo does not silently save the template")
	})
}

test("a failed template logo upload keeps the saved logo and permits a successful retry", async () => {
	let attempt = 0
	const fixture = await templateFixture(
		undefined,
		{
			brandName: "Existing client",
			logoUrl: "/saved-logo.png",
			logoAlt: "Registered business logo",
		},
		{
			uploadLogo: async () => {
				if (++attempt === 1) throw new Error("Logo upload failed. Please try again.")
				return "/upload/file?key=retried-template-logo"
			},
		}
	)
	const file = new File([Uint8Array.of(255, 216, 255)], "retry.jpg", { type: "image/jpeg" })
	await fixture.beginLogoUpload(file)
	let preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.logoUrl, "/saved-logo.png")
	assert.equal(preview.props.template.logoAlt, "Registered business logo")
	assert.match(text(fixture.render()), /Logo upload failed\. Please try again\./)
	assert.equal(fixture.field("receipt-logo-file").props.disabled, false)
	await fixture.beginLogoUpload(file)
	preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.logoUrl, "/upload/file?key=retried-template-logo")
	assert.equal(preview.props.template.logoAlt, "Registered business logo")
	assert.doesNotMatch(text(fixture.render()), /Logo upload failed/)
	assert.equal(fixture.logoUploads.length, 2)
	assert.deepEqual(fixture.mutations, [])
})

test("template previews render before any Company Profile save without writing records", async () => {
	const fixture = await templateFixture()
	assert.ok(
		nodes(fixture.tree).some(node => node.type === "ReceiptDocument"),
		"show the real template preview"
	)
	assert.ok(
		nodes(fixture.tree).some(
			node => node.type === "SkipSetupStepButton" && node.props.step === "template"
		)
	)
	assert.match(text(fixture.tree), /unsaved template preview/i)
	assert.deepEqual(fixture.requests, [["/api/setup/issuing-scope", "GET"]])
	assert.deepEqual(fixture.mutations, [])
	assert.deepEqual(fixture.skipped, [])
	assert.equal(
		nodes(fixture.tree).find(node => node.type === "ReceiptDocument").props.template.accentColor,
		"#000000"
	)
	assert.equal(fixture.field("receipt-accent"), undefined)
	assert.doesNotMatch(text(fixture.tree), /Accent Color|Appearance/)
})

test("invoice digit choices are limited to 6–12 and update the preview before saving", async () => {
	const fixture = await templateFixture(undefined, { brandName: "Saved company" })
	const field = fixture.field("receipt-invoice-number-digits")
	assert.equal(field.props.value, 6)
	assert.deepEqual(
		clone(
			nodes(field)
				.filter(node => node.type === "option")
				.map(node => node.props.value)
		),
		[6, 7, 8, 9, 10, 11, 12]
	)
	for (const digits of [6, 8, 12]) {
		fixture
			.field("receipt-invoice-number-digits")
			.props.onChange({ target: { value: String(digits) } })
		const preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
		assert.equal(preview.props.receipt.documentNo, "1".padStart(digits, "0"))
		assert.equal(preview.props.template.invoiceNumberDigits, digits)
	}
	assert.deepEqual(fixture.mutations, [])
})

test("changing only invoice digits saves, reloads, and can discard the selected length", async () => {
	const fixture = await templateFixture(undefined, {
		brandName: "Saved company",
		invoiceNumberDigits: 8,
	})
	assert.equal(fixture.field("receipt-invoice-number-digits").props.value, 8)
	assert.equal(fixture.button("Save Template").props.disabled, true)
	fixture.field("receipt-invoice-number-digits").props.onChange({ target: { value: "12" } })
	fixture.render()
	assert.equal(fixture.button("Save Template").props.disabled, false)
	await fixture.button("Save Template").props.onClick()
	fixture.render()
	assert.equal(fixture.mutations[0].invoiceNumberDigits, 12)
	assert.equal(fixture.button("Save Template").props.disabled, true)
	await fixture.reloadTemplate({ invoiceNumberDigits: 10 })
	assert.equal(fixture.field("receipt-invoice-number-digits").props.value, 10)
	fixture.field("receipt-invoice-number-digits").props.onChange({ target: { value: "6" } })
	fixture.render()
	await fixture.button("Discard Changes").props.onClick()
	const preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(fixture.field("receipt-invoice-number-digits").props.value, 10)
	assert.equal(preview.props.receipt.documentNo, "0000000001")
	assert.equal(fixture.mutations.length, 1)
})

test("saving a template after skipping company creates only the selected company template", async () => {
	const fixture = await templateFixture()
	fixture.field("receipt-brand").props.onChange({ target: { value: "My Company" } })
	fixture.render()
	const button = fixture.button("Save and Open Invoices")
	assert.equal(button.props.disabled, false)
	await button.props.onClick()
	assert.deepEqual(fixture.skipped, ["company"])
	assert.equal(fixture.mutations.length, 1)
	assert.equal(fixture.mutations[0].companyId, "new-company")
	assert.equal(fixture.mutations[0].brandName, "My Company")
	assert.equal(fixture.mutations[0].accentColor, "#000000")
	assert.deepEqual(fixture.routed, ["/accounting/sales-invoice"])
	assert.deepEqual(
		fixture.refreshes,
		["refresh"],
		"finishing onboarding refreshes the invoice workspace"
	)
})

test("an existing colored template loads and saves in black while retaining its company branding", async () => {
	const fixture = await templateFixture(undefined, {
		brandName: "Customer Company",
		accentColor: "#204888",
	})
	const preview = nodes(fixture.tree).find(node => node.type === "ReceiptDocument")
	assert.ok(preview)
	assert.equal(preview.props.template.accentColor, "#000000")
	assert.equal(preview.props.template.brandName, "Customer Company")
	assert.deepEqual(fixture.mutations, [])
	fixture.field("receipt-brand").props.onChange({ target: { value: "Customer Company Updated" } })
	fixture.render()
	await fixture.button("Save Template").props.onClick()
	assert.equal(fixture.mutations.length, 1)
	assert.equal(fixture.mutations[0].accentColor, "#000000")
	assert.equal(fixture.mutations[0].brandName, "Customer Company Updated")
	assert.equal(fixture.mutations[0].companyId, "company-a")
	assert.deepEqual(fixture.skipped, [])
})

test("authoritative company VAT registration wins over retained draft defaults when loading a new template", async () => {
	const fixture = await templateFixture(
		{ tradeName: "Retained draft", businessTaxRegime: "VAT registered" },
		{ id: null, brandName: "Saved company", sellerVatRegistrationType: "non_vat" }
	)
	const preview = nodes(fixture.tree).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.sellerVatRegistrationType, "non_vat")
	assert.equal(preview.props.receipt.sellerVatRegistrationType, "non_vat")
	assert.deepEqual(fixture.mutations, [], "loading registration metadata cannot update any records")
	assert.deepEqual(fixture.skipped, [])
})

test("template save and later reload retain the authoritative registration returned by the server", async () => {
	const fixture = await templateFixture(
		undefined,
		{ brandName: "Saved business", sellerVatRegistrationType: "vat" },
		{ savedVatRegistrationType: "non_vat" }
	)
	let preview = nodes(fixture.tree).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.sellerVatRegistrationType, "vat")
	assert.equal(preview.props.receipt.sellerVatRegistrationType, "vat")
	fixture.field("receipt-brand").props.onChange({ target: { value: "Updated business branding" } })
	fixture.render()
	await fixture.button("Save Template").props.onClick()
	preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.sellerVatRegistrationType, "non_vat")
	assert.equal(preview.props.receipt.sellerVatRegistrationType, "non_vat")
	const reloaded = await fixture.reloadTemplate({ sellerVatRegistrationType: "unconfigured" })
	preview = nodes(reloaded).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.sellerVatRegistrationType, "unconfigured")
	assert.equal(preview.props.receipt.sellerVatRegistrationType, "unconfigured")
	assert.equal(fixture.mutations.length, 1)
	assert.equal(fixture.mutations[0].companyId, "company-a")
	assert.deepEqual(fixture.skipped, [])
})

test("discarding template edits preserves the company registration in the immediately rendered preview", async () => {
	const fixture = await templateFixture(undefined, {
		brandName: "Saved business",
		sellerVatRegistrationType: "non_vat",
	})
	fixture.field("receipt-brand").props.onChange({ target: { value: "Discard this edit" } })
	fixture.render()
	await fixture.button("Discard Changes").props.onClick()
	const preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.brandName, "Saved business")
	assert.equal(preview.props.template.sellerVatRegistrationType, "non_vat")
	assert.equal(preview.props.receipt.sellerVatRegistrationType, "non_vat")
	assert.deepEqual(fixture.mutations, [])
})

test("invoice setup offers invoice variants without querying or editing payment receipt templates", async () => {
	const fixture = await templateFixture(undefined, {
		brandName: "Saved business",
		documentTitle: "Service Invoice",
		templateType: "vat_invoice",
	})
	assert.doesNotMatch(text(fixture.render()), /Payment Receipt Templates/)
	assert.equal(
		nodes(fixture.render()).some(node => node.type === "Tabs"),
		false
	)
	const invoiceOptions = nodes(fixture.render())
		.filter(node => node.type === "SelectItem")
		.map(node => node.props.value)
	assert.deepEqual(invoiceOptions, [
		"vat_invoice",
		"non_vat_invoice",
		"vat_exempt_invoice",
		"vat_zero_rated_invoice",
		"non_vat_mixed_invoice",
	])
	assert.equal(fixture.field("receipt-title").props.value, "Service Invoice")
	const select = nodes(fixture.render()).find(
		node => node.type === "Select" && node.props.value === "vat_invoice"
	)
	select.props.onValueChange("payment_receipt")
	const preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.templateType, "vat_invoice")
	assert.equal(preview.props.template.documentTitle, "Service Invoice")
	assert.ok(fixture.requestedTemplateTypes.every(type => type !== "payment_receipt"))
	assert.deepEqual(fixture.mutations, [])
})

test("changing an unsaved template layout cannot change the known company VAT registration", async () => {
	const fixture = await templateFixture({
		tradeName: "Draft business",
		businessTaxRegime: "Non-VAT",
	})
	for (const templateType of [
		"vat_invoice",
		"vat_exempt_invoice",
		"vat_zero_rated_invoice",
		"non_vat_invoice",
		"non_vat_mixed_invoice",
	]) {
		const tree = fixture.render()
		const select = nodes(tree).find(
			node =>
				node.type === "Select" &&
				nodes(node.props.children).some(child => child.props?.id === "receipt-template-type")
		)
		assert.ok(select)
		select.props.onValueChange(templateType)
		const preview = nodes(fixture.render()).find(node => node.type === "ReceiptDocument")
		assert.equal(preview.props.template.sellerVatRegistrationType, "non_vat")
		assert.equal(preview.props.receipt.sellerVatRegistrationType, "non_vat")
	}
	assert.deepEqual(fixture.mutations, [])
	assert.deepEqual(fixture.skipped, [])
})

test("template settings hide the brand subtitle while retaining separate brand and registered names", async () => {
	const fixture = await templateFixture(undefined, {
		brandName: "Shop Brand",
		brandSubtitle: "Hidden Legacy Subtitle",
		sellerRegisteredName: "Registered Taxpayer Name",
	})
	assert.equal(fixture.field("receipt-company").props.readOnly, true)
	assert.equal(fixture.field("receipt-brand").props.value, "Shop Brand")
	assert.equal(fixture.field("receipt-registered-name").props.value, "Registered Taxpayer Name")
	assert.equal(fixture.field("receipt-subtitle"), undefined)
	assert.match(text(fixture.tree), /Brand Name/)
	assert.match(text(fixture.tree), /Registered Name/)
	assert.doesNotMatch(text(fixture.tree), /Brand Subtitle|Hidden Legacy Subtitle/)
	fixture.field("receipt-brand").props.onChange({ target: { value: "Updated Shop Brand" } })
	fixture
		.field("receipt-registered-name")
		.props.onChange({ target: { value: "Updated Taxpayer Name" } })
	fixture.render()
	await fixture.button("Save Template").props.onClick()
	assert.equal(fixture.mutations[0].brandName, "Updated Shop Brand")
	assert.equal(fixture.mutations[0].sellerRegisteredName, "Updated Taxpayer Name")
})

test("blank template names preserve the draft and keep onboarding on Template", async () => {
	const fixture = await templateFixture()
	await fixture.button("Save and Open Invoices").props.onClick()
	assert.deepEqual(fixture.skipped, [])
	assert.deepEqual(fixture.mutations, [])
	assert.deepEqual(fixture.routed, [])
	assert.match(text(fixture.render()), /Enter the company or brand name/)
})

test("unsaved Company Profile details appear in Template without updating company records", async () => {
	const companyDraft = {
		legalName: "Unsubmitted Company Ltd",
		tradeName: "My Draft Store",
		tin: "123-456-789-000",
		businessAddress: "Draft company address",
		logoUrl: "/draft-logo.png",
		logoAlt: "Draft logo",
	}
	const fixture = await templateFixture(companyDraft)
	const preview = nodes(fixture.tree).find(node => node.type === "ReceiptDocument")
	assert.equal(preview.props.template.brandName, companyDraft.tradeName)
	assert.equal(preview.props.template.sellerRegisteredName, companyDraft.legalName)
	assert.equal(preview.props.template.sellerTin, companyDraft.tin)
	assert.equal(preview.props.template.sellerAddress, companyDraft.businessAddress)
	assert.equal(preview.props.template.logoUrl, companyDraft.logoUrl)
	assert.equal(fixture.field("receipt-company").props.value, companyDraft.legalName)
	assert.deepEqual(fixture.requests, [["/api/setup/issuing-scope", "GET"]])
	assert.deepEqual(fixture.mutations, [])
	assert.deepEqual(fixture.skipped, [])
})

test("in-memory setup drafts survive first company provisioning and stay scoped to that company", async () => {
	const runtime = hooks()
	let serverState = clone(progress.EMPTY_SETUP_PROGRESS)
	const { SetupOnboardingProvider } = load(
		`${accounting}/components/setup-onboarding-context.tsx`,
		{
			"react": runtime.api,
			"@/core/lib/setup-progress": progress,
			"@/core/lib/api-error": apiError,
			"@/services/realtime/use-realtime-refresh": { useRealtimeRefresh() {} },
		},
		async () => ({ ok: true, json: async () => serverState })
	)
	const initialState = clone(progress.EMPTY_SETUP_PROGRESS)
	const render = () =>
		runtime.render(SetupOnboardingProvider, { active: true, initialState }).props.value
	let context = render()
	const draft = { legalName: "Company A draft", tin: "123-456-789-000" }
	context.storeDraft("company", draft, null)
	context = render()
	assert.deepEqual(clone(context.drafts.company), draft)
	serverState = { ...clone(progress.EMPTY_SETUP_PROGRESS), companyId: "company-a" }
	await context.refresh()
	context = render()
	assert.deepEqual(clone(context.drafts.company), draft)
	context.storeDraft("company", draft, "company-a")
	context = render()
	serverState = { ...clone(progress.EMPTY_SETUP_PROGRESS), companyId: "company-b" }
	await context.refresh()
	context = render()
	assert.equal(
		context.drafts.company,
		undefined,
		"another company must never receive a previous company's draft"
	)
	context.storeDraft("company", draft, "company-a")
	context = render()
	assert.equal(
		context.drafts.company,
		undefined,
		"stale page callbacks cannot write a prior company draft into this company"
	)
})

class SessionVerificationError extends Error {
	constructor(retryAfterMs = 1_000) {
		super("Your session could not be verified. Please try again.")
		this.retryAfterMs = retryAfterMs
	}
}

async function workspaceFixture({
	role = "accountant",
	isAdmin = false,
	isPlatformAdmin = false,
	isFirmAdmin = false,
	companyId = "company-a",
	onboardingFinished = false,
	pathname = "/dashboard",
	search = "",
	allowedRoutes = ["/dashboard"],
	sessionError,
	sessionNull = false,
	mustChangePassword = false,
	workspaceAccessUnavailable = false,
	expectedCompanyId,
	expectedUserId,
	setupCompanyId = companyId,
} = {}) {
	const calls = []
	const accessArguments = []
	const { default: Layout } = load("apps/web/app/(site)/(workspace)/layout.tsx", {
		"react": { Fragment: "Fragment" },
		"next/headers": {
			headers: async () => ({
				get: key =>
					key === "x-pathname"
						? pathname
						: key === "x-search"
							? search
							: key === "x-workspace-company-id"
								? expectedCompanyId
								: key === "x-workspace-user-id"
									? expectedUserId
									: null,
			}),
		},
		"next/navigation": {
			redirect: href => {
				throw new Error(`REDIRECT:${href}`)
			},
		},
		"@repo/contracts": {
			...appRoutes,
			isRouteAllowedByUser: (path, grants) => grants.includes(path),
		},
		"@/core/lib/return-path": load("apps/web/core/lib/return-path.ts"),
		"@/core/lib/security-policy": { requiresPasswordChange: () => mustChangePassword },
		"@/core/lib/setup-completion": {
			getSetupCompletionState: async () => {
				calls.push("setup")
				return {
					...clone(progress.EMPTY_SETUP_PROGRESS),
					companyId: setupCompanyId,
					onboardingFinished,
				}
			},
			isSetupRoute: path => progress.SETUP_FLOW_STEPS.some(step => path === step.href),
			SETUP_START_PATH: "/accounting/company-profile",
		},
		"@/core/lib/user-route-access": {
			getUserRouteAccess: async (...args) => {
				calls.push("access")
				accessArguments.push(args)
				return { allowedRoutes, restrictedRedirectPath: "/dashboard" }
			},
		},
		"@/services/better-auth/auth-server": {
			SessionVerificationError,
			getSession: async () => {
				if (sessionError) throw sessionError
				return sessionNull
					? null
					: {
							session: { id: "session-1" },
							user: {
								id: "user-1",
								role,
								isAdmin,
								isPlatformAdmin,
								isFirmAdmin,
								companyId,
								workspaceAccessUnavailable,
							},
						}
			},
		},
		"@/services/realtime/realtime-provider": { RealtimeProvider: "RealtimeProvider" },
		"@/features/auth/components/session-activity": { SessionActivity: "SessionActivity" },
		"@/features/auth/components/session-recovery": { SessionRecovery: "SessionRecovery" },
		"@/features/bir-technical/panels": {
			AppVersionFooter: "AppVersionFooter",
			PlatformNoticeBanner: "PlatformNoticeBanner",
		},
		"@/features/offline/components/offline-provider": { OfflineProvider: "OfflineProvider" },
		"@/features/branch-workspaces/components/branch-workspaces-provider": {
			BranchWorkspacesProvider: "BranchWorkspacesProvider",
			BranchWorkspaceSwitcher: "BranchWorkspaceSwitcher",
		},
		"@/features/client-workspaces/components/client-workspaces-provider": {
			ClientWorkspacesProvider: "ClientWorkspacesProvider",
			ClientWorkspaceSwitcher: "ClientWorkspaceSwitcher",
		},
		"@/features/page-tour/components/page-tour-launcher": { PageTourLauncher: "PageTourLauncher" },
		"./accounting/components/company-assignment-required": {
			CompanyAssignmentRequired: "CompanyAssignmentRequired",
		},
		"./accounting/components/accounting-flow-rail": { AccountingFlowRail: "AccountingFlowRail" },
		"./accounting/components/setup-onboarding-context": {
			SetupOnboardingProvider: "SetupOnboardingProvider",
		},
	})
	return { render: () => Layout({ children: jsx("PageContent", {}) }), calls, accessArguments }
}

test("workspace fallback authority comes from the verified Admin flag rather than its role label", async () => {
	for (const isAdmin of [false, true, undefined, "true"]) {
		const fixture = await workspaceFixture({
			role: "super_administrator",
			isAdmin,
			onboardingFinished: true,
		})
		await fixture.render()
		assert.deepEqual(fixture.accessArguments, [["user-1", isAdmin === true, "company-a"]])
	}
})

test("mandatory password changes redirect before route access is loaded", async () => {
	const fixture = await workspaceFixture({ mustChangePassword: true })
	await assert.rejects(fixture.render(), /REDIRECT:\/force-password-change/)
	assert.deepEqual(fixture.calls, [])
	assert.deepEqual(fixture.accessArguments, [])
})

test("temporary session verification failures render only recovery before any protected workspace checks", async () => {
	const fixture = await workspaceFixture({ sessionError: new SessionVerificationError(5_000) })
	const tree = await fixture.render()
	assert.equal(tree.type, "SessionRecovery")
	assert.equal(tree.props.retryAfterMs, 5_000)
	assert.deepEqual(fixture.calls, [])
	assert.ok(
		!nodes(tree).some(node => ["PageContent", "AppSidebar", "OfflineProvider"].includes(node.type))
	)
})

test("unexpected workspace authentication errors still propagate", async () => {
	const failure = new Error("Unexpected programming error")
	const fixture = await workspaceFixture({ sessionError: failure })
	await assert.rejects(fixture.render(), error => error === failure)
	assert.deepEqual(fixture.calls, [])
})

test("confirmed missing sessions still redirect to login before protected checks", async () => {
	const fixture = await workspaceFixture({ sessionNull: true })
	await assert.rejects(fixture.render(), /REDIRECT:\/login\?redirect=%2Fdashboard/)
	assert.deepEqual(fixture.calls, [])
})

test("a signed-out invoice link keeps its query through the login redirect", async () => {
	const fixture = await workspaceFixture({
		sessionNull: true,
		pathname: "/accounting/sales-invoice",
		search: "?invoice=42",
	})
	await assert.rejects(
		fixture.render(),
		/REDIRECT:\/login\?redirect=%2Faccounting%2Fsales-invoice%3Finvoice%3D42/
	)
	assert.deepEqual(fixture.calls, [])
})

test("a signed-out invoice scan path is preserved through login", async () => {
	const fixture = await workspaceFixture({
		sessionNull: true,
		pathname: "/accounting/sales-invoice/scan/42",
	})
	await assert.rejects(
		fixture.render(),
		/REDIRECT:\/login\?redirect=%2Faccounting%2Fsales-invoice%2Fscan%2F42/
	)
})

function assertWorkspaceRecovery(tree) {
	assert.equal(tree.props.role, "alert")
	assert.equal(nodes(tree).find(node => node.type === "a").props.href, "/dashboard")
	assert.ok(!nodes(tree).some(node => node.type === "PageContent"))
}

test("an invoice scan with mismatched company setup shows only workspace recovery", async () => {
	const fixture = await workspaceFixture({
		companyId: "company-a",
		setupCompanyId: "company-b",
		pathname: "/accounting/sales-invoice/scan/42",
	})
	assertWorkspaceRecovery(await fixture.render())
})

test("assigned Accountant enters granted workspace while company setup is unfinished", async () => {
	const fixture = await workspaceFixture()
	const tree = await fixture.render()
	assert.ok(nodes(tree).some(node => node.type === "AppSidebar"))
	assert.equal(nodes(tree).filter(node => node.type === "SessionActivity").length, 1)
	assert.equal(
		nodes(tree).find(node => node.type === "SetupOnboardingProvider").props.active,
		false
	)
	assert.deepEqual(fixture.calls, ["setup", "access"])
})

test("Accountant page restrictions are enforced before any onboarding render", async () => {
	const fixture = await workspaceFixture({ pathname: "/accounting/chart-of-accounts" })
	await assert.rejects(fixture.render(), /REDIRECT:\/dashboard/)
	assert.ok(fixture.calls.includes("access"))
})

test("unassigned Accountant receives assignment guidance instead of the setup wizard", async () => {
	const fixture = await workspaceFixture({ companyId: null })
	const tree = await fixture.render()
	assert.equal(tree.type, "CompanyAssignmentRequired")
	assert.ok(!nodes(tree).some(node => node.type === "SetupOnboardingProvider"))
})

test("actual company Admin can enter setup before their first company is provisioned", async () => {
	const fixture = await workspaceFixture({
		role: "super_administrator",
		isAdmin: true,
		companyId: null,
		pathname: "/accounting/company-profile",
		allowedRoutes: ["/dashboard", "/accounting/company-profile"],
	})
	const tree = await fixture.render()
	assert.equal(nodes(tree).find(node => node.type === "SetupOnboardingProvider").props.active, true)
	assert.ok(!nodes(tree).some(node => node.type === "AppSidebar"))
	assert.equal(nodes(tree).filter(node => node.type === "SessionActivity").length, 1)
	assert.ok(
		nodes(tree).some(node => node.type === "BranchWorkspaceSwitcher"),
		"the administrator can select the issuing branch during setup"
	)
})

test("an unavailable selected client shows recovery before any tenant setup or page-grant checks", async () => {
	const fixture = await workspaceFixture({ companyId: null, workspaceAccessUnavailable: true })
	assertWorkspaceRecovery(await fixture.render())
	assert.deepEqual(fixture.calls, [])
})

test("stale client-bound page navigation shows recovery before tenant reads", async () => {
	const fixture = await workspaceFixture({
		companyId: "company-b",
		expectedCompanyId: "company-a",
		expectedUserId: "user-1",
	})
	assertWorkspaceRecovery(await fixture.render())
	assert.deepEqual(fixture.calls, [])
})

test("a concurrent company switch cannot mix verified session identity with another setup context", async () => {
	const fixture = await workspaceFixture({ companyId: "company-a", setupCompanyId: "company-b" })
	assertWorkspaceRecovery(await fixture.render())
	assert.deepEqual(fixture.accessArguments, [["user-1", false, "company-a"]])
})

test("company administration alone cannot open the platform client directory", async () => {
	for (const [companyId, redirect] of [
		["company-a", "/dashboard"],
		[null, "/accounting/company-profile"],
	]) {
		const fixture = await workspaceFixture({
			pathname: "/accounting/client-workspaces",
			companyId,
			isAdmin: true,
		})
		await assert.rejects(fixture.render(), { message: `REDIRECT:${redirect}` })
		assert.deepEqual(fixture.calls, [])
	}
})

test("the client directory keeps recovery navigation without reading an unavailable company", async () => {
	for (const context of [
		{ companyId: null },
		{ companyId: null, workspaceAccessUnavailable: true },
		{ companyId: "revoked-client", workspaceAccessUnavailable: true },
		{ companyId: "company-b", expectedCompanyId: "company-a" },
		{ companyId: "company-a", expectedUserId: "another-user" },
	]) {
		const fixture = await workspaceFixture({
			pathname: "/accounting/client-workspaces",
			isPlatformAdmin: true,
			allowedRoutes: [],
			...context,
		})
		const tree = await fixture.render()
		assert.equal(tree.type, "ClientWorkspacesProvider")
		assert.equal(tree.props.identity.companyId, context.companyId)
		assert.equal(tree.props.identity.sessionId, "session-1")
		const sidebar = nodes(tree).find(node => node.type === "AppSidebar")
		assert.ok(sidebar)
		assert.equal(sidebar.props.workspaceSwitcher.type, "ClientWorkspaceSwitcher")
		assert.ok(!nodes(tree).some(node => node.type === "BranchWorkspaceSwitcher"))
		assert.deepEqual(clone(sidebar.props.allowedRoutes), platformDirectoryRoutes)
		assert.ok(nodes(tree).some(node => node.type === "SidebarTrigger"))
		assert.ok(nodes(tree).some(node => node.type === "PageContent"))
		assert.equal(nodes(tree).filter(node => node.type === "SessionActivity").length, 1)
		assert.equal(
			nodes(tree).some(node => node.props?.role === "alert"),
			!!context.workspaceAccessUnavailable
		)
		assert.ok(
			!nodes(tree).some(node =>
				["RealtimeProvider", "OfflineProvider", "SetupOnboardingProvider"].includes(node.type)
			)
		)
		assert.deepEqual(fixture.calls, [])
	}
})

test("a selected client's restricted page grants do not hide its account-level directory", async () => {
	const fixture = await workspaceFixture({
		pathname: "/accounting/client-workspaces",
		isPlatformAdmin: true,
		companyId: "client-b",
		allowedRoutes: ["/dashboard"],
	})
	const tree = await fixture.render()
	assert.equal(tree.props.identity.companyId, "client-b")
	const sidebar = nodes(tree).find(node => node.type === "AppSidebar")
	assert.deepEqual(clone(sidebar.props.allowedRoutes), [...platformDirectoryRoutes, "/dashboard"])
	assert.equal(
		nodes(tree).find(node => node.type === "SetupOnboardingProvider").props.active,
		false
	)
	assert.deepEqual(fixture.calls, ["setup", "access"])
	assert.deepEqual(fixture.accessArguments, [["user-1", false, "client-b"]])
})

test("the directory shows company navigation without forcing an administrator into onboarding", async () => {
	const fixture = await workspaceFixture({
		pathname: "/accounting/client-workspaces",
		isPlatformAdmin: true,
		isAdmin: true,
		onboardingFinished: false,
		allowedRoutes: ["/accounting/company-profile", "/accounting/sales-invoice"],
	})
	const tree = await fixture.render()
	const sidebar = nodes(tree).find(node => node.type === "AppSidebar")
	assert.deepEqual(clone(sidebar.props.allowedRoutes), [
		...platformDirectoryRoutes,
		"/accounting/company-profile",
		"/accounting/sales-invoice",
	])
	assert.equal(
		nodes(tree).find(node => node.type === "SetupOnboardingProvider").props.active,
		false
	)
	assert.deepEqual(fixture.accessArguments, [["user-1", true, "company-a"]])
})

test("a directory setup identity mismatch retains recovery navigation without a redirect loop", async () => {
	const fixture = await workspaceFixture({
		pathname: "/accounting/client-workspaces",
		isPlatformAdmin: true,
		companyId: "company-a",
		setupCompanyId: "company-b",
		allowedRoutes: ["/dashboard"],
	})
	const tree = await fixture.render()
	assert.ok(nodes(tree).some(node => node.type === "PageContent"))
	assert.deepEqual(
		clone(nodes(tree).find(node => node.type === "AppSidebar").props.allowedRoutes),
		platformDirectoryRoutes
	)
	assert.ok(!nodes(tree).some(node => node.type === "SetupOnboardingProvider"))
})

test("a legacy administrator role label never grants company onboarding administration", async () => {
	const fixture = await workspaceFixture({
		role: "super_administrator",
		isAdmin: false,
		companyId: null,
	})
	assert.equal((await fixture.render()).type, "CompanyAssignmentRequired")
})

test("administrator setup routes also enforce their allowed page grants", async () => {
	const fixture = await workspaceFixture({
		role: "super_administrator",
		isAdmin: true,
		pathname: "/accounting/tax-configuration",
	})
	await assert.rejects(fixture.render(), /REDIRECT:\/dashboard/)
})

test("unassigned-account guidance offers the normal authenticated sign-out flow", () => {
	let signedOut = false
	const { CompanyAssignmentRequired } = load(
		`${accounting}/components/company-assignment-required.tsx`,
		{
			"@/features/auth/api/session.hooks": {
				useSignOutMutation: () => ({
					isPending: false,
					mutate: () => {
						signedOut = true
					},
				}),
			},
		}
	)
	const tree = CompanyAssignmentRequired()
	assert.match(text(tree), /Ask your company Admin/)
	const directory = nodes(tree).find(
		node => node.type === "Button" && text(node) === "Open client workspaces"
	)
	assert.equal(directory.props.render.props.href, "/accounting/client-workspaces")
	nodes(tree)
		.find(node => node.type === "Button" && text(node) === "Sign out")
		.props.onClick()
	assert.equal(signedOut, true)
})

test("registered form state is company-scoped and malformed lists fail closed", () => {
	assert.deepEqual(
		clone(
			progress.normalizeSetupProgress({ companyId: "a", registeredBirForms: ["2550Q", null, 42] })
				.registeredBirForms
		),
		["2550Q"]
	)
	assert.deepEqual(
		clone(
			progress.normalizeSetupProgress({ companyId: null, registeredBirForms: ["2550Q"] })
				.registeredBirForms
		),
		[]
	)
	assert.deepEqual(
		clone(progress.normalizeSetupProgress({ companyId: "b" }).registeredBirForms),
		[]
	)
})

test("a verified firm administrator can recover through the client directory", async () => {
	const fixture = await workspaceFixture({
		pathname: "/accounting/client-workspaces",
		isFirmAdmin: true,
		companyId: null,
		workspaceAccessUnavailable: true,
	})
	const tree = await fixture.render()
	assert.equal(tree.type, "ClientWorkspacesProvider")
	const sidebar = nodes(tree).find(node => node.type === "AppSidebar")
	assert.deepEqual(clone(sidebar.props.allowedRoutes), ["/accounting/client-workspaces"])
	assert.deepEqual(fixture.calls, [])
})

test("branch selection is in the workspace sidebar and follows seller selection during setup", async () => {
	const selectorTypes = subtree =>
		nodes(subtree)
			.map(node => node.type)
			.filter(type => ["ClientWorkspaceSwitcher", "BranchWorkspaceSwitcher"].includes(type))
	for (const onboarding of [false, true]) {
		for (const isFirmAdmin of [false, true]) {
			const fixture = await workspaceFixture({
				isFirmAdmin,
				isAdmin: true,
				pathname: onboarding ? "/accounting/company-profile" : "/dashboard",
				onboardingFinished: !onboarding,
				allowedRoutes: ["/dashboard", "/accounting/company-profile"],
			})
			const tree = await fixture.render()
			assert.equal(tree.type, "ClientWorkspacesProvider")
			assert.equal(tree.props.canSelectClients, isFirmAdmin)
			const sidebar = nodes(tree).find(node => node.type === "AppSidebar")
			const header = nodes(tree).find(node => node.type === "header")
			assert.ok(header)
			if (onboarding) {
				assert.equal(sidebar, undefined)
				assert.deepEqual(
					selectorTypes(header),
					isFirmAdmin
						? ["ClientWorkspaceSwitcher", "BranchWorkspaceSwitcher"]
						: ["BranchWorkspaceSwitcher"]
				)
			} else {
				assert.ok(sidebar)
				assert.deepEqual(selectorTypes(header), [])
				assert.ok(
					nodes(header).some(
						node => node.type?.name === "ThemeToggle" || node.type === "ThemeToggle"
					)
				)
				assert.deepEqual(selectorTypes(sidebar.props.workspaceSwitcher), [
					"BranchWorkspaceSwitcher",
				])
			}
		}
	}
})
