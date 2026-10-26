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
const apiErrorModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(readFileSync(resolve(root, "apps/web/core/lib/api-error.ts"), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module: apiErrorModule, exports: apiErrorModule.exports }
)

function page(path, exportName, fetch, user = {}) {
	const filename = resolve(root, path)
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			fetch,
			Error,
			require(name) {
				if (name === "@/core/lib/api-error") return apiErrorModule.exports
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "react")
					return {
						useCallback: callback => callback,
						useState: initial => [initial, () => undefined],
					}
				if (name.endsWith("/setup-module-page")) return { SetupModulePage: "SetupModulePage" }
				if (name.endsWith("/auth-client"))
					return { authClient: { useSession: () => ({ data: { user } }) } }
				if (name === "./catalog-inventory-nav")
					return { CatalogInventoryNav: "CatalogInventoryNav" }
				throw new Error(`Unexpected page import: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports[exportName]({}).props
}

const consumers = [
	{
		name: "company profile",
		path: `${accounting}/company-profile/page.tsx`,
		exportName: "default",
		endpoint: "/api/v1/setup/save-step",
		loadEndpoint: "/api/setup/module-records?module=company-profile",
		restoreStatus: "Active",
	},
	{
		name: "customers",
		path: `${accounting}/customers/page.tsx`,
		exportName: "default",
		endpoint: "/api/v1/customers",
		restoreStatus: "Active",
	},
	{
		name: "catalog",
		path: "apps/web/features/products-services/components/products-services-manager.tsx",
		exportName: "ProductsServicesManager",
		endpoint: "/api/v1/products-services",
	},
	{
		name: "terminals",
		path: "apps/web/features/pos-terminals/components/pos-terminals-manager.tsx",
		exportName: "PosTerminalsManager",
		endpoint: "/api/v1/pos-terminals",
	},
]

for (const email of ["client@example.com", "setup@quanbyit.com", "chrisma@quanbyit.com"]) {
	test(`new company profile starts without taxpayer sample data for ${email}`, async () => {
		const requests = []
		const props = page(
			`${accounting}/company-profile/page.tsx`,
			"default",
			async (url, options) => {
				requests.push({ url, options })
				return { ok: true, json: async () => ({ records: [] }) }
			},
			{ email }
		)
		assert.deepEqual(JSON.parse(JSON.stringify(props.records)), [])
		for (const defaults of [props.defaultDraft, props.onboardingDefaultDraft]) {
			for (const key of [
				"legalName",
				"tradeName",
				"logoUrl",
				"tin",
				"rdoCode",
				"birCertificateOfRegistrationNo",
				"ptuAccreditationNo",
				"businessStyle",
				"businessAddress",
				"zipCode",
				"registeredEmail",
				"registeredPhone",
				"dtiPsicDescriptor",
				"vatTaxpayerClassification",
				"taxRelief",
				"taxReliefDetails",
			]) {
				assert.equal(defaults[key] ?? "", "", `${key} must be entered by the company`)
			}
			assert.equal(defaults.businessTaxRegime, "Unconfigured")
		}
		assert.equal(
			props.requirements([]).some(item => item.met),
			false
		)
		assert.deepEqual(JSON.parse(JSON.stringify(await props.initialLoad())), [])
		assert.equal(requests.length, 1)
		assert.equal(requests[0].options.method, undefined, "opening setup must only read data")
	})
}

test("company profile hides provider fields throughout forms, previews, columns and defaults", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
		json: async () => ({ records: [] }),
	}))
	const hidden = [
		"softwareName",
		"softwareVersion",
		"posSupplierName",
		"posSupplierTin",
		"posSupplierAddress",
		"posSupplierAccreditationNo",
		"posSupplierAccreditationIssuedAt",
		"posSupplierAccreditationValidUntil",
		"complianceNotes",
	]
	for (const key of hidden) {
		assert.equal(
			props.fields.some(field => field.key === key),
			false,
			`${key} must not be editable`
		)
		assert.equal(
			props.columns.some(column => column.key === key || column.subKey === key),
			false,
			`${key} must not be displayed`
		)
		assert.equal(
			props.previewSections.some(section => section.fields.includes(key)),
			false,
			`${key} must not appear in previews`
		)
		assert.equal(key in props.defaultDraft, false)
		assert.equal(
			props.records.some(record => key in record),
			false
		)
	}
	assert.equal(
		props.requirements([]).some(requirement => /software|supplier/i.test(requirement.label)),
		false
	)
	assert.equal(
		props.fields.some(field => field.key === "ptuAccreditationNo"),
		true,
		"taxpayer PTU remains editable"
	)
})

for (const consumer of consumers) {
	test(`${consumer.name} sends every edited field and lifecycle to its persistent backend`, async () => {
		const requests = []
		const props = page(consumer.path, consumer.exportName, async (url, options) => {
			requests.push({ url, options })
			return { ok: true, json: async () => ({}) }
		})
		const draft = Object.fromEntries(
			props.fields
				.filter(field => !field.readOnly)
				.map(field => [field.key, field.type === "number" ? "15" : `${field.key}-edited`])
		)
		Object.assign(draft, { id: "42", referenceNo: "EXISTING-42", status: "For Review" })
		assert.equal(await props.onSave(draft, "edit"), null)
		assert.equal(requests.length, 1)
		assert.equal(requests[0].url, consumer.endpoint)
		assert.equal(requests[0].options.method, "POST")
		const body = JSON.parse(requests[0].options.body)
		assert.deepEqual(
			consumer.name === "company profile"
				? body.draft
				: {
						...body,
						mode: undefined,
						quickCreate: undefined,
					},
			consumer.name === "company profile"
				? draft
				: {
						...draft,
						mode: undefined,
						quickCreate: undefined,
					}
		)
		if (consumer.name === "company profile") assert.equal(body.step, "company")
		else assert.equal(body.mode, "edit")
		if (consumer.restoreStatus) assert.equal(props.restoreStatus, consumer.restoreStatus)
	})

	test(`${consumer.name} reports rejected edits without a false success`, async () => {
		const props = page(consumer.path, consumer.exportName, async () => ({
			ok: false,
			json: async () => ({ message: "Server rejected the update." }),
		}))
		assert.equal(
			await props.onSave({ id: "42", status: "Active" }, "edit"),
			"Server rejected the update."
		)
	})

	test(`${consumer.name} displays the Nest validation reason when an edit is rejected`, async () => {
		const props = page(consumer.path, consumer.exportName, async () => ({
			ok: false,
			json: async () => ({
				success: false,
				error: { code: "ConflictException", message: "The code already exists in your company." },
			}),
		}))
		assert.equal(
			await props.onSave({ id: "42", status: "Active" }, "edit"),
			"The code already exists in your company."
		)
	})

	test(`${consumer.name} reports load failures instead of replacing saved records with an empty list`, async () => {
		const props = page(consumer.path, consumer.exportName, async () => ({
			ok: false,
			json: async () => ({ message: "Registry unavailable." }),
		}))
		await assert.rejects(props.initialLoad(), /unavailable|Unable to load/)
	})

	test(`${consumer.name} reads current server rows without cache reuse`, async () => {
		const requests = []
		const record = { id: "42", status: "For Review", name: "Updated on server" }
		const props = page(consumer.path, consumer.exportName, async (url, options) => {
			requests.push({ url, options })
			return { ok: true, json: async () => ({ records: [record] }) }
		})
		assert.deepEqual(JSON.parse(JSON.stringify(await props.initialLoad())), [record])
		assert.ok(
			requests.some(request => request.url === (consumer.loadEndpoint ?? consumer.endpoint))
		)
		assert.ok(requests.every(request => request.options.cache === "no-store"))
	})
}

test("catalog includes persisted Fee items in its tabs and edit options", () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	const props = page(consumer.path, consumer.exportName, async () => ({ ok: true }))
	assert.ok(props.tabs.some(tab => tab.value === "Fee"))
	assert.ok(props.columnsByTab.Fee.some(column => column.key === "name"))
	assert.ok(props.fields.find(field => field.key === "type").options.includes("Fee"))
	assert.equal(
		props.validateDraft(
			{
				id: "42",
				status: "Active",
				type: "Fee",
				salesAccount: "4200 - Fees",
				unitPrice: "10",
				cost: "0",
			},
			[]
		),
		null
	)
})

test("terminal edits never resubmit the read-only invoice series snapshot", async () => {
	const consumer = consumers.find(consumer => consumer.name === "terminals")
	let body
	const props = page(consumer.path, consumer.exportName, async (_url, options) => {
		body = JSON.parse(options.body)
		return { ok: true, json: async () => ({}) }
	})
	assert.equal(
		await props.onSave(
			{
				id: "42",
				status: "Active",
				terminalCode: "Updated terminal",
				branch: "Main",
				sequencePrefix: "STALE-",
				sequenceStart: "1",
				sequenceEnd: "100",
				sequenceNext: "101",
				invoiceSeries: "STALE- 1-100 (exhausted)",
				seriesStartNo: "1",
				seriesNextNo: "101",
				seriesEndNo: "100",
			},
			"edit"
		),
		null
	)
	assert.deepEqual(body, {
		id: "42",
		status: "Active",
		terminalCode: "Updated terminal",
		branch: "Main",
		mode: "edit",
	})
})
