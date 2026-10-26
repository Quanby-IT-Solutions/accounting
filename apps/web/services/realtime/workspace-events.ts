type Listener = () => void
const listeners = new Set<Listener>()
export function subscribeWorkspaceRefresh(listener: Listener) {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}
export function notifyWorkspaceRefresh() {
	for (const listener of listeners) listener()
}
/** Coalesce bursts and serialize refreshes so a later commit is never lost. */
export function createRefreshScheduler(refresh: () => Promise<unknown> | void, delay = 150) {
	let timer: ReturnType<typeof setTimeout> | undefined
	let pending = false
	let running = false
	let stopped = false
	const schedule = () => {
		if (stopped) return
		pending = true
		if (timer || running) return
		timer = setTimeout(() => {
			void flush()
		}, delay)
	}
	const flush = async () => {
		timer = undefined
		if (stopped || !pending) return
		pending = false
		running = true
		try {
			await refresh()
		} catch (error) {
			console.error("[realtime] Workspace refresh failed", error)
		} finally {
			running = false
			if (pending && !stopped) schedule()
		}
	}
	return {
		schedule,
		stop() {
			stopped = true
			pending = false
			if (timer) clearTimeout(timer)
		},
	}
}
