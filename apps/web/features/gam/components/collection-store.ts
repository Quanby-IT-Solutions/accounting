export type CollectionSnapshot<T> = { value: T; isHydrating: boolean; error: string | null }
export type CollectionUpdate<T> = T | ((previous: T) => T)
export type CollectionAdapter<T> = {
	read: () => Promise<{ found: boolean; value: T; version: string | null }>
	write: (value: T, version: string | null) => Promise<{ version: string | null }>
	remove: (version: string | null) => Promise<void>
}

function apply<T>(update: CollectionUpdate<T>, value: T) {
	return typeof update === "function" ? (update as (previous: T) => T)(value) : update
}

/** A single writer per browser collection; compare-and-swap protects other clients. */
export function createCollectionStore<T>(
	initialValue: T,
	adapter: CollectionAdapter<T>,
	onError: (message: string) => void
) {
	let snapshot: CollectionSnapshot<T> = { value: initialValue, isHydrating: true, error: null }
	let base = initialValue
	let version: string | null = null
	let loaded = false
	let reading: Promise<void> | null = null
	let writing: Promise<void> | null = null
	let failed = false
	let pendingRefresh = false
	const queue: Array<CollectionUpdate<T>> = []
	const listeners = new Set<() => void>()
	function publish(
		value = snapshot.value,
		isHydrating = snapshot.isHydrating,
		error = snapshot.error
	) {
		if (
			JSON.stringify(value) === JSON.stringify(snapshot.value) &&
			isHydrating === snapshot.isHydrating &&
			error === snapshot.error
		)
			return
		snapshot = { value, isHydrating, error }
		for (const listener of listeners) listener()
	}
	function optimisticValue() {
		return queue.reduce<T>((value, update) => apply(update, value), base)
	}
	async function read() {
		const result = await adapter.read()
		base = result.found ? result.value : initialValue
		version = result.version
		loaded = true
		publish(optimisticValue(), false, null)
	}
	async function refresh() {
		if (failed) return
		if (writing || queue.length) {
			pendingRefresh = true
			return
		}
		if (reading) {
			// A commit may have happened after the in-flight GET took its snapshot.
			pendingRefresh = true
			return reading
		}
		reading = read()
			.catch(error => {
				publish(
					snapshot.value,
					false,
					error instanceof Error ? error.message : "Unable to load shared records."
				)
			})
			.finally(() => {
				reading = null
				if (pendingRefresh && !writing && !queue.length && !failed) {
					pendingRefresh = false
					void refresh()
				}
			})
		return reading
	}
	async function flush() {
		if (writing || failed) return
		writing = (async () => {
			try {
				if (reading) await reading
				if (!loaded) await read()
				while (queue.length) {
					const update = queue[0]!
					let retries = 0
					while (true) {
						const value = apply(update, base)
						try {
							const result = await adapter.write(value, version)
							base = value
							version = result.version
							queue.shift()
							publish(optimisticValue(), false, null)
							break
						} catch (error) {
							if (
								(error as { status?: number }).status !== 409 ||
								typeof update !== "function" ||
								retries++ >= 2
							)
								throw error
							await read()
						}
					}
				}
			} catch (error) {
				failed = true
				const message = error instanceof Error ? error.message : "Unable to save shared records."
				publish(snapshot.value, false, message)
				onError(message)
			} finally {
				writing = null
				if (pendingRefresh && !failed) {
					pendingRefresh = false
					void refresh()
				}
			}
		})()
		await writing
	}
	return {
		subscribe(listener: () => void) {
			listeners.add(listener)
			return () => {
				listeners.delete(listener)
			}
		},
		getSnapshot: () => snapshot,
		refresh,
		setValue(update: CollectionUpdate<T>) {
			if (failed) {
				onError(snapshot.error ?? "Reload shared records before retrying.")
				return
			}
			queue.push(update)
			publish(apply(update, snapshot.value))
			void flush()
		},
		async reload() {
			if (writing) await writing
			failed = false
			queue.length = 0
			loaded = false
			publish(snapshot.value, true, null)
			await refresh()
		},
		async reset() {
			if (writing) await writing
			if (!loaded) await read()
			await adapter.remove(version)
			queue.length = 0
			failed = false
			base = initialValue
			version = null
			publish(initialValue, false, null)
		},
	}
}
