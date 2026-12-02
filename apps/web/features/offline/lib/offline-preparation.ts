let preparation: { path: string; promise: Promise<void> } | null = null

/** Cache the current workspace without making service-worker activation wait on other pages. */
export function prepareOfflineShell(path = `${window.location.pathname}${window.location.search}`) {
	if (preparation?.path === path) return preparation.promise
	const promise = prepare(path)
	preparation = { path, promise }
	void promise
		.finally(() => {
			if (preparation?.promise === promise) preparation = null
		})
		.catch(() => undefined)
	return promise
}

async function prepare(path: string) {
	if (!window.isSecureContext || !("serviceWorker" in navigator) || !("indexedDB" in window)) {
		throw new Error("Offline mode requires a secure connection and browser storage support.")
	}
	const registration = await navigator.serviceWorker.register("/offline-worker.js", {
		scope: "/",
		updateViaCache: "none",
	})
	// Wait for the new version when one is installing, rather than messaging an old active worker.
	const worker = registration.installing ?? registration.waiting ?? registration.active
	if (!worker) throw new Error("The offline workspace could not be prepared. Please retry.")
	if (worker.state !== "activated") {
		await new Promise<void>((resolve, reject) => {
			const finish = (error?: Error) => {
				window.clearTimeout(timeout)
				worker.removeEventListener("statechange", onChange)
				if (error) reject(error)
				else resolve()
			}
			const onChange = () => {
				if (worker.state === "activated") finish()
				else if (worker.state === "redundant")
					finish(new Error("The offline workspace could not be prepared. Please retry."))
			}
			const timeout = window.setTimeout(() => {
				finish(new Error("The offline workspace is still preparing. Please retry."))
			}, 20_000)
			worker.addEventListener("statechange", onChange)
			onChange()
		})
	}
	await new Promise<void>((resolve, reject) => {
		const channel = new MessageChannel()
		const timeout = window.setTimeout(() => {
			channel.port1.close()
			reject(new Error("The offline workspace is not saved on this device yet. Please retry."))
		}, 20_000)
		channel.port1.onmessage = event => {
			window.clearTimeout(timeout)
			channel.port1.close()
			if (event.data?.ok === true) resolve()
			else reject(new Error("The current page could not be saved for offline use. Please retry."))
		}
		worker.postMessage({ type: "QACCTG_CACHE_OFFLINE_SHELL", paths: [path] }, [channel.port2])
	})
}

/** Readiness on a disconnected reload uses an existing page, without attempting registration online. */
export async function hasSavedOfflinePage() {
	if (!("serviceWorker" in navigator) || !("caches" in window)) return false
	const registration = await navigator.serviceWorker.getRegistration("/")
	if (!registration?.active) return false
	const current = new URL(window.location.href)
	for (const name of await caches.keys()) {
		if (!name.startsWith("qacctg-public-offline-")) continue
		const cache = await caches.open(name)
		if (
			(await cache.match(current.href)) ||
			(await cache.match(new URL(current.pathname, current.origin).href))
		)
			return true
	}
	return false
}
