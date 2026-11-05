import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const pagePath = "apps/web/app/(site)/(workspace)/shared/suppliers-directory/page.tsx"
const apiPath = "apps/web/features/gam/suppliers/api/use-suppliers.ts"
const jsx = (type, props) => ({ type, props })
const text = value =>
	Array.isArray(value)
		? value.map(text).join("")
		: value && typeof value === "object"
			? text(value.props?.children)
			: typeof value === "boolean"
				? ""
				: String(value ?? "")
const nodes = value =>
	Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
const plain = value => JSON.parse(JSON.stringify(value))

function load(path, modules = {}, globals = {}) {
	const filename = resolve(root, path)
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
			Error,
			File,
			FormData,
			...globals,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (Object.hasOwn(modules, name)) return modules[name]
				if (
					name.startsWith("@/core/components/") ||
					name.startsWith("@hugeicons/") ||
					name.endsWith("/table-skeleton-rows")
				)
					return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected supplier form import: ${name}`)
			},
		},
		{ filename }
	)
	return module.exports
}

const errors = load("apps/web/core/lib/api-error.ts")
const documents = load("apps/web/features/gam/suppliers/lib/supplier-document.ts")
const file = (name = "supplier-cor.pdf", type = "application/pdf", content = "%PDF-1.7 supplier") =>
	new File([content], name, { type })
const documentMetadata = name => ({
	bir2303Key: `companies/own/supplier-documents/${name}`,
	bir2303FileName: name,
	bir2303MimeType: "application/pdf",
	bir2303Url: `/upload/file?key=companies%2Fown%2Fsupplier-documents%2F${name}`,
})
const deferred = () => {
	let resolve
	const promise = new Promise(done => {
		resolve = done
	})
	return { promise, resolve }
}

function mount({ rows = [], create, update, upload } = {}) {
	const states = [],
		calls = []
	let cursor = 0,
		currentRows = rows,
		tree
	const hooks = {
		useState(initial) {
			const slot = cursor++
			if (!(slot in states)) states[slot] = typeof initial === "function" ? initial() : initial
			return [
				states[slot],
				value => {
					states[slot] = typeof value === "function" ? value(states[slot]) : value
				},
			]
		},
		useRef(initial) {
			const slot = cursor++
			if (!(slot in states)) states[slot] = { current: initial }
			return states[slot]
		},
		useMemo: callback => callback(),
	}
	const mutation = (task, work) => ({
		isPending: false,
		async mutateAsync(input) {
			calls.push({ task, input })
			return work(input)
		},
	})
	const supplierHooks = {
		useSuppliersQuery: () => ({
			data: currentRows,
			isLoading: false,
			isError: false,
			refetch: async () => {
				calls.push({ task: "refresh" })
				return { data: currentRows }
			},
		}),
		useCreateSupplierMutation: () =>
			mutation("create", async input => {
				const saved = create ? await create(input) : { id: 42, ...input }
				currentRows = [...currentRows, saved]
				return saved
			}),
		useUpdateSupplierMutation: () =>
			mutation("update", async input => {
				const saved = update
					? await update(input)
					: { ...currentRows.find(row => row.id === input.id), ...input }
				currentRows = currentRows.map(row => (row.id === input.id ? saved : row))
				return saved
			}),
		useUploadSupplierBir2303Mutation: () =>
			mutation("upload", async input => {
				const uploaded = upload
					? await upload(input)
					: { id: input.id, ...documentMetadata(input.file.name) }
				currentRows = currentRows.map(row => (row.id === input.id ? { ...row, ...uploaded } : row))
				return uploaded
			}),
		useDeleteSupplierMutation: () => mutation("delete", async () => ({})),
	}
	const Page = load(pagePath, {
		"react": hooks,
		"@/core/lib/api-error": errors,
		"@/features/gam/suppliers/api/use-suppliers": supplierHooks,
		"@/features/gam/suppliers/lib/supplier-document": documents,
	}).default
	const render = () => {
		cursor = 0
		tree = Page()
		return tree
	}
	const dialog = () => nodes(render()).find(node => node.type === "Dialog")
	const field = label => {
		for (const container of nodes(dialog())) {
			const children = (
				Array.isArray(container.props?.children)
					? container.props.children
					: [container.props?.children]
			).filter(Boolean)
			if (
				children.some(
					child =>
						child.type === "label" && text(child).replace(/\s+/g, " ").trim().startsWith(label)
				)
			) {
				const input = children.find(
					child =>
						["Input", "input", "textarea", "select"].includes(child.type) && child.props.onChange
				)
				if (input) return input
			}
		}
		throw new Error(`Missing field ${label}`)
	}
	const button = label => {
		const match = nodes(dialog()).find(node => node.type === "Button" && text(node) === label)
		assert.ok(match, `Missing ${label}`)
		return match
	}
	render()
	return {
		calls,
		render,
		dialog,
		field,
		button,
		create() {
			render().props.headerChildren.props.onClick()
			render()
		},
		edit() {
			nodes(render())
				.find(node => node.type === "button" && node.props.title === "Edit")
				.props.onClick()
			render()
		},
		set(label, value) {
			field(label).props.onChange({ target: { value } })
			render()
		},
		vat(value) {
			nodes(dialog())
				.find(
					node =>
						node.type === "input" &&
						node.props.name === "vatRegistration" &&
						node.props.value === value
				)
				.props.onChange()
			render()
		},
		selectFile(selected) {
			const target = { files: [selected], value: "chosen" }
			nodes(dialog())
				.find(node => node.type === "input" && node.props.type === "file")
				.props.onChange({ target })
			assert.equal(target.value, "")
			render()
		},
		drop(selected) {
			nodes(dialog())
				.find(node => node.type === "label" && node.props.onDrop)
				.props.onDrop({ preventDefault() {}, dataTransfer: { files: selected } })
			render()
		},
		submit() {
			return nodes(dialog())
				.find(
					node =>
						node.type === "Button" &&
						node.props.onClick &&
						/^(Add Supplier|Save Changes|Saving\.\.\.)$/.test(text(node))
				)
				.props.onClick()
		},
	}
}

const completeFields = {
	"Registered Business Name": " ABC Trading ",
	"TIN": " 123-456-789-000 ",
	"PhilGEPS Registration No.": " PH-123 ",
	"Registered Business Address": " Manila ",
	"Contact Person": " Jane Doe ",
	"Contact Number": " 09123456789 ",
	"Email Address": " jane@example.com ",
	"Supplier Category": "Other",
	"Status": "Inactive",
	"Notes": " Keep supplier notes ",
	"Taxpayer Classification": "corporation",
	"ATC": " WC010 ",
	"Tax Type Code": " VT ",
}
const expectedSupplier = {
	name: "ABC Trading",
	tin: "123-456-789-000",
	philgepsNo: "PH-123",
	address: "Manila",
	contactPerson: "Jane Doe",
	contactNo: "09123456789",
	email: "jane@example.com",
	category: "Other",
	status: "Inactive",
	notes: "Keep supplier notes",
	taxpayerClassification: "corporation",
	vatRegistration: "vat",
	atc: "WC010",
	taxTypeCode: "VT",
}

test("every supplier field is saved and restored when reopening edit; BIR document remains optional", async () => {
	const page = mount()
	page.create()
	for (const [label, value] of Object.entries(completeFields)) page.set(label, value)
	page.vat("vat")
	assert.match(text(page.dialog()), /Optional document/)
	await page.submit()
	assert.deepEqual(plain(page.calls.find(call => call.task === "create").input), expectedSupplier)
	assert.equal(
		page.calls.some(call => call.task === "upload"),
		false
	)
	assert.equal(page.dialog().props.open, false)
	page.edit()
	for (const [label, value] of Object.entries(completeFields))
		assert.equal(page.field(label).props.value, value.trim())
	assert.equal(
		nodes(page.dialog()).find(node => node.type === "input" && node.props.value === "vat").props
			.checked,
		true
	)
	page.set("Taxpayer Classification", "")
	nodes(page.dialog())
		.find(node => node.type === "button" && text(node) === "Clear VAT selection")
		.props.onClick()
	await page.submit()
	assert.equal(page.calls.find(call => call.task === "update").input.vatRegistration, "")
})

test("selected document uploads after creating the supplier and its metadata survives reopening", async () => {
	const page = mount()
	page.create()
	page.set("Registered Business Name", "With document")
	const selected = file()
	page.drop([selected])
	assert.match(text(page.dialog()), /supplier-cor\.pdf/)
	await page.submit()
	assert.deepEqual(
		page.calls.map(call => call.task),
		["create", "upload", "refresh"]
	)
	assert.equal(page.calls[1].input.id, 42)
	assert.equal(page.calls[1].input.file, selected)
	page.edit()
	const link = nodes(page.dialog()).find(
		node => node.type === "a" && /View \/ download/.test(text(node))
	)
	assert.equal(link.props.href, documentMetadata(selected.name).bir2303Url)
	const replacement = file("replacement.pdf")
	page.selectFile(replacement)
	page.button("Remove selected file").props.onClick()
	assert.match(text(page.dialog()), /supplier-cor\.pdf/)
	assert.equal(page.calls.filter(call => call.task === "upload").length, 1)
	page.selectFile(replacement)
	await page.submit()
	assert.deepEqual(
		page.calls.map(call => call.task),
		["create", "upload", "refresh", "update", "upload", "refresh"]
	)
})

test("upload failure retains all input and the file; retry updates the created supplier without duplication", async () => {
	let attempts = 0
	const page = mount({
		upload: async input => {
			if (++attempts === 1) throw { data: { body: { message: "Storage temporarily unavailable" } } }
			return { id: input.id, ...documentMetadata(input.file.name) }
		},
	})
	page.create()
	page.set("Registered Business Name", "Retry supplier")
	page.set("ATC", "WI010")
	page.selectFile(file())
	await page.submit()
	assert.equal(page.dialog().props.open, true)
	assert.match(text(page.dialog()), /details were saved.*Storage temporarily unavailable/)
	const dialogContent = nodes(page.dialog()).find(node => node.type === "DialogContent")
	assert.equal(
		dialogContent.props.children.some(node => node?.props?.role === "alert"),
		true
	)
	assert.equal(
		nodes(page.dialog())
			.filter(node => node.type === "fieldset")
			.some(node => nodes(node).some(child => child.props?.role === "alert")),
		false
	)
	assert.equal(page.field("ATC").props.value, "WI010")
	assert.match(text(page.dialog()), /supplier-cor\.pdf/)
	await page.submit()
	assert.equal(page.calls.filter(call => call.task === "create").length, 1)
	assert.equal(page.calls.find(call => call.task === "update").input.id, 42)
	assert.equal(page.calls.filter(call => call.task === "upload").length, 2)
	assert.equal(page.dialog().props.open, false)
})

test("JSON failure keeps the draft and selected file without attempting upload", async () => {
	const page = mount({
		create: async () => {
			throw new Error("Supplier name already exists")
		},
	})
	page.create()
	page.set("Registered Business Name", "Duplicate")
	page.selectFile(file())
	await page.submit()
	assert.equal(page.dialog().props.open, true)
	assert.match(text(page.dialog()), /Supplier name already exists/)
	assert.match(text(page.dialog()), /supplier-cor\.pdf/)
	assert.deepEqual(
		page.calls.map(call => call.task),
		["create"]
	)
})

test("saving cannot duplicate submissions, dismiss the modal, or change the draft during upload", async () => {
	const saved = deferred(),
		uploaded = deferred()
	const page = mount({ create: () => saved.promise, upload: () => uploaded.promise })
	page.create()
	page.set("Registered Business Name", "Pending")
	page.selectFile(file())
	const first = page.submit()
	await page.submit()
	assert.equal(page.calls.filter(call => call.task === "create").length, 1)
	assert.equal(nodes(page.dialog()).find(node => node.type === "fieldset").props.disabled, true)
	assert.equal(page.button("Saving...").props.disabled, true)
	let cancelled = false
	page.dialog().props.onOpenChange(false, {
		cancel() {
			cancelled = true
		},
	})
	assert.equal(cancelled, true)
	page.set("Registered Business Name", "Changed during save")
	assert.equal(page.field("Registered Business Name").props.value, "Pending")
	saved.resolve({ id: 77, name: "Pending" })
	for (let index = 0; index < 10; index++) await Promise.resolve()
	assert.equal(page.calls.filter(call => call.task === "upload").length, 1)
	assert.equal(page.button("Saving...").props.disabled, true)
	uploaded.resolve({ id: 77, ...documentMetadata("supplier-cor.pdf") })
	await first
	assert.equal(page.dialog().props.open, false)
})

test("picker and drop reject unsupported, oversized, empty or multiple documents without losing a valid choice", () => {
	const page = mount()
	page.create()
	page.selectFile(file())
	for (const [selected, reason] of [
		[file("malware.exe", "application/octet-stream"), /PDF, JPG, or PNG/],
		[file("empty.pdf", "application/pdf", ""), /empty/],
		[{ name: "big.pdf", type: "application/pdf", size: 5 * 1024 * 1024 + 1 }, /5 MB/],
	]) {
		page.selectFile(selected)
		assert.match(text(page.dialog()), reason)
		assert.match(text(page.dialog()), /supplier-cor\.pdf/)
	}
	page.drop([file(), file("second.pdf")])
	assert.match(text(page.dialog()), /one BIR registration document/)
	assert.equal(page.calls.length, 0)
})

test("upload adapter sends one multipart file without overriding its boundary and reports the actual API reason", async () => {
	const requests = [],
		invalidations = []
	let fail = false
	const api = load(
		apiPath,
		{
			"@tanstack/react-query": {
				useMutation: options => options,
				useQuery() {},
				useQueryClient: () => ({ invalidateQueries: async input => invalidations.push(input) }),
			},
			"@/core/lib/api-error": errors,
			"@/services/orpc/client": {
				orpc: { suppliers: { list: { key: () => ["list"] }, get: { key: () => ["get"] } } },
			},
		},
		{
			fetch: async (url, options) => {
				requests.push({ url, options })
				return fail
					? {
							ok: false,
							json: async () => ({
								error: { message: "Only PDF and image documents are accepted" },
							}),
						}
					: { ok: true, json: async () => ({ id: 42, ...documentMetadata("supplier-cor.pdf") }) }
			},
		}
	)
	const selected = file(),
		mutation = api.useUploadSupplierBir2303Mutation()
	await mutation.mutationFn({ id: 42, file: selected })
	await mutation.onSuccess()
	assert.equal(requests[0].url, "/api/v1/suppliers/42/bir2303")
	assert.equal(requests[0].options.method, "POST")
	assert.equal(requests[0].options.credentials, "include")
	assert.equal(requests[0].options.headers, undefined)
	assert.deepEqual(Array.from(requests[0].options.body.keys()), ["file"])
	assert.equal(requests[0].options.body.get("file"), selected)
	assert.deepEqual(plain(invalidations), [{ queryKey: ["list"] }, { queryKey: ["get"] }])
	fail = true
	await assert.rejects(
		api.uploadSupplierBir2303({ id: 42, file: selected }),
		/Only PDF and image documents are accepted/
	)
})
