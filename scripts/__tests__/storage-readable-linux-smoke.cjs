/* Run only in the isolated Node 22 Linux container described by the storage task. */
const assert = require("node:assert/strict")
const { createHash, randomUUID } = require("node:crypto")
const { once } = require("node:events")
const {
	chmod,
	chown,
	lstat,
	mkdir,
	readFile,
	readdir,
	rm,
	statfs,
	writeFile,
} = require("node:fs/promises")
const path = require("node:path")

const compiled = path.resolve(__dirname, "../../apps/backend/dist/modules")
const { LocalStorage } = require(path.join(compiled, "s3/local-storage.js"))
const { LocalGenerationProvider } = require(path.join(compiled, "s3/mirror-provider.js"))
const { HttpLocalMirrorProvider } = require(
	path.join(compiled, "storage-local/local-mirror-provider.js")
)
const { createConfiguredLocalProvider, checkReadableStorageReady } = require(
	path.join(compiled, "storage-local/local-provider-config.js")
)
const { createLocalStorageServer } = require(path.join(compiled, "storage-local/server.js"))
const { runReadableMigrationCommand } = require(
	path.join(compiled, "storage-local/migrate-readable-command.js")
)

const digest = bytes => createHash("sha256").update(bytes).digest("hex")
const signal = () => AbortSignal.timeout(10_000)
const root = "/testdata"
const source = path.join(root, "legacy")
const destination = path.join(root, "raw")
const markerPath = path.join(destination, ".qcas/migration-complete.json")

async function visibleFiles(directory) {
	const files = []
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		if (entry.name.startsWith(".")) continue
		assert.equal(entry.isSymbolicLink(), false)
		const filename = path.join(directory, entry.name)
		if (entry.isDirectory()) files.push(...(await visibleFiles(filename)))
		else {
			assert.equal(entry.isFile(), true)
			files.push(filename)
		}
	}
	return files
}

async function verifyMode(filename, mode, group = undefined) {
	const value = await lstat(filename)
	assert.equal(value.isSymbolicLink(), false)
	assert.equal(value.uid, 1001)
	assert.equal(value.mode & 0o777, mode)
	if (group !== undefined) assert.equal(value.gid, group)
	if (value.isFile()) assert.equal(value.nlink, 1)
}

async function metadata(record) {
	const filename = path.join(
		destination,
		".qcas",
		record.generation ?? "legacy",
		`${digest(record.key)}.json`
	)
	await verifyMode(filename, 0o600)
	const value = JSON.parse(await readFile(filename, "utf8"))
	assert.equal(value.key, record.key)
	assert.equal(value.generation, record.generation)
	assert.equal(value.sha256, record.sha256)
	assert.equal(value.size, record.size)
	assert.equal(value.contentType, record.contentType)
	assert.deepEqual(value.metadata, record.metadata)
	return value
}

async function rawFile(record, bytes) {
	const value = await metadata(record)
	const filename = path.join(destination, value.payload)
	assert.equal(path.relative(destination, filename).startsWith(".."), false)
	await verifyMode(filename, 0o640, 1000)
	await verifyMode(path.dirname(filename), 0o750, 1000)
	const saved = await readFile(filename)
	assert.deepEqual(saved, bytes)
	assert.equal(digest(saved), record.sha256)
	assert.equal(saved.subarray(0, 8).equals(Buffer.from("QAFILE1\n")), false)
	return filename
}

async function main() {
	assert.equal(process.platform, "linux")
	assert.equal(process.versions.node.split(".")[0], "22")
	assert.equal(process.getuid(), 1001)
	assert.equal(process.getgid(), 1001)
	assert.equal(process.getgroups().includes(1000), true)
	assert.equal((await statfs(root)).type, 0x01021994, "Use a disposable tmpfs at /testdata")
	await verifyMode(root, 0o750, 1000)
	assert.deepEqual(await readdir(root), [])
	for (const name of [
		"DATABASE_URL",
		"STORAGE_MIRROR_DATABASE_URL",
		"STORAGE_BACKUP_DATABASE_URL",
		"AWS_ACCESS_KEY_ID",
		"AWS_SECRET_ACCESS_KEY",
		"AWS_SESSION_TOKEN",
	])
		assert.equal(process.env[name], undefined, `Do not pass ${name} into this synthetic test`)
	const nativeFetch = globalThis.fetch
	globalThis.fetch = (input, options) => {
		const url = new URL(
			typeof input === "string" ? input : input instanceof URL ? input : input.url
		)
		assert.equal(url.hostname, "127.0.0.1", "Only loopback HTTP is permitted")
		return nativeFetch(input, options)
	}
	await mkdir(source, { mode: 0o700 })
	await mkdir(destination, { mode: 0o750 })
	await chown(destination, 1001, 1000)
	await chmod(destination, 0o750)
	const png = Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		Buffer.from("synthetic company logo"),
	])
	const pdf = Buffer.from("%PDF-1.7\nSynthetic invoice document\n%%EOF\n")
	const pdfNext = Buffer.from("%PDF-1.7\nSynthetic invoice next generation\n%%EOF\n")
	const legacy = {
		key: "profile/company-logo.png",
		generation: null,
		size: png.length,
		sha256: digest(png),
		contentType: "image/png",
		metadata: { originalName: "Company Logo.png", provenance: "synthetic Linux smoke" },
	}
	const invoice = {
		key: `documents/client-a/7/invoice/${randomUUID()}.pdf`,
		generation: randomUUID(),
		size: pdf.length,
		sha256: digest(pdf),
		contentType: "application/pdf",
		metadata: { originalName: "November Invoice.pdf" },
	}
	await new LocalStorage(source).put(png, legacy.key, legacy.contentType, legacy.metadata)
	await new LocalGenerationProvider(source).put(invoice, pdf, signal())
	await verifyMode(path.join(source, `${digest(legacy.key)}.qafile`), 0o600)
	await verifyMode(
		path.join(source, ".mirror", invoice.generation, `${digest(invoice.key)}.qafile`),
		0o600
	)
	const args = ["--source-root", source, "--destination-root", destination, "--group-id", "1000"]
	const preview = await runReadableMigrationCommand(args)
	assert.equal(preview.status, "preview")
	assert.equal(preview.fileCount, 2)
	assert.deepEqual(await readdir(destination), [])
	const migrated = await runReadableMigrationCommand([...args, "--execute"])
	assert.equal(migrated.status, "complete")
	assert.equal(migrated.fileCount, 2)
	assert.equal((await runReadableMigrationCommand([...args, "--verify-only"])).status, "verified")
	await rawFile(legacy, png)
	await rawFile(invoice, pdf)
	await verifyMode(path.join(destination, ".qcas"), 0o700)
	await verifyMode(markerPath, 0o600)
	// Only the synthetic old tmpfs folder is removed after its full migration verifies.
	await rm(source, { recursive: true })
	await assert.rejects(() => lstat(source), { code: "ENOENT" })
	const options = { root: destination, format: "readable-v1", readableGroupId: "1000" }
	const configured = await createConfiguredLocalProvider(options)
	const token = "synthetic-linux-smoke-token-longer-than-32-characters"
	const server = createLocalStorageServer({ root: destination, token, ...configured })
	let listeningWithoutMarker = false
	try {
		server.listen(0, "127.0.0.1")
		await once(server, "listening")
		const address = server.address()
		assert.ok(address && typeof address !== "string")
		const origin = `http://127.0.0.1:${address.port}`
		const client = new HttpLocalMirrorProvider(origin, token)
		assert.equal((await fetch(`${origin}/ready`, { method: "HEAD" })).status, 200)
		assert.deepEqual(await client.get(legacy, png.length, signal()), png)
		assert.deepEqual(await client.get(invoice, pdf.length, signal()), pdf)
		const next = {
			...invoice,
			generation: randomUUID(),
			size: pdfNext.length,
			sha256: digest(pdfNext),
			metadata: { originalName: "November Invoice v2.pdf" },
		}
		await client.put(next, pdfNext, signal())
		const nextRaw = await rawFile(next, pdfNext)
		assert.match(path.basename(nextRaw), /November Invoice v2.*\.pdf$/)
		const logo = {
			...legacy,
			key: `companies/client-a/profile/${randomUUID()}.png`,
			generation: randomUUID(),
			metadata: { originalName: "New Company Logo.png" },
		}
		await client.put(logo, png, signal())
		assert.match(path.basename(await rawFile(logo, png)), /New Company Logo.*\.png$/)
		await client.delete(invoice, signal())
		await assert.rejects(() => client.get(invoice, pdf.length, signal()), { name: "NotFound" })
		assert.deepEqual(await client.get(next, pdfNext.length, signal()), pdfNext)
		// A matching immutable generation can repair a corrupt regular local payload.
		await writeFile(nextRaw, "synthetic corruption")
		await assert.rejects(() => client.get(next, pdfNext.length, signal()))
		await client.put(next, pdfNext, signal())
		await rawFile(next, pdfNext)
		assert.deepEqual(await client.get(next, pdfNext.length, signal()), pdfNext)
		const destinationArgs = ["--destination-root", destination, "--group-id", "1000"]
		const verified = await runReadableMigrationCommand([...destinationArgs, "--verify-only"])
		assert.equal(verified.status, "verified")
		assert.equal(verified.fileCount, 3)
		assert.equal((await visibleFiles(destination)).length, 3)
		const marker = await readFile(markerPath)
		await rm(markerPath)
		await assert.rejects(() => checkReadableStorageReady(destination, 1000))
		await assert.rejects(async () => {
			const unsafe = await createConfiguredLocalProvider(options)
			const attempted = createLocalStorageServer({ root: destination, token, ...unsafe })
			try {
				attempted.listen(0, "127.0.0.1")
				await once(attempted, "listening")
				listeningWithoutMarker = true
			} finally {
				attempted.closeAllConnections()
				await new Promise(resolve => attempted.close(resolve))
			}
		})
		assert.equal(listeningWithoutMarker, false)
		assert.equal((await fetch(`${origin}/ready`, { method: "HEAD" })).status, 503)
		await assert.rejects(() => client.get(next, pdfNext.length, signal()))
		await assert.rejects(() => client.put(next, pdfNext, signal()))
		assert.equal((await visibleFiles(destination)).length, 3)
		await writeFile(markerPath, marker, { mode: 0o600 })
		assert.equal((await fetch(`${origin}/ready`, { method: "HEAD" })).status, 200)
		assert.equal(
			(await runReadableMigrationCommand([...destinationArgs, "--check-ready"])).status,
			"ready"
		)
		assert.equal(
			(await runReadableMigrationCommand([...destinationArgs, "--verify-only"])).fileCount,
			3
		)
		process.stdout.write(
			`${JSON.stringify({ status: "passed", platform: process.platform, uid: process.getuid(), gid: process.getgid(), browseGid: 1000, migratedFiles: 2, currentFiles: 3, verifiedAfterLegacyRemoval: true, httpRepairVerified: true, listeningWithoutMarker })}\n`
		)
	} finally {
		server.closeAllConnections()
		await new Promise(resolve => server.close(resolve))
		globalThis.fetch = nativeFetch
	}
}

main().catch(() => {
	process.stderr.write(
		`${JSON.stringify({ status: "failed", code: "SYNTHETIC_LINUX_STORAGE_SMOKE_FAILED" })}\n`
	)
	process.exitCode = 1
})
