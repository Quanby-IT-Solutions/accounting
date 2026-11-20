import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const settle = async () => {
	for (let i = 0; i < 30; i++) await Promise.resolve()
}
const deferred = () => {
	let resolve
	const promise = new Promise(done => {
		resolve = done
	})
	return { promise, resolve }
}
const preview = {
	kind: "sales-invoice",
	id: 5,
	reference: "000005",
	companyId: "client-a",
	companyName: "Client A",
	token: "a".repeat(64),
	summary: [
		{ label: "Invoices", count: 1 },
		{ label: "Linked receipts", count: 2 },
		{ label: "Journal entries", count: 3 },
	],
	warnings: ["The linked receipts and ledger amounts will be removed."],
}
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object" || (value.type === "Dialog" && !value.props.open))
		return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}
function fixture({
	allowed = true,
	result = preview,
	failure,
	request,
	user = { id: "admin-a", companyId: "client-a" },
} = {}) {
	const slots = [],
		dependencies = [],
		cleanups = [],
		requests = [],
		notices = [],
		queries = []
	let index = 0,
		effectIndex = 0,
		effects = [],
		tree,
		invalidations = 0,
		notifications = 0,
		deletions = 0,
		permission = allowed
	const session = { user }
	const timers = new Map()
	let timerId = 0
	const hooks = {
		useState(initial) {
			const key = index++
			if (!(key in slots)) slots[key] = typeof initial === "function" ? initial() : initial
			return [
				slots[key],
				value => {
					slots[key] = typeof value === "function" ? value(slots[key]) : value
				},
			]
		},
		useRef(initial) {
			const key = index++
			if (!(key in slots)) slots[key] = { current: initial }
			return slots[key]
		},
		useId: () => "override-field",
		useEffect(callback, next) {
			const key = effectIndex++
			if (!dependencies[key] || next.some((value, i) => value !== dependencies[key][i])) {
				dependencies[key] = next
				effects.push(() => {
					cleanups[key]?.()
					cleanups[key] = callback()
				})
			}
		},
	}
	const imports = {
		"react": hooks,
		"react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
		"@tanstack/react-query": {
			useQuery(options) {
				queries.push(options)
				return { data: options.enabled ? permission : undefined }
			},
			useQueryClient: () => ({ invalidateQueries: async () => invalidations++ }),
		},
		"sonner": {
			toast: {
				success: message => notices.push(["success", message]),
				error: message => notices.push(["error", message]),
			},
		},
		"@/services/better-auth/auth-client": {
			authClient: { useSession: () => ({ data: session, isPending: false }) },
		},
		"@/core/lib/utils": { getApiUrl: () => "/api/v1" },
		"@/core/lib/api-error": { getApiErrorMessage: (data, fallback) => data?.message ?? fallback },
		"@/services/realtime/workspace-events": { notifyWorkspaceRefresh: () => notifications++ },
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/core/components/accounting/override-delete-button.tsx"),
				"utf8"
			),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			AbortController,
			setTimeout(callback, delay) {
				const id = ++timerId
				timers.set(id, { callback, delay })
				return id
			},
			clearTimeout: id => timers.delete(id),
			Error,
			console,
			async fetch(url, options) {
				const call = {
					url,
					method: options.method,
					credentials: options.credentials,
					body: options.body ? JSON.parse(options.body) : undefined,
					signal: options.signal,
				}
				requests.push(call)
				if (request) return request(call)
				if (failure) return { ok: false, json: async () => ({ message: failure }) }
				return {
					ok: true,
					json: async () =>
						url.endsWith("access")
							? { allowed: true, companyId: session.user.companyId }
							: url.endsWith("preview")
								? result
								: { deleted: true, reference: preview.reference, summary: preview.summary },
				}
			},
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				if (name.startsWith("@/core/components/ui/")) return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected override delete import ${name}`)
			},
		}
	)
	const props = { kind: "sales-invoice", id: 5, reference: "000005", onDeleted: () => deletions++ }
	const render = () => {
		index = effectIndex = 0
		tree = module.exports.OverrideDeleteButton(props)
		for (const effect of effects.splice(0)) effect()
		return tree
	}
	const f = {
		render,
		requests,
		notices,
		queries,
		timers,
		timeout(delay) {
			const timer = [...timers.values()].find(timer => timer.delay === delay)
			assert.ok(timer, `a bounded ${delay}ms request timer must exist`)
			timer.callback()
		},
		props,
		session,
		permission(value) {
			permission = value
		},
		unmount() {
			cleanups.forEach(cleanup => cleanup?.())
		},
		text: () => text(tree),
		dialog: () => nodes(tree).find(node => node.type === "Dialog"),
		button(label, within = tree) {
			return nodes(within).find(node => node.type === "Button" && text(node) === label)
		},
		change(suffix, value) {
			const input = nodes(tree).find(node => node.props?.id === `override-field-${suffix}`)
			assert.ok(input)
			input.props.onChange({ target: { value } })
			render()
		},
		async open() {
			f.button("Override delete").props.onClick()
			await settle()
			render()
		},
		get invalidations() {
			return invalidations
		},
		get notifications() {
			return notifications
		},
		get deletions() {
			return deletions
		},
	}
	render()
	render()
	return f
}

test("override delete needs verified server permission and makes no preview or execute request while rendering", async () => {
	for (const allowed of [false, undefined, null, "true"]) {
		const f = fixture({ allowed })
		if (allowed === undefined) {
			f.permission(undefined)
			f.render()
		}
		assert.equal(f.button("Override delete"), undefined)
		assert.equal(f.requests.length, 0)
	}
	for (const user of [
		{ id: "viewer", companyId: "client-a", workspaceRole: "viewer" },
		{ id: "reader", companyId: "client-a", isReadOnlyWorkspace: true },
		{ id: "new-user", companyId: null },
	]) {
		const f = fixture({ user })
		assert.equal(f.button("Override delete"), undefined)
		assert.equal(f.queries.at(-1).enabled, false)
	}
	const f = fixture()
	assert.ok(f.button("Override delete"))
	assert.equal(f.requests.length, 0)
	assert.deepEqual(JSON.parse(JSON.stringify(f.queries.at(-1).queryKey)), [
		"accounting-override-delete-access",
		"admin-a",
		"client-a",
	])
	assert.equal(await f.queries.at(-1).queryFn({ signal: new AbortController().signal }), true)
	assert.equal(f.requests[0].method, "GET")
	assert.equal(f.requests[0].url, "/api/v1/accounting/override-delete/access")
})

test("preview is explicit and displays every linked impact before typed confirmation and reason", async () => {
	const f = fixture()
	await f.open()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].url, "/api/v1/accounting/override-delete/preview")
	assert.deepEqual(JSON.parse(JSON.stringify(f.requests[0].body)), { kind: "sales-invoice", id: 5 })
	assert.match(f.text(), /Invoices1Linked receipts2Journal entries3/)
	assert.match(f.text(), /linked receipts and ledger amounts/)
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, true)
	f.change("confirmation", "000005")
	f.change("reason", "short")
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, true)
	f.button("Override delete", f.dialog()).props.onClick()
	await settle()
	assert.equal(f.requests.length, 1)
	f.change("reason", "The client entered the same invoice twice.")
	f.change("confirmation", "000006")
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, true)
	f.change("confirmation", " 000005 ")
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, false)
	f.button("Override delete", f.dialog()).props.onClick()
	await settle()
	f.render()
	assert.equal(f.requests.length, 2)
	assert.deepEqual(JSON.parse(JSON.stringify(f.requests[1].body)), {
		kind: "sales-invoice",
		id: 5,
		token: preview.token,
		confirmation: "000005",
		reason: "The client entered the same invoice twice.",
	})
	assert.equal(f.invalidations, 1)
	assert.equal(f.notifications, 1)
	assert.equal(f.deletions, 1)
	assert.equal(f.dialog(), undefined)
})

test("generated book or ledger targets confirm the authoritative root record reference", async () => {
	const f = fixture({
		result: { ...preview, kind: "book-entry", reference: "INVOICE-ROOT-9", id: 81 },
	})
	f.props.kind = "book-entry"
	f.props.id = 81
	f.props.reference = "BOOK-81"
	f.render()
	f.render()
	await f.open()
	f.change("reason", "This source invoice was entered twice.")
	f.change("confirmation", "BOOK-81")
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, true)
	f.change("confirmation", "INVOICE-ROOT-9")
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, false)
})

for (const mismatch of [
	{ companyId: "other-company" },
	{ kind: "receipt" },
	{ id: 6 },
	{ token: "" },
	{ token: "a".repeat(63) },
	{ token: "g".repeat(64) },
	{ summary: [{ label: "Records", count: -1 }] },
])
	test(`unverified preview cannot enable execution: ${JSON.stringify(mismatch)}`, async () => {
		const f = fixture({ result: { ...preview, ...mismatch } })
		await f.open()
		assert.match(f.text(), /could not be verified/)
		assert.equal(f.button("Override delete", f.dialog()), undefined)
		assert.ok(f.button("Review again", f.dialog()))
		assert.equal(f.requests.length, 1)
	})

test("cancelling a pending preview aborts its read and ignores the late response", async () => {
	const waiting = deferred()
	const f = fixture({ request: () => waiting.promise })
	f.button("Override delete").props.onClick()
	f.render()
	assert.match(f.text(), /Reviewing linked records/)
	f.button("Cancel", f.dialog()).props.onClick()
	f.render()
	assert.equal(f.requests[0].signal.aborted, true)
	waiting.resolve({ ok: true, json: async () => preview })
	await settle()
	f.render()
	assert.equal(f.dialog(), undefined)
	assert.equal(f.requests.length, 1)
})

test("pending execution deduplicates clicks and prevents modal dismissal", async () => {
	const waiting = deferred()
	const f = fixture({
		request: call =>
			call.url.endsWith("preview")
				? Promise.resolve({ ok: true, json: async () => preview })
				: waiting.promise,
	})
	await f.open()
	f.change("reason", "Mistaken duplicate invoice entry")
	f.change("confirmation", "000005")
	const confirm = f.button("Override delete", f.dialog())
	confirm.props.onClick()
	confirm.props.onClick()
	f.render()
	assert.equal(f.requests.length, 2)
	assert.equal(f.button("Cancel", f.dialog()).props.disabled, true)
	let cancelled = false
	f.dialog().props.onOpenChange(false, {
		cancel() {
			cancelled = true
		},
	})
	f.render()
	assert.equal(cancelled, true)
	assert.ok(f.dialog())
	assert.match(f.text(), /Deleting…/)
	waiting.resolve({ ok: true, json: async () => ({ deleted: true }) })
	await settle()
	f.render()
	assert.equal(f.requests.length, 2)
	assert.equal(f.dialog(), undefined)
})

test("a stale execute response requires another preview and fresh typed confirmation", async () => {
	let writes = 0
	const f = fixture({
		request: async call => {
			if (call.url.endsWith("preview")) return { ok: true, json: async () => preview }
			writes++
			return {
				ok: false,
				json: async () => ({ message: "The linked records changed. Review the deletion again." }),
			}
		},
	})
	await f.open()
	f.change("reason", "Mistaken duplicate invoice entry")
	f.change("confirmation", "000005")
	f.button("Override delete", f.dialog()).props.onClick()
	await settle()
	f.render()
	assert.match(f.text(), /linked records changed/)
	assert.equal(f.invalidations, 0)
	assert.equal(f.deletions, 0)
	assert.equal(f.button("Override delete", f.dialog()), undefined)
	f.button("Review again", f.dialog()).props.onClick()
	await settle()
	f.render()
	assert.equal(f.button("Override delete", f.dialog()).props.disabled, true)
	assert.equal(writes, 1)
})

test("changing workspace or unmounting aborts and discards the previous preview", async () => {
	for (const unmount of [false, true]) {
		const waiting = deferred()
		const f = fixture({ request: () => waiting.promise })
		f.button("Override delete").props.onClick()
		f.render()
		if (unmount) f.unmount()
		else {
			f.session.user.companyId = "client-b"
			f.permission(false)
			f.render()
			f.render()
		}
		waiting.resolve({ ok: true, json: async () => preview })
		await settle()
		if (!unmount) {
			f.render()
			assert.equal(f.dialog(), undefined)
		}
		assert.equal(f.requests[0].signal.aborted, true)
		assert.equal(f.requests.length, 1)
		assert.equal(f.invalidations, 0)
	}
})

for (const phase of ["preview", "execute"])
	test(`a stalled ${phase} request times out and releases the modal without retrying a delete`, async () => {
		const f = fixture({
			request: call => {
				if (phase === "execute" && call.url.endsWith("preview"))
					return Promise.resolve({ ok: true, json: async () => preview })
				return new Promise((_, reject) =>
					call.signal.addEventListener("abort", () => reject(new Error("Request aborted")), {
						once: true,
					})
				)
			},
		})
		if (phase === "execute") {
			await f.open()
			f.change("reason", "Mistaken duplicate invoice record")
			f.change("confirmation", "000005")
			f.button("Override delete", f.dialog()).props.onClick()
			f.render()
		} else {
			f.button("Override delete").props.onClick()
			f.render()
		}
		const before = f.requests.length
		f.timeout(phase === "execute" ? 60_000 : 30_000)
		await settle()
		f.render()
		assert.ok(f.dialog())
		assert.equal(f.button("Cancel", f.dialog()).props.disabled, false)
		assert.equal(f.requests.length, before)
		assert.equal(f.invalidations, 0)
		assert.equal(f.button("Override delete", f.dialog()), undefined)
		assert.ok(f.button("Review again", f.dialog()))
		assert.match(f.text(), /timed out/)
		if (phase === "execute")
			assert.match(f.text(), /Reload the workspace to check whether it completed/)
		assert.equal(f.timers.size, 0)
	})

test("a network failure during execute reports the unknown outcome and requires a fresh review", async () => {
	const f = fixture({
		request: async call => {
			if (call.url.endsWith("preview")) return { ok: true, json: async () => preview }
			throw new Error("Network disconnected")
		},
	})
	await f.open()
	f.change("reason", "Duplicate service invoice entered")
	f.change("confirmation", "000005")
	f.button("Override delete", f.dialog()).props.onClick()
	await settle()
	f.render()
	assert.match(f.text(), /Reload the workspace to check whether it completed/)
	assert.equal(f.button("Override delete", f.dialog()), undefined)
	assert.equal(f.requests.length, 2)
	assert.equal(f.invalidations, 0)
	assert.equal(f.timers.size, 0)
	assert.equal(f.requests[0].credentials, "include")
	assert.equal(f.requests[1].credentials, "include")
})
