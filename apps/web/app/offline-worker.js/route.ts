function offlineWorkerBrowser() {
	type WorkerEvent = { waitUntil(promise: Promise<unknown>): void }
	type FetchEvent = { request: Request; respondWith(promise: Promise<Response>): void }
	type MessageEvent = {
		data: unknown
		ports: MessagePort[]
		waitUntil(promise: Promise<unknown>): void
	}
	type Worker = {
		location: Location
		clients: { claim(): Promise<void> }
		skipWaiting(): Promise<void>
		addEventListener(name: "install" | "activate", callback: (event: WorkerEvent) => void): void
		addEventListener(name: "fetch", callback: (event: FetchEvent) => void): void
		addEventListener(name: "message", callback: (event: MessageEvent) => void): void
	}
	const worker = self as unknown as Worker
	const prefix = "qacctg-public-offline-"
	const cacheName = `${prefix}electronic-invoicing-v2`
	const appMarker = "data-qacctg-workspace"
	const workspaceRoutes = new Set([
		"/dashboard",
		"/account",
		"/accounting",
		"/settings/branches",
		"/accounting/sales-invoice",
		"/accounting/sales-invoice-official-receipt",
		"/accounting/company-profile",
		"/accounting/client-workspaces",
		"/accounting/branch-setup",
		"/accounting/tax-configuration",
		"/accounting/products-services",
		"/accounting/customers",
		"/accounting/pos-terminals",
		"/accounting/user-management",
		"/accounting/users-roles",
		"/accounting/receipt-template",
		"/accounting/manual-invoices",
		"/accounting/offline-official-numbers",
		"/accounting/offline-reconciliation",
		"/accounting/reports/invoices-issued-during-downtime",
	])
	const workspacePath = (pathname: string) =>
		workspaceRoutes.has(pathname) || /^\/accounting\/sales-invoice\/scan\/[1-9]\d*$/.test(pathname)
	const preparationTimeout = 12_000
	const bounded = async <T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> => {
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		try {
			return await Promise.race([
				task(controller.signal),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => {
						controller.abort()
						reject(new Error("Offline preparation timed out. Please retry."))
					}, preparationTimeout)
				}),
			])
		} finally {
			if (timer !== undefined) clearTimeout(timer)
		}
	}
	const flightKey = (url: URL) => {
		const key = new URL(url)
		key.searchParams.delete("_rsc")
		key.searchParams.set("__qacctg_rsc", "1")
		return key.href
	}
	const cacheAssets = async (cache: Cache, source: string, signal: AbortSignal) => {
		const assets = [
			...new Set(
				[
					...source.matchAll(
						/\/(?:_next\/static\/[^"'\\\s)]+|quanby-e-invoicing-(?:mark\.(?:svg|png)|apple-touch-icon\.png)|favicon\.ico)/g
					),
				].map(match => new URL(match[0], worker.location.origin).href)
			),
		]
		let next = 0
		await Promise.all(
			Array.from({ length: Math.min(6, assets.length) }, async () => {
				while (next < assets.length) {
					const assetUrl = assets[next++]!
					// Development chunk URLs can stay unchanged after their contents change.
					const asset = await fetch(assetUrl, { cache: "reload", signal })
					if (!asset.ok) throw new Error("A workspace asset could not be saved.")
					await cache.put(assetUrl, asset)
				}
			})
		)
	}
	const cacheFlight = (cache: Cache, url: URL) =>
		bounded(async signal => {
			const flight = await fetch(url.href, {
				credentials: "include",
				cache: "reload",
				signal,
				headers: { "RSC": "1", "Next-Url": `${url.pathname}${url.search}` },
			})
			const type = flight.headers.get("content-type") ?? ""
			if (!flight.ok || !type.includes("text/x-component")) return
			const payload = await flight.text()
			await cacheAssets(cache, payload, signal)
			await cache.put(flightKey(url), new Response(payload, { headers: { "Content-Type": type } }))
		})
	const preparing = new Map<string, Promise<void>>()
	const cachePage = (url: URL, background: (task: Promise<unknown>) => void) => {
		const existing = preparing.get(url.href)
		if (existing) return existing
		const task = bounded(async signal => {
			const cache = await caches.open(cacheName)
			const response = await fetch(url.href, { credentials: "include", cache: "reload", signal })
			const type = response.headers.get("content-type") ?? ""
			if (!response.ok || !type.includes("text/html"))
				throw new Error("The workspace page could not be saved.")
			const html = await response.text()
			// Login and access-denied redirects must never become a saved workspace page.
			if (
				!html.includes(appMarker) ||
				(response.url && new URL(response.url).pathname !== url.pathname)
			)
				throw new Error("Open this workspace online before preparing it for offline use.")
			await cacheAssets(cache, html, signal)
			await cache.put(
				url.href,
				new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
			)
			// Router prefetch is useful, but a slow optional request must not block readiness.
			background(cacheFlight(cache, url).catch(() => undefined))
		}).finally(() => preparing.delete(url.href))
		preparing.set(url.href, task)
		return task
	}
	worker.addEventListener("install", event => {
		// Installation must not crawl every module or wait for development compilations.
		event.waitUntil(worker.skipWaiting())
	})
	worker.addEventListener("activate", event => {
		event.waitUntil(
			(async () => {
				for (const name of await caches.keys())
					if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
				await worker.clients.claim()
			})()
		)
	})
	worker.addEventListener("message", event => {
		if (
			!event.data ||
			typeof event.data !== "object" ||
			!("type" in event.data) ||
			event.data.type !== "QACCTG_CACHE_OFFLINE_SHELL"
		)
			return
		const requested =
			"paths" in event.data && Array.isArray(event.data.paths)
				? event.data.paths.slice(0, 8)
				: ["/accounting/sales-invoice"]
		const paths = [...new Set(requested.filter((path): path is string => typeof path === "string"))]
		const urls = paths.flatMap(path => {
			try {
				const url = new URL(path, worker.location.origin)
				if (url.origin !== worker.location.origin || !workspacePath(url.pathname)) return []
				url.hash = ""
				return [url]
			} catch {
				return []
			}
		})
		event.waitUntil(
			Promise.all(urls.map(url => cachePage(url, task => event.waitUntil(task)))).then(
				() => event.ports[0]?.postMessage({ ok: urls.length > 0 }),
				() => event.ports[0]?.postMessage({ ok: false })
			)
		)
	})
	const remember = async (request: Request, response: Response) => {
		if (!response.ok) return response
		const type = response.headers.get("content-type") ?? ""
		const html = type.includes("text/html")
		const script = type.includes("javascript") || type.includes("text/css")
		const flight = type.includes("text/x-component")
		if (!html && !script && !flight) return response
		if (html && !(await response.clone().text()).includes(appMarker)) return response
		const cache = await caches.open(cacheName)
		await cache.put(request.url, response.clone())
		if (flight) await cache.put(flightKey(new URL(request.url)), response.clone())
		return response
	}
	worker.addEventListener("fetch", event => {
		const request = event.request
		const url = new URL(request.url)
		if (request.method !== "GET" || url.origin !== worker.location.origin) return
		const asset =
			url.pathname.startsWith("/_next/static/") ||
			[
				"/quanby-e-invoicing-mark.svg",
				"/quanby-e-invoicing-mark.png",
				"/quanby-e-invoicing-apple-touch-icon.png",
				"/favicon.ico",
			].includes(url.pathname)
		const appData =
			workspacePath(url.pathname) && (request.headers.has("RSC") || url.searchParams.has("_rsc"))
		const page = request.mode === "navigate" && workspacePath(url.pathname)
		if (!asset && !appData && !page) return
		event.respondWith(
			(async () => {
				const cache = await caches.open(cacheName)
				try {
					// Slow page loads and HTTP errors are still live server responses.
					// Only a rejected network request may use a previously opened page.
					return await remember(request, await fetch(request))
				} catch {
					const cached = await cache.match(request.url)
					if (
						cached &&
						(!appData || cached.headers.get("content-type")?.includes("text/x-component"))
					)
						return cached
					const invoiceDeepLink =
						(url.pathname === "/accounting/sales-invoice" && url.searchParams.has("invoice")) ||
						/^\/accounting\/sales-invoice\/scan\/[1-9]\d*$/.test(url.pathname)
					if (appData) {
						const flight = await cache.match(flightKey(url))
						if (flight) return flight
					} else if (!invoiceDeepLink) {
						const page = await cache.match(new URL(url.pathname, worker.location.origin).href)
						if (page) return page
						const dashboard = await cache.match(new URL("/dashboard", worker.location.origin).href)
						if (dashboard) return dashboard
					}
					return new Response("The workspace is not saved on this device yet.", {
						status: 503,
						headers: { "Content-Type": "text/plain; charset=utf-8" },
					})
				}
			})()
		)
	})
}

export function GET() {
	return new Response(`;(${offlineWorkerBrowser.toString()})();`, {
		headers: {
			"Content-Type": "application/javascript; charset=utf-8",
			"Cache-Control": "no-store",
			"Service-Worker-Allowed": "/",
			"X-Content-Type-Options": "nosniff",
		},
	})
}
