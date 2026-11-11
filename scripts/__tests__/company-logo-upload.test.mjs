import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			Error,
			File,
			FormData,
			module,
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected company logo import: ${name}`)
				return imports[name]
			},
			...globals,
		}
	)
	return module.exports
}

const errors = load("apps/web/core/lib/api-error.ts")
const imageBytes = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)
const image = () => new File([imageBytes], "company-logo.png", { type: "image/png" })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const uploadedUrl = "/upload/file?key=companies%2Fprivate-company%2Fprofile%2Flogo.png"

function fixture(responses) {
	const requests = []
	const waiting = []
	const api = load(
		"apps/web/features/company-profile/api/upload-company-logo.ts",
		{
			"@/core/lib/api-error": errors,
			"@/core/lib/utils": { getApiUrl: () => "/api/v1" },
		},
		{
			fetch: async (url, init) => {
				requests.push({ url, ...init })
				for (const item of waiting) if (requests.length >= item.count) item.resolve()
				if (!responses.length) throw new Error("Unexpected logo upload request")
				return await responses.shift()
			},
		}
	)
	return {
		...api,
		requests,
		waitForRequest: count =>
			requests.length >= count
				? Promise.resolve()
				: new Promise(resolve => waiting.push({ count, resolve })),
	}
}

test("company logo upload waits for authenticated preparation before sending the selected file", async () => {
	let finishPreparation
	const preparation = new Promise(resolve => {
		finishPreparation = resolve
	})
	const { uploadCompanyLogo, requests, waitForRequest } = fixture([
		preparation,
		json({ url: uploadedUrl }),
	])
	const file = image()
	const result = uploadCompanyLogo(file)
	await waitForRequest(1)
	assert.equal(requests.length, 1, "no file request is sent while preparation is pending")
	assert.equal(requests[0].url, "/api/v1/setup/prepare-company-logo-upload")
	assert.equal(requests[0].method, "POST")
	assert.equal(requests[0].credentials, "include")
	assert.equal(requests[0].headers["Content-Type"], "application/json")
	assert.deepEqual(JSON.parse(requests[0].body), {}, "the server chooses the caller's company")

	finishPreparation(json({ ok: true, companyId: "private-company" }))
	assert.equal(await result, uploadedUrl)
	assert.equal(requests.length, 2)
	const upload = requests[1]
	assert.equal(upload.url, "/api/v1/upload/single?folder=profile")
	assert.equal(upload.method, "POST")
	assert.equal(upload.credentials, "include")
	assert.equal(upload.headers, undefined, "the browser must set the multipart boundary")
	assert.ok(upload.body instanceof FormData)
	assert.deepEqual([...upload.body.keys()], ["file"], "no company ID or other field is submitted")
	const part = upload.body.get("file")
	assert.equal(part.name, file.name)
	assert.equal(part.type, file.type)
	assert.deepEqual(new Uint8Array(await part.arrayBuffer()), imageBytes)
})

for (const [bytes, extension, mime] of [
	[Uint8Array.of(...imageBytes, 11, 22, 33), "png", "image/png"],
	[Uint8Array.of(255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 2), "jpg", "image/jpeg"],
	[
		Uint8Array.of(82, 73, 70, 70, 12, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32),
		"webp",
		"image/webp",
	],
]) {
	for (const declaredType of ["", "application/octet-stream", "image/gif"]) {
		test(`${mime} bytes normalize ${declaredType || "missing"} metadata without changing the image`, async () => {
			const { uploadCompanyLogo, requests } = fixture([
				json({ ok: true }),
				json({ url: uploadedUrl }),
			])
			const file = new File([bytes], "ロゴ-é-公司-image.GIF", { type: declaredType })
			assert.equal(await uploadCompanyLogo(file), uploadedUrl)
			const part = requests[1].body.get("file")
			assert.equal(part.name, `company-logo.${extension}`)
			assert.equal(part.type, mime)
			assert.deepEqual(new Uint8Array(await part.arrayBuffer()), bytes)
			assert.equal(
				file.name,
				"ロゴ-é-公司-image.GIF",
				"normalization cannot mutate the selected file"
			)
		})
	}
}

for (const [label, bytes] of [
	["SVG", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
	["GIF", new TextEncoder().encode("GIF89a-not-a-logo")],
	["PDF", new TextEncoder().encode("%PDF-1.7-not-a-logo")],
	["TIFF", Uint8Array.of(73, 73, 42, 0, 8, 0, 0, 0)],
	["HEIC", new TextEncoder().encode("0000ftypheic")],
	["truncated PNG", imageBytes.slice(0, 7)],
]) {
	test(`claimed PNG containing ${label} is rejected before company preparation or upload`, async () => {
		const { uploadCompanyLogo, requests } = fixture([])
		await assert.rejects(uploadCompanyLogo(new File([bytes], "logo.png", { type: "image/png" })), {
			message: /PNG.*JPG.*WebP/i,
		})
		assert.deepEqual(requests, [])
	})
}

test("empty and oversized images are rejected before any company or storage request", async () => {
	for (const file of [
		new File([], "empty.png", { type: "image/png" }),
		new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }),
	]) {
		const { uploadCompanyLogo, requests } = fixture([])
		await assert.rejects(uploadCompanyLogo(file), { message: /empty|5 MB/i })
		assert.deepEqual(requests, [])
	}
})

test("a PNG at the 5 MB limit uploads without reading or replacing its full contents", async () => {
	const bytes = new Uint8Array(5 * 1024 * 1024)
	bytes.set(imageBytes)
	bytes[bytes.length - 1] = 217
	const { uploadCompanyLogo, requests } = fixture([json({ ok: true }), json({ url: uploadedUrl })])
	const file = new File([bytes], "boundary.png", { type: "image/png" })
	file.arrayBuffer = async () => {
		throw new Error("Validation should inspect only the file header")
	}
	await uploadCompanyLogo(file)
	assert.deepEqual(new Uint8Array(await requests[1].body.get("file").arrayBuffer()), bytes)
})

test("an unreadable image header gives a safe local error without provisioning a company", async () => {
	const { uploadCompanyLogo, requests } = fixture([])
	const file = image()
	file.slice = () => ({
		arrayBuffer: async () => {
			throw new Error("private local file read failure")
		},
	})
	await assert.rejects(uploadCompanyLogo(file), {
		message: "Unable to read this image. Please choose it again.",
	})
	assert.deepEqual(requests, [])
})

test("an existing template uploads to its purpose without requiring company-admin preparation", async () => {
	const { uploadCompanyLogo, requests } = fixture([json({ url: uploadedUrl })])
	assert.equal(
		await uploadCompanyLogo(image(), { folder: "receipt-template-logos", prepareCompany: false }),
		uploadedUrl
	)
	assert.equal(requests.length, 1)
	assert.equal(requests[0].url, "/api/v1/upload/single?folder=receipt-template-logos")
	assert.equal(requests[0].credentials, "include")
	assert.equal(requests[0].headers, undefined)
	assert.deepEqual([...requests[0].body.keys()], ["file"])
})

test("a template without a company prepares before uploading to the template logo purpose", async () => {
	const { uploadCompanyLogo, requests } = fixture([json({ ok: true }), json({ url: uploadedUrl })])
	await uploadCompanyLogo(image(), { folder: "receipt-template-logos", prepareCompany: true })
	assert.deepEqual(
		requests.map(request => [request.url, request.method, request.credentials]),
		[
			["/api/v1/setup/prepare-company-logo-upload", "POST", "include"],
			["/api/v1/upload/single?folder=receipt-template-logos", "POST", "include"],
		]
	)
})

test("a rejected preparation exposes the server reason and never sends a file", async () => {
	const { uploadCompanyLogo, requests } = fixture([
		json(
			{
				success: false,
				error: {
					code: "ForbiddenException",
					message: "Company administrator access is required for Company Profile.",
				},
			},
			403
		),
	])
	await assert.rejects(uploadCompanyLogo(image()), {
		message: "Company administrator access is required for Company Profile.",
	})
	assert.equal(requests.length, 1)
})

test("a rejected upload exposes its nested server reason", async () => {
	const { uploadCompanyLogo, requests } = fixture([
		json({ ok: true, companyId: "private-company" }),
		json(
			{ success: false, error: { code: "ForbiddenException", message: "File access denied" } },
			403
		),
	])
	await assert.rejects(uploadCompanyLogo(image()), { message: "File access denied" })
	assert.equal(requests.length, 2)
})

for (const payload of [{}, { url: "" }, { url: "   " }, { url: 42 }, null]) {
	test(`an invalid successful upload response is rejected: ${JSON.stringify(payload)}`, async () => {
		const { uploadCompanyLogo } = fixture([
			json({ ok: true, companyId: "private-company" }),
			json(payload),
		])
		await assert.rejects(uploadCompanyLogo(image()), {
			message: "The logo upload response did not include an image. Please try again.",
		})
	})
}

test("a non-JSON preparation failure uses a readable fallback without sending the file", async () => {
	const { uploadCompanyLogo, requests } = fixture([
		new Response("<html>private proxy response</html>", { status: 502 }),
	])
	await assert.rejects(uploadCompanyLogo(image()), {
		message: "Unable to prepare your company logo upload. Please try again.",
	})
	assert.equal(requests.length, 1)
})

test("a non-JSON upload failure uses a readable fallback", async () => {
	const { uploadCompanyLogo } = fixture([
		json({ ok: true, companyId: "private-company" }),
		new Response("<html>private proxy response</html>", { status: 502 }),
	])
	await assert.rejects(uploadCompanyLogo(image()), {
		message: "Logo upload failed. Please try again.",
	})
})

test("generic server failures use safe preparation and upload messages", async () => {
	for (const prepare of [true, false]) {
		const { uploadCompanyLogo, requests } = fixture([
			json({ message: "Internal server error", stack: "/private/server/stack" }, 500),
		])
		await assert.rejects(uploadCompanyLogo(image(), { prepareCompany: prepare }), {
			message: prepare
				? "Unable to prepare your company logo upload. Please try again."
				: "Logo upload failed. Please try again.",
		})
		assert.equal(requests.length, 1)
	}
})

function nodes(tree) {
	if (Array.isArray(tree)) return tree.flatMap(nodes)
	if (!tree || typeof tree !== "object") return []
	return [tree, ...nodes(tree.props?.children)]
}
function componentFixture(upload) {
	const states = [],
		busy = [],
		changes = [],
		files = []
	let cursor = 0,
		value = "/saved-company-logo.png",
		tree,
		finish
	const jsx = (type, props) => ({ type, props })
	const { CompanyLogoUpload } = load(
		"apps/web/app/(site)/(workspace)/accounting/components/company-logo-upload.tsx",
		{
			"react": {
				useState(initial) {
					const key = cursor++
					if (!(key in states)) states[key] = initial
					return [states[key], next => (states[key] = next)]
				},
			},
			"react/jsx-runtime": { jsx, jsxs: jsx },
			"@/core/components/ui/button": { Button: "Button" },
			"@/core/components/ui/input": { Input: "Input" },
			"@/features/company-profile/api/upload-company-logo": {
				uploadCompanyLogo: async file => {
					files.push(file)
					return upload(file)
				},
			},
		}
	)
	function render() {
		cursor = 0
		tree = CompanyLogoUpload({
			id: "company-logo",
			value,
			name: "Example Company",
			onChange: next => {
				changes.push(next)
				value = next
			},
			onBusyChange: next => {
				busy.push(next)
				if (!next) finish?.()
			},
		})
		return tree
	}
	render()
	return {
		busy,
		changes,
		files,
		render,
		input: () => nodes(tree).find(node => node.type === "Input"),
		begin(file) {
			const finished = new Promise(resolve => {
				finish = resolve
			})
			const target = { files: [file], value: "selected-file" }
			this.input().props.onChange({ target })
			assert.equal(target.value, "", "the same selection remains available for retry")
			render()
			return finished
		},
	}
}

test("the Company Profile picker delegates metadata validation, retains its logo on failure, and releases busy state for retry", async () => {
	let rejectUpload,
		resolveRetry,
		attempt = 0
	const fixture = componentFixture(
		() =>
			new Promise((resolve, reject) => {
				if (++attempt === 1) rejectUpload = reject
				else resolveRetry = resolve
			})
	)
	const file = new File([imageBytes], "会社ロゴ.unknown")
	let completed = fixture.begin(file)
	assert.equal(fixture.files[0], file, "the shared helper validates valid bytes with missing MIME")
	assert.equal(fixture.input().props.disabled, true)
	assert.equal(fixture.input().props.accept, "image/png,image/jpeg,image/webp")
	assert.equal(
		nodes(fixture.render()).find(node => node.type === "img").props.src,
		"/saved-company-logo.png"
	)
	rejectUpload(new Error("Logo upload failed. Please try again."))
	await completed
	fixture.render()
	assert.deepEqual(fixture.busy, [true, false])
	assert.equal(fixture.input().props.disabled, undefined)
	assert.deepEqual(fixture.changes, [])
	assert.ok(nodes(fixture.render()).some(node => node.props?.role === "alert"))
	assert.equal(
		nodes(fixture.render()).find(node => node.type === "img").props.src,
		"/saved-company-logo.png"
	)
	completed = fixture.begin(file)
	assert.equal(fixture.input().props.disabled, true)
	resolveRetry(uploadedUrl)
	await completed
	fixture.render()
	assert.deepEqual(fixture.busy, [true, false, true, false])
	assert.deepEqual(fixture.changes, [uploadedUrl])
	assert.equal(nodes(fixture.render()).find(node => node.type === "img").props.src, uploadedUrl)
	assert.equal(
		nodes(fixture.render()).some(node => node.props?.role === "alert"),
		false
	)
})
