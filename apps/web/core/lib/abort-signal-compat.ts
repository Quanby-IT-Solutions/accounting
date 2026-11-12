const MAX_TIMER_DELAY_MS = 2_147_483_647

/** Install missing request-cancellation APIs before client components run. */
export function installAbortSignalCompatibility() {
	if (typeof AbortSignal === "undefined" || typeof AbortController === "undefined") return

	if (typeof AbortSignal.any !== "function") {
		Object.defineProperty(AbortSignal, "any", {
			configurable: true,
			writable: true,
			value(signals: Iterable<AbortSignal>): AbortSignal {
				const sources = [...new Set([...signals])]
				for (const signal of sources) {
					if (
						!signal ||
						typeof signal.aborted !== "boolean" ||
						typeof signal.addEventListener !== "function" ||
						typeof signal.removeEventListener !== "function"
					)
						throw new TypeError("AbortSignal.any requires AbortSignal inputs.")
				}

				const controller = new AbortController()
				for (const signal of sources) {
					if (signal.aborted) {
						controller.abort(signal.reason)
						return controller.signal
					}
				}

				const listeners: Array<[AbortSignal, () => void]> = []
				function finish(source: AbortSignal) {
					if (controller.signal.aborted) return
					for (const [signal, listener] of listeners) signal.removeEventListener("abort", listener)
					listeners.length = 0
					controller.abort(source.reason)
				}
				for (const signal of sources) {
					const listener = () => finish(signal)
					listeners.push([signal, listener])
					signal.addEventListener("abort", listener, { once: true })
					if (signal.aborted) finish(signal)
					if (controller.signal.aborted) break
				}
				return controller.signal
			},
		})
	}

	if (typeof AbortSignal.timeout !== "function") {
		Object.defineProperty(AbortSignal, "timeout", {
			configurable: true,
			writable: true,
			value(milliseconds: number): AbortSignal {
				if (!Number.isSafeInteger(milliseconds) || milliseconds < 0)
					throw new RangeError("AbortSignal.timeout requires a non-negative safe integer.")
				const controller = new AbortController()
				let remaining = milliseconds
				function schedule() {
					const delay = Math.min(remaining, MAX_TIMER_DELAY_MS)
					remaining -= delay
					setTimeout(() => {
						if (remaining > 0) {
							schedule()
							return
						}
						const reason =
							typeof DOMException === "function"
								? new DOMException("The operation timed out.", "TimeoutError")
								: Object.assign(new Error("The operation timed out."), { name: "TimeoutError" })
						controller.abort(reason)
					}, delay)
				}
				schedule()
				return controller.signal
			},
		})
	}
}
