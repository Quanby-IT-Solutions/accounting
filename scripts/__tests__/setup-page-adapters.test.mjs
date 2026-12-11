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
const readinessModule = { exports: {} }
const statutoryModules = new Map()
function statutoryModule(path) {
	if (statutoryModules.has(path)) return statutoryModules.get(path)
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "@repo/contracts/statutory-benefits")
					return statutoryModule("packages/contracts/src/statutory-benefits.ts")
				throw new Error(`Unexpected statutory classification import: ${name}`)
			},
		}
	)
	statutoryModules.set(path, module.exports)
	return module.exports
}
vm.runInNewContext(
	ts.transpileModule(readFileSync(resolve(root, "apps/web/core/lib/api-error.ts"), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module: apiErrorModule, exports: apiErrorModule.exports }
)

function readiness() {
	if (!Object.hasOwn(readinessModule.exports, "getCompanyReadinessIssues"))
		vm.runInNewContext(
			ts.transpileModule(
				readFileSync(resolve(root, "packages/contracts/src/company-readiness.ts"), "utf8"),
				{
					compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
				}
			).outputText,
			{ module: readinessModule, exports: readinessModule.exports }
		)
	return readinessModule.exports
}

function page(path, exportName, fetch, user = {}, componentProps = {}) {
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
				if (name === "@repo/contracts/statutory-benefits")
					return statutoryModule("packages/contracts/src/statutory-benefits.ts")
				if (name === "../lib/statutory-classification")
					return statutoryModule(
						"apps/web/features/products-services/lib/statutory-classification.ts"
					)
				if (name === "@/core/lib/api-error") return apiErrorModule.exports
				if (name === "@repo/contracts/company-readiness") return readiness()
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "react")
					return {
						useCallback: callback => callback,
						useEffect() {},
						useState: initial => [initial, () => undefined],
					}
				if (name.endsWith("/setup-loading-skeleton"))
					return { SetupLoadingSkeleton: "SetupLoadingSkeleton" }
				if (name.endsWith("/setup-module-page")) return { SetupModulePage: "SetupModulePage" }
				if (name.endsWith("/setup-preset-panel")) return { SetupPresetPanel: "SetupPresetPanel" }
				if (name === "@/features/company-profile/api/use-company-tax-registration")
					return {
						useCompanyTaxRegistration: () => ({ regime: user.regime ?? "vat", error: null }),
					}
				if (name.endsWith("/auth-client"))
					return { authClient: { useSession: () => ({ data: { user } }) } }
				if (name === "./catalog-inventory-nav")
					return { CatalogInventoryNav: "CatalogInventoryNav" }
				throw new Error(`Unexpected page import: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports[exportName](componentProps).props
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

test("company TIN formatting keeps all fourteen digits in three-three-three-five groups", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
	}))
	for (const [input, expected] of [
		["24873264900000", "248-732-649-00000"],
		["248-732-649-01234", "248-732-649-01234"],
		["24873264912345", "248-732-649-12345"],
		["248 732 649 01234", "248-732-649-01234"],
		["248732649", "248-732-649"],
		["2487326490123", "248-732-649-0123"],
		["", ""],
	]) {
		assert.equal(props.deriveDraft({ tin: input }).tin, expected, input)
	}
	assert.equal(props.fields.find(field => field.key === "tin").placeholder, "000-000-000-00000")
})

test("company TIN validation requires exactly five digits in the final group", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
	}))
	const draft = props.deriveDraft({
		businessTaxRegime: "Non-VAT",
		issuingScope: "Goods and Services",
		status: "Draft",
	})
	for (const tin of ["248-732-649-00000", "248-732-649-01234", "248-732-649-12345"]) {
		assert.equal(props.validateDraft({ ...draft, tin }, []), null, tin)
	}
	for (const tin of [
		"248-732-649",
		"248-732-649-000",
		"248-732-649-0123",
		"248-732-649-012345",
		"248-732-649-0123a",
	]) {
		assert.equal(
			props.validateDraft({ ...draft, tin }, []),
			"TIN must be in the format 000-000-000-00000.",
			tin
		)
	}
})

test("Company Profile normalizes supported saved issuing-scope aliases to selectable labels", async () => {
	for (const [savedScope, expected] of [
		["Goods And Services", "Goods and Services"],
		["GOODS AND SERVICES", "Goods and Services"],
		["goods_and_services", "Goods and Services"],
		["Goods", "Goods"],
		["GOODS_ONLY", "Goods"],
		["Service", "Service"],
		["Services Only", "Service"],
		["services_only", "Service"],
		["Service Only", "Service"],
	]) {
		const record = { id: "company-a", status: "Active", issuingScope: savedScope }
		const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
			ok: true,
			json: async () => ({ records: [record] }),
		}))
		const loaded = await props.initialLoad()
		assert.equal(loaded.records[0].issuingScope, expected, savedScope)
		assert.equal(
			record.issuingScope,
			savedScope,
			"normalizing a read must not mutate the response record"
		)
		const draft = props.deriveDraft({
			...record,
			businessTaxRegime: "Non-VAT",
			issuingScope: savedScope,
		})
		assert.equal(draft.issuingScope, expected, savedScope)
		assert.equal(props.getReadinessIssues(record).issuingScope, undefined, savedScope)
		assert.equal(props.validateDraft(draft, []), null, savedScope)
	}
})

test("Company Profile preserves blank and unsupported issuing scopes as issues instead of silently selecting mixed", async () => {
	for (const savedScope of ["", "Retail and consulting"]) {
		const record = { id: "company-a", status: "Active", issuingScope: savedScope }
		const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
			ok: true,
			json: async () => ({ records: [record] }),
		}))
		const loaded = await props.initialLoad()
		assert.equal(loaded.records[0].issuingScope, savedScope)
		const draft = props.deriveDraft({ ...record, businessTaxRegime: "Non-VAT" })
		assert.equal(draft.issuingScope, savedScope)
		assert.match(props.getReadinessIssues(record).issuingScope, /issuing scope/i)
		assert.match(props.validateDraft(draft, []), /issuing scope/i)
	}
})

test("BIR registration retains required certificate fields and every profile field appears once", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
	}))
	const registration = props.formSections.find(section => section.id === "registration")
	const sectionFields = props.formSections.flatMap(section => Array.from(section.fields))
	assert.equal(sectionFields.length, new Set(sectionFields).size)
	assert.deepEqual([...sectionFields].sort(), Array.from(props.fields, field => field.key).sort())
	const requiredCertificateFields = [
		"tin",
		"branchCode",
		"legalName",
		"tinIssuanceDate",
		"registeringOffice",
		"businessAddress",
	]
	for (const key of requiredCertificateFields) assert.ok(registration.fields.includes(key), key)
	for (const key of requiredCertificateFields) {
		assert.equal(
			props.formSections
				.flatMap(section => Array.from(section.fields))
				.filter(field => field === key).length,
			1,
			key
		)
		assert.equal(props.fields.find(field => field.key === key).required, true, key)
	}
	assert.equal(props.fields.find(field => field.key === "legalName").label, "Name of Taxpayer")
	assert.equal(props.fields.find(field => field.key === "tinIssuanceDate").type, "date")
	assert.deepEqual(
		Array.from(props.fields.find(field => field.key === "registeringOffice").options),
		["Head office", "Branch"]
	)
	assert.equal(registration.fields.includes("birCertificateOfRegistrationNo"), true)
	const legacyCor = props.fields.find(field => field.key === "birCertificateOfRegistrationNo")
	assert.ok(
		legacyCor?.visibleWhen,
		"retained legacy references need a conditional correction control"
	)
	assert.equal(legacyCor.visibleWhen({}), false)
	assert.equal(legacyCor.visibleWhen({ birCertificateOfRegistrationNo: "SAMPLE-COR" }), true)
	for (const key of ["rdoCode", "ptuAccreditationNo"])
		assert.notEqual(props.fields.find(field => field.key === key).required, true)
	const rdo = props.fields.find(field => field.key === "rdoCode")
	assert.equal(rdo.label, "RDO Code")
	assert.equal(rdo.requiredForLive, true)
})

test("certificate date and registering office reject invalid values without guessing missing facts", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
	}))
	const draft = props.deriveDraft({
		tin: "24873264901234",
		branchCode: "01234",
		businessTaxRegime: "Non-VAT",
		issuingScope: "Goods and Services",
		status: "Draft",
	})
	for (const tinIssuanceDate of ["2023-02-29", "2020-04-31", "invalid"])
		assert.equal(
			props.validateDraft({ ...draft, tinIssuanceDate }, []),
			"Enter a valid TIN Issuance Date."
		)
	assert.equal(
		props.validateDraft(
			{ ...draft, tinIssuanceDate: "2024-02-29", registeringOffice: "Head office" },
			[]
		),
		null
	)
	assert.equal(
		props.validateDraft({ ...draft, registeringOffice: "Regional office" }, []),
		"Choose Head office or Branch for Registering Office."
	)
	assert.equal(draft.tinIssuanceDate, undefined)
	assert.equal(draft.registeringOffice, undefined)
})

test("COR tax details retain Issuing Scope and distinguish taxpayer type from size", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
	}))
	const taxSection = { fields: props.formSections.flatMap(section => Array.from(section.fields)) }
	for (const key of [
		"taxpayerType",
		"psicCode",
		"businessRegistrationCategory",
		"businessRegistrationDate",
		"registeredTaxTypes",
		"dtiPsicDescriptor",
		"issuingScope",
		"vatTaxpayerClassification",
		"ptuAccreditationNo",
		"posSupplierAccreditationNo",
	])
		assert.ok(taxSection.fields.includes(key), key)
	assert.equal(
		props.fields.find(field => field.key === "registeredTaxTypes").type,
		"registered-taxes"
	)
	assert.equal(props.fields.find(field => field.key === "businessRegistrationDate").type, "date")
	assert.equal(
		props.fields.find(field => field.key === "dtiPsicDescriptor").label,
		"Line of Business / Registered Activity"
	)
	assert.notEqual(props.fields.find(field => field.key === "dtiPsicDescriptor").required, true)
	assert.equal(props.fields.find(field => field.key === "issuingScope").required, true)
	assert.deepEqual(Array.from(props.fields.find(field => field.key === "issuingScope").options), [
		"Goods",
		"Service",
		"Goods and Services",
	])
	for (const key of [
		"taxpayerType",
		"psicCode",
		"businessRegistrationCategory",
		"businessRegistrationDate",
		"registeredTaxTypes",
	])
		assert.equal(props.defaultDraft[key], undefined, `${key} has no invented certificate defaults`)
	const draft = props.deriveDraft({
		businessTaxRegime: "Non-VAT",
		issuingScope: "Goods and Services",
		status: "Draft",
	})
	assert.equal(props.validateDraft({ ...draft, registeredTaxTypes: "[]" }, []), null)
	assert.equal(
		props.validateDraft(
			{
				...draft,
				dtiPsicDescriptor: "",
				registeredTaxTypes: JSON.stringify([{ id: "optional-entry", taxType: "Reference only" }]),
			},
			[]
		),
		null
	)
	assert.equal(
		props.validateDraft({ ...draft, businessRegistrationDate: "2024-02-30" }, []),
		"Enter a valid Business Registration Date."
	)
	assert.match(
		props.validateDraft({ ...draft, registeredTaxTypes: "not json" }, []),
		/could not be read/
	)
})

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
				"tinIssuanceDate",
				"registeringOffice",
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
		assert.deepEqual(JSON.parse(JSON.stringify(await props.initialLoad())), {
			records: [],
			managedFields: { softwareName: "", softwareVersion: "", posSupplierAccreditationNo: "" },
		})
		assert.equal(requests.length, 1)
		assert.equal(requests[0].options.method, undefined, "opening setup must only read data")
	})
}

test("company profile keeps supplier details hidden and taxpayer PTU separate from managed fields", () => {
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async () => ({
		ok: true,
		json: async () => ({ records: [] }),
	}))
	const hidden = [
		"posSupplierName",
		"posSupplierTin",
		"posSupplierAddress",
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
	assert.notEqual(props.fields.find(field => field.key === "ptuAccreditationNo").required, true)
	assert.equal(
		props.fields.find(field => field.key === "ptuAccreditationNo").label,
		"PTU No. (optional)"
	)
	assert.notEqual(props.fields.find(field => field.key === "ptuAccreditationNo").readOnly, true)
	const accreditation = props.fields.find(field => field.key === "posSupplierAccreditationNo")
	assert.equal(accreditation.readOnly, true)
	assert.notEqual(accreditation.required, true)
	assert.match(accreditation.helpText, /read-only source information.*not proof.*approval/)
	assert.match(
		props.fields.find(field => field.key === "ptuAccreditationNo").helpText,
		/existing taxpayer PTU reference.*does not establish approval/
	)
	assert.ok(
		props.validationNotes.some(note =>
			/does not register this product or grant BIR approval/.test(note)
		)
	)
	assert.ok(
		props.validationNotes.some(note => /BIR filing is not available in this workspace/.test(note))
	)
	assert.ok(props.validationNotes.every(note => !/may generate 2550Q|tax finalization/.test(note)))
	const taxSection = props.formSections.find(section => section.id === "invoicing")
	assert.ok(taxSection.fields.includes("ptuAccreditationNo"))
	assert.ok(taxSection.fields.includes("posSupplierAccreditationNo"))
})

test("company profile displays managed software details and excludes provider fields from taxpayer saves", async () => {
	const requests = []
	const props = page(`${accounting}/company-profile/page.tsx`, "default", async (url, options) => {
		requests.push({ url, options })
		return {
			ok: true,
			json: async () => ({
				records: [],
				managedFields: {
					softwareName: "Quanby E-Invoicing",
					softwareVersion: "1.0.0",
					posSupplierAccreditationNo: "PROVIDER-ACC",
				},
			}),
		}
	})
	assert.deepEqual(JSON.parse(JSON.stringify(await props.initialLoad())), {
		records: [],
		managedFields: {
			softwareName: "Quanby E-Invoicing",
			softwareVersion: "1.0.0",
			posSupplierAccreditationNo: "PROVIDER-ACC",
		},
	})
	for (const key of ["softwareName", "softwareVersion"]) {
		assert.equal(props.fields.find(field => field.key === key).readOnly, true)
		assert.ok(props.formSections.find(section => section.id === "software").fields.includes(key))
		assert.ok(
			props.previewSections
				.find(section => section.title === "System software")
				.fields.includes(key)
		)
	}
	await props.onSave({
		ptuAccreditationNo: "CLIENT-PTU",
		posSupplierAccreditationNo: "FORGED",
		softwareName: "FORGED SOFTWARE",
		softwareVersion: "99.0.0",
	})
	const body = JSON.parse(requests[1].options.body)
	assert.equal(body.draft.ptuAccreditationNo, "CLIENT-PTU")
	assert.equal(Object.hasOwn(body.draft, "posSupplierAccreditationNo"), false)
	assert.equal(Object.hasOwn(body.draft, "softwareName"), false)
	assert.equal(Object.hasOwn(body.draft, "softwareVersion"), false)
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
				.filter(
					field =>
						!field.readOnly && !(consumer.name === "catalog" && field.key.startsWith("statutory"))
				)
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
		const record = {
			id: "42",
			status: "For Review",
			name: "Updated on server",
			...(consumer.name === "company profile" ? { issuingScope: "Goods and Services" } : {}),
		}
		const props = page(consumer.path, consumer.exportName, async (url, options) => {
			requests.push({ url, options })
			return { ok: true, json: async () => ({ records: [record] }) }
		})
		const loaded = JSON.parse(JSON.stringify(await props.initialLoad()))
		const records = Array.isArray(loaded) ? loaded : loaded.records
		assert.deepEqual(
			consumer.name === "catalog"
				? records.map(row =>
						Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("statutory")))
					)
				: records,
			[record]
		)
		assert.ok(
			requests.some(request => request.url === (consumer.loadEndpoint ?? consumer.endpoint))
		)
		assert.ok(requests.every(request => request.options.cache === "no-store"))
	})
}

test("catalog excludes Fee from new-item choices while retaining saved Fee items and edit options", () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	const props = page(consumer.path, consumer.exportName, async () => ({ ok: true }))
	assert.ok(props.tabs.some(tab => tab.value === "Fee"))
	assert.ok(props.columnsByTab.Fee.some(column => column.key === "name"))
	const itemType = props.fields.find(field => field.key === "type")
	assert.deepEqual(Array.from(itemType.createOptions), ["Product", "Service"])
	assert.ok(itemType.options.includes("Fee"))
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

test("catalog statutory classification round-trips reviewed programmes independently of commercial discounts", async () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	let saved
	const classification = {
		version: 1,
		categoryCodes: ["bnpc_general_5", "solo_parent_child_goods_10"],
		evidence: "Reviewed product coverage",
		reviewedById: "reviewer",
		reviewedAt: "2026-11-28T01:00:00Z",
	}
	const props = page(consumer.path, consumer.exportName, async (_url, options = {}) => {
		if (options.method === "POST") {
			saved = JSON.parse(options.body)
			return { ok: true, json: async () => ({ id: 7 }) }
		}
		return {
			ok: true,
			json: async () => ({
				records: [
					{
						id: "7",
						referenceNo: "PS-7",
						status: "Active",
						type: "Product",
						name: "Reviewed item",
						discountable: "No",
						statutoryDiscountClassification: classification,
					},
				],
			}),
		}
	})
	const [record] = await props.initialLoad()
	assert.equal(record.statutoryClassificationReview, "Reviewed eligible items")
	assert.equal(record.statutoryCategory_bnpc_general_5, "Yes")
	assert.equal(record.statutoryCategory_solo_parent_child_goods_10, "Yes")
	assert.equal(record.statutoryCategory_sc_pwd_20, "No")
	assert.equal(record.discountable, "No")
	await props.onSave(record, "edit")
	assert.deepEqual(saved.statutoryDiscountClassification, {
		categoryCodes: classification.categoryCodes,
		evidence: classification.evidence,
	})
	assert.equal(saved.discountable, "No")
	assert.equal(
		Object.keys(saved).some(
			key => key.startsWith("statutoryClassification") || key.startsWith("statutoryCategory_")
		),
		false
	)
	await props.onArchive(record)
	assert.equal(saved.status, "Archived")
	assert.equal(Object.hasOwn(saved, "statutoryDiscountClassification"), false)
})

test("catalog distinguishes unclassified from reviewed not-eligible and requires programme evidence and physical units", async () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	let saved
	const props = page(consumer.path, consumer.exportName, async (_url, options) => {
		saved = JSON.parse(options.body)
		return { ok: true, json: async () => ({}) }
	})
	const draft = {
		id: "7",
		status: "Draft",
		type: "Product",
		unitPrice: "10",
		cost: "0",
		discountable: "Yes",
		statutoryClassificationReview: "Unclassified",
	}
	await props.onSave(draft, "edit")
	assert.equal(saved.statutoryDiscountClassification, null)
	const reviewed = {
		...draft,
		statutoryClassificationReview: "Not eligible",
		statutoryClassificationEvidence: "Reviewed outside covered categories",
	}
	assert.equal(props.validateDraft(reviewed, []), null)
	await props.onSave(reviewed, "edit")
	assert.deepEqual(saved.statutoryDiscountClassification, {
		categoryCodes: [],
		evidence: reviewed.statutoryClassificationEvidence,
	})
	assert.equal(saved.discountable, "Yes")
	assert.match(
		props.validateDraft({ ...reviewed, statutoryClassificationEvidence: "" }, []),
		/evidence or reference/
	)
	const lpg = {
		...reviewed,
		statutoryClassificationReview: "Reviewed eligible items",
		statutoryCategory_bnpc_lpg_5: "Yes",
	}
	assert.match(props.validateDraft(lpg, []), /LPG kilograms/)
	assert.equal(props.validateDraft({ ...lpg, statutoryLpgUnitKg: "11" }, []), null)
	await props.onSave({ ...lpg, statutoryLpgUnitKg: "11" }, "edit")
	assert.deepEqual(saved.statutoryDiscountClassification, {
		categoryCodes: ["bnpc_lpg_5"],
		evidence: reviewed.statutoryClassificationEvidence,
		lpgUnitKg: "11",
	})
})

test("quick-created catalog items remain unclassified and cannot submit review attribution or eligibility flags", async () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	let saved
	let selected
	const props = page(
		consumer.path,
		consumer.exportName,
		async (_url, options) => {
			saved = JSON.parse(options.body)
			return { ok: true, json: async () => ({ id: 7 }) }
		},
		{},
		{
			inlineCreate: {
				type: "Product",
				onClose() {},
				onCreated: async id => {
					selected = id
				},
			},
		}
	)
	assert.equal(
		props.fields.some(field => field.key === "statutoryClassificationReview"),
		false
	)
	assert.match(props.formDescription, /Unclassified until reviewed/)
	await props.onSave(
		{
			id: "",
			status: "Active",
			type: "Product",
			name: "Quick item",
			statutoryClassificationReview: "Reviewed eligible items",
			statutoryCategory_sc_pwd_20: "Yes",
			statutoryClassificationEvidence: "Unapproved",
		},
		"create"
	)
	assert.equal(saved.quickCreate, true)
	assert.equal(Object.hasOwn(saved, "statutoryDiscountClassification"), false)
	assert.equal(
		Object.keys(saved).some(key => key.startsWith("statutoryCategory_")),
		false
	)
	assert.equal(selected, "7")
})

for (const type of ["Product", "Service"]) {
	test(`an active invoice ${type.toLowerCase()} can be created without account mappings`, async () => {
		const consumer = consumers.find(consumer => consumer.name === "catalog")
		let saved
		const props = page(consumer.path, consumer.exportName, async (_url, options) => {
			saved = JSON.parse(options.body)
			return { ok: true, json: async () => ({ id: 42 }) }
		})
		const draft = props.deriveDraft({
			...props.defaultDraft,
			id: "",
			referenceNo: "",
			status: "Active",
			type,
			name: "Invoice catalog item",
			description: "Reviewed invoice description",
			sku: type === "Product" ? "ITEM-42" : "",
			unit: "unit",
			unitPrice: "112.00",
			cost: "40.00",
			isFood: "Yes",
		})
		assert.equal(props.validateDraft(draft, []), null)
		assert.ok(props.requirements([draft]).every(requirement => requirement.met))
		assert.equal(await props.onSave(draft, "create"), null)
		assert.equal(saved.status, "Active")
		assert.equal(saved.type, type)
		assert.equal(saved.unitPrice, "112.00")
		assert.equal(saved.cost, "40.00")
		assert.equal(saved.isFood, "Yes")
		assert.equal(saved.statutoryDiscountClassification, null)
		for (const key of [
			"salesAccount",
			"inventoryAccount",
			"cogsAccount",
			"salesAccountId",
			"inventoryAccountId",
			"cogsAccountId",
		])
			assert.equal(Object.hasOwn(saved, key), false)
	})
}

test("invoice catalog hides mapping fields, columns and readiness prompts while retaining classification and costs", () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	const props = page(consumer.path, consumer.exportName, async () => ({ ok: true }))
	const hidden = [
		"salesAccount",
		"inventoryAccount",
		"cogsAccount",
		"salesAccountId",
		"inventoryAccountId",
		"cogsAccountId",
	]
	const columns = [...props.columns, ...Object.values(props.columnsByTab).flat()]
	for (const key of hidden) {
		assert.equal(
			props.fields.some(field => field.key === key),
			false
		)
		assert.equal(
			columns.some(column => column.key === key || column.subKey === key),
			false
		)
		assert.equal(
			props.previewSections.some(section => section.fields.includes(key)),
			false
		)
		assert.equal(Object.hasOwn(props.defaultDraft, key), false)
	}
	for (const key of [
		"cost",
		"unitPrice",
		"discountable",
		"isFood",
		"statutoryClassificationReview",
		"statutoryClassificationEvidence",
	])
		assert.ok(props.fields.some(field => field.key === key))
	assert.equal(props.fieldOptions, undefined)
	assert.doesNotMatch(
		JSON.stringify([
			props.description,
			props.formDescription,
			props.requirements([]),
			props.metrics([]),
			props.validationNotes,
			props.auditEvents,
		]),
		/account mappings?|posting accounts?|sales account|inventory account|COGS|Mapped/i
	)
})

test("invoice catalog does not consume account options or request chart-of-accounts data", async () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	const requests = []
	const props = page(consumer.path, consumer.exportName, async (url, options) => {
		requests.push({ url, options })
		return {
			ok: true,
			json: async () => ({
				records: [],
				get accounts() {
					throw new Error("Account choices must not be read by invoice catalog setup.")
				},
			}),
		}
	})
	assert.deepEqual(JSON.parse(JSON.stringify(await props.initialLoad())), [])
	assert.deepEqual(
		requests.map(request => request.url),
		["/api/v1/products-services"]
	)
	assert.equal(requests[0].options.cache, "no-store")
})

test("catalog create, edit and archive payloads omit loaded mapping labels and IDs without clearing their saved values", async () => {
	const consumer = consumers.find(consumer => consumer.name === "catalog")
	const stored = {
		id: "42",
		referenceNo: "PS-42",
		status: "Active",
		type: "Product",
		name: "Saved catalog item",
		description: "Saved description",
		sku: "SKU-42",
		barcode: "1234567890128",
		unit: "box",
		unitPrice: "112.00",
		cost: "40.00",
		salesAccount: "4000 - Saved sales",
		inventoryAccount: "1200 - Saved inventory",
		cogsAccount: "5000 - Saved cost",
		salesAccountId: "11",
		inventoryAccountId: "12",
		cogsAccountId: "13",
	}
	const before = JSON.stringify(stored)
	const bodies = []
	const props = page(consumer.path, consumer.exportName, async (_url, options = {}) => {
		if (options.method === "POST") {
			bodies.push(JSON.parse(options.body))
			return { ok: true, json: async () => ({ id: 42 }) }
		}
		return { ok: true, json: async () => ({ records: [stored] }) }
	})
	const [record] = await props.initialLoad()
	const service = props.deriveDraft({ ...record, type: "Service" })
	assert.equal(
		service.inventoryAccount,
		stored.inventoryAccount,
		"hiding a mapping does not blank the draft"
	)
	assert.equal(service.cogsAccountId, "13")
	assert.equal(await props.onSave({ ...record, id: "" }, "create"), null)
	assert.equal(await props.onSave(service, "edit"), null)
	assert.equal(await props.onArchive(record), null)
	assert.equal(bodies.length, 3)
	for (const body of bodies) {
		for (const key of [
			"salesAccount",
			"inventoryAccount",
			"cogsAccount",
			"salesAccountId",
			"inventoryAccountId",
			"cogsAccountId",
		])
			assert.equal(Object.hasOwn(body, key), false, `${body.mode} must omit ${key}`)
		assert.equal(body.unitPrice, "112.00")
		assert.equal(body.cost, "40.00")
	}
	assert.equal(bodies[2].status, "Archived")
	assert.equal(JSON.stringify(stored), before)
})

test("invoice company setup omits hidden discount mappings on normal and onboarding saves", async () => {
	const stored = {
		id: "1",
		tradeName: "Registered seller",
		statutoryDiscountAccountCode: "CUSTOM4030",
		statutoryDiscountAccountId: "77",
	}
	const before = JSON.stringify(stored)
	const requests = []
	const props = page(
		`${accounting}/company-profile/page.tsx`,
		"default",
		async (url, options = {}) => {
			requests.push({ url, options })
			return { ok: true, json: async () => ({ records: [stored] }) }
		}
	)
	assert.ok(props.fields.every(field => !field.key.startsWith("statutoryDiscountAccount")))
	await props.initialLoad()
	assert.ok(requests.every(request => !request.url.includes("chart-of-accounts")))
	const derived = props.deriveDraft(stored)
	for (const key of ["statutoryDiscountAccountCode", "statutoryDiscountAccountId"])
		assert.equal(Object.hasOwn(derived, key), false)
	assert.equal(await props.onSave(stored, "edit"), null)
	const body = JSON.parse(requests.find(request => request.options.method === "POST").options.body)
	for (const key of ["statutoryDiscountAccountCode", "statutoryDiscountAccountId"])
		assert.equal(Object.hasOwn(body.draft, key), false)
	assert.equal(JSON.stringify(stored), before)
})

for (const regime of ["vat", "non_vat"]) {
	test(`invoice ${regime} tax setup needs classifications and dates without account or payment mappings`, () => {
		const props = page(
			`${accounting}/tax-configuration/page.tsx`,
			"default",
			async () => ({ ok: true, json: async () => ({ records: [] }) }),
			{ regime }
		)
		const hidden = [
			"outputVatAccount",
			"outputVatAccountId",
			"birPaymentTaxTypeCode",
			"birPaymentAtc",
		]
		assert.ok(props.fields.every(field => !hidden.includes(field.key)))
		assert.ok(props.columns.every(field => !hidden.includes(field.key)))
		assert.ok(
			props.previewSections.every(section => section.fields.every(key => !hidden.includes(key)))
		)
		const base = {
			id: "1",
			code: "SALE",
			name: "Invoice sales",
			status: "Active",
			taxType: regime === "vat" ? "VATable" : "Non-VAT",
			rate: regime === "vat" ? "12" : "0",
			effectiveFrom: "2026-12-01",
			isDefault: "Yes",
		}
		const rows =
			regime === "vat"
				? [
						base,
						{ ...base, id: "2", code: "EXEMPT", taxType: "VAT Exempt", rate: "0", isDefault: "No" },
					]
				: [base]
		assert.ok(props.requirements(rows).every(item => item.met))
		assert.doesNotMatch(JSON.stringify(props.requirements(rows)), /output account|0605|mapping/i)
		assert.equal(props.validateDraft(base, []), null)
		assert.match(props.validateDraft({ ...base, rate: "-1" }, []), /non-negative/)
		const stored = {
			...base,
			outputVatAccount: "CUSTOM2100",
			outputVatAccountId: "88",
			birPaymentTaxTypeCode: "SAVED",
			birPaymentAtc: "SAVED-ATC",
		}
		const before = JSON.stringify(stored)
		const draft = props.deriveDraft(stored)
		for (const key of hidden) assert.equal(Object.hasOwn(draft, key), false)
		assert.equal(draft.taxType, base.taxType)
		assert.equal(JSON.stringify(stored), before)
		if (regime === "non_vat")
			assert.match(props.validateDraft({ ...base, taxType: "VATable", rate: "12" }, []), /NON-VAT/)
	})
}
