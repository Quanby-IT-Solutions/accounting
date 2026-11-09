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
				if (name === "@repo/contracts/company-readiness") return readiness()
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
					softwareName: "Quanby Computerized Accounting System",
					softwareVersion: "1.0.0",
					posSupplierAccreditationNo: "PROVIDER-ACC",
				},
			}),
		}
	})
	assert.deepEqual(JSON.parse(JSON.stringify(await props.initialLoad())), {
		records: [],
		managedFields: {
			softwareName: "Quanby Computerized Accounting System",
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
		assert.deepEqual(Array.isArray(loaded) ? loaded : loaded.records, [record])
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
