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
	const cacheName = `${prefix}v2`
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
	worker.addEventListener("fetch", event => {
		const request = event.request
		const url = new URL(request.url)
		if (
			request.method !== "GET" ||
			request.mode !== "navigate" ||
			url.origin !== worker.location.origin ||
			request.headers.has("RSC") ||
			url.searchParams.has("_rsc")
		)
			return
		if (!(
			url.pathname === "/offline" ||
			url.pathname === "/dashboard" ||
			url.pathname === "/accounting" ||
			url.pathname.startsWith("/accounting/")
		))
			return
		event.respondWith(
			(async () => {
				try {
					// Slow page loads and HTTP errors are still live server responses.
					// Only a rejected network request should open the saved workspace.
					return await fetch(request)
				} catch {
					const shell = await (await caches.open(cacheName)).match(shellUrl)
					if (shell && url.pathname !== "/offline") {
						const fallback = new URL("/offline", worker.location.origin)
						fallback.searchParams.set("returnTo", `${url.pathname}${url.search}`)
						fallback.searchParams.set("reason", "connection")
						return Response.redirect(fallback.href, 302)
					}
					return (
						shell ??
						new Response(
							"The offline workspace has not been prepared on this device. Reconnect and open the app first.",
							{ status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
						)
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
