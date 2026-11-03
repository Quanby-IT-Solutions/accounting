import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { once } from "node:events"
import { mkdtemp, readdir, realpath, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

import { LocalGenerationProvider } from "../../apps/backend/src/modules/s3/mirror-provider"
import { HttpLocalMirrorProvider } from "../../apps/backend/src/modules/storage-local/local-mirror-provider"
import { createLocalStorageServer } from "../../apps/backend/src/modules/storage-local/server"

test("real private HTTP service persists, reads and deletes bounded file generations", async () => {
	const root = await realpath(await mkdtemp(path.join(tmpdir(), "qcas-http-file-smoke-")))
	const token = "synthetic-http-integration-token-at-least-32-characters"
	const server = createLocalStorageServer({
		root,
		token,
		provider: new LocalGenerationProvider(root),
	})
	try {
		server.listen(0, "127.0.0.1")
		await once(server, "listening")
		const address = server.address()
		assert.ok(address && typeof address !== "string")
		const origin = `http://127.0.0.1:${address.port}`
		const client = new HttpLocalMirrorProvider(origin, token)
		const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		const record = {
			key: "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png",
			generation: "22222222-2222-4222-8222-222222222222",
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
			contentType: "image/png",
		}
		assert.equal((await fetch(`${origin}/ready`, { method: "HEAD" })).status, 200)
		assert.equal(
			(
				await fetch(`${origin}/v1/get`, {
					method: "POST",
					body: "private",
					headers: { authorization: "Bearer wrong" },
				})
			).status,
			401
		)
		await client.put(record, bytes, AbortSignal.timeout(2000))
		assert.deepEqual(await client.get(record, 8, AbortSignal.timeout(2000)), bytes)
		const directory = path.join(root, ".mirror", record.generation)
		const [name] = await readdir(directory)
		assert.match(name, /^[a-f0-9]{64}\.qafile$/)
		assert.equal((await stat(path.join(directory, name))).mode & 0o777, 0o600)
		await assert.rejects(() => client.get(record, 4, AbortSignal.timeout(2000)))
		await client.delete(record, AbortSignal.timeout(2000))
		await assert.rejects(() => client.get(record, 8, AbortSignal.timeout(2000)), {
			name: "NotFound",
		})
	} finally {
		server.closeAllConnections()
		await new Promise<void>(resolve => server.close(() => resolve()))
		await rm(root, { recursive: true, force: true })
	}
})
