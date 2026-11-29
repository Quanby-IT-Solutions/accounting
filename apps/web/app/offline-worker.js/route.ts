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
	const cacheName = `${prefix}v3`
	const shellUrl = new URL("/offline", worker.location.origin).href
	const cacheShell = async () => {
		const response = await fetch(shellUrl, { cache: "reload", credentials: "omit" })
		if (
			!response.ok ||
			response.headers.get("X-QAcctg-Offline-Shell") !== "1" ||
			!response.headers.get("Content-Type")?.includes("text/html")
		)
			throw new Error("The public offline workspace could not be prepared.")
		await (await caches.open(cacheName)).put(shellUrl, response)
	}
	worker.addEventListener("install", event => {
		event.waitUntil(cacheShell().then(() => worker.skipWaiting()))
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
			cacheShell().then(
				() => event.ports[0]?.postMessage({ ok: true }),
				() => event.ports[0]?.postMessage({ ok: false })
			)
		)
	})
	const workspacePath = (pathname: string) =>
		pathname === "/offline" ||
		pathname === "/dashboard" ||
		pathname === "/accounting" ||
		pathname.startsWith("/accounting/")
	const remember = async (request: Request, response: Response) => {
		if (!response.ok) return response
		const type = response.headers.get("content-type") ?? ""
		if (!type.includes("text/html") && !type.includes("javascript") && !type.includes("text/css"))
			return response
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
					const cached = await cache.match(request.url)
					if (cached) return cached
					if (url.pathname === "/offline") {
						const shell = await cache.match(shellUrl)
						if (shell) return shell
					}
					return new Response(
						"This page has not been opened on this device yet. Reconnect once, then it stays available here.",
						{ status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
					)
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
