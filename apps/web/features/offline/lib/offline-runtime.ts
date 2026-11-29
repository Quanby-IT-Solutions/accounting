import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import type {
	OfflineContext,
	OfflineMutation,
	OfflineRuntime,
	OfflineSnapshot,
	OfflineState,
} from "./types"

// Keep this factory self-contained: /offline embeds the compiled function so its
// public shell can start without Next.js chunks, an API call, or a cached session.
export function offlineRuntimeFactory(
	formatReference: typeof formatOfflineInvoiceReference = formatOfflineInvoiceReference
): OfflineRuntime {
	const fetchOnline = window.fetch.bind(window)
	const listeners = new Set<(state: OfflineState) => void>()
	const channel =
		typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("qacctg-offline-v1")
	let context: OfflineContext | null = null
	let syncing = false
	let error: string | null = null
	let ready = false
	let generation = 0
	let pending = 0
	let failed = 0
	const dbReady = new Promise<IDBDatabase>((resolve, reject) => {
		if (!window.indexedDB)
			return reject(new Error("This browser does not support offline storage."))
		const request = indexedDB.open("qacctg-offline-v1", 1)
		request.onupgradeneeded = () => {
			for (const name of ["meta", "snapshots", "mutations"]) {
				if (!request.result.objectStoreNames.contains(name))
					request.result.createObjectStore(name, { keyPath: "key" })
			}
		}
		request.onsuccess = () => resolve(request.result)
		request.onerror = () =>
			reject(new Error("Offline storage could not be opened. Check browser storage settings."))
		request.onblocked = () =>
			reject(new Error("Close older accounting tabs to upgrade offline storage."))
	})

	async function store<T>(
		name: string,
		mode: IDBTransactionMode,
		action: (store: IDBObjectStore) => IDBRequest<T>
	): Promise<T> {
		const db = await dbReady
		return new Promise((resolve, reject) => {
			const tx = db.transaction(name, mode)
			const request = action(tx.objectStore(name))
			let result: T
			request.onsuccess = () => {
				result = request.result
			}
			tx.oncomplete = () => resolve(result)
			tx.onerror = tx.onabort = () =>
				reject(new Error("Offline changes could not be stored. Check available device storage."))
		})
	}

	function valid(value: OfflineContext | null): value is OfflineContext {
		return Boolean(
			value?.userId &&
			value.companyId &&
			Array.isArray(value.allowedRoutes) &&
			Date.parse(value.expiresAt) > Date.now()
		)
	}
	function rewriteStoredIds(value: unknown, ids: ReadonlyMap<string, string>): unknown {
		if (typeof value === "string") return ids.get(value) ?? value
		if (Array.isArray(value)) return value.map(item => rewriteStoredIds(item, ids))
		if (!value || typeof value !== "object") return value
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [key, rewriteStoredIds(item, ids)])
		)
	}
	function readServerId(body: unknown): string | null {
		if (!body || typeof body !== "object") return null
		const record = body as Record<string, unknown>
		if (typeof record.id === "string" || typeof record.id === "number") return String(record.id)
		for (const key of ["record", "invoice", "data"]) {
			const nested = record[key]
			if (nested && typeof nested === "object" && "id" in nested) {
				const id = (nested as { id?: unknown }).id
				if (typeof id === "string" || typeof id === "number") return String(id)
			}
		}
		return null
	}
	function scope() {
		return context ? `${context.userId}:${context.companyId}` : ""
	}
	function state(): OfflineState {
		return {
			context: valid(context) ? context : null,
			online: navigator.onLine,
			syncing,
			pending,
			failed,
			error,
			ready,
		}
	}
	function emit(broadcast = true) {
		for (const listener of listeners) listener(state())
		if (broadcast) channel?.postMessage({ type: "changed" })
	}
	async function all<T extends { scope: string }>(name: string): Promise<T[]> {
		if (!valid(context)) return []
		const current = scope()
		const rows = await store<T[]>(name, "readonly", store => store.getAll())
		return rows.filter(row => row.scope === current)
	}
	async function counts() {
		const currentScope = scope()
		const rows = (
			await store<OfflineMutation[]>("mutations", "readonly", store => store.getAll())
		).filter(row => row.scope === currentScope)
		pending = rows.filter(row => row.status === "pending").length
		failed = rows.filter(row => row.status === "failed").length
	}
	async function notify() {
		await counts()
		emit()
	}
	async function wipe() {
		const currentScope = scope()
		generation++
		context = null
		await store("meta", "readwrite", store => store.delete("context"))
		const meta = await store<{ key: string; scope?: string }[]>("meta", "readonly", store =>
			store.getAll()
		)
		for (const row of meta.filter(
			row => row.scope === currentScope && row.key.startsWith("query:")
		))
			await store("meta", "readwrite", store => store.delete(row.key))
		for (const name of ["snapshots", "mutations"]) {
			const rows = await store<{ key: string; scope: string }[]>(name, "readonly", store =>
				store.getAll()
			)
			for (const row of rows.filter(row => row.scope === currentScope))
				await store(name, "readwrite", store => store.delete(row.key))
		}
		pending = failed = 0
		emit()
	}
	async function request(path: string, init?: RequestInit) {
		const headers = new Headers(init?.headers)
		if (context?.userId && context.companyId) {
			headers.set("x-workspace-user-id", context.userId)
			headers.set("x-workspace-company-id", context.companyId)
		}
		return fetchOnline(path, {
			...init,
			headers,
			credentials: "include",
			cache: "no-store",
			signal: AbortSignal.timeout(15_000),
		})
	}
	async function verify() {
		const response = await request("/api/v1/offline/context")
		if (!response.ok) {
			if (response.status === 401 || response.status === 403) {
				generation++
				context = null
				await store("meta", "readwrite", store => store.delete("context"))
				await notify()
			}
			throw new Error(
				response.status === 401
					? "Sign in again before syncing offline drafts."
					: "Your account access must be checked online before syncing."
			)
		}
		const verified = (await response.json()) as OfflineContext
		if (!valid(verified))
			throw new Error("Offline access has expired. Open the accounting system online again.")
		if (
			!context ||
			verified.userId !== context.userId ||
			verified.companyId !== context.companyId
		) {
			generation++
			context = null
			await store("meta", "readwrite", store => store.delete("context"))
			await notify()
			throw new Error(
				"The signed-in account or company changed. Sign in with the original account to sync these drafts."
			)
		}
		context = verified
		await store("meta", "readwrite", store => store.put({ key: "context", value: verified }))
		return verified
	}

	// Only business reads are saved. Authentication, permissions, HTML and mutations
	// never enter the snapshot cache, and a denied response never falls back to data.
	function source(url: URL): { label: string; route: string } | null {
		const path = url.pathname
		if (path === "/api/v1/general-ledger/journal-entries")
			return ["general", "manual"].includes(url.searchParams.get("journalScope") ?? "")
				? { label: "General Journal", route: "/accounting/general-journal" }
				: { label: "Ledger Journal Entries", route: "/accounting/general-ledger" }
		const sources: [string, string, string][] = [
			[
				"/api/v1/products-services/inventory-listing",
				"Inventory Listing",
				"/accounting/inventory-listing",
			],
			["/api/v1/products-services", "Products and Services", "/accounting/products-services"],
			["/api/v1/customers", "Customers", "/accounting/customers"],
			[
				"/api/v1/sales-invoice-official-receipt/invoices",
				"Sales Invoices",
				"/accounting/sales-invoice",
			],
			["/api/v1/ap/supplier-invoices", "Purchase Invoices", "/accounting/accounts-payable"],
			["/api/v1/ap/purchase-orders", "Purchase Orders", "/accounting/purchase-orders"],
			["/api/v1/payments", "Payments", "/accounting/payments"],
			["/api/v1/trial-balance/runs", "Trial Balance", "/accounting/trial-balance"],
			[
				"/api/v1/financial-statements/runs",
				"Financial Statements",
				"/accounting/financial-statements",
			],
			["/api/v1/bir-reports", "BIR Form Sources", "/accounting/bir-forms"],
			["/api/v1/accounting-records/schedules", "Schedules", "/accounting/schedules"],
			[
				"/api/v1/accounting-records/backup-disaster-recovery",
				"Backup Plans",
				"/accounting/backup-disaster-recovery",
			],
		]
		if (path === "/api/v1/bir-forms") {
			const form = url.searchParams.get("formType")
			if (!form) return { label: "BIR Forms", route: "/accounting/bir-forms" }
			return { label: `BIR ${form}`, route: `/accounting/bir-forms/${form.toLowerCase()}` }
		}
		const item = sources.find(([endpoint]) => path === endpoint || path.startsWith(`${endpoint}/`))
		return item ? { label: item[1], route: item[2] } : null
	}
	function allowed(route: string) {
		return (
			valid(context) &&
			(context.allowedRoutes.includes(route) ||
				(route.startsWith("/accounting/bir-forms/") &&
					context.allowedRoutes.includes("/accounting/bir-forms")) ||
				(route === "/accounting/inventory-listing" &&
					context.allowedRoutes.includes("/accounting/products-services")) ||
				(route === "/accounting/purchase-orders" &&
					context.allowedRoutes.includes("/accounting/accounts-payable")) ||
				(route === "/accounting/payments" &&
					context.allowedRoutes.includes("/accounting/receipts")))
		)
	}
	async function snapshot(
		url: URL,
		response: Response,
		expectedScope: string,
		expectedGeneration: number
	) {
		const descriptor = source(url)
		if (
			!descriptor ||
			!allowed(descriptor.route) ||
			!response.ok ||
			!response.headers.get("content-type")?.includes("application/json")
		)
			return
		const text = await response.text()
		if (text.length > 3_000_000 || expectedScope !== scope() || expectedGeneration !== generation)
			return
		const data: unknown = JSON.parse(text)
		const localUrl = `${url.pathname}${url.search}`
		await store("snapshots", "readwrite", store =>
			store.put({
				key: `${expectedScope}:${localUrl}`,
				scope: expectedScope,
				url: localUrl,
				label: descriptor.label,
				data,
				savedAt: new Date().toISOString(),
			})
		)
		const rows = await all<OfflineSnapshot>("snapshots")
		for (const row of rows.sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(80)) {
			await store("snapshots", "readwrite", store => store.delete(row.key))
		}
		return true
	}

	let queueWrite:
		((url: URL, method: string, body: string | undefined) => Promise<Response | null>) | null = null
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), location.href)
		const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase()
		const watched = method === "GET" && url.origin === location.origin && source(url) !== null
		const currentScope = scope(),
			currentGeneration = generation
		const requestHeaders = new Headers(
			init?.headers ?? (input instanceof Request ? input.headers : undefined)
		)
		if (watched && valid(context)) {
			requestHeaders.set("x-workspace-user-id", context.userId)
			requestHeaders.set("x-workspace-company-id", context.companyId)
		}
		const rawBody = typeof init?.body === "string" ? init.body : undefined
		if (!navigator.onLine && queueWrite && (method === "POST" || method === "PUT")) {
			const queued = await queueWrite(url, method, rawBody).catch(() => null)
			if (queued) return queued
		}
		try {
			const response = await fetchOnline(
				input,
				watched ? { ...init, headers: requestHeaders } : init
			)
			if (watched && valid(context))
				void snapshot(url, response.clone(), currentScope, currentGeneration).catch(() => {
					error =
						"Some records could not be saved for offline viewing. Check device storage and refresh saved data."
					emit()
				})
			return response
		} catch (cause) {
			if (method === "GET" && watched && valid(context)) {
				const localUrl = `${url.pathname}${url.search}`
				const saved = (await all<OfflineSnapshot>("snapshots")).find(row => row.url === localUrl)
				if (saved)
					return new Response(JSON.stringify(saved.data), {
						status: 200,
						headers: {
							"Content-Type": "application/json",
							"X-QAcctg-Offline-Data": "1",
						},
					})
			}
			if (queueWrite && (method === "POST" || method === "PUT")) {
				const queued = await queueWrite(url, method, rawBody).catch(() => null)
				if (queued) return queued
			}
			throw cause
		}
	}

	const initialized = (async () => {
		try {
			const saved = await store<{ key: string; value: OfflineContext } | undefined>(
				"meta",
				"readonly",
				store => store.get("context")
			)
			context = saved?.value ?? null
			ready = true
			if (context && !valid(context))
				error = "Offline access expired. Open the app online with your account to continue."
			await counts()
		} catch (cause) {
			error = cause instanceof Error ? cause.message : "Offline storage is unavailable."
		}
		emit(false)
	})()

	const api: OfflineRuntime = {
		async suspend() {
			await initialized
			if (syncing)
				throw new Error("Wait for the current offline sync to finish before switching clients.")
			generation++
			context = null
			pending = failed = 0
			await store("meta", "readwrite", store => store.delete("context"))
			emit()
		},
		async activate(next) {
			await initialized
			if (!valid(next))
				throw new Error("A current online session is required to enable offline mode.")
			if (context && scope() !== `${next.userId}:${next.companyId}`) generation++
			context = next
			error = null
			await store("meta", "readwrite", store => store.put({ key: "context", value: next }))
			await notify()
		},
		async getState() {
			await initialized
			return state()
		},
		async listSnapshots() {
			await initialized
			return (await all<OfflineSnapshot>("snapshots"))
				.filter(row => {
					const descriptor = source(new URL(row.url, location.origin))
					return descriptor && allowed(descriptor.route)
				})
				.sort((a, b) => a.label.localeCompare(b.label) || b.savedAt.localeCompare(a.savedAt))
		},
		async listMutations() {
			await initialized
			return (await all<OfflineMutation>("mutations")).sort(
				(a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
			)
		},
		async enqueue(input) {
			await initialized
			if (!valid(context))
				throw new Error(
					"Open the accounting app online first to enable this device's offline workspace."
				)
			const route =
				input.kind === "sales-draft"
					? "/accounting/sales-invoice"
					: input.kind === "schedule"
						? "/accounting/schedules"
						: input.kind === "backup-plan"
							? "/accounting/backup-disaster-recovery"
							: ""
			if (!route || !allowed(route))
				throw new Error("This draft type is not available for your account.")
			if (
				!input.title.trim() ||
				!input.payload ||
				typeof input.payload !== "object" ||
				Array.isArray(input.payload)
			)
				throw new Error("A title and draft details are required.")
			if (JSON.stringify(input.payload).length > 128 * 1024)
				throw new Error("This draft is too large for offline storage.")
			if (input.payload.id)
				throw new Error(
					"Offline mode creates new drafts. Edit existing server records online to avoid overwriting changes."
				)
			const rows = await all<OfflineMutation>("mutations")
			if (rows.filter(row => row.status !== "synced").length >= 200)
				throw new Error("Sync or export pending drafts before adding more on this device.")
			if (input.dedupe) {
				const signature = JSON.stringify(input.payload)
				const existing = rows.find(
					row =>
						row.status !== "synced" &&
						row.kind === input.kind &&
						JSON.stringify(row.payload) === signature
				)
				if (existing) return existing
			}
			const id = crypto.randomUUID()
			const createdAt = new Date().toISOString()
			const mutation: OfflineMutation = {
				id,
				scope: scope(),
				kind: input.kind,
				title: input.title.trim().slice(0, 160),
				payload: structuredClone(input.payload),
				createdAt,
				...(input.kind === "sales-draft"
					? { offlineReference: formatReference(createdAt, id) }
					: {}),
				status: "pending",
			}
			await store("mutations", "readwrite", store => store.add({ ...mutation, key: mutation.id }))
			await notify()
			if (navigator.onLine) void api.sync()
			return mutation
		},
		async sync(retryFailed = false) {
			await initialized
			if (syncing || !navigator.onLine || !valid(context)) return
			const run = async () => {
				if (syncing) return
				syncing = true
				error = null
				emit()
				const currentGeneration = generation,
					currentScope = scope()
				try {
					await verify()
					const queue = await api.listMutations()
					for (const mutation of queue.filter(
						row => row.status === "pending" || (retryFailed && row.status === "failed")
					)) {
						if (!navigator.onLine || currentGeneration !== generation || currentScope !== scope())
							break
						let response: Response
						try {
							if (mutation.kind === "request") {
								const payload = mutation.payload as {
									method?: string
									url?: string
									body?: unknown
									tempId?: string
								}
								const map = new Map<string, string>()
								const savedIds = await store<
									{ key: string; value: Record<string, string> } | undefined
								>("meta", "readonly", store => store.get(`ids:${currentScope}`))
								for (const [temp, server] of Object.entries(savedIds?.value ?? {}))
									map.set(temp, server)
								const body = rewriteStoredIds(payload.body, map)
								response = await fetchOnline(payload.url ?? "/", {
									method: payload.method ?? "POST",
									headers: {
										"Content-Type": "application/json",
										"Idempotency-Key": mutation.id,
									},
									credentials: "include",
									cache: "no-store",
									body: (payload.method ?? "POST") === "DELETE" ? undefined : JSON.stringify(body),
								})
								if (response.ok) {
									const result = (await response
										.clone()
										.json()
										.catch(() => ({}))) as Record<string, unknown>
									const serverId = readServerId(result)
									if (payload.tempId && serverId) {
										map.set(payload.tempId, serverId)
										await store("meta", "readwrite", store =>
											store.put({
												key: `ids:${currentScope}`,
												scope: currentScope,
												value: Object.fromEntries(map),
											})
										)
									}
								}
							} else
								response = await request("/api/v1/offline/sync", {
									method: "POST",
									headers: { "Content-Type": "application/json" },
									body: JSON.stringify({
										companyId: context!.companyId,
										mutationId: mutation.id,
										kind: mutation.kind,
										payload: mutation.payload,
										...(mutation.kind === "sales-draft" && mutation.offlineReference
											? {
													createdAt: mutation.createdAt,
													offlineReference: mutation.offlineReference,
												}
											: {}),
									}),
								})
						} catch {
							error =
								"Connection interrupted. Drafts remain on this device and will retry when connected."
							break
						}
						if (currentGeneration !== generation || currentScope !== scope()) break
						const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
						if (response.status === 401 || response.status === 403) {
							error = "Sign in with an authorized account to sync these drafts."
							break
						}
						if (response.status >= 500 || response.status === 429) {
							error =
								"The server is unavailable. Your drafts are still stored here; sync will retry."
							break
						}
						if (!response.ok) {
							mutation.status = "failed"
							mutation.error =
								typeof body.message === "string"
									? body.message
									: "This draft needs review before it can sync."
						} else if (mutation.kind === "request" && response.ok) {
							mutation.status = "synced"
							delete mutation.error
							const recordId = readServerId(body) ?? mutation.id
							mutation.result = {
								recordId,
								referenceNo: typeof body.referenceNo === "string" ? body.referenceNo : recordId,
								syncedAt: new Date().toISOString(),
							}
						} else if (
							body.mutationId === mutation.id &&
							typeof body.recordId === "string" &&
							typeof body.referenceNo === "string" &&
							(!mutation.offlineReference ||
								(body.offlineReference === mutation.offlineReference &&
									body.offlineCreatedAt === mutation.createdAt))
						) {
							mutation.status = "synced"
							delete mutation.error
							mutation.result = {
								recordId: body.recordId,
								referenceNo: body.referenceNo,
								...(mutation.offlineReference
									? {
											offlineReference: mutation.offlineReference,
											offlineCreatedAt: mutation.createdAt,
										}
									: {}),
								syncedAt:
									typeof body.syncedAt === "string" ? body.syncedAt : new Date().toISOString(),
							}
						} else {
							error =
								"The sync response could not be confirmed. The same draft key will be retried safely."
							break
						}
						await store("mutations", "readwrite", store =>
							store.put({ ...mutation, key: mutation.id })
						)
						await notify()
					}
				} catch (cause) {
					error =
						cause instanceof Error ? cause.message : "Could not sync. Drafts remain on this device."
				} finally {
					syncing = false
					await notify()
				}
			}
			if (navigator.locks)
				await navigator.locks.request("qacctg-offline-sync", { ifAvailable: true }, async lock => {
					if (lock) await run()
				})
			else await run() // Server idempotency protects browsers without Web Locks.
		},
		async refresh() {
			await initialized
			if (!navigator.onLine || !valid(context))
				throw new Error("Connect and sign in before refreshing saved data.")
			await verify()
			const date = new Date()
			const asOf = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
			const paths = [
				"/products-services",
				"/customers",
				"/sales-invoice-official-receipt/invoices",
				"/ap/supplier-invoices",
				"/ap/purchase-orders",
				"/payments",
				"/general-ledger/journal-entries?journalScope=manual",
				"/trial-balance/runs",
				"/financial-statements/runs",
				"/accounting-records/schedules",
				"/accounting-records/backup-disaster-recovery",
				`/products-services/inventory-listing?asOf=${asOf}`,
			].map(path => `/api/v1${path}`)
			// The broad list returns only registered forms. Limited grants refresh
			// their explicit pages, allowing the server to recheck registration.
			if (context!.allowedRoutes.includes("/accounting/bir-forms")) paths.push("/api/v1/bir-forms")
			else
				for (const route of context!.allowedRoutes) {
					if (/^\/accounting\/bir-forms\/[a-z0-9-]+$/.test(route))
						paths.push(`/api/v1/bir-forms?formType=${route.split("/").at(-1)!.toUpperCase()}`)
				}
			const refreshGeneration = generation,
				refreshScope = scope()
			let unavailable = 0
			for (const path of [...new Set(paths)]) {
				if (generation !== refreshGeneration || !navigator.onLine) break
				const url = new URL(path, location.origin),
					descriptor = source(url)
				if (!descriptor || !allowed(descriptor.route)) continue
				try {
					const response = await request(path)
					if (response.ok) {
						const savedReplacement = await snapshot(url, response, refreshScope, refreshGeneration)
						if (savedReplacement && path === "/api/v1/bir-forms") {
							// Retire per-form copies only after saving their scoped replacement.
							for (const saved of await all<OfflineSnapshot>("snapshots")) {
								if (generation !== refreshGeneration || scope() !== refreshScope) break
								const savedUrl = new URL(saved.url, location.origin)
								if (
									saved.scope === refreshScope &&
									savedUrl.pathname === "/api/v1/bir-forms" &&
									savedUrl.searchParams.has("formType")
								)
									await store("snapshots", "readwrite", store => store.delete(saved.key))
							}
						}
					} else {
						unavailable++
						if (response.status === 401 || response.status === 403)
							await store("snapshots", "readwrite", store =>
								store.delete(`${refreshScope}:${path}`)
							)
					}
				} catch {
					unavailable++
					if (!navigator.onLine) break
				}
			}
			error = unavailable
				? `${unavailable} data source(s) could not be refreshed. Saved timestamps show which data is older.`
				: null
			emit()
		},
		async clear() {
			await initialized
			await wipe()
		},
		async readQueryCache(key) {
			await initialized
			if (!valid(context) || key !== `query:${scope()}`) return null
			const row = await store<{ key: string; value: unknown } | undefined>(
				"meta",
				"readonly",
				store => store.get(key)
			)
			return row?.value ?? null
		},
		async writeQueryCache(key, value) {
			await initialized
			if (!valid(context) || key !== `query:${scope()}`) return
			const text = JSON.stringify(value)
			if (text.length > 4_000_000) return
			await store("meta", "readwrite", store =>
				store.put({ key, scope: scope(), value: JSON.parse(text) })
			)
		},
		async enqueueRequest(input: {
			method: string
			url: string
			body: Record<string, unknown>
			title: string
		}) {
			await initialized
			if (!valid(context))
				throw new Error("Open the accounting app online first to enable offline changes.")
			const rows = await all<OfflineMutation>("mutations")
			const signature = JSON.stringify({ method: input.method, url: input.url, body: input.body })
			const existing = rows.find(
				row =>
					row.status !== "synced" &&
					row.kind === "request" &&
					JSON.stringify({
						method: row.payload.method,
						url: row.payload.url,
						body: row.payload.body,
					}) === signature
			)
			if (existing) return existing
			const id = crypto.randomUUID()
			const tempId = `tmp_${id}`
			const mutation: OfflineMutation = {
				id,
				scope: scope(),
				kind: "request",
				title: input.title.slice(0, 160),
				payload: { method: input.method, url: input.url, body: input.body, tempId },
				createdAt: new Date().toISOString(),
				status: "pending",
			}
			await store("mutations", "readwrite", store => store.add({ ...mutation, key: mutation.id }))
			const cacheKey = `query:${scope()}`
			const cached = await store<
				| { key: string; value: { queries?: { queryKey: unknown; state: { data: unknown } }[] } }
				| undefined
			>("meta", "readonly", store => store.get(cacheKey))
			if (cached?.value?.queries) {
				const path = input.url.split("?")[0] ?? input.url
				cached.value.queries = cached.value.queries.map(query => {
					if (!JSON.stringify(query.queryKey).includes(path)) return query
					const records = Array.isArray(query.state.data)
						? query.state.data
						: query.state.data &&
							  typeof query.state.data === "object" &&
							  Array.isArray((query.state.data as { records?: unknown }).records)
							? (query.state.data as { records: unknown[] }).records
							: null
					if (!records) return query
					const pending = { ...input.body, id: input.body.id ?? tempId, pendingSync: true }
					const next =
						input.method === "DELETE"
							? records.filter(
									row =>
										!row ||
										typeof row !== "object" ||
										(row as { id?: unknown }).id !== (input.body.id ?? tempId)
								)
							: input.method === "POST"
								? [pending, ...records]
								: records.map(row =>
										row &&
										typeof row === "object" &&
										(row as { id?: unknown }).id === (input.body.id ?? tempId)
											? { ...(row as Record<string, unknown>), ...pending }
											: row
									)
					const data = Array.isArray(query.state.data)
						? next
						: { ...(query.state.data as Record<string, unknown>), records: next }
					return { ...query, state: { ...query.state, data } }
				})
				await store("meta", "readwrite", store => store.put({ ...cached, value: cached.value }))
			}
			await notify()
			return mutation
		},
		async discard(id) {
			await initialized
			if (syncing) throw new Error("Wait for the current sync to finish before removing a draft.")
			const mutation = (await all<OfflineMutation>("mutations")).find(row => row.id === id)
			if (!mutation)
				throw new Error("This draft is not in the current account's offline workspace.")
			await store("mutations", "readwrite", store => store.delete(id))
			await notify()
		},
		onChange(callback) {
			listeners.add(callback)
			void initialized.then(() => callback(state()))
			return () => {
				listeners.delete(callback)
			}
		},
	}

	queueWrite = async (url, method, rawBody) => {
		if (url.origin !== location.origin || !url.pathname.startsWith("/api/v1/")) return null
		if (url.pathname.startsWith("/api/v1/offline/")) return null
		let payload: Record<string, unknown> = {}
		if (rawBody) {
			try {
				const parsed = JSON.parse(rawBody) as unknown
				const record =
					parsed && typeof parsed === "object" && !Array.isArray(parsed)
						? (parsed as Record<string, unknown>)
						: null
				payload =
					record && record.json && typeof record.json === "object" && !Array.isArray(record.json)
						? (record.json as Record<string, unknown>)
						: (record ?? {})
			} catch {
				payload = {}
			}
		}
		const mutation = await api.enqueueRequest({
			method,
			url: `${url.pathname}${url.search}`,
			body: payload,
			title: String(payload.title ?? payload.customerName ?? payload.invoiceNo ?? url.pathname),
		})
		const tempId = String(mutation.payload.tempId ?? mutation.id)
		return Response.json({
			...payload,
			id: payload.id ?? tempId,
			pendingSync: true,
			offlineReference:
				typeof mutation.offlineReference === "string" ? mutation.offlineReference : null,
			record: {
				...payload,
				id: payload.id ?? tempId,
				pendingSync: true,
				updatedAt: mutation.createdAt,
			},
		})
	}
	window.addEventListener("offline", () => emit())
	window.addEventListener("online", () => {
		emit()
		void api.sync()
	})
	window.addEventListener("focus", () => {
		if (navigator.onLine) void api.sync()
	})
	channel?.addEventListener("message", () => {
		void (async () => {
			const saved = await store<{ value: OfflineContext } | undefined>("meta", "readonly", store =>
				store.get("context")
			)
			context = saved?.value ?? null
			await counts()
			emit(false)
		})().catch(() => undefined)
	})
	setInterval(() => {
		if (navigator.onLine && (pending || failed)) void api.sync()
	}, 30_000)
	return api
}

export function startOfflineRuntime(context?: OfflineContext): OfflineRuntime {
	window.qacctgOffline ??= offlineRuntimeFactory()
	if (context) void window.qacctgOffline.activate(context)
	return window.qacctgOffline
}

export function offlineRuntimeSource() {
	return `window.qacctgOffline = (${offlineRuntimeFactory.toString()})(${formatOfflineInvoiceReference.toString()});`
}
