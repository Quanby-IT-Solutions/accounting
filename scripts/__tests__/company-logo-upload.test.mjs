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
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			Error,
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
	const api = load(
		"apps/web/features/company-profile/api/upload-company-logo.ts",
		{
			"@/core/lib/api-error": errors,
			"@/core/lib/utils": { getApiUrl: () => "/api/v1" },
		},
		{
			fetch: async (url, init) => {
				requests.push({ url, ...init })
				if (!responses.length) throw new Error("Unexpected logo upload request")
				return await responses.shift()
			},
		}
	)
	return { ...api, requests }
}

test("company logo upload waits for authenticated preparation before sending the selected file", async () => {
	let finishPreparation
	const preparation = new Promise(resolve => {
		finishPreparation = resolve
	})
	const { uploadCompanyLogo, requests } = fixture([preparation, json({ url: uploadedUrl })])
	const file = image()
	const result = uploadCompanyLogo(file)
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
