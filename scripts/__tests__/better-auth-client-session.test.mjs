import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"
import { pathToFileURL } from "node:url"

const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url))
const { createAuthClient } = await import(pathToFileURL(webRequire.resolve("better-auth/react")))
const verifiedSession = {
	user: { id: "synthetic-user", name: "Example User", email: "user@example.test" },
	session: {
		id: "synthetic-session",
		userId: "synthetic-user",
		expiresAt: "2030-01-01T00:00:00.000Z",
	},
}
const response = (data, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { "content-type": "application/json" },
	})

function fixture() {
	const calls = []
	let fetchImpl = async () => response(verifiedSession)
	// This is the installed React client's real Nanostore, shared by useSession().
	// Explicit refetches avoid timers, browser globals, a React renderer, or a real backend.
	const client = createAuthClient({
		baseURL: "https://accounting.example.test/api/v1/auth",
		fetchOptions: {
			customFetchImpl: async (url, options) => {
				calls.push({ ...options, url: String(url) })
				return fetchImpl(url, options)
			},
		},
	})
	const session = client.$store.atoms.session
	return {
		calls,
		session,
		respondWith(impl) {
			fetchImpl = impl
		},
		refetch: () => session.value.refetch(),
	}
}

test("the installed Better Auth React session store retains its verified user through HTTP and network outages", async () => {
	const f = fixture()
	await f.refetch()
	const verified = f.session.value.data
	assert.equal(verified.user.id, verifiedSession.user.id)
	assert.equal(f.session.value.isPending, false)
	for (const fetchImpl of [
		async () => response({ message: "Temporarily unavailable" }, 503),
		async () => {
			throw new TypeError("Synthetic network failure")
		},
	]) {
		f.respondWith(fetchImpl)
		await f.refetch()
		assert.equal(f.session.value.data, verified)
		assert.ok(f.session.value.error)
		assert.equal(f.session.value.isPending, false)
		assert.equal(f.session.value.isRefetching, false)
	}
	f.respondWith(async () => response(verifiedSession))
	await f.refetch()
	assert.deepEqual(f.session.value.data, verified)
	assert.equal(f.session.value.error, null)
	assert.equal(f.calls.length, 4)
	assert.ok(f.calls.every(call => call.url.endsWith("/get-session") && call.method === "GET"))
})

test("an installed-client renewal POST failure retains the verified user instead of clearing the main provider's store", async () => {
	const f = fixture()
	await f.refetch()
	const verified = f.session.value.data
	f.respondWith(async (_url, options) =>
		options.method === "POST"
			? response({ message: "Temporarily unavailable" }, 503)
			: response({ ...verifiedSession, needsRefresh: true })
	)
	await f.refetch()
	assert.equal(f.session.value.data, verified)
	assert.equal(f.session.value.error.status, 503)
	assert.equal(f.session.value.isPending, false)
	assert.deepEqual(
		f.calls.map(call => call.method),
		["GET", "GET", "POST"]
	)
})

for (const [name, missingResponse] of [
	["confirmed 401", () => response({ message: "Session expired" }, 401)],
	["successful null session", () => response(null)],
	["successful explicitly empty session", () => response({ session: null, user: null })],
]) {
	test(`the installed Better Auth React session store clears the user after ${name}`, async () => {
		const f = fixture()
		await f.refetch()
		assert.equal(f.session.value.data.user.id, verifiedSession.user.id)
		f.respondWith(async () => missingResponse())
		await f.refetch()
		assert.equal(f.session.value.data, null)
		assert.equal(f.session.value.isPending, false)
		assert.equal(f.session.value.isRefetching, false)
		assert.equal(f.calls.length, 2)
	})
}
