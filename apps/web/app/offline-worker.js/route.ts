import { APP_ROUTE_PATHS, DASHBOARD_ROUTE } from "@repo/contracts"

const workspaceRoutes = [
	...new Set([DASHBOARD_ROUTE, "/accounting", "/account", ...APP_ROUTE_PATHS]),
]

function offlineWorkerBrowser(routes?: string[]) {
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
	const cacheName = `${prefix}v4`
	const pages = Array.isArray(routes) ? routes : []
	const appMarker = "data-qacctg-workspace"
	const cacheAssets = async (cache: Cache, source: string) => {
		for (const match of source.matchAll(/\/_next\/static\/[^"'\\\s)]+/g)) {
			const assetUrl = new URL(match[0], worker.location.origin).href
			if (await cache.match(assetUrl)) continue
			const asset = await fetch(assetUrl)
			if (asset.ok) await cache.put(assetUrl, asset)
		}
	}
	const cachePages = async () => {
		const cache = await caches.open(cacheName)
		let saved = 0
		for (const path of pages) {
			try {
				const pageUrl = new URL(path, worker.location.origin).href
				const response = await fetch(pageUrl, { credentials: "include", cache: "reload" })
				const type = response.headers.get("content-type") ?? ""
				if (!response.ok || !type.includes("text/html")) continue
				const html = await response.text()
				// A signed-out response is still HTML. Saving it would open the login screen offline.
				if (!html.includes(appMarker)) continue
				await cache.put(
					pageUrl,
					new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
				)
				saved += 1
				await cacheAssets(cache, html)
				const flight = await fetch(pageUrl, {
					credentials: "include",
					cache: "reload",
					headers: { "RSC": "1", "Next-Url": path },
				})
				const flightType = flight.headers.get("content-type") ?? ""
				if (flight.ok && flightType.includes("text/x-component")) {
					const payload = await flight.text()
					await cache.put(
						`${pageUrl}?__qacctg_rsc=1`,
						new Response(payload, { headers: { "Content-Type": flightType } })
					)
					await cacheAssets(cache, payload)
				}
			} catch {
				/* One unavailable route must not stop the rest of the workspace. */
			}
		}
		if (saved === 0) throw new Error("The workspace could not be saved for offline use.")
	}
	worker.addEventListener("install", event => {
		event.waitUntil(cachePages().then(() => worker.skipWaiting()))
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
		event.waitUntil(
			cachePages().then(
				() => event.ports[0]?.postMessage({ ok: true }),
				() => event.ports[0]?.postMessage({ ok: false })
			)
		)
	})
	const workspacePath = (pathname: string) =>
		pathname === "/dashboard" ||
		pathname === "/account" ||
		pathname === "/accounting" ||
		pathname.startsWith("/accounting/") ||
		pathname.startsWith("/shared/")
	const remember = async (request: Request, response: Response) => {
		if (!response.ok) return response
		const type = response.headers.get("content-type") ?? ""
		const html = type.includes("text/html")
		const script = type.includes("javascript") || type.includes("text/css")
		const flight = type.includes("text/x-component")
		if (!html && !script && !flight) return response
		if (html && !(await response.clone().text()).includes(appMarker)) return response
		await (await caches.open(cacheName)).put(request.url, response.clone())
		return response
	}
	worker.addEventListener("fetch", event => {
		const request = event.request
		const url = new URL(request.url)
		if (request.method !== "GET" || url.origin !== worker.location.origin) return
		const asset = url.pathname.startsWith("/_next/static/")
		const appData = request.headers.has("RSC") || url.searchParams.has("_rsc")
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
					const cached =
						(await cache.match(request.url)) ??
						(await cache.match(new URL(url.pathname, worker.location.origin).href))
					if (cached) return cached
					const invoiceDeepLink =
						(url.pathname === "/accounting/sales-invoice" && url.searchParams.has("invoice")) ||
						/^\/accounting\/sales-invoice\/scan\/[1-9]\d*$/.test(url.pathname)
					if (appData) {
						const flight = await cache.match(
							new URL(`${url.pathname}?__qacctg_rsc=1`, worker.location.origin).href
						)
						if (flight) return flight
					} else if (!invoiceDeepLink) {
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
	return new Response(
		`;(${offlineWorkerBrowser.toString()})(${JSON.stringify(workspaceRoutes)});`,
		{
			headers: {
				"Content-Type": "application/javascript; charset=utf-8",
				"Cache-Control": "no-store",
				"Service-Worker-Allowed": "/",
				"X-Content-Type-Options": "nosniff",
			},
		}
	)
}
