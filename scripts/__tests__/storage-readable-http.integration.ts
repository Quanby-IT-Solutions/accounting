import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { once } from "node:events"
import {
	chmod,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	stat,
	writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

import { HttpLocalMirrorProvider } from "../../apps/backend/src/modules/storage-local/local-mirror-provider"
import { createConfiguredLocalProvider } from "../../apps/backend/src/modules/storage-local/local-provider-config"
import { createLocalStorageServer } from "../../apps/backend/src/modules/storage-local/server"

async function visibleFiles(root: string): Promise<string[]> {
	const result: string[] = []
	for (const entry of await readdir(root, { withFileTypes: true })) {
		if (entry.name.startsWith(".")) continue
		const filename = path.join(root, entry.name)
		if (entry.isDirectory()) result.push(...(await visibleFiles(filename)))
		else result.push(filename)
	}
	return result
}

test("live HTTP writes create browsable bytes and reads/deletes need no legacy uploads directory", async () => {
	const root = await realpath(await mkdtemp(path.join(tmpdir(), "qcas-readable-http-")))
	await chmod(root, 0o750)
	await mkdir(path.join(root, ".qcas"), { mode: 0o700 })
	const marker = path.join(root, ".qcas/migration-complete.json")
	const markerBytes = JSON.stringify({
		version: 1,
		format: "readable-v1",
		completedAt: new Date().toISOString(),
		fileCount: 0,
		sourceFingerprint: "0".repeat(64),
	})
	await writeFile(marker, markerBytes, { mode: 0o600 })
	const configured = await createConfiguredLocalProvider({
		root,
		format: "readable-v1",
		readableGroupId: String(process.getgid!()),
	})
	const token = "synthetic-readable-integration-token-at-least-32-characters"
	const server = createLocalStorageServer({ root, token, ...configured })
	try {
		server.listen(0, "127.0.0.1")
		await once(server, "listening")
		const address = server.address()
		assert.ok(address && typeof address !== "string")
		const origin = `http://127.0.0.1:${address.port}`
		const client = new HttpLocalMirrorProvider(origin, token)
		const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		const first = {
			key: "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png",
			generation: "22222222-2222-4222-8222-222222222222",
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
			contentType: "image/png",
			metadata: { originalname: "Company Logo.png" },
		}
		assert.equal((await fetch(`${origin}/ready`, { method: "HEAD" })).status, 200)
		await client.put(first, bytes, AbortSignal.timeout(5000))
		const [raw] = await visibleFiles(root)
		assert.ok(raw)
		assert.match(path.basename(raw), /Company.*Logo.*\.png$/i)
		assert.deepEqual(await readFile(raw), bytes)
		assert.equal((await stat(raw)).mode & 0o777, 0o640)
		assert.equal((await stat(raw)).gid, process.getgid!())
		assert.deepEqual(await client.get(first, bytes.length, AbortSignal.timeout(5000)), bytes)
		const nextBytes = Buffer.concat([bytes, Buffer.from("second generation")])
		const second = {
			...first,
			generation: "33333333-3333-4333-8333-333333333333",
			size: nextBytes.length,
			sha256: createHash("sha256").update(nextBytes).digest("hex"),
		}
		await client.put(second, nextBytes, AbortSignal.timeout(5000))
		await client.delete(first, AbortSignal.timeout(5000))
		await assert.rejects(() => client.get(first, bytes.length, AbortSignal.timeout(5000)), {
			name: "NotFound",
		})
		assert.deepEqual(
			await client.get(second, nextBytes.length, AbortSignal.timeout(5000)),
			nextBytes
		)
		assert.equal((await visibleFiles(root)).length, 1)
		await rm(marker)
		assert.equal((await fetch(`${origin}/ready`, { method: "HEAD" })).status, 503)
		await assert.rejects(() => client.put(first, bytes, AbortSignal.timeout(5000)))
		assert.equal((await visibleFiles(root)).length, 1)
		await writeFile(marker, markerBytes, { mode: 0o600 })
		assert.deepEqual(
			await client.get(second, nextBytes.length, AbortSignal.timeout(5000)),
			nextBytes
		)
	} finally {
		server.closeAllConnections()
		await new Promise<void>(resolve => server.close(() => resolve()))
		await rm(root, { recursive: true, force: true })
	}
})
