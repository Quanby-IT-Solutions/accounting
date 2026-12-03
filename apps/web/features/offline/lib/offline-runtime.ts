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
	const emailOnlineMessage =
		"Email delivery must be retried online. Review delivery history, remove this queued email request, and send from the invoice when connected."
	function liveEmailRequest(value: string) {
		try {
			return /^\/api\/v1\/einvoice\/(?:send|send-receipt)\/?$/.test(
				new URL(value, location.origin).pathname
			)
		} catch {
			return false
		}
	}
	function liveCreditRequest(value: string) {
		try {
			return /^\/api\/v1\/invoice-credits(?:\/|$)/.test(new URL(value, location.origin).pathname)
		} catch {
			return false
		}
	}
	const creditOnlineMessage =
		"Connect to the internet to manage credit memos and recorded refunds. Review invoice history before retrying; these actions are not queued offline."
	const paperOnlineMessage =
		"Record report-only paper evidence online. Paper requests are not queued or replayed; review retained history before retrying."
	const paperRecoveryMessage =
		"Paper-to-electronic recovery and final offline issuance remain gated pending an approved policy. Review retained source facts online; these requests are not queued or replayed."
	const archiveOnlineMessage =
		"Connect to refresh or prepare saved archive PDFs. Archive requests are not queued or replayed."
	function onlineOnlyRequestMessage(value: string, body?: unknown): string | null {
		try {
			const path = new URL(value, location.origin).pathname
			if (
				path === "/api/v1/accounting/documents" ||
				path.startsWith("/api/v1/accounting/documents/")
			)
				return archiveOnlineMessage
			if (/^\/api\/v1\/einvoice\/downtime-paper-invoices(?:\/|$)/.test(path))
				return paperOnlineMessage
			if (/^\/api\/v1\/einvoice\/offline-blocks\/?$/.test(path)) return paperRecoveryMessage
			if (!/^\/api\/v1\/sales-invoice-official-receipt\/invoices(?:\/|$)/.test(path)) return null
			if (!body || typeof body !== "object" || Array.isArray(body)) return null
			const raw = body as Record<string, unknown>
			const invoice =
				raw.json && typeof raw.json === "object" && !Array.isArray(raw.json)
					? (raw.json as Record<string, unknown>)
					: raw
			if (
				(typeof invoice.manualSerial === "string" && invoice.manualSerial.trim()) ||
				(invoice.reservedOfficialNumber !== undefined && invoice.reservedOfficialNumber !== null)
			)
				return paperRecoveryMessage
		} catch {
			return null
		}
		return null
	}
	function rewriteStoredIds(value: unknown, ids: ReadonlyMap<string, string>): unknown {
		if (typeof value === "string") {
			let next = ids.get(value) ?? value
			for (const [temp, server] of ids)
				if (next.includes(temp)) next = next.split(temp).join(server)
			return next
		}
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
	function validInvoiceAcknowledgment(body: Record<string, unknown>, mutation: OfflineMutation) {
		return Boolean(
			body &&
			body.mutationId === mutation.id &&
			typeof body.id === "number" &&
			Number.isSafeInteger(body.id) &&
			body.id > 0 &&
			body.recordId === String(body.id) &&
			typeof body.invoiceNo === "string" &&
			body.invoiceNo.trim().length > 0 &&
			body.invoiceNo === body.finalNumber &&
			body.invoiceNo === body.referenceNo &&
			body.renumbered === false &&
			(!mutation.offlineReference ||
				(body.offlineReference === mutation.offlineReference &&
					body.offlineCreatedAt === mutation.createdAt))
		)
	}
	const tempIdPattern = /^tmp_[0-9a-f-]{36}$/i
	function collectTemps(value: unknown, found = new Set<string>()) {
		if (typeof value === "string" && tempIdPattern.test(value)) found.add(value)
		else if (Array.isArray(value)) for (const item of value) collectTemps(item, found)
		else if (value && typeof value === "object")
			for (const item of Object.values(value)) collectTemps(item, found)
		return found
	}
	const listKeys = [
		"records",
		"items",
		"results",
		"data",
		"invoices",
		"bills",
		"payments",
		"entries",
		"rows",
	]
	function mapLists(data: unknown, mapper: (records: Record<string, unknown>[]) => unknown[]) {
		if (Array.isArray(data)) return mapper(data as Record<string, unknown>[])
		if (!data || typeof data !== "object") return data
		const record = { ...(data as Record<string, unknown>) }
		for (const key of listKeys) {
			if (Array.isArray(record[key])) {
				record[key] = mapper(record[key] as Record<string, unknown>[])
				return record
			}
		}
		return data
	}
	function createsCollection(method: string, url: string) {
		if (method !== "POST") return false
		const last = url.split("?")[0]?.split("/").filter(Boolean).at(-1) ?? ""
		if (
			/^(post|void|payment|payments|pay|refund|approve|reject|reconcile|file|submit|cancel)$/i.test(
				last
			)
		)
			return false
		if (/^\d+$/.test(last) || tempIdPattern.test(last)) return false
		return true
	}
	function invoiceDraftDisplay(mutation: OfflineMutation) {
		const method = String(mutation.payload.method ?? "POST").toUpperCase()
		const url = String(mutation.payload.url ?? "")
		if (!createsCollection(method, url) || !/invoice|receipt/i.test(url)) return {}
		const reference = mutation.offlineReference || "Offline draft"
		return {
			invoiceNo: reference,
			referenceNo: reference,
			primaryDocumentNo: reference,
			status: "draft",
			postingStatus: "not_posted",
			offlineReference: mutation.offlineReference ?? null,
		}
	}
	function recordIdFrom(url: string, body: Record<string, unknown>, tempId: string) {
		if (typeof body.id === "string" || typeof body.id === "number") return String(body.id)
		for (const part of (url.split("?")[0] ?? "").split("/"))
			if (/^\d+$/.test(part) || tempIdPattern.test(part)) return part
		return tempId
	}
	function overlayChange(
		data: unknown,
		method: string,
		url: string,
		body: Record<string, unknown>,
		tempId: string
	) {
		const id = recordIdFrom(url, body, tempId)
		const pending = { ...body, id, pendingSync: true }
		if (createsCollection(method, url)) return mapLists(data, records => [pending, ...records])
		if (method === "DELETE")
			return mapLists(data, records => records.filter(row => !row || String(row.id) !== id))
		return mapLists(data, records => {
			let found = false
			const next = records.map(row => {
				if (!row || String(row.id) !== id) return row
				found = true
				return { ...row, ...pending }
			})
			return found ? next : [pending, ...next]
		})
	}
	function sameCollection(mutationUrl: string, readUrl: string) {
		const left = mutationUrl.split("?")[0] ?? mutationUrl
		const right = readUrl.split("?")[0] ?? readUrl
		return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`)
	}
	function scope() {
		return context ? `${context.userId}:${context.companyId}` : ""
	}
	function dataScope() {
		return context && Object.hasOwn(context, "branchId")
			? `${scope()}:branch:${context.branchId ?? "all"}`
			: scope()
	}
	function mutationBranch(
		row: OfflineMutation,
		rows: OfflineMutation[],
		seen = new Set<string>()
	): number | undefined {
		if (seen.has(row.id)) return undefined
		seen.add(row.id)
		const rawBody = row.kind === "request" ? row.payload.body : row.payload
		const body =
			rawBody &&
			typeof rawBody === "object" &&
			"json" in rawBody &&
			rawBody.json &&
			typeof rawBody.json === "object"
				? rawBody.json
				: rawBody
		if (body && typeof body === "object" && "branchId" in body) {
			const value = Number(body.branchId)
			if (Number.isSafeInteger(value) && value > 0) return value
		}
		const encoded = JSON.stringify(row.payload)
		const parent = rows.find(
			item =>
				item.id !== row.id &&
				typeof item.payload.tempId === "string" &&
				encoded.includes(item.payload.tempId)
		)
		return parent ? mutationBranch(parent, rows, seen) : undefined
	}
	function inBranch(row: OfflineMutation, rows: OfflineMutation[]) {
		return (
			!context ||
			!Object.hasOwn(context, "branchId") ||
			context.branchId === null ||
			mutationBranch(row, rows) === context.branchId
		)
	}
	function validateInvoiceBranch(body: unknown) {
		if (
			body &&
			typeof body === "object" &&
			"json" in body &&
			body.json &&
			typeof body.json === "object"
		)
			body = body.json
		if (!context || !Object.hasOwn(context, "branchId")) return
		const value = body && typeof body === "object" && "branchId" in body ? Number(body.branchId) : 0
		if (!Number.isSafeInteger(value) || value <= 0)
			throw new Error("Choose a concrete issuing branch before saving an offline invoice draft.")
		if (context.branchId !== null && value !== context.branchId)
			throw new Error("The offline invoice must keep the active branch workspace.")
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
		const current = name === "snapshots" ? dataScope() : scope()
		const rows = (await store<T[]>(name, "readonly", store => store.getAll())).filter(
			row => row.scope === current
		)
		return name === "mutations"
			? rows.filter(row =>
					inBranch(row as unknown as OfflineMutation, rows as unknown as OfflineMutation[])
				)
			: rows
	}
	async function counts() {
		const currentScope = scope()
		const rows = (
			await store<OfflineMutation[]>("mutations", "readonly", store => store.getAll())
		).filter(row => row.scope === currentScope)
		const visible = rows.filter(row => inBranch(row, rows))
		pending = visible.filter(row => row.status === "pending").length
		failed = visible.filter(row => row.status === "failed").length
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
		for (const row of meta.filter(row => row.scope === currentScope))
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
			if (Object.hasOwn(context, "branchId"))
				headers.set(
					"x-workspace-branch-id",
					context.branchId === null ? "all" : String(context.branchId)
				)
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
			verified.companyId !== context.companyId ||
			(Object.hasOwn(context, "branchId") && verified.branchId !== context.branchId)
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
		const syncedNumber = verified.lastInvoiceNumber
		if (typeof syncedNumber === "number" && Number.isSafeInteger(syncedNumber))
			await rememberInvoiceNumber(syncedNumber)
		return verified
	}

	// Only business reads are saved. Authentication, permissions, HTML and mutations
	// never enter the snapshot cache, and a denied response never falls back to data.
	function source(url: URL): { label: string; route: string } | null {
		const path = url.pathname
		if (path === "/api/v1/branch-workspaces" || path.startsWith("/api/v1/branch-workspaces/"))
			return null
		// Saved archive metadata and verified bytes require live authorization.
		if (path === "/api/v1/accounting/documents" || path.startsWith("/api/v1/accounting/documents/"))
			return null
		// Authenticated paper-source copies require a live read, never an offline [] fallback.
		if (/^\/api\/v1\/einvoice\/downtime-paper-invoices\/[^/]+\/copy\/?$/.test(path)) return null
		// Financial reports and CSV must always be live; old snapshots are never evidence of current totals.
		if (path === "/api/v1/invoice-reports" || path.startsWith("/api/v1/invoice-reports/"))
			return null
		// Credit and refund history must stay live, including reads with no saved records.
		if (path === "/api/v1/invoice-credits" || path.startsWith("/api/v1/invoice-credits/"))
			return null
		// Dashboard branch choices must reflect the live directory, not saved setup labels.
		if (path === "/api/v1/einvoice/branches" || path.startsWith("/api/v1/einvoice/branches/"))
			return null
		if (
			(path === "/api/setup/issuing-scope" && !url.search) ||
			(path === "/api/setup/document-series/resolve" &&
				["sales_invoice", "service_invoice", "commercial_invoice"].includes(
					url.searchParams.get("documentType") ?? ""
				) &&
				[...url.searchParams.keys()].every(key => key === "documentType")) ||
			(path === "/api/setup/module-records" &&
				url.searchParams.get("module") === "company-profile" &&
				[...url.searchParams.keys()].every(key => key === "module"))
		)
			return { label: "Invoice setup", route: "/accounting/sales-invoice" }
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
			["/api/v1/branches", "Branches", "/accounting/branch-setup"],
			["/api/v1/pos-terminals", "POS Terminals", "/accounting/pos-terminals"],
			["/api/v1/einvoice/branch-series", "Invoice numbering", "/accounting/sales-invoice"],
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
		if (item) return { label: item[1], route: item[2] }
		if (
			path.startsWith("/api/v1/") &&
			!/auth|session|password|token|permission|\/offline\//i.test(path)
		)
			return {
				label: "Saved workspace data",
				route: valid(context) ? (context.allowedRoutes[0] ?? "/accounting") : "/accounting",
			}
		return null
	}
	function allowed(route: string) {
		return (
			valid(context) &&
			(context.allowedRoutes.includes(route) ||
				([
					"/accounting/customers",
					"/accounting/products-services",
					"/accounting/branch-setup",
					"/accounting/pos-terminals",
				].includes(route) &&
					context.allowedRoutes.includes("/accounting/sales-invoice")) ||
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
	function deviceId() {
		const key = "qacctg.official-device-id"
		const existing = localStorage.getItem(key)
		if (existing && /^[A-Za-z0-9_-]{4,64}$/.test(existing)) return existing
		const created = crypto.randomUUID()
		localStorage.setItem(key, created)
		return created
	}
	async function readLastInvoiceNumber() {
		if (!valid(context)) return 0
		const row = await store<{ value?: number } | undefined>("meta", "readonly", store =>
			store.get(`last-invoice-number:${scope()}`)
		)
		return Number.isSafeInteger(row?.value) && (row?.value ?? 0) >= 0 ? row!.value! : 0
	}
	async function rememberInvoiceNumber(value: number) {
		if (!Number.isSafeInteger(value) || value < 0 || !valid(context)) return
		const current = await readLastInvoiceNumber()
		if (value <= current) return
		await store("meta", "readwrite", store =>
			store.put({ key: `last-invoice-number:${scope()}`, scope: scope(), value })
		)
	}
	function highestInvoiceSerial(value: unknown, max = 0): number {
		if (Array.isArray(value)) {
			for (const item of value) max = Math.max(max, highestInvoiceSerial(item, 0))
			return max
		}
		if (!value || typeof value !== "object") return max
		const record = value as Record<string, unknown>
		for (const key of ["invoiceNo", "primaryDocumentNo", "finalNumber"]) {
			if (typeof record[key] === "string" && /^\d+$/.test(record[key]))
				max = Math.max(max, Number(record[key]))
		}
		if (Array.isArray(record.invoices))
			max = Math.max(max, highestInvoiceSerial(record.invoices, max))
		if (Array.isArray(record.records))
			max = Math.max(max, highestInvoiceSerial(record.records, max))
		return max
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
		if (
			text.length > 3_000_000 ||
			expectedScope !== dataScope() ||
			expectedGeneration !== generation
		)
			return
		const data: unknown = JSON.parse(text)
		if (url.pathname.includes("sales-invoice")) {
			const highest = highestInvoiceSerial(data)
			if (highest > 0) await rememberInvoiceNumber(highest)
		}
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

	const writeMethods = ["POST", "PUT", "PATCH", "DELETE"]
	async function offlineDocument(url: URL) {
		const descriptor = source(url)
		if (!valid(context) || !descriptor || !allowed(descriptor.route)) return null
		const localUrl = `${url.pathname}${url.search}`
		const saved = (await all<OfflineSnapshot>("snapshots")).find(row => row.url === localUrl)
		const queued = (await all<OfflineMutation>("mutations"))
			.filter(row => row.status !== "synced" && row.kind === "request")
			.sort(
				(left, right) =>
					left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
			)
		const relevant = queued.filter(row => sameCollection(String(row.payload.url ?? ""), localUrl))
		if (!saved && relevant.length === 0) return null
		let data: unknown = saved ? structuredClone(saved.data) : []
		for (const mutation of relevant) {
			const payload = mutation.payload as {
				method?: string
				url?: string
				body?: Record<string, unknown>
				tempId?: string
			}
			data = overlayChange(
				data,
				String(payload.method ?? "POST").toUpperCase(),
				String(payload.url ?? localUrl),
				payload.body ?? {},
				String(payload.tempId ?? mutation.id)
			)
		}
		// Project local drafts without rewriting stored requests or their legacy replay metadata.
		const localInvoices = new Map(
			relevant
				.filter(row => Object.keys(invoiceDraftDisplay(row)).length > 0)
				.map(row => [String(row.payload.tempId ?? row.id), row])
		)
		data = mapLists(data, records =>
			records.map(row => {
				const mutation = localInvoices.get(String(row.id))
				return mutation ? { ...row, ...invoiceDraftDisplay(mutation) } : row
			})
		)
		return new Response(JSON.stringify(data), {
			status: 200,
			headers: { "Content-Type": "application/json", "X-QAcctg-Offline-Data": "1" },
		})
	}
	let lastQueuedAt = ""
	function queuedAt() {
		let created = new Date().toISOString()
		if (created <= lastQueuedAt) created = new Date(Date.parse(lastQueuedAt) + 1).toISOString()
		lastQueuedAt = created
		return created
	}
	let queueWrite:
		((url: URL, method: string, body: string | undefined) => Promise<Response | null>) | null = null
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), location.href)
		const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase()
		if (!navigator.onLine && writeMethods.includes(method) && onlineOnlyRequestMessage(url.href))
			throw new Error(onlineOnlyRequestMessage(url.href)!)
		if (!navigator.onLine && writeMethods.includes(method) && liveCreditRequest(url.href))
			throw new Error(creditOnlineMessage)
		if (!navigator.onLine && writeMethods.includes(method) && liveEmailRequest(url.href))
			throw new Error(
				"Connect to the internet to send invoice email. Direct email requests are not queued offline."
			)
		const watched = method === "GET" && url.origin === location.origin && source(url) !== null
		const currentScope = dataScope(),
			currentGeneration = generation
		const requestHeaders = new Headers(
			init?.headers ?? (input instanceof Request ? input.headers : undefined)
		)
		if (watched && valid(context)) {
			requestHeaders.set("x-workspace-user-id", context.userId)
			requestHeaders.set("x-workspace-company-id", context.companyId)
			if (Object.hasOwn(context, "branchId"))
				requestHeaders.set(
					"x-workspace-branch-id",
					context.branchId === null ? "all" : String(context.branchId)
				)
		}
		const rawBody =
			typeof init?.body === "string"
				? init.body
				: input instanceof Request && writeMethods.includes(method)
					? await input
							.clone()
							.text()
							.catch(() => undefined)
					: undefined
		if (!navigator.onLine && writeMethods.includes(method) && rawBody) {
			let body: unknown
			try {
				body = JSON.parse(rawBody)
			} catch {
				body = null
			}
			const message = onlineOnlyRequestMessage(url.href, body)
			if (message) throw new Error(message)
		}
		if (!navigator.onLine && watched) {
			const saved = await offlineDocument(url)
			if (saved) return saved
			const last = url.pathname.split("/").filter(Boolean).at(-1) ?? ""
			if (url.pathname.startsWith("/api/v1/") && !/^\d+$/.test(last) && !tempIdPattern.test(last))
				return new Response("[]", {
					status: 200,
					headers: { "Content-Type": "application/json", "X-QAcctg-Offline-Data": "1" },
				})
		}
		if (!navigator.onLine && queueWrite && writeMethods.includes(method)) {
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
			// A live write may have committed before its response was lost. Only
			// operations persisted before dispatch can be replayed as offline work.
			if (
				writeMethods.includes(method) &&
				url.origin === location.origin &&
				url.pathname.startsWith("/api/v1/") &&
				!liveEmailRequest(url.href)
			) {
				const invoiceCreate =
					method === "POST" &&
					/^\/api\/v1\/sales-invoice-official-receipt\/invoices\/?$/.test(url.pathname)
				throw new Error(
					invoiceCreate
						? "The invoice creation outcome could not be confirmed. Refresh the invoice list before creating another invoice."
						: "The request outcome could not be confirmed. Refresh the affected records before retrying."
				)
			}
			// The summary screen and its PDF must not fall back to an older saved
			// copy while this browser is online. A failed read stays an error.
			const liveSummary =
				navigator.onLine &&
				(url.pathname === "/api/v1/adjustment-summary" ||
					url.pathname === "/api/v1/adjustment-summary/export")
			if (watched && valid(context) && !liveSummary) {
				const saved = await offlineDocument(url)
				if (saved) return saved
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
			if (
				context &&
				(scope() !== `${next.userId}:${next.companyId}` ||
					context.branchId !== next.branchId ||
					Object.hasOwn(context, "branchId") !== Object.hasOwn(next, "branchId"))
			)
				generation++
			context = next
			error = null
			await store("meta", "readwrite", store => store.put({ key: "context", value: next }))
			const syncedNumber = next.lastInvoiceNumber
			if (typeof syncedNumber === "number" && Number.isSafeInteger(syncedNumber))
				await rememberInvoiceNumber(syncedNumber)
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
			if (input.kind === "sales-draft") {
				validateInvoiceBranch(input.payload)
				const message = onlineOnlyRequestMessage(
					"/api/v1/sales-invoice-official-receipt/invoices",
					input.payload
				)
				if (message) throw new Error(message)
			}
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
						const heldRestrictedMessage =
							mutation.kind === "request"
								? onlineOnlyRequestMessage(
										String(mutation.payload.url ?? ""),
										mutation.payload.body
									)
								: mutation.kind === "sales-draft"
									? onlineOnlyRequestMessage(
											"/api/v1/sales-invoice-official-receipt/invoices",
											mutation.payload
										)
									: null
						if (heldRestrictedMessage) {
							mutation.status = "failed"
							mutation.error = heldRestrictedMessage
							await store("mutations", "readwrite", store =>
								store.put({ ...mutation, key: mutation.id })
							)
							await notify()
							continue
						}
						try {
							if (mutation.kind === "request") {
								const payload = mutation.payload as {
									method?: string
									url?: string
									body?: unknown
									tempId?: string
								}
								// An SMTP send can have succeeded before its response was lost.
								// Old queued email needs an explicit, reviewed send instead of replay.
								if (liveEmailRequest(payload.url ?? "") || liveCreditRequest(payload.url ?? "")) {
									mutation.status = "failed"
									mutation.error = liveCreditRequest(payload.url ?? "")
										? creditOnlineMessage
										: emailOnlineMessage
									await store("mutations", "readwrite", store =>
										store.put({ ...mutation, key: mutation.id })
									)
									await notify()
									continue
								}
								const map = new Map<string, string>()
								const savedIds = await store<
									{ key: string; value: Record<string, string> } | undefined
								>("meta", "readonly", store => store.get(`ids:${currentScope}`))
								for (const [temp, server] of Object.entries(savedIds?.value ?? {}))
									map.set(temp, server)
								const requestUrl = String(rewriteStoredIds(payload.url ?? "/", map))
								const body = rewriteStoredIds(payload.body, map)
								const waiting = [...collectTemps(requestUrl), ...collectTemps(body)].filter(
									id => !map.has(id)
								)
								if (waiting.length > 0) {
									mutation.error =
										"Waiting for an earlier change to sync before this one can be sent."
									await store("mutations", "readwrite", store =>
										store.put({ ...mutation, key: mutation.id })
									)
									await notify()
									continue
								}
								response =
									typeof mutation.provisionalNumber === "number"
										? await fetchOnline("/api/v1/einvoice/offline-serial-sync", {
												method: "POST",
												headers: {
													"Content-Type": "application/json",
													"Idempotency-Key": mutation.id,
												},
												credentials: "include",
												cache: "no-store",
												body: JSON.stringify({
													idempotencyKey: mutation.id,
													provisionalNumber: mutation.provisionalNumber,
													deviceId: mutation.deviceId,
													createdAt: mutation.createdAt,
													lastCommonNumber: mutation.lastCommonNumber ?? 0,
													...(mutation.offlineReference
														? { offlineReference: mutation.offlineReference }
														: {}),
													payload: body,
												}),
											})
										: await fetchOnline(requestUrl, {
												method: payload.method ?? "POST",
												headers: {
													"Content-Type": "application/json",
													"Idempotency-Key": mutation.id,
												},
												credentials: "include",
												cache: "no-store",
												body:
													(payload.method ?? "POST") === "DELETE"
														? undefined
														: JSON.stringify(body),
											})
								if (response.ok) {
									const result = (await response
										.clone()
										.json()
										.catch(() => ({}))) as Record<string, unknown>
									if (
										typeof mutation.provisionalNumber === "number" &&
										!validInvoiceAcknowledgment(result, mutation)
									) {
										mutation.status = "pending"
										mutation.error =
											"The server did not confirm this invoice's identity and official number. The draft remains on this device; retry synchronization."
										await store("mutations", "readwrite", store =>
											store.put({ ...mutation, key: mutation.id })
										)
										error = mutation.error
										await notify()
										break
									}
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
			if (allowed("/accounting/sales-invoice")) {
				paths.push(
					"/api/setup/issuing-scope",
					"/api/setup/module-records?module=company-profile",
					"/api/v1/branches",
					"/api/v1/pos-terminals",
					"/api/v1/einvoice/branch-series"
				)
				for (const documentType of ["sales_invoice", "service_invoice", "commercial_invoice"])
					paths.push(`/api/setup/document-series/resolve?documentType=${documentType}`)
				for (const templateType of ["vat_invoice", "non_vat_invoice", "non_vat_mixed_invoice"])
					paths.push(
						`/api/v1/sales-invoice-official-receipt/receipt-template/${encodeURIComponent(context!.companyId)}?templateType=${templateType}`
					)
			}
			// The broad list returns only registered forms. Limited grants refresh
			// their explicit pages, allowing the server to recheck registration.
			if (context!.allowedRoutes.includes("/accounting/bir-forms")) paths.push("/api/v1/bir-forms")
			else
				for (const route of context!.allowedRoutes) {
					if (/^\/accounting\/bir-forms\/[a-z0-9-]+$/.test(route))
						paths.push(`/api/v1/bir-forms?formType=${route.split("/").at(-1)!.toUpperCase()}`)
				}
			const refreshGeneration = generation,
				refreshScope = dataScope()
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
								if (generation !== refreshGeneration || dataScope() !== refreshScope) break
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
			if (!valid(context) || key !== `query:${dataScope()}`) return null
			const row = await store<{ key: string; value: unknown } | undefined>(
				"meta",
				"readonly",
				store => store.get(key)
			)
			return row?.value ?? null
		},
		async writeQueryCache(key, value) {
			await initialized
			if (!valid(context) || key !== `query:${dataScope()}`) return
			const text = JSON.stringify(value)
			if (text.length > 4_000_000) return
			await store("meta", "readwrite", store =>
				store.put({ key, scope: dataScope(), value: JSON.parse(text) })
			)
		},
		async enqueueRequest(input: {
			method: string
			url: string
			body: Record<string, unknown>
			title: string
		}) {
			await initialized
			if (
				createsCollection(input.method.toUpperCase(), input.url) &&
				/sales-invoice-official-receipt\/invoices(?:\?|$)/.test(input.url)
			)
				validateInvoiceBranch(input.body)
			const paperMessage = onlineOnlyRequestMessage(input.url, input.body)
			if (paperMessage) throw new Error(paperMessage)
			if (liveCreditRequest(input.url)) throw new Error(creditOnlineMessage)
			if (liveEmailRequest(input.url))
				throw new Error(
					"Connect to the internet to send invoice email. Direct email requests are not queued offline."
				)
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
			if (rows.filter(row => row.status !== "synced").length >= 200)
				throw new Error("Sync or export pending drafts before adding more on this device.")
			const id = crypto.randomUUID()
			const tempId = `tmp_${id}`
			const createdAt = queuedAt()
			const body = { ...input.body }
			const invoiceCreate =
				createsCollection(input.method.toUpperCase(), input.url) &&
				/invoice|receipt/i.test(input.url)
			const offlineReference = invoiceCreate ? formatReference(createdAt, id) : undefined
			const lastCommonNumber = invoiceCreate ? await readLastInvoiceNumber() : 0
			const pendingLegacyNumbers = invoiceCreate
				? rows.filter(row => row.status !== "synced" && typeof row.provisionalNumber === "number")
						.length
				: 0
			const provisionalNumber = invoiceCreate
				? lastCommonNumber + pendingLegacyNumbers + 1
				: undefined
			if (offlineReference) {
				if (typeof body.invoiceNo !== "string") body.invoiceNo = offlineReference
				if (typeof body.referenceNo !== "string") body.referenceNo = offlineReference
			}
			const mutation: OfflineMutation = {
				id,
				scope: scope(),
				kind: "request",
				title: input.title.slice(0, 160),
				payload: { method: input.method, url: input.url, body, tempId },
				createdAt,
				...(offlineReference ? { offlineReference } : {}),
				...(provisionalNumber ? { provisionalNumber, deviceId: deviceId(), lastCommonNumber } : {}),
				status: "pending",
			}
			await store("mutations", "readwrite", store => store.add({ ...mutation, key: mutation.id }))
			await notify()
			if (navigator.onLine) void api.sync()
			return mutation
		},
		async discard(id) {
			await initialized
			if (syncing) throw new Error("Wait for the current sync to finish before removing a draft.")
			const rows = await all<OfflineMutation>("mutations")
			if (!rows.some(row => row.id === id))
				throw new Error("This draft is not in the current account's offline workspace.")
			const dropped = new Set<string>([id])
			let grew = true
			while (grew) {
				grew = false
				const temps = new Set(
					rows.flatMap(row =>
						dropped.has(row.id) && typeof row.payload.tempId === "string"
							? [row.payload.tempId]
							: []
					)
				)
				for (const row of rows) {
					if (dropped.has(row.id) || row.status === "synced") continue
					if ([...collectTemps(row.payload.body)].some(temp => temps.has(temp))) {
						dropped.add(row.id)
						grew = true
					}
				}
			}
			for (const dropId of dropped)
				await store("mutations", "readwrite", store => store.delete(dropId))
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
		if (
			liveEmailRequest(url.href) ||
			liveCreditRequest(url.href) ||
			onlineOnlyRequestMessage(url.href)
		)
			return null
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
		const stored =
			mutation.payload.body && typeof mutation.payload.body === "object"
				? (mutation.payload.body as Record<string, unknown>)
				: payload
		const tempId = String(mutation.payload.tempId ?? mutation.id)
		const draftDisplay = invoiceDraftDisplay(mutation)
		return Response.json({
			...stored,
			id: stored.id ?? tempId,
			...draftDisplay,
			pendingSync: true,
			offlineReference:
				typeof mutation.offlineReference === "string" ? mutation.offlineReference : null,
			record: {
				...stored,
				id: stored.id ?? tempId,
				...draftDisplay,
				pendingSync: true,
				updatedAt: mutation.createdAt,
			},
		})
	}
	window.addEventListener("offline", () => emit())
	window.addEventListener("online", () => {
		emit()
		void api.sync(true)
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
